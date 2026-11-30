import { useEffect, useRef, useState } from 'react';
import type { FeedEntry } from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Badge, Button, Card, Stat, TextInput, Toggle, clock, timeAgo } from '../ui';
import { CapacityControl } from './CapacityControl';
import { ModeSwitch } from './HalatPage';

const STATE_LABEL: Record<string, [string, 'green' | 'amber' | 'red' | 'gray']> = {
  connected: ['Bağlı', 'green'],
  connecting: ['Bağlanıyor', 'amber'],
  reconnecting: ['Yeniden bağlanıyor', 'amber'],
  offline: ['Yayıncı canlıda değil', 'amber'],
  error: ['Hata', 'red'],
  disconnected: ['Bağlı değil', 'gray'],
};

const FEED_COLOR: Record<string, string> = {
  chat: 'text-ink-200',
  gift: 'text-amber-300',
  like: 'text-pink-300',
  follow: 'text-sky-300',
  share: 'text-emerald-300',
  member: 'text-ink-400',
  system: 'text-violet-300',
};

const FEED_ICON: Record<string, string> = { chat: '💬', gift: '🎁', like: '❤️', follow: '➕', share: '↗️', member: '👋', system: '⚙️' };

export function LiveFeed({ height = 420 }: { height?: number }) {
  const feed = useAdmin((s) => s.feed);
  const [filter, setFilter] = useState<'all' | FeedEntry['type']>('all');
  const ref = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState(true);
  const list = filter === 'all' ? feed : feed.filter((f) => f.type === filter);
  useEffect(() => {
    if (stick && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [list.length, stick]);
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {(['all', 'chat', 'gift', 'like', 'follow', 'share', 'member', 'system'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-lg px-2 py-1 text-xs ${filter === f ? 'bg-accent text-white' : 'bg-ink-800 text-ink-300 hover:bg-ink-700'}`}
          >
            {f === 'all' ? 'Tümü' : `${FEED_ICON[f]} ${f}`}
          </button>
        ))}
      </div>
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget;
          setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 30);
        }}
        className="scrollbar-thin overflow-y-auto rounded-xl bg-ink-950/70 p-2 font-mono text-[12.5px]"
        style={{ height }}
      >
        {list.length === 0 && <div className="p-4 text-center text-ink-500">Henüz olay yok</div>}
        {list.map((e) => (
          <div key={e.id} className="flex gap-2 rounded px-1.5 py-0.5 hover:bg-ink-800/60">
            <span className="shrink-0 text-ink-500">{clock(e.ts)}</span>
            <span className="shrink-0">{FEED_ICON[e.type]}</span>
            {e.name && <span className="shrink-0 font-semibold text-white">{e.name}</span>}
            <span className={`min-w-0 break-words ${FEED_COLOR[e.type]}`}>{e.text}</span>
            {e.source === 'simulation' && <span className="ml-auto shrink-0 text-[10px] text-ink-500">SİM</span>}
            {e.source === 'test' && <span className="ml-auto shrink-0 text-[10px] text-ink-500">TEST</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** TikTok uyumlu mod anahtari (Canli yayin sayfasinin basinda) */
export function TikTokSafeCard() {
  const safe = useAdmin((s) => s.settings!.game.tiktokSafe);
  return (
    <div
      className={`rounded-2xl border p-4 ${safe ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/50 bg-amber-500/10'}`}
    >
      <Toggle
        checked={safe}
        onChange={(v) => {
          if (!v && !confirm('TikTok uyumlu mod kapatılsın mı? Hediyeler yeniden oyunda avantaj sağlar ve yayında otomatik tepki üretir. TikTok bunu "otomatik sistemlerle hediye istemek" sayıp hediyeleri askıya alabilir ve yayını kısıtlayabilir.')) return;
          return patchSettings({ game: { tiktokSafe: v } }, v ? 'TikTok uyumlu mod açık' : 'TikTok uyumlu mod kapalı');
        }}
        label={<span className="text-base font-semibold text-white">TikTok uyumlu mod {safe ? '(açık)' : '(KAPALI)'}</span>}
        hint={
          safe
            ? 'Hediyeler oyunda avantaj sağlamaz (ortaya geçme, sırada öne atlama, halay başı, özel dans, takı, halat/yarış gücü yok) ve yayın ekranında otomatik tepki üretmez (sıralama, bant, anons, efekt yok). Ortadakiler ve sıra herkes için eşit döner. Hediyeler yalnızca bu panelde görünür; teşekkürü yayında kendin yap.'
            : 'Dikkat: hediyeler oyunda avantaj sağlıyor ve yayında otomatik tepki üretiyor. TikTok bunu "otomatik sistemler / programlanmış döngülerle hediye istemek" sayıp hediyeleri askıya alabilir ve yayını kısıtlayabilir.'
        }
      />
    </div>
  );
}

export function Dashboard() {
  const st = useAdmin((s) => s.status);
  const state = useAdmin((s) => s.state);
  const settings = useAdmin((s) => s.settings)!;
  const gifts = useAdmin((s) => s.recentGifts);
  const halat = useAdmin((s) => s.halat);
  const halatMode = settings.mode === 'halat' || settings.mode === 'bilek';
  const cuvalMode = settings.mode === 'cuval';
  const cuval = useAdmin((s) => s.cuval);
  const [username, setUsername] = useState(settings.tiktok.username);
  const [preview, setPreview] = useState(false);
  const c = st?.connection;
  const [label, tone] = STATE_LABEL[c?.state ?? 'disconnected'];
  const busy = c && ['connected', 'connecting', 'reconnecting', 'offline'].includes(c.state);
  const perf = st?.overlayPerf;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Canlı yayın</h1>
          <p className="text-sm text-ink-400">Bağlantı, oyun kontrolü ve canlı olay akışı</p>
        </div>
        <div className="flex gap-2">
          {cuvalMode ? (
            <Button tone="success" onClick={() => run('POST', '/api/admin/cuval/new-race', {}, 'Yeni yarış açıldı')}>
              ▶ Yeni çuval yarışı
            </Button>
          ) : halatMode ? (
            <Button tone="success" onClick={() => run('POST', '/api/admin/halat/new-round', {}, 'Yeni tur başladı')}>
              ▶ Yeni tur
            </Button>
          ) : state?.status === 'paused' ? (
            <Button tone="success" onClick={() => run('POST', '/api/admin/game/start', {}, 'Oyun devam ediyor')}>
              ▶ Devam et
            </Button>
          ) : (
            <Button tone="warn" onClick={() => run('POST', '/api/admin/game/pause', {}, 'Oyun duraklatıldı')}>
              ⏸ Duraklat
            </Button>
          )}
          {!halatMode && !cuvalMode && (
            <Button
              tone="danger"
              onClick={() => {
                if (confirm('Halay sıfırlansın mı? Tüm katılımcılar ve bekleme sırası temizlenir.')) return run('POST', '/api/admin/game/reset', {}, 'Halay sıfırlandı');
              }}
            >
              ↺ Sıfırla
            </Button>
          )}
        </div>
      </header>

      <TikTokSafeCard />
      <ModeSwitch />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {cuvalMode ? (
          <Stat
            label="Çuval yarışı"
            value={`${cuval?.runners.filter((r) => !r.bot).length ?? 0}/${settings.cuval.lanes}`}
            sub={`${cuval?.race ?? 0}. yarış · ${cuval?.waiting ?? 0} kişi sırada`}
            accent="#ff7a1a"
          />
        ) : halatMode ? (
          <Stat
            label={settings.mode === 'bilek' ? 'Bilek güreşi' : 'Halat çekme'}
            value={`${halat?.teams.red.score ?? 0} – ${halat?.teams.blue.score ?? 0}`}
            sub={`${halat?.round ?? 1}. tur · ${halat?.teams.red.count ?? 0} / ${halat?.teams.blue.count ?? 0} kişi`}
            accent="#ff3b5c"
          />
        ) : (
          <Stat label={settings.mode === 'tavaf' ? 'Tavafta' : settings.mode === 'ramy' ? 'Cemrelerde' : settings.mode === 'ankara' ? 'Meydanda' : 'Halayda'} value={`${state?.chain.length ?? 0}/${state?.capacity ?? 0}`} sub={`${state?.queue.length ?? 0} kişi sırada`} accent="#ff3b5c" />
        )}
        <Stat label="Etkin efekt" value={state?.effects.length ?? 0} sub={state?.effects.map((e) => e.action).slice(0, 3).join(', ') || '—'} />
        <Stat label="Olay / sn" value={st?.pipeline.eventsPerSec ?? 0} sub={`kuyruk ${st?.pipeline.queueLength ?? 0} · tekrar ${st?.pipeline.duplicates ?? 0}`} />
        <Stat
          label="Yayın ekranı FPS"
          value={perf ? perf.fps : '—'}
          sub={perf ? `${perf.quality} · ${perf.characters} karakter · ${perf.drawCalls} çizim` : `${st?.overlays ?? 0} ekran bağlı`}
          accent={perf ? (perf.fps >= 50 ? '#34d399' : perf.fps >= 30 ? '#fbbf24' : '#f87171') : undefined}
        />
        {settings.mode === 'tavaf' ? (
          <Stat label="Tavafını tamamlayan" value={state?.tavafDone ?? 0} sub={`${settings.tavaf.laps} şavt · şavt başı ${settings.tavaf.lapSec} sn`} accent="#3fbf8f" />
        ) : cuvalMode ? (
          <Stat label="Şampiyon" value={<span className="text-xl">{cuval?.champions[0]?.displayName ?? '—'}</span>} sub={cuval?.champions[0] ? `${cuval.champions[0].wins} galibiyet` : 'Henüz kazanan yok'} />
        ) : settings.mode === 'ramy' ? (
          <Stat label="Taşlamayı tamamlayan" value={state?.ramyDone ?? 0} sub={`${settings.ramy.jamarat === 1 ? 'Akabe' : 'üç cemre'} · cemre başına ${settings.ramy.pebbles} taş`} accent="#3fbf8f" />
        ) : (
          <Stat label={settings.mode === 'ankara' ? 'Meydanın yıldızı' : 'Halay başı'} value={<span className="text-xl">{state?.chain.find((p) => p.userId === state.leaderId)?.displayName ?? '—'}</span>} />
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Card title="TikTok LIVE bağlantısı" actions={<Badge tone={tone}>{label}</Badge>}>
          <div className="flex flex-wrap items-end gap-3">
            <TextInput className="min-w-[220px] flex-1" label="TikTok kullanıcı adı" placeholder="@kullaniciadi" value={username} onChange={setUsername} />
            {busy ? (
              <Button tone="danger" onClick={() => run('POST', '/api/admin/tiktok/disconnect', {}, 'Bağlantı kesildi')}>
                Bağlantıyı kes
              </Button>
            ) : (
              <Button tone="primary" onClick={() => run('POST', '/api/admin/tiktok/connect', { username }, 'Bağlanılıyor…')}>
                Yayına bağlan
              </Button>
            )}
          </div>
          {c?.message && <p className="mt-2 text-sm text-ink-300">{c.message}</p>}
          {c?.retryInMs && c.state !== 'connected' && (
            <p className="mt-1 text-xs text-ink-400">
              Yeniden deneme ≈ {Math.round(c.retryInMs / 1000)} sn içinde · deneme {c.attempts}
            </p>
          )}
          {c?.roomId && <p className="mt-1 text-xs text-ink-500">Oda: {c.roomId}</p>}
          <div className="mt-4 border-t border-ink-800 pt-3">
            <Toggle
              label="Simülasyon modu"
              hint="Sahte izleyici, yorum, hediye ve beğeni üretir. Gerçek bağlantıyla birlikte de çalışabilir."
              checked={settings.simulation.enabled}
              onChange={(v) => patchSettings({ simulation: { enabled: v } })}
            />
            <Toggle
              label="Otomatik yeniden bağlan"
              hint="Bağlantı koparsa artan aralıklarla yeniden dener; yayıncı çevrimdışıysa 30 sn'de bir kontrol eder."
              checked={settings.tiktok.autoReconnect}
              onChange={(v) => patchSettings({ tiktok: { autoReconnect: v } })}
            />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-ink-500">
            Bağlantı, resmî olmayan TikTok-Live-Connector ile ayrı bir süreçte çalışır. TikTok protokolü değişirse bağlantı bozulabilir; oyun ve simülasyon etkilenmez.
          </p>
        </Card>

        <Card
          title="Yayın ekranı"
          actions={
            <Button small onClick={() => setPreview((p) => !p)}>
              {preview ? 'Önizlemeyi kapat' : 'Önizleme'}
            </Button>
          }
        >
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg bg-ink-950 px-3 py-2 text-sky-300">{`${location.origin}/overlay`}</code>
              <Button small onClick={() => navigator.clipboard?.writeText(`${location.origin}/overlay`)}>
                Kopyala
              </Button>
            </div>
            <p className="text-xs text-ink-400">OBS / TikTok LIVE Studio → Tarayıcı kaynağı · 1080×1920 (dikey) veya 1920×1080 (yatay) · 60 FPS · “Sesi OBS ile kontrol et” açık.</p>
          </div>
          {preview && (
            <div className="mt-3 flex justify-center">
              <iframe title="Önizleme" src="/overlay?preview=1&layout=portrait" className="rounded-xl border border-ink-700" style={{ width: 270, height: 480 }} />
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card title="Canlı olay akışı">
          <LiveFeed />
        </Card>
        <div className="space-y-6">
          <Card title="Son hediyeler">
            {gifts.length === 0 ? (
              <p className="text-sm text-ink-500">Henüz hediye yok</p>
            ) : (
              <ul className="scrollbar-thin max-h-56 space-y-1.5 overflow-y-auto text-sm">
                {gifts.map((g, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-ink-800/60 px-3 py-1.5">
                    <span className="truncate">
                      <b className="text-white">{g.displayName}</b> · {g.giftName} ×{g.count}
                    </span>
                    <span className="shrink-0 text-xs text-ink-400">{timeAgo(g.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Halaydakiler">
            <CapacityControl compact />
            <ul className="scrollbar-thin mt-2 max-h-56 space-y-1 overflow-y-auto text-sm">
              {state?.chain.map((p, i) => (
                <li key={p.userId} className="flex items-center justify-between gap-2 px-1">
                  <span className="truncate">
                    <span className="mr-2 text-ink-500">{i + 1}.</span>
                    {p.userId === state.leaderId && '👑 '}
                    <span className="text-white">{p.displayName}</span>
                  </span>
                  {p.giftValue > 0 && <span className="text-xs text-amber-300">{p.giftValue} jeton</span>}
                </li>
              ))}
              {!state?.chain.length && <li className="text-ink-500">Halay boş — izleyiciler HALAY yazınca katılır.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
