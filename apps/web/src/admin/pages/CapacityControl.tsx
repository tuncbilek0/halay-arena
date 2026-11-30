import { useEffect, useState } from 'react';
import { patchSettings, useAdmin } from '../store';
import { Button } from '../ui';

/**
 * Halay kapasitesi (ayni anda halayda olabilecek kisi sayisi) - yayin sirasinda hizli degisim icin.
 * Kapasite dusurulurse fazla kisiler halaydan atilmaz, bekleme sirasinin basina alinir.
 */
export function CapacityControl({ compact = false }: { compact?: boolean }) {
  const cap = useAdmin((s) => s.settings?.game.capacity ?? 40);
  const inChain = useAdmin((s) => s.state?.chain.length ?? 0);
  const [v, setV] = useState(String(cap));
  useEffect(() => setV(String(cap)), [cap]);
  const set = (n: number) => {
    const c = Math.max(1, Math.min(500, Math.round(n)));
    if (c !== cap) void patchSettings({ game: { capacity: c } }, `Kapasite: ${c}`);
    else setV(String(cap));
  };
  return (
    <div className="py-1.5">
      {!compact && <div className="mb-1 text-sm text-ink-200">Kişi sınırı (kapasite)</div>}
      <div className="flex flex-wrap items-center gap-2">
        <Button small onClick={() => set(cap - 10)}>−10</Button>
        <Button small onClick={() => set(cap - 1)}>−1</Button>
        <input
          type="number"
          min={1}
          max={500}
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => set(Number(v))}
          onKeyDown={(e) => e.key === 'Enter' && set(Number(v))}
          className="w-20 rounded-xl border border-ink-600 bg-ink-800 px-2 py-1.5 text-center font-mono text-sm text-white outline-none focus:border-accent"
        />
        <Button small onClick={() => set(cap + 1)}>+1</Button>
        <Button small onClick={() => set(cap + 10)}>+10</Button>
        {[20, 40, 60, 100].map((n) => (
          <button key={n} onClick={() => set(n)} className={`rounded-lg px-2 py-1 text-xs ${cap === n ? 'bg-accent text-white' : 'bg-ink-800 text-ink-300 hover:bg-ink-700'}`}>
            {n}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-ink-400">
        Şu an halayda {inChain} kişi. 1–500 arası serbest. Düşürürseniz fazla kişiler halaydan atılmaz, bekleme sırasının başına alınır.
        {cap > 100 && ' 100 kişinin üzerinde akıcılık bilgisayarın ekran kartına bağlıdır; otomatik kalite gerekirse görüntü kalitesini düşürür.'}
      </p>
    </div>
  );
}
