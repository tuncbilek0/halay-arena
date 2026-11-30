import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import type { FxEvent, QualityLevel } from '@halay/shared';
import { audio } from '../../audio/engine';
import { onFx, useOverlay } from '../../overlay/store';
import { usePerfReporter } from '../perf';
import { TavafSystem } from './system';

const DPR: Record<QualityLevel, number> = { low: 0.65, medium: 0.85, high: 1, ultra: 1.5 };

function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / Math.max(1e-4, tau));
}

/**
 * Tavaf kamerasi: Kabe'nin etrafinda yukaridan yavas donus (ust kattan bakis). Yeni gelen, hediye gonderen
 * ve tavafini tamamlayan icin birkac saniye yakin plan: kisi on planda, arkada Kabe.
 */
class TavafCamera {
  private readonly pos = new Vector3(0, 26, 42);
  private readonly look = new Vector3(0, 4, 0);
  private t = 0;
  private init = false;
  private shot: { follow: () => Vector3 | null; until: number } | null = null;
  smoothing = 1;

  follow(fn: () => Vector3 | null, seconds: number): void {
    this.shot = { follow: fn, until: performance.now() / 1000 + seconds };
  }

  update(dt: number, cam: PerspectiveCamera, portrait: boolean): void {
    this.t += dt;
    const now = performance.now() / 1000;
    let target: Vector3 | null = null;
    if (this.shot) {
      target = now < this.shot.until ? this.shot.follow() : null;
      if (!target) this.shot = null;
    }
    const wantPos = new Vector3();
    const wantLook = new Vector3();
    let tau = 1.6 * this.smoothing;
    if (target) {
      // Kisinin disinda ve biraz yukarida; Kabe arka planda
      const out = new Vector3(target.x, 0, target.z).normalize();
      const side = new Vector3(-out.z, 0, out.x);
      wantPos.copy(target).addScaledVector(out, portrait ? 7 : 6).addScaledVector(side, -1.2).setY(portrait ? 4.2 : 3.4);
      wantLook.copy(target).setY(1.5).addScaledVector(out, -0.8);
      tau = 0.9 * this.smoothing;
    } else {
      // Yavas donus: 5 dakikada bir tur
      const az = this.t * ((Math.PI * 2) / 300) + 0.6;
      // Dikeyde ust kisim arayuze ayrildigi icin Kabe ekranin alt-ortasinda
      const R = portrait ? 44 : 34;
      wantPos.set(Math.sin(az) * R, portrait ? 27 : 19, Math.cos(az) * R);
      wantLook.set(0, portrait ? 6 : 5, 0);
    }
    if (!this.init) {
      this.init = true;
      this.pos.copy(wantPos);
      this.look.copy(wantLook);
    }
    this.pos.lerp(wantPos, damp(dt, tau));
    this.look.lerp(wantLook, damp(dt, tau * 0.8));
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
  }
}

/** Kabe tavafi modunun 3B sahnesi (mekan: KabeVenue) */
export function TavafStage({ quality, onFps, portrait, report }: { quality: QualityLevel; onFps: (fps: number) => void; portrait: boolean; report: boolean }) {
  const sys = useMemo(() => new TavafSystem(), []);
  const cam = useMemo(() => new TavafCamera(), []);
  const { camera, gl, setDpr, scene } = useThree();
  const portraitRef = useRef(portrait);
  portraitRef.current = portrait;
  const perf = usePerfReporter(onFps, report, quality, () => sys.count);

  useEffect(() => {
    (window as unknown as { __tavaf: unknown }).__tavaf = { sys, cam, gl, scene, camera, getState: () => useOverlay.getState() };
    return () => sys.dispose();
  }, [sys, cam, gl, scene, camera]);

  useEffect(() => {
    setDpr(Math.min(DPR[quality], window.devicePixelRatio || 1));
    gl.shadowMap.enabled = quality !== 'low';
  }, [quality, setDpr, gl]);

  // Ayarlar ilk kurulumdan once (ilk durum yerinde baslasin)
  const applySettings = () => {
    const st = useOverlay.getState();
    const t = st.settings.tavaf;
    sys.settings = {
      lapSec: t.lapSec,
      laps: t.laps,
      crowd: t.crowd,
      showTags: st.settings.scene.showNameTags,
      tagScale: st.settings.scene.nameTagScale * (portraitRef.current ? 1.15 : 1),
      portrait: portraitRef.current,
    };
  };

  useEffect(() => {
    const apply = () => {
      const o = useOverlay.getState();
      if (!o.hasState) return;
      applySettings();
      sys.sync(o.state);
    };
    apply();
    return useOverlay.subscribe((s, prev) => {
      if (s.state !== prev.state && s.hasState) apply();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sys]);

  // Olaylar: sakin ses, kisa yakin plan (sik degil)
  useEffect(() => {
    let lastShot = -Infinity;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const shot = (userId: string, seconds: number, gap: number, delay = 0) => {
      const t = setTimeout(() => {
        timers.delete(t);
        const now = performance.now() / 1000;
        if (now - lastShot < gap || !sys.walkerPosition(userId)) return;
        lastShot = now;
        cam.follow(() => sys.walkerPosition(userId), seconds);
      }, delay);
      timers.add(t);
    };
    const off = onFx((e: FxEvent) => {
      if (e.kind === 'join') {
        audio.sfxChime(1);
        shot(e.userId, 6, 14, 2500);
      } else if (e.kind === 'gift') {
        audio.sfxChime(1.5);
        shot(e.userId, 5, 9);
      } else if (e.kind === 'tavaf' && e.event === 'complete') {
        audio.sfxChime(0.75);
        sys.markDone(e.userId);
        shot(e.userId, 6, 0);
      }
    });
    return () => {
      off();
      for (const t of timers) clearTimeout(t);
    };
  }, [sys, cam]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.066);
    applySettings();
    sys.update(dt, camera);
    cam.smoothing = useOverlay.getState().settings.scene.cameraSmoothing;
    cam.update(dt, camera as PerspectiveCamera, portrait);
    perf(rawDt);
  });

  return <primitive object={sys.group} />;
}
