/**
 * Zaman asimli, boyut sinirli tekillestirici.
 * Yeniden baglanmada tekrar gelen ilk veri paketleri veya kopru tekrarlari
 * ayni olayin iki kez islenmesine neden olmaz.
 */
export class Deduplicator {
  private seen = new Map<string, number>();

  constructor(
    private readonly ttlMs = 10 * 60_000,
    private readonly maxEntries = 50_000,
  ) {}

  /** Ilk kez goruluyorsa true doner ve kaydeder; tekrar ise false. */
  check(key: string, now = Date.now()): boolean {
    const prev = this.seen.get(key);
    if (prev !== undefined && now - prev < this.ttlMs) return false;
    this.seen.set(key, now);
    if (this.seen.size > this.maxEntries) this.prune(now);
    return true;
  }

  prune(now = Date.now()): void {
    for (const [k, t] of this.seen) {
      if (now - t >= this.ttlMs) this.seen.delete(k);
    }
    // Hala cok buyukse en eskileri at (Map ekleme sirasini korur)
    if (this.seen.size > this.maxEntries) {
      const excess = this.seen.size - Math.floor(this.maxEntries * 0.8);
      let i = 0;
      for (const k of this.seen.keys()) {
        if (i++ >= excess) break;
        this.seen.delete(k);
      }
    }
  }

  get size(): number {
    return this.seen.size;
  }
}
