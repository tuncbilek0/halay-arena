import { Vector3 } from 'three';
import type { FormationId } from '@halay/shared';

/**
 * Halay zincirinin yerlesimi. Dansci konumlari "hat uzayi"nda tanimlanir:
 *  s = zincir boyunca mesafe (lider en buyuk s; s azaldikca zincirin sonuna gidilir)
 *  n = ileri/geri (pozitif = merkeze dogru, dansçilarin yuzunun baktigi yon)
 *
 * Yarim daire (arc) modu: zincir kameraya acik bir yay uzerindedir. Kalabalik bir sirayi
 * doldurunca zincir arkadaki ikinci yaya donup ters yonde devam eder (yilan halay);
 * tum siralar kameraya donuktur. Tek sirali (ters) satirlardaki dansçilar "aynali"dir:
 * zincirdeki komsulari ters taraftadir, el tutusu ve adimlar buna gore ayarlanir.
 *
 * Halka (circle) modu: halay ortadaki davul-zurna ve gelin-damadin etrafinda doner.
 * Kisi azken ortadakileri saran acik bir yaydir (aciklik kameraya bakar, ortadakiler gorunur);
 * kalabalik arttikca kapali bir cembere doner (bas ile son arasinda geleneksel kucuk aciklik) ve
 * cember kapaliyken hat saga ilerler (halka doner).
 */
interface Row {
  /** Bu siranin basladigi lider mesafesi */
  d0: number;
  /** Sira uzunlugu (m) */
  len: number;
  radius: number;
  /** Sira basindaki aci */
  th0: number;
  /** +1: aci artarak (izleyicinin sagina), -1: azalarak */
  dir: 1 | -1;
}

const ROW_GAP = 1.05;
/** Halkada halay basi ile sondaki kisi arasindaki aciklik (m) */
export const CIRCLE_GAP = 0.85;
const CIRCLE_MIN_R = 1.35;
/** Ortada davul-zurna ve gelin-damat varken halkanin en kucuk yaricapi (m) */
const CIRCLE_CENTER_R = 2.7;

export class Formation {
  kind: FormationId = 'arc';
  R = 4;
  center = new Vector3(0, 0, 0);
  spacing = 0.62;
  travelS = 0;
  count = 0;
  /** On siranin yay acisi (rad) */
  span = 0;
  rows: Row[] = [];
  private maxSpan = 3;
  private rowCap = 40;
  /** Halkanin ortasinda davul-zurna / gelin-damat duruyor mu (yaricap alt siniri buna gore) */
  centerFigures = true;
  /** Halka kapali mi (cevre dolu); acikken yay ortalanir, aciklik kameraya bakar */
  closed = false;

  update(dt: number, count: number, spacing: number, kind: FormationId, travelSpeed: number, portrait: boolean): void {
    this.kind = kind;
    this.count = count;
    this.spacing += (spacing - this.spacing) * (1 - Math.exp(-dt / 0.8));
    const sp = this.spacing;
    let target: number;
    if (kind === 'arc') {
      const crowd = Math.min(1, Math.max(0, (count - 20) / 30));
      this.maxSpan = portrait ? 3.3 + 0.7 * crowd : 2.5 + 0.5 * crowd;
      // On sira kapasitesi: cok kalabalikta yay sonsuza dek buyumesin, arka siralar acilsin
      this.rowCap = portrait ? 36 : 46;
      const front = Math.min(count, this.rowCap);
      target = Math.max(4, (Math.max(1, front - 1) * sp) / this.maxSpan);
    } else {
      // Cevre = zincir uzunlugu + bas ile son arasindaki aciklik -> cember tam kapanir.
      // Cok az kiside dansçilar ic ice girmesin diye alt sinir var (o zaman halka acik kalir).
      const C = Math.max(1, count - 1) * sp + CIRCLE_GAP;
      target = Math.max(this.centerFigures ? CIRCLE_CENTER_R : CIRCLE_MIN_R, C / (Math.PI * 2));
      const closed = C >= Math.PI * 2 * this.R - 0.05;
      if (closed) {
        this.travelS += travelSpeed * dt;
      } else {
        // Acik yay: arkada ortalanir. Hedefe en kisa yoldan gidilsin diye once tam tur kadar sarilir.
        const goal = ((Math.max(1, count) - 1) / 2) * sp;
        const turn = Math.PI * 2 * this.R;
        let delta = this.travelS - goal;
        delta -= Math.round(delta / turn) * turn;
        this.travelS = goal + delta * Math.exp(-dt / 1.2);
      }
      this.closed = closed;
    }
    this.R += (target - this.R) * (1 - Math.exp(-dt / 1.4));
    this.layoutRows();
  }

  /** Siralari mevcut R'ye gore kurar */
  private layoutRows(): void {
    const sp = this.spacing;
    const total = Math.max(0, this.count - 1) * sp;
    this.rows = [];
    if (this.kind !== 'arc') {
      this.span = total / this.R;
      return;
    }
    const frontLen = Math.min(total, Math.max(0, this.rowCap - 1) * sp);
    const span0 = frontLen / this.R;
    this.span = span0;
    let d0 = 0;
    let r = 0;
    // Sira gecislerinde bir bosluk payi (kosede donus)
    while (true) {
      const radius = this.R + r * ROW_GAP;
      const dir: 1 | -1 = r % 2 === 0 ? 1 : -1;
      const half = span0 / 2;
      const th0 = dir === 1 ? -half : half;
      // Arka siralar ayni aciyi kullanir ama yaricap buyuk oldugu icin daha fazla kisi alir
      const len = r === 0 ? frontLen : span0 * radius;
      this.rows.push({ d0, len, radius, th0, dir });
      d0 += len + sp; // bir sonraki siranin ilk dansçisi kose boyunca bir bosluk sonra
      r++;
      if (d0 > total + 0.001 || r > 12) break;
    }
  }

