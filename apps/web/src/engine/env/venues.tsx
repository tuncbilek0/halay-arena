import { useFrame } from '@react-three/fiber';
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, BackSide, BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Object3D, type Group } from 'three';
import type { QualityLevel, TimeOfDay, VenueId } from '@halay/shared';
import { Atmosphere } from './atmosphere';
import {
  Bunting,
  Disc,
  DirtFloor,
  getGlowTexture,
  Ground,
  HayBales,
  Hills,
  House,
  Kilim,
  Lamps,
  LedScreen,
  MovingLights,
  Poles,
  StringLights,
  Tables,
  Trees,
  type V3,
  useStable,
} from './props';
import { tex } from './textures';

export interface VenueProps {
  time: TimeOfDay;
  quality: QualityLevel;
  light: number;
  /** Sahne sovu sirasinda isiklar canlanir */
  show: boolean;
}

function ring(n: number, r: number, y = 0, start = 0, span = Math.PI * 2, cz = 0): V3[] {
  return Array.from({ length: n }, (_, i) => {
    const a = start + (span * i) / (span >= Math.PI * 2 ? n : Math.max(1, n - 1));
    return [Math.sin(a) * r, y, cz - Math.cos(a) * r] as V3;
  });
}

function spansAround(pts: V3[], closed = true): [V3, V3][] {
  const out: [V3, V3][] = [];
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) out.push([pts[i], pts[(i + 1) % pts.length]]);
  return out;
}

/** Direk tepelerinden merkeze dogru isik/bayrak hatlari (tente gibi) */
function spokes(pts: V3[], center: V3): [V3, V3][] {
  return pts.map((p) => [p, center] as [V3, V3]);
}

// ---------------------------------------------------------------------
//  1. Anadolu koy dugunu
// ---------------------------------------------------------------------
function Village({ time, quality, light }: VenueProps) {
  const lit = time !== 'day';
  const poles = useMemo(() => ring(10, 12.5, 4.6, -Math.PI * 0.62, Math.PI * 1.24, -2), []);
  const top = useMemo(() => poles.map((p) => [p[0], 4.5, p[2]] as V3), [poles]);
  const center: V3 = [0, 5.8, -4];
  const detail = quality === 'low' ? 0 : 1;
  return (
    <group>
      <Atmosphere time={time} quality={quality} light={light} />
      <Ground kind="grass" repeat={30} />
      <DirtFloor radius={17} repeat={7} seed={3} scatter={detail > 0} />
      <Hills radius={75} height={12} color="#8f8a5c" color2="#6c7046" />
      <Poles positions={poles} height={4.6} />
      <StringLights spans={spansAround(top, false)} sag={0.55} perSpan={10} colors={['#ffd27a', '#ffb347', '#fff1c9']} on={lit} />
      <StringLights spans={spokes(top.filter((_, i) => i % 2 === 0), center)} sag={0.8} perSpan={12} colors={['#ffd27a']} on={lit} />
      <Bunting spans={spokes(top.filter((_, i) => i % 2 === 1), center)} sag={0.9} perSpan={16} />
      {/* Kerpic / tas evler */}
      <House position={[-15, 0, -22]} rotation={0.25} size={[6, 3.2, 5]} wall="stoneWall" lit={lit} />
      <House position={[-4, 0, -26]} rotation={0.05} size={[7, 3.6, 5]} lit={lit} />
      <House position={[8, 0, -25]} rotation={-0.15} size={[6, 3.0, 5]} wall="stoneWall" lit={lit} />
      <House position={[19, 0, -19]} rotation={-0.5} size={[5.5, 3.2, 4.5]} lit={lit} />
      <House position={[-24, 0, -8]} rotation={1.1} size={[6, 3.4, 5]} lit={lit} />
      <House position={[25, 0, -5]} rotation={-1.2} size={[6, 3.2, 5]} wall="stoneWall" lit={lit} />
      <Trees items={[[-11, -18, 1.8], [13, -16, 1.5], [-20, 4, 1.4], [22, 6, 1.6], [0, -32, 2.2]]} />
      <Trees kind="poplar" items={[[-30, -20, 1.6], [-27, -25, 1.8], [30, -18, 1.7], [27, -26, 1.5], [-6, -36, 1.6], [6, -38, 1.8], [12, -34, 1.5]]} palette={['#5f8a35', '#4f7a2e']} />
      {detail > 0 && (
        <>
          <HayBales items={[[-14, -9, 0.3], [-13, -10.4, 0.1], [14.5, -9, -0.4], [15.5, -7.8, -0.2], [-16, 2, 1.2]]} />
          <Tables items={[[-15, -3], [-16, 1.5], [15, -3], [16, 1.5], [-13, -13], [13, -13]]} cloth="#fbf6ea" chairColor="#7a5232" />
          <Kilim position={[-15, 0.02, 5]} size={[3.6, 1.8]} rotation={0.3} />
          <Kilim position={[15, 0.02, 5]} size={[3.6, 1.8]} rotation={-0.3} />
        </>
      )}
      <Lamps positions={[[-10, 0, 6], [10, 0, 6], [-12, 0, -12], [12, 0, -12]]} on={lit} height={3} light={lit && quality !== 'low'} />
    </group>
  );
}

