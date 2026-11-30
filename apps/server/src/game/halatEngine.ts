import { EventEmitter } from 'node:events';
import {
  HALAT_TEAMS,
  foldCommand,
  hashString,
  type FxEvent,
  type Gender,
  type HalatMember,
  type HalatSnapshot,
  type HalatTeamId,
  type LiveUser,
  type Settings,
} from '@halay/shared';
import type { ProcessedEvent } from '../pipeline/pipeline';
import { Announcer, type AnnounceTemplates } from './announcer';

export interface HalatEngineDeps {
  settings: () => Settings;
  isBlocked: (userId: string) => boolean;
  /** Temizlenmis / filtrelenmis gorunen ad */
  nameFor: (user: LiveUser) => string;
  /** Avatar URL'sini guvenli proxy adresine cevirir; izin yoksa undefined */
  avatarUrl: (raw: string | undefined) => string | undefined;
  random?: () => number;
  /** Izleyicinin sectigi karakter cinsiyeti */
  genderOf?: (userId: string) => Gender | undefined;
}

type Events = { state: []; fx: [FxEvent] };

export interface HalatSaved {
  savedAt: number;
  round: number;
  score: Record<HalatTeamId, number>;
  members: { userId: string; displayName: string; avatarUrl?: string; team: HalatTeamId; total: number; joinedAt: number }[];
}

interface Member extends HalatMember {
  team: HalatTeamId;
  /** Toplam (tum turlar) katki */
  total: number;
  lastCommentAt: number;
  switchedAt: number;
}

/** Cekis "momentumu"nun yari omru benzeri sonumleme suresi (sn): katkilar birkac saniye etkili */
const PULL_TAU = 3;
/** Az katkida bayrak yavas kaysin diye eklenen taban (guc birimi) */
const PULL_BASE = 18;
/** Bu jetondan buyuk hediyeler bayragi aninda bir miktar kaydirir */
const SURGE_COINS = 99;
const TEAM_SWITCH_COOLDOWN = 20_000;
const COMMENT_COOLDOWN = 2_000;
const MAX_MEMBERS_IN_SNAPSHOT = 24;

/** Halat cekme spiker cumleleri ({team} = takim adi) */
const HALAT: Record<'join' | 'gift' | 'lead' | 'near' | 'win' | 'draw' | 'start', string[]> = {
  join: [
    '{name} {team} takımına katıldı!',
    '{name} ipe asıldı, {team} güçleniyor!',
    'Bir kişi daha {team} takımında: {name}!',
    '{team} takımına yeni güç: {name}!',
  ],
  gift: [
    '{name} {team} takımına {gift} ile güç verdi!',
    '{gift} geldi! {team} takımı coştu, sağ ol {name}!',
    '{name} sayesinde {team} bastırıyor!',
    'Bir alkış da {name} için! {team} takımına büyük destek!',
  ],
  lead: ['{team} takımı öne geçti!', 'İp {team} tarafına kayıyor!', '{team} bastırıyor, diğer takım nerede?'],
  near: ['{team} kazanmak üzere! Son bir gayret!', 'Bayrak {team} çizgisine çok yakın!', '{team} takımı turu almak üzere, yetişin!'],
  win: ['Turu {team} takımı kazandı! Tebrikler!', '{team} çekti, aldı! Büyük alkış!', 'Ve kazanan {team} takımı!'],
  draw: ['Süre doldu, tur berabere bitti!'],
  start: [
    'Yeni tur başlıyor! Takımını seç, ipe asıl!',
    'Hazır mısınız? Yeni tur başladı, hadi çekin!',
    'Yeni tur! Yorum ve beğenilerle takımına güç ver!',
  ],
};

