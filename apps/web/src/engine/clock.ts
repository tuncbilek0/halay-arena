/**
 * Muzikal saat. Animasyonlar "vurus" (beat) cinsinden zamani buradan okur.
 * Ses motoru calisiyorsa saat ses baglaminin zamanina kilitlenir (tam senkron);
 * ses kapaliysa / tarayici sesi engellediyse performance.now() ile ilerler.
 */
export class BeatClock {
  private anchorBeat = 0;
  private anchorTime = 0; // sn
  private _bpm = 116;
  private source: () => number = () => performance.now() / 1000;

  get bpm(): number {
    return this._bpm;
  }

  /** Zaman kaynagini degistirir (orn. AudioContext.currentTime) */
  setSource(fn: () => number): void {
    const b = this.beat();
    this.source = fn;
    this.anchorTime = fn();
    this.anchorBeat = b;
  }

  setBpm(bpm: number): void {
    if (Math.abs(bpm - this._bpm) < 0.001) return;
    const t = this.source();
    this.anchorBeat = this.beatAt(t);
    this.anchorTime = t;
    this._bpm = bpm;
  }

  /** Belirli bir vurusa hizala (yuklu muzik dosyalari icin) */
  align(beat: number): void {
    this.anchorBeat = beat;
    this.anchorTime = this.source();
  }

  now(): number {
    return this.source();
  }

  beatAt(t: number): number {
    return this.anchorBeat + ((t - this.anchorTime) * this._bpm) / 60;
  }

  /** Verilen vurusun saat zamani (ses zamanlamasi icin) */
  timeOfBeat(beat: number): number {
    return this.anchorTime + ((beat - this.anchorBeat) * 60) / this._bpm;
  }

  beat(): number {
    return this.beatAt(this.source());
  }
}

export const beatClock = new BeatClock();
