import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferAttribute,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
  SRGBColorSpace,
  Vector3,
  type MeshStandardMaterial,
} from 'three';
import { tex } from './textures';

export type V3 = [number, number, number];

/**
 * Icerik olarak ayni kalan dizi/nesne prop'lari icin sabit referans dondurur.
 * Satir ici dizilerle (orn. positions={[[...]]}) her yeniden cizimde geometri
 * olusturulmasini ve GPU bellek sizintisini onler.
 */
export function useStable<T>(value: T): T {
  const ref = useRef<{ key: string; value: T } | null>(null);
  const key = JSON.stringify(value);
  if (!ref.current || ref.current.key !== key) ref.current = { key, value };
  return ref.current.value;
}

/** useMemo ile uretilen geometrinin degistiginde/kaldirildiginda GPU'dan silinmesi */
function useDisposeOnChange(obj: { dispose(): void } | null | undefined): void {
  useEffect(() => () => obj?.dispose(), [obj]);
}
const _o = new Object3D();
const _c = new Color();

const BULB_HDR = new Color(1.6, 1.6, 1.6);
const LED_HDR = new Color(1.25, 1.25, 1.25);

let glowTex: CanvasTexture | null = null;
export function getGlowTexture(): CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,240,200,0.6)');
  g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glowTex = new CanvasTexture(c);
  glowTex.colorSpace = SRGBColorSpace;
  return glowTex;
}

/** Iki nokta arasinda sarkan ip (zincir egrisi yaklasimi) */
export function catenary(a: Vector3, b: Vector3, sag: number, n: number): Vector3[] {
  const pts: Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  return pts;
}

// ---------------------------------------------------------------------
//  Zemin
// ---------------------------------------------------------------------
export function Ground({ kind, size = 90, repeat = 24, color = '#ffffff' }: { kind: keyof typeof tex; size?: number; repeat?: number; color?: string }) {
  const map = useMemo(() => (tex[kind] as (r?: number) => CanvasTexture)(repeat), [kind, repeat]);
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <circleGeometry args={[size, 64]} />
      <meshStandardMaterial map={map} color={color} roughness={0.95} />
    </mesh>
  );
}

export function Disc({ radius, kind, repeat, y = 0.01, color = '#ffffff', roughness = 0.85, metalness = 0 }: { radius: number; kind: keyof typeof tex; repeat: number; y?: number; color?: string; roughness?: number; metalness?: number }) {
  const map = useMemo(() => (tex[kind] as (r?: number) => CanvasTexture)(repeat), [kind, repeat]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={y} receiveShadow>
      <circleGeometry args={[radius, 72]} />
      <meshStandardMaterial map={map} color={color} roughness={roughness} metalness={metalness} />
    </mesh>
  );
}

/**
 * Toprak dans alani: ince toprak dokusu + buyuk olcekli lekeler + cimene yumusak, duzensiz kenar.
 * Istege bagli olarak 3B zemin ayrintisi (cakil, saman, cim oblari) ekler.
 */
export function DirtFloor({ radius, repeat, y = 0.005, color = '#ffffff', seed = 1, scatter = true }: { radius: number; repeat: number; y?: number; color?: string; seed?: number; scatter?: boolean }) {
  const map = useMemo(() => tex.dirt(repeat), [repeat]);
  const edge = useMemo(() => tex.dirtEdge(), []);
  const macro = useMemo(() => tex.dirtMacro(), []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={y} receiveShadow renderOrder={-2}>
        <circleGeometry args={[radius, 96]} />
        <meshStandardMaterial map={map} alphaMap={edge} transparent depthWrite={false} color={color} roughness={0.95} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={y + 0.002} receiveShadow renderOrder={-1}>
        <circleGeometry args={[radius, 96]} />
        <meshStandardMaterial map={macro} alphaMap={edge} transparent depthWrite={false} roughness={1} />
      </mesh>
      {scatter && <GroundScatter radius={radius} seed={seed} />}
    </group>
  );
}

