import { EventEmitter } from 'node:events';
import {
  type GiftBoardEntry,
  hasOwnEngine,
  ACTION_LANES,
  EMPTY_TAKI,
  FIGURE_LABELS,
  FIGURE_VARIANTS,
  ProfanityFilter,
  SPECIAL_DANCE_VARIANTS,
  TAKI_KINDS,
  TAKI_LABELS,
  giftTier,
  takiKindFor,
  sanitizeComment,
  sanitizeDisplayName,
  type ActionType,
  type ActiveEffect,
  type FeedEntry,
  type FxEvent,
  type GameStateSnapshot,
  type LiveUser,
  type MusicianState,
  type Participant,
  type Settings,
  type TakiKind,
  type TakiTotals,
  foldCommand,
  type Gender,
  ramyTotalSec,
} from '@halay/shared';
import type { ProcessedEvent } from '../pipeline/pipeline';
import { ANKARA_TEMPLATES, Announcer, RAMY_TEMPLATES, TAVAF_TEMPLATES } from './announcer';
import { ParticipantManager, type JoinOptions, type JoinResult, type ParticipantInfo, type RosterSnapshot } from './participants';
import { parseRoster } from './roster';
import { CooldownTracker, DEFAULT_ACTION_DURATION, DEFAULT_ACTION_PRIORITY, RuleEngine } from './rules';
import { EffectScheduler } from './scheduler';
import { StatsTracker } from './stats';

export interface GameEngineDeps {
  settings: () => Settings;
  rules: RuleEngine;
  isBlocked: (userId: string) => boolean;
  /** Avatar URL'sini guvenli proxy adresine cevirir; izin yoksa undefined */
  avatarUrl: (raw: string | undefined) => string | undefined;
  onGiftSeen?: (g: { giftId: string; name: string; diamondCount: number; imageUrl?: string; streakable: boolean }) => void;
  random?: () => number;
  /** Izleyicinin sectigi karakter cinsiyeti (kalici) */
  genders?: { get(userId: string): Gender | undefined; set(userId: string, g: Gender | null): void };
}

/** Tavafini tamamlayan icin (gorunur ve sesli geri bildirim) */
const TAVAF_DONE_LINES = [
  '{name} yedi şavtı tamamladı. Allah kabul etsin.',
  '{name} tavafını tamamladı, tavafın kabul olsun.',
  'Allah kabul etsin {name}, tavafın tamam.',
];

const RAMY_DONE_LINES = [
  '{name} taşlamayı tamamladı. Allah kabul etsin.',
  '{name} bütün taşlarını attı, ibadetin kabul olsun.',
  'Allah kabul etsin {name}, taşlaman tamam.',
];

/** Ibadet modlari (tavaf, taslama): gosteri, figur, begeni hedefi ve donusumlu katilim yoktur */
function isRitual(mode: string): mode is 'tavaf' | 'ramy' {
  return mode === 'tavaf' || mode === 'ramy';
}

/** Cinsiyet secildiginde (gorunur geri bildirim) */
const GENDER_LINES: Record<Gender, string[]> = {
  f: ['{name} karakterini kadın yaptı!', '{name} artık kadın karakterle meydanda!'],
  m: ['{name} karakterini erkek yaptı!', '{name} artık erkek karakterle meydanda!'],
};

type Events = {
  state: [];
  fx: [FxEvent];
  feed: [FeedEntry];
};

const DRUMMER_DEFAULT = 'Davulcu';
const ZURNA_DEFAULT = 'Zurnacı';

/**
 * Oyun mantigi. Sunucu tarafinda yetkili (authoritative) durumu tutar;
 * yayin ekrani bu durumu cizer. Ag/TikTok katmanindan tamamen bagimsizdir:
 * olaylar ProcessedEvent olarak gelir, sonuc 'state' / 'fx' / 'feed' yayinlari olarak cikar.
 */
export class GameEngine extends EventEmitter<Events> {
  readonly participants: ParticipantManager;
  readonly scheduler: EffectScheduler;
  readonly announcer: Announcer;
  readonly stats = new StatsTracker();
  private board = new Map<string, GiftBoardEntry>();
  /** Siralamanin ait oldugu TikTok yayini (oda numarasi); yeni yayinda siralama sifirdan baslar */
  private boardRoom: string | null = null;
  private readonly cooldowns = new CooldownTracker();
  private readonly profanity: ProfanityFilter;
  private readonly random: () => number;
  status: 'running' | 'paused' = 'running';
  private likeMeter = 0;
  private musicians: { drummer: MusicianState; zurna: MusicianState } = {
    drummer: { label: DRUMMER_DEFAULT },
    zurna: { label: ZURNA_DEFAULT },
  };
  private lastJoin: GameStateSnapshot['lastJoin'];
  private lastGift: GameStateSnapshot['lastGift'];
  private version = 0;
  private dirty = true;
  private feedSeq = 0;
  private knownNames = new Map<string, string>();
  private taki: TakiTotals = { ...EMPTY_TAKI };

