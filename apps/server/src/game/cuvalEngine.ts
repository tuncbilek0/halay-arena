import { EventEmitter } from 'node:events';
import {
  foldCommand,
  hashString,
  type CuvalChampion,
  type CuvalRunner,
  type CuvalSettings,
  type CuvalSnapshot,
  type FxEvent,
  type Gender,
  type LiveUser,
  type Settings,
} from '@halay/shared';
import type { ProcessedEvent } from '../pipeline/pipeline';
import { Announcer, type AnnounceTemplates } from './announcer';

export interface CuvalEngineDeps {
  settings: () => Settings;
  isBlocked: (userId: string) => boolean;
  /** Temizlenmis / filtrelenmis gorunen ad */
  nameFor: (user: LiveUser) => string;
  /** Avatar URL'sini guvenli proxy adresine cevirir; izin yoksa undefined */
  avatarUrl: (raw: string | undefined) => string | undefined;
  random?: () => number;
  genderOf?: (userId: string) => Gender | undefined;
}

type Events = { state: []; fx: [FxEvent] };

export interface CuvalSaved {
  savedAt: number;
  race: number;
  champions: { userId: string; displayName: string; avatarUrl?: string; wins: number }[];
}

interface Member {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  seed: number;
  joinedAt: number;
  lastActiveAt: number;
  lastCommentAt: number;
  /** En son kostugu yaris (0: hic kosmadi, -1: hediye gonderdi, siradaki yarista oncelikli) */
  lastRace: number;
  /** Bu yaris icin "siradasin" denildi mi */
  queuedFor: number;
}

interface Runner {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  seed: number;
  lane: number;
  bot: boolean;
  gender?: Gender;
  pos: number;
  /** Destekten biriken, henuz kosulmamis mesafe (m) */
  pending: number;
  speed: number;
  turboUntil: number;
  timeMs?: number;
  place?: number;
  /** Yapay yarisci: hiz carpani ve dalga evresi */
  skill: number;
  phase: number;
}

/** Bu sureden uzun sessiz kalan uye sonraki yarislara secilmez (ms) */
const IDLE_MS = 5 * 60_000;
const COMMENT_COOLDOWN = 1500;
/** "3, 2, 1, BASLA" (ms) */
export const CUVAL_COUNTDOWN_MS = 3500;
/** Bu jetondan buyuk hediyeler bir sure ust hizi arttirir */
const TURBO_COINS = 99;
const TURBO_MS = 4000;
const TURBO_MUL = 1.4;
/** Birinci bitirdikten sonra yaris en gec bu kadar surer (ms) */
const AFTER_WINNER_MS = 15_000;
/** Biriken mesafenin hiza donusmesi: hiz = taban + (ust - taban) * (1 - e^(-biriken / PENDING_SCALE)) */
const PENDING_SCALE = 3;
const MAX_PENDING_TRACKS = 1.2;
const MAX_MEMBERS = 5000;

const BOTS: { name: string; g: Gender }[] = [
  { name: 'Çoban Ali', g: 'm' },
  { name: 'Terzi Ayşe', g: 'f' },
  { name: 'Bakkal Veli', g: 'm' },
  { name: 'Ebe Hatice', g: 'f' },
  { name: 'Fırıncı Cemal', g: 'm' },
  { name: 'Çiftçi Fadime', g: 'f' },
  { name: 'Berber Rıza', g: 'm' },
  { name: 'Öğretmen Zehra', g: 'f' },
  { name: 'Değirmenci Osman', g: 'm' },
  { name: 'Muhtar Hasan', g: 'm' },
];