/** Birkac ince yapraktan olusan cim obasi (koku koyu, ucu acik renkli) */
function buildTuft(): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const blades = 7;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + Math.sin(i * 7.3) * 0.4;
    const lean = 0.25 + ((i * 37) % 10) * 0.035;
    const h = 0.65 + ((i * 53) % 10) * 0.04;
    const bx = Math.cos(a) * 0.06;
    const bz = Math.sin(a) * 0.06;
    const px = -Math.sin(a) * 0.035;
    const pz = Math.cos(a) * 0.035;
    const tx = bx + Math.cos(a) * lean;
    const tz = bz + Math.sin(a) * lean;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
    col.push(0.16, 0.26, 0.08, 0.16, 0.26, 0.08, 0.62, 0.72, 0.32);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // Yapraklar her iki yuzden gorunur; normali yukari bakar ki gece/gunduz esit aydinlansin
  const n = g.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

/**
 * Zemin ayrintisi: cakil taslari, saman parcalari ve toprak-cim sinirinda cim obalari.
 * Yakin planda dokudan farkli olarak keskin kalir. Tek cizim cagrisi/tur (instanced).
 */
export function GroundScatter({ radius, seed = 1, pebbles = 1400, straw = 200, tufts = 340 }: { radius: number; seed?: number; pebbles?: number; straw?: number; tufts?: number }) {
  const pRef = useRef<InstancedMesh>(null);
  const sRef = useRef<InstancedMesh>(null);
  const tRef = useRef<InstancedMesh>(null);
  const pebGeo = useMemo(() => {
    const g = new IcosahedronGeometry(1, 0);
    g.scale(1, 0.45, 0.8);
    g.translate(0, 0.12, 0);
    return g;
  }, []);
  const strawGeo = useMemo(() => new BoxGeometry(1, 0.014, 0.016), []);
  const tuftGeo = useMemo(() => buildTuft(), []);
  useDisposeOnChange(pebGeo);
  useDisposeOnChange(strawGeo);
  useDisposeOnChange(tuftGeo);
  useLayoutEffect(() => {
    let a = (seed * 9301 + 49297) >>> 0;
    const r = () => {
      a = (a * 1664525 + 1013904223) >>> 0;
      return a / 4294967296;
    };
    const p = pRef.current;
    if (p) {
      const pal = ['#8d8576', '#a39a88', '#6f675b', '#b3a58c', '#7d6a55'];
      for (let i = 0; i < pebbles; i++) {
        // Kucuk taslar: ayak altinda kalsalar bile fark edilmeyecek boyutta (cogu 2-5 cm)
        const rr = radius * 0.97 * Math.sqrt(r());
        const th = r() * Math.PI * 2;
        const s = 0.02 + r() * r() * r() * 0.1;
        _o.position.set(Math.cos(th) * rr, 0, Math.sin(th) * rr);
        _o.rotation.set((r() - 0.5) * 0.3, r() * Math.PI * 2, (r() - 0.5) * 0.3);
        _o.scale.set(s, s, s);
        _o.updateMatrix();
        p.setMatrixAt(i, _o.matrix);
        p.setColorAt(i, _c.set(pal[Math.floor(r() * pal.length)]));
      }
      p.instanceMatrix.needsUpdate = true;
      if (p.instanceColor) p.instanceColor.needsUpdate = true;
    }
    const st = sRef.current;
    if (st) {
      for (let i = 0; i < straw; i++) {
        const rr = radius * 0.95 * Math.sqrt(r());
        const th = r() * Math.PI * 2;
        const l = 0.06 + r() * 0.14;
        _o.position.set(Math.cos(th) * rr, 0.012, Math.sin(th) * rr);
        _o.rotation.set(0, r() * Math.PI * 2, (r() - 0.5) * 0.15);
        _o.scale.set(l, 1, 1);
        _o.updateMatrix();
        st.setMatrixAt(i, _o.matrix);
        st.setColorAt(i, _c.setHSL(0.1 + r() * 0.03, 0.45, 0.34 + r() * 0.12));
      }
      st.instanceMatrix.needsUpdate = true;
      if (st.instanceColor) st.instanceColor.needsUpdate = true;
    }
    const t = tRef.current;
    if (t) {
      for (let i = 0; i < tufts; i++) {
        // Cogu toprak-cim sinirinda, bir kismi cimenin icinde
        const edge = r() < 0.75;
        const rr = edge ? radius * (0.86 + r() * 0.2) : radius * (1.05 + r() * 0.6);
        const th = r() * Math.PI * 2;
        const h = 0.1 + r() * 0.16;
        const w = h * (0.7 + r() * 0.5);
        _o.position.set(Math.cos(th) * rr, 0, Math.sin(th) * rr);
        _o.rotation.set(0, r() * Math.PI * 2, 0);
        _o.scale.set(w, h, w);
        _o.updateMatrix();
        t.setMatrixAt(i, _o.matrix);
        t.setColorAt(i, _c.setHSL(0.2 + r() * 0.07, 0.35 + r() * 0.2, 0.55 + r() * 0.25));
      }
      t.instanceMatrix.needsUpdate = true;
      if (t.instanceColor) t.instanceColor.needsUpdate = true;
    }
  }, [radius, seed, pebbles, straw, tufts]);
  return (
    <group>
      <instancedMesh ref={pRef} args={[pebGeo, undefined, pebbles]} receiveShadow>
        <meshStandardMaterial roughness={0.9} flatShading />
      </instancedMesh>
      <instancedMesh ref={sRef} args={[strawGeo, undefined, straw]} receiveShadow>
        <meshStandardMaterial roughness={1} />
      </instancedMesh>
      <instancedMesh ref={tRef} args={[tuftGeo, undefined, tufts]}>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.95} />
      </instancedMesh>
    </group>
  );
}