  constructor(private readonly deps: GameEngineDeps) {
    super();
    this.random = deps.random ?? Math.random;
    this.participants = new ParticipantManager(() => deps.settings().game);
    this.scheduler = new EffectScheduler({
      laneHoldSec: () => ({ leader: deps.settings().game.leaderMinHoldSec }),
      maxQueuedPerUser: () => deps.settings().game.maxQueuedEffectsPerUser,
    });
    this.announcer = new Announcer(
      () => deps.settings().announcer,
      (fx) => this.emitFx(fx),
      this.random,
      // Ankara havasi modunda katilim, yildiz ve cosku cumleleri o oyuna gore
      () => {
        const m = deps.settings().mode;
        return m === 'ankara' ? ANKARA_TEMPLATES : m === 'tavaf' ? TAVAF_TEMPLATES : m === 'ramy' ? RAMY_TEMPLATES : {};
      },
    );
    this.profanity = new ProfanityFilter(deps.settings().moderation.extraBlockedWords);
  }

  /** Ayarlar degistiginde cagrilir */
  onSettingsChanged(now = Date.now()): void {
    this.profanity.setExtra(this.deps.settings().moderation.extraBlockedWords);
    const demoted = this.participants.enforceCapacity(now);
    for (const p of demoted) this.emitFx({ kind: 'leave', userId: p.userId, displayName: p.displayName, reason: 'rotation', at: now });
    this.participants.fillFromQueue(now).forEach((p) => this.onJoined(p, now));
    this.version++;
    this.markDirty();
  }

  markDirty(): void {
    this.dirty = true;
    this.emit('state');
  }

  consumeDirty(): boolean {
    const d = this.dirty;
    this.dirty = false;
    return d;
  }

  private emitFx(fx: FxEvent): void {
    this.emit('fx', fx);
  }

  private feed(e: Omit<FeedEntry, 'id'>): void {
    this.emit('feed', { id: `f-${++this.feedSeq}`, ...e });
  }

  // -------------------------------------------------------------------
  //  Kullanici adlari
  // -------------------------------------------------------------------

  displayNameFor(user: LiveUser): string {
    const s = this.deps.settings().moderation;
    let name = sanitizeDisplayName(user.nickname || user.uniqueId, s.maxNameLength);
    if (!name) name = sanitizeDisplayName(user.uniqueId, s.maxNameLength);
    if (s.filterNames && (this.profanity.isProfane(user.nickname) || this.profanity.isProfane(user.uniqueId))) {
      name = `Misafir ${user.userId.slice(-4)}`;
    }
    return name || `Misafir ${user.userId.slice(-4)}`;
  }

  private infoFor(user: LiveUser, source: ParticipantInfo['source']): ParticipantInfo {
    const showAvatars = this.deps.settings().game.showAvatars;
    return {
      userId: user.userId,
      uniqueId: sanitizeDisplayName(user.uniqueId, 40),
      displayName: this.displayNameFor(user),
      avatarUrl: showAvatars ? this.deps.avatarUrl(user.avatarUrl) : undefined,
      source,
    };
  }

  // -------------------------------------------------------------------
  //  Olay isleme
  // -------------------------------------------------------------------

