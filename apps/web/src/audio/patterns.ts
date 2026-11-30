import type { StyleId } from '../engine/dance/styles';

/**
 * Davul ritim kaliplari - ses motoru ve davulcu animasyonu AYNI veriyi kullanir;
 * boylece tokmak darbeleri sesle tam eszamanli gorunur.
 * Her dizi bir olcu (4 vurus) = 16 onaltilik adim.
 *   D = dum (tokmak, bas deri)   T = hafif tokmak   t = tek (cubuk)   . = sus
 */
export const DRUM_PATTERNS: Record<StyleId, string[]> = {
  duz: ['D...t.t.D...t.t.', 'D...t.t.D.t.t.t.', 'D...t.t.D...t.t.', 'D.t.t.t.D.T.t.t.'],
  govend: ['D.t.t.D.D.t.t.t.', 'D.t.t.D.D.t.ttt.', 'D.t.t.D.D.t.t.t.', 'D.t.tTD.D.ttDtt.'],
  omuz: ['D...D...t.t.D...', 'D...D...t.ttD.t.', 'D...D...t.t.D...', 'D.t.D.t.tttTD.t.'],
  agir: ['D.......t...t...', 'D.......t.t.t...', 'D.....t.t...t...', 'D.......t.t.TTt.'],
  bar: ['D...D...D.t.D...', 'D...D...D.t.D.t.', 'D...D...D.t.D...', 'D.t.D.t.DDt.D.t.'],
  cepik: ['D.t.t.t.D.t.t.t.', 'D.ttD.t.D.t.Dtt.', 'D.t.t.t.D.t.t.t.', 'D.t.DtDtD.t.DDDD'],
  // Ankara havasi: "dum . tek-tek dum . tek ." oynak 2/4
  ankara: ['D..tD.t.D..tD.t.', 'D..tD.t.D.ttD.t.', 'D..tD.t.D..tD.t.', 'D.ttD.tTD.ttDtt.'],
};

/** Kasik sakirtisi (Ankara havasi): onaltilik adimlar, x = vurgu, o = hafif */
export const SPOON_PATTERN = 'x.oxo.x.x.oxo.xo';

export const DRUM_FILL = 'D.t.DtDtDDtDDDDD';
export const SOLO_PATTERN = ['DtDtTtDtDtTtDtDt', 'DDtDDtDtDtDDtDDt', 'DtTtDtTtDDtDDDtt', DRUM_FILL];

export type DrumHit = 'D' | 'T' | 't';

/** Belirli bir olcunun kalibi (her 8 olcude bir dolgu) */
export function barPattern(style: StyleId, bar: number, solo: boolean): string {
  if (solo) return SOLO_PATTERN[((bar % 4) + 4) % 4];
  if (bar % 8 === 7) return DRUM_FILL;
  const p = DRUM_PATTERNS[style];
  return p[((bar % p.length) + p.length) % p.length];
}

/**
 * Verilen vurus konumundan once ve sonraki tokmak (D/T) ile cubuk (t) darbelerini bulur.
 * Donus degerleri vurus (beat) cinsindendir.
 */
export function neighborHits(
  style: StyleId,
  beat: number,
  solo: boolean,
): { tokPrev: number; tokNext: number; cubPrev: number; cubNext: number } {
  const step = Math.floor(beat * 4);
  let tokPrev = -Infinity;
  let tokNext = Infinity;
  let cubPrev = -Infinity;
  let cubNext = Infinity;
  for (let k = step; k >= step - 16; k--) {
    const ch = charAt(style, k, solo);
    if (tokPrev === -Infinity && (ch === 'D' || ch === 'T')) tokPrev = k / 4;
    if (cubPrev === -Infinity && ch === 't') cubPrev = k / 4;
    if (tokPrev !== -Infinity && cubPrev !== -Infinity) break;
  }
  for (let k = step + 1; k <= step + 17; k++) {
    const ch = charAt(style, k, solo);
    if (tokNext === Infinity && (ch === 'D' || ch === 'T')) tokNext = k / 4;
    if (cubNext === Infinity && ch === 't') cubNext = k / 4;
    if (tokNext !== Infinity && cubNext !== Infinity) break;
  }
  return { tokPrev, tokNext, cubPrev, cubNext };
}

function charAt(style: StyleId, step: number, solo: boolean): string {
  const bar = Math.floor(step / 16);
  const i = ((step % 16) + 16) % 16;
  return barPattern(style, bar, solo)[i];
}
