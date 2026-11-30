import { CanvasTexture, DoubleSide, LatheGeometry, MeshStandardMaterial, SRGBColorSpace, TorusGeometry, Vector2, type BufferGeometry } from 'three';

/* Cuval: torba seklinde dondurulmus profil (kirisikli), cuval bezi dokusu, serit ve damga. */

/** Profil: [yaricap, yukseklik] (yukseklik 0..1; olcek ile cuvalin gercek boyu verilir) */
const PROFILE: [number, number][] = [
  [0, 0],
  [0.19, 0],
  [0.275, 0.022],
  [0.318, 0.07],
  [0.327, 0.17],
  [0.32, 0.33],
  [0.302, 0.5],
  [0.28, 0.66],
  [0.252, 0.8],
  [0.23, 0.92],
  [0.22, 1],
];

/** Bir cuvalin ust kenar yaricapi (eller buradan tutar) */
export const SACK_TOP_R = 0.226;

let geo: BufferGeometry | null = null;
let rim: BufferGeometry | null = null;

/** Kirisikli torba geometrisi (tum cuvallarda ortak) */
export function sackGeometry(): BufferGeometry {
  if (geo) return geo;
  const g = new LatheGeometry(
    PROFILE.map(([r, y]) => new Vector2(r, y)),
    40,
  );
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(x, z);
    // Dikey kirisikliklar (ustte toplanan kumas daha cok kirisir) + birkac yatay kat
    const top = Math.min(1, Math.max(0, (y - 0.55) / 0.45));
    const bottom = Math.min(1, Math.max(0, (0.3 - y) / 0.3));
    const k =
      1 +
      (0.02 + 0.07 * top) * Math.sin(a * 9 + y * 2.5 + Math.sin(a * 3) * 0.8) +
      (0.012 + 0.04 * top) * Math.sin(a * 17 + 1.3 + y * 6) +
      0.016 * Math.sin(y * 19 + a * 2) * (1 - top) +
      // Altta ayaklarin cevresinde toplanan kumas: genis, yumusak kivrimlar
      0.035 * bottom * Math.sin(a * 5 + 0.7);
    p.setXYZ(i, (x / r) * r * k, y, (z / r) * r * k);
  }
  g.computeVertexNormals();
  geo = g;
  return g;
}

/** Ust kenarin kivrik agzi */
export function rimGeometry(): BufferGeometry {
  if (rim) return rim;
  rim = new TorusGeometry(SACK_TOP_R + 0.008, 0.022, 6, 32).rotateX(Math.PI / 2);
  return rim;
}

/** Cuval bezi dokusu: orgu, lekeler, renkli serit ve "UN" damgasi */
function burlap(stripe: string, stamp: string): CanvasTexture {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d3bd92';
  ctx.fillRect(0, 0, W, H);
  // Orgu: ince yatay ve dikey iplikler
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < H; y += 3) {
    ctx.fillStyle = `rgba(${90 + rnd() * 40}, ${70 + rnd() * 30}, ${40 + rnd() * 20}, ${0.12 + rnd() * 0.12})`;
    ctx.fillRect(0, y, W, 1);
  }
  for (let x = 0; x < W; x += 3) {
    ctx.fillStyle = `rgba(255, 240, 210, ${0.05 + rnd() * 0.08})`;
    ctx.fillRect(x, 0, 1, H);
  }
  // Lekeler / toz
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 10 + rnd() * 40;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(110, 85, 50, ${0.08 + rnd() * 0.1})`);
    rg.addColorStop(1, 'rgba(110, 85, 50, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Dikey seritler (un cuvali gibi): onde ve arkada uc ince cizgi; dikis arkada
  const vstripes = (u: number) => {
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = stripe;
    for (const du of [-0.028, 0, 0.028]) ctx.fillRect((u + du) * W - (du === 0 ? 5 : 3), 0, du === 0 ? 10 : 6, H);
    ctx.globalAlpha = 1;
  };
  vstripes(0.5);
  vstripes(0.0);
  vstripes(1.0);
  ctx.fillStyle = 'rgba(80, 60, 35, 0.35)';
  ctx.fillRect(0, 0, 3, H);
  ctx.fillRect(W - 3, 0, 3, H);
  // Damga: iki yanda solgun "UN 50 KG" (yandan bakan kamera gorur)
  for (const u of [0.25, 0.75]) {
    ctx.save();
    ctx.translate(W * u, H * 0.45);
    ctx.scale(0.8, 1);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = stamp;
    ctx.strokeStyle = stamp;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 58, 42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '900 46px "Baloo 2", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('UN', 0, 2);
    ctx.font = '800 18px "Segoe UI", sans-serif';
    ctx.fillText('50 KG', 0, 62);
    ctx.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const VARIANTS: [string, string][] = [
  ['#b3261e', '#a3241c'],
  ['#1f5fa8', '#1f4f8f'],
  ['#2f7d32', '#2a6a2e'],
  ['#b3261e', '#1f4f8f'],
];

let mats: MeshStandardMaterial[] | null = null;
let rimMat: MeshStandardMaterial | null = null;

/** Cuval malzemeleri (birkac serit rengi); tum cuvallar paylasir */
export function sackMaterials(): MeshStandardMaterial[] {
  if (mats) return mats;
  mats = VARIANTS.map(([s, st]) => new MeshStandardMaterial({ map: burlap(s, st), roughness: 0.97, metalness: 0, side: DoubleSide }));
  return mats;
}

export function rimMaterial(): MeshStandardMaterial {
  if (rimMat) return rimMat;
  rimMat = new MeshStandardMaterial({ color: '#a88a5c', roughness: 1 });
  return rimMat;
}

export function disposeSackAssets(): void {
  geo?.dispose();
  rim?.dispose();
  for (const m of mats ?? []) {
    m.map?.dispose();
    m.dispose();
  }
  rimMat?.dispose();
  geo = null;
  rim = null;
  mats = null;
  rimMat = null;
}
