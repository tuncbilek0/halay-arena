import {
  type GiftBoardEntry, hashString, type EventSource, type GameSettings, type Participant, type QueueEntry, type TakiTotals } from '@halay/shared';

export interface ParticipantInfo {
  userId: string;
  uniqueId: string;
  displayName: string;
  avatarUrl?: string;
  source: EventSource;
}

export interface JoinOptions {
  /** Hediye ile katilim: bekleme suresi uygulanmaz, sirada one gecebilir */
  viaGift?: boolean;
  /** Kuyruk onceligi (hediye degeri gibi) */
  priority?: number;
  /** Kapasite dolu olsa bile zincire al (halay basi hediyesi) */
  force?: boolean;
}

export interface RosterQueueEntry extends QueueEntry {
  info: ParticipantInfo & { giftValue: number };
}

/** Diskte saklanan kadro (surum alani ileride bicim degisirse eski kayitlari ayirt etmek icin) */
export interface RosterSnapshot {
  v: 1;
  savedAt: number;
  chain: Participant[];
  queue: RosterQueueEntry[];
  leaderId: string | null;
  /** Oturumun takı toplamlari (oyun motoru ekler) */
  taki?: TakiTotals;
  /** Hediye siralamasi (oyun motoru ekler) */
  board?: GiftBoardEntry[];
  /** Siralamanin ait oldugu TikTok yayini (oda) */
  boardRoom?: string;
}

export type JoinResult =
  | { status: 'joined'; participant: Participant; displaced?: Participant }
  | { status: 'queued'; position: number }
  | { status: 'already'; participant: Participant }
  | { status: 'already_queued'; position: number }
  | { status: 'cooldown'; remainingSec: number }
  | { status: 'queue_full' };

/**
 * Halay zinciri, bekleme sirasi, kapasite ve donusumlu katilim.
 * Kullanicilar her zaman benzersiz userId ile eslenir; gorunen ad tekil anahtar degildir.
 * Zincir sirasi: index 0 = halay basi (sag uc), yeni gelenler kuyruga (sol uc) eklenir.
 */
export class ParticipantManager {
  chain: Participant[] = [];
  queue: QueueEntry[] = [];
  leaderId: string | null = null;
  leaderSince = 0;
  lastRotationAt = 0;
  private queuedInfo = new Map<string, ParticipantInfo & { giftValue: number }>();
  private recentlyLeft = new Map<string, number>();

  constructor(private readonly settings: () => GameSettings) {}

  has(userId: string): boolean {
    return this.chain.some((p) => p.userId === userId);
  }

  get(userId: string): Participant | undefined {
    return this.chain.find((p) => p.userId === userId);
  }

  queuePosition(userId: string): number {
    const i = this.queue.findIndex((q) => q.userId === userId);
    return i < 0 ? -1 : i + 1;
  }

  effectiveLeaderId(): string | null {
    if (this.leaderId && this.has(this.leaderId)) return this.leaderId;
    return this.chain[0]?.userId ?? null;
  }

  private create(info: ParticipantInfo, now: number, giftValue = 0): Participant {
    return {
      userId: info.userId,
      uniqueId: info.uniqueId,
      displayName: info.displayName,
      avatarUrl: info.avatarUrl,
      seed: hashString(info.userId),
      joinedAt: now,
      lastActiveAt: now,
      giftValue,
      source: info.source,
    };
  }

  join(info: ParticipantInfo, now: number, opts: JoinOptions = {}): JoinResult {
    const existing = this.get(info.userId);
    if (existing) {
      existing.lastActiveAt = now;
      // Kullanici adini/avatarini guncel tut
      existing.displayName = info.displayName;
      if (info.avatarUrl) existing.avatarUrl = info.avatarUrl;
      return { status: 'already', participant: existing };
    }

    const qi = this.queue.findIndex((q) => q.userId === info.userId);
    if (qi >= 0) {
      if (opts.priority && opts.priority > this.queue[qi].priority) {
        this.queue[qi].priority = opts.priority;
        this.sortQueue();
      }
      if (opts.force) {
        // Zorunlu katilim: kuyruktan cikar ve zincire al
        this.queue.splice(this.queuePosition(info.userId) - 1, 1);
        const saved = this.queuedInfo.get(info.userId);
        this.queuedInfo.delete(info.userId);
        return this.forceIn({ ...info }, now, saved?.giftValue ?? 0);
      }
      return { status: 'already_queued', position: this.queuePosition(info.userId) };
    }

    const left = this.recentlyLeft.get(info.userId);
    const cd = this.settings().rejoinCooldownSec * 1000;
    if (!opts.viaGift && !opts.force && left !== undefined && now - left < cd) {
      return { status: 'cooldown', remainingSec: Math.ceil((cd - (now - left)) / 1000) };
    }

    if (this.chain.length < this.settings().capacity) {
      const p = this.create(info, now);
      this.chain.push(p);
      return { status: 'joined', participant: p };
    }

    if (opts.force) return this.forceIn(info, now, 0);

    // Sira dolu: hediye gondereni yine de al (en dusuk oncelikli olani sira disi birak)
    const maxQ = this.settings().maxQueue;
    if (this.queue.length >= maxQ) {
      const prio = opts.priority ?? 0;
      const last = this.queue[this.queue.length - 1];
      if (!opts.viaGift || !last || last.priority >= prio || maxQ === 0) return { status: 'queue_full' };
      this.queue.pop();
      this.queuedInfo.delete(last.userId);
    }
    const priority = this.settings().giftersSkipQueue && !this.settings().tiktokSafe ? (opts.priority ?? 0) : 0;
    this.queue.push({ userId: info.userId, displayName: info.displayName, enqueuedAt: now, priority });
    this.queuedInfo.set(info.userId, { ...info, giftValue: 0 });
    this.sortQueue();
    return { status: 'queued', position: this.queuePosition(info.userId) };
  }

