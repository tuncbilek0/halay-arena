import { useEffect, useRef, useState } from 'react';
import { GAME_MODE_LABELS, isTeamMode, type GameMode, type HalatSettings, type HalatTeamId } from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Badge, Button, Card, NumberInput, Select, Stat, TextInput, Toggle } from '../ui';

const TEAMS: HalatTeamId[] = ['red', 'blue'];

const MODE_INFO: Record<GameMode, { icon: string; desc: string }> = {
  halay: { icon: '💃', desc: 'İzleyiciler HALAY yazarak halaya katılır; beğeni hedefi ve sahne şovları.' },
  halat: { icon: '🪢', desc: 'İki takım ipi çeker; yorum ve beğeniler takımına güç verir.' },
  bilek: { icon: '💪', desc: 'Halat çekmenin takımlarıyla: her takımın en çok güç veren izleyicisi masaya oturur; yorum ve beğeniler bileği yatırır.' },
  cuval: { icon: '🏁', desc: 'YARIŞ yazan çuvala girer; beğeni ve yorumlarla zıplayarak koşar. İlk üç kürsüye çıkar.' },
  ankara: { icon: '🥄', desc: 'Halkadakiler eğilip alkış çalar, ortada iki kişi kaşıkla oynar. OYNA / HALAY yazan katılır.' },
  ramy: { icon: '🪨', desc: 'TAŞLA yazan ihramlı hacı olarak sırayla cemrelere yedişer taş atar; taş sayısı isminde görünür. Müzik ve gösteri yok.' },
  tavaf: { icon: '🕋', desc: "TAVAF yazan ihramlı hacı olarak Kâbe'yi tavaf eder; şavt sayısı isminde görünür. Müzik ve gösteri yok." },
};

/** Seytan taslama ayarlari (mod seciliyken gorunur) */
function RamySettingsBox() {
  const r = useAdmin((s) => s.settings!.ramy);
  const [hint, setHint] = useState(r.joinHint);
  const [title, setTitle] = useState(r.title);
  useEffect(() => setHint(r.joinHint), [r.joinHint]);
  useEffect(() => setTitle(r.title), [r.title]);
  const set = (patch: Record<string, unknown>, ok?: string) => patchSettings({ ramy: patch }, ok);
  const n = r.jamarat === 1 ? 1 : 3;
  const total = Math.round(14 + n * r.pebbles * r.throwSec + (n - 1) * 14);
  return (
    <div className="mt-4 rounded-2xl border border-ink-700 bg-ink-800/40 p-4">
      <div className="mb-2 text-sm font-semibold text-white">🪨 Şeytan taşlama ayarları</div>
      <div className="flex items-end gap-2">
        <TextInput className="w-56" label="Başlık" value={title} onChange={setTitle} onEnter={() => set({ title }, 'Kaydedildi')} />
        <TextInput className="flex-1" label="Yayın ekranındaki katılım çağrısı" value={hint} onChange={setHint} onEnter={() => set({ joinHint: hint }, 'Kaydedildi')} />
        <Button small tone="primary" className="mb-2" disabled={hint === r.joinHint && title === r.title} onClick={() => set({ joinHint: hint, title }, 'Kaydedildi')}>
          Kaydet
        </Button>
      </div>
      <div className="grid gap-x-4 sm:grid-cols-2 xl:grid-cols-4">
        <Select
          label="Cemreler"
          value={String(r.jamarat)}
          options={[
            { value: '3', label: 'Teşrik günleri: üç cemre' },
            { value: '1', label: 'Bayramın 1. günü: yalnız Akabe' },
          ]}
          onChange={(v) => set({ jamarat: Number(v) })}
        />
        <NumberInput label="Cemre başına taş" value={r.pebbles} min={1} max={21} onCommit={(v) => set({ pebbles: Math.round(v) })} />
        <NumberInput label="İki taş arası (sn)" value={r.throwSec} min={1.5} max={30} step={0.5} onCommit={(v) => set({ throwSec: v })} />
        <NumberInput label="Kalabalık (isimsiz hacı)" value={r.crowd} min={0} max={150} onCommit={(v) => set({ crowd: Math.round(v) })} />
      </div>
      <Toggle
        checked={r.leaveAfter}
        onChange={(v) => set({ leaveAfter: v })}
        label="Taşlamayı tamamlayan ayrılsın, sıradaki girsin"
        hint={`Bir taşlama yaklaşık ${Math.round(total / 6) / 10} dakika sürer (${n * r.pebbles} taş).`}
      />
      <Toggle
        checked={r.music}
        onChange={(v) => set({ music: v })}
        label="Müzik çalsın"
        hint="Kapalıyken yalnızca hafif kalabalık uğultusu ve katılımcıların taş sesleri duyulur."
      />
      <p className="mt-1 text-xs leading-relaxed text-ink-500">
        Katılımcı girişten ilk cemreye yürür, havuz kenarında duvara dönüp taşlarını atar ve sıradaki cemreye geçer (Küçük → Orta → Akabe). Şeytanı
        temsil eden bir figür yoktur; cemreler gerçekte olduğu gibi taş duvarlardır. Bu modda dans, figür, konfeti, havai fişek, beğeni hedefi ve dönüşümlü
        katılım yoktur.
      </p>
    </div>
  );
}