// ---------------------------------------------------------------------
//  2. Luks kir dugunu
// ---------------------------------------------------------------------
function FlowerArch({ position }: { position: V3 }) {
  const ref = useRef<InstancedMesh>(null);
  const n = 140;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    const c = new Color();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI;
      const r = 2.6 + Math.sin(i * 12.9) * 0.12;
      o.position.set(Math.cos(a) * r, Math.sin(a) * r * 1.15 + 0.2, Math.sin(i * 7.7) * 0.2);
      o.scale.setScalar(0.16 + ((i * 37) % 10) * 0.012);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      c.set(['#ffffff', '#f8c8d8', '#ffe3ec', '#e9a6bd', '#c9e4b8'][i % 5]);
      m.setColorAt(i, c);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, []);
  return (
    <group position={position}>
      <instancedMesh ref={ref} args={[undefined, undefined, n]} castShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <mesh position={[0, 0.4, -0.6]}>
        <planeGeometry args={[6.5, 0.8]} />
        <meshStandardMaterial color="#f6efe6" />
      </mesh>
    </group>
  );
}

function Garden({ time, quality, light }: VenueProps) {
  const lit = time !== 'day';
  const poles = useMemo(() => ring(12, 13, 5, -Math.PI * 0.7, Math.PI * 1.4, -3), []);
  const top = useMemo(() => poles.map((p) => [p[0], 5, p[2]] as V3), [poles]);
  const tables: [number, number][] = useMemo(() => {
    const out: [number, number][] = [];
    for (let i = 0; i < 5; i++) {
      out.push([-16 - (i % 2) * 3.2, -12 + i * 4.2]);
      out.push([16 + (i % 2) * 3.2, -12 + i * 4.2]);
    }
    return out;
  }, []);
  return (
    <group>
      <Atmosphere time={time} quality={quality} light={light} />
      <Ground kind="lawn" repeat={26} />
      <Disc radius={11.5} kind="parquet" repeat={10} y={0.03} color="#e8d2b4" roughness={0.45} />
      <mesh rotation-x={-Math.PI / 2} position-y={0.02}>
        <ringGeometry args={[11.5, 11.9, 96]} />
        <meshStandardMaterial color="#d8c08a" metalness={0.6} roughness={0.3} />
      </mesh>
      <Hills radius={80} height={10} color="#6f9a52" color2="#4f7a3c" />
      <Poles positions={poles} height={5} color="#f2efe8" radius={0.06} />
      <StringLights spans={spansAround(top, false)} sag={0.6} perSpan={12} colors={['#fff1c9', '#ffd9a0']} on={lit} glow={1.1} />
      <StringLights spans={spokes(top, [0, 6.2, -4])} sag={0.9} perSpan={14} colors={['#fff4d6']} on={lit} />
      <FlowerArch position={[0, 0, -17]} />
      <Tables items={tables} cloth="#ffffff" chairColor="#f3efe6" />
      <Trees kind="cypress" items={[[-22, -20, 1.6], [-19, -24, 1.8], [22, -20, 1.7], [19, -24, 1.6], [-26, -6, 1.5], [26, -6, 1.6], [-9, -28, 1.7], [9, -28, 1.7]]} palette={['#2f5a2a', '#36662f', '#284f24']} />
      <Trees items={[[-30, 10, 2], [30, 12, 2.2], [0, -40, 2.6], [-18, -36, 2.2], [18, -36, 2.1]]} palette={['#4d8a3a', '#5a9944', '#3f7a32']} />
      <Lamps positions={[[-12, 0, 8], [12, 0, 8], [-14, 0, -14], [14, 0, -14], [-5, 0, -16], [5, 0, -16]]} on={lit} height={1.4} color="#ffd59a" light={lit && quality === 'ultra'} />
    </group>
  );
}

