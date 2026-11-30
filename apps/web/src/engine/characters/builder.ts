import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

export type Weights = [number, number][]; // [kemik indeksi, agirlik]
export type WeightFn = (p: Vector3) => Weights;
export type ColorFn = (p: Vector3, u: number, v: number) => Color;

export interface Ring {
  /** Halka merkezi */
  c: Vector3;
  /** Yanal yari genislik (X) */
  rx: number;
  /** On (+Z) derinlik */
  rzF: number;
  /** Arka (-Z) derinlik */
  rzB: number;
  /** Super-elips ussu (2 = elips, buyudukce koseli) */
  sq?: number;
}

const tmp = new Vector3();

/**
 * Prosedurel, deri agirlikli (skinned) geometri olusturucu.
 * Tum parcalar tek bir BufferGeometry'de birlesir: karakter basina tek cizim cagrisi.
 * Renkler vertex rengi olarak saklanir (tek ortak malzeme).
 */
export class GeometryBuilder {
  positions: number[] = [];
  colors: number[] = [];
  skinIndex: number[] = [];
  skinWeight: number[] = [];
  indices: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  addVertex(p: Vector3, color: Color, w: Weights): number {
    const i = this.vertexCount;
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(color.r, color.g, color.b);
    // En buyuk 4 agirligi al ve normalize et
    const sorted = w.filter((x) => x[1] > 0.0001).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const merged = new Map<number, number>();
    for (const [b, wt] of sorted) merged.set(b, (merged.get(b) ?? 0) + wt);
    const arr = [...merged.entries()];
    const sum = arr.reduce((s, x) => s + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      const e = arr[k];
      this.skinIndex.push(e ? e[0] : 0);
      this.skinWeight.push(e ? e[1] / sum : 0);
    }
    return i;
  }