/** Cuval yarisi spiker cumleleri */
const CUVAL: Record<'join' | 'queued' | 'gift' | 'turbo' | 'start' | 'ready' | 'lead' | 'first' | 'second' | 'third' | 'botWin' | 'timeout', string[]> = {
  join: ['{name} çuvala girdi!', '{name} yarışa katıldı, çuvalını kaptı!', 'Yeni yarışçı: {name}!', '{name} kulvarda, hazır!', '{name} de çuvalda, yarış kızışıyor!'],
  queued: ['{name} sıradaki yarışta koşacak!', '{name}, kulvarlar dolu; bir sonraki yarış senin!'],
  gift: ['{name} {gift} gönderdi, çuval uçuyor!', '{gift} geldi! {name} hızlanıyor!', 'Sağ ol {name}! {gift} ile çuvalın coştu!'],
  turbo: ['{gift} geldi! {name} turbo modunda!', '{name} uçuyor! {gift} ile turbo!', 'Vay be! {name} {gift} ile roket gibi!'],
  ready: ['Yerlerinize... Hazır...', 'Çuvallar sıkı tutulsun... Hazır...'],
  start: ['Başla! Beğen, yorum yaz, çuvalını zıplat!', 'Ve yarış başladı! Beğeniler hız veriyor!', 'Başladı! Hadi bakalım, kim önce varacak?'],
  lead: ['{name} öne geçti!', 'Önde artık {name} var!', '{name} liderliği aldı!'],
  first: ['Ve birinci {name}! Bitiş çizgisini ilk o geçti!', '{name} kazandı! Büyük alkış!', 'Kazanan {name}! Çuvalın şampiyonu!'],
  second: ['{name} ikinci!', 'İkinci sırada {name}!'],
  third: ['{name} üçüncü, kürsüde!', 'Üçüncü {name}!'],
  botWin: ['Bu yarışı köylü {name} kazandı! Hadi, siz de yarışın!', '{name} hepinizi geçti! Beğenilerle intikam alın!'],
  timeout: ['Süre doldu! En öndeki {name} kazandı!'],
};

const HYPE: AnnounceTemplates = {
  hype: [
    'Beğeni gönder, yarışçın zıplasın!',
    'Şu an {count} yarışçı var. Sen de katıl!',
    'Karakterin kadın mı erkek mi olsun? KADIN ya da ERKEK yaz!',
    'Yorum yazmak da yarışçını ilerletir!',
  ],
};

/**
 * Cuval yarisi (sunucu tarafinda yetkili durum).
 * - Izleyici yoruma katilma kelimesini (YARIŞ) yazinca uye olur; ilk katilimla lobi acilir, kulvarlar dolunca ya da
 *   sure bitince geri sayim, ardindan yaris baslar. Yaris surerken katilanlar siradaki yarisa girer.
 * - Yariscinin begeni / yorum / takip / paylasim / hediyeleri "biriken mesafe"ye eklenir; biriken mesafe ust hizla
 *   sinirli olarak kosulur. Buyuk hediye birkac saniye ust hizi arttirir.
 * - Bos kulvarlar istenirse koylu yariscilarla (yapay) doldurulur; boylece tek kisi de yarisabilir.
 */
export class CuvalEngine extends EventEmitter<Events> {
  private members = new Map<string, Member>();
  private runners: Runner[] = [];
  private wins = new Map<string, CuvalChampion>();
  private status: CuvalSnapshot['status'] = 'waiting';
  private race = 0;
  private endsAt = 0;
  private startedAt = 0;
  private finishedCount = 0;
  private firstFinishAt = 0;
  private lastFinishAt = 0;
  private leaderId: string | null = null;
  private leaderAnnouncedAt = 0;
  private podium: Runner[] = [];
  private lastGift: CuvalSnapshot['lastGift'];
  private lastTick = 0;
  private lastPrune = 0;
  private version = 0;
  private dirty = true;
  private readonly random: () => number;
  readonly announcer: Announcer;

  constructor(private readonly deps: CuvalEngineDeps) {
    super();
    this.random = deps.random ?? Math.random;
    this.announcer = new Announcer(
      () => deps.settings().announcer,
      (fx) => this.emit('fx', fx),
      this.random,
      HYPE,
    );
  }