// ---------------------------------------------------------------------
//  3. Sehir meydani
// ---------------------------------------------------------------------
function Building({ position, size, hue, lit, rotation = 0 }: { position: V3; size: V3; hue: number; lit: boolean; rotation?: number }) {
  size = useStable(size);
  const map = useMemo(() => {
    const t = tex.facade(hue, lit).clone();
    t.repeat.set(size[0] / 6, size[1] / 12);
    t.needsUpdate = true;
    return t;
  }, [hue, lit, size]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <group position={position} rotation-y={rotation}>
      <mesh position-y={size[1] / 2} castShadow receiveShadow>
        <boxGeometry args={size} />
        <meshStandardMaterial map={map} emissiveMap={lit ? map : null} emissive={lit ? '#664422' : '#000000'} emissiveIntensity={lit ? 0.6 : 0} roughness={0.9} />
      </mesh>
      <mesh position={[0, size[1] + 0.15, 0]}>
        <boxGeometry args={[size[0] + 0.4, 0.3, size[2] + 0.4]} />
        <meshStandardMaterial color={`hsl(${hue}, 20%, 40%)`} />
      </mesh>
    </group>
  );
}

function ClockTower({ position, lit }: { position: V3; lit: boolean }) {
  return (
    <group position={position}>
      <mesh position-y={7} castShadow>
        <boxGeometry args={[3, 14, 3]} />
        <meshStandardMaterial map={tex.stoneWall(2)} color="#d8c9b0" />
      </mesh>
      <mesh position={[0, 15, 0]} castShadow>
        <coneGeometry args={[2.4, 3.2, 4]} />
        <meshStandardMaterial color="#5b6b7a" roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 11.5, 1.52]}>
        <circleGeometry args={[1, 32]} />
        <meshStandardMaterial color="#f8f3e6" emissive={lit ? '#ffe9b0' : '#000000'} emissiveIntensity={lit ? 1.2 : 0} />
      </mesh>
      <mesh position={[0, 11.5, 1.55]} rotation-z={-0.6}>
        <boxGeometry args={[0.08, 0.7, 0.02]} />
        <meshStandardMaterial color="#222" />
      </mesh>
      <mesh position={[0.15, 11.5, 1.56]} rotation-z={1.2}>
        <boxGeometry args={[0.06, 0.5, 0.02]} />
        <meshStandardMaterial color="#222" />
      </mesh>
    </group>
  );
}

function Square({ time, quality, light }: VenueProps) {
  const lit = time !== 'day';
  const lamps = useMemo(() => ring(10, 14, 0, -Math.PI * 0.7, Math.PI * 1.4, -3), []);
  const bunting = useMemo<[V3, V3][]>(
    () => [
      [[-20, 7, -18], [20, 7, -18]],
      [[-20, 6.5, -18], [-18, 6.5, 8]],
      [[20, 6.5, -18], [18, 6.5, 8]],
      [[-15, 8, -20], [0, 9.5, -22]],
      [[15, 8, -20], [0, 9.5, -22]],
    ],
    [],
  );
  return (
    <group>
      <Atmosphere time={time} quality={quality} light={light} />
      <Ground kind="cobble" repeat={22} />
      <Disc radius={13} kind="plaza" repeat={4} y={0.01} />
      <ClockTower position={[0, 0, -30]} lit={lit} />
      <Building position={[-14, 0, -26]} size={[12, 12, 6]} hue={28} lit={lit} />
      <Building position={[14, 0, -26]} size={[12, 13, 6]} hue={200} lit={lit} />
      <Building position={[-27, 0, -12]} size={[6, 11, 14]} hue={12} lit={lit} />
      <Building position={[27, 0, -12]} size={[6, 12, 14]} hue={45} lit={lit} />
      <Building position={[-28, 0, 6]} size={[6, 10, 12]} hue={90} lit={lit} />
      <Building position={[28, 0, 6]} size={[6, 9, 12]} hue={330} lit={lit} />
      <Lamps positions={lamps} on={lit} height={4} color="#ffe0a0" light={lit && quality !== 'low'} />
      <Bunting spans={bunting} sag={1.1} perSpan={26} colors={['#e30a17', '#ffffff']} />
      <Trees items={[[-20, -4, 1.3], [20, -4, 1.3], [-21, 3, 1.2], [21, 3, 1.2]]} />
      {quality !== 'low' && <Tables items={[[-17, 10], [17, 10], [-19, 14], [19, 14]]} cloth="#e9e1d0" chairColor="#3a4048" />}
    </group>
  );
}

