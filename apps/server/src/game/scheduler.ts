import type { ActionType, ActiveEffect, EffectLane } from '@halay/shared';

export interface EffectRequest {
  action: ActionType;
  lane: EffectLane;
  userId?: string;
  displayName?: string;
  variant?: string;
  intensity: number;
  durationSec: number;
  priority: number;
  label?: string;
  count?: number;
}

type ExclusiveLane = 'chain' | 'musician' | 'stage' | 'leader';
const EXCLUSIVE: ExclusiveLane[] = ['chain', 'musician', 'stage', 'leader'];

interface Pending extends EffectRequest {
  queuedAt: number;
}

export interface SchedulerOptions {
  /** Ozel kanal bekleme sureleri (orn. leader icin minimum tutma suresi) */
  laneHoldSec: () => Partial<Record<EffectLane, number>>;
  maxQueuedPerUser: () => number;
  maxCharacterEffects: number;
  maxInstantEffects: number;
  maxPendingPerLane: number;
  /** Ozel kanallarda iki efekt arasi nefes payi (ms) */
  gapMs: number;
}

export type RequestStatus = 'started' | 'queued' | 'merged' | 'dropped';

/**
 * Animasyon / efekt zamanlayicisi.
 *  - character: kullanici basina tek efekt, ayni kullanicidan tekrar gelirse sure uzatilir
 *  - chain/musician/stage/leader: ozel (exclusive) kanallar; ayni anda bir efekt,
 *    digerleri oncelik + gelis sirasina gore kuyrukta bekler
 *  - instant: kisa efektler (konfeti vb.), sinirli eszamanlilik
 * Suresi dolan efektler tick() ile otomatik sonlanir.
 */
export class EffectScheduler {
  active: ActiveEffect[] = [];
  private pending: Record<ExclusiveLane | 'character', Pending[]> = {
    chain: [],
    musician: [],
    stage: [],
    leader: [],
    character: [],
  };
  private busyUntil: Record<ExclusiveLane, number> = { chain: 0, musician: 0, stage: 0, leader: 0 };
  private seq = 0;
  private readonly opts: SchedulerOptions;

  constructor(opts: Partial<SchedulerOptions> = {}) {
    this.opts = {
      laneHoldSec: () => ({}),
      maxQueuedPerUser: () => 3,
      maxCharacterEffects: 16,
      maxInstantEffects: 8,
      maxPendingPerLane: 12,
      gapMs: 600,
      ...opts,
    };
  }

  private makeEffect(req: EffectRequest, now: number): ActiveEffect {
    return {
      id: `fx-${++this.seq}`,
      action: req.action,
      lane: req.lane,
      userId: req.userId,
      displayName: req.displayName,
      variant: req.variant,
      intensity: req.intensity,
      startedAt: now,
      endsAt: now + req.durationSec * 1000,
      priority: req.priority,
      label: req.label,
      ...(req.count !== undefined ? { count: req.count } : {}),
    };
  }

  private start(req: EffectRequest, now: number): ActiveEffect {
    const fx = this.makeEffect(req, now);
    this.active.push(fx);
    if ((EXCLUSIVE as string[]).includes(req.lane)) {
      const hold = (this.opts.laneHoldSec()[req.lane] ?? 0) * 1000;
      this.busyUntil[req.lane as ExclusiveLane] = now + Math.max(req.durationSec * 1000, hold) + this.opts.gapMs;
    }
    return fx;
  }

  request(req: EffectRequest, now: number): { status: RequestStatus; effect?: ActiveEffect } {
    if (req.lane === 'instant') {
      const count = this.active.filter((e) => e.lane === 'instant').length;
      if (count >= this.opts.maxInstantEffects) return { status: 'dropped' };
      return { status: 'started', effect: this.start(req, now) };
    }

    if (req.lane === 'character') {
      if (req.userId) {
        const cur = this.active.find((e) => e.lane === 'character' && e.userId === req.userId);
        if (cur) {
          const dur = req.durationSec * 1000;
          cur.endsAt = Math.min(cur.endsAt + dur * 0.6, cur.startedAt + dur * 4);
          cur.intensity = Math.min(2, cur.intensity + 0.15);
          return { status: 'merged', effect: cur };
        }
        if (this.pending.character.some((p) => p.userId === req.userId)) return { status: 'merged' };
      }
      const count = this.active.filter((e) => e.lane === 'character').length;
      if (count < this.opts.maxCharacterEffects) return { status: 'started', effect: this.start(req, now) };
      return this.enqueue('character', req, now);
    }

    const lane = req.lane as ExclusiveLane;
    const laneActive = this.active.some((e) => e.lane === lane);
    if (!laneActive && this.busyUntil[lane] <= now && this.pending[lane].length === 0) {
      return { status: 'started', effect: this.start(req, now) };
    }
    return this.enqueue(lane, req, now);
  }