  private get s(): CuvalSettings {
    return this.deps.settings().cuval;
  }

  private markDirty(): void {
    this.dirty = true;
    this.emit('state');
  }

  consumeDirty(): boolean {
    const d = this.dirty;
    this.dirty = false;
    return d;
  }

  private fx(e: Omit<Extract<FxEvent, { kind: 'cuval' }>, 'kind' | 'at'>, now: number): void {
    this.emit('fx', { kind: 'cuval', at: now, ...e });
  }

  // -------------------------------------------------------------------
  //  Katilim
  // -------------------------------------------------------------------

  /** Yorum bir katilma istegi mi */
  isJoinText(text: string): boolean {
    const t = foldCommand(text);
    if (!t) return false;
    return this.s.keywords.some((k) => {
      const kw = foldCommand(k);
      return !!kw && (t === kw || (kw.length >= 3 && t.startsWith(kw)));
    });
  }

  private upsert(user: LiveUser, now: number): { m: Member; isNew: boolean } {
    const name = this.deps.nameFor(user);
    const avatarUrl = this.deps.settings().game.showAvatars ? this.deps.avatarUrl(user.avatarUrl) : undefined;
    const existing = this.members.get(user.userId);
    if (existing) {
      existing.displayName = name;
      if (avatarUrl) existing.avatarUrl = avatarUrl;
      existing.lastActiveAt = now;
      const r = this.runner(user.userId);
      if (r) {
        r.displayName = name;
        if (avatarUrl) r.avatarUrl = avatarUrl;
      }
      return { m: existing, isNew: false };
    }
    if (this.members.size >= MAX_MEMBERS) this.pruneMembers(now, true);
    const m: Member = {
      userId: user.userId,
      displayName: name,
      avatarUrl,
      seed: hashString(user.userId),
      joinedAt: now,
      lastActiveAt: now,
      lastCommentAt: 0,
      lastRace: 0,
      queuedFor: 0,
    };
    this.members.set(user.userId, m);
    return { m, isNew: true };
  }

  private runner(userId: string): Runner | undefined {
    return this.runners.find((r) => r.userId === userId);
  }

  private humanRunners(): Runner[] {
    return this.runners.filter((r) => !r.bot);
  }

  private makeRunner(m: Member, lane: number): Runner {
    return {
      userId: m.userId,
      displayName: m.displayName,
      avatarUrl: m.avatarUrl,
      seed: m.seed,
      lane,
      bot: false,
      pos: 0,
      pending: 0,
      speed: 0,
      turboUntil: 0,
      skill: 1,
      phase: 0,
    };
  }

  private makeBot(i: number, lane: number): Runner {
    const b = BOTS[(i + this.race * 3) % BOTS.length];
    return {
      userId: `bot-${this.race}-${i}`,
      displayName: b.name,
      seed: hashString(`koylu-${b.name}`),
      lane,
      bot: true,
      gender: b.g,
      pos: 0,
      pending: 0,
      speed: 0,
      turboUntil: 0,
      skill: 0.8 + this.random() * 0.4,
      phase: this.random() * Math.PI * 2,
    };
  }

  /** Kulvar sirasi: ortadan disa (kamera ortaya bakar; gercek yariscilar ortada) */
  private laneOrder(): number[] {
    const n = this.s.lanes;
    const mid = (n - 1) / 2;
    const all = Array.from({ length: n }, (_, i) => i);
    return all.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
  }

  private freeLane(): number | null {
    const used = new Set(this.runners.map((r) => r.lane));
    return this.laneOrder().find((l) => !used.has(l)) ?? null;
  }