// ---------------------------------------------------------------------
//  Ampul zinciri (isik dizisi)
// ---------------------------------------------------------------------
export function StringLights({
  spans,
  sag = 0.6,
  perSpan = 14,
  colors = ['#ffd27a'],
  on = true,
  glow = 0.9,
}: {
  spans: [V3, V3][];
  sag?: number;
  perSpan?: number;
  colors?: string[];
  on?: boolean;
  glow?: number;
}) {
  spans = useStable(spans);
  colors = useStable(colors);
  const bulbs = useMemo(() => {
    const out: { p: Vector3; c: string }[] = [];
    spans.forEach(([a, b], si) => {
      const pts = catenary(new Vector3(...a), new Vector3(...b), sag, perSpan + 1);
      for (let i = 1; i <= perSpan; i++) out.push({ p: pts[i], c: colors[(i + si) % colors.length] });
    });
    return out;
  }, [spans, sag, perSpan, colors]);
  const wires = useMemo(
    () =>
      spans.map(([a, b]) => {
        const pts = catenary(new Vector3(...a), new Vector3(...b), sag, 20);
        return new CatmullRomCurve3(pts);
      }),
    [spans, sag],
  );
  const ref = useRef<InstancedMesh>(null);
  const glowGeo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(bulbs.flatMap((b) => [b.p.x, b.p.y, b.p.z]), 3));
    g.setAttribute(
      'color',
      new Float32BufferAttribute(
        bulbs.flatMap((b) => {
          _c.set(b.c);
          return [_c.r, _c.g, _c.b];
        }),
        3,
      ),
    );
    return g;
  }, [bulbs]);
  useDisposeOnChange(glowGeo);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    bulbs.forEach((b, i) => {
      _o.position.copy(b.p);
      _o.scale.setScalar(1);
      _o.updateMatrix();
      m.setMatrixAt(i, _o.matrix);
      _c.set(on ? b.c : '#6b5a3a');
      m.setColorAt(i, _c);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [bulbs, on]);
  return (
    <group>
      {wires.map((c, i) => (
        <mesh key={i}>
          <tubeGeometry args={[c, 24, 0.008, 4, false]} />
          <meshStandardMaterial color="#1c1a18" roughness={0.8} />
        </mesh>
      ))}
      <instancedMesh ref={ref} args={[undefined, undefined, bulbs.length]}>
        <sphereGeometry args={[0.045, 8, 6]} />
        {/* 1'in uzerindeki parlaklik isima (bloom) esigini gecer */}
        <meshBasicMaterial toneMapped={false} color={on ? BULB_HDR : '#ffffff'} />
      </instancedMesh>
      {on && (
        <points geometry={glowGeo}>
          <pointsMaterial
            map={getGlowTexture()}
            size={0.55 * glow}
            vertexColors
            transparent
            depthWrite={false}
            blending={AdditiveBlending}
            opacity={0.85}
          />
        </points>
      )}
    </group>
  );
}

