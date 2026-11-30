import { useEffect, useState } from 'react';
import { ACTION_LABELS, type ActionType, type CommandDef } from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Button, Card, NumberInput, Select, Slider, TextInput, Toggle } from '../ui';
import { CapacityControl } from './CapacityControl';

const ACTIONS = (Object.keys(ACTION_LABELS) as ActionType[]).filter((a) => a !== 'none');

export function RulesPage() {
  const saved = useAdmin((s) => s.commands);
  const settings = useAdmin((s) => s.settings)!;
  const g = settings.game;
  const likes = settings.likes;
  const [cmds, setCmds] = useState<CommandDef[]>(saved);
  const dirty = JSON.stringify(cmds) !== JSON.stringify(saved);
  const up = (i: number, p: Partial<CommandDef>) => setCmds(cmds.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const setGame = (p: Record<string, unknown>) => patchSettings({ game: p });

  const save = async () => {
    const r = await run<{ commands: CommandDef[] }>('PUT', '/api/admin/commands', cmds, 'Komutlar kaydedildi');
    if (r) {
      useAdmin.setState({ commands: r.commands });
      setCmds(r.commands);
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Komutlar ve kurallar</h1>
        <p className="text-sm text-ink-400">Yorum komutları, kapasite, bekleme sırası, dönüşümlü katılım ve beğeni sayacı</p>
      </header>

      <Card
        title="Yorum komutları"
        actions={
          <>
            <Button
              small
              onClick={async () => {
                const r = await run<{ commands: CommandDef[] }>('POST', '/api/admin/commands/reset', {}, 'Varsayılanlar yüklendi');
                if (r) {
                  useAdmin.setState({ commands: r.commands });
                  setCmds(r.commands);
                }
              }}
            >
              Varsayılanlar
            </Button>
            <Button
              small
              onClick={() =>
                setCmds([...cmds, { id: `cmd-${Date.now().toString(36)}`, keyword: 'YENİ', match: 'startsWith', action: 'join', params: {}, enabled: true, cooldownSec: 0 }])
              }
            >
              + Komut
            </Button>
            <Button small tone="primary" disabled={!dirty} onClick={save}>
              Kaydet
            </Button>
          </>
        }
      >
        <p className="mb-3 text-xs text-ink-400">
          Büyük/küçük harf ve Türkçe karakter farkı gözetilmez (katıl = KATIL = katil). DAVUL / ZURNA komutları katılımla birlikte kısa müzisyen selamı çalar.
        </p>
        <div className="space-y-2">
          {cmds.map((c, i) => (
            <div key={c.id} className="grid items-end gap-3 rounded-xl bg-ink-800/40 p-3 sm:grid-cols-[1fr_1fr_1.4fr_0.8fr_auto]">
              <TextInput label="Anahtar kelime" value={c.keyword} onChange={(v) => up(i, { keyword: v })} />
              <Select
                label="Eşleşme"
                value={c.match}
                options={[
                  { value: 'startsWith', label: 'İle başlar' },
                  { value: 'exact', label: 'Tam eşleşme' },
                  { value: 'contains', label: 'Kelime olarak içerir' },
                ]}
                onChange={(v) => up(i, { match: v })}
              />
              <Select<ActionType> label="Olay" value={c.action} options={ACTIONS.map((a) => ({ value: a, label: ACTION_LABELS[a] }))} onChange={(v) => up(i, { action: v })} />
              <NumberInput label="Bekleme (sn)" value={c.cooldownSec} min={0} onCommit={(v) => up(i, { cooldownSec: v })} />
              <div className="flex items-center gap-3 pb-2">
                <Toggle checked={c.enabled} onChange={(v) => up(i, { enabled: v })} />
                <Button small tone="danger" onClick={() => setCmds(cmds.filter((_, j) => j !== i))}>
                  Sil
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Katılım ve kapasite">
          <CapacityControl />
          <Slider label="Kapasite (aynı anda halayda)" value={g.capacity} min={1} max={500} onCommit={(v) => setGame({ capacity: v })} />
          <Toggle label="Hediye gönderenler sırada öne geçsin" checked={g.giftersSkipQueue} onChange={(v) => setGame({ giftersSkipQueue: v })} />
          <Toggle label="Profil fotoğraflarını göster" hint="Yalnızca TikTok CDN'den, sunucu üzerinden güvenli şekilde alınır." checked={g.showAvatars} onChange={(v) => setGame({ showAvatars: v })} />
          <Toggle
            label="Yeniden başlatınca halaydakileri geri getir"
            hint="Uygulama kapanır ya da yeniden başlatılırsa 30 dakika içinde açıldığında zincir, bekleme sırası ve halay başı korunur."
            checked={g.restoreRoster}
            onChange={(v) => setGame({ restoreRoster: v })}
          />
          <NumberInput label="Bekleme sırası üst sınırı (0 = sıra yok)" value={g.maxQueue} min={0} max={5000} onCommit={(v) => setGame({ maxQueue: Math.round(v) })} />
          <NumberInput label="Ayrılan kişinin tekrar katılma beklemesi (sn)" value={g.rejoinCooldownSec} min={0} onCommit={(v) => setGame({ rejoinCooldownSec: v })} />
          <NumberInput label="Halay başı minimum süresi (sn)" value={g.leaderMinHoldSec} min={0} onCommit={(v) => setGame({ leaderMinHoldSec: v })} />
          <NumberInput label="Kişi başı bekleyen en fazla efekt" value={g.maxQueuedEffectsPerUser} min={1} max={20} onCommit={(v) => setGame({ maxQueuedEffectsPerUser: v })} />
        </Card>

        <GenderWordsCard />

        <Card title="Dönüşümlü katılım (kapasite doluyken)">
          <Toggle label="Etkin" hint="Sırada bekleyen varsa, süresi dolan katılımcılar sırayla yerini bırakır. Halay başı çıkarılmaz." checked={g.rotation.enabled} onChange={(v) => setGame({ rotation: { enabled: v } })} />
          <Slider label="Dönüş aralığı" value={g.rotation.intervalSec} min={10} max={600} step={5} format={(v) => `${v} sn`} onCommit={(v) => setGame({ rotation: { intervalSec: v } })} />
          <Slider label="Her dönüşte çıkan kişi" value={g.rotation.batch} min={1} max={20} onCommit={(v) => setGame({ rotation: { batch: v } })} />
          <Slider label="Halayda en az kalma" value={g.rotation.minDanceSec} min={0} max={1200} step={10} format={(v) => `${v} sn`} onCommit={(v) => setGame({ rotation: { minDanceSec: v } })} />
          <Slider label="Etkileşimsiz sayılma süresi" value={g.idleSec} min={30} max={3600} step={30} format={(v) => `${Math.round(v / 60)} dk`} onCommit={(v) => setGame({ idleSec: v })} />
        </Card>
      </div>

      <Card title="Beğeni sayacı (topluluk efekti)">
        <div className="grid gap-x-6 md:grid-cols-2">
          <div>
            <Toggle label="Etkin" checked={likes.enabled} onChange={(v) => patchSettings({ likes: { enabled: v } })} />
            <NumberInput label="Hedef beğeni sayısı" value={likes.meterTarget} min={10} onCommit={(v) => patchSettings({ likes: { meterTarget: Math.round(v) } })} />
          </div>
          <div>
            <Select<ActionType> label="Hedef dolunca" value={likes.action} options={ACTIONS.filter((a) => a !== 'join' && a !== 'special_dance' && a !== 'become_leader').map((a) => ({ value: a, label: ACTION_LABELS[a] }))} onChange={(v) => patchSettings({ likes: { action: v } })} />
            <NumberInput label="Süre (sn)" value={likes.durationSec} min={1} max={120} onCommit={(v) => patchSettings({ likes: { durationSec: v } })} />
          </div>
        </div>
        <p className="mt-2 text-xs text-ink-500">TikTok kalabalık yayınlarda her beğeniyi iletmeyebilir; sayaç yalnızca ulaşan beğeni olaylarını sayar.</p>
      </Card>
    </div>
  );
}

/** Karakter cinsiyeti secme kelimeleri */
function GenderWordsCard() {
  const gw = useAdmin((s) => s.settings!.game.genderWords);
  const [f, setF] = useState(gw.f.join(', '));
  const [m, setM] = useState(gw.m.join(', '));
  useEffect(() => {
    setF(gw.f.join(', '));
    setM(gw.m.join(', '));
  }, [gw]);
  const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);
  const dirty = f !== gw.f.join(', ') || m !== gw.m.join(', ');
  return (
    <Card title="Karakter cinsiyeti (izleyici seçer)">
      <div className="grid gap-x-4 sm:grid-cols-2">
        <TextInput label="Kadın karakter kelimeleri" value={f} onChange={setF} placeholder="KADIN, KIZ" />
        <TextInput label="Erkek karakter kelimeleri" value={m} onChange={setM} placeholder="ERKEK, ADAM" />
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink-500">
        İzleyici yoruma yalnızca bu kelimeyi yazarsa ("KADIN") ya da katılma / takım kelimesiyle birlikte yazarsa ("HALAY KADIN", "OYNA ERKEK",
        "KIRMIZI KADIN") karakteri o cinsiyete döner; yüzü ve boyu aynı kalır. Sohbet içinde geçmesi ("bu kız çok güzel") sayılmaz. Seçim kalıcıdır:
        sonraki yayınlarda da aynı gelir. Seçmeyenlerin cinsiyeti kullanıcı kimliğinden belirlenir. Büyük/küçük harf ve Türkçe karakter farkı önemsizdir.
      </p>
      <div className="mt-3 flex justify-end">
        <Button small tone="primary" disabled={!dirty} onClick={() => patchSettings({ game: { genderWords: { f: list(f), m: list(m) } } }, 'Kaydedildi')}>
          Kaydet
        </Button>
      </div>
    </Card>
  );
}
