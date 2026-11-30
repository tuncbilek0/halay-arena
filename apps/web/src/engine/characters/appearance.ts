import { mulberry32 } from '@halay/shared';
import type { BodyType } from './rig';

export type HairStyle = 'short' | 'side' | 'curly' | 'receding' | 'long' | 'bun' | 'braid';
export type Role = 'dancer' | 'drummer' | 'zurna' | 'bride' | 'bride_kina' | 'groom' | 'pilgrim';

export interface Appearance {
  role: Role;
  body: BodyType;
  /** Boy olcegi */
  scale: number;
  /** Govde dolgunlugu 0.9 - 1.15 */
  build: number;
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  eye: string;
  shirt: string;
  vest: string | null;
  trim: string;
  pants: string;
  salvar: boolean;
  sash: string;
  sash2: string;
  shoes: string;
  dress: string | null;
  dressHem: string;
  apron: string | null;
  scarf: { base: string; pattern: string; edge: string } | null;
  mustache: boolean;
  beard: boolean;
  /** Gelin duvagi / damat takimi gibi ozel parcalar */
  veil: boolean;
  /** Duvak rengi (gelinlik: beyaz, kina: al/kirmizi) */
  veilColor: string;
  suit: boolean;
  tie: string;
}

const SKINS = ['#f2cba8', '#e8b994', '#dca681', '#d09572', '#c48663', '#b57654', '#a3684a'];
const HAIRS = ['#1a1411', '#1f1612', '#2b1e17', '#3a281c', '#4d3322', '#5c3a24', '#6e4428'];
const HAIR_GRAY = ['#8a8580', '#a39d96', '#6d6863'];
const EYES = ['#3b2414', '#2a1a10', '#4a3423', '#3c4a2a', '#2e3b4a'];

const SHIRTS_M = ['#f4efe4', '#eae4d6', '#ffffff', '#cfe0ea', '#9fb7c9', '#7a1f2b', '#2d5a3f', '#e9d9b6', '#c8c2b5'];
const VESTS = ['#17171c', '#1b2440', '#4a1420', '#173a2a', '#3a2214', '#2a1a3a', '#101318'];
const TRIMS = ['#d6a73c', '#e2b64b', '#c9a24a', '#bfc3c8'];
const PANTS = ['#1b1b20', '#22283a', '#2e2620', '#141418', '#3a3530', '#1e2b26'];
const SASHES = ['#c4202e', '#d84a1b', '#e3a521', '#1d6e9e', '#7b2a8c', '#2f8a4c', '#c2185b'];
const DRESSES = ['#b5122b', '#7b1fa2', '#0e7a5a', '#1b4fa0', '#c2185b', '#d35400', '#6a1b2a', '#00838f', '#8e2462', '#a4161a'];
const APRONS = ['#f6e7c1', '#1f2a44', '#3b1b2a', '#e9c46a', '#264653', '#f4f1e8'];
const SCARF_BASE = ['#e63946', '#2a9d8f', '#3a5a9a', '#7b2d8b', '#c1121f', '#1d6e5a', '#e9a23b', '#d94f8a'];
const SCARF_PAT = ['#fff4d6', '#ffffff', '#ffd166', '#f6e7c1'];
const SHOES = ['#1a1412', '#2a1d16', '#14110f', '#3b2a1e'];

function pick<T>(r: () => number, arr: T[]): T {
  return arr[Math.floor(r() * arr.length)];
}

