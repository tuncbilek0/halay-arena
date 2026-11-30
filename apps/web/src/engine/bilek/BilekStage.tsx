import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import type { FxEvent, HalatTeamId, QualityLevel } from '@halay/shared';
import { audio } from '../../audio/engine';
import { onFx, useOverlay } from '../../overlay/store';
import { beatClock } from '../clock';
import { EffectsSystem } from '../fx/effects';
import { usePerfReporter } from '../perf';
import { BilekSystem } from './system';

const DPR: Record<QualityLevel, number> = { low: 0.65, medium: 0.85, high: 1, ultra: 1.5 };
const FX_QUALITY: Record<QualityLevel, number> = { low: 0.35, medium: 0.6, high: 1, ultra: 1.2 };
const PORTRAIT_FOV = 52;
const BASE_FOV = 46;

function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / Math.max(1e-4, tau));
}

function giftTier(coins: number): 'small' | 'medium' | 'large' | 'huge' {
  return coins >= 1000 ? 'huge' : coins >= 100 ? 'large' : coins >= 10 ? 'medium' : 'small';
}

/**
 * Masa kamerasi: onden-yukaridan, iki pehlivan solda ve sagda, kenetli eller ortada. Ustunluk degisince hafifce
 * one gecen tarafa kayar; hediye / buyuk hediye / tur sonunda kisa yakin plan, sarsinti.
 */
class BilekCamera {
  private readonly pos = new Vector3(0, 2, 3.4);
  private readonly look = new Vector3(0, 1.1, 0);
  private init = false;
  private t = 0;
  private shake = 0;
  private shot: { at: () => Vector3; until: number; dist: number } | null = null;
  smoothing = 1;

  closeup(at: () => Vector3, seconds: number, dist = 1.6): void {
    this.shot = { at, until: performance.now() / 1000 + seconds, dist };
  }

  addShake(v: number): void {
    this.shake = Math.min(1, this.shake + v);
  }