  /** Lobide bos kulvarlari koyluler doldurur (gercek yarisci gelince yerini bosaltir) */
  private fillBots(): void {
    const s = this.s;
    this.runners = this.runners.filter((r) => !r.bot);
    if (!s.bots) return;
    const want = Math.min(s.lanes, s.minRunners);
    let i = 0;
    while (this.runners.length < want) {
      const lane = this.freeLane();
      if (lane === null) break;
      this.runners.push(this.makeBot(i++, lane));
    }
    this.runners.sort((a, b) => a.lane - b.lane);
  }

  private join(user: LiveUser, now: number, viaGift = false): Member {
    const { m, isNew } = this.upsert(user, now);
    if (this.runner(m.userId)) return m;
    if (this.status === 'waiting') {
      this.startLobby(now);
      // startLobby secimi zaten yapti; secilmediyse (olagan disi) asagida siraya alinir
      if (this.runner(m.userId)) {
        this.announcer.say('join', { name: m.displayName }, 1, now, CUVAL.join);
        return m;
      }
    }
    if (this.status === 'lobby' && this.humanRunners().length < this.s.lanes) {
      const lane = this.freeLaneForHuman();
      if (lane !== null) {
        this.runners.push(this.makeRunner(m, lane));
        m.lastRace = this.race;
        this.fillBots();
        this.fx({ event: 'join', userId: m.userId, displayName: m.displayName, avatarUrl: m.avatarUrl }, now);
        this.announcer.say('join', { name: m.displayName }, 1, now, CUVAL.join);
        // Kulvarlar gercek yariscilarla dolduysa beklemeye gerek yok
        if (this.humanRunners().length >= this.s.lanes) this.endsAt = Math.min(this.endsAt, now + 3000);
        this.markDirty();
        return m;
      }
    }
    if (viaGift) m.lastRace = -1;
    if (m.queuedFor !== this.race) {
      m.queuedFor = this.race;
      this.fx({ event: 'queued', userId: m.userId, displayName: m.displayName, avatarUrl: m.avatarUrl }, now);
      if (isNew || viaGift) this.announcer.say('join', { name: m.displayName }, 0, now, CUVAL.queued);
      this.markDirty();
    }
    return m;
  }

  /** Gercek yarisci icin kulvar: bos kulvar ya da bir koylunun kulvari */
  private freeLaneForHuman(): number | null {
    const humanLanes = new Set(this.humanRunners().map((r) => r.lane));
    return this.laneOrder().find((l) => !humanLanes.has(l)) ?? null;
  }

  // -------------------------------------------------------------------
  //  Olaylar
  // -------------------------------------------------------------------

  /** Yariscinin destegi: yalnizca yaris surerken mesafeye donusur */
  private boost(r: Runner | undefined, meters: number): void {
    if (!r || r.bot || meters <= 0 || this.status !== 'running' || r.place) return;
    r.pending = Math.min(r.pending + meters, this.s.trackM * MAX_PENDING_TRACKS);
  }

  private touch(userId: string, now: number): void {
    const m = this.members.get(userId);
    if (m) m.lastActiveAt = now;
  }

