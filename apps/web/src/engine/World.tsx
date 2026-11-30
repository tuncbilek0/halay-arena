import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ACESFilmicToneMapping, PCFSoftShadowMap, Vector3, type PerspectiveCamera } from 'three';
import type { FxEvent, QualityLevel } from '@halay/shared';
import { audio } from '../audio/engine';
import { onFx, useOverlay } from '../overlay/store';
import { CameraDirector } from './camera/director';
import { beatClock } from './clock';
import { CharacterSystem, HUD_TAG_BLOCKERS, type SystemSettings } from './dance/system';
import { Venue } from './env/venues';
import { PostFx } from './PostFx';
import { EffectsSystem } from './fx/effects';
import { TakiSystem } from './fx/taki';
import { HalatStage } from './halat/HalatStage';
import { KabeVenue } from './tavaf/kabe';
import { TavafStage } from './tavaf/TavafStage';
import { RamyStage } from './ramy/RamyStage';
import { RamyVenue } from './ramy/venue';
import { CuvalStage } from './cuval/CuvalStage';
import { BilekStage } from './bilek/BilekStage';
import { CuvalVenue } from './cuval/venue';
import { usePerfReporter } from './perf';

const LEVELS: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];
const DPR: Record<QualityLevel, number> = { low: 0.65, medium: 0.85, high: 1, ultra: 1.5 };
const FX_QUALITY: Record<QualityLevel, number> = { low: 0.35, medium: 0.6, high: 1, ultra: 1.2 };

/**
 * Otomatik kalite yonetimi: FPS hedefin altina duserse cozunurluk, golge ve efekt
 * yogunlugunu dusurur; uzun sure rahatsa geri yukseltir.
 */
function useAdaptiveQuality(setting: string): [QualityLevel, (fps: number) => void] {
  const [level, setLevel] = useState<QualityLevel>(setting === 'auto' ? 'high' : (setting as QualityLevel));
  const st = useRef({ lastChange: performance.now(), good: 0 });
  useEffect(() => {
    if (setting !== 'auto') setLevel(setting as QualityLevel);
  }, [setting]);
  const feed = (fps: number) => {
    if (setting !== 'auto') return;
    // Arka plan sekmesi / gizli pencere kare hizini kisar: bu bir yuk gostergesi degildir
    if (document.hidden || fps < 8) return;
    const now = performance.now();
    const s = st.current;
    if (now - s.lastChange < 4000) return;
    if (fps < 48) {
      const i = LEVELS.indexOf(level);
      if (i > 0) {
        setLevel(LEVELS[i - 1]);
        s.lastChange = now;
        s.good = 0;
      }
    } else if (fps > 58) {
      s.good++;
      const i = LEVELS.indexOf(level);
      if (s.good > 6 && i < 2 && now - s.lastChange > 20000) {
        setLevel(LEVELS[i + 1]);
        s.lastChange = now;
        s.good = 0;
      }
    } else s.good = 0;
  };
  return [level, feed];
}

/** Karakter sistemi ayarlari (oyun moduna gore): her karede ve ilk kurulumdan once uygulanir */
function systemSettings(st: ReturnType<typeof useOverlay.getState>, portrait: boolean): SystemSettings {
  const scene = st.settings.scene;
  const ank = st.settings.mode === 'ankara' ? st.settings.ankara : null;
  return {
    style: ank ? 'ankara' : scene.danceStyle,
    ankara: ank ? { rotateSec: ank.rotateSec, giftSec: ank.giftSec, topGifterCenter: ank.topGifterCenter, fair: st.settings.game.tiktokSafe } : null,
    formation: ank ? 'circle' : scene.formation,
    intensity: scene.danceIntensity * (st.state.status === 'paused' ? 0.15 : 1),
    showTags: scene.showNameTags,
    tagScale: scene.nameTagScale * (portrait ? 1.15 : 1),
    musicians: ank ? ank.musicians : scene.musiciansVisible,
    couple: ank ? false : scene.coupleVisible,
    portrait,
    filler: scene.fillerDancers ?? 0,
    venue: scene.venue,
    tagBlockers: portrait ? HUD_TAG_BLOCKERS.portrait : HUD_TAG_BLOCKERS.landscape,
  };
}