  /** Kapasite doluyken yer acarak zincire alir (en uzun suredir dans eden, lider olmayan kisi siraya doner) */
  private forceIn(info: ParticipantInfo, now: number, giftValue: number): JoinResult {
    let displaced: Participant | undefined;
    if (this.chain.length >= this.settings().capacity) {
      const leader = this.effectiveLeaderId();
      const candidates = this.chain.filter((p) => p.userId !== leader).sort((a, b) => a.joinedAt - b.joinedAt);
      displaced = candidates[0];
      if (displaced) {
        this.chain = this.chain.filter((p) => p.userId !== displaced!.userId);
        // Yerinden edilen kisi sira basina doner
        this.queue.unshift({
          userId: displaced.userId,
          displayName: displaced.displayName,
          enqueuedAt: now,
          priority: Number.MAX_SAFE_INTEGER / 2,
        });
        this.queuedInfo.set(displaced.userId, { ...displaced, giftValue: displaced.giftValue });
      }
    }
    const p = this.create(info, now, giftValue);
    this.chain.push(p);
    return { status: 'joined', participant: p, displaced };
  }

  private sortQueue(): void {
    this.queue.sort((a, b) => b.priority - a.priority || a.enqueuedAt - b.enqueuedAt);
  }

  remove(userId: string, now: number, rememberCooldown = true): Participant | null {
    const i = this.chain.findIndex((p) => p.userId === userId);
    this.dequeue(userId);
    if (i < 0) return null;
    const [p] = this.chain.splice(i, 1);
    if (rememberCooldown) this.recentlyLeft.set(userId, now);
    if (this.leaderId === userId) {
      this.leaderId = null;
      this.leaderSince = now;
    }
    return p;
  }

  dequeue(userId: string): boolean {
    const qi = this.queue.findIndex((q) => q.userId === userId);
    this.queuedInfo.delete(userId);
    if (qi < 0) return false;
    this.queue.splice(qi, 1);
    return true;
  }

  /** Kullaniciyi halay basi yapar (zincirde olmalidir) */
  setLeader(userId: string, now: number): boolean {
    const i = this.chain.findIndex((p) => p.userId === userId);
    if (i < 0) return false;
    const [p] = this.chain.splice(i, 1);
    this.chain.unshift(p);
    this.leaderId = userId;
    this.leaderSince = now;
    p.lastActiveAt = now;
    return true;
  }

  touch(userId: string, now: number): void {
    const p = this.get(userId);
    if (p) p.lastActiveAt = now;
  }

  /** Yeni yayin / siralama sifirlama: herkesin hediye degeri sifirlanir (siralama ile tutarli kalsin) */
  resetGiftValues(): void {
    for (const p of this.chain) p.giftValue = 0;
    for (const q of this.queuedInfo.values()) q.giftValue = 0;
  }

  addGiftValue(userId: string, value: number): void {
    const p = this.get(userId);
    if (p) p.giftValue += value;
    const q = this.queuedInfo.get(userId);
    if (q) q.giftValue += value;
  }

  /** Bos yer varsa kuyruktakileri zincire alir */
  fillFromQueue(now: number): Participant[] {
    const joined: Participant[] = [];
    while (this.queue.length > 0 && this.chain.length < this.settings().capacity) {
      const q = this.queue.shift()!;
      const info = this.queuedInfo.get(q.userId);
      this.queuedInfo.delete(q.userId);
      if (!info) continue;
      const p = this.create(info, now, info.giftValue);
      this.chain.push(p);
      joined.push(p);
    }
    return joined;
  }

