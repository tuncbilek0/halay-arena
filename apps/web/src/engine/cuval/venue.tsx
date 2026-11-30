import { memo, useEffect, useMemo } from 'react';
import { CanvasTexture, DoubleSide, LatheGeometry, RepeatWrapping, SRGBColorSpace, Vector2, type Texture } from 'three';
import type { QualityLevel, TimeOfDay } from '@halay/shared';
import { Atmosphere } from '../env/atmosphere';
import { Bunting, Ground, HayBales, Hills, House, Lamps, Poles, StringLights, Trees, type V3 } from '../env/props';
import { tex } from '../env/textures';
import { CROWD_GAP, halfWidth, laneZ, LANE_W, LANE_W_PORTRAIT, PODIUM_STEPS, podiumPos } from './layout';

/* Cuval yarisi mekani: koy senligi alani, toprak pist, kulvar cizgileri, bitis takı, bayraklar, kursu. */

interface Props {
  time: TimeOfDay;
  quality: QualityLevel;
  light: number;
  trackM: number;
  lanes: number;
  portrait: boolean;
}

/** Duz renkli zemin uzerine yazi (tabela, pankart, kulvar numarasi) */
function textTexture(text: string, opts: { w: number; h: number; bg: string | null; fg: string; font: string; stroke?: string; border?: string }): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = opts.w;
  c.height = opts.h;
  const ctx = c.getContext('2d')!;
  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, opts.w, opts.h);
    // Kumas dokusu
    for (let y = 0; y < opts.h; y += 4) {
      ctx.fillStyle = `rgba(0,0,0,${0.03 + (y % 8 ? 0.02 : 0)})`;
      ctx.fillRect(0, y, opts.w, 1);
    }
  }
  if (opts.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = opts.h * 0.06;
    ctx.strokeRect(opts.h * 0.06, opts.h * 0.06, opts.w - opts.h * 0.12, opts.h - opts.h * 0.12);
  }
  ctx.font = opts.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (opts.stroke) {
    ctx.lineWidth = opts.h * 0.05;
    ctx.strokeStyle = opts.stroke;
    ctx.strokeText(text, opts.w / 2, opts.h * 0.54);
  }
  ctx.fillStyle = opts.fg;
  ctx.fillText(text, opts.w / 2, opts.h * 0.54);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function checker(cols: number, rows: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = cols * 16;
  c.height = rows * 16;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#1b1b1b' : '#f4f1ea';
      ctx.fillRect(i * 16, j * 16, 16, 16);
    }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = 1003; // NearestFilter: keskin kareler
  return t;
}

function useDisposable<T extends { dispose(): void }>(make: () => T, deps: unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const v = useMemo(make, deps);
  useEffect(() => () => v.dispose(), [v]);
  return v;
}

function cloneRepeat(t: Texture, rx: number, ry: number): Texture {
  const c = t.clone();
  c.wrapS = c.wrapT = RepeatWrapping;
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}

/** Ip cit: kisa kazik + iki sira ip */
function RopeFence({ x0, x1, z, step = 3 }: { x0: number; x1: number; z: number; step?: number }) {
  const n = Math.max(2, Math.round((x1 - x0) / step) + 1);
  const xs = Array.from({ length: n }, (_, i) => x0 + ((x1 - x0) * i) / (n - 1));
  return (
    <group>
      {xs.map((x, i) => (
        <mesh key={i} position={[x, 0.45, z]} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 0.9, 8]} />
          <meshStandardMaterial color="#6b4a2b" roughness={0.9} />
        </mesh>
      ))}
      {[0.82, 0.5].map((y, i) => (
        <mesh key={`r${i}`} position={[(x0 + x1) / 2, y, z]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.014, 0.014, x1 - x0, 6]} />
          <meshStandardMaterial color={i ? '#d8cbb0' : '#c0392b'} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** Kupa (altin), kursunun yaninda masada */
function Trophy({ position, scale = 1, color = '#e2b23c' }: { position: V3; scale?: number; color?: string }) {
  const geo = useDisposable(
    () =>
      new LatheGeometry(
        [
          [0, 0],
          [0.12, 0],
          [0.12, 0.03],
          [0.05, 0.05],
          [0.035, 0.16],
          [0.06, 0.2],
          [0.13, 0.28],
          [0.15, 0.42],
          [0.14, 0.44],
        ].map(([x, y]) => new Vector2(x, y)),
        24,
      ),
    [],
  );
  return (
    <group position={position} scale={scale}>
      <mesh geometry={geo} castShadow>
        <meshStandardMaterial color={color} metalness={0.85} roughness={0.28} side={DoubleSide} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.16, 0.33, 0]} rotation-y={s > 0 ? 0 : Math.PI}>
          <torusGeometry args={[0.055, 0.012, 6, 14, Math.PI]} />
          <meshStandardMaterial color={color} metalness={0.85} roughness={0.28} />
        </mesh>
      ))}
    </group>
  );
}