function Engine({ quality, onFps, portrait, report }: { quality: QualityLevel; onFps: (fps: number) => void; portrait: boolean; report: boolean }) {
  const sys = useMemo(() => new CharacterSystem(), []);
  const fx = useMemo(() => new EffectsSystem(), []);
  const director = useMemo(() => new CameraDirector(), []);
  const taki = useMemo(() => new TakiSystem(), []);
  const { camera, gl, setDpr, scene } = useThree();
  const perfTick = usePerfReporter(onFps, report, quality, () => sys.count);
  const center = useMemo(() => new Vector3(), []);
  const lastJoinShot = useRef(-Infinity);
  const portraitRef = useRef(portrait);
  portraitRef.current = portrait;

  useEffect(() => {
    // Hata ayiklama ve otomatik testler icin erisim
    (window as unknown as { __halay: unknown }).__halay = { sys, fx, director, taki, gl, scene, camera, beatClock, getState: () => useOverlay.getState() };
    // Ankara havasi: ortada oynayanlar yayin arayuzundeki kartta gosterilir
    sys.onCenterChange = (ids) => useOverlay.setState({ center: ids });
    let lastTakiShot = -Infinity;
    taki.onLand = (who, kind) => {
      audio.sfxCoin(0, kind);
      sys.takiReact(who);
      // Yakin plan en fazla 12 sn'de bir: art arda takılarda kamera surekli kesilmesin
      const now = performance.now();
      if (now - lastTakiShot > 12000) {
        lastTakiShot = now;
        director.event('taki', sys.focus().couple);
      }
    };
    return () => {
      sys.dispose();
      taki.dispose();
    };
  }, [sys, fx, director, gl, scene, camera, taki]);

  useEffect(() => {
    setDpr(Math.min(DPR[quality], window.devicePixelRatio || 1));
    fx.quality = FX_QUALITY[quality];
    gl.shadowMap.enabled = quality !== 'low';
  }, [quality, setDpr, fx, gl]);

  // Oyun durumu -> karakterler
  useEffect(() => {
    const apply = () => {
      const o = useOverlay.getState();
      // Sunucudan gercek durum gelmeden kurma: yer tutucu bos durumla baslanirsa, gercek durum
      // gelince mevcut katilimcilar "yeni katilmis" sayilip kenardan yuruyerek gelirdi
      if (!o.hasState) return;
      // Mod ayarlari ilk kurulumdan once: Ankara havasinda ortadakiler yerinde baslasin (halkadan yurumesin)
      sys.settings = systemSettings(o, portraitRef.current);
      sys.sync(o.state);
      taki.setCouple(sys.couple());
      taki.syncTotals(o.state.taki);
    };
    apply();
    return useOverlay.subscribe((s, prev) => {
      if (s.state !== prev.state && s.hasState) {
        sys.sync(s.state);
        taki.syncTotals(s.state.taki);
      }
    });
  }, [sys, taki]);

  // Anlik olaylar -> efektler, kamera, ses
  useEffect(() => {
    return onFx((e: FxEvent) => {
      const f = sys.focus();
      center.copy(f.center);
      switch (e.kind) {
        case 'join':
          audio.sfxJoin();
          if (e.cheer === 'drum') audio.sfxDrumCheer();
          if (e.cheer === 'zurna') audio.sfxZurnaCheer();
          setTimeout(() => {
            const p = sys.dancerPosition(e.userId);
            // Yeni gelen yakin plani seyrek olsun: yayin basinda art arda katilimlarda kamera surekli ziplamasin
            const now = performance.now();
            if (p && now - lastJoinShot.current > 9000 && (sys.count < 25 || Math.random() < 0.3)) {
              lastJoinShot.current = now;
              // Canli konum: kamera yeni geleni yuruyusu boyunca izler
              director.event('join', () => sys.dancerPosition(e.userId));
            }
          }, 900);
          break;
        case 'gift':
          audio.sfxGift(e.tier);
          break;
        case 'leader':
          audio.sfxFanfare();
          setTimeout(() => director.event('leader', sys.dancerPosition(e.userId) ?? undefined), 600);
          fx.confettiBurst(f.leader ?? center, 2);
          break;
        case 'likeMeter':
          audio.sfxWhoosh();
          fx.heartBurst(center, f.radius);
          break;
        case 'effect': {
          const ef = e.effect;
          if (ef.action === 'confetti') {
            fx.confettiBurst(center, f.radius);
            audio.sfxPop();
          } else if (ef.action === 'fireworks') {
            fx.fireworksShow(center, f.radius, 6);
            for (let i = 0; i < 6; i++) audio.sfxBoom(1 + i * 0.4);
          } else if (ef.action === 'hearts') {
            fx.heartBurst(center, f.radius);
          } else if (ef.action === 'stage_show') {
            fx.confettiBurst(center, f.radius);
            fx.fireworksShow(center, f.radius, 10);
            audio.sfxFanfare();
            for (let i = 0; i < 8; i++) audio.sfxBoom(1 + i * 0.45);
            director.event('show');
          } else if (ef.action === 'drum_solo' || ef.action === 'zurna_solo') {
            director.event('musicians');
          } else if (ef.action === 'special_dance' && ef.userId) {
            director.event('special', sys.dancerPosition(ef.userId) ?? undefined);
          } else if (ef.action === 'couple_dance') {
            director.event('couple');
            fx.heartBurst(f.couple, 2);
          } else if (ef.action === 'figure') {
            audio.sfxWhoosh();
          } else if (ef.action === 'taki') {
            const kind = (ef.variant ?? 'ceyrek') as 'ceyrek' | 'yarim' | 'tam' | 'bilezik';
            const dp = ef.userId ? sys.dancerPosition(ef.userId) : null;
            const from = dp ? dp.clone().setY(1.3) : new Vector3(f.center.x, 1.5, f.center.z + f.radius + 2);
            taki.launch(kind, ef.count ?? 1, from);
          }
          break;
        }
      }
    });
  }, [sys, fx, director, center, taki]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.066);
    const st = useOverlay.getState();
    const scene = st.settings.scene;
    const now = Date.now() + (st.state.serverTime ? 0 : 0);
    const effects = st.state.effects;
    const tempo = effects.some((e) => e.action === 'tempo_boost' && e.endsAt > now);
    const show = effects.some((e) => e.action === 'stage_show' && e.endsAt > now);
    if (!audio.usingFile) beatClock.setBpm(scene.tempoBpm * (tempo ? 1.12 : 1) * (show ? 1.04 : 1));
    // Ankara havasi: el cirpan halka + ortada kasikla oynayan iki kisi (halay motoru ayni)
    const ank = st.settings.mode === 'ankara' ? st.settings.ankara : null;
    audio.style = ank ? 'ankara' : scene.danceStyle;
    audio.spoons = !!ank && sys.centerIds().length > 0;
    audio.drumSolo = effects.some((e) => e.action === 'drum_solo' && e.endsAt > now);
    audio.zurnaSolo = effects.some((e) => e.action === 'zurna_solo' && e.endsAt > now);

    sys.settings = systemSettings(st, portrait);
    const paused = st.state.status === 'paused';
    const beat = beatClock.beat();
    sys.tourMode = director.shot === 'tour';
    sys.update(paused ? dt * 0.2 : dt, beat, beatClock.bpm, camera);

    const f = sys.focus();
    // Halkalar: halay basi altin, ozel dans yapanlar pembe
    const rings: { p: Vector3; color: string; scale: number }[] = [];
    if (f.leader) rings.push({ p: f.leader, color: '#ffc94a', scale: 1 });
    for (const e of effects) {
      if (e.action === 'special_dance' && e.userId && e.endsAt > now) {
        const p = sys.dancerPosition(e.userId);
        if (p) {
          rings.push({ p, color: '#ff4f8a', scale: 1.3 });
          if (Math.random() < dt * 20) fx.sparkleAt(p, 2);
        }
      }
    }
    fx.rings.update(rings, performance.now() / 1000);
    fx.beams.target = show ? 1 : 0;
    fx.beams.layout(f.center, f.radius);
    fx.update(dt, camera.position, f.center);
    taki.setCouple(sys.couple());
    taki.update(dt, camera, (p, n) => fx.sparkleAt(p, n));

    director.auto = scene.autoDirector;
    director.mode = scene.cameraMode;
    director.interval = scene.autoDirectorIntervalSec;
    director.smoothing = scene.cameraSmoothing;
    director.update(dt, f, camera as PerspectiveCamera);

    perfTick(rawDt);
  });

  return (
    <>
      <primitive object={sys.group} />
      <primitive object={fx.group} />
      <primitive object={taki.group} />
    </>
  );
}

