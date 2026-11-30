import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import type { FxEvent, QualityLevel } from '@halay/shared';
import { audio } from '../../audio/engine';
import { onFx, useOverlay } from '../../overlay/store';
import { beatClock } from '../clock';
import { EffectsSystem } from '../fx/effects';
import { usePerfReporter } from '../perf';
import { HalatCamera } from './camera';
import { HalatSystem } from './system';

const DPR: Record<QualityLevel, number> = { low: 0.65, medium: 0.85, high: 1, ultra: 1.5 };
const FX_QUALITY: Record<QualityLevel, number> = { low: 0.35, medium: 0.6, high: 1, ultra: 1.2 };

function giftTier(coins: number): 'small' | 'medium' | 'large' | 'huge' {
  return coins >= 1000 ? 'huge' : coins >= 100 ? 'large' : coins >= 10 ? 'medium' : 'small';
}

/** Halat cekme modunun 3B sahnesi (mekan World tarafinda ortaktir) */
export function HalatStage({ quality, onFps, portrait, report }: { quality: QualityLevel; onFps: (fps: number) => void; portrait: boolean; report: boolean }) {
  const sys = useMemo(() => new HalatSystem(), []);
  const fx = useMemo(() => new EffectsSystem(), []);
  const cam = useMemo(() => new HalatCamera(), []);
  const { camera, gl, setDpr, scene } = useThree();
  const portraitRef = useRef(portrait);
  portraitRef.current = portrait;
  const perf = usePerfReporter(onFps, report, quality, () => sys.count);

  useEffect(() => {
    (window as unknown as { __halat: unknown }).__halat = { sys, fx, cam, gl, scene, camera, beatClock, getState: () => useOverlay.getState() };
    return () => sys.dispose();
  }, [sys, fx, cam, gl, scene, camera]);

  useEffect(() => {
    setDpr(Math.min(DPR[quality], window.devicePixelRatio || 1));
    fx.quality = FX_QUALITY[quality];
    gl.shadowMap.enabled = quality !== 'low';
  }, [quality, setDpr, fx, gl]);

  // Sunucu durumu -> sahne
  useEffect(() => {
    const apply = () => {
      const o = useOverlay.getState();
      sys.settings.visiblePerTeam = o.settings.halat.visiblePerTeam;
      if (o.halat) sys.sync(o.halat);
    };
    apply();
    return useOverlay.subscribe((s, prev) => {
      if (s.halat !== prev.halat || s.settings.halat !== prev.settings.halat) apply();
    });
  }, [sys]);

  // Anlik olaylar -> ses, efekt, kamera
  useEffect(() => {
    let lastShot = -Infinity;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, fn: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    const closeup = (userId: string, seconds: number, minGap: number) => {
      const now = performance.now() / 1000;
      if (now - lastShot < minGap || !sys.pullerPosition(userId)) return;
      lastShot = now;
      cam.event('closeup', () => sys.pullerPosition(userId), seconds, portraitRef.current ? 3.6 : 7);
    };
    const off = onFx((e: FxEvent) => {
      if (e.kind !== 'halat') return;
      switch (e.event) {
        case 'join':
          audio.sfxJoin();
          // Yeni gelen yuruyup yerine gecince kisa yakin plan (sik degil)
          if (e.userId) {
            const id = e.userId;
            later(1600, () => closeup(id, 3, 10));
          }
          break;
        case 'gift': {
          const coins = e.value ?? 0;
          audio.sfxGift(giftTier(coins));
          if (e.userId) {
            sys.markGift(e.userId);
            const p = sys.pullerPosition(e.userId);
            if (p) fx.sparkleAt(p.setY(1.6), coins >= 10 ? 14 : 6);
            if (coins >= 20) closeup(e.userId, 3, 7);
          }
          break;
        }
        case 'surge': {
          const coins = e.value ?? 0;
          audio.sfxGift(giftTier(coins));
          audio.sfxWhoosh();
          audio.sfxBoom(0.15);
          cam.addShake(0.4);
          if (e.team) fx.confettiBurst(sys.teamFront(e.team), 1.8);
          if (e.userId) {
            sys.markGift(e.userId);
            lastShot = -Infinity;
            closeup(e.userId, 3.5, 0);
          }
          break;
        }
        case 'round_start':
          audio.sfxFanfare();
          cam.startWide(1.45);
          break;
        case 'round_end': {
          audio.sfxFanfare();
          if (e.team) {
            const c = sys.teamFront(e.team);
            later(400, () => {
              fx.confettiBurst(c, 2.6);
              fx.fireworksShow(c, 3, 6);
              for (let i = 0; i < 6; i++) audio.sfxBoom(0.6 + i * 0.4);
            });
            cam.event('win', () => sys.teamFront(e.team!), 7.5, portraitRef.current ? 5.4 : 10.5);
          }
          break;
        }
        case 'lead':
          audio.sfxWhoosh();
          break;
      }
    });
    return () => {
      off();
      for (const t of timers) clearTimeout(t);
    };
  }, [sys, fx, cam]);

  const center = useMemo(() => new Vector3(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.066);
    const st = useOverlay.getState();
    const sc = st.settings.scene;
    if (!audio.usingFile) beatClock.setBpm(sc.tempoBpm);
    audio.style = sc.danceStyle;
    audio.drumSolo = false;
    audio.spoons = false;
    audio.zurnaSolo = false;
    sys.settings = {
      showTags: sc.showNameTags,
      tagScale: sc.nameTagScale * (portrait ? 1.15 : 1),
      portrait,
      visiblePerTeam: st.settings.halat.visiblePerTeam,
    };
    sys.update(dt, beatClock.beat(), camera as PerspectiveCamera);
    center.copy(sys.focus().center);
    fx.update(dt, camera.position, center);
    cam.smoothing = sc.cameraSmoothing;
    cam.update(dt, camera as PerspectiveCamera, sys.ropeX, portrait);
    perf(rawDt);
  });

  return (
    <>
      <primitive object={sys.group} />
      <primitive object={fx.group} />
    </>
  );
}