function CuvalVenueImpl({ time, quality, light, trackM, lanes, portrait }: Props) {
  const lit = time !== 'day';
  const laneW = portrait ? LANE_W_PORTRAIT : LANE_W;
  const hw = halfWidth(lanes, laneW);
  const x0 = -9;
  const x1 = trackM + 13;
  const detail = quality === 'low' ? 0 : 1;

  const dirt = useMemo(() => cloneRepeat(tex.dirt(1), (x1 - x0) / 6, (hw * 2 + 1.6) / 6), [x1, hw]);
  useEffect(() => () => dirt.dispose(), [dirt]);
  const check = useDisposable(() => checker(2, 2 * lanes * 2), [lanes]);
  const finishBanner = useDisposable(
    () => textTexture('BİTİŞ', { w: 1024, h: 192, bg: '#c62828', fg: '#ffffff', font: '900 150px "Baloo 2", "Segoe UI", sans-serif', border: '#ffd23f' }),
    [],
  );
  const finishSign = useDisposable(
    () => textTexture('BİTİŞ', { w: 512, h: 192, bg: '#f4f1ea', fg: '#c62828', font: '900 140px "Baloo 2", "Segoe UI", sans-serif', border: '#c62828' }),
    [],
  );
  const startSign = useDisposable(
    () => textTexture('BAŞLA', { w: 512, h: 192, bg: '#f4f1ea', fg: '#1f5fa8', font: '900 140px "Baloo 2", "Segoe UI", sans-serif', border: '#1f5fa8' }),
    [],
  );
  const laneNums = useMemo(
    () => Array.from({ length: lanes }, (_, i) => textTexture(String(i + 1), { w: 128, h: 128, bg: null, fg: 'rgba(250,248,240,0.92)', font: '900 112px "Baloo 2", "Segoe UI", sans-serif' })),
    [lanes],
  );
  useEffect(() => () => laneNums.forEach((t) => t.dispose()), [laneNums]);
  const podiumNums = useMemo(
    () => [1, 2, 3].map((n) => textTexture(String(n), { w: 128, h: 128, bg: '#fbf6ea', fg: n === 1 ? '#c99a17' : n === 2 ? '#7d8794' : '#a5602c', font: '900 104px "Baloo 2", "Segoe UI", sans-serif' })),
    [],
  );
  useEffect(() => () => podiumNums.forEach((t) => t.dispose()), [podiumNums]);

  // Bayrak direkleri: seyircilerin arkasinda, pist boyunca
  const crowdBackZ = -(hw + CROWD_GAP + 2.6);
  const poleXs = useMemo(() => {
    const out: number[] = [];
    for (let x = x0 + 1; x <= x1 - 1; x += 7.5) out.push(x);
    return out;
  }, [x1]);
  const poleTops: V3[] = poleXs.map((x) => [x, 4.3, crowdBackZ]);
  const spans: [V3, V3][] = poleTops.slice(0, -1).map((p, i) => [p, poleTops[i + 1]]);
  const archZ = hw + 0.7;
  const archSpans: [V3, V3][] = [
    [
      [trackM, 3.9, -archZ],
      [trackM, 3.9, archZ],
    ],
  ];
  const pod = podiumPos(trackM, lanes, laneW);

  // Arka plan: koy evleri ve agaclar (pistin uzak tarafinda)
  const houses = useMemo(() => {
    const out: { p: V3; r: number; size: V3; stone: boolean }[] = [];
    const n = Math.ceil((x1 - x0 + 30) / 11);
    for (let i = 0; i < n; i++) {
      const x = x0 - 12 + i * 11 + ((i * 37) % 5);
      out.push({ p: [x, 0, -(hw + 22 + ((i * 53) % 7))], r: ((i % 3) - 1) * 0.18, size: [5 + (i % 3), 3 + (i % 2) * 0.5, 4.5], stone: i % 2 === 0 });
    }
    return out;
  }, [x1, hw]);
  const trees = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i < 14; i++) out.push([x0 - 8 + i * ((x1 - x0 + 16) / 13), -(hw + 15 + ((i * 29) % 6)), 1.3 + ((i * 7) % 5) / 10]);
    return out;
  }, [x1, hw]);
  const poplars = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let i = 0; i < 10; i++) out.push([x0 - 14 + i * ((x1 - x0 + 28) / 9), -(hw + 30 + ((i * 17) % 8)), 1.5 + ((i * 3) % 4) / 10]);
    // Yakin tarafta (kameranin arkasi kadraja girmez) birkac agac, derinlik icin
    out.push([x0 - 6, hw + 9, 1.6], [x1 + 6, hw + 8, 1.7]);
    return out;
  }, [x1, hw]);

  const laneEdges = Array.from({ length: lanes + 1 }, (_, i) => -hw + i * laneW);

  return (
    <group>
      <Atmosphere time={time} quality={quality} light={light} shadowExtent={34} />
      <Ground kind="grass" size={220} repeat={70} />
      <group position={[trackM / 2, 0, -10]}>
        <Hills radius={110} height={14} color="#8f8a5c" color2="#6c7046" />
      </group>

      {/* Toprak pist */}
      <mesh rotation-x={-Math.PI / 2} position={[(x0 + x1) / 2, 0.006, 0]} receiveShadow>
        <planeGeometry args={[x1 - x0, hw * 2 + 1.6]} />
        <meshStandardMaterial map={dirt} roughness={1} color="#efe4d2" />
      </mesh>
      {/* Kulvar cizgileri (kirec) */}
      {laneEdges.map((z, i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[(trackM + 2.5 - 1.2) / 2, 0.012, z]} receiveShadow>
          <planeGeometry args={[trackM + 2.5 + 1.2, i === 0 || i === lanes ? 0.1 : 0.06]} />
          <meshStandardMaterial color="#f6f2e8" roughness={0.9} />
        </mesh>
      ))}
      {/* Baslangic cizgisi ve kulvar numaralari */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.014, 0]}>
        <planeGeometry args={[0.12, hw * 2]} />
        <meshStandardMaterial color="#ffffff" roughness={0.8} />
      </mesh>
      {laneNums.map((t, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, portrait ? Math.PI / 2 : 0]} position={[portrait ? 1.1 : -1.35, 0.016, laneZ(i, lanes, laneW)]}>
          <planeGeometry args={[0.8, 0.8]} />
          <meshStandardMaterial map={t} transparent roughness={0.9} depthWrite={false} />
        </mesh>
      ))}
      {/* Bitis cizgisi: damali serit */}
      <mesh rotation-x={-Math.PI / 2} position={[trackM, 0.015, 0]}>
        <planeGeometry args={[0.5, hw * 2]} />
        <meshStandardMaterial map={check} roughness={0.85} />
      </mesh>

      {/* Bitis takı: iki direk, kiris, pankart (yarisa bakar) */}
      {[-archZ, archZ].map((z) => (
        <mesh key={z} position={[trackM, 2.1, z]} castShadow>
          <cylinderGeometry args={[0.09, 0.11, 4.2, 10]} />
          <meshStandardMaterial color="#7a5232" roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[trackM, 4.12, 0]} rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.07, 0.07, archZ * 2, 8]} />
        <meshStandardMaterial color="#7a5232" roughness={0.85} />
      </mesh>
      {/* Iki yuz: arkadan bakinca da yazi duz okunur */}
      {[-1, 1].map((d) => (
        <mesh key={d} position={[trackM + d * 0.012, 3.55, 0]} rotation-y={(d * Math.PI) / 2}>
          <planeGeometry args={[Math.min(archZ * 2 - 0.4, 6.4), 1.1]} />
          <meshStandardMaterial map={finishBanner} roughness={0.85} />
        </mesh>
      ))}
      <Bunting spans={archSpans} sag={0.35} perSpan={14} />
      {/* Kenar tabelalari (yatay kameraya donuk) */}
      <group position={[trackM, 0, -(hw + 1.05)]}>
        <mesh position={[0, 1.0, 0]} castShadow>
          <boxGeometry args={[0.08, 2.0, 0.08]} />
          <meshStandardMaterial color="#6b4a2b" />
        </mesh>
        <mesh position={[0, 2.15, 0.05]}>
          <planeGeometry args={[1.5, 0.56]} />
          <meshStandardMaterial map={finishSign} roughness={0.8} />
        </mesh>
      </group>
      <group position={[0, 0, -(hw + 1.05)]}>
        <mesh position={[0, 0.8, 0]} castShadow>
          <boxGeometry args={[0.08, 1.6, 0.08]} />
          <meshStandardMaterial color="#6b4a2b" />
        </mesh>
        <mesh position={[0, 1.75, 0.05]}>
          <planeGeometry args={[1.3, 0.48]} />
          <meshStandardMaterial map={startSign} roughness={0.8} />
        </mesh>
      </group>

      {/* Ip citler: seyirci tarafi ve yakin taraf */}
      <RopeFence x0={-6} x1={trackM + 10} z={-(hw + 0.9)} />
      <RopeFence x0={-6} x1={trackM + 10} z={hw + 0.9} step={3.5} />

      {/* Bayraklar ve isiklar */}
      <Poles positions={poleTops} height={4.3} />
      <Bunting spans={spans} sag={0.5} perSpan={14} />
      <StringLights spans={spans} sag={0.65} perSpan={9} colors={['#ffd27a', '#ffb347', '#fff1c9']} on={lit} />
      <Lamps positions={poleXs.filter((_, i) => i % 2 === 1).map((x) => [x, 0, -(hw + 1.6)] as V3)} on={lit} height={2.8} light={lit && quality !== 'low'} />

      {/* Kursu */}
      <group position={[pod.x, 0, pod.z]}>
        {PODIUM_STEPS.map(([h, dx], i) => (
          <group key={i} position={[dx, 0, 0]}>
            <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.2, h, 1.1]} />
              <meshStandardMaterial color={i === 0 ? '#c62828' : '#1f5fa8'} roughness={0.7} />
            </mesh>
            <mesh position={[0, h + 0.012, 0]} receiveShadow>
              <boxGeometry args={[1.22, 0.025, 1.12]} />
              <meshStandardMaterial color="#f4f1ea" roughness={0.8} />
            </mesh>
            <mesh position={[0, h * 0.5, 0.556]}>
              <planeGeometry args={[Math.min(0.55, h * 0.8), Math.min(0.55, h * 0.8)]} />
              <meshStandardMaterial map={podiumNums[i]} roughness={0.8} />
            </mesh>
          </group>
        ))}
        {/* Kupa masasi */}
        <group position={[2.6, 0, 0.1]}>
          <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.9, 0.76, 0.6]} />
            <meshStandardMaterial color="#fbf6ea" roughness={0.9} />
          </mesh>
          <Trophy position={[0, 0.77, 0]} />
          <Trophy position={[-0.3, 0.77, 0.08]} scale={0.7} color="#c7ccd4" />
          <Trophy position={[0.3, 0.77, 0.08]} scale={0.6} color="#c98a4b" />
        </group>
      </group>

      {/* Koy */}
      {houses.map((h, i) => (
        <House key={i} position={h.p} rotation={h.r} size={h.size} wall={h.stone ? 'stoneWall' : 'plaster'} lit={lit} />
      ))}
      <Trees items={trees} />
      <Trees kind="poplar" items={poplars} palette={['#5f8a35', '#4f7a2e']} />
      {detail > 0 && (
        <HayBales
          items={[
            [trackM + 4, hw + 2.3, 0.4],
            [trackM + 5.2, hw + 2.0, -0.3],
            [trackM + 9.5, -(hw + 1.6), 1.2],
            [-7.5, -(hw + 1.8), 0.8],
          ]}
        />
      )}
    </group>
  );
}

/** Yalnizca mekan ayarlari degisince yeniden cizilir */
export const CuvalVenue = memo(CuvalVenueImpl);
