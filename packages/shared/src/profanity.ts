/* Basit, genisletilebilir uygunsuz icerik filtresi (Turkce + Ingilizce).
 * Amac: yayinda gosterilecek/seslendirilecek isim ve yorumlari korumak.
 * Liste bilerek kisa tutuldu; yonetim panelinden ek kelime eklenebilir. */

// Kok/ifade bazli: normalize edilmis metnin icinde gecmesi yeterli
const STRONG_ROOTS = [
  'amina', 'aminak', 'amcik', 'orospu', 'orsp', 'siktir', 'sikerim', 'sikeyim', 'sikis', 'yarrak', 'yarak',
  'pezevenk', 'kahpe', 'gavat', 'ibne', 'yavsak', 'serefsiz', 'gerizekali', 'pust', 'kaltak', 'surtuk',
  'fuck', 'shit', 'bitch', 'cunt', 'nigger', 'nigga', 'faggot', 'whore', 'slut', 'porn', 'porno', 'dick',
];

// Kisa ifadeler: yalnizca tam kelime olarak eslesir (yanlis pozitifleri azaltmak icin)
const WORD_ONLY = ['amk', 'aq', 'oc', 'oç', 'sik', 'got', 'piç', 'pic', 'mk', 'sg', 'ananı', 'anani', 'sex', 'xxx'];

const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i',
};

const TR_LOWER: Record<string, string> = {
  I: 'i', İ: 'i', ı: 'i', Ş: 's', ş: 's', Ğ: 'g', ğ: 'g', Ü: 'u', ü: 'u', Ö: 'o', ö: 'o', Ç: 'c', ç: 'c',
};

function fold(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFKC')) {
    out += TR_LOWER[ch] ?? LEET[ch] ?? ch.toLowerCase();
  }
  return out;
}

/** Ayraclari kaldirip tekrarlari indirger: "s.i.k.t.i.r" -> "siktir", "fuuuck" -> "fuck" */
function squash(s: string): string {
  return fold(s)
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
}

function words(s: string): string[] {
  return fold(s)
    .split(/[^a-z0-9çğıöşü]+/)
    .filter(Boolean);
}

export class ProfanityFilter {
  private roots: string[];
  private wordOnly: Set<string>;

  constructor(extra: string[] = []) {
    this.roots = [...STRONG_ROOTS].map((w) => squash(w));
    this.wordOnly = new Set(WORD_ONLY.map((w) => fold(w)));
    this.setExtra(extra);
  }

  setExtra(extra: string[]): void {
    const base = STRONG_ROOTS.map((w) => squash(w));
    const extraRoots = extra.map((w) => squash(w)).filter((w) => w.length >= 3);
    const extraShort = extra.map((w) => fold(w).trim()).filter((w) => w.length > 0 && w.length < 3);
    this.roots = [...new Set([...base, ...extraRoots])];
    this.wordOnly = new Set([...WORD_ONLY.map((w) => fold(w)), ...extraShort]);
  }

  isProfane(text: string): boolean {
    if (!text) return false;
    const sq = squash(text);
    for (const r of this.roots) {
      if (r && sq.includes(r)) return true;
    }
    for (const w of words(text)) {
      if (this.wordOnly.has(w)) return true;
    }
    return false;
  }

  /** Uygunsuz kelimeleri yildizlar (yorum gosterimi icin) */
  censor(text: string): string {
    if (!this.isProfane(text)) return text;
    return text
      .split(/(\s+)/)
      .map((part) => (part.trim() && this.isProfane(part) ? '*'.repeat(Math.min(6, Array.from(part).length)) : part))
      .join('');
  }
}
