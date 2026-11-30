import { useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  DodecahedronGeometry,
  ExtrudeGeometry,
  Fog,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Path,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  SpriteMaterial,
} from 'three';
import type { QualityLevel } from '@halay/shared';
import { Atmosphere } from '../env/atmosphere';
import { BASIN_DEPTH, DECK_HALF_W, DECK_X0, DECK_X1, JAMRAH_A, JAMRAH_B, JAMRAH_X, RIM_H, RIM_W, WALL_H } from './layout';

/* Cemerat koprusu ust kati, uc cemre, uzakta Mina cadir sehri ve daglar (stilize, prosedurel). */

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1]): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stadyum (dikdortgen + yarim daire uclar) bicimi: yari uzunluk a, yari genislik b */
function stadium(a: number, b: number, target: Shape | Path): Shape | Path {
  const s = a - b;
  target.moveTo(-s, -b);
  target.lineTo(s, -b);
  target.absarc(s, 0, b, -Math.PI / 2, Math.PI / 2, false);
  target.lineTo(-s, b);
  target.absarc(-s, 0, b, Math.PI / 2, (Math.PI * 3) / 2, false);
  return target;
}

function concreteTex(): CanvasTexture {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = '#d6d2ca';
    g.fillRect(0, 0, 512, 512);
    const r = rng(3);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '90,90,90'},${0.03 + r() * 0.05})`;
      g.fillRect(r() * 512, r() * 512, 2, 2);
    }
    g.strokeStyle = 'rgba(110,105,95,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i <= 512; i += 256) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 512);
      g.moveTo(0, i);
      g.lineTo(512, i);
      g.stroke();
    }
  }, [24, 10]);
}

function stoneTex(): CanvasTexture {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#8c8984';
    g.fillRect(0, 0, 256, 256);
    const r = rng(9);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '30,30,30'},${0.04 + r() * 0.07})`;
      g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
    }
    g.strokeStyle = 'rgba(40,38,34,0.28)';
    g.lineWidth = 2;
    for (let y = 0; y < 256; y += 64) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(256, y);
      g.stroke();
      for (let x = (y / 64) % 2 ? 0 : 64; x < 256; x += 128) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 64);
        g.stroke();
      }
    }
  }, [3, 1]);
}

/** Havuz tabanindaki cakil */
function pebbleTex(): CanvasTexture {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#7d7a74';
    g.fillRect(0, 0, 256, 256);
    const r = rng(21);
    for (let i = 0; i < 1400; i++) {
      const v = 80 + Math.floor(r() * 90);
      g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
      g.beginPath();
      g.ellipse(r() * 256, r() * 256, 1.5 + r() * 2.5, 1 + r() * 2, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }, [6, 3]);
}

function labelTex(text: string): CanvasTexture {
  const t = canvasTex(512, 128, (g) => {
    g.fillStyle = 'rgba(20,60,45,0.86)';
    g.beginPath();
    g.roundRect(8, 16, 496, 96, 24);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = '700 54px "Baloo 2", "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 66);
  });
  t.wrapS = t.wrapT = 1001; // ClampToEdge
  return t;
}

const LABELS = ['Küçük Cemre', 'Orta Cemre', 'Akabe Cemresi'];

