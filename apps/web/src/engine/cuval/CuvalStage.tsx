import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Vector3, type PerspectiveCamera } from 'three';
import type { CuvalSnapshot, FxEvent, QualityLevel } from '@halay/shared';
import { audio } from '../../audio/engine';
import { onFx, useOverlay } from '../../overlay/store';
import { beatClock } from '../clock';
import { EffectsSystem } from '../fx/effects';
import { usePerfReporter } from '../perf';
import { halfWidth, LANE_W, LANE_W_PORTRAIT, podiumPos } from './layout';
import { CuvalSystem } from './system';

const DPR: Record<QualityLevel, number> = { low: 0.65, medium: 0.85, high: 1, ultra: 1.5 };
const FX_QUALITY: Record<QualityLevel, number> = { low: 0.35, medium: 0.6, high: 1, ultra: 1.2 };
const CROWD: Record<QualityLevel, number> = { low: 14, medium: 24, high: 34, ultra: 44 };
/** Dikeyde genis aci: tum kulvarlar arkadan kadraja sigsin */
const PORTRAIT_FOV = 56;
const BASE_FOV = 46;

function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / Math.max(1e-4, tau));
}

function giftTier(coins: number): 'small' | 'medium' | 'large' | 'huge' {
  return coins >= 1000 ? 'huge' : coins >= 100 ? 'large' : coins >= 10 ? 'medium' : 'small';
}

/**
 * Yaris kamerasi.
 * Yatay: pistin yanindan, onde gidenlerle sonuncuyu birlikte gosterecek uzaklikta takip.
 * Dikey: baslangicin arkasindan pist boyunca (tum kulvarlar yan yana, bitis takı ileride).
 * Lobi / geri sayim: baslangic cizgisi; bitiste: kursu. Olaylarda kisa yakin plan.
 */
class CuvalCamera {
  private readonly pos = new Vector3(-8, 5, 14);
  private readonly look = new Vector3(2, 0.6, 0);
  private init = false;
  private t = 0;
  private shot: { follow: () => Vector3 | null; until: number } | null = null;
  /** Takip edilen kisinin hizi (kamera gecikmesini onden karsilamak icin) */
  private readonly vel = new Vector3();
  private readonly lastTarget = new Vector3();
  private hasLast = false;
  smoothing = 1;

  follow(fn: () => Vector3 | null, seconds: number): void {
    this.shot = { follow: fn, until: performance.now() / 1000 + seconds };
    this.hasLast = false;
    this.vel.set(0, 0, 0);
  }

  cancelShot(): void {
    this.shot = null;
  }

