import { mulberry32 } from '@halay/shared';
import type { StyleId } from '../engine/dance/styles';

/**
 * Hicaz makamina yakin dizide prosedurel zurna ezgisi.
 * Ezgi 8 olculuk bolumlerden olusur (A A B A'), motifler tekrar eder;
 * her 16 olcude yeni bir ezgi uretilir. Ritimler halay karakterindedir.
 */

const D4 = 293.66;
// Hicaz dizisi (Re): D Eb F# G A Bb C D Eb F# G
const SEMI = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16, 17];
const freqOf = (deg: number) => D4 * Math.pow(2, SEMI[Math.max(0, Math.min(SEMI.length - 1, deg))] / 12);

export interface Note {
  freq?: number;
  hold?: boolean;
  rest?: boolean;
  grace?: number;
  long?: boolean;
}

// 8'lik ritim kaliplari (bir olcu = 8 sekizlik): 1 = yeni nota, 0 = tut, -1 = sus
const RHYTHMS: number[][] = [
  [1, 1, 1, 1, 1, 0, 1, 1],
  [1, 0, 1, 1, 1, 1, 1, 0],
  [1, 1, 1, 0, 1, 1, 1, 1],
  [1, 0, 0, 1, 1, 0, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 1],
];
const SLOW_RHYTHMS: number[][] = [
  [1, 0, 0, 0, 1, 0, 1, 0],
  [1, 0, 1, 0, 1, 0, 0, 0],
  [1, 0, 0, 1, 1, 0, 1, 0],
];

interface Tune {
  bars: Note[][];
}

export class Melody {
  private tunes = new Map<number, Tune>();
  drone = 146.83;

  private build(section: number, slow: boolean): Tune {
    const r = mulberry32(0x9e3779b9 ^ (section * 7919));
    const makeBar = (startDeg: number, endDeg: number, rhythm: number[]): Note[] => {
      const notes: Note[] = [];
      let deg = startDeg;
      const steps = rhythm.filter((x) => x === 1).length;
      let k = 0;
      for (const x of rhythm) {
        if (x === 1) {
          k++;
          // Hedef notaya dogru kademeli yuru, ara sira sicra
          const toward = endDeg - deg;
          const remain = steps - k + 1;
          let move = Math.round(toward / Math.max(1, remain));
          if (r() < 0.35) move += r() < 0.5 ? 1 : -1;
          if (r() < 0.1) move += r() < 0.5 ? 2 : -2;
          deg = Math.max(0, Math.min(9, deg + move));
          const grace = r() < 0.18 ? freqOf(deg + 1) : undefined;
          notes.push({ freq: freqOf(deg), grace });
        } else if (x === 0) {
          notes.push({ hold: true, long: true });
        } else {
          notes.push({ rest: true });
        }
      }
      return notes;
    };
    const pool = slow ? SLOW_RHYTHMS : RHYTHMS;
    const rh = () => pool[Math.floor(r() * pool.length)];
    // Motifler
    const peak = 4 + Math.floor(r() * 3);
    const A1 = makeBar(0, peak, rh());
    const A2 = makeBar(peak, 2, rh());
    const B1 = makeBar(4, 7, rh());
    const B2 = makeBar(7, 4, rh());
    const end = makeBar(3, 0, slow ? [1, 0, 1, 0, 1, 0, 0, 0] : [1, 1, 1, 1, 1, 0, 0, 0]);
    const bars = [A1, A2, A1, end, B1, B2, A1, end].map((b) => b.map((n) => ({ ...n })));
    return { bars };
  }

  at(eighth: number, style: StyleId, solo: boolean): Note {
    const bar = Math.floor(eighth / 8);
    const i = ((eighth % 8) + 8) % 8;
    const section = Math.floor(bar / 16);
    const slow = style === 'agir';
    const key = section * 2 + (slow ? 1 : 0);
    let tune = this.tunes.get(key);
    if (!tune) {
      tune = this.build(section, slow);
      this.tunes.set(key, tune);
      if (this.tunes.size > 8) this.tunes.delete(this.tunes.keys().next().value!);
    }
    const local = ((bar % 8) + 8) % 8;
    const note = tune.bars[local][i];
    // Ikinci 8 olculuk bolumu bir oktav yukarida (solo modunda daha parlak)
    const mul = Math.floor(bar / 8) % 2 === 1 || solo ? 2 : 1;
    if (note.freq && mul > 1) return { ...note, freq: note.freq * mul, grace: note.grace ? note.grace * mul : undefined };
    return note;
  }
}