// ---------------------------------------------------------------------
//  4. Gece dugun salonu
// ---------------------------------------------------------------------
function Chandelier({ position }: { position: V3 }) {
  const ref = useRef<Group>(null);
  useFrame((s) => {
    if (ref.current) ref.current.rotation.y = s.clock.elapsedTime * 0.1;
  });
  return (
    <group position={position} ref={ref}>
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 1.1, -0.3 - (i % 2) * 0.25, Math.sin(a) * 1.1]}>
            <octahedronGeometry args={[0.12, 0]} />
            <meshStandardMaterial color="#fff6e0" emissive="#ffe2a8" emissiveIntensity={2.5} toneMapped={false} />
          </mesh>
        );
      })}
      <mesh position-y={-0.1}>
        <torusGeometry args={[1.1, 0.03, 6, 32]} />
        <meshStandardMaterial color="#d6b56a" metalness={0.9} roughness={0.25} />
      </mesh>
      <pointLight position={[0, -0.6, 0]} color="#ffdcae" intensity={14} distance={16} decay={2} />
    </group>
  );
}

function Hall({ quality, light, show }: VenueProps) {
  const tables: [number, number][] = useMemo(() => {
    const out: [number, number][] = [];
    for (let i = 0; i < 6; i++) {
      out.push([-17 + (i % 2) * 3, -14 + i * 4.6]);
      out.push([17 - (i % 2) * 3, -14 + i * 4.6]);
    }
    return out;
  }, []);
  return (
    <group>
      <Atmosphere time="night" quality={quality} light={light} indoor />
      {/* Cilali zemin */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#1a1420" roughness={0.25} metalness={0.3} />
      </mesh>
      <Disc radius={11} kind="marble" repeat={8} y={0.01} roughness={0.2} metalness={0.15} />
      <mesh rotation-x={-Math.PI / 2} position-y={0.02}>
        <ringGeometry args={[11, 11.35, 96]} />
        <meshStandardMaterial color="#d6b56a" metalness={0.9} roughness={0.25} emissive="#5a4010" />
      </mesh>
      {/* Duvarlar ve tavan */}
      <mesh position={[0, 6, -6]}>
        <boxGeometry args={[52, 12, 46]} />
        <meshStandardMaterial color="#2a1830" side={BackSide} roughness={0.9} />
      </mesh>
      {/* Perdeler */}
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} position={[-22.5 + i * 5, 5.5, -28.8]}>
          <planeGeometry args={[4.6, 11]} />
          <meshStandardMaterial color={i % 2 ? '#6a1028' : '#7b1530'} roughness={0.95} />
        </mesh>
      ))}
      {/* Sahne ve LED ekran */}
      <mesh position={[0, 0.5, -24]} castShadow receiveShadow>
        <boxGeometry args={[18, 1, 6]} />
        <meshStandardMaterial color="#20141c" roughness={0.4} />
      </mesh>
      <LedScreen position={[0, 5.4, -26.8]} size={[14, 6.5]} title="HAYIRLI OLSUN" />
      <Chandelier position={[0, 9, -4]} />
      <Chandelier position={[-10, 9, -12]} />
      <Chandelier position={[10, 9, -12]} />
      {quality !== 'low' && <Chandelier position={[0, 9, -16]} />}
      <Tables items={tables} cloth="#f7f0e6" chairColor="#d6b56a" />
      <MovingLights origins={[[-8, 11.5, -10], [8, 11.5, -10], [-4, 11.5, -2], [4, 11.5, -2]]} colors={['#ff3b8a', '#3bd3ff', '#c56bff', '#ffc94a']} intensity={show ? 2.5 : 1} />
      <pointLight position={[0, 6, 4]} intensity={18} distance={22} color="#ffd8b0" decay={2} />
      <pointLight position={[0, 4, -20]} intensity={20} distance={18} color="#ff7ac0" decay={2} />
    </group>
  );
}

