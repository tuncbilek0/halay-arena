/* Metin yardimcilari: isim temizleme, Turkce komut normallestirme, seslendirme */

const CONTROL_CHARS = new RegExp('[' + [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f], [0xfeff, 0xfeff]].map(([a, b]) => String.fromCharCode(a) + '-' + String.fromCharCode(b)).join('') + ']', 'g');
const HTML_TAGS = /<[^>]*>/g;
const HTML_SPECIAL = /[<>"'`\\]/g;

/**
 * Gosterilecek kullanici adini guvenli hale getirir.
 * - HTML etiketlerini ve kontrol karakterlerini siler
 * - Bosluklari sadelestirir
 * - Uzunlugu sinirlar (grafem sayarak)
 */
export function sanitizeDisplayName(raw: string | undefined | null, maxLength = 24): string {
  if (!raw) return '';
  let s = String(raw).normalize('NFC');
  s = s.replace(HTML_TAGS, '').replace(CONTROL_CHARS, '').replace(HTML_SPECIAL, '').replaceAll(String.fromCharCode(0xfffd), '');
  s = s.replace(/\s+/g, ' ').trim();
  return truncateGraphemes(s, maxLength);
}

export function truncateGraphemes(s: string, max: number): string {
  const chars = Array.from(s);
  if (chars.length <= max) return s;
  return chars.slice(0, Math.max(1, max - 1)).join('') + '…';
}

/** Kullanici yorumunu guvenli, kisa bir metne cevirir */
export function sanitizeComment(raw: string | undefined | null, maxLength = 150): string {
  if (!raw) return '';
  let s = String(raw).normalize('NFC');
  s = s.replace(HTML_TAGS, '').replace(CONTROL_CHARS, '');
  s = s.replace(/\s+/g, ' ').trim();
  return truncateGraphemes(s, maxLength);
}

const TR_FOLD: Record<string, string> = {
  İ: 'I', I: 'I', ı: 'I', i: 'I',
  Ş: 'S', ş: 'S', Ğ: 'G', ğ: 'G', Ü: 'U', ü: 'U', Ö: 'O', ö: 'O', Ç: 'C', ç: 'C',
  Â: 'A', â: 'A', Î: 'I', î: 'I', Û: 'U', û: 'U',
};

/**
 * Turkce karakterleri katlayarak buyuk harfe cevirir.
 * "katıl", "Katil", "KATIL", "katil!!" => "KATIL"
 */
export function foldCommand(raw: string): string {
  let out = '';
  for (const ch of raw.normalize('NFC')) {
    const f = TR_FOLD[ch];
    out += f ?? ch.toUpperCase();
  }
  return out
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchCommand(comment: string, keyword: string, mode: 'exact' | 'startsWith' | 'contains'): boolean {
  const c = foldCommand(comment);
  const k = foldCommand(keyword);
  if (!k) return false;
  switch (mode) {
    case 'exact':
      return c === k;
    case 'startsWith':
      return c === k || c.startsWith(k + ' ');
    case 'contains':
      return (' ' + c + ' ').includes(' ' + k + ' ');
  }
}

// Not: \p{Emoji_Component} rakamlari da kapsadigi icin kullanilmaz
const EMOJI = new RegExp('[\\p{Extended_Pictographic}\\p{Emoji_Modifier}' + String.fromCharCode(0xfe0f, 0x200d) + ']', 'gu');

/**
 * Kullanici adini seslendirmeye uygun hale getirir.
 * "ahmet_k_1907" => "ahmet k 1907", "AyseYilmaz" => "Ayse Yilmaz"
 */
export function speakableName(name: string): string {
  let s = name.replace(EMOJI, ' ');
  s = s.replace(/[._\-|~*#@+=]+/g, ' ');
  // camelCase ayir
  s = s.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2');
  // harf-rakam gecislerini ayir
  s = s.replace(/(\p{L})(\p{N})/gu, '$1 $2').replace(/(\p{N})(\p{L})/gu, '$1 $2');
  // 3+ tekrar eden harfi 2'ye indir (ahmeeeet => ahmeet)
  s = s.replace(/(\p{L})\1{2,}/gu, '$1$1');
  // cok uzun sayilari kisalt (telaffuz icin)
  s = s.replace(/\p{N}{5,}/gu, '');
  s = s.replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
  return truncateGraphemes(s, 28);
}

/** FNV-1a 32 bit — kullanici kimliginden deterministik gorunum tohumu */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministik, hizli PRNG (mulberry32) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
