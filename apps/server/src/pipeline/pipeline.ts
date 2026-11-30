import { liveEventSchema, type GiftLiveEvent, type LiveEvent, type PipelineStats } from '@halay/shared';
import { Deduplicator } from './dedup';
import { GiftStreakTracker } from './giftStreak';

/** Isleme hazir olay: hediyelerde streak deltasi eklenmis halde */
export type ProcessedEvent = Exclude<LiveEvent, GiftLiveEvent> | (GiftLiveEvent & { delta: number });

const PRIORITY: Record<LiveEvent['type'], number> = {
  gift: 4,
  follow: 3,
  share: 3,
  chat: 2,
  like: 1,
  member: 0,
};

export interface PipelineOptions {
  maxQueue: number;
  drainPerTick: number;
  tickMs: number;
}

const DEFAULTS: PipelineOptions = { maxQueue: 5000, drainPerTick: 400, tickMs: 25 };

/**
 * Olay hatti:
 *   ham olay -> dogrulama -> tekillestirme -> hediye streak deltasi
 *   -> begeni birlestirme -> oncelikli sinirli kuyruk -> isleyici
 *
 * Yogun akista kuyruk dolarsa once dusuk oncelikli olaylar (yayina giris,
 * begeni) atilir; hediyeler en son atilir. Isleyici hatalari hatti durdurmaz.
 */
export class EventPipeline {
  private readonly opts: PipelineOptions;
  private readonly dedup = new Deduplicator();
  private readonly streaks = new GiftStreakTracker();
  /** Oncelik seviyesine gore FIFO kovalari */
  private readonly buckets: ProcessedEvent[][] = [[], [], [], [], []];
  private readonly pendingLikes = new Map<string, Extract<LiveEvent, { type: 'like' }>>();
  private timer: NodeJS.Timeout | null = null;
  private readonly counters = { received: 0, processed: 0, duplicates: 0, dropped: 0, invalid: 0, errors: 0 };
  private rateWindow: number[] = [];
  private lastPrune = Date.now();

  constructor(
    private readonly handler: (ev: ProcessedEvent) => void,
    opts: Partial<PipelineOptions> = {},
    private readonly onError: (e: unknown) => void = (e) => console.error('[hat] isleyici hatasi', e),
  ) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.drain(), this.opts.tickMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Disaridan gelen (guvenilmeyen) olayi kabul eder. */
  ingest(raw: unknown): 'queued' | 'duplicate' | 'invalid' | 'ignored' {
    this.counters.received++;
    const parsed = liveEventSchema.safeParse(raw);
    if (!parsed.success) {
      this.counters.invalid++;
      return 'invalid';
    }
    const ev = parsed.data as LiveEvent;
    const now = Date.now();
    if (!this.dedup.check(`${ev.source}:${ev.type}:${ev.id}`, now)) {
      this.counters.duplicates++;
      return 'duplicate';
    }
    this.rateWindow.push(now);

    if (ev.type === 'gift') {
      const r = this.streaks.process(ev, now);
      if (r.delta <= 0) return 'ignored';
      this.enqueue({ ...ev, delta: r.delta });
      return 'queued';
    }
    if (ev.type === 'like') {
      // Ayni kullanicinin begenilerini tek olayda birlestir
      const prev = this.pendingLikes.get(ev.user.userId);
      if (prev) {
        prev.likeCount += ev.likeCount;
        if (ev.totalLikes !== undefined) prev.totalLikes = ev.totalLikes;
      } else {
        this.pendingLikes.set(ev.user.userId, { ...ev });
        if (this.pendingLikes.size > 2000) this.flushLikes();
      }
      return 'queued';
    }
    this.enqueue(ev);
    return 'queued';
  }

  private enqueue(ev: ProcessedEvent): void {
    const p = PRIORITY[ev.type];
    this.buckets[p].push(ev);
    if (this.queueLength() > this.opts.maxQueue) this.shed();
  }

  /** Kuyruk tasarsa en dusuk oncelikli en eski olaylari at */
  private shed(): void {
    let excess = this.queueLength() - this.opts.maxQueue;
    for (let p = 0; p < this.buckets.length && excess > 0; p++) {
      const b = this.buckets[p];
      const n = Math.min(excess, b.length);
      if (n > 0) {
        b.splice(0, n);
        excess -= n;
        this.counters.dropped += n;
      }
    }
  }

  private flushLikes(): void {
    for (const ev of this.pendingLikes.values()) this.enqueue(ev);
    this.pendingLikes.clear();
  }

  queueLength(): number {
    let n = 0;
    for (const b of this.buckets) n += b.length;
    return n;
  }

  /** Kuyruktan belirli sayida olay isler. Testlerde dogrudan cagrilabilir. */
  drain(max = this.opts.drainPerTick): number {
    this.flushLikes();
    let done = 0;
    while (done < max) {
      let ev: ProcessedEvent | undefined;
      for (let p = this.buckets.length - 1; p >= 0; p--) {
        if (this.buckets[p].length) {
          ev = this.buckets[p].shift();
          break;
        }
      }
      if (!ev) break;
      try {
        this.handler(ev);
        this.counters.processed++;
      } catch (e) {
        this.counters.errors++;
        this.onError(e);
      }
      done++;
    }
    const now = Date.now();
    if (now - this.lastPrune > 30_000) {
      this.lastPrune = now;
      this.dedup.prune(now);
      this.streaks.prune(now);
    }
    return done;
  }

  stats(): PipelineStats {
    const now = Date.now();
    this.rateWindow = this.rateWindow.filter((t) => now - t < 5000);
    return {
      received: this.counters.received,
      processed: this.counters.processed,
      duplicates: this.counters.duplicates,
      dropped: this.counters.dropped,
      invalid: this.counters.invalid,
      queueLength: this.queueLength() + this.pendingLikes.size,
      eventsPerSec: Math.round((this.rateWindow.length / 5) * 10) / 10,
    };
  }
}
