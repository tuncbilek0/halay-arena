import { useEffect, useState } from 'react';
import { ANNOUNCE_LABELS, type AnnounceCategory, type MusicTrack } from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Badge, Button, Card, NumberInput, Select, Slider, TextInput, Toggle } from '../ui';

function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);
  return voices;
}

export function AudioPage() {
  const settings = useAdmin((s) => s.settings)!;
  const music = useAdmin((s) => s.music);
  const a = settings.audio;
  const an = settings.announcer;
  const voices = useVoices();
  const trVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('tr'));
  const [manual, setManual] = useState('');
  const setAudio = (p: Record<string, unknown>) => patchSettings({ audio: p });
  const setAn = (p: Record<string, unknown>) => patchSettings({ announcer: p });
  const pct = (v: number) => `${Math.round(v * 100)}%`;


  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Ses ve spiker</h1>
        <p className="text-sm text-ink-400">Ses yayın ekranında (OBS tarayıcı kaynağı) çalar. Kanallar ayrı ayrı yönetilir.</p>
      </header>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.5fr]">
        <Card title="Ses kanalları">
          <Toggle label="Tüm sesleri kapat" checked={a.muted} onChange={(v) => setAudio({ muted: v })} />
          <Slider label="Ana ses" value={a.master} min={0} max={1} step={0.01} format={pct} onCommit={(v) => setAudio({ master: v })} />
          <Slider label="Müzik" value={a.music} min={0} max={1} step={0.01} format={pct} onCommit={(v) => setAudio({ music: v })} />
          <Slider label="  └ Davul" value={a.drums} min={0} max={1} step={0.01} format={pct} onCommit={(v) => setAudio({ drums: v })} />
          <Slider label="  └ Zurna" value={a.zurna} min={0} max={1} step={0.01} format={pct} onCommit={(v) => setAudio({ zurna: v })} />
          <Slider label="Efekt sesleri (hediye, katılım)" value={a.sfx} min={0} max={1} step={0.01} format={pct} onCommit={(v) => setAudio({ sfx: v })} />
          <Slider label="Spiker" value={a.announcer} min={0} max={1} step={0.01} format={pct} onCommit={(v) => setAudio({ announcer: v })} />
        </Card>

        <MusicCard />
      </div>

      <Card title="Spiker">
        <div className="grid gap-x-8 lg:grid-cols-2">
          <div>
            <Toggle label="Spiker anonsları" hint="Hazır Türkçe anonslar; internet gerektirmez. Ekranda altyazı olarak gösterilir." checked={an.enabled} onChange={(v) => setAn({ enabled: v })} />
            <Toggle
              label="Sesli okuma (tarayıcı konuşma sentezi)"
              hint={
                trVoices.length
                  ? `Bu tarayıcıda ${trVoices.length} Türkçe ses bulundu.`
                  : 'Bu tarayıcıda Türkçe ses bulunamadı. Windows Ayarlar → Saat ve dil → Konuşma bölümünden Türkçe ses paketi ekleyin.'
              }
              checked={an.voice}
              onChange={(v) => setAn({ voice: v })}
            />
            <Toggle label="Kullanıcı adlarını seslendir" hint="Kapalıysa “yeni misafirimiz” denir. Uygunsuz adlar hiçbir zaman okunmaz." checked={an.speakNames} onChange={(v) => setAn({ speakNames: v })} />
            <Select
              label="Ses"
              value={an.voiceName}
              options={[{ value: '', label: 'Otomatik (ilk Türkçe ses)' }, ...voices.map((v) => ({ value: v.name, label: `${v.name} (${v.lang})` }))]}
              onChange={(v) => setAn({ voiceName: v })}
            />
            <Slider label="Konuşma hızı" value={an.rate} min={0.5} max={2} step={0.05} format={(v) => `${v.toFixed(2)}×`} onCommit={(v) => setAn({ rate: v })} />
            <Slider label="Ses tonu" value={an.pitch} min={0.5} max={2} step={0.05} format={(v) => v.toFixed(2)} onCommit={(v) => setAn({ pitch: v })} />
          </div>
          <div>
            <Slider label="Anonslar arası en az süre" value={an.minGapSec} min={0} max={30} format={(v) => `${v} sn`} onCommit={(v) => setAn({ minGapSec: v })} />
            <Slider label="Coşku anonsu aralığı" value={an.hypeIntervalSec} min={10} max={600} step={5} format={(v) => `${v} sn`} onCommit={(v) => setAn({ hypeIntervalSec: v })} />
            <Slider label="Anons sırası uzunluğu" value={an.maxQueue} min={1} max={20} onCommit={(v) => setAn({ maxQueue: v })} />
            <div className="mt-2 grid grid-cols-2 gap-x-4">
              {(Object.keys(ANNOUNCE_LABELS) as AnnounceCategory[]).map((c) => (
                <Toggle key={c} label={ANNOUNCE_LABELS[c]} checked={an.categories[c]} onChange={(v) => setAn({ categories: { [c]: v } })} />
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-end gap-2 border-t border-ink-800 pt-4">
          <TextInput className="flex-1" label="Elle anons" value={manual} onChange={setManual} placeholder="Birazdan yeni halay turumuz başlıyor!" />
          <Button
            tone="primary"
            onClick={async () => {
              if (!manual.trim()) return;
              if (await run('POST', '/api/admin/announce', { text: manual }, 'Anons sıraya alındı')) setManual('');
            }}
          >
            Anons et
          </Button>
        </div>
        <p className="mt-3 text-xs text-ink-500">
          Not: OBS'nin tarayıcı kaynağı konuşma sentezini desteklemeyebilir; bu durumda anonslar yalnızca altyazı olarak görünür. Sesli anons için yayın ekranını Chrome/Edge'de açıp pencere yakalama veya masaüstü sesi kullanabilirsiniz.
        </p>
      </Card>
    </div>
  );
}

/** Muzik: kaynak secimi, calma listesi (sec, sirala, karisik), su an calan, siradaki sarki, sarki bilgileri */
function MusicCard() {
  const a = useAdmin((s) => s.settings!.audio);
  const music = useAdmin((s) => s.music);
  const now = useAdmin((s) => s.status?.nowPlaying ?? null);
  const overlays = useAdmin((s) => s.status?.overlays ?? 0);
  const setAudio = (p: Record<string, unknown>, ok?: string) => patchSettings({ audio: p }, ok);
  const inList = new Set(a.playlist);
  const listed = a.playlist.map((f) => music.find((m) => m.file === f)).filter((m): m is MusicTrack => !!m);
  const others = music.filter((m) => !inList.has(m.file)).sort((x, y) => x.title.localeCompare(y.title, 'tr'));
  const playlistMode = a.musicSource === 'playlist';

  const toggle = (f: string) => setAudio({ playlist: inList.has(f) ? a.playlist.filter((x) => x !== f) : [...a.playlist, f] });
  const move = (f: string, d: number) => {
    const l = [...a.playlist];
    const i = l.indexOf(f);
    const j = i + d;
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    void setAudio({ playlist: l });
  };
  const control = (action: 'next' | 'play', file?: string) =>
    run('POST', '/api/admin/music/control', { action, file }, action === 'next' ? 'Sıradaki şarkıya geçiliyor' : 'Çalınıyor');
  const saveTrack = async (t: MusicTrack, bpm: number, offsetMs = t.offsetMs) => {
    const r = await run<{ music: MusicTrack[] }>('PUT', `/api/admin/music/${encodeURIComponent(t.file)}`, { bpm, offsetMs }, 'Parça kaydedildi');
    if (r) useAdmin.setState({ music: r.music });
  };

  const row = (m: MusicTrack, idx: number | null) => {
    const playing = now?.file === m.file;
    return (
      <div key={m.file} className={`grid grid-cols-[auto_1fr_84px_96px_auto] items-center gap-2 rounded-xl px-3 py-1.5 ${playing ? 'bg-accent/15 ring-1 ring-accent/40' : 'bg-ink-800/50'}`}>
        <button
          title={idx !== null ? 'Çalma listesinden çıkar' : 'Çalma listesine ekle'}
          onClick={() => toggle(m.file)}
          className={`flex h-6 w-6 items-center justify-center rounded-md border text-xs font-bold ${idx !== null ? 'border-accent bg-accent text-white' : 'border-ink-500 text-transparent hover:border-ink-300'}`}
        >
          ✓
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {idx !== null && <span className="w-5 shrink-0 text-right text-xs text-ink-400">{idx + 1}.</span>}
            <span className="truncate text-sm text-white" title={m.file}>
              {m.title}
            </span>
            {playing && <Badge tone="pink">♪ çalıyor</Badge>}
          </div>
          <div className="pl-7 text-[11px] text-ink-500">{m.hasBeats ? 'Otomatik vuruş haritası: dans her vuruşa kilitli' : 'Dans BPM ve kaymaya göre'}</div>
        </div>
        <NumberInput label="BPM" value={m.bpm} min={60} max={200} step={0.1} onCommit={(v) => saveTrack(m, v)} />
        <NumberInput label="Kayma (ms)" value={m.offsetMs} min={-5000} max={5000} onCommit={(v) => saveTrack(m, m.bpm, v)} />
        <div className="flex items-center gap-1">
          {idx !== null && (
            <>
              <Button small title="Yukarı" disabled={idx === 0} onClick={() => move(m.file, -1)}>
                ↑
              </Button>
              <Button small title="Aşağı" disabled={idx === a.playlist.length - 1} onClick={() => move(m.file, 1)}>
                ↓
              </Button>
            </>
          )}
          <Button
            small
            title={playlistMode ? 'Bu şarkıyı hemen çal' : 'Bu şarkıyı tek başına (döngüde) çal'}
            disabled={playlistMode && idx === null}
            onClick={() => (playlistMode ? control('play', m.file) : setAudio({ musicSource: m.file }, `Çalıyor: ${m.title}`))}
          >
            ▶
          </Button>
        </div>
      </div>
    );
  };

  return (
    <Card title="Müzik">
      <Select
        label="Çalan müzik"
        value={a.musicSource}
        options={[
          { value: 'procedural', label: 'Dahili davul-zurna (telifsiz)' },
          { value: 'playlist', label: `Çalma listesi (${a.playlist.length} şarkı${a.shuffle ? ', karışık' : ', sırayla'})` },
          ...music.map((m) => ({ value: m.file, label: `${m.title} (tek şarkı, döngü)` })),
        ]}
        onChange={(v) => setAudio({ musicSource: v })}
      />
      <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl bg-ink-800/50 px-3 py-2 text-sm">
        <span className="text-ink-400">Şu an:</span>
        <span className="min-w-0 flex-1 truncate font-medium text-white">
          {overlays === 0 ? 'Yayın ekranı açık değil' : now ? `🎵 ${now.title}` : a.musicSource === 'procedural' ? 'Dahili davul-zurna' : '—'}
        </span>
        <Button small tone="primary" disabled={!playlistMode || a.playlist.length === 0} onClick={() => control('next')}>
          ⏭ Sıradaki şarkı
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Toggle label="Karışık çal" hint="Her şarkı bir kez çalar, sonra liste yeniden karışır; aynı şarkı art arda gelmez." checked={a.shuffle} onChange={(v) => setAudio({ shuffle: v })} />
        <div className="flex gap-2">
          <Button small onClick={() => setAudio({ playlist: music.map((m) => m.file) }, 'Tüm şarkılar listede')}>
            Tümünü ekle
          </Button>
          <Button small disabled={a.playlist.length === 0} onClick={() => setAudio({ playlist: [] }, 'Liste temizlendi')}>
            Listeyi temizle
          </Button>
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        {music.length === 0 && <p className="text-sm text-ink-500">music/ klasöründe dosya yok.</p>}
        {listed.length > 0 && <div className="pt-1 text-xs font-semibold uppercase tracking-wide text-ink-400">Çalma listesi</div>}
        {listed.map((m, i) => row(m, i))}
        {others.length > 0 && <div className="pt-2 text-xs font-semibold uppercase tracking-wide text-ink-400">Listede olmayanlar</div>}
        {others.map((m) => row(m, null))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ink-500">
        ✓ ile şarkıyı listeye ekleyip çıkarın, ↑ ↓ ile sıralayın. "Çalan müzik" <b>Çalma listesi</b> iken şarkılar bitince sıradakine geçer; ▶ ile listeden
        bir şarkıyı hemen çalabilirsiniz. Listede şarkı kalmazsa dahili davul-zurna çalar. Vuruş haritası olan şarkılarda dans her vuruşa otomatik
        kilitlenir (tempo şarkı içinde değişse de); BPM yalnızca bilgi içindir. TikTok, telifli müzik çalan yayınların sesini kısabilir.
      </p>
    </Card>
  );
}