/** Bilek guresi spiker cumleleri (ayni takim / guc altyapisi) */
const BILEK: typeof HALAT = {
  join: [
    '{name} {team} takımına katıldı!',
    '{name} {team} pehlivanının arkasında!',
    'Bir kişi daha {team} takımında: {name}!',
    '{team} takımına yeni güç: {name}!',
  ],
  gift: [
    '{name} {team} pehlivanına {gift} ile güç verdi!',
    '{gift} geldi! {team} bileği bastırıyor, sağ ol {name}!',
    '{name} sayesinde {team} pehlivanı coştu!',
    'Bir alkış da {name} için! {team} takımına büyük destek!',
  ],
  lead: ['{team} bileği yatırıyor!', 'Bilek {team} tarafına eğildi!', '{team} pehlivanı bastırıyor!'],
  near: ['{team} masaya yapıştırmak üzere! Son bir gayret!', 'Bilek neredeyse masada! {team} kazanmak üzere!', '{team} pehlivanı son hamlede, yetişin!'],
  win: ['{team} bileği büktü! Tebrikler!', 'Masaya yapıştırdı! Kazanan {team}!', 'Ve kazanan {team} takımı! Büyük alkış!'],
  draw: ['Süre doldu, bilekler kilitli kaldı: berabere!'],
  start: [
    'Pehlivanlar masada! Takımını seç, güç ver!',
    'Hazır mısınız? Yeni tur başladı, bastırın!',
    'Yeni tur! Yorum ve beğenilerle pehlivanına güç ver!',
  ],
};

const HYPE_BILEK: AnnounceTemplates = {
  hype: [
    'Hangi takımdasın? Takım adını yaz, pehlivanına güç ver!',
    'Beğeniler pehlivanının bileğine güç veriyor, durmayın!',
    'Turun en çok güç vereni bir sonraki turda masaya oturur!',
    'Karakterin kadın mı erkek mi olsun? KADIN ya da ERKEK yaz!',
  ],
};

const HYPE: AnnounceTemplates = {
  hype: [
    'Hangi takımdasın? Takım adını yaz, ipe asıl!',
    'Beğeniler takımına güç veriyor, durmayın!',
    'Şu an {count} kişi ipte. Sen de katıl!',
    'Karakterin kadın mı erkek mi olsun? KADIN ya da ERKEK yaz!',
  ],
};

/**
 * Halat cekme oyunu (sunucu tarafinda yetkili durum).
 * - Izleyici yoruma takim anahtar kelimesini yazinca o takima katilir (degistirebilir).
 * - Uyelerin yorum / begeni / takip / paylasim ve hediyeleri takimin anlik cekisine eklenir.
 * - Bayrak, anlik cekisi ustun olan takima dogru kayar; cizgiye ulasinca ya da sure bitince tur biter.
 */
export class HalatEngine extends EventEmitter<Events> {
  private members = new Map<string, Member>();
  private status: HalatSnapshot['status'] = 'waiting';
  private round = 1;
  private endsAt = 0;
  private rope = 0;
  private pull: Record<HalatTeamId, number> = { red: 0, blue: 0 };
  private power: Record<HalatTeamId, number> = { red: 0, blue: 0 };
  private score: Record<HalatTeamId, number> = { red: 0, blue: 0 };
  private winner: HalatTeamId | null = null;
  /** Bilek guresi: tur boyunca masadaki guresci */
  private captain: Record<HalatTeamId, string | null> = { red: null, blue: null };
  private lastGift: HalatSnapshot['lastGift'];
  private leading: HalatTeamId | null = null;
  private nearAnnounced = false;
  private lastTick = 0;
  private version = 0;
  private dirty = true;
  private readonly random: () => number;
  readonly announcer: Announcer;

  constructor(private readonly deps: HalatEngineDeps) {
    super();
    this.random = deps.random ?? Math.random;
    this.announcer = new Announcer(
      () => deps.settings().announcer,
      (fx) => this.emit('fx', fx),
      this.random,
      () => (deps.settings().mode === 'bilek' ? HYPE_BILEK : HYPE),
    );
  }

  private get s() {
    return this.deps.settings().halat;
  }

  /** Spiker cumleleri: halat cekme ya da bilek guresi */
  private get L(): typeof HALAT {
    return this.deps.settings().mode === 'bilek' ? BILEK : HALAT;
  }

