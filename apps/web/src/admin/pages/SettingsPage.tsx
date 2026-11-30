import { useEffect, useRef, useState } from 'react';
import type { LayoutMode } from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Button, Card, NumberInput, Select, TextInput, Toggle } from '../ui';

function Field({ label, value, onSave, placeholder, type = 'text' }: { label: string; value: string; onSave: (v: string) => void; placeholder?: string; type?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <div className="flex items-end gap-2">
      <TextInput className="flex-1" label={label} value={v} onChange={setV} placeholder={placeholder} type={type} onEnter={() => onSave(v)} />
      <Button disabled={v === value} onClick={() => onSave(v)}>
        Kaydet
      </Button>
    </div>
  );
}

/** Renk secici: surukleme sirasinda degil, secim durunca kaydeder */
function ColorField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    if (v === value) return;
    const t = setTimeout(() => saveRef.current(v), 700);
    return () => clearTimeout(t);
  }, [v, value]);
  return (
    <label className="flex items-center gap-3 py-1.5">
      <span className="text-sm text-ink-200">Vurgu rengi</span>
      <input type="color" value={v} onChange={(e) => setV(e.target.value)} className="h-10 w-20 cursor-pointer rounded-lg border border-ink-600 bg-ink-800" />
      <code className="text-xs text-ink-400">{v}</code>
    </label>
  );
}

export function SettingsPage() {
  const s = useAdmin((x) => x.settings)!;
  const o = s.overlay;
  const setO = (p: Record<string, unknown>) => patchSettings({ overlay: p }, 'Kaydedildi');
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Ayarlar</h1>
        <p className="text-sm text-ink-400">Yayın ekranı görünümü, gizlilik ve bağlantı ayarları. Tüm ayarlar SQLite'ta saklanır ve yeniden başlatmada korunur.</p>
      </header>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Yayın ekranı arayüzü">
          <Field label="Başlık" value={o.brandTitle} onSave={(v) => setO({ brandTitle: v })} />
          <Field label="Katılım çağrısı" value={o.joinHint} onSave={(v) => setO({ joinHint: v })} />
          <ColorField value={o.accentColor} onSave={(v) => setO({ accentColor: v })} />
          <Select<LayoutMode>
            label="Yerleşim"
            value={o.layout}
            options={[
              { value: 'auto', label: 'Otomatik (pencere oranına göre)' },
              { value: 'portrait', label: 'Dikey 1080×1920 (TikTok)' },
              { value: 'landscape', label: 'Yatay 1920×1080' },
            ]}
            onChange={(v) => setO({ layout: v })}
          />
          <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
            <Toggle label="Katılım çağrısı" checked={o.showJoinHint} onChange={(v) => setO({ showJoinHint: v })} />
            <Toggle label="Halay başı kartı" checked={o.showLeaderCard} onChange={(v) => setO({ showLeaderCard: v })} />
            <Toggle label="Beğeni sayacı" checked={o.showLikeMeter} onChange={(v) => setO({ showLikeMeter: v })} />
            <Toggle label="Bildirim akışı" checked={o.showFeed} onChange={(v) => setO({ showFeed: v })} />
          </div>
          <Toggle label="TikTok güvenli alan kılavuzunu göster" hint="Kurulum sırasında TikTok arayüzünün kapatacağı bölgeleri kırmızı gösterir. Yayından önce kapatın." checked={o.showSafeArea} onChange={(v) => setO({ showSafeArea: v })} />
        </Card>

        <div className="space-y-6">
          <Card title="TikTok bağlantısı">
            <Field
              label="Euler Stream imza API anahtarı (isteğe bağlı)"
              type="password"
              value={s.tiktok.signApiKey}
              placeholder="Boş bırakılabilir"
              onSave={(v) => patchSettings({ tiktok: { signApiKey: v } }, 'Anahtar kaydedildi')}
            />
            <p className="mt-1 text-xs leading-relaxed text-ink-500">
              TikTok-Live-Connector, WebSocket imzası için üçüncü taraf Euler Stream hizmetini kullanır. Anahtarsız kullanım hız sınırlıdır. Anahtar yalnızca sunucuda saklanır, yayın ekranına gönderilmez.
            </p>
          </Card>
          <Card title="Gizlilik">
            <NumberInput label="Olay geçmişini sakla (gün)" value={s.privacy.retainDays} min={1} max={365} onCommit={(v) => patchSettings({ privacy: { retainDays: Math.round(v) } }, 'Kaydedildi')} />
            <p className="text-xs leading-relaxed text-ink-500">
              Yalnızca oyun için gerekli veriler (kullanıcı kimliği, kullanıcı adı, görünen ad, olay özeti) saklanır. Profil fotoğrafları diske kaydedilmez. Süresi dolan kayıtlar otomatik silinir.
            </p>
          </Card>
          <Card title="Sıfırlama">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['scene', 'Sahne'],
                  ['overlay', 'Yayın ekranı'],
                  ['audio', 'Ses'],
                  ['announcer', 'Spiker'],
                  ['game', 'Katılım kuralları'],
                ] as const
              ).map(([sec, label]) => (
                <Button
                  key={sec}
                  small
                  onClick={async () => {
                    if (!confirm(`${label} ayarları varsayılana dönsün mü?`)) return;
                    const r = await run<{ settings: typeof s }>('POST', '/api/admin/settings/reset', { section: sec }, `${label} ayarları varsayılana döndü`);
                    if (r) useAdmin.setState({ settings: r.settings });
                  }}
                >
                  {label} → varsayılan
                </Button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
