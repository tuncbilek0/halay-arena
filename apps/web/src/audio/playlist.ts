/* Calma listesi ve vurus haritasi: saf mantik (testlerde dogrudan kullanilir). */

/**
 * Siradaki sarkiyi secer.
 * - Sirali: listede caldigin sarkidan sonraki (sona gelince basa doner; sarki listeden cikarildiysa ilk sarki).
 * - Karisik: "torba" yontemi: her sarki bir kez calar, torba bitince yeniden karistirilir;
 *   ayni sarki art arda gelmez (listede tek sarki yoksa).
 */
export class PlaylistPicker {
  private bag: string[] = [];

  next(list: readonly string[], current: string | null, shuffle: boolean, random: () => number = Math.random): string | null {
    if (list.length === 0) return null;
    if (!shuffle) {
      const i = current ? list.indexOf(current) : -1;
      return list[(i + 1) % list.length];
    }
    this.bag = this.bag.filter((f) => list.includes(f) && f !== current);
    if (this.bag.length === 0) {
      const b = [...list];
      for (let i = b.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [b[i], b[j]] = [b[j], b[i]];
      }
      // Yeni torbanin ilki az once calan sarki olmasin
      if (b.length > 1 && b[0] === current) b.push(b.shift()!);
      this.bag = b;
    }
    return this.bag.shift() ?? null;
  }
}

/**
 * Vurus haritasina gore sarkinin t anindaki vurus konumu (kesirli) ve yerel tempo.
 * Haritanin disinda ilk/son araliktan dogrusal uzatilir. Tempo +-4 vurusluk pencerede ortalanir (titremesin).
 */
export function beatAt(map: ArrayLike<number>, t: number): { beat: number; bpm: number } {
  const n = map.length;
  if (n < 2) return { beat: 0, bpm: 120 };
  let i: number;
  if (t <= map[0]) i = 0;
  else if (t >= map[n - 1]) i = n - 2;
  else {
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (map[mid] <= t) lo = mid;
      else hi = mid;
    }
    i = lo;
  }
  const d = map[i + 1] - map[i];
  const beat = i + (t - map[i]) / d;
  const a = Math.max(0, i - 4);
  const b = Math.min(n - 1, i + 5);
  const bpm = (60 * (b - a)) / (map[b] - map[a]);
  return { beat, bpm };
}