// ---------------------------------------------------------------------
//  5. Acik hava festival sahnesi
// ---------------------------------------------------------------------
function Crowd({ count }: { count: number }) {
  const body = useRef<InstancedMesh>(null);
  const head = useRef<InstancedMesh>(null);
  const items = useMemo(() => {
    const out: { x: number; z: number; ph: number; s: number }[] = [];
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      const row = Math.floor(i / 40);
      out.push({ x: side * (17 + row * 1.1 + Math.sin(i * 3.3) * 0.4), z: -16 + ((i * 7.3) % 30), ph: i * 1.7, s: 0.9 + ((i * 13) % 10) * 0.025 });
    }
    return out;
  }, [count]);
  const o = useMemo(() => new Object3D(), []);
  useLayoutEffect(() => {
    const c = new Color();
    items.forEach((_, i) => {
      c.setHSL((i * 0.137) % 1, 0.45, 0.32);
      body.current?.setColorAt(i, c);
      c.setHSL(0.07, 0.4, 0.45 + ((i * 7) % 10) * 0.02);
      head.current?.setColorAt(i, c);
    });
  }, [items]);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    const b = body.current;
    const h = head.current;
    if (!b || !h) return;
    items.forEach((p, i) => {
      const j = Math.max(0, Math.sin(t * 4.2 + p.ph)) * 0.12;
      o.position.set(p.x, 0.75 * p.s + j, p.z);
      o.scale.set(p.s, p.s, p.s);
      o.rotation.set(0, p.x > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      o.updateMatrix();
      b.setMatrixAt(i, o.matrix);
      o.position.y = 1.62 * p.s + j;
      o.updateMatrix();
      h.setMatrixAt(i, o.matrix);
    });
    b.instanceMatrix.needsUpdate = true;
    h.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={body} args={[undefined, undefined, items.length]} castShadow>
        <capsuleGeometry args={[0.22, 0.95, 4, 8]} />
        <meshStandardMaterial roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={head} args={[undefined, undefined, items.length]}>
        <sphereGeometry args={[0.15, 10, 8]} />
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
    </group>
  );
}

function Truss({ position, size }: { position: V3; size: V3 }) {
  const [w, h] = size;
  const bars: [V3, V3][] = [
    [[-w / 2, h / 2, 0], [0.25, h, 0.25]],
    [[w / 2, h / 2, 0], [0.25, h, 0.25]],
    [[0, h, 0], [w, 0.3, 0.3]],
  ];
  return (
    <group position={position}>
      {bars.map(([p, s], i) => (
        <mesh key={i} position={p} castShadow>
          <boxGeometry args={s} />
          <meshStandardMaterial color="#9aa0a8" metalness={0.8} roughness={0.35} wireframe={false} />
        </mesh>
      ))}
    </group>
  );
}