  tri(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /**
   * Halkalar arasinda gecis yapan kapali tup (govde, kol, bacak, etek).
   * aMin/aMax ile acik (sektor) yuzey de uretilebilir (orn. onu acik yelek).
   */
  loft(
    rings: Ring[],
    segs: number,
    color: ColorFn,
    weights: WeightFn,
    opts: { capStart?: boolean; capEnd?: boolean; aMin?: number; aMax?: number; transform?: Matrix4 } = {},
  ): void {
    const closed = opts.aMin === undefined;
    const aMin = opts.aMin ?? 0;
    const aMax = opts.aMax ?? Math.PI * 2;
    const cols = closed ? segs : segs + 1;
    const start = this.vertexCount;
    const ringStarts: number[] = [];
    rings.forEach((r, ri) => {
      ringStarts.push(this.vertexCount);
      const exp = 2 / (r.sq ?? 2);
      for (let j = 0; j < cols; j++) {
        const a = aMin + ((aMax - aMin) * j) / segs;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const cx = Math.sign(ca) * Math.abs(ca) ** exp;
        const sz = Math.sign(sa) * Math.abs(sa) ** exp;
        const rz = sz >= 0 ? r.rzF : r.rzB;
        const p = new Vector3(r.c.x + r.rx * cx, r.c.y, r.c.z + rz * sz);
        if (opts.transform) p.applyMatrix4(opts.transform);
        this.addVertex(p, color(p, j / segs, ri / Math.max(1, rings.length - 1)), weights(p));
      }
    });
    for (let ri = 0; ri < rings.length - 1; ri++) {
      const r0 = ringStarts[ri];
      const r1 = ringStarts[ri + 1];
      for (let j = 0; j < segs; j++) {
        const j1 = closed ? (j + 1) % segs : j + 1;
        const a = r0 + j;
        const b = r0 + j1;
        const c = r1 + j;
        const d = r1 + j1;
        // Halkalar asagidan yukari veya yukaridan asagi olabilir: disa bakan sarim
        if (rings[ri + 1].c.y >= rings[ri].c.y) {
          this.tri(a, c, b);
          this.tri(b, c, d);
        } else {
          this.tri(a, b, c);
          this.tri(b, d, c);
        }
      }
    }
    const capRing = (ri: number, faceUp: boolean) => {
      const r = rings[ri];
      const p = r.c.clone();
      if (opts.transform) p.applyMatrix4(opts.transform);
      const center = this.addVertex(p, color(p, 0.5, ri / Math.max(1, rings.length - 1)), weights(p));
      const rs = ringStarts[ri];
      for (let j = 0; j < segs; j++) {
        const j1 = closed ? (j + 1) % segs : j + 1;
        if (faceUp) this.tri(rs + j1, rs + j, center);
        else this.tri(rs + j, rs + j1, center);
      }
    };
    if (closed) {
      const dirUp = rings[rings.length - 1].c.y >= rings[0].c.y;
      if (opts.capStart) capRing(0, !dirUp);
      if (opts.capEnd) capRing(rings.length - 1, dirUp);
    }
    void start;
  }

  /**
   * Elipsoid (super-elipsoid). keep ile bazi ucgenler atlanabilir (sac sinir cizgisi, yuz acikligi).
   * shape ile yerel noktalar sekillendirilebilir (cene daralmasi vb.)
   */
  ellipsoid(
    center: Vector3,
    radii: Vector3,
    segW: number,
    segH: number,
    color: ColorFn,
    weights: WeightFn,
    opts: {
      transform?: Matrix4;
      keep?: (local: Vector3) => boolean;
      shape?: (local: Vector3) => void;
      exp?: number;
    } = {},
  ): void {
    const exp = 2 / (opts.exp ?? 2);
    const grid: number[][] = [];
    const locals: Vector3[][] = [];
    for (let i = 0; i <= segH; i++) {
      const v = i / segH;
      const phi = v * Math.PI; // 0 ust kutup
      const row: number[] = [];
      const lrow: Vector3[] = [];
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      const spe = Math.sign(sp) * Math.abs(sp) ** exp;
      const cpe = Math.sign(cp) * Math.abs(cp) ** exp;
      const cols = i === 0 || i === segH ? 1 : segW;
      for (let j = 0; j < cols; j++) {
        const u = j / segW;
        const th = u * Math.PI * 2;
        const ct = Math.cos(th);
        const st = Math.sin(th);
        const cte = Math.sign(ct) * Math.abs(ct) ** exp;
        const ste = Math.sign(st) * Math.abs(st) ** exp;
        const local = new Vector3(radii.x * spe * cte, radii.y * cpe, radii.z * spe * ste);
        opts.shape?.(local);
        lrow.push(local.clone());
        const p = local.clone().add(center);
        if (opts.transform) p.applyMatrix4(opts.transform);
        row.push(this.addVertex(p, color(p, u, v), weights(p)));
      }
      grid.push(row);
      locals.push(lrow);
    }
    const keep = opts.keep;
    const ok = (...ls: Vector3[]) => !keep || ls.every((l) => keep(l));
    for (let i = 0; i < segH; i++) {
      for (let j = 0; j < segW; j++) {
        const j1 = (j + 1) % segW;
        if (i === 0) {
          const a = grid[0][0];
          const b = grid[1][j];
          const c = grid[1][j1];
          if (ok(locals[0][0], locals[1][j], locals[1][j1])) this.tri(a, c, b);
        } else if (i === segH - 1) {
          const a = grid[i][j];
          const b = grid[i][j1];
          const c = grid[segH][0];
          if (ok(locals[i][j], locals[i][j1], locals[segH][0])) this.tri(a, b, c);
        } else {
          const a = grid[i][j];
          const b = grid[i][j1];
          const c = grid[i + 1][j];
          const d = grid[i + 1][j1];
          const la = locals[i][j];
          const lb = locals[i][j1];
          const lc = locals[i + 1][j];
          const ld = locals[i + 1][j1];
          if (ok(la, lb, lc)) this.tri(a, b, c);
          if (ok(lb, ld, lc)) this.tri(b, d, c);
        }
      }
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(this.skinIndex), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(this.skinWeight), 4));
    const n = this.vertexCount;
    g.setIndex(n < 65535 ? new BufferAttribute(new Uint16Array(this.indices), 1) : new BufferAttribute(new Uint32Array(this.indices), 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Iki kemik arasinda y eksenine gore yumusak gecis */
export function blendY(y: number, top: number, bottom: number, upperBone: number, lowerBone: number, mid: number, half: number): Weights {
  const t = smoothstep(mid - half, mid + half, y); // 1 => ust kemik
  void top;
  void bottom;
  return [
    [upperBone, t],
    [lowerBone, 1 - t],
  ];
}

export function v3(x: number, y: number, z: number): Vector3 {
  return new Vector3(x, y, z);
}

export { tmp as _tmp };
