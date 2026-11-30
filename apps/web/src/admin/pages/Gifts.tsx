import { useMemo, useState } from 'react';
import { ACTION_LABELS, FIGURE_LABELS, TAKI_LABELS, type ActionType, type GiftMatchKind, type GiftRule } from '@halay/shared';
import { run, useAdmin } from '../store';
import { Badge, Button, Card, NumberInput, Select, TextInput, Toggle } from '../ui';
// Not: Badge hem katalog tablosunda hem kural ozetinde kullanilir

const ACTIONS = (Object.keys(ACTION_LABELS) as ActionType[]).filter((a) => a !== 'none');
const MATCH: { value: GiftMatchKind; label: string }[] = [
  { value: 'giftId', label: 'Hediye kimliği' },
  { value: 'giftName', label: 'Hediye adı' },
  { value: 'diamondRange', label: 'Jeton aralığı' },
];

function variantsFor(a: ActionType): { value: string; label: string }[] {
  if (a === 'special_dance')
    return [
      { value: 'random', label: 'Rastgele' },
      { value: 'spin', label: 'Dönüş' },
      { value: 'kick', label: 'Tekme' },
      { value: 'shimmy', label: 'Kollar havada titreme' },
      { value: 'jump', label: 'Zıplama' },
    ];
  if (a === 'figure') return [{ value: 'random', label: 'Rastgele' }, ...Object.entries(FIGURE_LABELS).map(([value, label]) => ({ value, label }))];
  if (a === 'taki')
    return [
      { value: 'auto', label: 'Otomatik (hediye değerine göre)' },
      ...Object.entries(TAKI_LABELS).map(([value, label]) => ({ value, label: label.charAt(0).toLocaleUpperCase('tr-TR') + label.slice(1) })),
    ];
  return [];
}

function matchSummary(r: GiftRule): string {
  if (r.matchKind === 'giftId') return `Kimlik: ${r.giftId || '—'}`;
  if (r.matchKind === 'giftName') return `Ad: ${r.giftName || '—'}`;
  return `${r.minDiamonds ?? 0}${r.maxDiamonds ? `–${r.maxDiamonds}` : '+'} jeton`;
}