  handle(ev: ProcessedEvent, now = Date.now()): void {
    if (this.deps.isBlocked(ev.user.userId)) return;
    const name = this.displayNameFor(ev.user);
    this.knownNames.set(ev.user.userId, name);
    this.stats.record(ev, name);
    // Halat cekme modunda bu motor yalnizca ortak isleri yapar (panel akisi, istatistik, hediye katalogu);
    // katilim, efekt ve halay anonslari halat motorundadir
    const halay = !hasOwnEngine(this.deps.settings().mode);
    const running = this.status === 'running' && halay;

    switch (ev.type) {
      case 'chat': {
        const s = this.deps.settings().moderation;
        const text = sanitizeComment(ev.text);
        this.feed({
          ts: ev.ts,
          type: 'chat',
          source: ev.source,
          userId: ev.user.userId,
          name,
          text: s.filterComments ? this.profanity.censor(text) : text,
        });
        this.participants.touch(ev.user.userId, now);
        // Karakter cinsiyeti secimi her modda gecerli (halay, halat cekme, Ankara havasi)
        const g = this.genderFromText(text);
        if (g) this.setGender(ev.user.userId, g, name, now);
        if (!running) return;
        const cmd = this.deps.rules.matchCommand(text);
        if (!cmd) return;
        const key = `cmd:${cmd.id}:${ev.user.userId}`;
        if (!this.cooldowns.ready(key, cmd.cooldownSec, now)) return;
        this.cooldowns.mark(key, now);
        if (cmd.action === 'join') {
          const cheer = cmd.params.variant === 'drum_cheer' ? 'drum' : cmd.params.variant === 'zurna_cheer' ? 'zurna' : undefined;
          this.requestJoin(this.infoFor(ev.user, ev.source), now, {}, cheer);
        } else {
          this.requestJoin(this.infoFor(ev.user, ev.source), now, {});
          this.runAction(cmd.action, {
            userId: ev.user.userId,
            displayName: name,
            variant: cmd.params.variant,
            intensity: cmd.params.intensity ?? 1,
            durationSec: DEFAULT_ACTION_DURATION[cmd.action],
            priority: DEFAULT_ACTION_PRIORITY[cmd.action],
            label: cmd.keyword,
          }, now);
        }
        return;
      }

      case 'gift': {
        const coins = ev.diamondCount * ev.delta;
        this.deps.onGiftSeen?.({
          giftId: ev.giftId,
          name: ev.giftName,
          diamondCount: ev.diamondCount,
          imageUrl: ev.imageUrl,
          streakable: ev.streakable,
        });
        this.feed({
          ts: ev.ts,
          type: 'gift',
          source: ev.source,
          userId: ev.user.userId,
          name,
          text: `${ev.giftName} x${ev.delta}${ev.streakable && !ev.repeatEnd ? ' (seri devam ediyor)' : ''}`,
          value: coins,
        });
        this.participants.touch(ev.user.userId, now);
        this.addToBoard(ev.user.userId, name, ev.user.avatarUrl, coins, now);
        if (this.deps.settings().game.tiktokSafe) {
          // TikTok uyumlu mod: hediye oyunda avantaj saglamaz (kural, efekt, katilim, sira onceligi yok) ve
          // yayin ekraninda tepki uretmez; panel akisi ve istatistik yukarida tutuldu
          this.emitFx({
            kind: 'gift',
            userId: ev.user.userId,
            displayName: name,
            giftName: ev.giftName,
            count: ev.delta,
            diamondCount: ev.diamondCount,
            imageUrl: ev.imageUrl,
            tier: giftTier(coins),
            at: now,
          });
          return;
        }
        this.participants.addGiftValue(ev.user.userId, coins);
        this.lastGift = {
          userId: ev.user.userId,
          displayName: name,
          giftName: ev.giftName,
          count: ev.repeatCount,
          imageUrl: ev.imageUrl,
          at: now,
        };
        this.emitFx({
          kind: 'gift',
          userId: ev.user.userId,
          displayName: name,
          giftName: ev.giftName,
          count: ev.delta,
          diamondCount: ev.diamondCount,
          imageUrl: ev.imageUrl,
          tier: giftTier(coins),
          at: now,
        });
        this.markDirty();
        if (!running) return;
        const tavaf = isRitual(this.deps.settings().mode);
        if (tavaf && coins >= 1) this.announcer.say('gift', { name, gift: ev.giftName }, 2, now);
        const rule = this.deps.rules.matchGift(ev);
        if (!rule) return;
        const key = `rule:${rule.id}:${ev.user.userId}`;
        if (!this.cooldowns.ready(key, rule.cooldownSec, now)) return;
        this.cooldowns.mark(key, now);
        if (rule.autoJoin || rule.action === 'join' || rule.action === 'become_leader') {
          this.requestJoin(this.infoFor(ev.user, ev.source), now, {
            viaGift: true,
            priority: coins,
            force: rule.action === 'become_leader',
          });
        }
        if (rule.action !== 'join' && rule.action !== 'none') {
          this.runAction(rule.action, {
            userId: ev.user.userId,
            displayName: name,
            variant: rule.params.variant,
            intensity: Math.min(2, (rule.params.intensity ?? 1) * (ev.delta > 1 ? 1 + Math.min(0.6, ev.delta * 0.02) : 1)),
            durationSec: rule.durationSec,
            priority: rule.priority,
            label: ev.giftName,
            count: ev.delta,
            coins: ev.diamondCount,
          }, now);
        }
        if (coins >= 10 && rule.action !== 'become_leader' && rule.action !== 'stage_show' && rule.action !== 'drum_solo' && rule.action !== 'zurna_solo' && (rule.action !== 'taki' || this.deps.settings().mode === 'ankara') && !isRitual(this.deps.settings().mode)) {
          this.announcer.say('gift', { name, gift: ev.giftName }, 2, now);
        }
        return;
      }

      case 'like': {
        this.feed({ ts: ev.ts, type: 'like', source: ev.source, userId: ev.user.userId, name, text: `${ev.likeCount} beğeni`, value: ev.likeCount });
        this.participants.touch(ev.user.userId, now);
        const ls = this.deps.settings().likes;
        if (!running || !ls.enabled || isRitual(this.deps.settings().mode)) return;
        this.likeMeter += ev.likeCount;
        if (this.likeMeter >= ls.meterTarget) {
          this.likeMeter = this.likeMeter % ls.meterTarget;
          this.emitFx({ kind: 'likeMeter', at: now });
          this.runAction('hearts', { intensity: 1.5, durationSec: 4, priority: 5, label: 'Topluluk' }, now);
          if (ls.action !== 'none' && ls.action !== 'join') {
            this.runAction(ls.action, {
              intensity: 1.2,
              durationSec: ls.durationSec,
              priority: DEFAULT_ACTION_PRIORITY[ls.action],
              displayName: 'Topluluk',
              label: 'Beğeni hedefi',
            }, now);
          }
          this.announcer.say('show', {}, 3, now);
        }
        this.markDirty();
        return;
      }

      case 'follow':
        this.feed({ ts: ev.ts, type: 'follow', source: ev.source, userId: ev.user.userId, name, text: 'takip etti' });
        if (!halay) return;
        this.emitFx({ kind: 'follow', displayName: name, at: now });
        this.announcer.say('follow', { name }, 1, now);
        return;

      case 'share':
        this.feed({ ts: ev.ts, type: 'share', source: ev.source, userId: ev.user.userId, name, text: 'yayını paylaştı' });
        if (!halay) return;
        this.emitFx({ kind: 'share', displayName: name, at: now });
        this.announcer.say('share', { name }, 1, now);
        return;

      case 'member':
        this.feed({ ts: ev.ts, type: 'member', source: ev.source, userId: ev.user.userId, name, text: 'yayına girdi' });
        if (halay) this.announcer.say('welcome', { name }, 0, now);
        return;
    }
  }

