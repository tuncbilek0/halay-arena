import type {
  FxEvent,
  ActionType,
  AnnounceCategory,
  CameraMode,
  CommandDef,
  DanceStyleId,
  EffectLane,
  FormationId,
  GameMode,
  GiftCatalogItem,
  GiftRule,
  QualitySetting,
  Settings,
  TakiKind,
  TakiTotals,
  TimeOfDay,
  VenueId,
} from './types';

export const DEFAULT_SETTINGS: Settings = {
  mode: 'halay',
  game: {
    capacity: 40,
    rotation: { enabled: true, intervalSec: 90, batch: 2, minDanceSec: 120 },
    rejoinCooldownSec: 60,
    idleSec: 600,
    giftersSkipQueue: true,
    tiktokSafe: true,
    maxQueue: 300,
    leaderMinHoldSec: 30,
    restoreRoster: true,
    genderWords: { f: ['KADIN', 'KIZ'], m: ['ERKEK', 'ADAM'] },
    showAvatars: true,
    maxQueuedEffectsPerUser: 3,
  },
  scene: {
    venue: 'village',
    timeOfDay: 'sunset',
    cameraMode: 'wide',
    autoDirector: true,
    autoDirectorIntervalSec: 14,
    danceStyle: 'duz',
    formation: 'circle',
    tempoBpm: 116,
    danceIntensity: 1,
    lightIntensity: 1,
    musiciansVisible: true,
    coupleVisible: true,
    fillerDancers: 8,
    quality: 'auto',
    showNameTags: true,
    nameTagScale: 1,
    cameraSmoothing: 1.6,
  },
  audio: {
    muted: false,
    master: 0.8,
    music: 0.75,
    drums: 0.9,
    zurna: 0.55,
    sfx: 0.7,
    announcer: 1,
    musicSource: 'procedural',
    playlist: [],
    shuffle: false,
  },
  announcer: {
    enabled: true,
    voice: true,
    voiceName: '',
    rate: 1.02,
    pitch: 1,
    minGapSec: 5,
    maxQueue: 6,
    hypeIntervalSec: 75,
    categories: {
      join: true,
      leader: true,
      gift: true,
      musician: true,
      show: true,
      follow: true,
      share: true,
      hype: true,
      welcome: false,
      taki: true,
    },
    speakNames: true,
  },
  likes: {
    enabled: true,
    meterTarget: 300,
    action: 'tempo_boost',
    durationSec: 20,
  },
  moderation: {
    filterNames: true,
    filterComments: true,
    extraBlockedWords: [],
    maxNameLength: 20,
  },
  overlay: {
    brandTitle: 'HALAY ARENA',
    joinHint: 'Halaya katılmak için HALAY yaz!',
    showJoinHint: true,
    showLeaderCard: true,
    showLikeMeter: true,
    showFeed: true,
    showSafeArea: false,
    showGiftBoard: true,
    layout: 'auto',
    accentColor: '#ff3b5c',
  },
  simulation: {
    enabled: false,
    commentsPerMin: 40,
    joinRatio: 0.45,
    giftsPerMin: 6,
    likesPerMin: 60,
    followsPerMin: 3,
    viewerPool: 120,
  },
  privacy: {
    retainDays: 14,
  },
  tiktok: {
    username: '',
    autoReconnect: true,
    signApiKey: '',
  },
  halat: {
    teams: {
      red: { name: 'Kırmızı', color: '#e5383b', keywords: ['KIRMIZI', '1'] },
      blue: { name: 'Mavi', color: '#2f80ed', keywords: ['MAVİ', '2'] },
    },
    roundSec: 180,
    breakSec: 10,
    autoNext: true,
    pullSec: 35,
    likePower: 1,
    commentPower: 4,
    coinPower: 12,
    followPower: 30,
    sharePower: 40,
    visiblePerTeam: 8,
  },
  cuval: {
    title: 'ÇUVAL YARIŞI',
    joinHint: 'YARIŞ yaz, çuvala gir!',
    keywords: ['YARIŞ', 'ÇUVAL'],
    lanes: 6,
    trackM: 30,
    lobbySec: 15,
    maxRaceSec: 60,
    breakSec: 10,
    autoNext: true,
    bots: true,
    minRunners: 4,
    botSpeed: 0.8,
    baseSpeed: 0.2,
    maxSpeed: 3.5,
    likePower: 0.25,
    commentPower: 1,
    coinPower: 0.5,
    followPower: 4,
    sharePower: 4,
  },
  ramy: {
    title: 'ŞEYTAN TAŞLAMA',
    joinHint: 'TAŞLA yaz, cemrelerde taşını at',
    jamarat: 3,
    pebbles: 7,
    throwSec: 4,
    leaveAfter: true,
    crowd: 50,
    music: false,
  },
  tavaf: {
    title: 'KÂBE TAVAFI',
    joinHint: "TAVAF yaz, ismin Kâbe'yi tavaf etsin",
    lapSec: 60,
    laps: 7,
    leaveAfter: true,
    crowd: 60,
    music: false,
  },
  ankara: {
    joinHint: 'OYNA yaz, Ankara havasına katıl!',
    rotateSec: 25,
    giftSec: 20,
    musicians: true,
    topGifterCenter: true,
  },
};