function RuleEditor({ rule, onChange, onDelete, startOpen }: { rule: GiftRule; onChange: (r: GiftRule) => void; onDelete: () => void; startOpen?: boolean }) {
  const catalog = useAdmin((s) => s.catalog);
  const [open, setOpen] = useState(!!startOpen);
  const up = (p: Partial<GiftRule>) => onChange({ ...rule, ...p });
  const variants = variantsFor(rule.action);
  if (!open) {
    return (
      <div className={`flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 ${rule.enabled ? 'border-ink-700 bg-ink-800/40' : 'border-ink-800 bg-ink-900/40 opacity-60'}`}>
        <span className="min-w-[180px] flex-1 font-medium text-white">{rule.label}</span>
        <Badge tone="gray">{matchSummary(rule)}</Badge>
        <Badge tone="pink">{ACTION_LABELS[rule.action]}</Badge>
        <span className="w-24 text-xs text-ink-400">öncelik {rule.priority}</span>
        <Toggle checked={rule.enabled} onChange={(v) => up({ enabled: v })} />
        <Button small onClick={() => setOpen(true)}>
          Düzenle
        </Button>
      </div>
    );
  }
  return (
    <div className={`rounded-2xl border p-4 ${rule.enabled ? 'border-accent/40 bg-ink-800/40' : 'border-ink-800 bg-ink-900/40 opacity-60'}`}>
      <div className="flex flex-wrap items-center gap-3">
        <TextInput className="min-w-[200px] flex-1" value={rule.label} onChange={(v) => up({ label: v })} placeholder="Kural adı" />
        <Toggle checked={rule.enabled} onChange={(v) => up({ enabled: v })} />
        <Button small onClick={() => setOpen(false)}>
          Kapat
        </Button>
        <Button small tone="danger" onClick={onDelete}>
          Sil
        </Button>
      </div>
      <div className="mt-2 grid gap-x-4 sm:grid-cols-2 xl:grid-cols-4">
        <Select<GiftMatchKind> label="Eşleşme" value={rule.matchKind} options={MATCH} onChange={(v) => up({ matchKind: v })} />
        {rule.matchKind === 'giftId' && (
          <Select
            label="Hediye"
            value={rule.giftId ?? ''}
            options={[{ value: '', label: 'Seçin…' }, ...catalog.map((g) => ({ value: g.giftId, label: `${g.name} (${g.diamondCount}) · ${g.giftId}` }))]}
            onChange={(v) => up({ giftId: v })}
          />
        )}
        {rule.matchKind === 'giftName' && <TextInput label="Hediye adı" value={rule.giftName ?? ''} onChange={(v) => up({ giftName: v })} placeholder="Rose" />}
        {rule.matchKind === 'diamondRange' && (
          <>
            <NumberInput label="En az jeton" value={rule.minDiamonds ?? 0} min={0} onCommit={(v) => up({ minDiamonds: v })} />
            <NumberInput label="En çok jeton (0 = sınırsız)" value={rule.maxDiamonds ?? 0} min={0} onCommit={(v) => up({ maxDiamonds: v > 0 ? v : undefined })} />
          </>
        )}
        <Select<ActionType> label="Oyun içi olay" value={rule.action} options={ACTIONS.map((a) => ({ value: a, label: ACTION_LABELS[a] }))} onChange={(v) => up({ action: v, params: {} })} />
        {variants.length > 0 && (
          <Select
            label={rule.action === 'taki' ? 'Takı' : 'Çeşit'}
            value={variants.some((v) => v.value === rule.params.variant) ? rule.params.variant! : variants[0].value}
            options={variants}
            onChange={(v) => up({ params: { ...rule.params, variant: v } })}
          />
        )}
        <NumberInput label="Öncelik (0-100)" value={rule.priority} min={0} max={100} onCommit={(v) => up({ priority: Math.max(0, Math.min(100, Math.round(v))) })} />
        <NumberInput label="Süre (sn)" value={rule.durationSec} min={1} max={120} onCommit={(v) => up({ durationSec: v })} />
        <NumberInput label="Kişi başı bekleme (sn)" value={rule.cooldownSec} min={0} onCommit={(v) => up({ cooldownSec: v })} />
      </div>
      <Toggle label="Hediye gönderen otomatik halaya katılsın" checked={rule.autoJoin} onChange={(v) => up({ autoJoin: v })} />
    </div>
  );
}