  // -------------------------------------------------------------------
  //  Katilim
  // -------------------------------------------------------------------

  requestJoin(info: ParticipantInfo, now: number, opts: JoinOptions = {}, cheer?: 'drum' | 'zurna'): JoinResult {
    if (this.deps.isBlocked(info.userId)) return { status: 'cooldown', remainingSec: Infinity };
    const r = this.participants.join(info, now, opts);
    if (r.status === 'joined') {
      if (r.displaced) {
        this.emitFx({ kind: 'leave', userId: r.displaced.userId, displayName: r.displaced.displayName, reason: 'rotation', at: now });
      }
      this.onJoined(r.participant, now, cheer);
    } else if (r.status === 'queued') {
      this.emitFx({ kind: 'queued', userId: info.userId, displayName: info.displayName, position: r.position, at: now });
      this.markDirty();
    }
    return r;
  }

  private onJoined(p: Participant, now: number, cheer?: 'drum' | 'zurna'): void {
    this.stats.recordJoin(p.userId);
    this.lastJoin = { userId: p.userId, displayName: p.displayName, at: now };
    this.emitFx({ kind: 'join', userId: p.userId, displayName: p.displayName, avatarUrl: p.avatarUrl, cheer, at: now });
    this.announcer.say('join', { name: p.displayName }, 1, now);
    this.markDirty();
  }

  // -------------------------------------------------------------------
  //  Aksiyonlar ve efektler
  // -------------------------------------------------------------------

  private resolveVariant(action: ActionType, variant?: string): string | undefined {
    if (action === 'special_dance') {
      if (!variant || variant === 'random' || !(SPECIAL_DANCE_VARIANTS as readonly string[]).includes(variant)) {
        return SPECIAL_DANCE_VARIANTS[Math.floor(this.random() * SPECIAL_DANCE_VARIANTS.length)];
      }
    }
    if (action === 'figure') {
      if (!variant || variant === 'random' || !(FIGURE_VARIANTS as readonly string[]).includes(variant)) {
        return FIGURE_VARIANTS[Math.floor(this.random() * FIGURE_VARIANTS.length)];
      }
    }
    return variant;
  }

