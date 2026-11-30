import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { ACESFilmicToneMapping, Color, PCFSoftShadowMap } from 'three';
import { hashString, type GameStateSnapshot } from '@halay/shared';
import { beatClock } from './engine/clock';
import { CharacterSystem } from './engine/dance/system';
import type { DanceStyleId } from '@halay/shared';

/**
 * Gelistirme amacli karakter / dans onizlemesi (sunucu gerektirmez).
 * /preview?n=12&style=govend&formation=arc
 */
const NAMES = ['Ahmet', 'Zeynep', 'Mehmet', 'Elif', 'Baran', 'Rojda', 'Hasan', 'Gül', 'Murat', 'Dilan', 'Emre', 'Ayşe', 'Ferhat', 'Songül', 'Yusuf', 'Berfin'];

function fakeState(n: number): GameStateSnapshot {
  return {
    status: 'running',
    serverTime: Date.now(),
    chain: Array.from({ length: n }, (_, i) => {
      const name = NAMES[i % NAMES.length] + (i >= NAMES.length ? ` ${i}` : '');
      return {
        userId: `p${i}`,
        uniqueId: name.toLowerCase(),
        displayName: name,
        seed: hashString(`p${i}-${name}`),
        joinedAt: 0,
        lastActiveAt: 0,
        giftValue: 0,
        source: 'test' as const,
      };
    }),
    leaderId: 'p0',
    queue: [],
    capacity: 40,
    effects: [],
    musicians: { drummer: { label: 'Davulcu' }, zurna: { label: 'Zurnacı' } },
    likeMeter: { value: 0, target: 300 },
    taki: { ceyrek: 0, yarim: 0, tam: 0, bilezik: 0 },
    version: 1,
  };
}

function Scene({ n, style, formation }: { n: number; style: DanceStyleId; formation: 'arc' | 'circle' }) {
  const sys = useMemo(() => new CharacterSystem(), []);
  (window as unknown as { __sys: CharacterSystem }).__sys = sys;
  const { camera } = useThree();
  const started = useRef(false);
  useEffect(() => {
    sys.settings = { ...sys.settings, style, formation, portrait: false };
    if (!started.current) {
      // Ilk karede herkes yerinde olsun
      started.current = true;
    }
    sys.sync(fakeState(n));
    return undefined;
  }, [n, style, formation, sys]);
  useEffect(() => () => sys.dispose(), [sys]);
  useFrame((_, dt) => {
    beatClock.setBpm(style === 'agir' ? 92 : style === 'govend' ? 128 : 116);
    sys.update(Math.min(dt, 0.05), beatClock.beat(), beatClock.bpm, camera);
  });
  return <primitive object={sys.group} />;
}

export default function Preview() {
  const q = new URLSearchParams(window.location.search);
  const n = Math.max(1, Math.min(60, Number(q.get('n') ?? 10)));
  const style = (q.get('style') ?? 'duz') as DanceStyleId;
  const formation = (q.get('formation') ?? 'arc') as 'arc' | 'circle';
  const vec = (k: string, d: [number, number, number]) => {
    const v = q.get(k)?.split(',').map(Number);
    return v && v.length === 3 && v.every(Number.isFinite) ? (v as [number, number, number]) : d;
  };
  const camPos = vec('cam', [0, 3.2, 7.5]);
  const camTarget = vec('target', [0, 1.1, -2.2]);
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0b0d14' }}>
      <Canvas
        shadows={{ type: PCFSoftShadowMap }}
        dpr={[1, 2]}
        camera={{ fov: 40, position: camPos, near: 0.05, far: 200 }}
        gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
        onCreated={({ scene }) => {
          scene.background = new Color('#a9c7e3');
        }}
      >
        <hemisphereLight args={['#dfeaff', '#7a5a3a', 1.1]} />
        <directionalLight
          position={[6, 10, 7]}
          intensity={2.4}
          color="#fff2dc"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
          shadow-bias={-0.0004}
        />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <circleGeometry args={[40, 64]} />
          <meshStandardMaterial color="#b49a78" roughness={0.95} />
        </mesh>
        <Scene n={n} style={style} formation={formation} />
        <OrbitControls target={camTarget} />
      </Canvas>
      <div style={{ position: 'fixed', left: 12, top: 10, color: '#fff', font: '600 14px Inter, sans-serif', opacity: 0.8 }}>
        Karakter önizleme · {n} kişi · {style} · {formation}
      </div>
    </div>
  );
}