  update(dt: number, cam: PerspectiveCamera, portrait: boolean, grip: Vector3): void {
    this.t += dt;
    const now = performance.now() / 1000;
    const sway = Math.sin(this.t * 0.11);
    const wantPos = new Vector3();
    const wantLook = new Vector3();
    let tau = 0.9 * this.smoothing;
    const target = this.shot && now < this.shot.until ? this.shot.at() : null;
    if (!target) this.shot = null;
    if (target && this.shot) {
      // Yakin plan: kisinin onunden, masa arkada
      const d = this.shot.dist;
      wantPos.set(target.x * 0.6, target.y + 1.55, target.z + d + 0.6);
      wantLook.set(target.x, target.y + 1.25, target.z);
      tau = 0.6 * this.smoothing;
    } else if (portrait) {
      wantPos.set(grip.x * 0.25 + sway * 0.25, 2.5, 5.1);
      wantLook.set(grip.x * 0.3, 1.0, 0);
    } else {
      wantPos.set(grip.x * 0.35 + sway * 0.4, 2.15, 3.9);
      wantLook.set(grip.x * 0.4, 1.12, -0.1);
    }
    if (!this.init) {
      this.init = true;
      this.pos.copy(wantPos);
      this.look.copy(wantLook);
    }
    this.pos.lerp(wantPos, damp(dt, tau));
    this.look.lerp(wantLook, damp(dt, tau * 0.8));
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const k = this.shake * this.shake * 0.06;
    cam.position.set(this.pos.x + Math.sin(this.t * 41) * k, this.pos.y + Math.sin(this.t * 37 + 1) * k, this.pos.z);
    cam.lookAt(this.look);
    const fov = portrait ? PORTRAIT_FOV : BASE_FOV;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}

/** Bilek guresi modunun 3B sahnesi (mekan World tarafinda ortak; durum halat motorundan) */
export function BilekStage({ quality, onFps, portrait, report }: { quality: QualityLevel; onFps: (fps: number) => void; portrait: boolean; report: boolean }) {
  const sys = useMemo(() => new BilekSystem(), []);
  const fx = useMemo(() => new EffectsSystem(), []);
  const cam = useMemo(() => new BilekCamera(), []);
  const { camera, gl, setDpr, scene } = useThree();
  const portraitRef = useRef(portrait);
  portraitRef.current = portrait;
  const perf = usePerfReporter(onFps, report, quality, () => sys.count);

  useEffect(() => {
    (window as unknown as { __bilek: unknown }).__bilek = { sys, fx, cam, gl, scene, camera, getState: () => useOverlay.getState() };
    return () => {
      sys.dispose();
      const c = camera as PerspectiveCamera;
      c.fov = BASE_FOV;
      c.updateProjectionMatrix();
    };
  }, [sys, fx, cam, gl, scene, camera]);

  useEffect(() => {
    setDpr(Math.min(DPR[quality], window.devicePixelRatio || 1));
    fx.quality = FX_QUALITY[quality];
    gl.shadowMap.enabled = quality !== 'low';
  }, [quality, setDpr, fx, gl]);

  const applySettings = () => {
    const st = useOverlay.getState();
    const sc = st.settings.scene;
    sys.settings = {
      showTags: sc.showNameTags,
      tagScale: sc.nameTagScale * (portraitRef.current ? 1.15 : 1),
      portrait: portraitRef.current,
      supporters: Math.min(6, Math.max(2, st.settings.halat.visiblePerTeam)),
    };
  };

  useEffect(() => {
    const apply = () => {
      const o = useOverlay.getState();
      applySettings();
      if (o.halat) sys.sync(o.halat);
    };
    apply();
    return useOverlay.subscribe((s, prev) => {
      if (s.halat !== prev.halat || s.settings.halat !== prev.settings.halat) apply();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sys]);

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
    const shot = (at: () => Vector3, seconds: number, gap: number, dist?: number) => {
      const now = performance.now() / 1000;
      if (now - lastShot < gap) return;
      lastShot = now;
      cam.closeup(at, seconds, dist);
    };
    const off = onFx((e: FxEvent) => {
      if (e.kind !== 'halat') return;
      switch (e.event) {
        case 'join':
          audio.sfxJoin();
          if (e.team) sys.cheer(e.team, 1.2);
          break;
        case 'gift': {
          const coins = e.value ?? 0;
          audio.sfxGift(giftTier(coins));
          if (e.userId) {
            sys.markGift(e.userId);
            const p = sys.memberPosition(e.userId);
            if (p) fx.sparkleAt(p.setY(1.9), coins >= 10 ? 14 : 6);
          }
          if (e.team) sys.cheer(e.team, 2);
          break;
        }
        case 'surge': {
          const coins = e.value ?? 0;
          audio.sfxGift(giftTier(coins));
          audio.sfxWhoosh();
          audio.sfxBoom(0.1);
          cam.addShake(0.7);
          if (e.team) {
            const team: HalatTeamId = e.team;
            sys.cheer(team, 3);
            fx.sparkleAt(sys.gripWorld(), 24);
            lastShot = -Infinity;
            shot(() => sys.wrestlerPosition(team), 2.8, 0, 1.5);
          }
          if (e.userId) sys.markGift(e.userId);
          break;
        }
        case 'round_start':
          audio.sfxFanfare();
          break;
        case 'round_end':
          audio.sfxFanfare();
          cam.addShake(0.5);
          if (e.team) {
            const team: HalatTeamId = e.team;
            sys.cheer(team, 6);
            later(350, () => {
              const c = sys.wrestlerPosition(team).setY(2.2);
              fx.confettiBurst(c, 1.6);
              fx.fireworksShow(c.clone().setY(3.2), 2.2, 4);
              for (let i = 0; i < 4; i++) audio.sfxBoom(0.5 + i * 0.4);
            });
            lastShot = -Infinity;
            shot(() => sys.wrestlerPosition(team), 5, 0, 1.7);
          }
          break;
        case 'lead':
          audio.sfxWhoosh();
          if (e.team) sys.cheer(e.team, 1.5);
          break;
      }
    });
    return () => {
      off();
      for (const t of timers) clearTimeout(t);
    };
  }, [sys, fx, cam]);

  const center = useMemo(() => new Vector3(0, 1.2, 0), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.066);
    const st = useOverlay.getState();
    const sc = st.settings.scene;
    if (!audio.usingFile) beatClock.setBpm(sc.tempoBpm);
    audio.style = sc.danceStyle;
    audio.drumSolo = false;
    audio.spoons = false;
    audio.zurnaSolo = false;
    applySettings();
    sys.update(dt, camera);
    fx.update(dt, camera.position, center);
    cam.smoothing = sc.cameraSmoothing;
    cam.update(dt, camera as PerspectiveCamera, portrait, sys.gripWorld());
    perf(rawDt);
  });

  return (
    <>
      <primitive object={sys.group} />
      <primitive object={fx.group} />
    </>
  );
}