  update(
    dt: number,
    cam: PerspectiveCamera,
    portrait: boolean,
    snap: CuvalSnapshot | null,
    f: { lead: number; last: number; mean: number },
    cut: boolean,
  ): void {
    this.t += dt;
    const now = performance.now() / 1000;
    const trackM = snap?.trackM ?? 30;
    const lanes = snap?.lanes ?? 6;
    const hw = halfWidth(lanes, portrait ? LANE_W_PORTRAIT : LANE_W);
    const status = snap?.status ?? 'waiting';
    const wantPos = new Vector3();
    const wantLook = new Vector3();
    let tau = 1.1 * this.smoothing;
    let target: Vector3 | null = null;
    if (this.shot) {
      target = now < this.shot.until ? this.shot.follow() : null;
      if (!target) this.shot = null;
    }
    if (target) {
      // Hiz tahmini: kamera hedefin gerisinde kalmasin (kisi kadrajin ortasinda dursun)
      if (this.hasLast && dt > 0) this.vel.lerp(new Vector3().subVectors(target, this.lastTarget).divideScalar(dt), damp(dt, 0.25));
      this.lastTarget.copy(target);
      this.hasLast = true;
      target = target.clone().addScaledVector(this.vel, 0.4 * this.smoothing);
    }
    const sway = Math.sin(this.t * 0.07);
    if (target) {
      // Yakin plan: kisinin arkasindan-yanindan (hizli giderken kadrajdan kacmaz)
      if (portrait) {
        // Kisi ekranin ~%58'inde (ustte tablo, altta yorumlar)
        wantPos.set(target.x - 4.5, target.y + 3.2, target.z + 0.9);
        wantLook.set(target.x + 1.5, target.y + 1.0, target.z);
      } else {
        wantPos.set(target.x - 1.1, target.y + 2.2, target.z + 5.4);
        wantLook.set(target.x + 1.3, target.y + 0.95, target.z - 0.2);
      }
      tau = 0.4 * this.smoothing;
    } else if (status === 'finished') {
      const p = podiumPos(trackM, lanes, portrait ? LANE_W_PORTRAIT : LANE_W);
      if (portrait) {
        wantPos.set(p.x - 0.8 + sway * 0.4, 4.0, p.z + 10.5);
        wantLook.set(p.x + 0.2, 1.45, p.z);
      } else {
        wantPos.set(p.x - 2.2 + sway * 0.6, 3.0, p.z + 8.8);
        wantLook.set(p.x - 0.3, 1.85, p.z + 0.5);
      }
    } else if (portrait) {
      // Arkadan takip: onde giden ekranin ortasinda, arkadakiler altta (ustte tablo, altta yorumlar var)
      if (status === 'running') {
        const L = Math.min(Math.max(f.lead, -1), trackM + 2);
        wantPos.set(L - 10, 6, sway * 0.4);
        wantLook.set(L + 1.5, 0.6, 0);
      } else {
        // Lobi: baslangicin onunden, yariscilarin yuzleri gorunur
        wantPos.set(9 + sway * 0.3, 5.2, sway * 0.5);
        wantLook.set(-1, 0.7, 0);
      }
    } else if (status === 'running') {
      // Yandan takip: onde gidenler ve sonuncu birlikte (cok acilirsa one oncelik)
      // Yandan takip: onde gidenler ve sonuncu birlikte; cok acilirsa one oncelik
      const spread = Math.max(3, Math.min(f.lead - f.last, 18));
      const center = Math.max(f.lead - spread * 0.5, 1.5);
      const cx = Math.min(center, trackM - 2);
      const dist = Math.min(15, 5.5 + spread * 0.5);
      wantPos.set(cx - 1.5 + sway * 0.6, 2.6 + dist * 0.17, hw + dist);
      wantLook.set(cx + 0.8, 0.85, -hw * 0.35);
    } else {
      // Lobi / geri sayim / bekleme: baslangic cizgisinin onunden, yariscilarin yuzleri gorunur
      wantPos.set(5.2 + sway * 0.4, 2.5, hw + 4.4);
      wantLook.set(-0.6, 0.95, -hw * 0.3);
    }
    if (!this.init || cut) {
      this.init = true;
      this.pos.copy(wantPos);
      this.look.copy(wantLook);
    }
    this.pos.lerp(wantPos, damp(dt, tau));
    this.look.lerp(wantLook, damp(dt, tau * 0.8));
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    const fov = portrait ? PORTRAIT_FOV : BASE_FOV;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}

/** Cuval yarisi modunun 3B sahnesi (mekan: CuvalVenue) */
export function CuvalStage({ quality, onFps, portrait, report }: { quality: QualityLevel; onFps: (fps: number) => void; portrait: boolean; report: boolean }) {
  const sys = useMemo(() => new CuvalSystem(), []);
  const fx = useMemo(() => new EffectsSystem(), []);
  const cam = useMemo(() => new CuvalCamera(), []);
  const { camera, gl, setDpr, scene } = useThree();
  const portraitRef = useRef(portrait);
  portraitRef.current = portrait;
  const perf = usePerfReporter(onFps, report, quality, () => sys.count);

  useEffect(() => {
    (window as unknown as { __cuval: unknown }).__cuval = { sys, cam, fx, gl, scene, camera, getState: () => useOverlay.getState() };
    let lastHop = 0;
    sys.onHop = (_id, strength) => {
      // Yere inis sesi: yalnizca guclu ziplamalarda ve seyrek (kalabalik gurultu olmasin)
      const now = performance.now();
      if (strength > 0.7 && now - lastHop > 140) {
        lastHop = now;
        audio.sfxThud(Math.min(1, strength / 1.4));
      }
    };
    return () => {
      sys.dispose();
      const c = camera as PerspectiveCamera;
      c.fov = BASE_FOV;
      c.updateProjectionMatrix();
    };
  }, [sys, cam, fx, gl, scene, camera]);

  useEffect(() => {
    setDpr(Math.min(DPR[quality], window.devicePixelRatio || 1));
    fx.quality = FX_QUALITY[quality];
    gl.shadowMap.enabled = quality !== 'low';
  }, [quality, setDpr, fx, gl]);

  const applySettings = () => {
    const sc = useOverlay.getState().settings.scene;
    sys.settings = {
      showTags: sc.showNameTags,
      tagScale: sc.nameTagScale * (portraitRef.current ? 1.15 : 1),
      portrait: portraitRef.current,
      crowd: CROWD[quality],
      laneW: portraitRef.current ? LANE_W_PORTRAIT : LANE_W,
    };
  };

  // Sunucu durumu -> sahne
  useEffect(() => {
    const apply = () => {
      const o = useOverlay.getState();
      applySettings();
      if (o.cuval) sys.sync(o.cuval);
    };
    apply();
    return useOverlay.subscribe((s, prev) => {
      if (s.cuval !== prev.cuval) apply();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sys]);

  // Dikey/yatay degisince kulvar genisligi degisir: herkes yeniden yerlesir
  useEffect(() => {
    applySettings();
    sys.relayout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portrait, sys]);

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
      if (now - lastShot < minGap || !sys.runnerPosition(userId)) return;
      lastShot = now;
      cam.follow(() => sys.runnerPosition(userId), seconds);
    };
    const off = onFx((e: FxEvent) => {
      if (e.kind !== 'cuval') return;
      const st = useOverlay.getState().cuval;
      switch (e.event) {
        case 'join':
          audio.sfxJoin();
          break;
        case 'countdown':
          // 3, 2, 1 ... BASLA (sunucu 3,5 sn sonra yarisi baslatir)
          [0, 1000, 2000].forEach((ms) => later(ms + 200, () => audio.sfxBeep(false)));
          break;
        case 'start':
          audio.sfxBeep(true);
          audio.sfxWhistle();
          sys.cheer(2.5);
          cam.cancelShot();
          break;
        case 'gift': {
          const coins = e.value ?? 0;
          audio.sfxGift(giftTier(coins));
          if (e.userId) {
            sys.markGift(e.userId);
            const p = sys.runnerPosition(e.userId);
            if (p) fx.sparkleAt(p.setY(p.y + 1.7), coins >= 10 ? 14 : 6);
            if (coins >= 20 && st?.status === 'running') closeup(e.userId, 3, 8);
          }
          break;
        }
        case 'turbo': {
          const coins = e.value ?? 0;
          audio.sfxGift(giftTier(coins));
          audio.sfxWhoosh();
          if (e.userId) {
            sys.markGift(e.userId);
            const p = sys.runnerPosition(e.userId);
            if (p) fx.sparkleAt(p.setY(p.y + 1.5), 20);
            lastShot = -Infinity;
            closeup(e.userId, 3.2, 0);
          }
          break;
        }
        case 'finish':
          if (e.place === 1) {
            audio.sfxFanfare();
            sys.cheer(4);
            if (e.userId) {
              const p = sys.runnerPosition(e.userId);
              if (p) later(250, () => fx.confettiBurst(p.clone().setY(2.2), 1.6));
              lastShot = -Infinity;
              closeup(e.userId, 3.5, 0);
            }
          } else if (e.place && e.place <= 3) {
            audio.sfxJoin();
            sys.cheer(1.5);
          }
          break;
        case 'race_end': {
          cam.cancelShot();
          sys.cheer(5);
          later(600, () => {
            const s = useOverlay.getState().cuval;
            if (!s) return;
            const p = podiumPos(s.trackM, s.lanes, portraitRef.current ? LANE_W_PORTRAIT : LANE_W);
            const c = new Vector3(p.x, 2.2, p.z);
            fx.confettiBurst(c, 2.4);
            fx.fireworksShow(c.clone().setY(3), 3, 5);
            for (let i = 0; i < 5; i++) audio.sfxBoom(0.5 + i * 0.45);
          });
          break;
        }
      }
    });
    return () => {
      off();
      for (const t of timers) clearTimeout(t);
    };
  }, [sys, fx, cam]);

  const center = useMemo(() => new Vector3(), []);
  useFrame((_, rawDt) => {
    // Dusuk FPS'te yaris geride kalmasin diye adim biraz daha uzun olabilir
    const dt = Math.min(rawDt, 0.1);
    const st = useOverlay.getState();
    const sc = st.settings.scene;
    if (!audio.usingFile) beatClock.setBpm(sc.tempoBpm);
    audio.style = sc.danceStyle;
    audio.drumSolo = false;
    audio.spoons = false;
    audio.zurnaSolo = false;
    applySettings();
    sys.update(dt, camera);
    const f = sys.focus();
    const snap = st.cuval;
    center.set(snap?.status === 'running' ? f.mean : 0, 1, 0);
    fx.update(dt, camera.position, center);
    cam.smoothing = sc.cameraSmoothing;
    const cut = sys.cut;
    sys.cut = false;
    cam.update(dt, camera as PerspectiveCamera, portrait, snap, f, cut);
    perf(rawDt);
  });

  return (
    <>
      <primitive object={sys.group} />
      <primitive object={fx.group} />
    </>
  );
}