// ---------------------------------------------------------------------
//  Ucgen bayrak susu
// ---------------------------------------------------------------------
const BUNTING_COLORS = ['#e63946', '#f1faee', '#ffb703', '#2a9d8f', '#457b9d'];
export function Bunting({ spans, sag = 0.5, perSpan = 16, colors = BUNTING_COLORS }: { spans: [V3, V3][]; sag?: number; perSpan?: number; colors?: string[] }) {
  spans = useStable(spans);
  colors = useStable(colors);
  const flags = useMemo(() => {
    const out: { p: Vector3; dir: Vector3 }[] = [];
    spans.forEach(([a, b]) => {
      const A = new Vector3(...a);
      const B = new Vector3(...b);
      const pts = catenary(A, B, sag, perSpan + 1);
      for (let i = 1; i <= perSpan; i++) out.push({ p: pts[i], dir: pts[i + 1].clone().sub(pts[i - 1]).normalize() });
    });
    return out;
  }, [spans, sag, perSpan]);
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.14, 0, 0, 0.14, 0, 0, 0, -0.34, 0]), 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    flags.forEach((f, i) => {
      _o.position.copy(f.p);
      _o.rotation.set(0, Math.atan2(-f.dir.z, f.dir.x), 0);
      _o.updateMatrix();
      m.setMatrixAt(i, _o.matrix);
      _c.set(colors[i % colors.length]);
      m.setColorAt(i, _c);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [flags, colors]);
  const wires = useMemo(() => spans.map(([a, b]) => new CatmullRomCurve3(catenary(new Vector3(...a), new Vector3(...b), sag, 16))), [spans, sag]);
  return (
    <group>
      {wires.map((c, i) => (
        <mesh key={i}>
          <tubeGeometry args={[c, 20, 0.006, 3, false]} />
          <meshStandardMaterial color="#3a332b" />
        </mesh>
      ))}
      <instancedMesh ref={ref} args={[geo, undefined, flags.length]} castShadow>
        <meshStandardMaterial side={DoubleSide} roughness={0.8} />
      </instancedMesh>
    </group>
  );
}

// ---------------------------------------------------------------------
//  Direkler
// ---------------------------------------------------------------------
export function Poles({ positions, height = 4.2, color = '#5a3d24', radius = 0.07 }: { positions: V3[]; height?: number; color?: string; radius?: number }) {
  positions = useStable(positions);
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    positions.forEach((p, i) => {
      _o.position.set(p[0], height / 2, p[2]);
      _o.rotation.set(0, 0, 0);
      _o.scale.set(1, 1, 1);
      _o.updateMatrix();
      m.setMatrixAt(i, _o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [positions, height]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, positions.length]} castShadow>
      <cylinderGeometry args={[radius * 0.8, radius, height, 8]} />
      <meshStandardMaterial color={color} map={tex.wood(1)} roughness={0.8} />
    </instancedMesh>
  );
}

// ---------------------------------------------------------------------
//  Agaclar (instanced)
// ---------------------------------------------------------------------
const TREE_PALETTE = ['#3f6b2a', '#4c7a31', '#355d24', '#5b8a3a'];
export function Trees({ items, palette = TREE_PALETTE, kind = 'round' }: { items: [number, number, number][]; palette?: string[]; kind?: 'round' | 'poplar' | 'cypress' }) {
  items = useStable(items);
  palette = useStable(palette);
  const trunkRef = useRef<InstancedMesh>(null);
  const leafRef = useRef<InstancedMesh>(null);
  const blobs = kind === 'round' ? 5 : 3;
  const leafGeo = useMemo(() => {
    const g = new IcosahedronGeometry(1, 1);
    const pos = g.getAttribute('position');
    // Hafif puruzluluk
    for (let i = 0; i < pos.count; i++) {
      const n = 1 + Math.sin(pos.getX(i) * 7.1 + pos.getY(i) * 3.3) * 0.08 + Math.cos(pos.getZ(i) * 5.7) * 0.06;
      pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n, pos.getZ(i) * n);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  useLayoutEffect(() => {
    const t = trunkRef.current;
    const l = leafRef.current;
    if (!t || !l) return;
    items.forEach(([x, z, s], i) => {
      const h = kind === 'round' ? 2.4 * s : 1.4 * s;
      _o.position.set(x, h / 2, z);
      _o.rotation.set(0, 0, 0);
      _o.scale.set(s, h, s);
      _o.updateMatrix();
      t.setMatrixAt(i, _o.matrix);
      for (let k = 0; k < blobs; k++) {
        const a = (k / blobs) * Math.PI * 2 + i;
        if (kind === 'round') {
          const r = k === 0 ? 0 : 1.0 * s;
          _o.position.set(x + Math.cos(a) * r, h + (k === 0 ? 1.4 : 0.9) * s, z + Math.sin(a) * r);
          _o.scale.setScalar((k === 0 ? 1.6 : 1.25) * s);
        } else if (kind === 'poplar') {
          _o.position.set(x, h + (1 + k * 1.6) * s, z);
          _o.scale.set(0.9 * s, 1.6 * s, 0.9 * s);
        } else {
          _o.position.set(x, h + (0.8 + k * 1.3) * s, z);
          _o.scale.set((0.75 - k * 0.15) * s, 1.5 * s, (0.75 - k * 0.15) * s);
        }
        _o.rotation.set(0, a, 0);
        _o.updateMatrix();
        l.setMatrixAt(i * blobs + k, _o.matrix);
        _c.set(palette[(i + k) % palette.length]);
        l.setColorAt(i * blobs + k, _c);
      }
    });
    t.instanceMatrix.needsUpdate = true;
    l.instanceMatrix.needsUpdate = true;
    if (l.instanceColor) l.instanceColor.needsUpdate = true;
  }, [items, palette, blobs, kind]);
  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, items.length]} castShadow>
        <cylinderGeometry args={[0.12, 0.2, 1, 7]} />
        <meshStandardMaterial color="#5b4129" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={leafRef} args={[leafGeo, undefined, items.length * blobs]} castShadow>
        <meshStandardMaterial roughness={0.85} flatShading />
      </instancedMesh>
    </group>
  );
}