export const HALAT_TEAMS = ['red', 'blue'] as const;

/**
 * Hediyeyle ilgili yayin ekrani olaylari (TikTok uyumlu modda yayin ekranina gonderilmez; yalnizca panele):
 * hediye bildirimi, halat / cuval hediye ve buyuk hediye olaylari, hediye / taki anonslari.
 */
export function isGiftFx(fx: FxEvent): boolean {
  switch (fx.kind) {
    case 'gift':
      return true;
    case 'halat':
      return fx.event === 'gift' || fx.event === 'surge';
    case 'cuval':
      return fx.event === 'gift' || fx.event === 'turbo';
    case 'announce':
      return fx.category === 'gift' || fx.category === 'taki';
    default:
      return false;
  }
}

/** Halat motorunu (takimlar, guc, turlar) kullanan modlar */
export function isTeamMode(mode: GameMode): boolean {
  return mode === 'halat' || mode === 'bilek';
}

/** Kendi oyun motoru olan modlar: halay motoru bu modlarda yalnizca ortak isleri yapar (panel akisi, istatistik, hediye katalogu) */
export function hasOwnEngine(mode: GameMode): boolean {
  return mode === 'halat' || mode === 'cuval' || mode === 'bilek';
}
export const GAME_MODE_LABELS: Record<GameMode, string> = {
  halay: 'Halay',
  halat: 'Halat çekme',
  ankara: 'Ankara havası',
  tavaf: 'Kâbe tavafı',
  ramy: 'Şeytan taşlama',
  cuval: 'Çuval yarışı',
  bilek: 'Bilek güreşi',
};

export const DEFAULT_COMMANDS: CommandDef[] = [
  { id: 'cmd-halay', keyword: 'HALAY', match: 'startsWith', action: 'join', params: {}, enabled: true, cooldownSec: 0 },
  { id: 'cmd-tasla', keyword: 'TAŞLA', match: 'startsWith', action: 'join', params: {}, enabled: true, cooldownSec: 0 },
  { id: 'cmd-tavaf', keyword: 'TAVAF', match: 'startsWith', action: 'join', params: {}, enabled: true, cooldownSec: 0 },
  { id: 'cmd-oyna', keyword: 'OYNA', match: 'startsWith', action: 'join', params: {}, enabled: true, cooldownSec: 0 },
  { id: 'cmd-katil', keyword: 'KATIL', match: 'startsWith', action: 'join', params: {}, enabled: true, cooldownSec: 0 },
  {
    id: 'cmd-davul',
    keyword: 'DAVUL',
    match: 'startsWith',
    action: 'join',
    params: { variant: 'drum_cheer' },
    enabled: true,
    cooldownSec: 0,
  },
  {
    id: 'cmd-zurna',
    keyword: 'ZURNA',
    match: 'startsWith',
    action: 'join',
    params: { variant: 'zurna_cheer' },
    enabled: true,
    cooldownSec: 0,
  },
];