/** Kullanici kimliginden (tohum) deterministik gorunum: ayni kisi hep ayni kiyafetle gelir */
/** @param forceBody izleyicinin sectigi cinsiyet: yuz, boy ve renkler ayni tohumdan, beden/kiyafet secilen cinsiyette */
export function appearanceFromSeed(seed: number, role: Role = 'dancer', forceBody?: BodyType): Appearance {
  const r = mulberry32(seed ^ 0x5bd1e995);
  if (role === 'bride') return brideAppearance(r);
  if (role === 'bride_kina') return kinaBrideAppearance(r);
  if (role === 'groom') return groomAppearance(r);
  if (role === 'drummer' || role === 'zurna') return musicianAppearance(r, role);

  const rb = r();
  const body: BodyType = forceBody ?? (rb < 0.5 ? 'm' : 'f');
  const older = r() < 0.15;
  const base: Appearance = {
    role,
    body,
    scale: body === 'm' ? 0.97 + r() * 0.09 : 0.93 + r() * 0.08,
    build: 0.92 + r() * 0.2,
    skin: pick(r, SKINS),
    hair: older ? pick(r, HAIR_GRAY) : pick(r, HAIRS),
    hairStyle: 'short',
    eye: pick(r, EYES),
    shirt: pick(r, SHIRTS_M),
    vest: r() < 0.7 ? pick(r, VESTS) : null,
    trim: pick(r, TRIMS),
    pants: pick(r, PANTS),
    salvar: r() < 0.45,
    sash: pick(r, SASHES),
    sash2: pick(r, SASHES),
    shoes: pick(r, SHOES),
    dress: null,
    dressHem: pick(r, TRIMS),
    apron: null,
    scarf: null,
    mustache: false,
    beard: false,
    veil: false,
    veilColor: '#fdfcf8',
    suit: false,
    tie: '#7a1020',
  };
  if (role === 'pilgrim') return pilgrimAppearance(base, r, older);
  if (body === 'm') {
    base.hairStyle = older ? (r() < 0.6 ? 'receding' : 'short') : pick(r, ['short', 'short', 'side', 'curly'] as HairStyle[]);
    base.mustache = r() < (older ? 0.85 : 0.5);
    base.beard = r() < 0.18;
  } else {
    base.dress = pick(r, DRESSES);
    base.apron = r() < 0.55 ? pick(r, APRONS) : null;
    base.shirt = r() < 0.5 ? '#f6efe2' : pick(r, DRESSES);
    base.vest = r() < 0.5 ? pick(r, VESTS) : null;
    base.salvar = false;
    base.pants = '#3a2a2a';
    base.hairStyle = pick(r, ['long', 'long', 'bun', 'braid'] as HairStyle[]);
    if (r() < 0.38) {
      base.scarf = { base: pick(r, SCARF_BASE), pattern: pick(r, SCARF_PAT), edge: pick(r, TRIMS) };
    }
  }
  return base;
}

const IHRAM = ['#f6f4ee', '#f1eee6', '#f8f8f5', '#ece9e1'];
const ABAYA_DARK = ['#16161a', '#1d1c22', '#26242b'];
const SANDALS = ['#6b4a32', '#7a5a40', '#4f3a2a', '#8a6a4a'];

/**
 * Haci (Kabe tavafi): erkek beyaz ihram (izar + rida, basi acik); kadin beyaz/krem ya da koyu abaya ve
 * basortusu. Yuz, ten, boy ve sakal/biyik kisinin kendi tohumundan gelir.
 */
function pilgrimAppearance(base: Appearance, r: () => number, older: boolean): Appearance {
  const out: Appearance = { ...base, role: 'pilgrim', vest: null, apron: null, salvar: false, veil: false, suit: false, shoes: pick(r, SANDALS) };
  if (base.body === 'm') {
    const white = pick(r, IHRAM);
    out.hairStyle = older ? (r() < 0.6 ? 'receding' : 'short') : pick(r, ['short', 'short', 'side', 'curly'] as HairStyle[]);
    out.mustache = r() < (older ? 0.85 : 0.55);
    out.beard = r() < 0.45;
    out.shirt = white;
    out.dress = white;
    out.dressHem = white;
    out.pants = white;
    out.sash = white;
    out.sash2 = white;
    out.trim = white;
    out.scarf = null;
  } else {
    const dark = r() < 0.4;
    const robe = dark ? pick(r, ABAYA_DARK) : pick(r, IHRAM);
    const scarf = dark && r() < 0.6 ? robe : pick(r, IHRAM);
    out.hairStyle = 'bun';
    out.shirt = robe;
    out.dress = robe;
    out.dressHem = robe;
    out.pants = robe;
    out.sash = robe;
    out.sash2 = robe;
    out.trim = robe;
    out.scarf = { base: scarf, pattern: scarf, edge: scarf };
    out.mustache = false;
    out.beard = false;
  }
  return out;
}

/** #rrggbb iki rengi karistirir (t=0 a, t=1 b) */
export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const m = (s: number) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t);
  return `#${((m(16) << 16) | (m(8) << 8) | m(0)).toString(16).padStart(6, '0')}`;
}