// ---------------------------------------------------------------------
//  Ev (koy evi / bina)
// ---------------------------------------------------------------------
export function House({ position, rotation = 0, size = [5, 3, 4], wall = 'plaster', lit = false, roofColor = '#ffffff' }: { position: V3; rotation?: number; size?: V3; wall?: 'plaster' | 'stoneWall'; lit?: boolean; roofColor?: string }) {
  const [w, h, d] = size;
  const roofGeo = useMemo(() => {
    const g = new BufferGeometry();
    const hw = w / 2 + 0.3;
    const hd = d / 2 + 0.3;
    const rh = h * 0.45;
    const v = [
      // on ucgen
      -hw, 0, hd, hw, 0, hd, 0, rh, hd,
      // arka ucgen
      hw, 0, -hd, -hw, 0, -hd, 0, rh, -hd,
      // sol egim
      -hw, 0, -hd, -hw, 0, hd, 0, rh, hd, -hw, 0, -hd, 0, rh, hd, 0, rh, -hd,
      // sag egim
      hw, 0, hd, hw, 0, -hd, 0, rh, -hd, hw, 0, hd, 0, rh, -hd, 0, rh, hd,
    ];
    const uv = [0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1, 0, 0, 2, 0, 2, 1, 0, 0, 2, 1, 0, 1, 0, 0, 2, 0, 2, 1, 0, 0, 2, 1, 0, 1];
    g.setAttribute('position', new Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }, [w, h, d]);
  const wallMap = useMemo(() => (wall === 'plaster' ? tex.plaster(2) : tex.stoneWall(1.5)), [wall]);
  const winMap = useMemo(() => tex.window(lit), [lit]);
  return (
    <group position={position} rotation-y={rotation}>
      <mesh position-y={h / 2} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial map={wallMap} roughness={0.95} />
      </mesh>
      <mesh geometry={roofGeo} position-y={h} castShadow>
        <meshStandardMaterial map={tex.roof(2)} color={roofColor} roughness={0.8} side={DoubleSide} />
      </mesh>
      {[-w / 4, w / 4].map((x, i) => (
        <mesh key={i} position={[x, h * 0.55, d / 2 + 0.01]}>
          <planeGeometry args={[0.7, 1.0]} />
          <meshStandardMaterial map={winMap} emissiveMap={lit ? winMap : null} emissive={lit ? '#ffffff' : '#000000'} emissiveIntensity={lit ? 1.4 : 0} />
        </mesh>
      ))}
      <mesh position={[0, 0.95, d / 2 + 0.01]}>
        <planeGeometry args={[0.9, 1.9]} />
        <meshStandardMaterial map={tex.wood(1)} color="#a77a4c" />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------------
//  Uzak tepeler
// ---------------------------------------------------------------------
export function Hills({ radius = 70, height = 9, color = '#7d8a5a', color2 = '#5d6b44' }: { radius?: number; height?: number; color?: string; color2?: string }) {
  const geo = useMemo(() => {
    const seg = 96;
    const rows = 6;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const c1 = new Color(color);
    const c2 = new Color(color2);
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const n = Math.sin(a * 3.1) * 0.5 + Math.sin(a * 7.3 + 1.2) * 0.3 + Math.sin(a * 13.7) * 0.15 + 0.6;
        const rr = radius + t * 25;
        const y = t < 0.5 ? Math.sin(t * Math.PI) * height * n : Math.sin(t * Math.PI) * height * n;
        pos.push(Math.cos(a) * rr, y - 0.5, Math.sin(a) * rr);
        const c = c1.clone().lerp(c2, t * 0.7 + Math.sin(a * 5) * 0.15);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < seg; i++) {
        const a = r * (seg + 1) + i;
        const b = a + 1;
        const c = a + seg + 1;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, [radius, height, color, color2]);
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial vertexColors roughness={1} side={DoubleSide} flatShading />
    </mesh>
  );
}

// ---------------------------------------------------------------------
//  Masa ve sandalyeler (instanced)
// ---------------------------------------------------------------------
export function Tables({ items, cloth = '#ffffff', chairColor = '#8a5a32' }: { items: [number, number][]; cloth?: string; chairColor?: string }) {
  items = useStable(items);
  const topRef = useRef<InstancedMesh>(null);
  const chairRef = useRef<InstancedMesh>(null);
  const backRef = useRef<InstancedMesh>(null);
  const centerRef = useRef<InstancedMesh>(null);
  const chairsPer = 6;
  useLayoutEffect(() => {
    const t = topRef.current;
    const c = chairRef.current;
    const b = backRef.current;
    const ce = centerRef.current;
    if (!t || !c || !b || !ce) return;
    items.forEach(([x, z], i) => {
      _o.position.set(x, 0.38, z);
      _o.rotation.set(0, 0, 0);
      _o.scale.set(1, 1, 1);
      _o.updateMatrix();
      t.setMatrixAt(i, _o.matrix);
      _o.position.set(x, 0.85, z);
      _o.updateMatrix();
      ce.setMatrixAt(i, _o.matrix);
      for (let k = 0; k < chairsPer; k++) {
        const a = (k / chairsPer) * Math.PI * 2 + i * 0.3;
        const cx = x + Math.cos(a) * 1.15;
        const cz = z + Math.sin(a) * 1.15;
        _o.position.set(cx, 0.45, cz);
        _o.rotation.set(0, -a + Math.PI / 2, 0);
        _o.updateMatrix();
        c.setMatrixAt(i * chairsPer + k, _o.matrix);
        _o.position.set(x + Math.cos(a) * 1.35, 0.78, z + Math.sin(a) * 1.35);
        _o.updateMatrix();
        b.setMatrixAt(i * chairsPer + k, _o.matrix);
      }
    });
    for (const m of [t, c, b, ce]) m.instanceMatrix.needsUpdate = true;
  }, [items]);
  return (
    <group>
      <instancedMesh ref={topRef} args={[undefined, undefined, items.length]} castShadow receiveShadow>
        <cylinderGeometry args={[0.85, 1.0, 0.78, 24, 1]} />
        <meshStandardMaterial map={tex.tablecloth()} color={cloth} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={centerRef} args={[undefined, undefined, items.length]}>
        <sphereGeometry args={[0.13, 10, 8]} />
        <meshStandardMaterial color="#e8556d" roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={chairRef} args={[undefined, undefined, items.length * chairsPer]} castShadow>
        <boxGeometry args={[0.44, 0.06, 0.42]} />
        <meshStandardMaterial color={chairColor} roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={backRef} args={[undefined, undefined, items.length * chairsPer]} castShadow>
        <boxGeometry args={[0.44, 0.6, 0.05]} />
        <meshStandardMaterial color={chairColor} roughness={0.7} />
      </instancedMesh>
    </group>
  );
}

// ---------------------------------------------------------------------
//  Sokak lambasi / fener
// ---------------------------------------------------------------------
export function Lamps({ positions, on, height = 3.4, color = '#ffcf7a', light = false }: { positions: V3[]; on: boolean; height?: number; color?: string; light?: boolean }) {
  positions = useStable(positions);
  const glowGeo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(positions.flatMap((p) => [p[0], height, p[2]]), 3));
    return g;
  }, [positions, height]);
  useDisposeOnChange(glowGeo);
  return (
    <group>
      <Poles positions={positions} height={height} color="#2a2a2e" radius={0.05} />
      {positions.map((p, i) => (
        <mesh key={i} position={[p[0], height, p[2]]}>
          <sphereGeometry args={[0.16, 12, 10]} />
          <meshStandardMaterial color={on ? color : '#d8d2c4'} emissive={on ? color : '#000000'} emissiveIntensity={on ? 2.2 : 0} toneMapped={!on} />
        </mesh>
      ))}
      {on && (
        <points geometry={glowGeo}>
          <pointsMaterial map={getGlowTexture()} size={1.6} color={color} transparent depthWrite={false} blending={AdditiveBlending} />
        </points>
      )}
      {on && light && positions.slice(0, 4).map((p, i) => <pointLight key={i} position={[p[0], height - 0.2, p[2]]} color={color} intensity={6} distance={9} decay={2} />)}
    </group>
  );
}

