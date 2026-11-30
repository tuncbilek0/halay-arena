import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import type { FxEvent, QualityLevel } from '@halay/shared';
import { audio } from '../../audio/engine';
import { onFx, useOverlay } from '../../overlay/store';
import { usePerfReporter } from '../perf';
import { RamySystem } from './system';

const DPR: Record<QualityLevel, number> = { low: 0.65, medium: 0.85, high: 1, ultra: 1.5 };

function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / Math.max(1e-4, tau));
}

/**
 * Taslama kamerasi: uc cemreyi capraz gosteren yuksek plan, yavas salinim. Yakin planda kisinin
 * arkasindan (havuzdan uzak taraftan) duvara bakar.
 */
class RamyCamera {
  private readonly pos = new Vector3(-30, 20, 34);
  private readonly look = new Vector3(0, 1, 0);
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
      const side = Math.sign(target.z) || 1;
      wantPos.set(target.x - 2.2, portrait ? 3.6 : 3.0, target.z + side * (portrait ? 6 : 5));
      wantLook.set(target.x + 0.6, 1.8, target.z * 0.25);
      tau = 0.9 * this.smoothing;
    } else {
      const sway = Math.sin(this.t * 0.05) * 8;
      if (portrait) {
        // Dikey: kopru boyunca bakis, uc cemre derinlikte sirayla
        wantPos.set(-52 + sway * 0.3, 15, 15 + sway * 0.4);
        wantLook.set(8, -1, -1);
      } else {
        wantPos.set(-32 + sway, 21, 32);
        wantLook.set(3 + sway * 0.3, 1, -2);
      }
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

/** Seytan taslama modunun 3B sahnesi (mekan: RamyVenue) */
export function RamyStage({ quality, onFps, portrait, report }: { quality: QualityLevel; onFps: (fps: number) => void; portrait: boolean; report: boolean }) {
  const sys = useMemo(() => new RamySystem(), []);
  const cam = useMemo(() => new RamyCamera(), []);
  const { camera, gl, setDpr, scene } = useThree();
  const portraitRef = useRef(portrait);
  portraitRef.current = portrait;
  const perf = usePerfReporter(onFps, report, quality, () => sys.count);

  useEffect(() => {
    (window as unknown as { __ramy: unknown }).__ramy = { sys, cam, gl, scene, camera, getState: () => useOverlay.getState() };
    // Katilimcinin tasi duvara carpinca hafif tik sesi (kalabaligin taslari sessiz)
    sys.pebbles.onHit = (_p, loud) => {
      if (loud) audio.sfxPebble();
    };
    return () => sys.dispose();
  }, [sys, cam, gl, scene, camera]);

  useEffect(() => {
    setDpr(Math.min(DPR[quality], window.devicePixelRatio || 1));
    gl.shadowMap.enabled = quality !== 'low';
  }, [quality, setDpr, gl]);

  const applySettings = () => {
    const st = useOverlay.getState();
    const r = st.settings.ramy;
    sys.settings = {
      jamarat: r.jamarat,
      pebbles: r.pebbles,
      throwSec: r.throwSec,
      crowd: r.crowd,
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
        // Ilk cemreye vardiginda (yuruyus ~14 sn) yakin plan
        shot(e.userId, 7, 14, 13000);
      } else if (e.kind === 'gift') {
        audio.sfxChime(1.5);
        shot(e.userId, 5, 9);
      } else if (e.kind === 'ramy' && e.event === 'complete') {
        audio.sfxChime(0.75);
        sys.markDone(e.userId);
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
