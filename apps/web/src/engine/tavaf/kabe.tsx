import { useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Fog,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  type DirectionalLight,
  type Material,
} from 'three';
import type { QualityLevel } from '@halay/shared';
import { ARCADE_R, HATIM_H, HATIM_R, KAABA_D, KAABA_H, KAABA_W, MAQAM, MATAF_R } from './layout';

/* Kabe ve Mescid-i Haram (stilize, prosedurel). Ortu kusaginda yazi yoktur: yalnizca suslemeli altin desen. */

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

/** Siyah ipek ortu: hafif parlak, ince dokuma desenli */
function kiswahTex(): CanvasTexture {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#0c0c0e';
    g.fillRect(0, 0, 256, 256);
    // Ince carpraz dokuma desen (yazi degil)
    g.strokeStyle = 'rgba(255,255,255,0.035)';
    g.lineWidth = 1;
    for (let i = -256; i < 512; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 256, 256);
      g.moveTo(i + 256, 0);
      g.lineTo(i, 256);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 8; y < 256; y += 32) for (let x = 8; x < 256; x += 32) g.fillRect(x + ((y / 32) % 2) * 16, y, 4, 4);
  }, [3, 3]);
}

/** Altin kusak / kapi ortusu: geometrik ve bitkisel motifler (yazi yok) */
function goldOrnament(w: number, h: number, dark: boolean): CanvasTexture {
  return canvasTex(w, h, (g) => {
    g.fillStyle = dark ? '#0d0d0f' : '#121214';
    g.fillRect(0, 0, w, h);
    const gold = g.createLinearGradient(0, 0, 0, h);
    gold.addColorStop(0, '#f7dc8a');
    gold.addColorStop(0.5, '#d4a637');
    gold.addColorStop(1, '#f2d27a');
    g.strokeStyle = gold;
    g.fillStyle = gold;
    // Kenar cizgileri
    g.lineWidth = Math.max(2, h * 0.04);
    g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
    // Yinelenen madalyon ve gecme motifleri
    const cell = h * 0.8;
    for (let x = cell / 2 + h * 0.1; x < w; x += cell) {
      const cy = h / 2;
      g.lineWidth = Math.max(1.5, h * 0.025);
      // sekiz kollu yildiz
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = i % 2 ? cell * 0.18 : cell * 0.33;
        const px = x + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
      g.beginPath();
      g.arc(x, cy, cell * 0.1, 0, Math.PI * 2);
      g.fill();
      // aradaki rumi kivrimlar
      g.beginPath();
      g.moveTo(x + cell * 0.36, cy - cell * 0.22);
      g.bezierCurveTo(x + cell * 0.5, cy - cell * 0.42, x + cell * 0.64, cy + cell * 0.1, x + cell * 0.5, cy);
      g.moveTo(x + cell * 0.36, cy + cell * 0.22);
      g.bezierCurveTo(x + cell * 0.5, cy + cell * 0.42, x + cell * 0.64, cy - cell * 0.1, x + cell * 0.5, cy);
      g.stroke();
    }
  });
}

