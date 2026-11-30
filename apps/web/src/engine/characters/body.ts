import { BufferGeometry, Color, Matrix4, Quaternion, Vector3, Euler } from 'three';
import type { Appearance } from './appearance';
import { GeometryBuilder, smoothstep, v3, type Ring, type Weights } from './builder';
import { BI, restPositions, type BodyType } from './rig';

/* =====================================================================
 *  Prosedurel insan govdesi: anatomik oranli, yuz detayli, kiyafetli,
 *  21 kemige yumusak deri agirliklariyla baglanmis tek parca mesh.
 * ===================================================================== */

const C = (hex: string) => new Color(hex);

function mixW(base: Weights, bone: number, w: number): Weights {
  if (w <= 0) return base;
  const out: Weights = base.map(([b, x]) => [b, x * (1 - w)]);
  out.push([bone, w]);
  return out;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

interface TorsoProfile {
  y: number;
  rx: number;
  f: number;
  b: number;
}

const TORSO: Record<BodyType, TorsoProfile[]> = {
  m: [
    { y: 0.875, rx: 0.132, f: 0.08, b: 0.088 },
    { y: 0.95, rx: 0.157, f: 0.095, b: 0.114 },
    { y: 1.02, rx: 0.151, f: 0.096, b: 0.104 },
    { y: 1.1, rx: 0.142, f: 0.099, b: 0.092 },
    { y: 1.19, rx: 0.152, f: 0.106, b: 0.093 },
    { y: 1.28, rx: 0.168, f: 0.116, b: 0.099 },
    { y: 1.36, rx: 0.177, f: 0.11, b: 0.1 },
    { y: 1.415, rx: 0.165, f: 0.088, b: 0.092 },
    { y: 1.45, rx: 0.138, f: 0.074, b: 0.08 },
    { y: 1.49, rx: 0.074, f: 0.06, b: 0.064 },
  ],
  f: [
    { y: 0.865, rx: 0.142, f: 0.083, b: 0.093 },
    { y: 0.94, rx: 0.17, f: 0.094, b: 0.122 },
    { y: 1.01, rx: 0.156, f: 0.09, b: 0.108 },
    { y: 1.09, rx: 0.127, f: 0.087, b: 0.085 },
    { y: 1.165, rx: 0.136, f: 0.105, b: 0.085 },
    { y: 1.235, rx: 0.146, f: 0.122, b: 0.09 },
    { y: 1.305, rx: 0.15, f: 0.1, b: 0.092 },
    { y: 1.38, rx: 0.148, f: 0.08, b: 0.085 },
    { y: 1.415, rx: 0.122, f: 0.068, b: 0.073 },
    { y: 1.455, rx: 0.066, f: 0.054, b: 0.058 },
  ],
};

/** Govde profilini verilen y'de interpole eder */
function torsoAt(prof: TorsoProfile[], y: number): TorsoProfile {
  if (y <= prof[0].y) return prof[0];
  for (let i = 0; i < prof.length - 1; i++) {
    const a = prof[i];
    const b = prof[i + 1];
    if (y <= b.y) {
      const t = (y - a.y) / (b.y - a.y);
      return { y, rx: lerp(a.rx, b.rx, t), f: lerp(a.f, b.f, t), b: lerp(a.b, b.b, t) };
    }
  }
  return prof[prof.length - 1];
}

function profileFor(ap: Appearance): TorsoProfile[] {
  return TORSO[ap.body].map((p) => ({ ...p, rx: p.rx * ap.build, f: p.f * ap.build, b: p.b * (0.5 + ap.build * 0.5) }));
}

/**
 * Govdenin on yuzeyi (karakter uzayi, olcek 1, giysi kalinligi dahil yaklasik):
 * y yuksekliginde yari genislik ve on derinlik. Takı/aksesuar yerlestirmek icin.
 */
export function torsoFront(ap: Appearance, y: number): { rx: number; f: number } {
  const t = torsoAt(profileFor(ap), y);
  const extra = ap.dress ? 0.022 : 0.016;
  return { rx: t.rx * 1.06 + extra, f: t.f * 1.06 + extra };
}

/** Bel kusaginin yuksekligi ve dis yuzeyi (takı altinlari kusaga dizilir) */
export function beltRing(ap: Appearance): { y: number; rx: number; f: number } {
  const y = ap.body === 'm' ? restPositions('m').Hips.y + 0.07 : 1.09;
  const t = torsoAt(profileFor(ap), y);
  const extra = (ap.dress ? 0.035 : 0.012) + 0.008;
  return { y, rx: t.rx * 1.06 + extra, f: t.f * 1.06 + extra };
}

export function buildBodyGeometry(ap: Appearance): BufferGeometry {
  const g = new GeometryBuilder();
  const type = ap.body;
  const P = restPositions(type);
  const prof = profileFor(ap);

  const skin = C(ap.skin);
  const shirt = C(ap.suit ? ap.pants : ap.shirt);
  const pants = C(ap.pants);
  const hair = C(ap.hair);
  const shoe = C(ap.shoes);
  const trim = C(ap.trim);

  // ---------------------------------------------------------------
  //  Agirlik fonksiyonlari
  // ---------------------------------------------------------------
  const torsoWeights = (p: Vector3): Weights => {
    let w: Weights;
    const y = p.y;
    if (y < P.Spine.y - 0.05) w = [[BI.Hips, 1]];
    else if (y < P.Spine.y + 0.05) {
      const t = smoothstep(P.Spine.y - 0.05, P.Spine.y + 0.05, y);
      w = [
        [BI.Hips, 1 - t],
        [BI.Spine, t],
      ];
    } else if (y < P.Chest.y - 0.06) w = [[BI.Spine, 1]];
    else if (y < P.Chest.y + 0.06) {
      const t = smoothstep(P.Chest.y - 0.06, P.Chest.y + 0.06, y);
      w = [
        [BI.Spine, 1 - t],
        [BI.Chest, t],
      ];
    } else if (y < P.Neck.y - 0.02) w = [[BI.Chest, 1]];
    else {
      const t = smoothstep(P.Neck.y - 0.02, P.Neck.y + 0.03, y);
      w = [
        [BI.Chest, 1 - t],
        [BI.Neck, t],
      ];
    }
    // Omuz (kopruculuk kemigi) etkisi: omuz silkme ve titreme icin
    const clav = smoothstep(0.06, 0.15, Math.abs(p.x)) * smoothstep(P.Neck.y - 0.13, P.Neck.y - 0.035, y) * 0.8;
    w = mixW(w, p.x > 0 ? BI.L_Shoulder : BI.R_Shoulder, clav);
    // Kasik bolgesinde bacak etkisi (yirtilmayi onler)
    const leg = smoothstep(P.Hips.y - 0.02, P.Hips.y - 0.1, y) * smoothstep(0.02, 0.08, Math.abs(p.x)) * 0.55;
    w = mixW(w, p.x > 0 ? BI.L_UpperLeg : BI.R_UpperLeg, leg);
    return w;
  };

  // ---------------------------------------------------------------
  //  Govde (gomlek / ceket)
  // ---------------------------------------------------------------
  const TORSO_SEGS = 20;
  const torsoRings: Ring[] = prof.map((p) => ({ c: v3(0, p.y, 0), rx: p.rx, rzF: p.f, rzB: p.b, sq: 2.25 }));
  const pantsTop = type === 'm' ? P.Hips.y + 0.02 : P.Hips.y + 0.02;
  g.loft(
    torsoRings,
    TORSO_SEGS,
    (p) => (p.y < pantsTop ? pants : shirt),
    torsoWeights,
    { capStart: true },
  );

  // Damat: beyaz gomlek on paneli ve kravat
  if (ap.suit) {
    const front: Ring[] = [1.2, 1.28, 1.36, 1.42].map((y) => {
      const t = torsoAt(prof, y);
      return { c: v3(0, y, 0), rx: t.rx * 1.004 + 0.002, rzF: t.f + 0.004, rzB: t.b, sq: 2.25 };
    });
    const white = C('#fbfbf7');
    g.loft(front, 6, () => white, torsoWeights, { aMin: Math.PI / 2 - 0.42, aMax: Math.PI / 2 + 0.42 });
    // Ceket yakasi (lapel) kenar cizgisi icin hafif koyu bant
    const tie = C(ap.tie);
    const tieTop = torsoAt(prof, 1.41);
    const m = new Matrix4().makeTranslation(0, 0, 0);
    g.ellipsoid(v3(0, 1.3, torsoAt(prof, 1.3).f + 0.008), v3(0.02, 0.11, 0.006), 6, 8, () => tie, torsoWeights, { transform: m, exp: 3 });
    g.ellipsoid(v3(0, 1.405, tieTop.f + 0.006), v3(0.022, 0.016, 0.01), 6, 6, () => tie, torsoWeights);
  }

  // Yaka
  g.loft(
    [
      { c: v3(0, P.Neck.y - 0.045, -0.005), rx: 0.074, rzF: 0.066, rzB: 0.07 },
      { c: v3(0, P.Neck.y - 0.01, -0.005), rx: 0.064, rzF: 0.06, rzB: 0.064 },
    ],
    14,
    () => (ap.suit ? C('#fbfbf7') : shirt),
    torsoWeights,
  );

  // Yelek / cepken (onu acik)
  if (ap.vest) {
    const vest = C(ap.vest);
    const y0 = type === 'm' ? 0.99 : 1.12;
    const y1 = type === 'm' ? 1.43 : 1.39;
    const ys = [y0, y0 + (y1 - y0) * 0.25, y0 + (y1 - y0) * 0.5, y0 + (y1 - y0) * 0.75, y1 - 0.02, y1];
    const rings: Ring[] = ys.map((y) => {
      const t = torsoAt(prof, y);
      return { c: v3(0, y, 0), rx: t.rx * 1.05 + 0.008, rzF: t.f * 1.05 + 0.008, rzB: t.b * 1.05 + 0.008, sq: 2.25 };
    });
    const segs = 18;
    g.loft(
      rings,
      segs,
      (p, u, v) => (u < 0.06 || u > 0.94 || v < 0.12 ? trim : vest),
      torsoWeights,
      { aMin: Math.PI / 2 + 0.45, aMax: Math.PI / 2 + Math.PI * 2 - 0.45 },
    );
  }

  // Kusak (renkli seritli bel bagi)
  {
    const s1 = C(ap.sash);
    const s2 = C(ap.sash2);
    const yc = type === 'm' ? P.Hips.y + 0.07 : 1.09;
    const half = type === 'm' ? 0.045 : 0.03;
    const extra = ap.dress ? 0.035 : 0.012;
    const rings: Ring[] = [yc - half, yc, yc + half].map((y) => {
      const t = torsoAt(prof, y);
      return { c: v3(0, y, 0), rx: t.rx * 1.06 + extra, rzF: t.f * 1.06 + extra, rzB: t.b * 1.06 + extra, sq: 2.2 };
    });
    g.loft(rings, 24, (p, u, v) => (ap.suit ? pants : Math.floor(u * 24 + v * 2) % 3 === 0 ? s2 : s1), torsoWeights);
  }

  // ---------------------------------------------------------------
  //  Boyun ve bas
  // ---------------------------------------------------------------
  const headScale = type === 'm' ? 1.08 : 1.04;
  const neckR = type === 'm' ? 0.057 : 0.048;
  g.loft(
    [
      { c: v3(0, P.Neck.y - 0.05, -0.008), rx: neckR * 1.15, rzF: neckR * 1.05, rzB: neckR * 1.1 },
      { c: v3(0, P.Neck.y + 0.02, -0.004), rx: neckR, rzF: neckR * 0.98, rzB: neckR },
      { c: v3(0, P.Head.y + 0.03, 0.004), rx: neckR * 0.98, rzF: neckR * 0.95, rzB: neckR },
    ],
    12,
    () => skin,
    (p) => {
      if (p.y < P.Neck.y) {
        const t = smoothstep(P.Neck.y - 0.05, P.Neck.y, p.y);
        return [
          [BI.Chest, 1 - t],
          [BI.Neck, t],
        ];
      }
      const t = smoothstep(P.Head.y - 0.03, P.Head.y + 0.03, p.y);
      return [
        [BI.Neck, 1 - t],
        [BI.Head, t],
      ];
    },
  );

  const headW = (): Weights => [[BI.Head, 1]];
  const hr = new Vector3(type === 'm' ? 0.098 : 0.093, type === 'm' ? 0.118 : 0.112, type === 'm' ? 0.108 : 0.103).multiplyScalar(headScale);
  const hc = new Vector3(0, P.Head.y + hr.y * 0.84, P.Head.z + 0.014);
  const cheek = C('#d9806e');
  const stubble = skin.clone().lerp(hair, 0.42);
  const lip = skin.clone().lerp(C('#a4473f'), 0.55);
  const jawShape = (l: Vector3) => {
    // Cene ve yanak sekillendirme
    if (l.y < -0.015) {
      const t = Math.min(1, (-l.y - 0.015) / (hr.y - 0.015));
      l.x *= 1 - 0.3 * t ** 1.3;
      if (l.z > 0) l.z *= 1 - 0.08 * t;
      else l.z *= 1 - 0.25 * t;
    }
    if (l.z < 0 && l.y > 0) {
      l.z *= 1.04; // arka kafa
    }
    if (l.z > 0.05 && Math.abs(l.y) < 0.03) l.z += 0.004; // elmacik
  };
  g.ellipsoid(
    hc,
    hr,
    22,
    18,
    (p) => {
      const l = p.clone().sub(hc);
      let c = skin;
      // Yanak allik
      const dl = Math.hypot(Math.abs(l.x) - 0.055, l.y + 0.025);
      if (l.z > 0.04 && dl < 0.03) c = skin.clone().lerp(cheek, 0.22 * (1 - dl / 0.03));
      if (ap.beard && l.y < -0.035 && l.z > -0.03) c = stubble;
      return c;
    },
    headW,
    { shape: jawShape },
  );

  // Yuzey uzerindeki noktayi bul (ozellik yerlestirme icin)
  const surfZ = (x: number, y: number) => {
    const k = 1 - (x * x) / (hr.x * hr.x) - (y * y) / (hr.y * hr.y);
    const l = new Vector3(x, y, hr.z * Math.sqrt(Math.max(0.0001, k)));
    jawShape(l);
    return l.z;
  };

  // Kulaklar
  for (const s of [1, -1]) {
    g.ellipsoid(hc.clone().add(v3(s * hr.x * 0.98, -0.01, -0.005)), v3(0.014, 0.03, 0.022), 8, 8, () => skin, headW);
  }
  // Gozler
  const eyeY = 0.012;
  const eyeX = 0.037 * headScale;
  const eyeWhite = C('#f7f4ef');
  const iris = C(ap.eye);
  const pupil = C('#0b0806');
  for (const s of [1, -1]) {
    const z = surfZ(eyeX, eyeY);
    g.ellipsoid(hc.clone().add(v3(s * eyeX, eyeY, z - 0.008)), v3(0.0205, 0.0148, 0.012), 10, 8, () => eyeWhite, headW);
    g.ellipsoid(hc.clone().add(v3(s * (eyeX - 0.002), eyeY - 0.001, z + 0.0025)), v3(0.0108, 0.0118, 0.004), 8, 6, () => iris, headW);
    g.ellipsoid(hc.clone().add(v3(s * (eyeX - 0.002), eyeY - 0.001, z + 0.0055)), v3(0.0045, 0.005, 0.0025), 6, 4, () => pupil, headW);
    // Ust goz kapagi golgesi
    g.ellipsoid(hc.clone().add(v3(s * eyeX, eyeY + 0.0145, z - 0.004)), v3(0.0215, 0.0045, 0.008), 8, 4, () => skin.clone().multiplyScalar(0.85), headW);
    // Kas
    const browZ = surfZ(eyeX, 0.046);
    const brow = new Matrix4().compose(
      hc.clone().add(v3(s * (eyeX + 0.002), 0.046, browZ + 0.003)),
      new Quaternion().setFromEuler(new Euler(0, 0, s * 0.1)),
      new Vector3(1, 1, 1),
    );
    g.ellipsoid(v3(0, 0, 0), v3(type === 'm' ? 0.023 : 0.02, type === 'm' ? 0.006 : 0.0045, 0.006), 8, 4, () => hair, headW, { transform: brow, exp: 2.6 });
  }
  // Burun
  {
    const z = surfZ(0, -0.012);
    const m = new Matrix4().compose(hc.clone().add(v3(0, -0.014, z + 0.004)), new Quaternion().setFromEuler(new Euler(0.35, 0, 0)), new Vector3(1, 1, 1));
    g.ellipsoid(v3(0, 0, 0), v3(type === 'm' ? 0.016 : 0.013, 0.03, 0.018), 8, 8, () => skin.clone().lerp(cheek, 0.12), headW, { transform: m });
  }
  // Agiz
  {
    const z = surfZ(0, -0.055);
    g.ellipsoid(hc.clone().add(v3(0, -0.056, z - 0.001)), v3(0.024, 0.006, 0.008), 12, 6, () => lip, headW, {
      shape: (l) => {
        l.y += 16 * l.x * l.x; // hafif gulumseme
      },
    });
  }
  // Biyik / sakal
  if (ap.mustache) {
    for (const s of [1, -1]) {
      const z = surfZ(0.016, -0.04);
      const m = new Matrix4().compose(
        hc.clone().add(v3(s * 0.016, -0.041, z + 0.002)),
        new Quaternion().setFromEuler(new Euler(0, 0, s * 0.32)),
        new Vector3(1, 1, 1),
      );
      g.ellipsoid(v3(0, 0, 0), v3(0.021, 0.0068, 0.009), 8, 5, () => hair, headW, { transform: m });
    }
  }
  if (ap.beard) {
    g.ellipsoid(hc.clone().add(v3(0, -0.088, 0.055)), v3(0.062, 0.045, 0.05), 12, 8, () => hair, headW, {
      keep: (l) => l.z > -0.015,
    });
  }

  // ---------------------------------------------------------------
  //  Sac / yazma / duvak
  // ---------------------------------------------------------------
  const capR = hr.clone().multiplyScalar(1.07).add(v3(0.004, 0.006, 0.004));
  const capCenter = hc.clone().add(v3(0, 0.008, -0.006));
  const hairColor = (p: Vector3) => {
    const n = Math.sin(p.x * 140) * Math.sin(p.y * 160 + p.z * 90);
    return hair.clone().multiplyScalar(0.92 + n * 0.08);
  };
  if (ap.scarf) {
    const base = C(ap.scarf.base);
    const pat = C(ap.scarf.pattern);
    const edge = C(ap.scarf.edge);
    const sr = hr.clone().multiplyScalar(1.13).add(v3(0.006, 0.01, 0.008));
    g.ellipsoid(
      hc.clone().add(v3(0, 0.004, -0.004)),
      sr,
      22,
      16,
      (p) => {
        const l = p.clone().sub(hc);
        const faceEdge = l.z > sr.z * 0.25 && Math.abs(l.x) < sr.x * 0.85 && l.y < sr.y * 0.7 && l.y > -sr.y * 0.85;
        if (faceEdge) return edge;
        const dots = Math.sin(l.x * 120) * Math.sin(l.y * 120) * Math.sin(l.z * 110);
        return dots > 0.35 ? pat : base;
      },
      headW,
      { keep: (l) => !(l.z > sr.z * 0.35 && Math.abs(l.x) < sr.x * 0.78 && l.y < sr.y * 0.62 && l.y > -sr.y * 0.95) },
    );
    // Omuza dusen kisim
    g.loft(
      [
        { c: v3(0, hc.y - 0.07, hc.z - 0.03), rx: sr.x * 0.95, rzF: sr.z * 0.55, rzB: sr.z * 1.02 },
        { c: v3(0, P.Neck.y + 0.0, -0.04), rx: 0.14, rzF: 0.08, rzB: 0.12 },
        { c: v3(0, P.Neck.y - 0.07, -0.05), rx: 0.17, rzF: 0.07, rzB: 0.13 },
      ],
      16,
      (p, u, v) => (v > 0.85 ? edge : Math.sin(u * 60) > 0.6 ? pat : base),
      (p) => {
        const t = smoothstep(P.Neck.y - 0.05, hc.y - 0.06, p.y);
        return [
          [BI.Head, t * 0.7],
          [BI.Neck, t * 0.3 + (1 - t) * 0.3],
          [BI.Chest, (1 - t) * 0.7],
        ];
      },
      { aMin: Math.PI / 2 + 0.75, aMax: Math.PI / 2 + Math.PI * 2 - 0.75 },
    );
  } else {
    const style = ap.hairStyle;
    const hairline = style === 'receding' ? 0.62 : style === 'side' ? 0.38 : 0.3;
    g.ellipsoid(capCenter, capR, 20, 14, hairColor, headW, {
      keep: (l) => {
        const front = l.z > 0 ? l.z / capR.z : 0;
        const side = Math.abs(l.x) / capR.x;
        const ny = l.y / capR.y;
        if (style === 'receding' && ny > 0.55 && front > 0.0) return false;
        // On sac cizgisi, kulak ustu ve ense
        if (front > 0.2 && ny < hairline + front * 0.25) return false;
        if (ny < -0.15 && front > -0.1) return false;
        if (ny < -0.55) return false;
        if (side > 0.85 && ny < 0.0 && front > -0.3) return false;
        return true;
      },
      shape: (l) => {
        if (style === 'curly') {
          const n = Math.sin(l.x * 90) * Math.sin(l.y * 95) * Math.sin(l.z * 80);
          l.multiplyScalar(1 + n * 0.06);
        }
        if (style === 'side' && l.y > 0.02) l.x += 0.006;
      },
    });
    if (style === 'long' || style === 'braid') {
      const yTop = hc.y - 0.02;
      const yBot = style === 'braid' ? P.Chest.y + 0.02 : P.Neck.y - 0.12;
      const rings: Ring[] = [];
      const n = 6;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const y = lerp(yTop, yBot, t);
        const w = style === 'braid' ? lerp(0.075, 0.03, t) : lerp(0.105, 0.115, t) * (1 - 0.15 * t * t);
        const zc = lerp(hc.z - 0.065, -0.1 - (style === 'braid' ? 0.0 : 0.01), t);
        rings.push({ c: v3(0, y, zc), rx: w, rzF: style === 'braid' ? w * 0.7 : 0.035, rzB: style === 'braid' ? w * 0.7 : 0.045 });
      }
      g.loft(rings, 12, hairColor, (p) => {
        const t = smoothstep(hc.y - 0.06, P.Neck.y - 0.12, p.y);
        return [
          [BI.Head, 1 - t],
          [BI.Chest, t * 0.8],
          [BI.Neck, t * 0.2],
        ];
      }, { capEnd: true });
    }
    if (style === 'bun') {
      g.ellipsoid(hc.clone().add(v3(0, 0.065, -0.085)), v3(0.05, 0.045, 0.045), 10, 8, hairColor, headW);
    }
  }

  if (ap.veil) {
    const white = C(ap.veilColor);
    const rings: Ring[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const y = lerp(hc.y + 0.09, P.Spine.y - 0.02, t);
      rings.push({
        c: v3(0, y, lerp(hc.z - 0.02, -0.16, Math.sqrt(t))),
        rx: lerp(0.07, 0.27, Math.sqrt(t)),
        rzF: lerp(0.04, 0.02, t),
        rzB: lerp(0.07, 0.17, t),
      });
    }
    g.loft(rings, 16, () => white, (p) => {
      const t = smoothstep(hc.y, P.Chest.y, p.y);
      return [
        [BI.Head, t],
        [BI.Chest, (1 - t) * 0.7],
        [BI.Spine, (1 - t) * 0.3],
      ];
    }, { aMin: Math.PI / 2 + 0.6, aMax: Math.PI / 2 + Math.PI * 2 - 0.6 });
    // Tac
    const gold = C('#e7c66b');
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.22;
      g.ellipsoid(hc.clone().add(v3(Math.sin(a) * hr.x * 0.95, hr.y * 0.7, Math.cos(a) * hr.z * 0.55)), v3(0.011, 0.016 - Math.abs(i) * 0.0015, 0.008), 6, 5, () => gold, headW);
    }
  }

  // ---------------------------------------------------------------
  //  Kollar
  // ---------------------------------------------------------------
  for (const s of [1, -1]) {
    const L = s > 0;
    const UA = L ? P.L_UpperArm : P.R_UpperArm;
    const FA = L ? P.L_ForeArm : P.R_ForeArm;
    const H = L ? P.L_Hand : P.R_Hand;
    const bUA = L ? BI.L_UpperArm : BI.R_UpperArm;
    const bFA = L ? BI.L_ForeArm : BI.R_ForeArm;
    const bH = L ? BI.L_Hand : BI.R_Hand;
    const bSh = L ? BI.L_Shoulder : BI.R_Shoulder;
    const k = type === 'm' ? 1 : 0.88;
    const sleeve = shirt;
    const cuff = ap.suit ? C('#fbfbf7') : ap.vest && type === 'm' ? shirt.clone().multiplyScalar(0.92) : shirt;
    const ax = (y: number) => {
      if (y >= FA.y) return v3(lerp(FA.x, UA.x, (y - FA.y) / (UA.y - FA.y)), y, lerp(FA.z, UA.z, (y - FA.y) / (UA.y - FA.y)));
      return v3(lerp(H.x, FA.x, (y - H.y) / (FA.y - H.y)), y, lerp(H.z, FA.z, (y - H.y) / (FA.y - H.y)));
    };
    const spec: [number, number][] = [
      [UA.y + 0.03, 0.05],
      [UA.y - 0.03, 0.053],
      [UA.y - 0.1, 0.048],
      [UA.y - 0.18, 0.045],
      [FA.y + 0.035, 0.041],
      [FA.y, 0.039],
      [FA.y - 0.05, 0.042],
      [FA.y - 0.14, 0.037],
      [H.y + 0.03, 0.033],
      [H.y + 0.005, 0.031],
    ];
    const rings: Ring[] = spec.map(([y, r]) => ({ c: ax(y), rx: r * k * ap.build, rzF: r * k * ap.build, rzB: r * k * ap.build }));
    g.loft(
      rings,
      12,
      (p) => (p.y < H.y + 0.035 ? cuff : sleeve),
      (p) => {
        let w: Weights;
        if (p.y > FA.y + 0.045) w = [[bUA, 1]];
        else if (p.y > FA.y - 0.035) {
          const t = smoothstep(FA.y - 0.035, FA.y + 0.045, p.y);
          w = [
            [bUA, t],
            [bFA, 1 - t],
          ];
        } else if (p.y > H.y + 0.02) w = [[bFA, 1]];
        else {
          const t = smoothstep(H.y - 0.01, H.y + 0.02, p.y);
          w = [
            [bFA, t],
            [bH, 1 - t],
          ];
        }
        return mixW(w, bSh, smoothstep(UA.y - 0.05, UA.y + 0.03, p.y) * 0.35);
      },
      { capEnd: true },
    );
    // Deltoid (omuz kubbesi)
    g.ellipsoid(
      UA.clone().add(v3(-s * 0.006, -0.004, -0.004)),
      v3(0.054 * k * ap.build, 0.06 * k, 0.056 * k * ap.build),
      12,
      10,
      () => sleeve,
      (p) => [
        [bUA, 0.55 + smoothstep(UA.y + 0.02, UA.y - 0.05, p.y) * 0.4],
        [bSh, 0.45 - smoothstep(UA.y + 0.02, UA.y - 0.05, p.y) * 0.4],
      ],
    );
    // El (avuc + parmaklar tek kutle) ve basparmak
    const handW = (): Weights => [[bH, 1]];
    g.ellipsoid(
      H.clone().add(v3(s * 0.004, -0.072 * k, 0.006)),
      v3(0.024 * k, 0.068 * k, 0.043 * k),
      10,
      10,
      () => skin,
      handW,
      {
        shape: (l) => {
          if (l.y < -0.01) {
            const t = Math.min(1, (-l.y - 0.01) / 0.06);
            l.z *= 1 - 0.18 * t;
            l.x *= 1 - 0.25 * t;
          }
        },
        exp: 2.3,
      },
    );
    const th = new Matrix4().compose(
      H.clone().add(v3(-s * 0.012, -0.045 * k, 0.038 * k)),
      new Quaternion().setFromEuler(new Euler(0.4, 0, s * 0.35)),
      new Vector3(1, 1, 1),
    );
    g.ellipsoid(v3(0, 0, 0), v3(0.014 * k, 0.032 * k, 0.015 * k), 8, 6, () => skin, handW, { transform: th });
  }

  // ---------------------------------------------------------------
  //  Bacaklar
  // ---------------------------------------------------------------
  // Etek altindaki bacaklar elbise tonunda: comelme/tekmede etekten tasarsa goze batmaz
  const legColor = ap.dress ? C(ap.dress).multiplyScalar(0.78) : pants;
  for (const s of [1, -1]) {
    const L = s > 0;
    const UL = L ? P.L_UpperLeg : P.R_UpperLeg;
    const LL = L ? P.L_LowerLeg : P.R_LowerLeg;
    const F = L ? P.L_Foot : P.R_Foot;
    const T = L ? P.L_Toe : P.R_Toe;
    const bUL = L ? BI.L_UpperLeg : BI.R_UpperLeg;
    const bLL = L ? BI.L_LowerLeg : BI.R_LowerLeg;
    const bF = L ? BI.L_Foot : BI.R_Foot;
    const bT = L ? BI.L_Toe : BI.R_Toe;
    const baggy = ap.salvar ? [1.0, 1.3, 1.5, 1.6, 1.58, 1.5, 1.42, 1.32, 1.15, 1.0, 0.95] : new Array(11).fill(1);
    const thin = ap.dress ? 0.82 : type === 'f' ? 0.92 : 1;
    const ax = (y: number) => {
      if (y >= LL.y) return v3(lerp(LL.x, UL.x, (y - LL.y) / (UL.y - LL.y)), y, lerp(LL.z, UL.z, (y - LL.y) / (UL.y - LL.y)));
      return v3(lerp(F.x, LL.x, (y - F.y) / (LL.y - F.y)), y, lerp(F.z, LL.z, (y - F.y) / (LL.y - F.y)));
    };
    const spec: [number, number][] = [
      [UL.y + 0.06, 0.098],
      [UL.y - 0.02, 0.094],
      [UL.y - 0.14, 0.082],
      [UL.y - 0.27, 0.068],
      [LL.y + 0.05, 0.058],
      [LL.y, 0.056],
      [LL.y - 0.07, 0.06],
      [LL.y - 0.18, 0.052],
      [LL.y - 0.3, 0.042],
      [F.y + 0.045, 0.039],
      [F.y + 0.01, 0.037],
    ];
    const rings: Ring[] = spec.map(([y, r], i) => {
      const rr = r * baggy[i] * thin * (i < 4 ? ap.build : 1);
      const c = ax(y);
      if (ap.salvar && i > 0 && i < 9) c.x += s * rr * 0.08;
      return { c, rx: rr, rzF: rr, rzB: rr * 1.05 };
    });
    g.loft(
      rings,
      12,
      () => legColor,
      (p) => {
        let w: Weights;
        if (p.y > LL.y + 0.05) {
          w = [[bUL, 1]];
          w = mixW(w, BI.Hips, smoothstep(UL.y - 0.04, UL.y + 0.06, p.y) * 0.45);
        } else if (p.y > LL.y - 0.04) {
          const t = smoothstep(LL.y - 0.04, LL.y + 0.05, p.y);
          w = [
            [bUL, t],
            [bLL, 1 - t],
          ];
        } else if (p.y > F.y + 0.03) w = [[bLL, 1]];
        else {
          const t = smoothstep(F.y - 0.01, F.y + 0.035, p.y);
          w = [
            [bLL, t],
            [bF, 1 - t],
          ];
        }
        return w;
      },
    );
    // Ayakkabi
    const shoeCenter = v3(F.x, 0.045, F.z + 0.048);
    g.ellipsoid(
      shoeCenter,
      v3(0.047, 0.044, 0.122),
      12,
      10,
      (p) => (p.y < 0.012 ? shoe.clone().multiplyScalar(0.55) : shoe),
      (p) => {
        const t = smoothstep(T.z - 0.06, T.z - 0.01, p.z);
        return [
          [bF, 1 - t],
          [bT, t],
        ];
      },
      {
        exp: 2.5,
        shape: (l) => {
          if (l.y < -0.035) l.y = -0.035 - (l.y + 0.035) * 0.2;
          if (l.z > 0.03) l.y = l.y * (1 - 0.35 * Math.min(1, (l.z - 0.03) / 0.09)) - 0.004;
        },
      },
    );
  }

  // ---------------------------------------------------------------
  //  Etek (entari / gelinlik) ve onluk
  // ---------------------------------------------------------------
  if (ap.dress) {
    const dress = C(ap.dress);
    const hem = C(ap.dressHem);
    const full = ap.veil ? 1.4 : 1;
    const spec: [number, number, number, number][] = [
      [1.075, 0.135, 0.097, 0.092],
      [0.99, 0.178, 0.112, 0.132],
      [0.86, 0.196, 0.14, 0.155],
      [0.66, 0.222, 0.175, 0.186],
      [0.46, 0.246, 0.205, 0.212],
      [0.27, 0.268, 0.228, 0.234],
      [0.14, 0.282, 0.242, 0.248],
      [0.105, 0.284, 0.244, 0.25],
    ];
    const rings: Ring[] = spec.map(([y, rx, f, b], i) => {
      const k = i <= 1 ? ap.build : 1 + (full - 1) * smoothstep(0.95, 0.3, y);
      return { c: v3(0, y, 0.005), rx: rx * k, rzF: f * k, rzB: b * k };
    });
    const skirtW = (p: Vector3): Weights => {
      const top = smoothstep(0.9, 1.04, p.y);
      const wl = smoothstep(-0.09, 0.09, p.x);
      // On taraf (diz yonu) uyluga daha cok baglanir: dizler one geldiginde etek de gelir
      const front = smoothstep(-0.02, 0.12, p.z);
      const legInf = smoothstep(0.98, 0.45, p.y) * (0.5 + 0.25 * front);
      const shinInf = smoothstep(0.55, 0.15, p.y) * (0.2 + 0.12 * front);
      const hips = Math.max(0.05, 1 - legInf - shinInf);
      const w: Weights = [
        [BI.Hips, hips * (1 - top) + top * 0.6],
        [BI.Spine, top * 0.4],
        [BI.L_UpperLeg, legInf * wl],
        [BI.R_UpperLeg, legInf * (1 - wl)],
        [BI.L_LowerLeg, shinInf * wl],
        [BI.R_LowerLeg, shinInf * (1 - wl)],
      ];
      return w;
    };
    g.loft(rings, 26, (p) => (p.y < 0.17 ? hem : dress), skirtW);
    // Ust beden (bluz) rengi zaten gomlek; elbise ust kismi icin govdeyi renklendirme yerine on panel
    if (!ap.veil) {
      const bodice: Ring[] = [1.09, 1.18, 1.26, 1.32].map((y) => {
        const t = torsoAt(prof, y);
        return { c: v3(0, y, 0), rx: t.rx * 1.035 + 0.006, rzF: t.f * 1.035 + 0.008, rzB: t.b * 1.03 + 0.005, sq: 2.25 };
      });
      g.loft(bodice, 18, (p, u, v) => (v > 0.9 ? C(ap.trim) : dress), torsoWeights, {
        aMin: Math.PI / 2 - 0.9,
        aMax: Math.PI / 2 + 0.9,
      });
    } else {
      const bodice: Ring[] = [1.09, 1.18, 1.27, 1.35].map((y) => {
        const t = torsoAt(prof, y);
        return { c: v3(0, y, 0), rx: t.rx * 1.02 + 0.003, rzF: t.f * 1.02 + 0.004, rzB: t.b * 1.02 + 0.003, sq: 2.25 };
      });
      g.loft(bodice, 18, (p, u, v) => (v > 0.88 ? C(ap.trim) : dress), torsoWeights);
    }
    if (ap.apron) {
      const apron = C(ap.apron);
      const rings2: Ring[] = rings.slice(1, 6).map((r) => ({ ...r, rx: r.rx + 0.01, rzF: r.rzF + 0.012, rzB: r.rzB + 0.01 }));
      g.loft(rings2, 8, (p, u, v) => (u < 0.08 || u > 0.92 || v > 0.92 ? hem : apron), skirtW, {
        aMin: Math.PI / 2 - 0.62,
        aMax: Math.PI / 2 + 0.62,
      });
    }
  }

  const geo = g.build();
  bakeOcclusion(geo);
  return geo;
}

/** Asagi bakan yuzeyleri hafifce karartarak ucuz bir ortam golgesi (AO) etkisi */
function bakeOcclusion(geo: BufferGeometry) {
  const n = geo.getAttribute('normal');
  const c = geo.getAttribute('color');
  const p = geo.getAttribute('position');
  for (let i = 0; i < n.count; i++) {
    const ny = n.getY(i);
    const y = p.getY(i);
    let k = 0.84 + 0.16 * (ny * 0.5 + 0.5);
    if (y < 0.3) k *= 0.9 + 0.1 * (y / 0.3);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  c.needsUpdate = true;
}