export function World({ portrait, report = true }: { portrait: boolean; report?: boolean }) {
  const scene = useOverlay((s) => s.settings.scene);
  const mode = useOverlay((s) => s.settings.mode);
  const trackM = useOverlay((s) => s.settings.cuval.trackM);
  const lanes = useOverlay((s) => s.settings.cuval.lanes);
  const effects = useOverlay((s) => s.state.effects);
  const [quality, feedFps] = useAdaptiveQuality(scene.quality);
  const show = effects.some((e) => e.action === 'stage_show' && e.endsAt > Date.now());
  return (
    <Canvas
      shadows={{ type: PCFSoftShadowMap }}
      dpr={Math.min(DPR[quality], window.devicePixelRatio || 1)}
      camera={{ fov: 46, near: 0.1, far: 600, position: [0, 7, 16] }}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping }}
      style={{ position: 'absolute', inset: 0 }}
    >
      {mode === 'tavaf' ? (
        <KabeVenue quality={quality} light={scene.lightIntensity} />
      ) : mode === 'ramy' ? (
        <RamyVenue quality={quality} light={scene.lightIntensity} />
      ) : mode === 'cuval' ? (
        <CuvalVenue time={scene.timeOfDay} quality={quality} light={scene.lightIntensity} trackM={trackM} lanes={lanes} portrait={portrait} />
      ) : (
        <Venue id={scene.venue} time={scene.timeOfDay} quality={quality} light={scene.lightIntensity} show={show} />
      )}
      {mode === 'halat' ? (
        <HalatStage quality={quality} onFps={feedFps} portrait={portrait} report={report} />
      ) : mode === 'tavaf' ? (
        <TavafStage quality={quality} onFps={feedFps} portrait={portrait} report={report} />
      ) : mode === 'ramy' ? (
        <RamyStage quality={quality} onFps={feedFps} portrait={portrait} report={report} />
      ) : mode === 'cuval' ? (
        <CuvalStage quality={quality} onFps={feedFps} portrait={portrait} report={report} />
      ) : mode === 'bilek' ? (
        <BilekStage quality={quality} onFps={feedFps} portrait={portrait} report={report} />
      ) : (
        <Engine quality={quality} onFps={feedFps} portrait={portrait} report={report} />
      )}
      {(quality === 'high' || quality === 'ultra') && (
        <PostFx strength={mode === 'tavaf' ? 0.45 : mode === 'ramy' ? 0.3 : scene.venue === 'hall' || scene.timeOfDay === 'night' ? 0.85 : scene.timeOfDay === 'sunset' ? 0.55 : 0.35} />
      )}
    </Canvas>
  );
}
