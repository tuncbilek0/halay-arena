import { useEffect, useState } from 'react';
import { audio } from '../audio/engine';
import { voice } from '../audio/voice';
import { World } from '../engine/World';
import { CuvalBanner, CuvalBoard, CuvalChampions, CuvalCountdown, CuvalFeed } from './cuvalHud';
import { HalatAnnouncer, HalatBanner, HalatFeed, HalatScoreboard, HalatTopList } from './halatHud';
import { Announcer, Banner, EffectBadges, Feed, GiftBoard, JoinHint, LastInfo, LeaderCard, LikeMeter, SafeAreaGuides, TopBar } from './hud';
import { SceneGuard } from './SceneGuard';
import { connectOverlay, onFx, onMusicCmd, reportNowPlaying, useOverlay } from './store';

/**
 * Yayin ekrani: http://localhost:3000/overlay
 * OBS / TikTok LIVE Studio'da tarayici kaynagi olarak eklenir.
 * Parametreler: ?layout=portrait|landscape  ?muted=1  ?clean=1 (ses acma ipucunu gizler)  ?preview=1 (panel onizlemesi)
 */
export default function OverlayApp() {
  const q = new URLSearchParams(window.location.search);
  const preview = q.get('preview') === '1';
  const muted = q.get('muted') === '1' || preview;
  const clean = q.get('clean') === '1';
  const forced = q.get('layout');
  const layoutSetting = useOverlay((s) => s.settings.overlay.layout);
  const mode = useOverlay((s) => s.settings.mode);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [needsUnlock, setNeedsUnlock] = useState(false);

  useEffect(() => {
    connectOverlay();
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Ses: OBS'de otomatik baslar; normal tarayicida bir tiklama gerekebilir
  useEffect(() => {
    if (muted) {
      audio.enabled = false;
      return;
    }
    audio.init();
    (window as unknown as { __audio: unknown }).__audio = audio;
    audio.onNowPlaying = (file) => reportNowPlaying(file);
    const offCmd = onMusicCmd((c) => audio.command(c));
    // Kabe tavafinda (muzik kapaliysa) dahili davul-zurna/sarkilar yerine kalabalik ugultusu
    const effective = (s: ReturnType<typeof useOverlay.getState>) => {
      const quiet = (s.settings.mode === 'tavaf' && !s.settings.tavaf.music) || (s.settings.mode === 'ramy' && !s.settings.ramy.music);
      audio.setAmbient(quiet);
      return quiet ? { ...s.settings.audio, musicSource: 'procedural' } : s.settings.audio;
    };
    const unsub = useOverlay.subscribe((s, prev) => {
      if (s.settings !== prev.settings || s.music !== prev.music) audio.apply(effective(s), s.music);
      // Sunucu yeniden baslayip baglanti donunce calan sarkiyi yeniden bildir
      if (s.connected && !prev.connected) reportNowPlaying(audio.nowPlaying);
    });
    const st = useOverlay.getState();
    audio.apply(effective(st), st.music);
    const check = setInterval(() => setNeedsUnlock(!audio.running), 1000);
    const unlock = () => void audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      unsub();
      offCmd();
      audio.onNowPlaying = null;
      clearInterval(check);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [muted]);

  // Spiker seslendirmesi
  useEffect(() => {
    if (muted) return;
    return onFx((fx) => {
      if (fx.kind !== 'announce') return;
      const s = useOverlay.getState().settings;
      if (!s.announcer.enabled || s.audio.muted) return;
      voice.speak(fx.speak, s.announcer, s.audio.announcer * s.audio.master);
    });
  }, [muted]);

  const layout = forced === 'portrait' || forced === 'landscape' ? forced : layoutSetting;
  const portrait = layout === 'auto' ? vp.h >= vp.w : layout === 'portrait';
  const W = portrait ? 1080 : 1920;
  const H = portrait ? 1920 : 1080;
  const scale = Math.min(vp.w / W, vp.h / H);

  return (
    <div className="fixed inset-0 overflow-hidden bg-black">
      <SceneGuard>
        <World portrait={portrait} report={!preview} />
      </SceneGuard>
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 origin-center"
        style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        <SafeAreaGuides portrait={portrait} />
        {mode === 'cuval' ? (
          portrait ? (
            <>
              {/* Dikey: tablo ustte (290-~700 px), geri sayim ve bant sahnenin ustunde; alt kisim TikTok yorumlarina ait */}
              <div className="absolute left-[130px] top-[285px]">
                <CuvalBoard width={820} compact max={4} />
              </div>
              <div className="absolute left-[130px] top-[635px]">
                <HalatAnnouncer width={820} />
              </div>
              <div className="absolute left-0 right-0 top-[730px] flex justify-center">
                <CuvalCountdown size={240} />
              </div>
              {/* Kazanan zaten tabloda ve sahnedeki kursude: dikeyde bitis bandi karakterleri kapatmasin */}
              <div className="absolute left-0 right-0 top-[730px] flex justify-center">
                <CuvalBanner maxWidth={820} skip={['race_end']} />
              </div>
            </>
          ) : (
            <>
              <div className="absolute left-[40px] top-[40px]">
                <CuvalBoard width={600} max={8} />
              </div>
              <div className="absolute right-[40px] top-[40px]">
                <CuvalChampions width={430} />
              </div>
              <div className="absolute right-[40px] top-[330px]">
                <CuvalFeed width={430} />
              </div>
              <div className="absolute left-[640px] right-[480px] top-[300px] flex justify-center">
                <CuvalCountdown size={280} />
              </div>
              <div className="absolute left-[660px] right-[480px] top-[150px] flex justify-center">
                <CuvalBanner maxWidth={780} />
              </div>
              <div className="absolute bottom-[60px] left-1/2 -translate-x-1/2">
                <HalatAnnouncer width={1100} />
              </div>
            </>
          )
        ) : mode === 'halat' || mode === 'bilek' ? (
          portrait ? (
            <>
              {/* Dikey: tum arayuz ustte (290-760 px); 760-1200 arasi sahne; alt kisim TikTok yorumlarina ait */}
              <div className="absolute left-[130px] top-[285px]">
                <HalatScoreboard width={820} compact top={2} />
              </div>
              <div className="absolute left-[130px] top-[668px]">
                <HalatAnnouncer width={820} />
              </div>
              <div className="absolute left-0 right-0 top-[860px] flex justify-center">
                <HalatBanner maxWidth={820} />
              </div>
            </>
          ) : (
            <>
              <div className="absolute left-1/2 top-[40px] -translate-x-1/2">
                <HalatScoreboard width={900} />
              </div>
              <div className="absolute left-[40px] top-[40px]">
                <HalatTopList team="red" width={430} max={3} />
              </div>
              <div className="absolute right-[40px] top-[40px]">
                <HalatTopList team="blue" width={430} max={3} align="right" />
              </div>
              <div className="absolute right-[40px] top-[290px]">
                <HalatFeed width={430} />
              </div>
              <div className="absolute left-0 right-0 top-[380px] flex justify-center">
                <HalatBanner maxWidth={1100} />
              </div>
              <div className="absolute bottom-[60px] left-1/2 -translate-x-1/2">
                <HalatAnnouncer width={1100} />
              </div>
            </>
          )
        ) : portrait ? (
          <>
            {/* Telefon guvenli alani: uzun ekranli telefonlarda TikTok 9:16 yayinin iki yanindan ~%9-10 keser,
                ustte iki satirlik arayuz (profil, lig/galeri) bulunur. Her sey 130 px icerde ve 290 px'ten asagida. */}
            <div className="absolute left-[130px] right-[130px] top-[290px] flex items-start justify-between">
              <TopBar compact />
            </div>
            <div className="absolute left-[130px] top-[367px]">
              <LastInfo compact width={440} />
            </div>
            <div className="absolute left-[130px] top-[420px]">
              <LeaderCard maxName={300} />
            </div>
            <div className="absolute right-[130px] top-[400px]">
              <GiftBoard width={370} max={3} compact />
            </div>
            <div className="absolute right-[130px] top-[620px]">
              <Feed width={290} max={2} />
            </div>
            <div className="absolute left-[130px] top-[543px]">
              <LikeMeter width={440} />
            </div>
            <div className="absolute left-[130px] top-[650px]">
              <JoinHint compact />
            </div>
            <div className="absolute left-[130px] top-[728px]">
              <Announcer width={620} compact />
            </div>
            <div className="absolute left-0 right-0 top-[900px] flex justify-center">
              <Banner maxWidth={780} />
            </div>
            <div className="absolute left-0 right-0 top-[1255px] flex justify-center">
              <EffectBadges />
            </div>
          </>
        ) : (
          <>
            <div className="absolute left-[40px] top-[130px]">
              <TopBar />
            </div>
            <div className="absolute left-[40px] top-[240px]">
              <LeaderCard />
            </div>
            <div className="absolute left-[40px] top-[370px]">
              <LikeMeter width={540} />
            </div>
            <div className="absolute left-[40px] top-[470px]">
              <LastInfo width={540} />
            </div>
            <div className="absolute right-[40px] top-[130px]">
              <GiftBoard width={520} max={5} />
            </div>
            <div className="absolute right-[40px] top-[470px]">
              <Feed width={520} max={3} />
            </div>
            <div className="absolute left-0 right-0 top-[300px] flex justify-center">
              <Banner />
            </div>
            <div className="absolute left-[640px] right-[600px] top-[135px] flex justify-center">
              <EffectBadges />
            </div>
            <div className="absolute bottom-[150px] left-1/2 -translate-x-1/2">
              <Announcer width={1100} />
            </div>
            <div className="absolute bottom-[50px] left-0 right-0 flex justify-center">
              <JoinHint />
            </div>
          </>
        )}
      </div>
      {needsUnlock && !clean && !muted && (
        <button
          className="pointer-events-auto absolute right-3 top-3 rounded-full bg-black/70 px-4 py-2 text-sm font-semibold text-white"
          onClick={() => void audio.unlock()}
        >
          🔊 Sesi açmak için tıkla
        </button>
      )}
    </div>
  );
}
