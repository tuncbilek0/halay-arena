import type { DanceStyleId } from '@halay/shared';

/**
 * Halay turleri. Genisletilebilir: yeni bir tur icin bu dosyaya bir kayit eklemek yeterli.
 *
 * Adim tanimlari "vurus" (beat) cinsindendir ve muzigin BPM'ine kilitlidir.
 * - travel: halka (circle) modunda hat saga dogru ilerler
 * - place: yarim daire modunda net yer degistirmeyen (sag-sol) desen
 * Her adim ayagin bir sonraki basacagi noktayi belirler; ayaklar yere bastiginda
 * dunya uzayinda sabit kalir (kayma yok), dizler IK ile bukulur.
 */
export interface StepDef {
  foot: 'L' | 'R';
  /** Dongu icindeki baslangic vurusu */
  at: number;
  /** Adimin havada gecen suresi (vurus) */
  dur: number;
  /** Yerden yukseklik (m) */
  lift: number;
  /** Havadayken one vurma mesafesi (m) */
  kick?: number;
  /** place modunda ayagin kendi tarafina gore hedef ofseti (hat yonu, m) */
  ox?: number;
  /** travel modunda bu adim hatti ilerletir */
  travel?: boolean;
  /** Ileri/geri ofset (m) */
  oz?: number;
  /** Yere sert basma (vurus) */
  stomp?: boolean;
}

export interface StepPattern {
  beats: number;
  steps: StepDef[];
}

export type Grip = 'low' | 'pinky' | 'shoulder' | 'clap';

/** Halay turleri + Ankara havasi (yalnizca Ankara havasi modunda kullanilan halka dansi) */
export type StyleId = DanceStyleId | 'ankara';

export interface DanceStyle {
  id: StyleId;
  travel: StepPattern;
  /** Bir travel dongusunde hattin ilerledigi mesafe */
  travelPerCycle: number;
  place: StepPattern;
  /** Ritimli kalca inis-cikis genligi (m) */
  bounce: number;
  /** Ziplama kac vurusta bir (1 = her vurus, 2 = iki vurusta bir) */
  bouncePeriod: number;
  /** Dizlerin surekli bukulme miktari (m kalca dususu) */
  knee: number;
  /** Govdenin one egilmesi (rad) */
  lean: number;
  /** Omuz titretme genligi (rad) ve vurus basina frekans */
  shimmy: number;
  shimmyFreq: number;
  grip: Grip;
  /** Dansci arasi mesafe (m) */
  spacing: number;
  /** Kol salinimi (el tutus noktasinin ileri-geri hareketi, m) */
  armSwing: number;
  /** Kalcanin yana salinimi (m) */
  sway: number;
  headNod: number;
  /** Genel enerji carpani */
  energy: number;
}

const placeBasic = (lift: number, kick: number, side = 0.22): StepPattern => ({
  beats: 8,
  steps: [
    { foot: 'R', at: 0, dur: 0.45, lift, ox: side },
    { foot: 'L', at: 1, dur: 0.45, lift: lift * 0.8, ox: side },
    { foot: 'R', at: 2, dur: 0.6, lift: lift * 1.6, kick },
    { foot: 'L', at: 3, dur: 0.55, lift: lift * 1.2, kick: kick * 0.6 },
    { foot: 'L', at: 4, dur: 0.45, lift, ox: 0 },
    { foot: 'R', at: 5, dur: 0.45, lift: lift * 0.8, ox: 0 },
    { foot: 'L', at: 6, dur: 0.6, lift: lift * 1.6, kick },
    { foot: 'R', at: 7, dur: 0.55, lift: lift * 1.2, kick: kick * 0.6 },
  ],
});

/**
 * Ankara havasi halkasi: 4 vurusluk dongu.
 * 0-2: one egilip diz hizasinda alkis, 2-3: dogrulurken gogus hizasinda, 3-4: bas ustunde alkis.
 * bend 0..1 (egilme), up/fwd: ellerin omuz ortasina gore yuksekligi ve onde uzakligi (m, olceksiz).
 */
export function ankaraPose(beat: number): { bend: number; up: number; fwd: number } {
  const p = ((beat % 4) + 4) % 4;
  const sm = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // Egilme: 3.45'ten itibaren iner, 1.75'ten sonra kalkar
  const bend = p < 1.75 ? 1 : p < 2.7 ? 1 - sm(1.75, 2.7, p) : p < 3.45 ? 0 : sm(3.45, 4, p);
  // Ellerin yuksekligi: egikken diz onu, dogrulurken gogus, son vurusta bas ustu
  const up = p < 1.8 ? -0.42 : p < 2.4 ? -0.42 + 0.22 * sm(1.8, 2.4, p) : p < 2.75 ? -0.2 : p < 3.05 ? -0.2 + 0.55 * sm(2.75, 3.05, p) : p < 3.45 ? 0.35 : 0.35 - 0.77 * sm(3.45, 4, p);
  const fwd = 0.3 - 0.16 * Math.max(0, up) / 0.35;
  return { bend, up, fwd };
}