  handle(ev: ProcessedEvent, now = Date.now()): void {
    if (this.deps.isBlocked(ev.user.userId)) return;
    const s = this.s;
    switch (ev.type) {
      case 'chat': {
        const r = this.runner(ev.user.userId);
        if (this.isJoinText(ev.text) && !r) {
          this.join(ev.user, now);
          return;
        }
        const m = this.members.get(ev.user.userId);
        if (!m) return;
        m.lastActiveAt = now;
        if (r && now - m.lastCommentAt >= COMMENT_COOLDOWN) {
          m.lastCommentAt = now;
          this.boost(r, s.commentPower);
        }
        return;
      }
      case 'gift': {
        // TikTok uyumlu mod: hediye hiz / turbo / oncelik vermez
        if (this.deps.settings().game.tiktokSafe) return;
        const coins = ev.diamondCount * ev.delta;
        const m = this.members.get(ev.user.userId) ?? this.join(ev.user, now, true);
        m.lastActiveAt = now;
        const r = this.runner(m.userId);
        // Yarista degilse siradaki yarista oncelik
        if (!r && m.lastRace !== -1) m.lastRace = -1;
        this.boost(r, coins * s.coinPower);
        const turbo = !!r && this.status === 'running' && !r.place && coins >= TURBO_COINS;
        if (turbo) r!.turboUntil = now + TURBO_MS;
        this.lastGift = { userId: m.userId, displayName: m.displayName, giftName: ev.giftName, count: ev.repeatCount, at: now };
        this.fx(
          { event: turbo ? 'turbo' : 'gift', userId: m.userId, displayName: m.displayName, avatarUrl: m.avatarUrl, giftName: ev.giftName, count: ev.delta, value: coins },
          now,
        );
        if (coins >= 5) this.announcer.say('gift', { name: m.displayName, gift: ev.giftName }, turbo ? 4 : 2, now, turbo ? CUVAL.turbo : CUVAL.gift);
        this.markDirty();
        return;
      }
      case 'like':
        this.touch(ev.user.userId, now);
        this.boost(this.runner(ev.user.userId), ev.likeCount * s.likePower);
        return;
      case 'follow':
        this.touch(ev.user.userId, now);
        this.boost(this.runner(ev.user.userId), s.followPower);
        return;
      case 'share':
        this.touch(ev.user.userId, now);
        this.boost(this.runner(ev.user.userId), s.sharePower);
        return;
      default:
        return;
    }
  }

  // -------------------------------------------------------------------
  //  Yaris akisi
  // -------------------------------------------------------------------

  /** Sonraki yarisin kadrosu: en uzun suredir kosmayanlar once, sonra son etkinlik */
  private pickLineup(now: number): Member[] {
    const active = [...this.members.values()].filter((m) => now - m.lastActiveAt <= IDLE_MS);
    active.sort((a, b) => a.lastRace - b.lastRace || b.lastActiveAt - a.lastActiveAt || a.joinedAt - b.joinedAt);
    return active.slice(0, this.s.lanes);
  }

  private startLobby(now: number): void {
    this.race++;
    this.status = 'lobby';
    this.endsAt = now + this.s.lobbySec * 1000;
    this.startedAt = 0;
    this.finishedCount = 0;
    this.firstFinishAt = 0;
    this.lastFinishAt = 0;
    this.leaderId = null;
    this.podium = [];
    const order = this.laneOrder();
    const lineup = this.pickLineup(now);
    this.runners = lineup.map((m, i) => {
      m.lastRace = this.race;
      return this.makeRunner(m, order[i]);
    });
    this.fillBots();
    for (const m of lineup) this.fx({ event: 'join', userId: m.userId, displayName: m.displayName, avatarUrl: m.avatarUrl }, now);
    if (this.humanRunners().length >= this.s.lanes) this.endsAt = Math.min(this.endsAt, now + 3000);
    this.version++;
    this.fx({ event: 'lobby', value: this.race }, now);
    const kw = this.s.keywords[0] ?? 'YARIŞ';
    this.announcer.say('show', {}, 3, now, [`${this.race}. yarış için kulvarlar açıldı! ${kw} yaz, çuvala gir!`, `Yeni yarış geliyor! ${kw} yazan çuvala girer!`]);
    this.markDirty();
  }

  private startCountdown(now: number): void {
    // Lobide birikmis "kulvarda" anonslari yaris sirasinda okunmasin
    this.announcer.drop('join');
    this.status = 'countdown';
    this.endsAt = now + CUVAL_COUNTDOWN_MS;
    this.fx({ event: 'countdown', value: this.race }, now);
    this.announcer.say('show', {}, 6, now, CUVAL.ready);
    this.markDirty();
  }