  /**
   * Donusumlu katilim: kuyrukta bekleyen varsa, sure dolmus katilimcilardan
   * bir grubu cikarip yer acar. Halay basi rotasyonla cikarilmaz.
   */
  rotate(now: number): { left: Participant[]; joined: Participant[] } {
    const s = this.settings();
    const none = { left: [], joined: [] };
    if (!s.rotation.enabled || this.queue.length === 0) return none;
    if (this.chain.length < s.capacity) return { left: [], joined: this.fillFromQueue(now) };
    if (now - this.lastRotationAt < s.rotation.intervalSec * 1000) return none;
    this.lastRotationAt = now;

    // TikTok uyumlu modda hediye korumaz ve halay basi da sirayla cikar (herkese esit)
    const safe = s.tiktokSafe;
    const leader = safe ? null : this.effectiveLeaderId();
    const idleMs = s.idleSec * 1000;
    const minMs = s.rotation.minDanceSec * 1000;
    const candidates = this.chain
      .filter((p) => p.userId !== leader && now - p.joinedAt >= minMs)
      .sort((a, b) => {
        const ai = now - a.lastActiveAt >= idleMs ? 1 : 0;
        const bi = now - b.lastActiveAt >= idleMs ? 1 : 0;
        return bi - ai || (safe ? 0 : a.giftValue - b.giftValue) || a.joinedAt - b.joinedAt;
      });
    const n = Math.min(s.rotation.batch, this.queue.length, candidates.length);
    const left: Participant[] = [];
    for (let i = 0; i < n; i++) {
      const p = this.remove(candidates[i].userId, now, true);
      if (p) left.push(p);
    }
    return { left, joined: this.fillFromQueue(now) };
  }

  /** Kapasite dusurulurse fazla kisileri sira basina tasir */
  enforceCapacity(now: number): Participant[] {
    const cap = this.settings().capacity;
    const demoted: Participant[] = [];
    const leader = this.effectiveLeaderId();
    while (this.chain.length > cap) {
      // Kuyruktaki en yeni (zincirin sonundaki) lider olmayan kisi
      let idx = this.chain.length - 1;
      while (idx >= 0 && this.chain[idx].userId === leader) idx--;
      if (idx < 0) break;
      const [p] = this.chain.splice(idx, 1);
      demoted.push(p);
      this.queue.unshift({ userId: p.userId, displayName: p.displayName, enqueuedAt: now, priority: 1e12 });
      this.queuedInfo.set(p.userId, { ...p, giftValue: p.giftValue });
    }
    return demoted;
  }

  /** Yeniden baslatmada geri yuklemek icin zincir + sira + halay basi */
  exportRoster(now: number): RosterSnapshot {
    return {
      v: 1,
      savedAt: now,
      chain: this.chain.map((p) => ({ ...p })),
      queue: this.queue
        .map((q) => {
          const info = this.queuedInfo.get(q.userId);
          return info ? { ...q, info: { ...info } } : null;
        })
        .filter((q): q is RosterQueueEntry => q !== null),
      leaderId: this.leaderId,
    };
  }

  /**
   * Kayitli kadroyu geri yukler. Kapanmada gecen sure katilim/etkilesim zamanlarina eklenir,
   * boylece kimse "uzun suredir etkilesimsiz" sayilip hemen siradan cikmaz.
   * @returns geri yuklenen zincir uyesi sayisi
   */
  importRoster(r: RosterSnapshot, now: number, accept: (p: ParticipantInfo) => boolean): number {
    const shift = Math.max(0, now - r.savedAt);
    const seen = new Set<string>();
    const ok = (p: ParticipantInfo) => {
      if (seen.has(p.userId) || !accept(p)) return false;
      seen.add(p.userId);
      return true;
    };
    this.reset();
    for (const p of r.chain) {
      if (!ok(p)) continue;
      this.chain.push({ ...p, joinedAt: p.joinedAt + shift, lastActiveAt: p.lastActiveAt + shift });
    }
    for (const q of r.queue) {
      if (!ok(q.info)) continue;
      this.queue.push({ userId: q.userId, displayName: q.displayName, enqueuedAt: q.enqueuedAt + shift, priority: q.priority });
      this.queuedInfo.set(q.userId, { ...q.info, userId: q.userId });
    }
    this.sortQueue();
    if (r.leaderId && this.has(r.leaderId)) {
      this.leaderId = r.leaderId;
      this.leaderSince = now;
    }
    this.lastRotationAt = now;
    return this.chain.length;
  }

  pruneCooldowns(now: number): void {
    const cd = this.settings().rejoinCooldownSec * 1000;
    for (const [k, t] of this.recentlyLeft) if (now - t > cd) this.recentlyLeft.delete(k);
  }

  reset(): void {
    this.chain = [];
    this.queue = [];
    this.queuedInfo.clear();
    this.recentlyLeft.clear();
    this.leaderId = null;
    this.leaderSince = 0;
    this.lastRotationAt = 0;
  }
}