  runAction(
    action: ActionType,
    o: {
      userId?: string;
      displayName?: string;
      variant?: string;
      intensity: number;
      durationSec: number;
      priority: number;
      label?: string;
      /** Ayni olaydaki adet (seri hediye) */
      count?: number;
      /** Hediyenin tek parca jeton degeri (takı turu secimi icin) */
      coins?: number;
    },
    now: number,
  ): string {
    const lane = ACTION_LANES[action];
    if (!lane) return 'ignored';
    // Ankara havasinda gelin-damat yok: takı toreni ve cift dansi atlanir (hediye gonderen zaten ortaya cikip oynar)
    if (this.deps.settings().mode === 'ankara' && (action === 'taki' || action === 'couple_dance')) return 'ignored';
    // Kabe tavafinda gosteri efekti, figur, sov yoktur: hediyeler yalnizca katilim ve dua anonsu
    if (isRitual(this.deps.settings().mode) && action !== 'join') return 'ignored';
    let variant = this.resolveVariant(action, o.variant);
    let count: number | undefined;
    if (action === 'taki') {
      // Takı her zaman sayilir; gorsel efekt yogunlukta dusse bile kurdeledeki altinlar eksik kalmaz
      const kind: TakiKind = (TAKI_KINDS as readonly string[]).includes(o.variant ?? '') ? (o.variant as TakiKind) : takiKindFor(o.coins);
      count = Math.max(1, Math.min(10, Math.round(o.count ?? 1)));
      variant = kind;
      this.taki[kind] += count;
      const what = `${count > 1 ? `${count} ` : ''}${TAKI_LABELS[kind]}`;
      this.announcer.say('taki', { name: o.displayName, gift: what }, 3, now);
    }
    if (lane === 'character' && (!o.userId || !this.participants.has(o.userId))) return 'not_in_chain';
    if (action === 'become_leader' && (!o.userId || !this.participants.has(o.userId))) return 'not_in_chain';
    const r = this.scheduler.request(
      {
        action,
        lane,
        userId: o.userId,
        displayName: o.displayName,
        variant,
        intensity: o.intensity,
        durationSec: o.durationSec,
        priority: o.priority,
        label: o.label,
        count,
      },
      now,
    );
    if (r.status === 'started' && r.effect) this.onEffectStart(r.effect, now);
    this.markDirty();
    return r.status;
  }

  private onEffectStart(e: ActiveEffect, now: number): void {
    switch (e.action) {
      case 'become_leader':
        if (e.userId && this.participants.setLeader(e.userId, now)) {
          this.emitFx({ kind: 'leader', userId: e.userId, displayName: e.displayName ?? '', at: now });
          this.announcer.say('leader', { name: e.displayName }, 5, now);
        }
        break;
      case 'drum_solo':
        this.musicians.drummer = { label: e.displayName ? `${e.displayName}` : DRUMMER_DEFAULT, byUserId: e.userId, byName: e.displayName, soloUntil: e.endsAt };
        this.announcer.say('musician', { name: e.displayName }, 4, now);
        break;
      case 'zurna_solo':
        this.musicians.zurna = { label: e.displayName ? `${e.displayName}` : ZURNA_DEFAULT, byUserId: e.userId, byName: e.displayName, soloUntil: e.endsAt };
        this.announcer.say('musician', { name: e.displayName }, 4, now);
        break;
      case 'stage_show':
      case 'couple_dance':
        this.announcer.say('show', { name: e.displayName }, 6, now);
        break;
      case 'figure':
        if (e.displayName && e.displayName !== 'Topluluk') {
          this.announcer.say('gift', { name: e.displayName, gift: e.label, figure: FIGURE_LABELS[e.variant ?? ''] }, 2, now);
        }
        break;
    }
    this.emitFx({ kind: 'effect', effect: e, at: now });
  }

  private onEffectEnd(e: ActiveEffect): void {
    if (e.action === 'drum_solo' && this.musicians.drummer.soloUntil === e.endsAt) this.musicians.drummer = { label: DRUMMER_DEFAULT };
    if (e.action === 'zurna_solo' && this.musicians.zurna.soloUntil === e.endsAt) this.musicians.zurna = { label: ZURNA_DEFAULT };
  }

  // -------------------------------------------------------------------
  //  Periyodik isler
  // -------------------------------------------------------------------

  tick(now = Date.now()): void {
    const { started, ended } = this.scheduler.tick(now);
    for (const e of ended) this.onEffectEnd(e);
    for (const e of started) {
      // Kuyrukta beklerken zincirden ayrilan kullanicinin karakter/lider efektini atla
      if ((e.lane === 'character' || e.action === 'become_leader') && e.userId && !this.participants.has(e.userId)) {
        e.endsAt = now;
        continue;
      }
      this.onEffectStart(e, now);
    }
    if (started.length || ended.length) this.markDirty();

    const mode = this.deps.settings().mode;
    if (this.status === 'running' && !hasOwnEngine(mode)) {
      if (isRitual(mode)) this.ritualTick(mode, now);
      else {
        const { left, joined } = this.participants.rotate(now);
        for (const p of left) {
          this.scheduler.cancelUser(p.userId);
          this.emitFx({ kind: 'leave', userId: p.userId, displayName: p.displayName, reason: 'rotation', at: now });
        }
        for (const p of joined) this.onJoined(p, now);
        if (left.length || joined.length) this.markDirty();
      }
      this.announcer.tick(now, { participants: this.participants.chain.length });
    }
    this.participants.pruneCooldowns(now);
  }