// ---------------------------------------------------------------------
//  Saman balyalari
// ---------------------------------------------------------------------
export function HayBales({ items }: { items: [number, number, number][] }) {
  items = useStable(items);
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach(([x, z, r], i) => {
      _o.position.set(x, 0.42, z);
      _o.rotation.set(0, r, Math.PI / 2);
      _o.scale.set(1, 1, 1);
      _o.updateMatrix();
      m.setMatrixAt(i, _o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow receiveShadow>
      <cylinderGeometry args={[0.42, 0.42, 1.0, 16]} />
      <meshStandardMaterial color="#cfae5a" roughness={1} />
    </instancedMesh>
  );
}

export function Kilim({ position, size = [3.6, 1.8], rotation = 0 }: { position: V3; size?: [number, number]; rotation?: number }) {
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, rotation]} receiveShadow>
      <planeGeometry args={size} />
      <meshStandardMaterial map={tex.kilim()} roughness={1} />
    </mesh>
  );
}

// ---------------------------------------------------------------------
//  LED ekran (canli cizilen doku)
// ---------------------------------------------------------------------
export function LedScreen({ position, size, title }: { position: V3; size: [number, number]; title: string }) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return { canvas: c, texture: t };
  }, []);
  const acc = useRef(0);
  useFrame((state, dt) => {
    acc.current += dt;
    if (acc.current < 1 / 15) return;
    acc.current = 0;
    const ctx = canvas.getContext('2d')!;
    const t = state.clock.elapsedTime;
    const g = ctx.createLinearGradient(0, 0, 512, 256);
    g.addColorStop(0, `hsl(${(t * 30) % 360}, 80%, 35%)`);
    g.addColorStop(1, `hsl(${(t * 30 + 120) % 360}, 80%, 20%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 32; i++) {
      const h = (Math.sin(t * 6 + i * 0.7) * 0.5 + 0.5) * (Math.sin(t * 2.3 + i) * 0.3 + 0.7) * 90;
      ctx.fillStyle = `hsla(${(i * 11 + t * 60) % 360}, 90%, 60%, 0.85)`;
      ctx.fillRect(i * 16 + 2, 256 - h, 12, h);
    }
    ctx.font = '800 56px "Baloo 2", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(title, 256, 110);
    ctx.shadowBlur = 0;
    texture.needsUpdate = true;
  });
  return (
    <mesh position={position}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={texture} toneMapped={false} color={LED_HDR} />
    </mesh>
  );
}

/** Hareketli renkli sahne isiklari (ambiyans) */
export function MovingLights({ origins, colors, intensity = 1 }: { origins: V3[]; colors: string[]; intensity?: number }) {
  const group = useRef<Object3D>(null);
  const geo = useMemo(() => {
    const g = new ConeGeometry(1.3, 12, 20, 1, true);
    g.translate(0, -6, 0); // tepe noktasi isik kaynaginda, huzme asagi
    return g;
  }, []);
  useFrame((state) => {
    const g = group.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    g.children.forEach((c, i) => {
      c.rotation.set(Math.sin(t * 0.6 + i) * 0.55, 0, Math.cos(t * 0.45 + i * 1.7) * 0.6);
    });
  });
  return (
    <group ref={group as never}>
      {origins.map((o, i) => (
        <mesh key={i} position={o} geometry={geo}>
          <meshBasicMaterial color={colors[i % colors.length]} transparent opacity={0.08 * intensity} blending={AdditiveBlending} depthWrite={false} side={DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

export type { MeshStandardMaterial };