  private startRace(now: number): void {
    this.status = 'running';
    this.startedAt = now;
    this.endsAt = now + this.s.maxRaceSec * 1000;
    for (const r of this.runners) {
      r.pos = 0;
      r.pending = 0;
      r.speed = 0;
      r.turboUntil = 0;
      r.place = undefined;
      r.timeMs = undefined;
    }
    this.fx({ event: 'start', value: this.race }, now);
    this.announcer.say('show', {}, 6, now, CUVAL.start);
    this.markDirty();
  }

  private ranking(): Runner[] {
    return [...this.runners].sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || b.pos - a.pos || a.lane - b.lane);
  }

  private finishRace(now: number, timeout: boolean): void {
    this.status = 'finished';
    this.endsAt = now + this.s.breakSec * 1000;
    const ranked = this.ranking();
    // Bitiremeyenler konumlarina gore siralanir
    let place = this.finishedCount;
    for (const r of ranked) if (!r.place) r.place = ++place;
    this.podium = ranked.slice(0, 3);
    const winner = ranked[0];
    if (winner && !winner.bot) {
      const c = this.wins.get(winner.userId) ?? { userId: winner.userId, displayName: winner.displayName, avatarUrl: winner.avatarUrl, wins: 0 };
      c.wins++;
      c.displayName = winner.displayName;
      if (winner.avatarUrl) c.avatarUrl = winner.avatarUrl;
      this.wins.set(winner.userId, c);
    }
    if (winner && timeout && winner.timeMs === undefined) this.announcer.say('show', { name: winner.displayName }, 6, now, CUVAL.timeout);
    this.fx({ event: 'race_end', userId: winner?.userId, displayName: winner?.displayName, avatarUrl: winner?.avatarUrl, value: this.race }, now);
    this.markDirty();
  }

  private onFinish(r: Runner, now: number): void {
    r.pos = this.s.trackM;
    r.place = ++this.finishedCount;
    r.timeMs = now - this.startedAt;
    r.speed = 0;
    r.pending = 0;
    this.lastFinishAt = now;
    if (r.place === 1) this.firstFinishAt = now;
    this.fx({ event: 'finish', userId: r.userId, displayName: r.displayName, avatarUrl: r.avatarUrl, place: r.place, value: r.timeMs }, now);
    const list = r.place === 1 ? (r.bot ? CUVAL.botWin : CUVAL.first) : r.place === 2 ? CUVAL.second : r.place === 3 ? CUVAL.third : null;
    if (list) this.announcer.say('show', { name: r.displayName }, r.place === 1 ? 8 : 5 - r.place, now, list);
  }

  private step(dt: number, now: number): void {
    const s = this.s;
    const t = (now - this.startedAt) / 1000;
    for (const r of this.runners) {
      if (r.place) continue;
      let v: number;
      if (r.bot) {
        // Dalgali hiz: arada hizlanip yavaslar (insan gibi), ortalamasi botSpeed * beceri
        const wave = 0.75 + 0.35 * Math.sin(r.phase + t * 0.9) + 0.15 * Math.sin(r.phase * 2.3 + t * 2.1);
        v = Math.max(0.12, s.botSpeed * r.skill * wave);
      } else {
        const top = s.maxSpeed * (now < r.turboUntil ? TURBO_MUL : 1);
        const extra = Math.max(0, top - s.baseSpeed) * (1 - Math.exp(-r.pending / PENDING_SCALE));
        v = s.baseSpeed + extra;
        r.pending = Math.max(0, r.pending - extra * dt);
      }
      r.speed = v;
      r.pos += v * dt;
      if (r.pos >= s.trackM) this.onFinish(r, now);
    }
    // Onde olan degisti mi (gercek yariscilar icin, sik degil)
    const lead = this.ranking()[0];
    if (lead && lead.userId !== this.leaderId && lead.pos > 3 && !lead.place) {
      const prev = this.leaderId;
      this.leaderId = lead.userId;
      if (prev && !lead.bot && now - this.leaderAnnouncedAt > 6000) {
        this.leaderAnnouncedAt = now;
        this.announcer.say('leader', { name: lead.displayName }, 3, now, CUVAL.lead);
      }
    }
  }

  tick(now = Date.now()): void {
    const gap = this.lastTick ? now - this.lastTick : 0;
    // Mod bir sure kapali kaldiysa sureler o kadar uzar; yaris kendiliginden bitmez
    if (gap > 2000 && this.status !== 'waiting') {
      this.endsAt += gap;
      if (this.startedAt) this.startedAt += gap;
      if (this.firstFinishAt) this.firstFinishAt += gap;
      if (this.lastFinishAt) this.lastFinishAt += gap;
      for (const r of this.runners) if (r.turboUntil) r.turboUntil += gap;
    }
    const dt = Math.min(1, gap / 1000);
    this.lastTick = now;
    switch (this.status) {
      case 'lobby':
        if (now >= this.endsAt) {
          if (this.humanRunners().length > 0) this.startCountdown(now);
          else this.toWaiting();
        }
        break;
      case 'countdown':
        if (now >= this.endsAt) this.startRace(now);
        break;
      case 'running': {
        if (dt > 0) this.step(dt, now);
        const humans = this.humanRunners();
        const allHumansDone = humans.length > 0 && humans.every((r) => r.place);
        const allDone = this.runners.every((r) => r.place);
        if (allDone || (allHumansDone && now - this.lastFinishAt >= 2000) || (this.finishedCount >= 3 && now - this.lastFinishAt >= 3000)) {
          this.finishRace(now, false);
        } else if (this.firstFinishAt && now - this.firstFinishAt >= AFTER_WINNER_MS) {
          this.finishRace(now, false);
        } else if (now >= this.endsAt) {
          this.finishRace(now, true);
        } else {
          this.markDirty();
        }
        break;
      }
      case 'finished':
        if (now >= this.endsAt) {
          const anyone = [...this.members.values()].some((m) => now - m.lastActiveAt <= IDLE_MS);
          if (this.s.autoNext && anyone) this.startLobby(now);
          else this.toWaiting();
        }
        break;
      default:
        break;
    }
    this.announcer.tick(now, { participants: this.humanRunners().length });
    if (now - this.lastPrune > 60_000) {
      this.lastPrune = now;
      this.pruneMembers(now);
    }
  }

  private toWaiting(): void {
    this.status = 'waiting';
    this.runners = [];
    this.podium = [];
    this.markDirty();
  }

  /** Uzun suredir sessiz uyeleri unutur (bellek siniri) */
  private pruneMembers(now: number, force = false): void {
    for (const [id, m] of this.members) {
      if (this.runner(id)) continue;
      if (now - m.lastActiveAt > (force ? IDLE_MS : 3 * IDLE_MS)) this.members.delete(id);
    }
  }

  // -------------------------------------------------------------------
  //  Yonetici islemleri
  // -------------------------------------------------------------------

  /** Mevcut yarisi birakip yeni lobi acar (kimse yoksa beklemeye gecer) */
  newRace(now = Date.now()): void {
    const anyone = [...this.members.values()].some((m) => now - m.lastActiveAt <= IDLE_MS);
    if (anyone) this.startLobby(now);
    else this.toWaiting();
  }

  /** Lobideyse geri sayimi hemen baslatir */
  startNow(now = Date.now()): boolean {
    if (this.status !== 'lobby' || this.humanRunners().length === 0) return false;
    this.startCountdown(now);
    return true;
  }

  resetChampions(): void {
    this.wins.clear();
    this.markDirty();
  }

  resetAll(): void {
    this.members.clear();
    this.runners = [];
    this.wins.clear();
    this.podium = [];
    this.status = 'waiting';
    this.race = 0;
    this.lastGift = undefined;
    this.announcer.reset();
    this.version++;
    this.markDirty();
  }

  removeMember(userId: string): boolean {
    const had = this.members.delete(userId);
    const before = this.runners.length;
    this.runners = this.runners.filter((r) => r.userId !== userId);
    if (this.status === 'lobby' && this.runners.length !== before) this.fillBots();
    if (had || this.runners.length !== before) this.markDirty();
    return had;
  }

  /** Test paneli: rastgele bir gercek yarisci (yoksa null) */
  pickRunner(): { userId: string; displayName: string } | null {
    const list = this.humanRunners();
    if (!list.length) return null;
    const r = list[Math.floor(this.random() * list.length)];
    return { userId: r.userId, displayName: r.displayName };
  }

  // -------------------------------------------------------------------
  //  Kalici kayit (sampiyonlar)
  // -------------------------------------------------------------------

  exportState(now = Date.now()): CuvalSaved {
    return { savedAt: now, race: this.race, champions: [...this.wins.values()].map((c) => ({ ...c })) };
  }

  restoreState(raw: unknown, now = Date.now(), maxAgeMs = 6 * 3600_000): number {
    if (!raw || typeof raw !== 'object') return 0;
    const r = raw as Partial<CuvalSaved>;
    if (typeof r.savedAt !== 'number' || now - r.savedAt > maxAgeMs || now < r.savedAt - 60_000) return 0;
    const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    this.race = int(r.race);
    this.wins.clear();
    for (const c of Array.isArray(r.champions) ? r.champions.slice(0, 2000) : []) {
      if (!c || typeof c.userId !== 'string' || !c.userId || c.userId.length > 64 || this.deps.isBlocked(c.userId)) continue;
      const wins = int(c.wins);
      if (!wins) continue;
      this.wins.set(c.userId, {
        userId: c.userId,
        displayName: typeof c.displayName === 'string' ? c.displayName.slice(0, 40) : 'Misafir',
        avatarUrl: typeof c.avatarUrl === 'string' && c.avatarUrl.startsWith('/api/avatar') ? c.avatarUrl : undefined,
        wins,
      });
    }
    this.markDirty();
    return this.wins.size;
  }

  // -------------------------------------------------------------------
  //  Durum
  // -------------------------------------------------------------------

  private view(r: Runner, now: number): CuvalRunner {
    const turbo = r.turboUntil > now ? 1 : Math.min(1, r.pending / (PENDING_SCALE * 3));
    return {
      userId: r.userId,
      displayName: r.displayName,
      avatarUrl: r.avatarUrl,
      gender: r.bot ? r.gender : this.deps.genderOf?.(r.userId),
      seed: r.seed,
      lane: r.lane,
      bot: r.bot,
      pos: Math.round(r.pos * 1000) / 1000,
      speed: Math.round(r.speed * 1000) / 1000,
      turbo: Math.round(turbo * 100) / 100,
      timeMs: r.timeMs,
      place: r.place,
    };
  }

  snapshot(now = Date.now()): CuvalSnapshot {
    const champions = [...this.wins.values()].sort((a, b) => b.wins - a.wins || a.displayName.localeCompare(b.displayName, 'tr')).slice(0, 5);
    const inRace = new Set(this.runners.map((r) => r.userId));
    const waiting = [...this.members.values()].filter((m) => !inRace.has(m.userId) && now - m.lastActiveAt <= IDLE_MS).length;
    return {
      status: this.status,
      race: this.race,
      serverTime: now,
      endsAt: this.endsAt,
      startedAt: this.startedAt,
      trackM: this.s.trackM,
      lanes: this.s.lanes,
      runners: this.runners.map((r) => this.view(r, now)),
      waiting,
      podium: this.podium.map((r) => this.view(r, now)),
      champions: champions.map((c) => ({ ...c })),
      lastGift: this.lastGift,
      version: this.version,
    };
  }

  /** Disaridan degisen gorunum bilgisi (karakter cinsiyeti) icin yeniden yayin */
  touchView(): void {
    this.markDirty();
  }

  memberCount(): number {
    return this.members.size;
  }
}