function RamyImpl({ quality, light = 1 }: { quality: QualityLevel; light?: number }) {
  const tents = useRef<InstancedMesh>(null);
  const roofs = useRef<InstancedMesh>(null);
  const { scene } = useThree();
  // Gunduz atmosferinin sisi bu genis sahne icin fazla yogun: Mina ve daglar hafif puslu gorunsun
  useEffect(() => {
    scene.fog = new Fog('#dfe7ef', 120, 420);
  }, [scene]);

  const res = useMemo(() => {
    const keep: { dispose(): void }[] = [];
    const k = <T extends { dispose(): void }>(x: T) => (keep.push(x), x);
    const deck = k(new MeshStandardMaterial({ map: k(concreteTex()), roughness: 0.85 }));
    const rim = k(new MeshStandardMaterial({ color: '#e4dccb', roughness: 0.6 }));
    const stone = k(new MeshStandardMaterial({ map: k(stoneTex()), roughness: 0.9 }));
    const floor = k(new MeshStandardMaterial({ map: k(pebbleTex()), roughness: 1 }));
    const rail = k(new MeshStandardMaterial({ color: '#b9bec4', roughness: 0.4, metalness: 0.6 }));
    const ground = k(new MeshStandardMaterial({ color: '#d4bf98', roughness: 1 }));
    const tent = k(new MeshStandardMaterial({ color: '#f2f1ec', roughness: 0.85 }));
    const rock = k(new MeshStandardMaterial({ color: '#7c6b5c', roughness: 1, flatShading: true }));
    const labels = LABELS.map((t) => k(new SpriteMaterial({ map: k(labelTex(t)), transparent: true, depthWrite: false })));
    const basins = JAMRAH_A.map((a) => {
      const outer = stadium(a + RIM_W, JAMRAH_B + RIM_W, new Shape()) as Shape;
      outer.holes.push(stadium(a, JAMRAH_B, new Path()) as Path);
      const rimGeo = k(new ExtrudeGeometry(outer, { depth: RIM_H + BASIN_DEPTH, bevelEnabled: false, curveSegments: 20 }));
      rimGeo.rotateX(-Math.PI / 2);
      const floorGeo = k(new ShapeGeometry(stadium(a, JAMRAH_B, new Shape()) as Shape, 20));
      floorGeo.rotateX(-Math.PI / 2);
      return { rimGeo, floorGeo };
    });
    const tentGeo = k(new BoxGeometry(3.6, 1.7, 3.6));
    tentGeo.translate(0, 0.85, 0);
    const roofGeo = k(new ConeGeometry(2.7, 1.6, 4));
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 2.5, 0);
    const rockGeo = k(new DodecahedronGeometry(1, 1));
    return { keep, deck, rim, stone, floor, rail, ground, tent, rock, labels, basins, tentGeo, roofGeo, rockGeo };
  }, []);
  useEffect(() => () => res.keep.forEach((d) => d.dispose()), [res]);

  // Mina cadir sehri: koprunun iki yaninda asagida bloklar halinde
  const tentCount = quality === 'low' ? 500 : quality === 'medium' ? 900 : 1400;
  useEffect(() => {
    const o = new Object3D();
    const r = rng(77);
    let i = 0;
    for (let n = 0; n < tentCount; n++) {
      const side = r() < 0.5 ? 1 : -1;
      const x = -150 + r() * 300;
      const z = side * (40 + r() * 105);
      o.position.set(Math.round(x / 4.2) * 4.2, -16, Math.round(z / 4.2) * 4.2);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(0.9 + r() * 0.25);
      o.updateMatrix();
      tents.current?.setMatrixAt(i, o.matrix);
      roofs.current?.setMatrixAt(i, o.matrix);
      i++;
    }
    if (tents.current) tents.current.instanceMatrix.needsUpdate = true;
    if (roofs.current) roofs.current.instanceMatrix.needsUpdate = true;
  }, [tentCount]);

  const mountains = useMemo(() => {
    const r = rng(5);
    // Alcak, genis ve uzak sirtlar (Mina'yi cevreleyen kayalik daglar)
    return Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2 + r() * 0.15;
      const d = 190 + r() * 60;
      return { p: [Math.cos(a) * d, -18, Math.sin(a) * d] as [number, number, number], s: [34 + r() * 26, 14 + r() * 20, 30 + r() * 20] as [number, number, number], ry: r() * 6 };
    });
  }, []);

  const deckLen = DECK_X1 - DECK_X0;
  return (
    <group>
      <Atmosphere time="day" quality={quality} light={light} shadowExtent={40} />

      {/* Kopru zemini, kenar perdesi, korkuluklar */}
      <mesh rotation-x={-Math.PI / 2} position={[(DECK_X0 + DECK_X1) / 2, 0, 0]} material={res.deck} receiveShadow>
        <planeGeometry args={[deckLen, DECK_HALF_W * 2]} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s}>
          <mesh position={[(DECK_X0 + DECK_X1) / 2, -1.2, s * DECK_HALF_W]} material={res.rim}>
            <boxGeometry args={[deckLen, 2.4, 0.6]} />
          </mesh>
          <mesh position={[(DECK_X0 + DECK_X1) / 2, 1.05, s * (DECK_HALF_W - 0.3)]} material={res.rail}>
            <boxGeometry args={[deckLen, 0.08, 0.08]} />
          </mesh>
          {Array.from({ length: 30 }, (_, i) => (
            <mesh key={i} position={[DECK_X0 + 2 + i * (deckLen / 30), 0.52, s * (DECK_HALF_W - 0.3)]} material={res.rail}>
              <boxGeometry args={[0.07, 1.05, 0.07]} />
            </mesh>
          ))}
          {/* Kopru ayaklari */}
          {Array.from({ length: 7 }, (_, i) => (
            <mesh key={`c${i}`} position={[DECK_X0 + 8 + i * 17, -8.5, s * (DECK_HALF_W - 4)]} material={res.rim}>
              <cylinderGeometry args={[1.4, 1.6, 15, 12]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Uc cemre: havuz kenari, cakilli taban, tas duvar ve tabela */}
      {JAMRAH_X.map((x, j) => (
        <group key={j} position={[x, 0, 0]}>
          <mesh geometry={res.basins[j].rimGeo} material={res.rim} position-y={-BASIN_DEPTH} castShadow receiveShadow />
          <mesh geometry={res.basins[j].floorGeo} material={res.floor} position-y={-BASIN_DEPTH + 0.01} receiveShadow />
          <mesh position={[0, (WALL_H[j] - BASIN_DEPTH) / 2, 0]} material={res.stone} castShadow receiveShadow>
            <boxGeometry args={[2 * JAMRAH_A[j] - 2.4, WALL_H[j] + BASIN_DEPTH, 0.9]} />
          </mesh>
          {[1, -1].map((s) => (
            <mesh key={s} position={[s * (JAMRAH_A[j] - 1.2), (WALL_H[j] - BASIN_DEPTH) / 2, 0]} material={res.stone} castShadow>
              <cylinderGeometry args={[0.45, 0.45, WALL_H[j] + BASIN_DEPTH, 16]} />
            </mesh>
          ))}
          <sprite position={[0, WALL_H[j] + 1.5, 0]} scale={[5.2, 1.3, 1]} material={res.labels[j]} />
        </group>
      ))}

      {/* Asagida kum zemin, Mina cadirlari ve daglar */}
      <mesh rotation-x={-Math.PI / 2} position-y={-16} material={res.ground} receiveShadow>
        <planeGeometry args={[700, 700]} />
      </mesh>
      <instancedMesh ref={tents} args={[res.tentGeo, res.tent, tentCount]} frustumCulled={false} />
      <instancedMesh ref={roofs} args={[res.roofGeo, res.tent, tentCount]} frustumCulled={false} />
      {mountains.map((m, i) => (
        <mesh key={i} geometry={res.rockGeo} material={res.rock} position={m.p} scale={m.s} rotation-y={m.ry} />
      ))}
    </group>
  );
}

export const RamyVenue = memo(RamyImpl);