  private teamName(t: HalatTeamId): string {
    return this.s.teams[t].name;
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

  private fx(e: Omit<Extract<FxEvent, { kind: 'halat' }>, 'kind' | 'at'>, now: number): void {
    this.emit('fx', { kind: 'halat', at: now, ...e });
  }

  // -------------------------------------------------------------------
  //  Takimlar
  // -------------------------------------------------------------------

  /** Yorumun hangi takima katilma istegi oldugunu bulur (yoksa null) */
  teamForText(text: string): HalatTeamId | null {
    const t = foldCommand(text);
    if (!t) return null;
    for (const team of HALAT_TEAMS) {
      for (const k of this.s.teams[team].keywords) {
        const kw = foldCommand(k);
        if (!kw) continue;
        // Kisa anahtarlar (1, 2) tam eslesmeli; uzunlar mesajin basinda da olabilir ("KIRMIZI takim!", "MAVİLER")
        if (t === kw || (kw.length >= 3 && t.startsWith(kw))) return team;
      }
    }
    return null;
  }

  private smallerTeam(): HalatTeamId {
    const c = { red: 0, blue: 0 };
    for (const m of this.members.values()) c[m.team]++;
    if (c.red === c.blue) return this.random() < 0.5 ? 'red' : 'blue';
    return c.red < c.blue ? 'red' : 'blue';
  }

  private join(user: LiveUser, team: HalatTeamId, now: number): Member {
    const existing = this.members.get(user.userId);
    const name = this.deps.nameFor(user);
    const showAvatars = this.deps.settings().game.showAvatars;
    const avatarUrl = showAvatars ? this.deps.avatarUrl(user.avatarUrl) : undefined;
    if (existing) {
      existing.displayName = name;
      if (avatarUrl) existing.avatarUrl = avatarUrl;
      if (existing.team !== team && now - existing.switchedAt >= TEAM_SWITCH_COOLDOWN) {
        existing.team = team;
        existing.switchedAt = now;
        existing.power = 0;
        this.fx({ event: 'join', team, userId: user.userId, displayName: name, avatarUrl }, now);
        this.announcer.say('join', { name, team: this.teamName(team) }, 1, now, this.L.join);
        this.markDirty();
      }
      return existing;
    }
    const m: Member = {
      userId: user.userId,
      displayName: name,
      avatarUrl,
      seed: hashString(user.userId),
      power: 0,
      joinedAt: now,
      team,
      total: 0,
      lastCommentAt: 0,
      switchedAt: now,
    };
    this.members.set(user.userId, m);
    this.fx({ event: 'join', team, userId: user.userId, displayName: name, avatarUrl }, now);
    this.announcer.say('join', { name, team: this.teamName(team) }, 1, now, this.L.join);
    if (this.status === 'waiting') this.startRound(now);
    // Bos takima ilk gelen hemen masaya oturur (bilek guresi)
    this.ensureCaptains();
    this.markDirty();
    return m;
  }

  /** Katkiyi takimin cekisine ve kisinin puanina ekler */
  private contribute(m: Member, amount: number): void {
    if (amount <= 0) return;
    m.power += amount;
    m.total += amount;
    if (this.status !== 'running') return;
    this.pull[m.team] += amount;
    this.power[m.team] += amount;
    this.markDirty();
  }

  // -------------------------------------------------------------------
  //  Olaylar
  // -------------------------------------------------------------------

  handle(ev: ProcessedEvent, now = Date.now()): void {
    if (this.deps.isBlocked(ev.user.userId)) return;
    const s = this.s;
    switch (ev.type) {
      case 'chat': {
        const team = this.teamForText(ev.text);
        if (team) {
          this.join(ev.user, team, now);
          return;
        }
        const m = this.members.get(ev.user.userId);
        if (m && now - m.lastCommentAt >= COMMENT_COOLDOWN) {
          m.lastCommentAt = now;
          this.contribute(m, s.commentPower);
        }
        return;
      }
      case 'gift': {
        // TikTok uyumlu mod: hediye takima guc vermez, kimseyi takima yazmaz
        if (this.deps.settings().game.tiktokSafe) return;
        const coins = ev.diamondCount * ev.delta;
        // Takim secmemis hediye gonderen az kisili takima yazilir
        const m = this.members.get(ev.user.userId) ?? this.join(ev.user, this.smallerTeam(), now);
        this.contribute(m, coins * s.coinPower);
        this.lastGift = { userId: m.userId, displayName: m.displayName, giftName: ev.giftName, count: ev.repeatCount, team: m.team, at: now };
        const big = coins >= SURGE_COINS && this.status === 'running';
        if (big) {
          // Buyuk hediye: bayrak aninda bir miktar kayar
          const dir = m.team === 'blue' ? 1 : -1;
          this.rope = Math.max(-1, Math.min(1, this.rope + dir * Math.min(0.25, coins / 1500)));
        }
        this.fx(
          { event: big ? 'surge' : 'gift', team: m.team, userId: m.userId, displayName: m.displayName, avatarUrl: m.avatarUrl, giftName: ev.giftName, count: ev.delta, value: coins },
          now,
        );
        if (coins >= 5) this.announcer.say('gift', { name: m.displayName, gift: ev.giftName, team: this.teamName(m.team) }, big ? 4 : 2, now, this.L.gift);
        this.markDirty();
        return;
      }
      case 'like': {
        const m = this.members.get(ev.user.userId);
        if (m) this.contribute(m, ev.likeCount * s.likePower);
        return;
      }
      case 'follow': {
        const m = this.members.get(ev.user.userId);
        if (m) this.contribute(m, s.followPower);
        return;
      }
      case 'share': {
        const m = this.members.get(ev.user.userId);
        if (m) this.contribute(m, s.sharePower);
        return;
      }
      default:
        return;
    }
  }

  // -------------------------------------------------------------------
  //  Tur akisi
  // -------------------------------------------------------------------

  private startRound(now: number): void {
    this.status = 'running';
    this.endsAt = now + this.s.roundSec * 1000;
    this.rope = 0;
    this.pull = { red: 0, blue: 0 };
    this.power = { red: 0, blue: 0 };
    this.winner = null;
    this.leading = null;
    this.nearAnnounced = false;
    for (const m of this.members.values()) m.power = 0;
    this.captain = { red: this.pickCaptain('red'), blue: this.pickCaptain('blue') };
    this.version++;
    this.fx({ event: 'round_start', team: null, value: this.round }, now);
    this.announcer.say('show', {}, 5, now, this.L.start);
    this.markDirty();
  }

  private finishRound(winner: HalatTeamId | null, now: number): void {
    this.status = 'won';
    this.winner = winner;
    this.endsAt = now + this.s.breakSec * 1000;
    if (winner) {
      this.score[winner]++;
      this.announcer.say('show', { team: this.teamName(winner) }, 6, now, this.L.win);
    } else {
      this.announcer.say('show', {}, 6, now, this.L.draw);
    }
    this.fx({ event: 'round_end', team: winner, value: this.round }, now);
    this.markDirty();
  }

  tick(now = Date.now()): void {
    const gap = this.lastTick ? now - this.lastTick : 0;
    // Mod bir sure kapali kaldiysa (halay moduna gecildiyse) sure o kadar uzar; tur kendiliginden bitmez
    if (gap > 2000 && (this.status === 'running' || this.status === 'won')) this.endsAt += gap;
    const dt = Math.min(1, gap / 1000);
    this.lastTick = now;
    if (this.status === 'running') {
      const decay = Math.exp(-dt / PULL_TAU);
      this.pull.red *= decay;
      this.pull.blue *= decay;
      const d = (this.pull.blue - this.pull.red) / (this.pull.blue + this.pull.red + PULL_BASE);
      if (Math.abs(d) > 0.001) this.rope = Math.max(-1, Math.min(1, this.rope + (d * dt) / this.s.pullSec));
      // Cekis gostergeleri sonumlenirken de ekran guncellensin
      if (Math.abs(d) > 0.001 || this.pull.red + this.pull.blue > 0.5) this.markDirty();
      // Onde olan degisti mi
      const lead: HalatTeamId | null = this.rope > 0.08 ? 'blue' : this.rope < -0.08 ? 'red' : this.leading;
      if (lead && lead !== this.leading) {
        this.leading = lead;
        this.fx({ event: 'lead', team: lead }, now);
        this.announcer.say('leader', { team: this.teamName(lead) }, 3, now, this.L.lead);
      }
      if (!this.nearAnnounced && Math.abs(this.rope) > 0.75) {
        this.nearAnnounced = true;
        this.announcer.say('show', { team: this.teamName(this.rope > 0 ? 'blue' : 'red') }, 4, now, this.L.near);
      }
      if (this.rope >= 1) this.finishRound('blue', now);
      else if (this.rope <= -1) this.finishRound('red', now);
      else if (now >= this.endsAt) this.finishRound(Math.abs(this.rope) < 0.02 ? null : this.rope > 0 ? 'blue' : 'red', now);
    } else if (this.status === 'won' && now >= this.endsAt) {
      this.round++;
      if (this.s.autoNext && this.members.size > 0) this.startRound(now);
      else {
        this.status = 'waiting';
        this.rope = 0;
        this.winner = null;
        this.markDirty();
      }
    }
    if (this.status === 'running' || this.status === 'waiting') {
      this.announcer.tick(now, { participants: this.members.size });
    }
    this.ensureCaptains();
  }

  /** Takimin guresi: tum turlardaki en cok katki veren (esitlikte en eski uye) */
  private pickCaptain(team: HalatTeamId): string | null {
    let best: Member | null = null;
    for (const m of this.members.values()) {
      if (m.team !== team) continue;
      if (!best || m.total > best.total || (m.total === best.total && m.joinedAt < best.joinedAt)) best = m;
    }
    return best?.userId ?? null;
  }

  /** Guresci takimdan ayrildiysa ya da takim bostuysa yenisi */
  private ensureCaptains(): void {
    for (const team of HALAT_TEAMS) {
      const id = this.captain[team];
      const m = id ? this.members.get(id) : undefined;
      if (!m || m.team !== team) {
        const next = this.pickCaptain(team);
        if (next !== this.captain[team]) {
          this.captain[team] = next;
          this.markDirty();
        }
      }
    }
  }

  // -------------------------------------------------------------------
  //  Yonetici islemleri
  // -------------------------------------------------------------------

  /** Mevcut turu bitirip hemen yeni tur baslatir */
  newRound(now = Date.now()): void {
    if (this.status !== 'waiting') this.round++;
    this.startRound(now);
  }

  resetScores(now = Date.now()): void {
    this.score = { red: 0, blue: 0 };
    this.round = 1;
    this.startRound(now);
  }

  /** Herkesi takimlardan cikarir, skorlari sifirlar */
  resetAll(): void {
    this.members.clear();
    this.score = { red: 0, blue: 0 };
    this.round = 1;
    this.status = 'waiting';
    this.rope = 0;
    this.pull = { red: 0, blue: 0 };
    this.power = { red: 0, blue: 0 };
    this.winner = null;
    this.captain = { red: null, blue: null };
    this.lastGift = undefined;
    this.announcer.reset();
    this.version++;
    this.markDirty();
  }

  removeMember(userId: string): boolean {
    const ok = this.members.delete(userId);
    if (ok) this.markDirty();
    return ok;
  }

  /** Test paneli: takimdan rastgele bir uye */
  pickMember(team: HalatTeamId): { userId: string; displayName: string } | null {
    const list = [...this.members.values()].filter((m) => m.team === team);
    if (!list.length) return null;
    const m = list[Math.floor(this.random() * list.length)];
    return { userId: m.userId, displayName: m.displayName };
  }

  /** Test paneli: kullaniciyi dogrudan bir takima yazar (olay hattinin oncelik sirasindan bagimsiz) */
  ensureMember(user: LiveUser, team: HalatTeamId, now = Date.now()): void {
    if (this.deps.isBlocked(user.userId)) return;
    const m = this.members.get(user.userId);
    if (m && m.team !== team) m.switchedAt = 0;
    this.join(user, team, now);
  }

  // -------------------------------------------------------------------
  //  Kalici kayit (yeniden baslatmada takimlar ve skor korunur)
  // -------------------------------------------------------------------

  exportState(now = Date.now()): HalatSaved {
    return {
      savedAt: now,
      round: this.round,
      score: { ...this.score },
      members: [...this.members.values()].map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        avatarUrl: m.avatarUrl,
        team: m.team,
        total: Math.round(m.total),
        joinedAt: m.joinedAt,
      })),
    };
  }

  /** Kayit gecerli ve tazeyse yukler; yuklenen uye sayisini dondurur */
  restoreState(raw: unknown, now = Date.now(), maxAgeMs = 30 * 60_000): number {
    if (!raw || typeof raw !== 'object') return 0;
    const r = raw as Partial<HalatSaved>;
    if (typeof r.savedAt !== 'number' || now - r.savedAt > maxAgeMs || now < r.savedAt - 60_000) return 0;
    const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    this.round = Math.max(1, int(r.round));
    this.score = { red: int(r.score?.red), blue: int(r.score?.blue) };
    this.members.clear();
    for (const x of Array.isArray(r.members) ? r.members.slice(0, 5000) : []) {
      if (!x || typeof x.userId !== 'string' || !x.userId || x.userId.length > 64) continue;
      if (x.team !== 'red' && x.team !== 'blue') continue;
      if (this.deps.isBlocked(x.userId)) continue;
      this.members.set(x.userId, {
        userId: x.userId,
        displayName: typeof x.displayName === 'string' ? x.displayName.slice(0, 40) : 'Misafir',
        avatarUrl: typeof x.avatarUrl === 'string' && x.avatarUrl.startsWith('/api/avatar') ? x.avatarUrl : undefined,
        seed: hashString(x.userId),
        power: 0,
        joinedAt: int(x.joinedAt) || now,
        team: x.team,
        total: int(x.total),
        lastCommentAt: 0,
        switchedAt: 0,
      });
    }
    // Yarim kalan tur kaydedilmez: uyeler varsa yeni tur baslar
    if (this.members.size > 0) this.startRound(now);
    else this.markDirty();
    return this.members.size;
  }

  // -------------------------------------------------------------------
  //  Durum
  // -------------------------------------------------------------------

  snapshot(now = Date.now()): HalatSnapshot {
    const s = this.s;
    const team = (t: HalatTeamId) => {
      const list = [...this.members.values()].filter((m) => m.team === t);
      // Bu turun gucu, esitlikte tum turlarin toplami (tur basinda herkes 0 iken eski emekciler onde kalsin)
      list.sort((a, b) => b.power - a.power || b.total - a.total || a.joinedAt - b.joinedAt);
      return {
        id: t,
        name: s.teams[t].name,
        color: s.teams[t].color,
        count: list.length,
        members: list.slice(0, MAX_MEMBERS_IN_SNAPSHOT).map((m) => ({
          userId: m.userId,
          gender: this.deps.genderOf?.(m.userId),
          displayName: m.displayName,
          avatarUrl: m.avatarUrl,
          seed: m.seed,
          power: Math.round(m.power),
          joinedAt: m.joinedAt,
        })),
        power: Math.round(this.power[t]),
        pull: this.pull[t] / (this.pull[t] + 40),
        score: this.score[t],
        captain: this.captain[t],
      };
    };
    return {
      status: this.status,
      round: this.round,
      serverTime: now,
      endsAt: this.endsAt,
      rope: this.rope,
      teams: { red: team('red'), blue: team('blue') },
      winner: this.winner,
      lastGift: this.lastGift,
      version: this.version,
    };
  }

  /** Disaridan degisen gorunum bilgisi (karakter cinsiyeti) icin yeniden yayin */
  touch(): void {
    this.markDirty();
  }

  memberCount(): number {
    return this.members.size;
  }
}