  /** Lidere mesafe -> sira */
  private rowOf(d: number): Row {
    if (this.rows.length === 0) return { d0: 0, len: 0, radius: this.R, th0: 0, dir: 1 };
    for (let i = this.rows.length - 1; i >= 0; i--) if (d >= this.rows[i].d0 - this.spacing / 2) return this.rows[i];
    return this.rows[0];
  }

  /** k. sira (0 = lider) icin hat konumu */
  slotS(k: number): number {
    if (this.kind === 'arc') return this.sLead() - k * this.spacing;
    return this.travelS - k * this.spacing;
  }

  private sLead(): number {
    return ((Math.min(this.count, this.rowCap) - 1) / 2) * this.spacing;
  }

  private angleRadius(s: number): { th: number; radius: number; mirror: boolean } {
    if (this.kind !== 'arc') return { th: -s / this.R, radius: this.R, mirror: false };
    const d = this.sLead() - s;
    const row = this.rowOf(d);
    const t = d - row.d0;
    return { th: row.th0 + (row.dir * t) / row.radius, radius: row.radius, mirror: row.dir === -1 };
  }

  point(s: number, n: number, out: Vector3): Vector3 {
    const { th, radius } = this.angleRadius(s);
    const r = radius - n;
    return out.set(this.center.x + Math.sin(th) * r, 0, this.center.z - Math.cos(th) * r);
  }

  /** Merkeze dogru (dansçinin yuzunun baktigi) yon */
  forward(s: number, out: Vector3): Vector3 {
    const { th } = this.angleRadius(s);
    return out.set(-Math.sin(th), 0, Math.cos(th));
  }

  yaw(s: number): number {
    const { th } = this.angleRadius(s);
    return Math.atan2(-Math.sin(th), Math.cos(th));
  }

  /** Bu konumdaki dansçi aynali mi (zincirin lider tarafi dansçinin solunda) */
  mirrored(s: number): boolean {
    return this.angleRadius(s).mirror;
  }

  /** Hat ilerleme yonunun (artan s) dunya yonu */
  travelDir(s: number, out: Vector3): Vector3 {
    const a = this.point(s + 0.05, 0, new Vector3());
    const b = this.point(s - 0.05, 0, new Vector3());
    return out.subVectors(a, b).setY(0).normalize();
  }

  /** Dunya noktasini hat uzayina cevirir */
  toLine(p: Vector3): { s: number; n: number } {
    const dx = p.x - this.center.x;
    const dz = p.z - this.center.z;
    const th = Math.atan2(dx, -dz);
    const r = Math.hypot(dx, dz);
    if (this.kind !== 'arc' || this.rows.length <= 1) {
      const R = this.rows[0]?.radius ?? this.R;
      if (this.kind !== 'arc') return { s: -th * this.R, n: this.R - r };
      const row = this.rows[0] ?? { d0: 0, th0: -this.span / 2, dir: 1 as const, radius: R };
      const d = row.d0 + (th - row.th0) * row.radius * row.dir;
      return { s: this.sLead() - d, n: R - r };
    }
    // En yakin sirayi yaricaptan bul
    let best = this.rows[0];
    for (const row of this.rows) if (Math.abs(row.radius - r) < Math.abs(best.radius - r)) best = row;
    const d = best.d0 + (th - best.th0) * best.radius * best.dir;
    return { s: this.sLead() - d, n: best.radius - r };
  }

  /** Dis yaricap (en arka sira) */
  outerRadius(): number {
    return this.rows.length ? this.rows[this.rows.length - 1].radius : this.R;
  }

  /** On siranin sag ucunun (zincirin ilk sirasinin bittigi kose) biraz otesi */
  frontRightEnd(extra: number, n: number, out: Vector3): Vector3 {
    const row = this.rows[0];
    if (!row) return this.point(this.slotS(this.count - 1) - extra, n, out);
    const th = row.th0 + (row.len + extra) / row.radius;
    const r = row.radius - n;
    return out.set(this.center.x + Math.sin(th) * r, 0, this.center.z - Math.cos(th) * r);
  }

  /** Kamera cercevelemesi icin zincirin dunya sinirlari (yaklasik) */
  extent(): { minX: number; maxX: number; minZ: number; maxZ: number } {
    const R = this.outerRadius();
    if (this.kind === 'circle' && !this.closed) {
      // Acik halka: yalnizca dolu yay + ortadakiler (kamera bos on yariyi kadrajlamasin)
      const half = Math.min(Math.PI, this.span / 2);
      const w = half < Math.PI / 2 ? Math.sin(half) * R : R;
      const front = this.centerFigures ? 0.6 : -Math.cos(half) * R;
      return { minX: this.center.x - w, maxX: this.center.x + w, minZ: this.center.z - R, maxZ: this.center.z + Math.max(front, -Math.cos(half) * R) };
    }
    if (this.kind === 'circle' || this.span > Math.PI) {
      const minZ = this.center.z - R;
      const maxZ = this.kind === 'circle' ? this.center.z + R : this.center.z - Math.cos(this.span / 2) * this.R;
      return { minX: this.center.x - R, maxX: this.center.x + R, minZ, maxZ };
    }
    const half = this.span / 2;
    const w = Math.sin(half) * R;
    return {
      minX: this.center.x - w,
      maxX: this.center.x + w,
      minZ: this.center.z - R,
      maxZ: this.center.z - Math.cos(half) * this.R,
    };
  }
}