/**
 * Takim formasi (halat cekme): kisinin yuzu, sacı, boyu ayni kalir; kiyafeti takim rengine boyanir.
 * Erkek: takim renginde gomlek, koyu yelek, beyaz kusak. Kadin: takim renginde elbise, acik ton gomlek.
 */
export function applyTeamColors(ap: Appearance, color: string): Appearance {
  const dark = mixHex(color, '#000000', 0.55);
  const light = mixHex(color, '#ffffff', 0.35);
  const out: Appearance = { ...ap, trim: '#f2efe6', sash: '#f4f1ea', sash2: color, salvar: false };
  if (ap.body === 'm') {
    out.shirt = color;
    out.vest = ap.vest ? dark : null;
    out.pants = ap.pants === '#3a3530' ? '#1b1b20' : ap.pants;
  } else {
    out.dress = color;
    out.shirt = light;
    out.vest = ap.vest ? dark : null;
    out.apron = null;
    out.dressHem = '#f2efe6';
    if (ap.scarf) out.scarf = { base: color, pattern: '#ffffff', edge: '#f2efe6' };
  }
  return out;
}

function musicianAppearance(r: () => number, role: Role): Appearance {
  return {
    role,
    body: 'm',
    scale: 1.0 + r() * 0.04,
    build: 1.08,
    skin: pick(r, SKINS.slice(2)),
    hair: pick(r, HAIRS.slice(0, 3)),
    hairStyle: role === 'drummer' ? 'receding' : 'short',
    eye: pick(r, EYES),
    shirt: '#f5f0e6',
    vest: '#121216',
    trim: '#d6a73c',
    pants: '#151519',
    salvar: true,
    sash: role === 'drummer' ? '#c4202e' : '#1d6e9e',
    sash2: '#e3a521',
    shoes: '#16110e',
    dress: null,
    dressHem: '#d6a73c',
    apron: null,
    scarf: null,
    mustache: true,
    beard: role === 'zurna',
    veil: false,
    veilColor: '#fdfcf8',
    suit: false,
    tie: '#7a1020',
  };
}

function brideAppearance(r: () => number): Appearance {
  return {
    role: 'bride',
    body: 'f',
    scale: 0.97,
    build: 0.95,
    skin: pick(r, SKINS.slice(0, 4)),
    hair: '#2b1e17',
    hairStyle: 'bun',
    eye: '#3b2414',
    shirt: '#fbf8f2',
    vest: null,
    trim: '#e2c27a',
    pants: '#fbf8f2',
    salvar: false,
    sash: '#c1121f',
    sash2: '#c1121f',
    shoes: '#f4efe6',
    dress: '#fbf8f2',
    dressHem: '#eadbb8',
    apron: null,
    scarf: null,
    mustache: false,
    beard: false,
    veil: true,
    veilColor: '#fdfcf8',
    suit: false,
    tie: '#c1121f',
  };
}

function groomAppearance(r: () => number): Appearance {
  return {
    role: 'groom',
    body: 'm',
    scale: 1.04,
    build: 1.0,
    skin: pick(r, SKINS.slice(1, 5)),
    hair: '#1a1411',
    hairStyle: 'side',
    eye: '#2a1a10',
    shirt: '#ffffff',
    vest: null,
    trim: '#d6a73c',
    pants: '#14161d',
    salvar: false,
    sash: '#14161d',
    sash2: '#14161d',
    shoes: '#0d0d0f',
    dress: null,
    dressHem: '#d6a73c',
    apron: null,
    scarf: null,
    mustache: r() < 0.5,
    beard: false,
    veil: false,
    veilColor: '#fdfcf8',
    suit: true,
    tie: '#8a1022',
  };
}

/** Kina gecesi gelini: mor kadife bindalli, altin isleme, al duvak */
function kinaBrideAppearance(r: () => number): Appearance {
  const b = brideAppearance(r);
  return {
    ...b,
    role: 'bride_kina',
    shirt: '#4a1450',
    dress: '#4a1450',
    dressHem: '#e2b64b',
    trim: '#e2b64b',
    sash: '#e2b64b',
    sash2: '#c1121f',
    shoes: '#3a1020',
    veilColor: '#c8102e',
  };
}
