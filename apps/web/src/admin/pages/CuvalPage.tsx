import { useEffect, useRef, useState } from 'react';
import { GAME_MODE_LABELS, type CuvalSettings } from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Badge, Button, Card, NumberInput, Stat, TextInput, Toggle } from '../ui';
import { ModeSwitch } from './HalatPage';

const STATUS_LABEL: Record<string, [string, 'green' | 'amber' | 'gray' | 'blue']> = {
  waiting: ['Yarışçı bekleniyor', 'gray'],
  lobby: ['Kulvarlar açık', 'amber'],
  countdown: ['Geri sayım', 'amber'],
  running: ['Yarış sürüyor', 'green'],
  finished: ['Kürsü / ara', 'blue'],
};

function fmt(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function useNow(ms = 500): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Baslik, katilim cagrisi ve katilim kelimeleri (kaydet dugmesiyle) */
function TextsBox() {
  const c = useAdmin((s) => s.settings!.cuval);
  const [title, setTitle] = useState(c.title);
  const [hint, setHint] = useState(c.joinHint);
  const [keywords, setKeywords] = useState(c.keywords.join(', '));
  useEffect(() => {
    setTitle(c.title);
    setHint(c.joinHint);
    setKeywords(c.keywords.join(', '));
  }, [c.title, c.joinHint, c.keywords]);
  const dirty = title !== c.title || hint !== c.joinHint || keywords !== c.keywords.join(', ');
  const save = () => {
    const list = keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 6);
    if (!list.length) return;
    return patchSettings({ cuval: { title: title.trim(), joinHint: hint.trim(), keywords: list } }, 'Kaydedildi');
  };
  return (
    <Card title="Yazılar ve katılım">
      <div className="grid gap-x-4 md:grid-cols-[1fr_2fr]">
        <TextInput label="Başlık" value={title} onChange={setTitle} />
        <TextInput label="Yayın ekranındaki katılım çağrısı" value={hint} onChange={setHint} />
      </div>
      <TextInput label="Katılım kelimeleri (virgülle)" value={keywords} onChange={setKeywords} placeholder="YARIŞ, ÇUVAL" />
      <p className="text-xs text-ink-500">
        Büyük/küçük harf ve Türkçe karakter farkı önemsizdir. 3+ harfli kelimeler yorumun başında da geçebilir ("Yarış!", "yarış kadın"). Yarışçı
        "YARIŞ KADIN" / "YARIŞ ERKEK" yazarak karakterini seçebilir.
      </p>
      <div className="mt-3 flex justify-end">
        <Button small tone="primary" disabled={!dirty} onClick={save}>
          Kaydet
        </Button>
      </div>
    </Card>
  );
}