/** Kapi ortusu (sitare): yogun altin isleme, ortada kemer bicimli pano */
function doorTex(): CanvasTexture {
  return canvasTex(256, 384, (g) => {
    g.fillStyle = '#0d0d0f';
    g.fillRect(0, 0, 256, 384);
    const gold = g.createLinearGradient(0, 0, 256, 384);
    gold.addColorStop(0, '#f7dc8a');
    gold.addColorStop(0.5, '#cf9f2f');
    gold.addColorStop(1, '#f5d680');
    g.strokeStyle = gold;
    g.fillStyle = gold;
    g.lineWidth = 6;
    g.strokeRect(10, 10, 236, 364);
    g.lineWidth = 3;
    g.strokeRect(24, 24, 208, 336);
    // kemer
    g.beginPath();
    g.moveTo(52, 330);
    g.lineTo(52, 150);
    g.quadraticCurveTo(128, 50, 204, 150);
    g.lineTo(204, 330);
    g.stroke();
    // kemer icinde yildiz agi
    for (let y = 180; y < 320; y += 36)
      for (let x = 74; x < 190; x += 36) {
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const r = i % 2 ? 6 : 13;
          const px = x + 18 + Math.cos(a) * r;
          const py = y + Math.sin(a) * r;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
      }
    // ust bordur madalyonlari
    for (let x = 48; x < 230; x += 40) {
      g.beginPath();
      g.arc(x, 52, 9, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

/** Beyaz mermer: ince damarlar ve plaka cizgileri */
function marbleTex(): CanvasTexture {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = '#efede7';
    g.fillRect(0, 0, 512, 512);
    const r = rng(7);
    g.strokeStyle = 'rgba(150,150,160,0.10)';
    for (let i = 0; i < 40; i++) {
      g.lineWidth = 0.5 + r() * 1.5;
      g.beginPath();
      let x = r() * 512;
      let y = r() * 512;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (r() - 0.5) * 120;
        y += (r() - 0.5) * 120;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.strokeStyle = 'rgba(120,120,130,0.18)';
    g.lineWidth = 1.2;
    for (let i = 0; i <= 512; i += 128) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 512);
      g.moveTo(0, i);
      g.lineTo(512, i);
      g.stroke();
    }
  }, [22, 22]);
}

/** Revak cephesi: uc kat kemer, iceride sicak isik */
function arcadeTex(): CanvasTexture {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = '#d9d2c4';
    g.fillRect(0, 0, 512, 512);
    const levels = [
      { y: 330, h: 170 },
      { y: 175, h: 140 },
      { y: 40, h: 120 },
    ];
    for (const L of levels) {
      for (let x = 16; x < 512; x += 128) {
        for (const off of [0, 64]) {
          const ax = x + off;
          const w = 48;
          const glow = g.createLinearGradient(0, L.y, 0, L.y + L.h);
          glow.addColorStop(0, '#fff2c8');
          glow.addColorStop(1, '#f0c27a');
          g.fillStyle = glow;
          g.beginPath();
          g.moveTo(ax, L.y + L.h);
          g.lineTo(ax, L.y + w * 0.6);
          g.quadraticCurveTo(ax + w / 2, L.y - w * 0.15, ax + w, L.y + w * 0.6);
          g.lineTo(ax + w, L.y + L.h);
          g.closePath();
          g.fill();
          g.strokeStyle = '#a89a80';
          g.lineWidth = 3;
          g.stroke();
        }
      }
      g.fillStyle = '#c8bfae';
      g.fillRect(0, L.y + L.h, 512, 6);
    }
  }, [28, 1]);
}


