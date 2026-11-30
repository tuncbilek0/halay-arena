import { useState } from 'react';
import { patchSettings, run, useAdmin } from '../store';
import { Button, Card, NumberInput, Slider, TextInput, Toggle } from '../ui';
import { LiveFeed } from './Dashboard';

export function TestPage() {
  const sim = useAdmin((s) => s.settings)!.simulation;
  const st = useAdmin((s) => s.status);
  const [name, setName] = useState('Ahmet');
  const [count, setCount] = useState(10);
  const [comment, setComment] = useState('HALAY');
  const [burst, setBurst] = useState({ eventsPerSec: 300, seconds: 10 });
  const setSim = (p: Record<string, unknown>) => patchSettings({ simulation: p });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Test ve simülasyon</h1>
        <p className="text-sm text-ink-400">TikTok'a bağlanmadan tüm sistemi dener. Test olayları gerçek olaylarla aynı hattan geçer (doğrulama, tekilleştirme, kuyruk).</p>
      </header>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Simülasyon">
          <Toggle label="Simülasyonu çalıştır" checked={sim.enabled} onChange={(v) => setSim({ enabled: v })} />
          <Slider label="Yorum / dk" value={sim.commentsPerMin} min={0} max={600} step={5} onCommit={(v) => setSim({ commentsPerMin: v })} />
          <Slider label="Yorumların katılım komutu oranı" value={sim.joinRatio} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => setSim({ joinRatio: v })} />
          <Slider label="Hediye / dk" value={sim.giftsPerMin} min={0} max={120} onCommit={(v) => setSim({ giftsPerMin: v })} />
          <Slider label="Beğeni olayı / dk" value={sim.likesPerMin} min={0} max={1200} step={10} onCommit={(v) => setSim({ likesPerMin: v })} />
          <Slider label="Takip + paylaşım / dk" value={sim.followsPerMin} min={0} max={60} onCommit={(v) => setSim({ followsPerMin: v })} />
          <Slider label="Sahte izleyici havuzu" value={sim.viewerPool} min={5} max={2000} step={5} onCommit={(v) => setSim({ viewerPool: v })} />
        </Card>

        <Card title="Elle test">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <TextInput label="Kullanıcı adı" value={name} onChange={setName} />
            <div className="flex items-end">
              <Button tone="primary" onClick={() => run('POST', '/api/admin/test/join', { name }, `${name} katılım yorumu gönderdi`)}>
                HALAY yazdır
              </Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <NumberInput label="Toplu kullanıcı ekle" value={count} min={1} max={500} onCommit={(v) => setCount(Math.max(1, Math.min(500, Math.round(v))))} />
            <div className="flex items-end">
              <Button onClick={() => run('POST', '/api/admin/test/join', { name: 'Test', count }, `${count} kullanıcı eklendi`)}>Ekle</Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <TextInput label={`Yorum (${name} adına)`} value={comment} onChange={setComment} />
            <div className="flex items-end">
              <Button onClick={() => run('POST', '/api/admin/test/comment', { name, text: comment }, 'Yorum gönderildi')}>Gönder</Button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => run('POST', '/api/admin/test/event', { type: 'like', name, count: 50 }, '50 beğeni')}>❤️ 50 beğeni</Button>
            <Button onClick={() => run('POST', '/api/admin/test/event', { type: 'follow', name }, 'Takip')}>➕ Takip</Button>
            <Button onClick={() => run('POST', '/api/admin/test/event', { type: 'share', name }, 'Paylaşım')}>↗️ Paylaşım</Button>
            <Button onClick={() => run('POST', '/api/admin/test/event', { type: 'member', name }, 'Yayına giriş')}>👋 Yayına giriş</Button>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Dayanıklılık testleri">
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberInput label="Olay / sn" value={burst.eventsPerSec} min={1} max={2000} onCommit={(v) => setBurst({ ...burst, eventsPerSec: Math.round(v) })} />
            <NumberInput label="Süre (sn)" value={burst.seconds} min={1} max={60} onCommit={(v) => setBurst({ ...burst, seconds: v })} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button tone="warn" onClick={() => run('POST', '/api/admin/test/burst', burst, 'Yük testi başladı')}>
              ⚡ Yoğun olay akışı başlat
            </Button>
            <Button
              onClick={async () => {
                const r = await run<{ results: string[] }>('POST', '/api/admin/test/invalid', {});
                if (r) useAdmin.getState().toast(`Hatalı veri testi: ${r.results.filter((x) => x === 'invalid').length}/${r.results.length} reddedildi`, 'ok');
              }}
            >
              🧪 Hatalı veri gönder
            </Button>
          </div>
          {st && (
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              {(
                [
                  ['Alınan', st.pipeline.received],
                  ['İşlenen', st.pipeline.processed],
                  ['Tekrar', st.pipeline.duplicates],
                  ['Geçersiz', st.pipeline.invalid],
                  ['Düşürülen', st.pipeline.dropped],
                  ['Kuyruk', st.pipeline.queueLength],
                ] as const
              ).map(([l, v]) => (
                <div key={l} className="rounded-xl bg-ink-800/60 p-2">
                  <div className="text-ink-400">{l}</div>
                  <div className="font-mono text-lg text-white">{v}</div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-ink-500">Kuyruk taşarsa önce düşük öncelikli olaylar (yayına giriş, beğeni) atılır; hediyeler korunur.</p>
        </Card>
        <Card title="Olay akışı">
          <LiveFeed height={300} />
        </Card>
      </div>
    </div>
  );
}
