import type { RamySettings } from './types';

/*
 * Seytan taslama (cemrelerde tas atma) zaman cizelgesi. Sunucu (tamamlama anonsu) ve yayin ekrani
 * (karakterin nerede oldugu, kacinci tasi attigi) ayni formulu kullanir; boylece sayilar hep ayni kalir.
 */

/** Girisden ilk cemreye yuruyus (sn) */
export const RAMY_WALK_IN = 14;
/** Iki cemre arasi yuruyus (sn) */
export const RAMY_WALK_BETWEEN = 14;
/** Bir atisin icinde tasin elden ciktigi an (atis suresinin orani) */
export const RAMY_RELEASE = 0.45;
/** Cemre adlari: 0 kucuk (Ula), 1 orta (Vusta), 2 buyuk (Akabe) */
export const JAMARAT_NAMES = ['Küçük', 'Orta', 'Akabe'] as const;

export type RamyTiming = Pick<RamySettings, 'jamarat' | 'pebbles' | 'throwSec'>;

/** Bu ayarla atilacak cemreler: bayramin ilk gunu yalniz Akabe, tesrik gunleri ucu */
export function ramyJamarat(r: RamyTiming): number[] {
  return r.jamarat === 1 ? [2] : [0, 1, 2];
}

export function ramyTotalSec(r: RamyTiming): number {
  const n = ramyJamarat(r).length;
  return RAMY_WALK_IN + n * r.pebbles * r.throwSec + (n - 1) * RAMY_WALK_BETWEEN;
}

export interface RamyProgress {
  /** walk: cemreye yuruyor, throw: tas atiyor, done: bitti */
  phase: 'walk' | 'throw' | 'done';
  /** Yonelinen / atilan cemre (0..2) */
  jamrah: number;
  /** Yuruyusun geldigi cemre (girisse -1) */
  from: number;
  /** Bu cemreye atilmis tas */
  thrown: number;
  /** Toplam atilmis tas */
  total: number;
  /** Yuruyuste ilerleme 0..1 */
  walkFrac: number;
  /** Atis icindeki ilerleme 0..1 (RAMY_RELEASE aninda tas elden cikar) */
  throwFrac: number;
}

/** Katilmadan bu yana gecen sureye gore durum */
export function ramyProgress(r: RamyTiming, elapsedSec: number): RamyProgress {
  const list = ramyJamarat(r);
  let t = Math.max(0, elapsedSec);
  if (t < RAMY_WALK_IN) return { phase: 'walk', jamrah: list[0], from: -1, thrown: 0, total: 0, walkFrac: t / RAMY_WALK_IN, throwFrac: 0 };
  t -= RAMY_WALK_IN;
  for (let i = 0; i < list.length; i++) {
    const dur = r.pebbles * r.throwSec;
    if (t < dur) {
      const k = Math.floor(t / r.throwSec);
      const frac = (t - k * r.throwSec) / r.throwSec;
      const thrown = Math.min(r.pebbles, k + (frac >= RAMY_RELEASE ? 1 : 0));
      return { phase: 'throw', jamrah: list[i], from: list[i], thrown, total: i * r.pebbles + thrown, walkFrac: 1, throwFrac: frac };
    }
    t -= dur;
    if (i < list.length - 1) {
      if (t < RAMY_WALK_BETWEEN)
        return { phase: 'walk', jamrah: list[i + 1], from: list[i], thrown: 0, total: (i + 1) * r.pebbles, walkFrac: t / RAMY_WALK_BETWEEN, throwFrac: 0 };
      t -= RAMY_WALK_BETWEEN;
    }
  }
  const last = list[list.length - 1];
  return { phase: 'done', jamrah: last, from: last, thrown: r.pebbles, total: list.length * r.pebbles, walkFrac: 1, throwFrac: 0 };
}