  // -------------------------------------------------------------------
  //  Yonetici islemleri
  // -------------------------------------------------------------------

  setStatus(s: 'running' | 'paused'): void {
    this.status = s;
    this.markDirty();
  }

  reset(now = Date.now()): void {
    for (const p of this.participants.chain) {
      this.emitFx({ kind: 'leave', userId: p.userId, displayName: p.displayName, reason: 'reset', at: now });
    }
    this.participants.reset();
    this.scheduler.clear();
    this.announcer.reset();
    this.cooldowns.clear();
    this.likeMeter = 0;
    this.taki = { ...EMPTY_TAKI };
    // Ibadet modlarinin tamamlayan sayaclari da sifirlanir
    this.tavafDone = 0;
    this.ramyDone = 0;
    this.tavafDoneIds.clear();
    this.lastGift = undefined;
    this.lastJoin = undefined;
    this.musicians = { drummer: { label: DRUMMER_DEFAULT }, zurna: { label: ZURNA_DEFAULT } };
    this.version++;
    this.markDirty();
  }

  resetStats(now = Date.now()): void {
    this.stats.reset(now);
  }

  // -------------------------------------------------------------------
  //  Kabe tavafi
  // -------------------------------------------------------------------

  private tavafDone = 0;
  private ramyDone = 0;
  private tavafDoneIds = new Set<string>();

  /** Sart sayisi katilma aninda baslar (Hacerul-Esved hizasindan); bir sart lapSec surer */
  tavafLaps(p: Participant, now = Date.now()): number {
    const t = this.deps.settings().tavaf;
    return Math.max(0, Math.floor((now - p.joinedAt) / (t.lapSec * 1000)));
  }

  /** Seytan taslama: katilmadan bu yana gecen sure ortak zaman cizelgesini asti mi */
  ramyFinished(p: Participant, now = Date.now()): boolean {
    return (now - p.joinedAt) / 1000 >= ramyTotalSec(this.deps.settings().ramy);
  }

  /**
   * Ibadet modlari: donusumlu katilim yok (kimse ibadetin ortasinda cikarilmaz). Tamamlayan anons edilir;
   * ayar aciksa ayrilir ve siradaki girer.
   */
  private ritualTick(mode: 'tavaf' | 'ramy', now: number): void {
    const t = mode === 'tavaf' ? this.deps.settings().tavaf : this.deps.settings().ramy;
    for (const p of [...this.participants.chain]) {
      if (this.tavafDoneIds.has(p.userId)) continue;
      const done = mode === 'tavaf' ? this.tavafLaps(p, now) >= this.deps.settings().tavaf.laps : this.ramyFinished(p, now);
      if (!done) continue;
      this.tavafDoneIds.add(p.userId);
      if (mode === 'tavaf') this.tavafDone++;
      else this.ramyDone++;
      this.emitFx({ kind: mode, event: 'complete', userId: p.userId, displayName: p.displayName, avatarUrl: p.avatarUrl, at: now });
      this.announcer.say('join', { name: p.displayName }, 4, now, mode === 'tavaf' ? TAVAF_DONE_LINES : RAMY_DONE_LINES);
      if (t.leaveAfter) {
        this.participants.remove(p.userId, now, true);
        this.scheduler.cancelUser(p.userId);
        this.emitFx({ kind: 'leave', userId: p.userId, displayName: p.displayName, reason: 'completed', at: now });
      }
      this.markDirty();
    }
    // Ayrilanlarin yerine siradakiler (ve kapasite bos ise bekleyenler)
    if (this.participants.queue.length && this.participants.chain.length < this.deps.settings().game.capacity) {
      const joined = this.participants.fillFromQueue(now);
      for (const j of joined) this.onJoined(j, now);
      if (joined.length) this.markDirty();
    }
    // Zincirden ayrilanlarin tamamlama isareti silinir (yeniden katilinca bastan baslar)
    for (const id of this.tavafDoneIds) if (!this.participants.has(id)) this.tavafDoneIds.delete(id);
  }