export function CuvalPage() {
  const s = useAdmin((x) => x.settings!.cuval);
  const mode = useAdmin((x) => x.settings!.mode);
  const safeMode = useAdmin((x) => x.settings!.game.tiktokSafe);
  const c = useAdmin((x) => x.cuval);
  const catalog = useAdmin((x) => x.catalog);
  const now = useNow();
  const set = (patch: Partial<CuvalSettings>) => patchSettings({ cuval: patch });
  const test = (kind: string, extra: Record<string, unknown> = {}) => run('POST', '/api/admin/cuval/test', { kind, ...extra });
  const bigGift = [...catalog].filter((g) => g.diamondCount >= 99).sort((a, b) => a.diamondCount - b.diamondCount)[0];
  const smallGift = [...catalog].filter((g) => g.diamondCount >= 1).sort((a, b) => a.diamondCount - b.diamondCount)[0];
  const [label, tone] = STATUS_LABEL[c?.status ?? 'waiting'];
  const offset = useRef(0);
  useEffect(() => {
    if (c) offset.current = c.serverTime - Date.now();
  }, [c?.serverTime]);
  const remaining = c ? (c.endsAt - (now + offset.current)) / 1000 : 0;
  const humans = c?.runners.filter((r) => !r.bot) ?? [];
  const ranked = c ? [...c.runners].sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || b.pos - a.pos) : [];
  const timeLabel = c?.status === 'lobby' ? 'Başlamasına' : c?.status === 'running' ? 'Kalan süre' : c?.status === 'finished' ? 'Yeni yarışa' : 'Süre';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Çuval yarışı</h1>
          <p className="text-sm text-ink-400">Kulvarlar, pist, hız ve güç değerleri, yarış kontrolü</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button tone="success" disabled={c?.status !== 'lobby'} onClick={() => run('POST', '/api/admin/cuval/start-now', {}, 'Geri sayım başladı')}>
            ▶ Hemen başlat
          </Button>
          <Button onClick={() => run('POST', '/api/admin/cuval/new-race', {}, 'Yeni yarış açıldı')}>↻ Yeni yarış</Button>
          <Button
            tone="warn"
            onClick={() => {
              if (confirm('Şampiyonlar listesi sıfırlansın mı?')) return run('POST', '/api/admin/cuval/reset-champions', {}, 'Şampiyonlar sıfırlandı');
            }}
          >
            Şampiyonları sıfırla
          </Button>
          <Button
            tone="danger"
            onClick={() => {
              if (confirm('Herkes yarıştan çıkarılsın ve şampiyonlar sıfırlansın mı?')) return run('POST', '/api/admin/cuval/reset-all', {}, 'Yarış sıfırlandı');
            }}
          >
            ↺ Her şeyi sıfırla
          </Button>
        </div>
      </header>

      {mode !== 'cuval' && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          Yayında şu an <b>{GAME_MODE_LABELS[mode]}</b> modu var. Çuval yarışını yayına almak için aşağıdan <b>Çuval yarışı</b> modunu seçin.
        </div>
      )}
      <ModeSwitch />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Durum" value={<Badge tone={tone}>{label}</Badge>} sub={c && c.race > 0 ? `${c.race}. yarış` : '—'} />
        <Stat label={timeLabel} value={c && c.status !== 'waiting' && c.status !== 'countdown' ? fmt(remaining) : '—'} />
        <Stat label="Yarışçılar" value={`${humans.length} / ${s.lanes}`} sub={c ? `${c.runners.length - humans.length} köylü · ${c.waiting} kişi sırada` : '—'} />
        <Stat label="Şampiyon" value={c?.champions[0]?.displayName ?? '—'} sub={c?.champions[0] ? `${c.champions[0].wins} galibiyet` : 'Henüz kazanan yok'} />
      </div>

      {c && ranked.length > 0 && (
        <Card title="Kulvarlar">
          <div className="space-y-1.5">
            {ranked.map((r, i) => (
              <div key={r.userId} className="flex items-center gap-3 rounded-xl bg-ink-800/50 px-3 py-1.5 text-sm">
                <span className="w-6 text-ink-500">{r.place ?? i + 1}.</span>
                <span className={`w-44 truncate ${r.bot ? 'text-ink-400' : 'text-white'}`}>
                  {r.displayName} {r.bot && <span className="text-xs text-ink-500">(köylü)</span>}
                </span>
                <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-ink-700">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-amber-400 transition-[width] duration-300" style={{ width: `${Math.min(100, (r.pos / c.trackM) * 100)}%` }} />
                </div>
                <span className="w-20 text-right font-mono text-amber-300">{r.timeMs !== undefined ? `${(r.timeMs / 1000).toFixed(1)} sn` : `${r.pos.toFixed(1)} m`}</span>
                {!r.bot ? (
                  <Button small onClick={() => run('POST', `/api/admin/cuval/remove/${encodeURIComponent(r.userId)}`, {}, 'Yarıştan çıkarıldı')}>
                    Çıkar
                  </Button>
                ) : (
                  <span className="w-[54px]" />
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      <TextsBox />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Pist ve süreler">
          <div className="grid gap-x-4 sm:grid-cols-2">
            <NumberInput label="Kulvar sayısı" value={s.lanes} min={2} max={10} onCommit={(v) => set({ lanes: Math.round(v) })} />
            <NumberInput label="Pist uzunluğu (m)" value={s.trackM} min={15} max={80} onCommit={(v) => set({ trackM: v })} />
            <NumberInput label="Katılım bekleme (sn)" value={s.lobbySec} min={3} max={120} onCommit={(v) => set({ lobbySec: Math.round(v) })} />
            <NumberInput label="En uzun yarış (sn)" value={s.maxRaceSec} min={20} max={300} onCommit={(v) => set({ maxRaceSec: Math.round(v) })} />
            <NumberInput label="Kürsü / ara (sn)" value={s.breakSec} min={4} max={60} onCommit={(v) => set({ breakSec: Math.round(v) })} />
          </div>
          <Toggle checked={s.autoNext} onChange={(v) => set({ autoNext: v })} label="Ara bitince yeni yarış otomatik açılsın" hint="Son 5 dakikada yorum, beğeni ya da hediyesi olanlar sıradaki yarışa girer." />
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            İlk "YARIŞ" yorumuyla kulvarlar açılır; bekleme süresi bitince ya da kulvarlar dolunca 3-2-1 geri sayımı başlar. Yarış sürerken katılanlar
            sıradaki yarışa girer. Kimse bitiremezse en uzun yarış süresinde en öndeki kazanır.
          </p>
        </Card>

        <Card title="Köylüler (yapay yarışçılar)">
          <Toggle checked={s.bots} onChange={(v) => set({ bots: v })} label="Boş kulvarlara köylüler girsin" hint="Tek kişi bile katılsa yarış dolu görünür; gerçek yarışçı gelince köylü yerini bırakır." />
          <div className="grid gap-x-4 sm:grid-cols-2">
            <NumberInput label="En az yarışçı (köylülerle)" value={s.minRunners} min={2} max={10} onCommit={(v) => set({ minRunners: Math.round(v) })} />
            <NumberInput label="Köylü hızı (m/sn)" value={s.botSpeed} min={0.1} max={4} step={0.1} onCommit={(v) => set({ botSpeed: v })} />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            Köylüler kürsüye çıkabilir ama şampiyonlar listesine yazılmaz. Hızlarını artırırsanız izleyicilerin onları geçmek için daha çok beğeni göndermesi
            gerekir.
          </p>
        </Card>

        <Card title="Hız ve güç değerleri">
          {safeMode && (
            <p className="mb-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">TikTok uyumlu mod açık: hediyeler (jeton mesafesi, turbo, sırada öncelik) uygulanmaz.</p>
          )}
          <div className="grid gap-x-4 sm:grid-cols-2">
            <NumberInput label="Desteksiz hız (m/sn)" value={s.baseSpeed} min={0} max={2} step={0.05} onCommit={(v) => set({ baseSpeed: v })} />
            <NumberInput label="Üst hız (m/sn)" value={s.maxSpeed} min={1} max={8} step={0.1} onCommit={(v) => set({ maxSpeed: v })} />
            <NumberInput label="Beğeni başına (m)" value={s.likePower} min={0} max={20} step={0.05} onCommit={(v) => set({ likePower: v })} />
            <NumberInput label="Yorum başına (m, 1,5 sn'de bir)" value={s.commentPower} min={0} max={50} step={0.1} onCommit={(v) => set({ commentPower: v })} />
            <NumberInput label="Hediye: jeton başına (m)" value={s.coinPower} min={0} max={50} step={0.1} onCommit={(v) => set({ coinPower: v })} />
            <NumberInput label="Takip (m)" value={s.followPower} min={0} max={100} onCommit={(v) => set({ followPower: v })} />
            <NumberInput label="Paylaşım (m)" value={s.sharePower} min={0} max={100} onCommit={(v) => set({ sharePower: v })} />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            Destekler "biriken mesafe"ye eklenir ve üst hızla koşulur; böylece bir anda çok beğeni gelse de yarışçı ışınlanmaz. 99 jeton ve üzeri hediye 4 saniye
            turbo verir (üst hız 1,4 kat). Yarışta olmayan birinin hediyesi onu sıradaki yarışta öne alır.
          </p>
        </Card>

        <Card title="Test (sahte olaylar)">
          {mode !== 'cuval' && <p className="mb-3 text-sm text-amber-300">Test için önce Çuval yarışı modunu seçin.</p>}
          <div className="flex flex-wrap gap-2">
            <Button small onClick={() => test('join', { count: 1 })}>+1 yarışçı</Button>
            <Button small onClick={() => test('join', { count: 5 })}>+5 yarışçı</Button>
            <Button small onClick={() => test('comment', { count: 1 })}>💬 Yorum</Button>
            <Button small onClick={() => test('like', { count: 15 })}>❤️ 15 beğeni</Button>
            <Button small onClick={() => test('like', { count: 60 })}>❤️ 60 beğeni</Button>
            <Button small onClick={() => test('follow')}>➕ Takip</Button>
            <Button small onClick={() => test('share')}>↗️ Paylaşım</Button>
            {smallGift && <Button small onClick={() => test('gift', { giftId: smallGift.giftId, count: 5 })}>🎁 {smallGift.name} x5</Button>}
            {bigGift && (
              <Button small tone="warn" onClick={() => test('gift', { giftId: bigGift.giftId, count: 1 })}>
                🚀 {bigGift.name} (turbo)
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-ink-500">Beğeni, yorum ve hediye testleri yarıştaki rastgele bir gerçek yarışçıya gider (yoksa yeni bir test yarışçısı katılır).</p>
        </Card>
      </div>
    </div>
  );
}
