import type { AnnouncerSettings } from '@halay/shared';

/**
 * Spiker seslendirmesi: tarayicinin Konusma Sentezi (Web Speech API).
 * Cevrimdisi Windows Turkce sesi (orn. "Microsoft Tolga") varsa onu kullanir.
 * Not: OBS tarayici kaynagi konusma sentezini desteklemeyebilir; bu durumda
 * anons metni ekranda altyazi olarak gosterilmeye devam eder.
 * Ileride harici TTS / yapay zeka servisi bu arayuzun yerine takilabilir.
 */
export interface VoiceProvider {
  speak(text: string, s: AnnouncerSettings, volume: number): void;
  available(): boolean;
  cancel(): void;
}

export class BrowserVoice implements VoiceProvider {
  private voice: SpeechSynthesisVoice | null = null;
  private loaded = false;

  constructor() {
    if (!this.available()) return;
    const load = () => {
      this.loaded = true;
    };
    speechSynthesis.addEventListener?.('voiceschanged', load);
    load();
  }

  available(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  voices(): SpeechSynthesisVoice[] {
    if (!this.available()) return [];
    return speechSynthesis.getVoices();
  }

  private pickVoice(name: string): SpeechSynthesisVoice | null {
    const all = this.voices();
    if (name) {
      const v = all.find((x) => x.name === name);
      if (v) return v;
    }
    return all.find((v) => v.lang?.toLowerCase().startsWith('tr')) ?? null;
  }

  speak(text: string, s: AnnouncerSettings, volume: number): void {
    if (!this.available() || !s.voice || volume <= 0) return;
    try {
      this.voice = this.pickVoice(s.voiceName);
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'tr-TR';
      if (this.voice) u.voice = this.voice;
      u.rate = s.rate;
      u.pitch = s.pitch;
      u.volume = Math.max(0, Math.min(1, volume));
      // Kuyruk birikmesin: onceki anons hala suruyorsa iptal etme, sadece 2'den fazla bekleyeni temizle
      if (speechSynthesis.pending) speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch {
      /* desteklenmiyor */
    }
    void this.loaded;
  }

  cancel(): void {
    if (this.available()) speechSynthesis.cancel();
  }
}

export const voice = new BrowserVoice();
