import { Stars } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, Color, Fog, ShaderMaterial, SpotLight, Vector3, type DirectionalLight } from 'three';
import type { QualityLevel, TimeOfDay } from '@halay/shared';

export interface AtmosphereProps {
  time: TimeOfDay;
  quality: QualityLevel;
  light: number;
  indoor?: boolean;
  /** Gece sahnelerinde ek ortam isigi (salon, festival) */
  nightBoost?: number;
  shadowExtent?: number;
  /** Kapali mekan isik tonu */
  tint?: { sky: string; ground: string; fog: string };
}

const PRESETS = {
  day: {
    hemiSky: '#cfe4ff',
    hemiGround: '#8a6f4e',
    hemi: 1.15,
    sun: '#fff1db',
    sunI: 2.7,
    sunPos: [14, 22, 10] as [number, number, number],
    fog: '#cfe2f2',
    fogNear: 50,
    fogFar: 170,
    exposure: 1.0,
  },
  sunset: {
    hemiSky: '#ffd2a8',
    hemiGround: '#5b4434',
    hemi: 0.85,
    sun: '#ffb06a',
    sunI: 2.4,
    // Gun batimi isigi sol onden: yuzler sicak isikla aydinlanir (gokyuzu parlamasi arkada kalir)
    sunPos: [-17, 7.5, 9] as [number, number, number],
    fog: '#e3a982',
    fogNear: 35,
    fogFar: 130,
    exposure: 1.05,
  },
  night: {
    hemiSky: '#5a6aa0',
    hemiGround: '#2b2118',
    hemi: 0.45,
    sun: '#a9bcff',
    sunI: 0.55,
    sunPos: [10, 18, 12] as [number, number, number],
    fog: '#0b1124',
    fogNear: 28,
    fogFar: 110,
    exposure: 1.15,
  },
};

const SHADOW_SIZE: Record<QualityLevel, number> = { ultra: 4096, high: 2048, medium: 1024, low: 0 };

/** Gunduz / gun batimi icin gradyan gokyuzu + gunes parlamasi */
function GradientSky({ time }: { time: 'day' | 'sunset' }) {
  const mat = useMemo(() => {
    const day = time === 'day';
    return new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new Color(day ? '#2f7fd8' : '#3a4a8c') },
        mid: { value: new Color(day ? '#8cc2f0' : '#e78a6a') },
        horizon: { value: new Color(day ? '#dcecf8' : '#ffc27a') },
        sunDir: { value: (day ? new Vector3(0.35, 0.55, -0.75) : new Vector3(-0.45, 0.06, -0.9)).normalize() },
        sunColor: { value: new Color(day ? '#fff6e0' : '#ffd08a') },
        sunSize: { value: day ? 0.9985 : 0.997 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunSize;
        varying vec3 vDir;
        void main(){
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 c = h < 0.0 ? horizon : (h < 0.25 ? mix(horizon, mid, h / 0.25) : mix(mid, top, clamp((h - 0.25) / 0.6, 0.0, 1.0)));
          float d = dot(normalize(vDir), sunDir);
          c += sunColor * pow(max(d, 0.0), 64.0) * 0.55;
          c += sunColor * pow(max(d, 0.0), 6.0) * 0.18;
          c = mix(c, sunColor * 1.6, smoothstep(sunSize, sunSize + 0.0008, d));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
  }, [time]);
  return (
    <mesh material={mat} scale={400} renderOrder={-1}>
      <sphereGeometry args={[1, 48, 24]} />
    </mesh>
  );
}

function NightSky() {
  const mat = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: { top: { value: new Color('#05081a') }, bottom: { value: new Color('#1c2550') } },
        vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6+0.15,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h), 1.0); }`,
      }),
    [],
  );
  return (
    <group>
      <mesh material={mat} scale={300}>
        <sphereGeometry args={[1, 32, 16]} />
      </mesh>
      <Stars radius={180} depth={40} count={2500} factor={5} saturation={0.2} fade speed={0.4} />
      <mesh position={[-60, 55, -120]}>
        <sphereGeometry args={[4, 24, 16]} />
        <meshBasicMaterial color="#f4f1e0" toneMapped={false} />
      </mesh>
    </group>
  );
}

/**
 * Gece ve salon sahnelerinde dans alanini aydinlatan sahne isiklari.
 * Golge dusurmez (performans); yuzlerin ve kiyafetlerin okunabilir olmasi icin.
 */
function StageLights({ light }: { light: number }) {
  const lights = useMemo(() => {
    const mk = (pos: [number, number, number], color: string, intensity: number) => {
      const s = new SpotLight(color, intensity * light, 0, 0.62, 0.65, 0);
      s.position.set(...pos);
      s.target.position.set(0, 0, -4);
      return s;
    };
    return [mk([0, 16, 14], '#fff1dc', 2.2), mk([-14, 12, 2], '#ffd2a8', 1.0), mk([14, 12, 2], '#d8dcff', 1.0)];
  }, [light]);
  return (
    <>
      {lights.map((l, i) => (
        <group key={i}>
          <primitive object={l} />
          <primitive object={l.target} />
        </group>
      ))}
    </>
  );
}

/** Gokyuzu, sis, gunes/ay isigi ve golge ayarlari */
export function Atmosphere({ time, quality, light, indoor = false, nightBoost = 0, shadowExtent = 18, tint }: AtmosphereProps) {
  const p = PRESETS[time];
  const { scene, gl } = useThree();
  const sunRef = useRef<DirectionalLight>(null);
  const shadow = SHADOW_SIZE[quality];

  useEffect(() => {
    const fogColor = indoor ? (tint?.fog ?? '#0a0a12') : p.fog;
    scene.fog = new Fog(fogColor, indoor ? 30 : p.fogNear, indoor ? 90 : p.fogFar);
    scene.background = new Color(fogColor);
    gl.toneMappingExposure = indoor ? 1.1 : p.exposure;
    return () => {
      scene.fog = null;
    };
  }, [scene, gl, p, indoor, tint?.fog]);

  useEffect(() => {
    const s = sunRef.current;
    if (!s) return;
    s.shadow.mapSize.set(shadow || 512, shadow || 512);
    s.shadow.map?.dispose();
    (s.shadow as unknown as { map: null }).map = null;
    const e = shadowExtent;
    Object.assign(s.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 80 });
    s.shadow.camera.updateProjectionMatrix();
    s.shadow.bias = -0.0003;
    s.shadow.normalBias = 0.02;
  }, [shadow, shadowExtent]);

  const sunPos: [number, number, number] = indoor ? [4, 20, 8] : p.sunPos;
  return (
    <>
      {!indoor && time !== 'night' && <GradientSky time={time} />}
      {!indoor && time === 'night' && <NightSky />}
      <hemisphereLight args={[indoor ? (tint?.sky ?? '#6b5a8a') : p.hemiSky, indoor ? (tint?.ground ?? '#2a1a14') : p.hemiGround, (indoor ? 0.6 : p.hemi + nightBoost) * light]} />
      <directionalLight
        ref={sunRef}
        position={sunPos}
        intensity={(indoor ? 1.2 : p.sunI) * light}
        color={indoor ? '#ffe2c4' : p.sun}
        castShadow={shadow > 0}
      />
      {(time === 'night' || indoor) && <ambientLight intensity={0.18 * light} color="#8a7aff" />}
      {(time === 'night' || indoor) && <StageLights light={light} />}
    </>
  );
}