  removeParticipant(userId: string, reason: 'removed' | 'blocked', now = Date.now()): boolean {
    const p = this.participants.remove(userId, now, true);
    const dq = this.participants.dequeue(userId);
    this.scheduler.cancelUser(userId);
    if (p) {
      this.emitFx({ kind: 'leave', userId, displayName: p.displayName, reason, at: now });
      this.participants.fillFromQueue(now).forEach((j) => this.onJoined(j, now));
    }
    this.markDirty();
    return !!p || dq;
  }

  /** Paneldeki "halay basi yap" - bekleme suresini atlar */
  forceLeader(userId: string, now = Date.now()): boolean {
    const p = this.participants.get(userId);
    if (!p) return false;
    this.scheduler.endLane('leader', now);
    const r = this.scheduler.request(
      { action: 'become_leader', lane: 'leader', userId, displayName: p.displayName, intensity: 1, durationSec: 6, priority: 100, label: 'Yönetici' },
      now,
    );
    if (r.effect) this.onEffectStart(r.effect, now);
    this.markDirty();
    return true;
  }

  triggerManual(action: ActionType, now: number, o: { userId?: string; variant?: string; durationSec?: number }): string {
    const p = o.userId ? this.participants.get(o.userId) : undefined;
    if (action === 'join') return 'ignored';
    if (action === 'become_leader' && o.userId) return this.forceLeader(o.userId, now) ? 'started' : 'not_in_chain';
    let userId = o.userId;
    let displayName = p?.displayName ?? (o.userId ? this.knownNames.get(o.userId) : undefined);
    if (action === 'special_dance' && !userId) {
      // Rastgele bir dansciyi sec
      const c = this.participants.chain;
      if (c.length === 0) return 'not_in_chain';
      const pick = c[Math.floor(this.random() * c.length)];
      userId = pick.userId;
      displayName = pick.displayName;
    }
    return this.runAction(action, {
      userId,
      displayName: displayName ?? 'Yayıncı',
      variant: o.variant,
      intensity: 1,
      durationSec: o.durationSec ?? DEFAULT_ACTION_DURATION[action],
      priority: DEFAULT_ACTION_PRIORITY[action],
      label: 'Yönetici',
    }, now);
  }

  manualAnnounce(text: string, now = Date.now()): void {
    this.announcer.manual(sanitizeComment(text, 200), now);
  }

  /**
   * Yorumdan cinsiyet secimi: yorum yalnizca cinsiyet kelimesiyse ("KADIN") ya da en fazla uc kelimelik
   * ve bir katilma / takim kelimesiyle baslayip cinsiyet kelimesiyle bitiyorsa ("HALAY KADIN", "KIRMIZI ERKEK").
   * Sohbet icinde gecen kelimeler ("bu kiz cok guzel") sayilmaz.
   */
  genderFromText(text: string): Gender | null {
    const words = foldCommand(text).split(' ').filter(Boolean);
    if (words.length === 0 || words.length > 3) return null;
    const gw = this.deps.settings().game.genderWords;
    const last = words[words.length - 1];
    const has = (list: string[]) => list.some((k) => foldCommand(k) === last);
    const g: Gender | null = has(gw.f) ? 'f' : has(gw.m) ? 'm' : null;
    if (!g || words.length === 1) return g;
    const first = words[0];
    if (this.deps.rules.matchCommand(first)?.action === 'join') return g;
    const st = this.deps.settings();
    const teams = st.halat.teams;
    if ([...teams.red.keywords, ...teams.blue.keywords, ...st.cuval.keywords].some((k) => foldCommand(k) === first)) return g;
    return null;
  }

  /** Karakter cinsiyetini ayarlar (null: otomatik). Degistiyse true */
  setGender(userId: string, g: Gender | null, name?: string, now = Date.now()): boolean {
    const store = this.deps.genders;
    if (!store || (store.get(userId) ?? null) === g) return false;
    store.set(userId, g);
    this.markDirty();
    if (g && name) this.announcer.say('join', { name }, 0, now, GENDER_LINES[g]);
    return true;
  }

  // -------------------------------------------------------------------
  //  Hediye siralamasi (bu yayinda en cok hediye gonderenler)
  // -------------------------------------------------------------------

  private addToBoard(userId: string, name: string, rawAvatar: string | undefined, coins: number, now: number): void {
    if (coins <= 0) return;
    const avatarUrl = this.deps.settings().game.showAvatars ? this.deps.avatarUrl(rawAvatar) : undefined;
    const e = this.board.get(userId) ?? { userId, displayName: name, coins: 0, at: now };
    e.displayName = name;
    if (avatarUrl) e.avatarUrl = avatarUrl;
    e.coins += coins;
    e.at = now;
    this.board.set(userId, e);
    if (this.board.size > 5000) {
      // Bellek siniri: en az gonderenler atilir
      const low = [...this.board.values()].sort((a, b) => a.coins - b.coins).slice(0, 1000);
      for (const x of low) this.board.delete(x.userId);
    }
    this.markDirty();
  }

