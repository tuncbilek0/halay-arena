import { randomUUID } from 'node:crypto';
import type { SessionStats } from '@halay/shared';
import type { ProcessedEvent } from '../pipeline/pipeline';

interface UserAgg {
  userId: string;
  displayName: string;
  gifts: number;
  coins: number;
  comments: number;
  likes: number;
}

/**
 * Oturum istatistikleri. Hediye "jeton" toplamlari TikTok'un olayda bildirdigi
 * hediye degerlerinden HESAPLANAN TAHMINLERDIR; yayincinin gercek kazanci degildir.
 */
export class StatsTracker {
  private stats: SessionStats;
  private users = new Map<string, UserAgg>();
  private viewers = new Set<string>();
  private participants = new Set<string>();
  private gifts = new Map<string, { giftId: string; giftName: string; count: number; coins: number }>();

  constructor(now = Date.now()) {
    this.stats = this.empty(now);
  }

  private empty(now: number): SessionStats {
    return {
      sessionId: randomUUID(),
      startedAt: now,
      totals: {
        participants: 0,
        uniqueViewers: 0,
        comments: 0,
        likeEvents: 0,
        likes: 0,
        gifts: 0,
        giftItems: 0,
        follows: 0,
        shares: 0,
        joins: 0,
      },
      estimatedCoins: 0,
      giftsByType: [],
      topParticipants: [],
    };
  }

  get sessionId(): string {
    return this.stats.sessionId;
  }

  private user(userId: string, displayName: string): UserAgg {
    let u = this.users.get(userId);
    if (!u) {
      u = { userId, displayName, gifts: 0, coins: 0, comments: 0, likes: 0 };
      this.users.set(userId, u);
      if (this.users.size > 50_000) {
        // Bellek korumasi: en az etkilesimli kullanicilari at
        const sorted = [...this.users.values()].sort((a, b) => score(a) - score(b));
        for (const x of sorted.slice(0, 10_000)) this.users.delete(x.userId);
      }
    }
    u.displayName = displayName;
    return u;
  }

  record(ev: ProcessedEvent, displayName: string): void {
    const t = this.stats.totals;
    this.viewers.add(ev.user.userId);
    t.uniqueViewers = this.viewers.size;
    switch (ev.type) {
      case 'chat':
        t.comments++;
        this.user(ev.user.userId, displayName).comments++;
        break;
      case 'gift': {
        const coins = ev.diamondCount * ev.delta;
        t.gifts++;
        t.giftItems += ev.delta;
        this.stats.estimatedCoins += coins;
        const u = this.user(ev.user.userId, displayName);
        u.gifts += ev.delta;
        u.coins += coins;
        const g = this.gifts.get(ev.giftId) ?? { giftId: ev.giftId, giftName: ev.giftName, count: 0, coins: 0 };
        g.count += ev.delta;
        g.coins += coins;
        this.gifts.set(ev.giftId, g);
        break;
      }
      case 'like':
        t.likeEvents++;
        t.likes += ev.likeCount;
        this.user(ev.user.userId, displayName).likes += ev.likeCount;
        break;
      case 'follow':
        t.follows++;
        break;
      case 'share':
        t.shares++;
        break;
      case 'member':
        break;
    }
  }

  recordJoin(userId: string): void {
    this.stats.totals.joins++;
    this.participants.add(userId);
    this.stats.totals.participants = this.participants.size;
  }

  snapshot(): SessionStats {
    const top = [...this.users.values()]
      .sort((a, b) => score(b) - score(a))
      .slice(0, 15)
      .map((u) => ({ userId: u.userId, displayName: u.displayName, score: Math.round(score(u)), gifts: u.gifts, comments: u.comments }));
    return {
      ...this.stats,
      totals: { ...this.stats.totals },
      giftsByType: [...this.gifts.values()].sort((a, b) => b.coins - a.coins || b.count - a.count),
      topParticipants: top,
    };
  }

  reset(now = Date.now()): void {
    this.stats = this.empty(now);
    this.users.clear();
    this.viewers.clear();
    this.participants.clear();
    this.gifts.clear();
  }
}

function score(u: UserAgg): number {
  return u.coins * 2 + u.comments + u.likes * 0.02;
}
