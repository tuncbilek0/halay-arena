import type { GiftLiveEvent } from '@halay/shared';

/**
 * Hediye streak (kombo) takibi.
 *
 * TikTok streak yapilabilen hediyelerde (giftType 1) her yeni adet icin
 * kumulatif repeatCount ile tekrar olay gonderir ve streak bitince
 * repeatEnd=true ile son bir olay daha gonderir. Ayni hediyeyi iki kez
 * saymamak icin her streak'in son goruldugu adedi tutar ve yalnizca
 * ARTISI (delta) isleme aliriz. Boylece:
 *   - 1,2,3,(3 repeatEnd) => toplam 3
 *   - Sira disi / tekrar gelen olaylar (2 sonra 2) => ikinci 0 sayilir
 *   - Tek gonderilen streak hediyesi (1, 1 repeatEnd) => toplam 1
 */
export interface StreakResult {
  /** Bu olayla eklenen yeni adet. 0 ise islenecek yeni hediye yok. */
  delta: number;
  /** Streak bu olayla bitti mi */
  ended: boolean;
}

interface StreakEntry {
  count: number;
  ended: boolean;
  touchedAt: number;
}

export class GiftStreakTracker {
  private streaks = new Map<string, StreakEntry>();

  constructor(private readonly ttlMs = 5 * 60_000) {}

  private key(ev: GiftLiveEvent): string {
    // groupId yoksa ayni kullanici + hediye icin tek streak varsayilir
    return `${ev.user.userId}|${ev.giftId}|${ev.groupId || '-'}`;
  }

  process(ev: GiftLiveEvent, now = Date.now()): StreakResult {
    if (!ev.streakable) {
      // Streak'siz hediye: repeatCount adet tek seferde gelir
      return { delta: Math.max(1, ev.repeatCount), ended: true };
    }
    const k = this.key(ev);
    let entry = this.streaks.get(k);
    if (entry && entry.ended && now - entry.touchedAt > 3000 && ev.repeatCount <= 1 && !ev.repeatEnd) {
      // Ayni groupId ile yeni bir streak basladi (bazi istemciler groupId yenilemez)
      entry = undefined;
    }
    if (!entry) {
      entry = { count: 0, ended: false, touchedAt: now };
      this.streaks.set(k, entry);
    }
    const delta = Math.max(0, ev.repeatCount - entry.count);
    if (ev.repeatCount > entry.count) entry.count = ev.repeatCount;
    entry.touchedAt = now;
    if (ev.repeatEnd) entry.ended = true;
    return { delta, ended: ev.repeatEnd };
  }

  prune(now = Date.now()): void {
    for (const [k, e] of this.streaks) {
      if (now - e.touchedAt > this.ttlMs) this.streaks.delete(k);
    }
  }

  get size(): number {
    return this.streaks.size;
  }
}