  /** Siralama: cok jeton once; esitse en son gonderen once ("son en cok hediye veren") */
  giftBoard(n = 5): GiftBoardEntry[] {
    return [...this.board.values()]
      .filter((e) => !this.deps.isBlocked(e.userId))
      .sort((a, b) => b.coins - a.coins || b.at - a.at)
      .slice(0, n)
      .map((e) => ({ ...e }));
  }

  /** Siralama ve katilimcilarin hediye degerleri birlikte sifirlanir (ortadaki secimi tutarli kalsin) */
  resetGiftBoard(): void {
    this.board.clear();
    this.participants.resetGiftValues();
    this.markDirty();
  }

  /**
   * TikTok yayinina baglanildi. Farkli bir yayinsa (yeni oda) hediye siralamasi sifirlanir; ayni yayina yeniden
   * baglanmada korunur. Ilk bilgi (henuz oda bilinmiyorsa) mevcut siralamayi bu yayina ait sayar.
   * @returns siralama sifirlandiysa true
   */
  setLiveRoom(roomId: string): boolean {
    if (!roomId || roomId === this.boardRoom) return false;
    const prev = this.boardRoom;
    this.boardRoom = roomId;
    if (prev === null) return false;
    this.resetGiftBoard();
    return true;
  }

  snapshot(now = Date.now()): GameStateSnapshot {
    const gender = (id: string) => this.deps.genders?.get(id);
    return {
      status: this.status,
      serverTime: now,
      chain: this.participants.chain.map((p) => ({ ...p, gender: gender(p.userId) })),
      leaderId: this.participants.effectiveLeaderId(),
      queue: this.participants.queue.slice(0, 50).map((q) => ({ ...q })),
      capacity: this.deps.settings().game.capacity,
      effects: this.scheduler.active.map((e) => ({ ...e })),
      musicians: { drummer: { ...this.musicians.drummer }, zurna: { ...this.musicians.zurna } },
      likeMeter: { value: this.likeMeter, target: this.deps.settings().likes.meterTarget },
      lastJoin: this.lastJoin,
      lastGift: this.lastGift,
      taki: { ...this.taki },
      tavafDone: this.tavafDone,
      ramyDone: this.ramyDone,
      giftBoard: this.giftBoard(5),
      version: this.version,
    };
  }

  queueLength(): number {
    return this.participants.queue.length;
  }

  exportRoster(now = Date.now()): RosterSnapshot {
    return { ...this.participants.exportRoster(now), taki: { ...this.taki }, board: this.giftBoard(300), boardRoom: this.boardRoom ?? undefined };
  }

  /**
   * Onceki calismadan kalan kadroyu geri yukler (zincir, sira, halay basi).
   * Simulasyon katilimcilari ve bu arada engellenen kullanicilar alinmaz; kapasite yeniden uygulanir.
   * @returns geri yuklenen zincir + sira sayilari; kayit gecersiz/eskiyse null
   */
  restoreRoster(raw: unknown, now = Date.now()): { chain: number; queue: number } | null {
    const r = parseRoster(raw, now);
    if (!r) return null;
    const n = this.participants.importRoster(r, now, (p) => p.source !== 'simulation' && !this.deps.isBlocked(p.userId));
    if (r.taki) this.taki = { ...r.taki };
    this.board.clear();
    this.boardRoom = r.boardRoom ?? null;
    if (r.board && r.board.length) {
      for (const e of r.board) if (!this.deps.isBlocked(e.userId)) this.board.set(e.userId, { ...e });
    } else {
      // Eski bicimli kayit: siralama, kadrodakilerin hediye toplamlarindan baslar
      for (const p of r.chain) if (p.giftValue > 0) this.board.set(p.userId, { userId: p.userId, displayName: p.displayName, avatarUrl: p.avatarUrl, coins: p.giftValue, at: p.lastActiveAt });
      for (const q of r.queue) if (q.info.giftValue > 0) this.board.set(q.userId, { userId: q.userId, displayName: q.displayName, avatarUrl: q.info.avatarUrl, coins: q.info.giftValue, at: q.enqueuedAt });
    }
    this.participants.enforceCapacity(now);
    this.participants.fillFromQueue(now);
    for (const p of this.participants.chain) this.knownNames.set(p.userId, p.displayName);
    this.version++;
    this.markDirty();
    return n > 0 || this.participants.queue.length > 0 ? { chain: this.participants.chain.length, queue: this.participants.queue.length } : null;
  }
}