export const ANKARA_STYLE: DanceStyle = {
  id: 'ankara',
  travel: {
    beats: 4,
    steps: [
      { foot: 'R', at: 0, dur: 0.4, lift: 0.05, travel: true },
      { foot: 'L', at: 1, dur: 0.4, lift: 0.05, travel: true },
      { foot: 'R', at: 2, dur: 0.4, lift: 0.06 },
      { foot: 'L', at: 3, dur: 0.4, lift: 0.06 },
    ],
  },
  travelPerCycle: 0.2,
  // Yerinde saga sola agirlik aktarimi
  place: {
    beats: 4,
    steps: [
      { foot: 'R', at: 0, dur: 0.4, lift: 0.04, ox: 0.12 },
      { foot: 'L', at: 1, dur: 0.4, lift: 0.04, ox: 0.12 },
      { foot: 'L', at: 2, dur: 0.4, lift: 0.05, ox: 0 },
      { foot: 'R', at: 3, dur: 0.4, lift: 0.05, ox: 0 },
    ],
  },
  bounce: 0.04,
  bouncePeriod: 1,
  knee: 0.04,
  lean: 0.04,
  shimmy: 0.08,
  shimmyFreq: 2,
  grip: 'clap',
  // El tutulmaz: egilip kalkarken kimse komsusuna carpmasin
  spacing: 1.0,
  armSwing: 0,
  sway: 0.03,
  headNod: 0.06,
  energy: 1.2,
};

