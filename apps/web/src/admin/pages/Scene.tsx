import {
  CAMERA_LABELS,
  DANCE_LABELS,
  FIGURE_LABELS,
  FORMATION_LABELS,
  QUALITY_LABELS,
  TAKI_LABELS,
  TIME_LABELS,
  VENUE_LABELS,
  type ActionType,
  type CameraMode,
  type DanceStyleId,
  type FormationId,
  type QualitySetting,
  type TimeOfDay,
  type VenueId,
} from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Button, Card, Select, Slider, Toggle } from '../ui';

const VENUE_ICON: Record<VenueId, string> = { village: '🏡', garden: '🌸', square: '🏛️', hall: '💡', festival: '🎪', kina: '🕯️' };

/** Tek tikla mekan + halay turu + saat + tempo kombinasyonlari */
const THEMES: { name: string; icon: string; desc: string; scene: Record<string, unknown> }[] = [
  { name: 'Doğu düğünü', icon: '🔥', desc: 'Köy meydanı, gece, govend/delilo, coşkulu tempo', scene: { venue: 'village', timeOfDay: 'night', danceStyle: 'govend', tempoBpm: 126, formation: 'circle' } },
  { name: 'Erzurum barı', icon: '⛰️', desc: 'Şehir meydanı, gün batımı, bar, vuruşlu', scene: { venue: 'square', timeOfDay: 'sunset', danceStyle: 'bar', tempoBpm: 112, formation: 'arc' } },
  { name: 'Kına gecesi', icon: '🕯️', desc: 'Kına salonu, ağır halay, bindallı gelin', scene: { venue: 'kina', timeOfDay: 'night', danceStyle: 'agir', tempoBpm: 96, formation: 'circle' } },
  { name: 'Festival çepiği', icon: '🎪', desc: 'Açık hava sahnesi, gece, el çırpmalı çepik', scene: { venue: 'festival', timeOfDay: 'night', danceStyle: 'cepik', tempoBpm: 132, formation: 'circle' } },
  { name: 'Lüks kır düğünü', icon: '🌸', desc: 'Kır düğünü, gün batımı, düz halay', scene: { venue: 'garden', timeOfDay: 'sunset', danceStyle: 'duz', tempoBpm: 116, formation: 'circle' } },
  { name: 'Şehir halayı', icon: '🏛️', desc: 'Meydan, gündüz, omuz halayı, dönen halka', scene: { venue: 'square', timeOfDay: 'day', danceStyle: 'omuz', tempoBpm: 120, formation: 'circle' } },
];