  private enqueue(lane: ExclusiveLane | 'character', req: EffectRequest, now: number): { status: RequestStatus } {
    const q = this.pending[lane];
    if (req.userId) {
      const same = q.find((p) => p.userId === req.userId && p.action === req.action);
      if (same) {
        same.intensity = Math.min(2, same.intensity + 0.25);
        same.durationSec = Math.min(same.durationSec * 1.5, req.durationSec * 2);
        same.priority = Math.max(same.priority, req.priority);
        this.sort(q);
        return { status: 'merged' };
      }
      const perUser = Object.values(this.pending).reduce(
        (n, list) => n + list.filter((p) => p.userId === req.userId).length,
        0,
      );
      if (perUser >= this.opts.maxQueuedPerUser()) return { status: 'dropped' };
    }
    if (q.length >= this.opts.maxPendingPerLane) {
      // En dusuk oncelikliyi (en yeni) at; yeni istek daha onemliyse yerine gecer
      const lowest = q[q.length - 1];
      if (lowest.priority >= req.priority) return { status: 'dropped' };
      q.pop();
    }
    q.push({ ...req, queuedAt: now });
    this.sort(q);
    return { status: 'queued' };
  }

  private sort(q: Pending[]): void {
    q.sort((a, b) => b.priority - a.priority || a.queuedAt - b.queuedAt);
  }

  tick(now: number): { started: ActiveEffect[]; ended: ActiveEffect[] } {
    const ended: ActiveEffect[] = [];
    const started: ActiveEffect[] = [];
    this.active = this.active.filter((e) => {
      if (e.endsAt <= now) {
        ended.push(e);
        return false;
      }
      return true;
    });
    for (const lane of EXCLUSIVE) {
      const q = this.pending[lane];
      if (q.length === 0) continue;
      if (this.active.some((e) => e.lane === lane) || this.busyUntil[lane] > now) continue;
      const next = q.shift()!;
      started.push(this.start(next, now));
    }
    const q = this.pending.character;
    while (q.length && this.active.filter((e) => e.lane === 'character').length < this.opts.maxCharacterEffects) {
      started.push(this.start(q.shift()!, now));
    }
    return { started, ended };
  }

  /** Kullanici ayrildiginda bekleyen ve karaktere bagli efektlerini temizle */
  cancelUser(userId: string): ActiveEffect[] {
    for (const lane of Object.keys(this.pending) as (keyof typeof this.pending)[]) {
      this.pending[lane] = this.pending[lane].filter((p) => p.userId !== userId);
    }
    const removed = this.active.filter((e) => e.lane === 'character' && e.userId === userId);
    this.active = this.active.filter((e) => !(e.lane === 'character' && e.userId === userId));
    return removed;
  }

  /** Belirli bir kanaldaki aktif efekti hemen bitirir (yonetici mudahalesi) */
  endLane(lane: EffectLane, now: number): ActiveEffect[] {
    const ended = this.active.filter((e) => e.lane === lane);
    this.active = this.active.filter((e) => e.lane !== lane);
    if ((EXCLUSIVE as string[]).includes(lane)) this.busyUntil[lane as ExclusiveLane] = now;
    return ended;
  }

  pendingCount(): number {
    return Object.values(this.pending).reduce((n, q) => n + q.length, 0);
  }

  clear(): void {
    this.active = [];
    for (const k of Object.keys(this.pending) as (keyof typeof this.pending)[]) this.pending[k] = [];
    for (const k of EXCLUSIVE) this.busyUntil[k] = 0;
  }
}
