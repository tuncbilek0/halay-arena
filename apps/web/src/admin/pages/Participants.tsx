import { useState } from 'react';
import type { BlockedUser } from '@halay/shared';
import { patchSettings, run, useAdmin } from '../store';
import { Badge, Button, Card, Empty, NumberInput, TextInput, Toggle, timeAgo } from '../ui';

export function ParticipantsPage() {
  const state = useAdmin((s) => s.state);
  const blocked = useAdmin((s) => s.blocked);
  const settings = useAdmin((s) => s.settings)!;
  const mod = settings.moderation;
  const [q, setQ] = useState('');
  const [word, setWord] = useState('');
  const chain = (state?.chain ?? []).filter((p) => !q || p.displayName.toLowerCase().includes(q.toLowerCase()) || p.uniqueId.includes(q.toLowerCase()));

  const op = async (userId: string, action: 'leader' | 'remove' | 'block' | 'female' | 'male' | 'auto') => {
    if (action === 'block' && !confirm('Kullanıcı engellensin mi? Halaydan çıkarılır ve tekrar katılamaz.')) return;
    const r = await run<{ blocked?: BlockedUser[] }>('POST', `/api/admin/participants/${encodeURIComponent(userId)}/${action}`, {}, action === 'leader' ? 'Halay başı atandı' : action === 'remove' ? 'Çıkarıldı' : action === 'block' ? 'Engellendi' : 'Karakter güncellendi');
    if (r?.blocked) useAdmin.setState({ blocked: r.blocked });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Katılımcılar</h1>
          <p className="text-sm text-ink-400">Kullanıcılar benzersiz TikTok kimliğiyle eşleşir; görünen ad değişse de aynı karakter kalır.</p>
        </div>
        <TextInput className="w-64" value={q} onChange={setQ} placeholder="İsim veya @kullanıcı ara…" />
      </header>

      <Card title={`Halayda (${state?.chain.length ?? 0}/${state?.capacity ?? 0})`}>
        {chain.length === 0 ? (
          <Empty>Halayda kimse yok.</Empty>
        ) : (
          <div className="scrollbar-thin max-h-[480px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-900 text-left text-xs uppercase text-ink-400">
                <tr>
                  <th className="py-2">#</th>
                  <th>Ad</th>
                  <th>Kullanıcı</th>
                  <th>Karakter</th>
                  <th>Katılım</th>
                  <th>Hediye</th>
                  <th>Kaynak</th>
                  <th className="text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {chain.map((p, i) => (
                  <tr key={p.userId} className="border-t border-ink-800">
                    <td className="py-2 text-ink-500">{i + 1}</td>
                    <td className="font-medium text-white">
                      {p.userId === state?.leaderId && '👑 '}
                      {p.displayName}
                    </td>
                    <td className="text-ink-400">@{p.uniqueId}</td>
                    <td>
                      {/* Izleyicinin sectigi cinsiyet; yonetici elle de degistirebilir (otomatik: kullanici kimliginden) */}
                      <span className="inline-flex overflow-hidden rounded-lg border border-ink-700 text-xs">
                        {(['female', 'male', 'auto'] as const).map((g) => {
                          const on = g === 'female' ? p.gender === 'f' : g === 'male' ? p.gender === 'm' : !p.gender;
                          return (
                            <button
                              key={g}
                              title={g === 'female' ? 'Kadın karakter' : g === 'male' ? 'Erkek karakter' : 'Otomatik (kimlikten)'}
                              onClick={() => !on && op(p.userId, g)}
                              className={`px-2 py-1 ${on ? 'bg-accent text-white' : 'bg-ink-800 text-ink-300 hover:bg-ink-700'}`}
                            >
                              {g === 'female' ? 'Kadın' : g === 'male' ? 'Erkek' : 'Oto'}
                            </button>
                          );
                        })}
                      </span>
                    </td>
                    <td className="text-ink-400">{timeAgo(p.joinedAt)} önce</td>
                    <td>{p.giftValue > 0 ? <span className="text-amber-300">{p.giftValue}</span> : '—'}</td>
                    <td>
                      <Badge tone={p.source === 'tiktok' ? 'green' : p.source === 'simulation' ? 'blue' : 'gray'}>{p.source}</Badge>
                    </td>
                    <td className="space-x-1 text-right">
                      <Button small onClick={() => op(p.userId, 'leader')}>
                        Halay başı yap
                      </Button>
                      <Button small onClick={() => op(p.userId, 'remove')}>
                        Çıkar
                      </Button>
                      <Button small tone="danger" onClick={() => op(p.userId, 'block')}>
                        Engelle
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={`Bekleme sırası (${state?.queue.length ?? 0})`}>
          {state?.queue.length ? (
            <ol className="scrollbar-thin max-h-72 space-y-1 overflow-y-auto text-sm">
              {state.queue.map((q, i) => (
                <li key={q.userId} className="flex items-center justify-between rounded-lg bg-ink-800/50 px-3 py-1.5">
                  <span>
                    <span className="mr-2 text-ink-500">{i + 1}.</span>
                    <span className="text-white">{q.displayName}</span>
                    {q.priority > 0 && <span className="ml-2 text-xs text-amber-300">öncelikli</span>}
                  </span>
                  <span className="space-x-1">
                    <Button small onClick={() => op(q.userId, 'remove')}>
                      Sıradan çıkar
                    </Button>
                    <Button small tone="danger" onClick={() => op(q.userId, 'block')}>
                      Engelle
                    </Button>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>Sıra boş</Empty>
          )}
        </Card>

        <Card title={`Engelli kullanıcılar (${blocked.length})`}>
          {blocked.length === 0 ? (
            <Empty>Engelli kullanıcı yok</Empty>
          ) : (
            <ul className="scrollbar-thin max-h-72 space-y-1 overflow-y-auto text-sm">
              {blocked.map((b) => (
                <li key={b.userId} className="flex items-center justify-between rounded-lg bg-ink-800/50 px-3 py-1.5">
                  <span>
                    <span className="text-white">{b.nickname}</span> <span className="text-ink-500">@{b.uniqueId || b.userId}</span>
                  </span>
                  <Button
                    small
                    onClick={async () => {
                      const r = await run<{ blocked: BlockedUser[] }>('DELETE', `/api/admin/blocked/${encodeURIComponent(b.userId)}`, undefined, 'Engel kaldırıldı');
                      if (r) useAdmin.setState({ blocked: r.blocked });
                    }}
                  >
                    Engeli kaldır
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="İsim ve yorum filtresi">
        <div className="grid gap-x-6 md:grid-cols-2">
          <div>
            <Toggle label="Uygunsuz kullanıcı adlarını gizle" hint="Ad “Misafir 1234” olarak gösterilir ve seslendirilmez." checked={mod.filterNames} onChange={(v) => patchSettings({ moderation: { filterNames: v } })} />
            <Toggle label="Panel akışında uygunsuz yorumları yıldızla" checked={mod.filterComments} onChange={(v) => patchSettings({ moderation: { filterComments: v } })} />
            <NumberInput label="Ekranda en uzun ad (karakter)" value={mod.maxNameLength} min={6} max={40} onCommit={(v) => patchSettings({ moderation: { maxNameLength: Math.round(v) } })} />
          </div>
          <div>
            <div className="flex items-end gap-2">
              <TextInput className="flex-1" label="Ek yasaklı kelime" value={word} onChange={setWord} onEnter={() => word.trim() && patchSettings({ moderation: { extraBlockedWords: [...mod.extraBlockedWords, word.trim()] } }).then(() => setWord(''))} />
              <Button
                onClick={async () => {
                  if (!word.trim()) return;
                  await patchSettings({ moderation: { extraBlockedWords: [...mod.extraBlockedWords, word.trim()] } });
                  setWord('');
                }}
              >
                Ekle
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {mod.extraBlockedWords.map((w) => (
                <button key={w} onClick={() => patchSettings({ moderation: { extraBlockedWords: mod.extraBlockedWords.filter((x) => x !== w) } })} className="rounded-full bg-ink-800 px-2.5 py-1 text-xs text-ink-200 hover:bg-red-900/50">
                  {w} ✕
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