function Festival({ time, quality, light, show }: VenueProps) {
  const lit = time !== 'day';
  const flags = useMemo(() => ring(8, 15, 0, -Math.PI * 0.6, Math.PI * 1.2, -4), []);
  return (
    <group>
      <Atmosphere time={time} quality={quality} light={light} nightBoost={lit ? 0.15 : 0} />
      <Ground kind="grass" repeat={30} color="#d8e0c0" />
      <DirtFloor radius={12} repeat={5} color="#c8b090" seed={7} scatter={quality !== 'low'} />
      <Hills radius={85} height={14} color="#5e7048" color2="#3e4c33" />
      {/* Sahne */}
      <mesh position={[0, 0.9, -20]} castShadow receiveShadow>
        <boxGeometry args={[22, 1.8, 9]} />
        <meshStandardMaterial color="#1b1d24" roughness={0.6} />
      </mesh>
      <Truss position={[0, 1.8, -19]} size={[22, 9, 1]} />
      <Truss position={[0, 1.8, -24]} size={[22, 9, 1]} />
      <LedScreen position={[0, 6.6, -23.6]} size={[15, 7]} title="HALAY FEST" />
      {[-12.5, 12.5].map((x) => (
        <mesh key={x} position={[x, 3.4, -19]} castShadow>
          <boxGeometry args={[2.2, 6.8, 2]} />
          <meshStandardMaterial color="#121318" roughness={0.5} />
        </mesh>
      ))}
      <MovingLights
        origins={[[-9, 10.8, -19], [-4, 10.8, -19], [4, 10.8, -19], [9, 10.8, -19]]}
        colors={['#ff3b5c', '#3bd3ff', '#ffc94a', '#7cff6b']}
        intensity={(lit ? 1.6 : 0.4) * (show ? 2 : 1)}
      />
      <Poles positions={flags} height={6} color="#d6d6d6" radius={0.05} />
      <Bunting spans={spansAround(flags.map((p) => [p[0], 5.8, p[2]] as V3), false)} sag={0.9} perSpan={12} />
      {quality !== 'low' && <Crowd count={quality === 'medium' ? 60 : 120} />}
      {/* Yemek cadirlari */}
      {[-26, 26].map((x) =>
        [-6, 4].map((z) => (
          <group key={`${x}${z}`} position={[x, 0, z]}>
            <mesh position-y={1.2} castShadow>
              <boxGeometry args={[4, 2.4, 3]} />
              <meshStandardMaterial color="#f2e9d8" />
            </mesh>
            <mesh position-y={3.1} castShadow>
              <coneGeometry args={[3.3, 1.6, 4]} />
              <meshStandardMaterial color={z > 0 ? '#c4202e' : '#1d6e9e'} />
            </mesh>
          </group>
        )),
      )}
      <Lamps positions={[[-13, 0, 8], [13, 0, 8]]} on={lit} height={5} light={lit && quality !== 'low'} />
      <mesh position={[0, 0.02, -15]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[24, 1.2]} />
        <meshBasicMaterial color="#ffc94a" transparent opacity={lit ? 0.12 : 0} blending={AdditiveBlending} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------------
//  6. Kina gecesi
// ---------------------------------------------------------------------
function Candles({ radius, count }: { radius: number; count: number }) {
  const wax = useRef<InstancedMesh>(null);
  const flame = useRef<InstancedMesh>(null);
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2;
        const h = 0.18 + ((i * 37) % 10) * 0.012;
        return { x: Math.sin(a) * radius, z: -Math.cos(a) * radius - 3, h };
      }),
    [radius, count],
  );
  const glowGeo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(items.flatMap((c) => [c.x, c.h + 0.07, c.z]), 3));
    return g;
  }, [items]);
  useLayoutEffect(() => {
    const o = new Object3D();
    items.forEach((c, i) => {
      o.position.set(c.x, c.h / 2, c.z);
      o.scale.set(1, c.h / 0.2, 1);
      o.updateMatrix();
      wax.current?.setMatrixAt(i, o.matrix);
      o.position.set(c.x, c.h + 0.045, c.z);
      o.scale.set(1, 1, 1);
      o.updateMatrix();
      flame.current?.setMatrixAt(i, o.matrix);
    });
    if (wax.current) wax.current.instanceMatrix.needsUpdate = true;
    if (flame.current) flame.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  useFrame((s) => {
    const f = flame.current;
    if (!f) return;
    // Hafif titreme
    f.scale.y = 1 + Math.sin(s.clock.elapsedTime * 13) * 0.06;
  });
  return (
    <group>
      <instancedMesh ref={wax} args={[undefined, undefined, items.length]} castShadow>
        <cylinderGeometry args={[0.04, 0.045, 0.2, 10]} />
        <meshStandardMaterial color="#f3e7cf" roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={flame} args={[undefined, undefined, items.length]}>
        <coneGeometry args={[0.018, 0.07, 8]} />
        <meshBasicMaterial color={new Color(2.2, 1.5, 0.6)} toneMapped={false} />
      </instancedMesh>
      <points geometry={glowGeo}>
        <pointsMaterial map={getGlowTexture()} size={0.7} color="#ffb04a" transparent depthWrite={false} blending={AdditiveBlending} />
      </points>
    </group>
  );
}

function HangingLanterns({ items }: { items: { p: V3; color: string }[] }) {
  const glowGeo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(items.flatMap((l) => l.p), 3));
    g.setAttribute(
      'color',
      new Float32BufferAttribute(
        items.flatMap((l) => {
          const c = new Color(l.color);
          return [c.r, c.g, c.b];
        }),
        3,
      ),
    );
    return g;
  }, [items]);
  return (
    <group>
      {items.map((l, i) => (
        <group key={i} position={l.p}>
          <mesh position-y={1.6}>
            <cylinderGeometry args={[0.008, 0.008, 3.2, 4]} />
            <meshStandardMaterial color="#3a2a14" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh>
            <octahedronGeometry args={[0.24, 0]} />
            <meshStandardMaterial color={l.color} emissive={l.color} emissiveIntensity={2.4} toneMapped={false} transparent opacity={0.92} />
          </mesh>
          <mesh position-y={0.26}>
            <coneGeometry args={[0.14, 0.16, 8]} />
            <meshStandardMaterial color="#c99a3a" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      ))}
      <points geometry={glowGeo}>
        <pointsMaterial map={getGlowTexture()} size={2.2} vertexColors transparent depthWrite={false} blending={AdditiveBlending} opacity={0.8} />
      </points>
    </group>
  );
}