/** Kabe tavafi ayarlari (mod seciliyken gorunur) */
function TavafSettingsBox() {
  const t = useAdmin((s) => s.settings!.tavaf);
  const [hint, setHint] = useState(t.joinHint);
  const [title, setTitle] = useState(t.title);
  useEffect(() => setHint(t.joinHint), [t.joinHint]);
  useEffect(() => setTitle(t.title), [t.title]);
  const set = (patch: Record<string, unknown>, ok?: string) => patchSettings({ tavaf: patch }, ok);
  const total = Math.round((t.lapSec * t.laps) / 60);
  return (
    <div className="mt-4 rounded-2xl border border-ink-700 bg-ink-800/40 p-4">
      <div className="mb-2 text-sm font-semibold text-white">🕋 Kâbe tavafı ayarları</div>
      <div className="flex items-end gap-2">
        <TextInput className="w-56" label="Başlık" value={title} onChange={setTitle} onEnter={() => set({ title }, 'Kaydedildi')} />
        <TextInput className="flex-1" label="Yayın ekranındaki katılım çağrısı" value={hint} onChange={setHint} onEnter={() => set({ joinHint: hint }, 'Kaydedildi')} />
        <Button small tone="primary" className="mb-2" disabled={hint === t.joinHint && title === t.title} onClick={() => set({ joinHint: hint, title }, 'Kaydedildi')}>
          Kaydet
        </Button>
      </div>
      <div className="grid gap-x-4 sm:grid-cols-3">
        <NumberInput label="Bir şavt süresi (sn)" value={t.lapSec} min={15} max={900} onCommit={(v) => set({ lapSec: Math.round(v) })} />
        <NumberInput label="Şavt sayısı" value={t.laps} min={1} max={21} onCommit={(v) => set({ laps: Math.round(v) })} />
        <NumberInput label="Kalabalık (isimsiz hacı)" value={t.crowd} min={0} max={150} onCommit={(v) => set({ crowd: Math.round(v) })} />
      </div>
      <Toggle
        checked={t.leaveAfter}
        onChange={(v) => set({ leaveAfter: v })}
        label="Tavafını tamamlayan ayrılsın, sıradaki girsin"
        hint={`Bir tavaf yaklaşık ${total} dakika sürer. Kapalıysa tamamlayan yürümeye devam eder (isminde ✓ görünür).`}
      />
      <Toggle
        checked={t.music}
        onChange={(v) => set({ music: v })}
        label="Müzik çalsın"
        hint="Kapalıyken yalnızca hafif kalabalık uğultusu duyulur. Açarsanız Ses & spiker sayfasındaki seçim (ör. ilahi çalma listesi) çalar."
      />
      <p className="mt-1 text-xs leading-relaxed text-ink-500">
        Katılımcılar Hacerü'l-Esved hizasından başlar, Kâbe'nin etrafında saat yönünün tersine yürür; Hacerü'l-Esved hizasında sağ elini kaldırarak
        selamlar. Bu modda dans, figür, konfeti, havai fişek, beğeni hedefi ve dönüşümlü katılım yoktur; hediyeler gönderenin ismini altın "dua" etiketiyle
        öne çıkarır ve spiker teşekkür eder.
      </p>
    </div>
  );
}

