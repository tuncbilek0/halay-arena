import { Vector3 } from 'three';

/*
 * Cemerat koprusunun ust kati (stilize, olcek kucultulmus). Kopru ekseni X; hacilar -X'ten girip +X'ten cikar.
 * Cemreler sirayla: 0 Kucuk (Ula), 1 Orta (Vusta), 2 Akabe. Her cemre "stadyum" bicimli bir havuz ve
 * ortasinda uzun bir tas duvardir (gercekte oldugu gibi; figur yoktur).
 */
export const JAMRAH_X = [-22, 0, 22];
/** Havuzun yari uzunlugu (X) ve yari genisligi (Z) */
export const JAMRAH_A = [6.5, 7, 8];
export const JAMRAH_B = 3.2;
export const WALL_H = [4.2, 4.6, 5.2];
export const RIM_W = 0.45;
export const RIM_H = 1.0;
export const BASIN_DEPTH = 0.4;
export const ENTRY_X = -44;
export const EXIT_X = 46;
export const DECK_X0 = -58;
export const DECK_X1 = 58;
export const DECK_HALF_W = 24;
/** Katilimcilarin yurudugu serit (havuz kenarina yakin) ve kalabalik seritleri (daha disarida) */
export const PATH_Z = JAMRAH_B + 2.2;
export const CROWD_Z = [JAMRAH_B + 3.4, JAMRAH_B + 4.6, JAMRAH_B + 5.8, JAMRAH_B + 7.0, JAMRAH_B + 8.2, JAMRAH_B + 9.4];
const SLOT_GAP = 0.95;

/** Bir cemrenin bir yanindaki atis yeri sayisi (havuzun duz kenari boyunca) */
export function slotsPerSide(j: number): number {
  return Math.floor((2 * (JAMRAH_A[j] - JAMRAH_B)) / SLOT_GAP) + 1;
}

/** Bir cemredeki toplam atis yeri (iki yan, iki sira) */
export function slotCount(j: number): number {
  return slotsPerSide(j) * 4;
}

/**
 * Atis yeri: cift sayilar +Z, tek sayilar -Z yani; ilk sira havuz kenarinin dibinde, ikinci sira
 * (kalabalikta) bir adim arkada, araliklara denk gelecek sekilde.
 */
export function slotPoint(j: number, slot: number, out = new Vector3()): Vector3 {
  const side = slot % 2 === 0 ? 1 : -1;
  const n = slotsPerSide(j);
  const k = Math.floor(slot / 2);
  const row = Math.floor(k / n) % 2;
  const i = k % n;
  const half = ((n - 1) * SLOT_GAP) / 2;
  return out.set(JAMRAH_X[j] - half + i * SLOT_GAP + row * SLOT_GAP * 0.5, 0, side * (JAMRAH_B + RIM_W + 0.5 + row * 0.75));
}

export function slotSide(slot: number): 1 | -1 {
  return slot % 2 === 0 ? 1 : -1;
}

/** Duvarda tasin carptigi nokta (atanin yaninda, rastgele yukseklik) */
export function wallHit(j: number, side: number, x: number, r: () => number, out = new Vector3()): Vector3 {
  const halfLen = JAMRAH_A[j] - 1.2;
  const cx = Math.min(JAMRAH_X[j] + halfLen, Math.max(JAMRAH_X[j] - halfLen, x + (r() - 0.5) * 1.6));
  return out.set(cx, 0.8 + r() * (WALL_H[j] - 1.8), side * 0.46);
}

/** Cemreye bakis yonu (duvara dogru) */
export function faceWallYaw(side: number): number {
  return side > 0 ? Math.PI : 0;
}

/** Cizgi boyunca kesir (0..1) ile konum (yay uzunluguna gore) */
export function alongPath(pts: Vector3[], frac: number, out = new Vector3()): Vector3 {
  if (pts.length === 1) return out.copy(pts[0]);
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = pts[i].distanceTo(pts[i - 1]);
    lens.push(l);
    total += l;
  }
  let d = Math.min(1, Math.max(0, frac)) * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) return out.lerpVectors(pts[i], pts[i + 1], lens[i] > 0 ? Math.min(1, d / lens[i]) : 1);
    d -= lens[i];
  }
  return out.copy(pts[pts.length - 1]);
}
