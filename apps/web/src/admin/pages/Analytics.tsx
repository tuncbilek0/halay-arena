import { useEffect, useState } from 'react';
import type { FeedEntry, SessionStats } from '@halay/shared';
import { run, useAdmin } from '../store';
import { Button, Card, Empty, Stat, clock } from '../ui';

interface SessionRow {
  id: string;
  startedAt: number;
  endedAt: number | null;
  stats: SessionStats;
}

export function AnalyticsPage() {
  const stats = useAdmin((s) => s.stats);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [events, setEvents] = useState<FeedEntry[]>([]);

  const load = async () => {
    const r = await run<{ sessions: SessionRow[] }>('GET', '/api/admin/stats');
    if (r) setSessions(r.sessions);
    const e = await run<{ events: FeedEntry[] }>('GET', '/api/admin/events?limit=300');
    if (e) setEvents(e.events);
  };
  useEffect(() => {
    void load();
  }, []);

  if (!stats) return null;
  const t = stats.totals;
  const maxCoins = Math.max(1, ...stats.giftsByType.map((g) => g.coins));
  const durMin = Math.max(1, Math.round((Date.now() - stats.startedAt) / 60000));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Analitik</h1>
          <p className="text-sm text-ink-400">Bu oturum · {durMin} dakika · başlangıç {clock(stats.startedAt)}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={load}>Yenile</Button>
          <Button
            tone="danger"
            onClick={async () => {
              if (!confirm('Oturum istatistikleri arşivlenip sıfırlansın mı?')) return;
              await run('POST', '/api/admin/game/reset-stats', {}, 'Yeni oturum başladı');
              void load();
            }}
          >
            Yeni oturum
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Toplam katılımcı" value={t.participants} sub={`${t.joins} katılım · ${t.uniqueViewers} benzersiz izleyici`} accent="#ff3b5c" />
        <Stat label="Yorum" value={t.comments} sub={`${(t.comments / durMin).toFixed(1)} / dk`} />
        <Stat label="Beğeni olayı" value={t.likeEvents} sub={`${t.likes} beğeni (iletilen)`} accent="#ff6fa8" />
        <Stat label="Hediye" value={t.giftItems} sub={`${t.gifts} hediye olayı · ${t.follows} takip · ${t.shares} paylaşım`} accent="#ffc94a" />
      </div>

      <Card title="Tahmini hediye değeri">
        <div className="font-display text-4xl font-bold text-amber-300">{stats.estimatedCoins.toLocaleString('tr-TR')} jeton</div>
        <p className="mt-1 text-xs leading-relaxed text-ink-400">
          TAHMİNDİR: TikTok'un olaylarda bildirdiği hediye jeton değerlerinin toplamıdır. Yayıncının gerçek kazancı (elmas, komisyon, vergi, iade) değildir ve TikTok tarafından doğrulanmaz.
          Kesin kazanç verisi için TikTok LIVE Center'ı kullanın. Simülasyon/test hediyeleri de bu toplama dahildir.
        </p>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Hediye dağılımı">
          {stats.giftsByType.length === 0 ? (
            <Empty>Bu oturumda hediye yok</Empty>
          ) : (
            <div className="space-y-2">
              {stats.giftsByType.slice(0, 15).map((g) => (
                <div key={g.giftId}>
                  <div className="flex justify-between text-sm">
                    <span className="text-white">{g.giftName}</span>
                    <span className="text-ink-400">
                      ×{g.count} · {g.coins} jeton
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-ink-800">
                    <div className="h-2 rounded-full bg-gradient-to-r from-pink-500 to-amber-400" style={{ width: `${(g.coins / maxCoins) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title="En aktif katılımcılar">
          {stats.topParticipants.length === 0 ? (
            <Empty>Henüz veri yok</Empty>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-ink-400">
                <tr>
                  <th className="py-1">#</th>
                  <th>Ad</th>
                  <th>Hediye</th>
                  <th>Yorum</th>
                  <th>Skor</th>
                </tr>
              </thead>
              <tbody>
                {stats.topParticipants.map((p, i) => (
                  <tr key={p.userId} className="border-t border-ink-800">
                    <td className="py-1.5 text-ink-500">{i + 1}</td>
                    <td className="text-white">{p.displayName}</td>
                    <td>{p.gifts}</td>
                    <td>{p.comments}</td>
                    <td className="text-amber-300">{p.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-xs text-ink-500">Skor = 2 × tahmini jeton + yorum + beğeni/50 (sıralama amaçlıdır).</p>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card title="Olay geçmişi (son 300)">
          <div className="scrollbar-thin max-h-96 overflow-y-auto font-mono text-xs">
            {events.map((e) => (
              <div key={e.id} className="flex gap-2 border-b border-ink-800/60 py-1">
                <span className="text-ink-500">{clock(e.ts)}</span>
                <span className="w-14 shrink-0 text-ink-400">{e.type}</span>
                {e.name && <span className="text-white">{e.name}</span>}
                <span className="text-ink-300">{e.text}</span>
              </div>
            ))}
            {events.length === 0 && <Empty>Kayıt yok</Empty>}
          </div>
        </Card>
        <Card title="Önceki oturumlar">
          {sessions.length === 0 ? (
            <Empty>Kayıt yok</Empty>
          ) : (
            <ul className="space-y-2 text-sm">
              {sessions.map((s) => (
                <li key={s.id} className="rounded-xl bg-ink-800/50 px-3 py-2">
                  <div className="flex justify-between">
                    <span className="text-white">{new Date(s.startedAt).toLocaleString('tr-TR')}</span>
                    <span className="text-xs text-ink-400">{s.endedAt ? `${Math.round((s.endedAt - s.startedAt) / 60000)} dk` : 'sürüyor'}</span>
                  </div>
                  <div className="text-xs text-ink-400">
                    {s.stats.totals.participants} katılımcı · {s.stats.totals.comments} yorum · {s.stats.totals.giftItems} hediye · ~{s.stats.estimatedCoins} jeton (tahmini)
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