/** Ankara havasi ayarlari (mod seciliyken gorunur) */
function AnkaraSettingsBox() {
  const a = useAdmin((s) => s.settings!.ankara);
  const safeMode = useAdmin((s) => s.settings!.game.tiktokSafe);
  const overlayBoard = useAdmin((s) => s.settings!.overlay.showGiftBoard !== false);
  const [hint, setHint] = useState(a.joinHint);
  useEffect(() => setHint(a.joinHint), [a.joinHint]);
  const set = (patch: Record<string, unknown>, ok?: string) => patchSettings({ ankara: patch }, ok);
  return (
    <div className="mt-4 rounded-2xl border border-ink-700 bg-ink-800/40 p-4">
      <div className="mb-2 text-sm font-semibold text-white">🥄 Ankara havası ayarları</div>
      <div className="grid gap-x-4 md:grid-cols-[2fr_1fr_1fr]">
        <div className="flex items-end gap-2">
          <TextInput className="flex-1" label="Yayın ekranındaki katılım çağrısı" value={hint} onChange={setHint} onEnter={() => set({ joinHint: hint }, 'Kaydedildi')} />
          <Button small tone="primary" className="mb-2" disabled={hint === a.joinHint} onClick={() => set({ joinHint: hint }, 'Kaydedildi')}>
            Kaydet
          </Button>
        </div>
        <NumberInput label="Ortadaki 2. kişi değişimi (sn)" value={a.rotateSec} min={5} max={600} onCommit={(v) => set({ rotateSec: v })} />
        <NumberInput label="Hediye gönderen ortada (sn)" value={a.giftSec} min={3} max={600} onCommit={(v) => set({ giftSec: v })} />
      </div>
      <Toggle checked={a.musicians} onChange={(v) => set({ musicians: v })} label="Davul-zurna halkanın arkasında çalsın" />
      <Toggle
        checked={a.topGifterCenter !== false}
        onChange={(v) => set({ topGifterCenter: v })}
        label={safeMode ? "Hediye sıralamasının 1.'si ortada oynasın (TikTok uyumlu modda uygulanmaz)" : "Hediye sıralamasının 1.'si ortada oynasın"}
        hint="Bu yayında en çok jeton değerinde hediye gönderen meydanın yıldızıdır; eşitse en son gönderen. Kapalıysa sıranın başı (halay başı)."
      />
      <Toggle
        checked={overlayBoard}
        onChange={(v) => patchSettings({ overlay: { showGiftBoard: v } })}
        label="Yayın ekranında hediye sıralaması"
        hint="İlk 3 (yatayda 5) kişi ve jeton toplamları; halay modunda da görünür."
      />
      <div className="mt-1">
        <Button
          small
          onClick={() => {
            if (confirm('Hediye sıralaması sıfırlansın mı?')) return run('POST', '/api/admin/game/reset-gift-board', {}, 'Hediye sıralaması sıfırlandı');
          }}
        >
          Hediye sıralamasını sıfırla
        </Button>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink-500">
        Ortadaki ilk kişi "meydanın yıldızı"dır: hediye sıralamasının 1.'si (ayar kapalıysa sıranın başı). İkinci kişi: özel dans hediyesi gönderen, yoksa
        yeni hediye gönderen (hediye süresi boyunca), yoksa hediye gönderenler sırayla, hiç yoksa katılımcılar sırayla. Mekân, ışık, tempo ve müzik Sahne / Ses sayfalarından ortak ayarlanır.
      </p>
    </div>
  );
}