export const DANCE_STYLES: Record<DanceStyleId, DanceStyle> = {
  duz: {
    id: 'duz',
    travel: {
      beats: 4,
      steps: [
        { foot: 'R', at: 0, dur: 0.48, lift: 0.07, travel: true },
        { foot: 'L', at: 1, dur: 0.48, lift: 0.06, travel: true },
        { foot: 'R', at: 2, dur: 0.6, lift: 0.12, kick: 0.2 },
        { foot: 'L', at: 3, dur: 0.55, lift: 0.09, kick: 0.12 },
      ],
    },
    travelPerCycle: 0.3,
    place: placeBasic(0.07, 0.2),
    bounce: 0.035,
    bouncePeriod: 1,
    knee: 0.03,
    lean: 0.06,
    shimmy: 0.05,
    shimmyFreq: 2,
    grip: 'low',
    spacing: 0.62,
    armSwing: 0.13,
    sway: 0.025,
    headNod: 0.05,
    energy: 1,
  },
  govend: {
    id: 'govend',
    travel: {
      beats: 4,
      steps: [
        { foot: 'R', at: 0, dur: 0.42, lift: 0.09, travel: true },
        { foot: 'L', at: 1, dur: 0.42, lift: 0.08, travel: true, oz: -0.04 },
        { foot: 'R', at: 2, dur: 0.5, lift: 0.16 },
        { foot: 'L', at: 3, dur: 0.55, lift: 0.15, kick: 0.24 },
      ],
    },
    travelPerCycle: 0.36,
    place: placeBasic(0.09, 0.24, 0.24),
    bounce: 0.06,
    bouncePeriod: 1,
    knee: 0.05,
    lean: 0.1,
    shimmy: 0.14,
    shimmyFreq: 2,
    grip: 'pinky',
    spacing: 0.58,
    armSwing: 0.05,
    sway: 0.03,
    headNod: 0.08,
    energy: 1.25,
  },
  omuz: {
    id: 'omuz',
    travel: {
      beats: 4,
      steps: [
        { foot: 'R', at: 0, dur: 0.4, lift: 0.05, travel: true },
        { foot: 'L', at: 1, dur: 0.4, lift: 0.05, travel: true },
        { foot: 'R', at: 2, dur: 0.35, lift: 0.08, stomp: true },
        { foot: 'L', at: 3, dur: 0.35, lift: 0.08, stomp: true },
      ],
    },
    travelPerCycle: 0.18,
    place: {
      beats: 8,
      steps: [
        { foot: 'R', at: 0, dur: 0.4, lift: 0.05, ox: 0.14 },
        { foot: 'L', at: 1, dur: 0.4, lift: 0.05, ox: 0.14 },
        { foot: 'R', at: 2, dur: 0.35, lift: 0.08, stomp: true },
        { foot: 'L', at: 3, dur: 0.35, lift: 0.08, stomp: true },
        { foot: 'L', at: 4, dur: 0.4, lift: 0.05, ox: 0 },
        { foot: 'R', at: 5, dur: 0.4, lift: 0.05, ox: 0 },
        { foot: 'L', at: 6, dur: 0.35, lift: 0.08, stomp: true },
        { foot: 'R', at: 7, dur: 0.35, lift: 0.08, stomp: true },
      ],
    },
    bounce: 0.03,
    bouncePeriod: 1,
    knee: 0.06,
    lean: 0.08,
    shimmy: 0.22,
    shimmyFreq: 4,
    grip: 'shoulder',
    spacing: 0.5,
    armSwing: 0,
    sway: 0.015,
    headNod: 0.04,
    energy: 1.1,
  },
  agir: {
    id: 'agir',
    travel: {
      beats: 8,
      steps: [
        { foot: 'R', at: 0, dur: 0.9, lift: 0.06, travel: true },
        { foot: 'L', at: 2, dur: 0.9, lift: 0.05, travel: true },
        { foot: 'R', at: 4, dur: 1.4, lift: 0.12, kick: 0.24 },
        { foot: 'L', at: 6, dur: 1.2, lift: 0.07, kick: 0.1 },
      ],
    },
    travelPerCycle: 0.3,
    place: {
      beats: 16,
      steps: [
        { foot: 'R', at: 0, dur: 0.9, lift: 0.06, ox: 0.2 },
        { foot: 'L', at: 2, dur: 0.9, lift: 0.05, ox: 0.2 },
        { foot: 'R', at: 4, dur: 1.4, lift: 0.12, kick: 0.24 },
        { foot: 'L', at: 6, dur: 1.2, lift: 0.07, kick: 0.1 },
        { foot: 'L', at: 8, dur: 0.9, lift: 0.06, ox: 0 },
        { foot: 'R', at: 10, dur: 0.9, lift: 0.05, ox: 0 },
        { foot: 'L', at: 12, dur: 1.4, lift: 0.12, kick: 0.24 },
        { foot: 'R', at: 14, dur: 1.2, lift: 0.07, kick: 0.1 },
      ],
    },
    bounce: 0.05,
    bouncePeriod: 2,
    knee: 0.05,
    lean: 0.12,
    shimmy: 0.04,
    shimmyFreq: 1,
    grip: 'low',
    spacing: 0.64,
    armSwing: 0.22,
    sway: 0.04,
    headNod: 0.04,
    energy: 0.8,
  },
  bar: {
    id: 'bar',
    // Erzurum bari: omuz omuza, one-geri adim ve guclu yere vuruslar
    travel: {
      beats: 4,
      steps: [
        { foot: 'R', at: 0, dur: 0.45, lift: 0.07, travel: true, oz: 0.12 },
        { foot: 'L', at: 1, dur: 0.45, lift: 0.07, travel: true, oz: 0.12 },
        { foot: 'R', at: 2, dur: 0.4, lift: 0.12, stomp: true, oz: 0.12 },
        { foot: 'L', at: 3, dur: 0.4, lift: 0.12, stomp: true, oz: 0.0 },
      ],
    },
    travelPerCycle: 0.2,
    place: {
      beats: 8,
      steps: [
        { foot: 'R', at: 0, dur: 0.45, lift: 0.07, ox: 0, oz: 0.2 },
        { foot: 'L', at: 1, dur: 0.45, lift: 0.07, ox: 0, oz: 0.2 },
        { foot: 'R', at: 2, dur: 0.4, lift: 0.13, stomp: true, ox: 0, oz: 0.2 },
        { foot: 'L', at: 3, dur: 0.4, lift: 0.13, stomp: true, ox: 0, oz: 0.2 },
        { foot: 'R', at: 4, dur: 0.45, lift: 0.07, ox: 0, oz: 0 },
        { foot: 'L', at: 5, dur: 0.45, lift: 0.07, ox: 0, oz: 0 },
        { foot: 'R', at: 6, dur: 0.4, lift: 0.13, stomp: true, ox: 0, oz: 0 },
        { foot: 'L', at: 7, dur: 0.4, lift: 0.13, stomp: true, ox: 0, oz: 0 },
      ],
    },
    bounce: 0.07,
    bouncePeriod: 1,
    knee: 0.07,
    lean: 0.14,
    shimmy: 0.12,
    shimmyFreq: 2,
    grip: 'low',
    spacing: 0.52,
    armSwing: 0.06,
    sway: 0.012,
    headNod: 0.07,
    energy: 1.15,
  },
  cepik: {
    id: 'cepik',
    // Cepikli halay: eller serbest, vuruslarda el cirpma, sicrayisli adimlar
    travel: {
      beats: 4,
      steps: [
        { foot: 'R', at: 0, dur: 0.4, lift: 0.1, travel: true },
        { foot: 'L', at: 1, dur: 0.4, lift: 0.1, travel: true },
        { foot: 'R', at: 2, dur: 0.45, lift: 0.18, kick: 0.18 },
        { foot: 'L', at: 3, dur: 0.45, lift: 0.18, kick: 0.18 },
      ],
    },
    travelPerCycle: 0.3,
    place: placeBasic(0.1, 0.22, 0.2),
    bounce: 0.07,
    bouncePeriod: 1,
    knee: 0.05,
    lean: 0.08,
    shimmy: 0.1,
    shimmyFreq: 2,
    grip: 'clap',
    spacing: 0.72,
    armSwing: 0,
    sway: 0.03,
    headNod: 0.08,
    energy: 1.3,
  },
};

/** Halay turu ya da Ankara havasi icin stil tanimi */
export function styleOf(id: StyleId): DanceStyle {
  return id === 'ankara' ? ANKARA_STYLE : DANCE_STYLES[id];
}