function KabeImpl({ quality, light = 1 }: { quality: QualityLevel; light?: number }) {
  const { scene, gl } = useThree();
  const sun = useRef<DirectionalLight>(null);

  // Gece: koyu lacivert gok, uzak sis; yuksek isik direklerinin parlakligi
  useEffect(() => {
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevExp = gl.toneMappingExposure;
    scene.background = new Color('#0a1022');
    scene.fog = new Fog('#0d1428', 90, 340);
    gl.toneMappingExposure = 1.0;
    return () => {
      scene.background = prevBg;
      scene.fog = prevFog;
      gl.toneMappingExposure = prevExp;
    };
  }, [scene, gl]);

  useEffect(() => {
    const s = sun.current;
    if (!s) return;
    const size = quality === 'low' ? 0 : quality === 'medium' ? 1024 : 2048;
    s.castShadow = size > 0;
    s.shadow.mapSize.set(size || 512, size || 512);
    s.shadow.map?.dispose();
    (s.shadow as unknown as { map: null }).map = null;
    Object.assign(s.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 140 });
    s.shadow.camera.updateProjectionMatrix();
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.03;
  }, [quality]);

  const parts = useMemo(() => {
    const disposables: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
    const marble = keep(new MeshStandardMaterial({ map: keep(marbleTex()), color: '#f2f0ea', roughness: 0.32, metalness: 0 }));
    const marbleWarm = keep(new MeshStandardMaterial({ color: '#e7e1d6', roughness: 0.45 }));
    const kiswah = keep(new MeshStandardMaterial({ map: keep(kiswahTex()), color: '#ffffff', roughness: 0.62, metalness: 0.05 }));
    const bandTex = keep(goldOrnament(1024, 96, true));
    bandTex.repeat.set(1, 1);
    const band = keep(new MeshStandardMaterial({ map: bandTex, roughness: 0.4, metalness: 0.35, emissive: '#3a2a08', emissiveIntensity: 0.25 }));
    const hidden = keep(new MeshBasicMaterial({ visible: false }));
    const door = keep(new MeshStandardMaterial({ map: keep(doorTex()), roughness: 0.45, metalness: 0.3, emissive: '#2a1c04', emissiveIntensity: 0.25 }));
    const gold = keep(new MeshStandardMaterial({ color: '#d8ad48', roughness: 0.28, metalness: 0.85 }));
    const silver = keep(new MeshStandardMaterial({ color: '#d8dce2', roughness: 0.25, metalness: 0.9 }));
    const stone = keep(new MeshStandardMaterial({ color: '#2a1e1a', roughness: 0.5 }));
    const arcadeMat = keep(new MeshStandardMaterial({ map: keep(arcadeTex()), color: '#ffffff', roughness: 0.8, emissive: '#ffcf86', emissiveIntensity: 0.32, side: 1 /* BackSide */ }));
    const minaretMat = keep(new MeshStandardMaterial({ color: '#ddd5c6', roughness: 0.7 }));
    const glowGreen = keep(new MeshBasicMaterial({ color: '#7dffb0' }));
    const glowWarm = keep(new MeshBasicMaterial({ color: '#fff0c6' }));
    const towerMat = keep(new MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.8 }));
    const clockFace = keep(new MeshBasicMaterial({ color: '#f4f8ff' }));
    return { disposables, marble, marbleWarm, kiswah, band, hidden, door, gold, silver, stone, arcadeMat, minaretMat, glowGreen, glowWarm, towerMat, clockFace };
  }, []);
  useEffect(() => () => parts.disposables.forEach((d) => d.dispose()), [parts]);

  const geo = useMemo(() => {
    const g: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (g.push(x), x);
    // Hicr-i Ismail: acik uclu yarim daire duvar (dis yuz, ic yuz, ust kapak)
    const a0 = Math.PI / 2 + 0.22;
    const len = Math.PI - 0.44;
    const outer = keep(new CylinderGeometry(HATIM_R, HATIM_R, HATIM_H, 48, 1, true, a0, len));
    const inner = keep(new CylinderGeometry(HATIM_R - 0.5, HATIM_R - 0.5, HATIM_H, 48, 1, true, a0, len));
    const cap = keep(new RingGeometry(HATIM_R - 0.5, HATIM_R, 48, 1, 0.22, Math.PI - 0.44));
    cap.rotateX(-Math.PI / 2);
    // Kusak: ust/alt yuzleri gorunmez kutu
    const bandBox = keep(new BoxGeometry(KAABA_W + 0.06, 0.95, KAABA_D + 0.06));
    return { list: g, outer, inner, cap, bandBox };
  }, []);
  useEffect(() => () => geo.list.forEach((d) => d.dispose()), [geo]);

  const bandMats: Material[] = [parts.band, parts.band, parts.hidden, parts.hidden, parts.band, parts.band];
  const minarets = useMemo(() => [0.35, 1.25, 2.2, 3.15, 4.1, 5.2].map((a) => [Math.cos(a) * 62, -Math.sin(a) * 62] as [number, number]), []);
  const bsCorner: [number, number, number] = [KAABA_W / 2 + 0.05, 1.5, KAABA_D / 2 + 0.05];

  return (
    <group>
      {/* Isiklar: yuksek projektorler (golgeli), gok/zemin ve sicak ortam */}
      <hemisphereLight args={['#dfe6ff', '#e9e2d4', 0.95 * light]} />
      <ambientLight intensity={0.22 * light} color="#fff1dc" />
      <directionalLight ref={sun} position={[26, 58, 30]} intensity={1.7 * light} color="#fff8ec" />
      <directionalLight position={[-30, 40, -24]} intensity={0.55 * light} color="#e6ecff" />

      {/* Mermer metaf ve dis zemin */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow material={parts.marble}>
        <circleGeometry args={[ARCADE_R + 2, 96]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01} material={parts.marbleWarm}>
        <ringGeometry args={[ARCADE_R + 2, 340, 64]} />
      </mesh>
      {/* Metaf siniri: hafif koyu halka */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.012}>
        <ringGeometry args={[MATAF_R - 0.25, MATAF_R, 128]} />
        <meshStandardMaterial color="#cfc8ba" roughness={0.5} />
      </mesh>

      {/* Kabe */}
      <group>
        {/* Alt kaide (Saderevan) */}
        <mesh position={[0, 0.2, 0]} material={parts.marbleWarm} receiveShadow castShadow>
          <boxGeometry args={[KAABA_W + 0.6, 0.4, KAABA_D + 0.6]} />
        </mesh>
        <mesh position={[0, KAABA_H / 2, 0]} material={parts.kiswah} castShadow receiveShadow>
          <boxGeometry args={[KAABA_W, KAABA_H, KAABA_D]} />
        </mesh>
        <mesh position={[0, KAABA_H * 0.7, 0]} geometry={geo.bandBox} material={bandMats} castShadow />
        {/* Kapi ortusu (+X yuzu, Hacerul-Esved kosesine yakin) */}
        <mesh position={[KAABA_W / 2 + 0.03, 3.9, 1.3]} rotation-y={Math.PI / 2} material={parts.door}>
          <planeGeometry args={[2.4, 3.6]} />
        </mesh>
        {/* Hacerul-Esved: gumus cerceve ve tas */}
        <group position={bsCorner} rotation-y={Math.PI / 4}>
          <mesh material={parts.silver} scale={[1, 1.3, 1]} castShadow>
            <torusGeometry args={[0.28, 0.07, 12, 32]} />
          </mesh>
          <mesh material={parts.stone} scale={[0.22, 0.3, 0.1]}>
            <sphereGeometry args={[1, 16, 12]} />
          </mesh>
        </group>
      </group>

      {/* Hicr-i Ismail */}
      <group position={[0, HATIM_H / 2, -KAABA_D / 2]}>
        <mesh geometry={geo.outer} material={parts.marbleWarm} castShadow receiveShadow />
        <mesh geometry={geo.inner} material={parts.marbleWarm} />
        <mesh geometry={geo.cap} material={parts.marble} position-y={HATIM_H / 2} />
      </group>

      {/* Makam-i Ibrahim */}
      <group position={[MAQAM.x, 0, MAQAM.z]}>
        <mesh position-y={0.18} material={parts.marbleWarm} castShadow receiveShadow>
          <cylinderGeometry args={[0.95, 1.05, 0.36, 24]} />
        </mesh>
        <mesh position-y={1.1} material={parts.gold} castShadow>
          <cylinderGeometry args={[0.62, 0.62, 1.5, 16, 1, true]} />
        </mesh>
        <mesh position-y={1.1}>
          <cylinderGeometry args={[0.58, 0.58, 1.48, 16]} />
          <meshStandardMaterial color="#cfe6ff" transparent opacity={0.35} roughness={0.05} />
        </mesh>
        <mesh position-y={1.85} material={parts.gold} castShadow>
          <sphereGeometry args={[0.64, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh position-y={2.6} material={parts.gold}>
          <coneGeometry args={[0.06, 0.3, 8]} />
        </mesh>
      </group>

      {/* Revaklar (uc kat, isikli kemerler) */}
      <mesh position-y={11} material={parts.arcadeMat}>
        <cylinderGeometry args={[ARCADE_R, ARCADE_R, 22, 128, 1, true]} />
      </mesh>
      <mesh position-y={22.4}>
        <cylinderGeometry args={[ARCADE_R + 0.2, ARCADE_R + 0.2, 0.8, 128, 1, true]} />
        <meshStandardMaterial color="#cfc6b4" side={DoubleSide} />
      </mesh>

      {/* Minareler */}
      {minarets.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position-y={42} material={parts.minaretMat}>
            <cylinderGeometry args={[1.5, 2.0, 84, 8]} />
          </mesh>
          {[52, 70].map((y) => (
            <group key={y} position-y={y}>
              <mesh material={parts.minaretMat}>
                <cylinderGeometry args={[2.6, 2.2, 1.0, 12]} />
              </mesh>
              <mesh position-y={0.6} material={parts.glowWarm}>
                <torusGeometry args={[2.5, 0.12, 6, 24]} />
              </mesh>
            </group>
          ))}
          <mesh position-y={88} material={parts.minaretMat}>
            <coneGeometry args={[1.6, 8, 8]} />
          </mesh>
          <mesh position-y={93} material={parts.glowGreen}>
            <sphereGeometry args={[0.5, 10, 8]} />
          </mesh>
        </group>
      ))}

      {/* Uzakta saat kulesi */}
      <group position={[-60, 0, 210]}>
        <mesh position-y={110} material={parts.towerMat}>
          <boxGeometry args={[34, 220, 34]} />
        </mesh>
        <mesh position-y={250} material={parts.towerMat}>
          <boxGeometry args={[22, 60, 22]} />
        </mesh>
        {[0, 1, 2, 3].map((k) => (
          <mesh key={k} position={[Math.sin((k * Math.PI) / 2) * 11.2, 250, Math.cos((k * Math.PI) / 2) * 11.2]} rotation-y={(k * Math.PI) / 2} material={parts.clockFace}>
            <circleGeometry args={[8, 40]} />
          </mesh>
        ))}
        <mesh position-y={300} material={parts.towerMat}>
          <coneGeometry args={[6, 40, 8]} />
        </mesh>
        <mesh position-y={322} material={parts.glowGreen}>
          <sphereGeometry args={[1.6, 10, 8]} />
        </mesh>
      </group>
    </group>
  );
}

/** Yalnizca kalite/isik ayari degisince yeniden cizilir */
export const KabeVenue = memo(KabeImpl);