/** Oyun modu secici (Canli yayin ve Halat cekme sayfalarinda) */
export function ModeSwitch() {
  const mode = useAdmin((s) => s.settings!.mode);
  return (
    <Card title="Oyun modu">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        {(Object.keys(GAME_MODE_LABELS) as GameMode[]).map((m) => (
          <button
            key={m}
            onClick={() => {
              if (m === mode) return;
              void patchSettings({ mode: m }, `Oyun modu: ${GAME_MODE_LABELS[m]}`);
            }}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
              mode === m ? 'border-accent bg-accent/10 ring-1 ring-accent/40' : 'border-ink-700 bg-ink-800/50 hover:border-ink-500'
            }`}
          >
            <span className="text-3xl">{MODE_INFO[m].icon}</span>
            <span>
              <span className="flex items-center gap-2 text-base font-semibold text-white">
                {GAME_MODE_LABELS[m]}
                {mode === m && <Badge tone="green">Yayında</Badge>}
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-ink-400">{MODE_INFO[m].desc}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-500">
        Yayın ekranı adresi değişmez; mod değişince açık olan yayın ekranları birkaç saniye içinde yeni oyuna geçer.
      </p>
      {mode === 'ankara' && <AnkaraSettingsBox />}
      {mode === 'tavaf' && <TavafSettingsBox />}
      {mode === 'ramy' && <RamySettingsBox />}
    </Card>
  );
}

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

const STATUS_LABEL: Record<string, [string, 'green' | 'amber' | 'gray' | 'blue']> = {
  waiting: ['Takım bekleniyor', 'gray'],
  running: ['Tur sürüyor', 'green'],
  won: ['Mola', 'blue'],
  paused: ['Duraklatıldı', 'amber'],
};

/** Takim adi / rengi / anahtar kelimeleri (kaydet dugmesiyle) */
function TeamEditor({ team }: { team: HalatTeamId }) {
  const t = useAdmin((s) => s.settings!.halat.teams[team]);
  const [name, setName] = useState(t.name);
  const [color, setColor] = useState(t.color);
  const [keywords, setKeywords] = useState(t.keywords.join(', '));
  useEffect(() => {
    setName(t.name);
    setColor(t.color);
    setKeywords(t.keywords.join(', '));
  }, [t]);
  const dirty = name !== t.name || color !== t.color || keywords !== t.keywords.join(', ');
  const save = () => {
    const list = keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    return patchSettings({ halat: { teams: { [team]: { name: name.trim(), color, keywords: list } } } }, `${name} takımı kaydedildi`);
  };
  return (
    <div className="rounded-2xl border border-ink-700 bg-ink-800/40 p-4" style={{ borderColor: `${t.color}66` }}>
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
        <span className="h-3 w-3 rounded-full" style={{ background: t.color }} />
        {team === 'red' ? 'Sol takım' : 'Sağ takım'}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <TextInput label="Takım adı" value={name} onChange={setName} />
        <label className="block py-1.5">
          <span className="mb-1 block text-sm text-ink-200">Renk</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-[38px] w-16 cursor-pointer rounded-xl border border-ink-600 bg-ink-800 p-1" />
        </label>
      </div>
      <TextInput label="Katılım kelimeleri (virgülle)" value={keywords} onChange={setKeywords} placeholder="KIRMIZI, 1" />
      <p className="text-xs text-ink-500">Büyük/küçük harf ve Türkçe karakter farkı önemsizdir. 3+ harfli kelimeler yorumun başında da geçebilir ("Kırmızı takım!").</p>
      <div className="mt-3 flex justify-end">
        <Button small tone="primary" disabled={!dirty} onClick={save}>
          Kaydet
        </Button>
      </div>
    </div>
  );
}

export function HalatPage() {
  const s = useAdmin((x) => x.settings!.halat);
  const mode = useAdmin((x) => x.settings!.mode);
  const safeMode = useAdmin((x) => x.settings!.game.tiktokSafe);
  const h = useAdmin((x) => x.halat);
  const catalog = useAdmin((x) => x.catalog);
  const now = useNow();
  const set = (patch: Partial<HalatSettings>) => patchSettings({ halat: patch });
  const test = (team: HalatTeamId, kind: string, extra: Record<string, unknown> = {}) => run('POST', '/api/admin/halat/test', { team, kind, ...extra });
  const bigGift = [...catalog].filter((g) => g.diamondCount >= 99).sort((a, b) => a.diamondCount - b.diamondCount)[0];
  const smallGift = [...catalog].filter((g) => g.diamondCount >= 1).sort((a, b) => a.diamondCount - b.diamondCount)[0];
  const [label, tone] = STATUS_LABEL[h?.status ?? 'waiting'];
  // Sunucu ile tarayici saati arasindaki fark (durum her geldiginde guncellenir)
  const offset = useRef(0);
  useEffect(() => {
    if (h) offset.current = h.serverTime - Date.now();
  }, [h?.serverTime]);
  const remaining = h ? (h.endsAt - (now + offset.current)) / 1000 : 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Halat çekme ve bilek güreşi</h1>
          <p className="text-sm text-ink-400">İki takım: takımlar, süre, güç değerleri ve tur kontrolü (iki oyun da bu ayarları kullanır)</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button tone="success" onClick={() => run('POST', '/api/admin/halat/new-round', {}, 'Yeni tur başladı')}>
            ▶ Yeni tur
          </Button>
          <Button
            tone="warn"
            onClick={() => {
              if (confirm('Skorlar sıfırlansın mı? Takımlar korunur, 1. tur yeniden başlar.')) return run('POST', '/api/admin/halat/reset-scores', {}, 'Skorlar sıfırlandı');
            }}
          >
            Skorları sıfırla
          </Button>
          <Button
            tone="danger"
            onClick={() => {
              if (confirm('Herkes takımlardan çıkarılsın ve skorlar sıfırlansın mı?')) return run('POST', '/api/admin/halat/reset-all', {}, 'Takımlar boşaltıldı');
            }}
          >
            ↺ Her şeyi sıfırla
          </Button>
        </div>
      </header>

      {!isTeamMode(mode) && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          Yayında şu an <b>{GAME_MODE_LABELS[mode]}</b> modu var. Bu takım oyunlarını yayına almak için aşağıdan <b>Halat çekme</b> ya da <b>Bilek güreşi</b> modunu seçin.
        </div>
      )}
      {mode === 'bilek' && (
        <div className="rounded-2xl border border-ink-700 bg-ink-800/40 p-4 text-sm text-ink-300">
          💪 <b>Bilek güreşi</b>: her turun başında takımların en çok güç vermiş üyesi masaya oturur ve tur boyunca değişmez (takımda kimse yoksa isimsiz pehlivan).
          Diğer üyeler pehlivanın arkasında tezahürat eder (ekranda takım başına en fazla 6). Takımlar, süre ve güç değerleri aşağıdaki halat ayarlarıdır;
          "Bayrak hızı" burada bileğin masaya yatma süresidir.
        </div>
      )}
      <ModeSwitch />

      {/* Canli durum */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Durum" value={<Badge tone={tone}>{label}</Badge>} sub={h ? `${h.round}. tur` : '—'} />
        <Stat label={h?.status === 'won' ? 'Yeni tura' : 'Kalan süre'} value={h && (h.status === 'running' || h.status === 'won') ? fmt(remaining) : '—'} />
        {TEAMS.map((t) => {
          const team = h?.teams[t];
          return (
            <Stat
              key={t}
              label={team?.name ?? s.teams[t].name}
              value={`${team?.score ?? 0} galibiyet`}
              sub={`${team?.count ?? 0} kişi · bu tur güç ${team?.power ?? 0}`}
              accent={team?.color ?? s.teams[t].color}
            />
          );
        })}
      </div>

      {h && (
        <Card title="İp durumu">
          <div className="relative overflow-hidden rounded-full bg-ink-800" style={{ height: 32 }}>
            <div className="absolute inset-y-0 left-0" style={{ width: '6%', background: h.teams.red.color }} />
            <div className="absolute inset-y-0 right-0" style={{ width: '6%', background: h.teams.blue.color }} />
            <div className="absolute inset-y-0 left-1/2 bg-white/60" style={{ width: 2 }} />
            <div
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-amber-400 transition-[left] duration-300"
              style={{ width: 24, height: 24, left: `${((h.rope + 1) / 2) * 100}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between text-xs text-ink-400">
            <span>{h.teams.red.name} çizgisi</span>
            <span>Orta</span>
            <span>{h.teams.blue.name} çizgisi</span>
          </div>
        </Card>
      )}

      <Card title="Takımlar">
        <div className="grid gap-4 lg:grid-cols-2">
          {TEAMS.map((t) => (
            <TeamEditor key={t} team={t} />
          ))}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Tur ve süre">
          <div className="grid gap-x-4 sm:grid-cols-2">
            <NumberInput label="Tur süresi (sn)" value={s.roundSec} min={20} max={1800} onCommit={(v) => set({ roundSec: v })} />
            <NumberInput label="Turlar arası mola (sn)" value={s.breakSec} min={3} max={120} onCommit={(v) => set({ breakSec: v })} />
            <NumberInput label="Bayrak hızı (sn)" value={s.pullSec} min={5} max={300} onCommit={(v) => set({ pullSec: v })} />
            <NumberInput label="Ekranda takım başına çekici" value={s.visiblePerTeam} min={2} max={20} onCommit={(v) => set({ visiblePerTeam: v })} />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            Bayrak hızı: tek takım tam güçle çekerken bayrağın kendi çizgisine ulaşma süresi. Büyütürseniz turlar daha uzun ve çekişmeli olur.
            Ekrana sığmayan üyeler yine takımdadır ve güçleri sayılır.
          </p>
          <div className="mt-2">
            <Toggle checked={s.autoNext} onChange={(v) => set({ autoNext: v })} label="Mola bitince yeni tur otomatik başlasın" hint="Kapalıysa yeni turu buradan siz başlatırsınız" />
          </div>
        </Card>

        <Card title="Güç değerleri">
          {safeMode && (
            <p className="mb-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">TikTok uyumlu mod açık: hediyeler (jeton gücü, büyük hediye sıçraması, takıma yazılma) uygulanmaz.</p>
          )}
          <div className="grid gap-x-4 sm:grid-cols-2">
            <NumberInput label="Beğeni başına" value={s.likePower} min={0} max={1000} step={0.5} onCommit={(v) => set({ likePower: v })} />
            <NumberInput label="Yorum başına (kişi başı 2 sn'de bir)" value={s.commentPower} min={0} max={1000} onCommit={(v) => set({ commentPower: v })} />
            <NumberInput label="Hediye: jeton başına" value={s.coinPower} min={0} max={1000} onCommit={(v) => set({ coinPower: v })} />
            <NumberInput label="Takip" value={s.followPower} min={0} max={10000} onCommit={(v) => set({ followPower: v })} />
            <NumberInput label="Paylaşım" value={s.sharePower} min={0} max={10000} onCommit={(v) => set({ sharePower: v })} />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            Takım seçmeden hediye gönderen kişi otomatik olarak az kişili takıma yazılır. 99 jeton ve üzeri hediyeler bayrağı anında bir miktar kaydırır.
          </p>
        </Card>
      </div>

      <Card title="Test (sahte olaylar)">
        {!isTeamMode(mode) && <p className="mb-3 text-sm text-amber-300">Test için önce Halat çekme ya da Bilek güreşi modunu seçin.</p>}
        <div className="grid gap-4 lg:grid-cols-2">
          {TEAMS.map((t) => (
            <div key={t} className="rounded-2xl border border-ink-700 bg-ink-800/40 p-4" style={{ borderColor: `${s.teams[t].color}55` }}>
              <div className="mb-3 text-sm font-semibold text-white">{s.teams[t].name}</div>
              <div className="flex flex-wrap gap-2">
                <Button small onClick={() => test(t, 'join', { count: 1 })}>+1 katılımcı</Button>
                <Button small onClick={() => test(t, 'join', { count: 5 })}>+5 katılımcı</Button>
                <Button small onClick={() => test(t, 'comment', { count: 1 })}>💬 Yorum</Button>
                <Button small onClick={() => test(t, 'like', { count: 30 })}>❤️ 30 beğeni</Button>
                <Button small onClick={() => test(t, 'follow')}>➕ Takip</Button>
                <Button small onClick={() => test(t, 'share')}>↗️ Paylaşım</Button>
                {smallGift && <Button small onClick={() => test(t, 'gift', { giftId: smallGift.giftId, count: 5 })}>🎁 {smallGift.name} x5</Button>}
                {bigGift && <Button small tone="warn" onClick={() => test(t, 'gift', { giftId: bigGift.giftId, count: 1 })}>💥 {bigGift.name}</Button>}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {h && (
        <Card title="Takım üyeleri">
          <div className="grid gap-4 lg:grid-cols-2">
            {TEAMS.map((t) => {
              const team = h.teams[t];
              return (
                <div key={t}>
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span className="font-semibold" style={{ color: team.color }}>
                      {team.name}
                    </span>
                    <span className="text-ink-400">{team.count} kişi{team.count > team.members.length ? ` (ilk ${team.members.length} gösteriliyor)` : ''}</span>
                  </div>
                  <div className="scrollbar-thin max-h-[360px] space-y-1 overflow-y-auto">
                    {team.members.length === 0 && <div className="rounded-xl bg-ink-800/50 p-3 text-center text-xs text-ink-500">Henüz kimse yok</div>}
                    {team.members.map((m, i) => (
                      <div key={m.userId} className="flex items-center gap-2 rounded-xl bg-ink-800/50 px-3 py-1.5 text-sm">
                        <span className="w-6 text-ink-500">{i + 1}.</span>
                        <span className="min-w-0 flex-1 truncate text-white">{m.displayName}</span>
                        <span className="font-mono text-amber-300">{m.power}</span>
                        <Button small onClick={() => run('POST', `/api/admin/halat/remove/${encodeURIComponent(m.userId)}`, {}, 'Takımdan çıkarıldı')}>
                          Çıkar
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