function Kina({ quality, light }: VenueProps) {
  const drape = useMemo(() => {
    const t = tex.drape(1).clone();
    t.repeat.set(10, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  const lanterns = useMemo(() => {
    const cols = ['#ff3b2a', '#ffb02a', '#3bd36a', '#2a8cff', '#ff5ec4'];
    const out: { p: V3; color: string }[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = i % 2 ? 9.5 : 13;
      out.push({ p: [Math.sin(a) * r, 5.2 + (i % 3) * 0.6, -Math.cos(a) * r - 3], color: cols[i % cols.length] });
    }
    return out;
  }, []);
  const sedir = useMemo(() => Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2), []);
  return (
    <group>
      <Atmosphere time="night" quality={quality} light={light} indoor tint={{ sky: '#ff9a6a', ground: '#3a1408', fog: '#160608' }} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[21, 64]} />
        <meshStandardMaterial map={tex.wood(8)} color="#8a5a3a" roughness={0.7} />
      </mesh>
      <Disc radius={12} kind="carpet" repeat={3} y={0.012} roughness={1} />
      {/* Kumas duvarlar ve cadir tavan */}
      <mesh position={[0, 4.5, -3]}>
        <cylinderGeometry args={[20, 20, 9, 64, 1, true]} />
        <meshStandardMaterial map={drape} side={BackSide} roughness={0.9} />
      </mesh>
      <mesh position={[0, 11, -3]}>
        <coneGeometry args={[20, 4, 64, 1, true]} />
        <meshStandardMaterial map={drape} side={BackSide} roughness={0.95} color="#d8a0a0" />
      </mesh>
      <HangingLanterns items={lanterns} />
      <Candles radius={12.4} count={quality === 'low' ? 24 : 48} />
      {/* Sedirler (minder) */}
      {sedir.map((a, i) => (
        <group key={i} position={[Math.sin(a) * 17.5, 0, -Math.cos(a) * 17.5 - 3]} rotation-y={-a}>
          <mesh position-y={0.22} castShadow receiveShadow>
            <boxGeometry args={[4.2, 0.44, 1.1]} />
            <meshStandardMaterial color={i % 2 ? '#5a1450' : '#8e1020'} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.7, -0.45]} castShadow>
            <boxGeometry args={[4.2, 0.6, 0.25]} />
            <meshStandardMaterial color="#d6a73c" roughness={0.8} />
          </mesh>
        </group>
      ))}
      <pointLight position={[0, 6, 2]} intensity={22} distance={24} color="#ffb070" decay={2} />
      <pointLight position={[-8, 4, -8]} intensity={12} distance={16} color="#ff7050" decay={2} />
      <pointLight position={[8, 4, -8]} intensity={12} distance={16} color="#ffc070" decay={2} />
    </group>
  );
}

function VenueImpl(props: VenueProps & { id: VenueId }) {
  switch (props.id) {
    case 'garden':
      return <Garden {...props} />;
    case 'square':
      return <Square {...props} />;
    case 'hall':
      return <Hall {...props} />;
    case 'festival':
      return <Festival {...props} />;
    case 'kina':
      return <Kina {...props} />;
    default:
      return <Village {...props} />;
  }
}

/** Yalnizca mekan ayarlari degistiginde yeniden cizilir (oyun durumu guncellemelerinde degil) */
export const Venue = memo(VenueImpl);
