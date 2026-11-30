import { EventEmitter } from 'node:events';
import { hashString, type GiftCatalogItem, type LiveEvent, type SimulationSettings } from '@halay/shared';
import { CHAT_LINES, JOIN_LINES, fakeUser } from './names';

type Events = { event: [LiveEvent] };

/**
 * Sahte TikTok olaylari ureten simulasyon kaynagi.
 * Urettigi olaylar gercek TikTok olaylariyla AYNI hattan (dogrulama, tekillestirme,
 * streak, kuyruk) gecer; yani oyun gercekten bu olaylarla calisir.
 */
export class SimulationSource extends EventEmitter<Events> {
  private timer: NodeJS.Timeout | null = null;
  private seq = 0;
  private streakTimers = new Set<NodeJS.Timeout>();
  private rnd: () => number;
  /** Verilirse katilim yorumlari bu listeden secilir (orn. halat cekmede takim adlari) */
  joinLines: () => string[] | null = () => null;

  constructor(
    private readonly settings: () => SimulationSettings,
    private readonly catalog: () => GiftCatalogItem[],
    seed = Date.now(),
  ) {
    super();
    let s = seed >>> 0;
    this.rnd = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  get running(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer) return;
    // 100 ms'lik dilimlerde Poisson benzeri olay uretimi
    this.timer = setInterval(() => this.step(0.1), 100);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const t of this.streakTimers) clearTimeout(t);
    this.streakTimers.clear();
  }

  private chance(perMin: number, dtSec: number): number {
    // dt suresinde beklenen olay sayisi
    const lambda = (perMin / 60) * dtSec;
    let n = Math.floor(lambda);
    if (this.rnd() < lambda - n) n++;
    return n;
  }

  private user(): { userId: string; uniqueId: string; nickname: string } {
    const pool = this.settings().viewerPool;
    // Bazi izleyiciler daha aktif: kare dagilim
    const i = Math.floor(this.rnd() ** 1.6 * pool);
    const r = mulberry(hashString(`viewer-${i}`));
    return fakeUser(i, r);
  }

  private base(type: LiveEvent['type']): { id: string; source: 'simulation'; ts: number } {
    return { id: `sim-${type}-${++this.seq}-${Date.now()}`, source: 'simulation', ts: Date.now() };
  }

  step(dtSec: number): void {
    const s = this.settings();
    for (let i = this.chance(s.commentsPerMin, dtSec); i > 0; i--) {
      const isJoin = this.rnd() < s.joinRatio;
      const lines = isJoin ? (this.joinLines() ?? JOIN_LINES) : CHAT_LINES;
      this.emit('event', { ...this.base('chat'), type: 'chat', user: this.user(), text: lines[Math.floor(this.rnd() * lines.length)] });
    }
    for (let i = this.chance(s.giftsPerMin, dtSec); i > 0; i--) this.gift();
    for (let i = this.chance(s.likesPerMin, dtSec); i > 0; i--) {
      this.emit('event', { ...this.base('like'), type: 'like', user: this.user(), likeCount: 1 + Math.floor(this.rnd() * 15) });
    }
    for (let i = this.chance(s.followsPerMin, dtSec); i > 0; i--) {
      const type = this.rnd() < 0.7 ? 'follow' : 'share';
      this.emit('event', { ...this.base(type), type, user: this.user() });
    }
    for (let i = this.chance(s.followsPerMin * 3, dtSec); i > 0; i--) {
      this.emit('event', { ...this.base('member'), type: 'member', user: this.user() });
    }
  }

  private gift(): void {
    const cat = this.catalog();
    if (cat.length === 0) return;
    // Ucuz hediyeler cok daha sik
    const weights = cat.map((g) => 1 / Math.sqrt(Math.max(1, g.diamondCount)));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rnd() * total;
    let gift = cat[0];
    for (let i = 0; i < cat.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        gift = cat[i];
        break;
      }
    }
    const count = gift.streakable && this.rnd() < 0.5 ? 1 + Math.floor(this.rnd() * 12) : 1;
    this.sendGift(this.user(), gift, count, gift.streakable);
  }

  /** Streak'li hediyeyi gercekci sekilde (1,2,3...,son) olaylarla gonderir */
  sendGift(
    user: { userId: string; uniqueId: string; nickname: string; avatarUrl?: string },
    gift: GiftCatalogItem,
    count: number,
    asStreak: boolean,
    source: 'simulation' | 'test' = 'simulation',
  ): void {
    const groupId = `g-${++this.seq}`;
    const mk = (repeatCount: number, repeatEnd: boolean): LiveEvent => ({
      id: `${source}-gift-${groupId}-${repeatCount}-${repeatEnd ? 'e' : 'p'}`,
      source,
      ts: Date.now(),
      type: 'gift',
      user,
      giftId: gift.giftId,
      giftName: gift.name,
      diamondCount: gift.diamondCount,
      repeatCount,
      repeatEnd,
      streakable: asStreak && gift.streakable,
      groupId,
      imageUrl: gift.imageUrl,
    });
    if (!(asStreak && gift.streakable)) {
      this.emit('event', mk(count, true));
      return;
    }
    for (let i = 1; i <= count; i++) {
      const t = setTimeout(() => {
        this.streakTimers.delete(t);
        this.emit('event', mk(i, false));
        if (i === count) {
          const t2 = setTimeout(() => {
            this.streakTimers.delete(t2);
            this.emit('event', mk(count, true));
            // TikTok bazen son olayi tekrar gonderir: tekillestirmeyi sinamak icin
            if (this.rnd() < 0.3) this.emit('event', mk(count, true));
          }, 400);
          this.streakTimers.add(t2);
        }
      }, (i - 1) * 140);
      this.streakTimers.add(t);
    }
  }
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
