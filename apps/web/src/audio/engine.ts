import type { AudioSettings, MusicTrack } from '@halay/shared';
import type { StyleId } from '../engine/dance/styles';
import { beatClock } from '../engine/clock';
import { SPOON_PATTERN, barPattern } from './patterns';
import { PlaylistPicker, beatAt } from './playlist';
import { Melody } from './melody';

/**
 * HalayArena ses motoru (Web Audio API).
 *
 * - Prosedurel halay muzigi: davul (dum / tek) ve zurna kodla sentezlenir.
 *   Telif hakki gerektiren hicbir kayit icermez.
 * - Kullanici muzik dosyalari (music/ klasoru) BPM bilgisiyle calinabilir.
 * - Ayrik kanallar: muzik (davul, zurna), efekt, spiker.
 * - Vurus saati (beatClock) ses zamanina kilitlenir -> animasyon/ses tam senkron.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private drums!: GainNode;
  private zurna!: GainNode;
  private sfx!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private noise!: AudioBuffer;
  private timer: number | null = null;
  private nextStep = 0;
  private melody = new Melody();
  private zVoice: { oscA: OscillatorNode; oscB: OscillatorNode; gain: GainNode; lfo: OscillatorNode; lfoGain: GainNode } | null = null;
  private zDrone: { osc: OscillatorNode; gain: GainNode } | null = null;
  private fileEl: HTMLAudioElement | null = null;
  private fileSrc: MediaElementAudioSourceNode | null = null;
  private currentSource = 'procedural';
  /** Calan dosya (tek sarki ya da calma listesinden) */
  private currentFile: string | null = null;
  private tracks: MusicTrack[] = [];
  private picker = new PlaylistPicker();
  /** Calan sarkinin vurus haritasi (sn) */
  private beatMap: Float64Array | null = null;
  private beatsFor: string | null = null;
  private mapTick = 0;
  /** Kabe tavafi kalabalik ugultusu */
  private ambient = false;
  private ambientNodes: { src: AudioBufferSourceNode; gain: GainNode; vol: number }[] | null = null;
  /** Calan sarki degisince (sunucuya / panele bildirmek icin) */
  onNowPlaying: ((file: string | null) => void) | null = null;
  /** Calan dosyanin tempo/kayma bilgisi (liste ayarlardan sonra gelebilir; geldiginde uygulanir) */
  private fileTrack: MusicTrack | undefined;
  style: StyleId = 'duz';
  /** Ankara havasi: ortadakilerin kasik sakirtisi */
  spoons = false;
  drumSolo = false;
  zurnaSolo = false;
  private settings: AudioSettings | null = null;
  enabled = true;

  get running(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  init(): void {
    if (this.ctx || !this.enabled) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'playback' });
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.music = ctx.createGain();
    this.music.connect(this.master);
    this.drums = ctx.createGain();
    this.drums.connect(this.music);
    this.zurna = ctx.createGain();
    this.zurna.connect(this.music);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.0, 2.6);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.22;
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.music);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Vurus saatini ses zamanina kilitle
    beatClock.setSource(() => ctx.currentTime);
    if (this.settings) this.apply(this.settings);
    if (this.ambient) this.setAmbient(true);
    this.nextStep = Math.ceil(beatClock.beat() * 4);
    this.timer = window.setInterval(() => this.schedule(), 25);
    void ctx.resume().catch(() => undefined);
  }

  async unlock(): Promise<void> {
    this.init();
    try {
      await this.ctx?.resume();
      if (this.fileEl && this.fileEl.paused) await this.fileEl.play();
    } catch {
      /* kullanici etkilesimi bekleniyor */
    }
  }

  private impulse(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  apply(s: AudioSettings, tracks: MusicTrack[] = []): void {
    this.settings = s;
    if (tracks.length) this.tracks = tracks;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const ramp = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.08);
    ramp(this.master, s.muted ? 0 : s.master);
    ramp(this.music, s.music);
    ramp(this.drums, s.drums * 0.9);
    ramp(this.zurna, s.zurna * 0.7);
    ramp(this.sfx, s.sfx * 0.8);
    if (s.musicSource !== this.currentSource) this.setSource(s.musicSource);
    else if (s.musicSource === 'playlist' && (!this.currentFile || !this.validList().includes(this.currentFile))) {
      // Calan sarki listeden cikarildi (ya da liste yeni doldu): siradakine gec; liste bosaldiysa dahili muzik
      this.advance();
    } else if (this.currentFile) this.updateTrack(this.trackOf(this.currentFile));
  }

  /** Panelden: siradaki sarki / listeden bir sarkiyi hemen cal (yalnizca calma listesi modunda) */
  command(c: { action: 'next' | 'play'; file?: string }): void {
    if (!this.ctx || this.currentSource !== 'playlist') return;
    if (c.action === 'next') this.advance();
    else if (c.action === 'play' && c.file) this.playFile(c.file, false);
  }

  private trackOf(file: string | null): MusicTrack | undefined {
    return file ? this.tracks.find((t) => t.file === file) : undefined;
  }

  /** Calma listesinin calinabilir sarkilari (sunucudaki dosya listesi gelmediyse liste oldugu gibi) */
  private validList(): string[] {
    const list = this.settings?.playlist ?? [];
    return this.tracks.length ? list.filter((f) => this.tracks.some((t) => t.file === f)) : list;
  }

  /** Dosya bilgisi (BPM / kayma / vurus haritasi) geldi ya da degisti: tempoyu uygula ve vurusu sarkiya hizala */
  private updateTrack(track: MusicTrack | undefined): void {
    if (!track) return;
    if (track.hasBeats && !this.beatMap && this.beatsFor !== track.file) void this.loadBeats(track.file);
    const changed = !this.fileTrack || this.fileTrack.bpm !== track.bpm || this.fileTrack.offsetMs !== track.offsetMs;
    this.fileTrack = track;
    if (!changed) return;
    if (!this.beatMap) beatClock.setBpm(track.bpm);
    this.realign();
  }

  private async loadBeats(file: string): Promise<void> {
    this.beatsFor = file;
    try {
      const r = await fetch(`/api/music/beats/${encodeURIComponent(file)}`);
      const j = (await r.json()) as { beats?: number[] };
      if (this.currentFile !== file || !Array.isArray(j.beats) || j.beats.length < 8) return;
      this.beatMap = Float64Array.from(j.beats);
      this.realign();
    } catch {
      /* harita yoksa ortalama BPM kullanilir */
    }
  }

  /**
   * Vurus saatini sarkinin o anki konumuna hizalar. Vurus haritasi varsa her vurusa kilitlenir
   * (kayan tempolu canli kayitlarda bile dans kaymaz); yoksa ortalama BPM ve ilk vurus kaymasi kullanilir.
   */
  private realign(): void {
    const el = this.fileEl;
    if (!el || el.paused) return;
    if (this.beatMap) {
      const { beat, bpm } = beatAt(this.beatMap, el.currentTime);
      beatClock.setBpm(bpm);
      if (Math.abs(beatClock.beat() - beat) > 0.02) beatClock.align(beat);
      return;
    }
    const bpm = this.fileTrack?.bpm ?? beatClock.bpm;
    const off = (this.fileTrack?.offsetMs ?? 0) / 1000;
    beatClock.align(((el.currentTime - off) * bpm) / 60);
  }

  /** Kaynak: 'procedural' (dahili davul-zurna), 'playlist' (calma listesi) ya da tek dosya (dongu) */
  private setSource(source: string): void {
    this.currentSource = source;
    if (source === 'procedural' || !this.ctx) {
      this.stopFile();
      this.onNowPlaying?.(null);
      return;
    }
    if (source === 'playlist') {
      this.currentFile = null;
      this.advance();
      return;
    }
    this.playFile(source, true);
  }

  /** Calma listesinde siradaki sarki; liste bossa dahili davul-zurna */
  private advance(): void {
    const s = this.settings;
    const next = s ? this.picker.next(this.validList(), this.currentFile, s.shuffle) : null;
    if (!next) {
      this.stopFile();
      this.onNowPlaying?.(null);
      return;
    }
    this.playFile(next, false);
  }

  private stopFile(): void {
    if (this.fileEl) {
      this.fileEl.pause();
      this.fileEl.removeAttribute('src');
      this.fileSrc?.disconnect();
    }
    this.fileEl = null;
    this.fileSrc = null;
    this.currentFile = null;
    this.fileTrack = undefined;
    this.beatMap = null;
    this.beatsFor = null;
    // Dahili muzik kaldigi vurustan devam eder
    if (this.ctx) this.nextStep = Math.ceil(beatClock.beat() * 4);
  }

  private playFile(file: string, loop: boolean): void {
    if (!this.ctx) return;
    this.stopFile();
    const el = new Audio(`/media/music/${encodeURIComponent(file)}`);
    el.loop = loop;
    el.crossOrigin = 'anonymous';
    this.fileEl = el;
    this.currentFile = file;
    this.fileSrc = this.ctx.createMediaElementSource(el);
    this.fileSrc.connect(this.music);
    this.stopZurnaVoice();
    this.updateTrack(this.trackOf(file));
    // Sarki basladiginda, atlandiginda ve basa sardiginda (dongu) vurusu yeniden hizala
    let lastT = 0;
    el.addEventListener('playing', () => {
      this.realign();
      if (this.fileEl === el) this.onNowPlaying?.(file);
    });
    el.addEventListener('seeked', () => this.realign());
    el.addEventListener('timeupdate', () => {
      if (el.currentTime + 1 < lastT) this.realign();
      lastT = el.currentTime;
    });
    // Liste modunda sarki bitince siradakine gec
    el.addEventListener('ended', () => {
      if (this.fileEl === el && !el.loop) this.advance();
    });
    // Dosya acilamazsa (silinmis vb.) listede atla
    el.addEventListener('error', () => {
      if (this.fileEl !== el) return;
      console.warn('[muzik] dosya calinamadi:', file);
      if (this.currentSource === 'playlist') window.setTimeout(() => this.fileEl === el && this.advance(), 1500);
    });
    void el.play().catch(() => undefined);
  }

  get usingFile(): boolean {
    return this.fileEl !== null;
  }

  /** Su an calan dosya (dahili muzikte null) */
  get nowPlaying(): string | null {
    return this.currentFile;
  }

  // ---------------------------------------------------------------
  //  Zamanlayici: 16'lik adimlari onceden planlar
  // ---------------------------------------------------------------
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.usingFile) {
      // Vurus haritasi: saat 200 ms'de bir sarkinin vurusuna yeniden kilitlenir (tempo degisse de)
      if (this.beatMap && ++this.mapTick % 8 === 0) this.realign();
      return;
    }
    // Kabe tavafi: davul-zurna calmaz, kalabaligin ugultusu yavasca dalgalanir
    if (this.ambient) {
      if (this.ambientNodes && ++this.mapTick % 40 === 0) {
        for (const n of this.ambientNodes) n.gain.gain.setTargetAtTime(n.vol * (0.75 + Math.random() * 0.5), ctx.currentTime, 2.5);
      }
      return;
    }
    const ahead = ctx.currentTime + 0.14;
    const nowBeat = beatClock.beat();
    if (this.nextStep < nowBeat * 4 - 2) this.nextStep = Math.ceil(nowBeat * 4); // geride kaldiysak atla
    let guard = 0;
    while (guard++ < 64) {
      const t = beatClock.timeOfBeat(this.nextStep / 4);
      if (t > ahead) break;
      if (t >= ctx.currentTime - 0.02) this.playStep(this.nextStep, Math.max(t, ctx.currentTime));
      this.nextStep++;
    }
  }

  private playStep(step: number, t: number): void {
    const bar = Math.floor(step / 16);
    const i = ((step % 16) + 16) % 16;
    const ch = barPattern(this.style, bar, this.drumSolo)[i];
    const accent = i % 4 === 0 ? 1 : 0.8;
    if (ch === 'D') this.dum(t, 1 * accent);
    else if (ch === 'T') this.dum(t, 0.55);
    else if (ch === 't') this.tek(t, 0.75 * accent);
    if (step % 2 === 0) this.zurnaStep(step / 2, t);
    // Cepikli halayda her vurusta el cirpma (animasyondaki cirpma ani ile ayni)
    if (this.style === 'cepik' && i % 4 === 0 && !this.drumSolo) this.clap(t, i % 8 === 4 ? 1 : 0.75);
    // Ankara havasi: halka her vurusta el cirpar (egilip kalkma ile ayni an), ortadakiler kasik calar
    if (this.style === 'ankara' && i % 4 === 0 && !this.drumSolo) this.clap(t, i % 16 === 12 ? 1 : 0.8);
    if (this.spoons && !this.drumSolo) {
      const sp = SPOON_PATTERN[i];
      if (sp === 'x') this.spoon(t, 1);
      else if (sp === 'o') this.spoon(t, 0.55);
    }
  }

  /** Tahta kasik sakirtisi: iki kasigin sirt sirta carpmasi (kisa, tiz, tahta tinili iki tik) */
  private spoon(t: number, vel: number): void {
    const ctx = this.ctx!;
    for (let k = 0; k < 2; k++) {
      const tt = t + k * 0.011;
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = (k ? 2300 : 1800) + Math.random() * 300;
      f.Q.value = 6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(0.55 * vel * (k ? 0.7 : 1), tt + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.001, tt + 0.045);
      n.connect(f);
      f.connect(g);
      g.connect(this.drums);
      n.start(tt, Math.random() * 0.5);
      n.stop(tt + 0.06);
    }
  }

  /** Kalabalik el cirpmasi: birkac kisa, filtrelenmis gurultu patlamasi */
  private clap(t: number, vel: number): void {
    const ctx = this.ctx!;
    for (let k = 0; k < 4; k++) {
      const tt = t + k * 0.008 + Math.random() * 0.006;
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1100 + Math.random() * 500;
      f.Q.value = 1.1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(0.35 * vel, tt + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, tt + (k === 3 ? 0.14 : 0.03));
      n.connect(f);
      f.connect(g);
      g.connect(this.drums);
      g.connect(this.reverbSend);
      n.start(tt, Math.random() * 0.5);
      n.stop(tt + 0.16);
    }
  }

  // ---------------------------------------------------------------
  //  Davul sentezi
  // ---------------------------------------------------------------
  private dum(t: number, vel: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.22);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.95 * vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(g);
    g.connect(this.drums);
    g.connect(this.reverbSend);
    o.start(t);
    o.stop(t + 0.6);
    // Deri vurusu (gurultu)
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5 * vel, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.drums);
    n.start(t, Math.random() * 0.5);
    n.stop(t + 0.1);
  }

  private tek(t: number, vel: number): void {
    const ctx = this.ctx!;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3200;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55 * vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    n.connect(f);
    f.connect(g);
    g.connect(this.drums);
    g.connect(this.reverbSend);
    n.start(t, Math.random() * 0.5);
    n.stop(t + 0.08);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(820, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.05);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.25 * vel, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(og);
    og.connect(this.drums);
    o.start(t);
    o.stop(t + 0.06);
  }

  // ---------------------------------------------------------------
  //  Zurna sentezi (surekli ses, legato notalar)
  // ---------------------------------------------------------------
  private ensureZurnaVoice(): void {
    if (this.zVoice || !this.ctx) return;
    const ctx = this.ctx;
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'square';
    oscB.detune.value = 7;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.4) * 0.8;
    }
    shaper.curve = curve;
    const mixA = ctx.createGain();
    mixA.gain.value = 0.55;
    const mixB = ctx.createGain();
    mixB.gain.value = 0.3;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.7;
    const hs = ctx.createBiquadFilter();
    hs.type = 'peaking';
    hs.frequency.value = 2900;
    hs.gain.value = 7;
    hs.Q.value = 1.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6500;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 9;
    lfo.connect(lfoGain);
    lfoGain.connect(oscA.detune);
    lfoGain.connect(oscB.detune);
    oscA.connect(mixA);
    oscB.connect(mixB);
    mixA.connect(shaper);
    mixB.connect(shaper);
    shaper.connect(bp);
    bp.connect(hs);
    hs.connect(lp);
    lp.connect(gain);
    gain.connect(this.zurna);
    gain.connect(this.reverbSend);
    const t = ctx.currentTime;
    oscA.start(t);
    oscB.start(t);
    lfo.start(t);
    this.zVoice = { oscA, oscB, gain, lfo, lfoGain };

    // Dem (destek zurnasi): alcak, sabit ses
    const dOsc = ctx.createOscillator();
    dOsc.type = 'sawtooth';
    dOsc.frequency.value = 146.83;
    const dF = ctx.createBiquadFilter();
    dF.type = 'bandpass';
    dF.frequency.value = 900;
    dF.Q.value = 0.8;
    const dG = ctx.createGain();
    dG.gain.value = 0;
    dOsc.connect(dF);
    dF.connect(dG);
    dG.connect(this.zurna);
    dOsc.start(t);
    this.zDrone = { osc: dOsc, gain: dG };
  }

  private stopZurnaVoice(): void {
    if (!this.zVoice || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.zVoice.gain.gain.setTargetAtTime(0, t, 0.05);
    this.zDrone?.gain.gain.setTargetAtTime(0, t, 0.05);
    const v = this.zVoice;
    const d = this.zDrone;
    setTimeout(() => {
      try {
        v.oscA.stop();
        v.oscB.stop();
        v.lfo.stop();
        d?.osc.stop();
      } catch {
        /* zaten durdu */
      }
    }, 400);
    this.zVoice = null;
    this.zDrone = null;
  }

  private zurnaStep(eighth: number, t: number): void {
    this.ensureZurnaVoice();
    const v = this.zVoice;
    if (!v) return;
    const note = this.melody.at(eighth, this.style, this.zurnaSolo);
    const spb = 60 / beatClock.bpm;
    const level = (this.zurnaSolo ? 0.4 : 0.3) * (note.rest ? 0 : 1);
    if (note.freq && !note.hold) {
      v.oscA.frequency.setTargetAtTime(note.freq, t, 0.012);
      v.oscB.frequency.setTargetAtTime(note.freq, t, 0.012);
      // Dil vurusu (tonguing)
      v.gain.gain.setTargetAtTime(level * 0.55, t, 0.004);
      v.gain.gain.setTargetAtTime(level, t + 0.02, 0.02);
      if (note.grace) {
        // Sus notasi (sur): kisa bir ust nota
        v.oscA.frequency.setValueAtTime(note.grace, t);
        v.oscB.frequency.setValueAtTime(note.grace, t);
        v.oscA.frequency.setTargetAtTime(note.freq, t + spb * 0.08, 0.008);
        v.oscB.frequency.setTargetAtTime(note.freq, t + spb * 0.08, 0.008);
      }
      v.lfoGain.gain.setTargetAtTime(note.long ? 16 : 6, t + spb * 0.25, 0.1);
    } else if (note.rest) {
      v.gain.gain.setTargetAtTime(0, t, 0.02);
    }
    if (this.zDrone) {
      this.zDrone.gain.gain.setTargetAtTime(note.rest ? 0 : 0.06, t, 0.05);
      this.zDrone.osc.frequency.setTargetAtTime(this.melody.drone, t, 0.05);
    }
  }

  // ---------------------------------------------------------------
  //  Efekt sesleri
  // ---------------------------------------------------------------
  private tone(freq: number, t: number, dur: number, type: OscillatorType, vol: number, glideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(this.sfx);
    g.connect(this.reverbSend);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Yumusak can sesi (Kabe tavafi: katilim, hediye, tamamlama). pitch < 1 daha derin */
  sfxChime(pitch = 1): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    for (const [mul, vol, dec] of [
      [1, 0.16, 2.2],
      [2.01, 0.06, 1.4],
      [3.03, 0.03, 0.9],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 587 * pitch * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g);
      g.connect(this.sfx);
      g.connect(this.reverbSend);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
  }

  /** Tasin duvara carpmasi: kisa, kuru tik */
  sfxPebble(): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + Math.random() * 0.02;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2200 + Math.random() * 800;
    f.Q.value = 5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    n.start(t, Math.random() * 0.5);
    n.stop(t + 0.07);
  }

  /** Kabe tavafi: muzik yerine hafif kalabalik ugultusu (dahili davul-zurna susar) */
  setAmbient(on: boolean): void {
    this.ambient = on;
    if (!this.ctx) return;
    if (on && !this.ambientNodes) {
      const ctx = this.ctx;
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        let last = 0;
        for (let i = 0; i < len; i++) {
          // Kahverengi gurultu: derin, yumusak ugultu
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          d[i] = last * 3.2;
        }
      }
      const mk = (type: BiquadFilterType, f: number, q: number, vol: number) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const flt = ctx.createBiquadFilter();
        flt.type = type;
        flt.frequency.value = f;
        flt.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = 0;
        g.gain.setTargetAtTime(vol, ctx.currentTime, 1.5);
        src.connect(flt);
        flt.connect(g);
        g.connect(this.music);
        src.start(ctx.currentTime, Math.random() * 3);
        return { src, gain: g, vol };
      };
      this.ambientNodes = [mk('lowpass', 420, 0.5, 0.5), mk('bandpass', 700, 0.8, 0.22)];
      this.stopZurnaVoice();
    } else if (!on && this.ambientNodes) {
      const t = this.ctx.currentTime;
      for (const n of this.ambientNodes) {
        n.gain.gain.setTargetAtTime(0, t, 0.4);
        n.src.stop(t + 2);
      }
      this.ambientNodes = null;
    }
  }

  sfxJoin(): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    this.tone(660, t, 0.12, 'triangle', 0.25, 990);
    this.tone(990, t + 0.08, 0.18, 'sine', 0.18);
  }

  sfxGift(tier: 'small' | 'medium' | 'large' | 'huge'): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    const base = tier === 'small' ? 1046 : tier === 'medium' ? 880 : 659;
    const notes = tier === 'small' ? [0, 4] : tier === 'medium' ? [0, 4, 7] : [0, 4, 7, 12];
    notes.forEach((n, i) => {
      const f = base * Math.pow(2, n / 12);
      this.tone(f, t + i * 0.07, 0.5, 'sine', 0.18);
      this.tone(f * 2.01, t + i * 0.07, 0.25, 'triangle', 0.05);
    });
  }

  /** Altin sesi: inharmonik metalik kismi tonlar + kisa parlak vurus (takı töreni) */
  sfxCoin(delay = 0, kind: 'ceyrek' | 'yarim' | 'tam' | 'bilezik' = 'ceyrek'): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime + delay;
    const base = kind === 'bilezik' ? 1780 : kind === 'tam' ? 2100 : kind === 'yarim' ? 2350 : 2600;
    // Metal disk titresimi: oranlar ideal bir diskin ilk kiplerine yakin
    for (const [r, v, d] of [
      [1, 0.11, 0.45],
      [1.59, 0.07, 0.32],
      [2.14, 0.05, 0.22],
      [2.65, 0.035, 0.16],
    ] as const) {
      this.tone(base * r, t, d, 'sine', v);
    }
    if (kind === 'bilezik') this.tone(base * 1.5, t + 0.09, 0.4, 'sine', 0.06);
  }

  sfxFanfare(): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    [0, 5, 7, 12, 7, 12].forEach((n, i) => this.tone(440 * Math.pow(2, n / 12), t + i * 0.11, 0.3, 'sawtooth', 0.09));
    for (let k = 0; k < 10; k++) this.dum(t + k * 0.06, 0.4 + k * 0.05);
  }

  sfxBoom(delay = 0): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    n.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    g.connect(this.reverbSend);
    n.start(t);
    n.stop(t + 1.25);
  }

  /** Geri sayim: kisa bip; son bip (BASLA) daha tiz ve uzun */
  sfxBeep(final: boolean): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    this.tone(final ? 1318 : 659, t, final ? 0.6 : 0.22, 'square', 0.09);
    this.tone(final ? 2637 : 1318, t, final ? 0.4 : 0.15, 'sine', 0.05);
  }

  /** Hakem dudugu: titresimli tiz ses */
  sfxWhistle(): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(2900, t);
    o.frequency.linearRampToValueAtTime(3150, t + 0.05);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 38;
    const lg = ctx.createGain();
    lg.gain.value = 140;
    lfo.connect(lg);
    lg.connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    g.gain.setValueAtTime(0.12, t + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.75);
    o.connect(g);
    g.connect(this.sfx);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.8);
    lfo.stop(t + 0.8);
  }

  /** Cuvalin yere inisi: yumusak, boguk tok ses */
  sfxThud(strength = 0.5): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(420, t);
    f.frequency.exponentialRampToValueAtTime(90, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1 + 0.18 * strength, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    n.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    n.start(t);
    n.stop(t + 0.18);
  }

  sfxPop(): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    this.tone(300, t, 0.12, 'square', 0.12, 80);
    this.sfxBoom(0);
  }

  sfxWhoosh(): void {
    if (!this.running) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(4000, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    n.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    n.start(t);
    n.stop(t + 0.75);
  }

  /** DAVUL komutuyla katilimda kisa davul selami */
  sfxDrumCheer(): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    [0, 0.09, 0.18, 0.36].forEach((d, i) => (i === 3 ? this.dum(t + d, 1) : this.tek(t + d, 0.9)));
  }

  sfxZurnaCheer(): void {
    if (!this.running) return;
    const t = this.ctx!.currentTime;
    [0, 2, 4, 5, 7].forEach((n, i) => this.tone(587 * Math.pow(2, n / 12), t + i * 0.07, 0.16, 'sawtooth', 0.06));
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.fileEl?.pause();
    void this.ctx?.close();
    this.ctx = null;
  }
}

export const audio = new AudioEngine();