export function GiftsPage() {
  const safe = useAdmin((x) => x.settings!.game.tiktokSafe);
  const saved = useAdmin((s) => s.giftRules);
  const catalog = useAdmin((s) => s.catalog);
  const settings = useAdmin((s) => s.settings)!;
  const [rules, setRules] = useState<GiftRule[]>(saved);
  const [q, setQ] = useState('');
  const dirty = JSON.stringify(rules) !== JSON.stringify(saved);
  const [test, setTest] = useState({ giftId: catalog[0]?.giftId ?? '', name: 'Test Hediyeci', count: 1, asStreak: false });

  const filtered = useMemo(() => catalog.filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase()) || g.giftId.includes(q)), [catalog, q]);

  const save = async () => {
    const r = await run<{ giftRules: GiftRule[] }>('PUT', '/api/admin/gift-rules', rules, 'Hediye kuralları kaydedildi');
    if (r) {
      useAdmin.setState({ giftRules: r.giftRules });
      setRules(r.giftRules);
    }
  };

  const add = () =>
    setRules([
      ...rules,
      {
        id: `rule-${Date.now().toString(36)}`,
        label: 'Yeni kural',
        matchKind: 'diamondRange',
        minDiamonds: 1,
        action: 'special_dance',
        params: { variant: 'random' },
        priority: 30,
        durationSec: 6,
        cooldownSec: 0,
        autoJoin: true,
        enabled: true,
      },
    ]);

  return (
    <div className="space-y-6">
      {safe && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <b>TikTok uyumlu mod açık:</b> buradaki hediye kuralları çalışmaz; hediyeler oyunda avantaj sağlamaz ve yayın ekranında tepki üretmez. Kuralları
          yalnızca uyumlu modu kapatırsanız (Canlı yayın sayfası) devreye girer.
        </div>
      )}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Hediyeler</h1>
          <p className="text-sm text-ink-400">Hediye → oyun içi olay eşleştirmeleri. Özel kurallar (kimlik &gt; ad &gt; jeton aralığı) önceliklidir.</p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={async () => {
              if (!confirm('Varsayılan kurallar geri yüklensin mi?')) return;
              const r = await run<{ giftRules: GiftRule[] }>('POST', '/api/admin/gift-rules/reset', {}, 'Varsayılanlar yüklendi');
              if (r) {
                useAdmin.setState({ giftRules: r.giftRules });
                setRules(r.giftRules);
              }
            }}
          >
            Varsayılanlar
          </Button>
          <Button onClick={add}>+ Kural ekle</Button>
          <Button tone="primary" disabled={!dirty} onClick={save}>
            Kaydet
          </Button>
        </div>
      </header>

      <div className="space-y-3">
        {rules.map((r, i) => (
          <RuleEditor
            key={r.id}
            rule={r}
            startOpen={!saved.some((x) => x.id === r.id)}
            onChange={(nr) => setRules(rules.map((x, j) => (j === i ? nr : x)))}
            onDelete={() => setRules(rules.filter((_, j) => j !== i))}
          />
        ))}
        {dirty && <p className="text-xs text-amber-300">Kaydedilmemiş değişiklikler var — sağ üstteki “Kaydet” ile uygulayın.</p>}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card
          title={`Hediye kataloğu (${catalog.length})`}
          actions={
            <Button
              small
              disabled={!settings.tiktok.username}
              title={settings.tiktok.username ? '' : 'Önce Canlı yayın sayfasında kullanıcı adı girin'}
              onClick={async () => {
                const r = await run<{ catalog: typeof catalog; count: number }>('POST', '/api/admin/tiktok/fetch-gifts', {}, 'Katalog güncellendi');
                if (r) useAdmin.setState({ catalog: r.catalog });
              }}
            >
              TikTok'tan çek
            </Button>
          }
        >
          <TextInput value={q} onChange={setQ} placeholder="Ara…" />
          <div className="scrollbar-thin mt-2 max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-900 text-left text-xs uppercase text-ink-400">
                <tr>
                  <th className="py-2">Hediye</th>
                  <th>Jeton</th>
                  <th>Kimlik</th>
                  <th>Tür</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((g) => (
                  <tr key={g.giftId} className="border-t border-ink-800">
                    <td className="flex items-center gap-2 py-1.5">
                      {g.imageUrl && <img src={g.imageUrl} className="h-6 w-6" alt="" />}
                      <span className="text-white">{g.name}</span>
                    </td>
                    <td>{g.diamondCount}</td>
                    <td className="font-mono text-xs text-ink-400">{g.giftId}</td>
                    <td>
                      {g.source === 'sample' ? <Badge tone="amber">simülasyon</Badge> : <Badge tone="green">TikTok</Badge>}
                      {g.streakable && <span className="ml-1 text-xs text-ink-400">seri</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-ink-500">
            “simülasyon” hediyeleri test içindir; kimlikleri gerçek değildir. Gerçek kimlikler yayına bağlanıp katalog çekildiğinde veya yayında hediye geldikçe otomatik öğrenilir.
          </p>
        </Card>

        <Card title="Test hediyesi gönder">
          <Select label="Hediye" value={test.giftId} options={catalog.map((g) => ({ value: g.giftId, label: `${g.name} (${g.diamondCount} jeton)` }))} onChange={(v) => setTest({ ...test, giftId: v })} />
          <TextInput label="Gönderen adı" value={test.name} onChange={(v) => setTest({ ...test, name: v })} />
          <NumberInput label="Adet" value={test.count} min={1} max={500} onCommit={(v) => setTest({ ...test, count: Math.max(1, Math.round(v)) })} />
          <Toggle label="Seri (streak) olarak gönder" hint="1, 2, 3… şeklinde ayrı olaylar ve bitiş olayı gönderir; çift sayım olmamalı." checked={test.asStreak} onChange={(v) => setTest({ ...test, asStreak: v })} />
          <Button tone="primary" className="mt-3 w-full" onClick={() => run('POST', '/api/admin/test/gift', test, 'Test hediyesi gönderildi')}>
            Gönder
          </Button>
        </Card>
      </div>
    </div>
  );
}