export const DEFAULT_GIFT_RULES: GiftRule[] = [
  {
    id: 'rule-rose',
    label: 'Gül → kısa özel dans',
    matchKind: 'giftName',
    giftName: 'Rose',
    action: 'special_dance',
    params: { variant: 'random' },
    priority: 25,
    durationSec: 6,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
  {
    id: 'rule-taki',
    label: 'Finger Heart → takı töreni (çeyrek altın)',
    matchKind: 'giftName',
    giftName: 'Finger Heart',
    action: 'taki',
    params: { variant: 'auto' },
    priority: 30,
    durationSec: 4,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
  {
    id: 'rule-tier-1',
    label: '1–9 jeton → özel dans',
    matchKind: 'diamondRange',
    minDiamonds: 1,
    maxDiamonds: 9,
    action: 'special_dance',
    params: { variant: 'random' },
    priority: 20,
    durationSec: 6,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
  {
    id: 'rule-tier-2',
    label: '10–99 jeton → halay figürü',
    matchKind: 'diamondRange',
    minDiamonds: 10,
    maxDiamonds: 99,
    action: 'figure',
    params: { variant: 'random' },
    priority: 40,
    durationSec: 8,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
  {
    id: 'rule-tier-3',
    label: '100–299 jeton → davul şovu',
    matchKind: 'diamondRange',
    minDiamonds: 100,
    maxDiamonds: 299,
    action: 'drum_solo',
    params: {},
    priority: 60,
    durationSec: 12,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
  {
    id: 'rule-tier-4',
    label: '300–499 jeton → zurna şovu',
    matchKind: 'diamondRange',
    minDiamonds: 300,
    maxDiamonds: 499,
    action: 'zurna_solo',
    params: {},
    priority: 65,
    durationSec: 12,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
  {
    id: 'rule-tier-5',
    label: '500–2999 jeton → halay başı',
    matchKind: 'diamondRange',
    minDiamonds: 500,
    maxDiamonds: 2999,
    action: 'become_leader',
    params: {},
    priority: 80,
    durationSec: 8,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
  {
    id: 'rule-tier-6',
    label: '3000+ jeton → sahne şovu',
    matchKind: 'diamondRange',
    minDiamonds: 3000,
    action: 'stage_show',
    params: {},
    priority: 95,
    durationSec: 15,
    cooldownSec: 0,
    autoJoin: true,
    enabled: true,
  },
];

/**
 * SIMULASYON katalogu. Kimlikler "sim-" onekli ve gercek TikTok kimlikleri DEGILDIR.
 * Gercek kimlikler icin yayina baglanip yonetim panelinden katalog cekilmelidir.
 * Jeton degerleri temsili orneklerdir.
 */
export const SAMPLE_GIFT_CATALOG: GiftCatalogItem[] = [
  { giftId: 'sim-rose', name: 'Rose', diamondCount: 1, streakable: true, source: 'sample' },
  { giftId: 'sim-tiktok', name: 'TikTok', diamondCount: 1, streakable: true, source: 'sample' },
  { giftId: 'sim-finger-heart', name: 'Finger Heart', diamondCount: 5, streakable: true, source: 'sample' },
  { giftId: 'sim-perfume', name: 'Perfume', diamondCount: 20, streakable: true, source: 'sample' },
  { giftId: 'sim-doughnut', name: 'Doughnut', diamondCount: 30, streakable: true, source: 'sample' },
  { giftId: 'sim-hand-hearts', name: 'Hand Hearts', diamondCount: 100, streakable: false, source: 'sample' },
  { giftId: 'sim-confetti', name: 'Confetti', diamondCount: 100, streakable: false, source: 'sample' },
  { giftId: 'sim-corgi', name: 'Corgi', diamondCount: 299, streakable: false, source: 'sample' },
  { giftId: 'sim-money-gun', name: 'Money Gun', diamondCount: 500, streakable: false, source: 'sample' },
  { giftId: 'sim-galaxy', name: 'Galaxy', diamondCount: 1000, streakable: false, source: 'sample' },
  { giftId: 'sim-lion', name: 'Lion', diamondCount: 29999, streakable: false, source: 'sample' },
];

export const ACTION_LANES: Record<ActionType, EffectLane | null> = {
  none: null,
  join: null,
  special_dance: 'character',
  figure: 'chain',
  tempo_boost: 'chain',
  drum_solo: 'musician',
  zurna_solo: 'musician',
  become_leader: 'leader',
  stage_show: 'stage',
  couple_dance: 'stage',
  confetti: 'instant',
  fireworks: 'instant',
  hearts: 'instant',
  taki: 'instant',
};

export const ACTION_LABELS: Record<ActionType, string> = {
  none: 'Hiçbir şey',
  join: 'Halaya katıl',
  special_dance: 'Karakter özel dansı',
  figure: 'Toplu halay figürü',
  tempo_boost: 'Tempo artışı',
  drum_solo: 'Davul şovu',
  zurna_solo: 'Zurna şovu',
  become_leader: 'Halay başı olma',
  stage_show: 'Sahne şovu (konfeti + ışık)',
  couple_dance: 'Gelin & damat dansı',
  confetti: 'Konfeti',
  fireworks: 'Havai fişek',
  hearts: 'Kalp yağmuru',
  taki: 'Takı töreni (gelin-damada altın)',
};

export const VENUE_LABELS: Record<VenueId, string> = {
  village: 'Anadolu köy düğünü',
  garden: 'Lüks kır düğünü',
  square: 'Şehir meydanı',
  hall: 'Gece düğün salonu',
  festival: 'Açık hava festival sahnesi',
  kina: 'Kına gecesi (bindallı, al duvak)',
};

export const TIME_LABELS: Record<TimeOfDay, string> = {
  day: 'Gündüz',
  sunset: 'Gün batımı',
  night: 'Gece',
};

export const CAMERA_LABELS: Record<CameraMode, string> = {
  wide: 'Genel plan',
  orbit: 'Dönen plan',
  leader: 'Halay başı takip',
  dolly: 'Zincir boyunca kayan',
  crane: 'Kuşbakışı vinç',
  musicians: 'Davul-zurna',
  low: 'Alçak açı',
};

export const DANCE_LABELS: Record<DanceStyleId, string> = {
  duz: 'Düz halay (3 adım)',
  govend: 'Govend / Delilo',
  omuz: 'Omuz halayı',
  agir: 'Ağır halay',
  bar: 'Erzurum barı (omuz omuza, vuruşlu)',
  cepik: 'Çepikli halay (el çırpmalı)',
};

export const FORMATION_LABELS: Record<FormationId, string> = {
  circle: 'Halka (davul-zurna ve gelin-damat ortada)',
  arc: 'Yarım daire (kameraya dönük)',
};

export const QUALITY_LABELS: Record<QualitySetting, string> = {
  auto: 'Otomatik',
  ultra: 'Ultra',
  high: 'Yüksek',
  medium: 'Orta',
  low: 'Düşük',
};

export const ANNOUNCE_LABELS: Record<AnnounceCategory, string> = {
  join: 'Katılımlar',
  leader: 'Halay başı',
  gift: 'Hediyeler',
  musician: 'Davul / zurna',
  show: 'Sahne şovları',
  follow: 'Takipler',
  share: 'Paylaşımlar',
  hype: 'Coşku anonsları',
  welcome: 'Yayına girenler',
  taki: 'Takı töreni',
};

export const SPECIAL_DANCE_VARIANTS = ['spin', 'kick', 'shimmy', 'jump'] as const;
export const TAKI_KINDS = ['ceyrek', 'yarim', 'tam', 'bilezik'] as const;
export const TAKI_LABELS: Record<TakiKind, string> = {
  ceyrek: 'çeyrek altın',
  yarim: 'yarım altın',
  tam: 'tam altın',
  bilezik: 'altın bilezik',
};
export const EMPTY_TAKI: TakiTotals = { ceyrek: 0, yarim: 0, tam: 0, bilezik: 0 };

/** Hediyenin tek parça jeton degerine gore takı türü ("otomatik" secenegi) */
export function takiKindFor(diamonds: number | undefined): TakiKind {
  const d = diamonds ?? 0;
  if (d >= 500) return 'bilezik';
  if (d >= 100) return 'tam';
  if (d >= 20) return 'yarim';
  return 'ceyrek';
}
export const FIGURE_VARIANTS = ['cokme', 'omuz', 'zipla', 'don'] as const;

export const FIGURE_LABELS: Record<string, string> = {
  cokme: 'Çökme figürü',
  omuz: 'Omuz titretme',
  zipla: 'Zıplama',
  don: 'Dönüş',
};

export function giftTier(totalCoins: number): 'small' | 'medium' | 'large' | 'huge' {
  if (totalCoins >= 1000) return 'huge';
  if (totalCoins >= 100) return 'large';
  if (totalCoins >= 10) return 'medium';
  return 'small';
}