export function ScenePage() {
  const s = useAdmin((x) => x.settings)!.scene;
  const set = (patch: Record<string, unknown>) => patchSettings({ scene: patch });
  const trigger = (action: ActionType, variant?: string) => run('POST', '/api/admin/effects/trigger', { action, variant }, 'Tetiklendi');

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Sahne</h1>
        <p className="text-sm text-ink-400">Mekân, ışık, kamera, halay türü ve elle tetiklenen etkinlikler</p>
      </header>

      <Card title="Hazır temalar">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {THEMES.map((t) => (
            <button
              key={t.name}
              onClick={() => patchSettings({ scene: t.scene }, `Tema: ${t.name}`)}
              className="rounded-2xl border border-ink-700 bg-ink-800/50 p-4 text-left transition hover:border-accent/60 hover:bg-ink-800"
            >
              <div className="text-sm font-semibold text-white">
                {t.icon} {t.name}
              </div>
              <div className="mt-1 text-xs text-ink-400">{t.desc}</div>
            </button>
          ))}
        </div>
      </Card>

      <Card title="Mekân">
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {(Object.keys(VENUE_LABELS) as VenueId[]).map((v) => (
            <button
              key={v}
              onClick={() => set({ venue: v })}
              className={`rounded-2xl border p-4 text-left transition ${s.venue === v ? 'border-accent bg-accent/10' : 'border-ink-700 bg-ink-800/50 hover:border-ink-500'}`}
            >
              <div className="text-3xl">{VENUE_ICON[v]}</div>
              <div className="mt-2 text-sm font-semibold text-white">{VENUE_LABELS[v]}</div>
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Select<TimeOfDay> label="Gün zamanı" value={s.timeOfDay} options={(Object.keys(TIME_LABELS) as TimeOfDay[]).map((v) => ({ value: v, label: TIME_LABELS[v] }))} onChange={(v) => set({ timeOfDay: v })} />
          <Slider label="Işık şiddeti" value={s.lightIntensity} min={0.4} max={1.8} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => set({ lightIntensity: v })} />
          <Select<QualitySetting> label="Görüntü kalitesi" value={s.quality} options={(Object.keys(QUALITY_LABELS) as QualitySetting[]).map((v) => ({ value: v, label: QUALITY_LABELS[v] }))} onChange={(v) => set({ quality: v })} />
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Kamera">
          <Toggle label="Otomatik yönetmen" hint="Planlar arasında geçiş yapar; yeni halay başı, davul şovu ve sahne şovunda o ana odaklanır." checked={s.autoDirector} onChange={(v) => set({ autoDirector: v })} />
          <Select<CameraMode> label="Kamera açısı (elle)" value={s.cameraMode} options={(Object.keys(CAMERA_LABELS) as CameraMode[]).map((v) => ({ value: v, label: CAMERA_LABELS[v] }))} onChange={(v) => set({ cameraMode: v, autoDirector: false })} />
          <Slider label="Plan süresi" value={s.autoDirectorIntervalSec} min={4} max={60} format={(v) => `${v} sn`} onCommit={(v) => set({ autoDirectorIntervalSec: v })} />
          <Slider label="Geçiş yumuşaklığı" value={s.cameraSmoothing} min={0.2} max={5} step={0.1} format={(v) => `${v.toFixed(1)} sn`} onCommit={(v) => set({ cameraSmoothing: v })} />
        </Card>

        <Card title="Halay">
          <Select<DanceStyleId> label="Halay türü" value={s.danceStyle} options={(Object.keys(DANCE_LABELS) as DanceStyleId[]).map((v) => ({ value: v, label: DANCE_LABELS[v] }))} onChange={(v) => set({ danceStyle: v })} />
          <Select<FormationId> label="Dizilim" value={s.formation} options={(Object.keys(FORMATION_LABELS) as FormationId[]).map((v) => ({ value: v, label: FORMATION_LABELS[v] }))} onChange={(v) => set({ formation: v })} />
          <Slider label="Tempo (BPM)" value={s.tempoBpm} min={70} max={170} format={(v) => `${v} BPM`} onCommit={(v) => set({ tempoBpm: v })} />
          <Slider label="Dans enerjisi" value={s.danceIntensity} min={0.5} max={1.5} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => set({ danceIntensity: v })} />
          <div className="mt-2 grid gap-1 sm:grid-cols-2">
            <Toggle label="Davul-zurna" checked={s.musiciansVisible} onChange={(v) => set({ musiciansVisible: v })} />
            <Toggle label="Gelin & damat" checked={s.coupleVisible} onChange={(v) => set({ coupleVisible: v })} />
            <Toggle label="İsim etiketleri" checked={s.showNameTags} onChange={(v) => set({ showNameTags: v })} />
          </div>
          <Slider
            label="Boş halayı dolduran köylüler"
            value={s.fillerDancers}
            min={0}
            max={30}
            format={(v) => (v === 0 ? 'kapalı' : `${v} kişiye tamamla`)}
            onCommit={(v) => set({ fillerDancers: v })}
          />
          <p className="-mt-1 mb-1 text-xs text-ink-500">İsimsiz köylüler, gerçek izleyiciler gelene kadar halayı canlı tutar; izleyici geldikçe yer açıp çıkarlar. Sayaçlara ve istatistiklere dahil değildir.</p>
          <Slider label="Etiket boyutu" value={s.nameTagScale} min={0.5} max={2} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => set({ nameTagScale: v })} />
        </Card>
      </div>

      <Card title="Elle tetikle">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => trigger('confetti')}>🎊 Konfeti</Button>
          <Button onClick={() => trigger('fireworks')}>🎆 Havai fişek</Button>
          <Button onClick={() => trigger('hearts')}>❤️ Kalp yağmuru</Button>
          <Button onClick={() => trigger('stage_show')}>✨ Sahne şovu</Button>
          <Button onClick={() => trigger('drum_solo')}>🥁 Davul şovu</Button>
          <Button onClick={() => trigger('zurna_solo')}>🎺 Zurna şovu</Button>
          <Button onClick={() => trigger('tempo_boost')}>⚡ Tempo artışı</Button>
          <Button onClick={() => trigger('couple_dance')}>💍 Gelin & damat</Button>
          <Button onClick={() => trigger('special_dance')}>🌀 Rastgele özel dans</Button>
          {Object.entries(FIGURE_LABELS).map(([k, l]) => (
            <Button key={k} onClick={() => trigger('figure', k)}>
              {l}
            </Button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink-300">💰 Takı töreni:</span>
          {Object.entries(TAKI_LABELS).map(([k, l]) => (
            <Button key={k} onClick={() => trigger('taki', k)}>
              {l.charAt(0).toLocaleUpperCase('tr-TR') + l.slice(1)}
            </Button>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-500">
          Etkinlikler öncelik kuyruğuna girer; aynı kanalda bir etkinlik sürüyorsa sırayla oynatılır. Takılar tamamen görseldir, gerçek bir değer taşımaz; gelin-damat
          görünür değilse yalnızca sayaç ve anons çalışır.
        </p>
      </Card>
    </div>
  );
}
