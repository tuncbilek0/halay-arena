import { z } from 'zod';

/* Dogrulama semalari. Tum disaridan gelen veriler (yonetim paneli istekleri,
 * kopru olaylari, simulasyon) bu semalardan gecer. */

const id = z.string().min(1).max(64);
const name = z.string().max(200);

export const liveUserSchema = z.object({
  userId: z.string().min(1).max(64),
  uniqueId: z.string().max(64),
  nickname: z.string().max(200),
  avatarUrl: z.string().url().max(2048).optional(),
});

const baseEvent = {
  id: z.string().min(1).max(200),
  source: z.enum(['tiktok', 'simulation', 'test']),
  ts: z.number().finite(),
  user: liveUserSchema,
};

export const liveEventSchema = z.discriminatedUnion('type', [
  z.object({ ...baseEvent, type: z.literal('chat'), text: z.string().max(1000) }),
  z.object({
    ...baseEvent,
    type: z.literal('gift'),
    giftId: z.string().min(1).max(64),
    giftName: z.string().max(100),
    diamondCount: z.number().int().min(0).max(1_000_000),
    repeatCount: z.number().int().min(1).max(100_000),
    repeatEnd: z.boolean(),
    streakable: z.boolean(),
    groupId: z.string().max(100),
    imageUrl: z.string().url().max(2048).optional(),
  }),
  z.object({
    ...baseEvent,
    type: z.literal('like'),
    likeCount: z.number().int().min(0).max(100_000),
    totalLikes: z.number().int().min(0).optional(),
  }),
  z.object({ ...baseEvent, type: z.literal('follow') }),
  z.object({ ...baseEvent, type: z.literal('share') }),
  z.object({ ...baseEvent, type: z.literal('member') }),
]);

export const actionTypeSchema = z.enum([
  'none',
  'join',
  'special_dance',
  'figure',
  'drum_solo',
  'zurna_solo',
  'become_leader',
  'stage_show',
  'confetti',
  'fireworks',
  'tempo_boost',
  'couple_dance',
  'hearts',
  'taki',
]);

export const actionParamsSchema = z.object({
  variant: z.string().max(32).optional(),
  intensity: z.number().min(0.25).max(3).optional(),
});

export const commandSchema = z.object({
  id,
  keyword: z.string().trim().min(1).max(32),
  match: z.enum(['exact', 'startsWith', 'contains']),
  action: actionTypeSchema,
  params: actionParamsSchema.default({}),
  enabled: z.boolean(),
  cooldownSec: z.number().min(0).max(3600),
});

export const giftRuleSchema = z
  .object({
    id,
    label: z.string().trim().min(1).max(80),
    matchKind: z.enum(['giftId', 'giftName', 'diamondRange']),
    giftId: z.string().max(64).optional(),
    giftName: z.string().max(100).optional(),
    minDiamonds: z.number().int().min(0).max(1_000_000).optional(),
    maxDiamonds: z.number().int().min(0).max(1_000_000).optional(),
    action: actionTypeSchema,
    params: actionParamsSchema.default({}),
    priority: z.number().int().min(0).max(100),
    durationSec: z.number().min(1).max(120),
    cooldownSec: z.number().min(0).max(3600),
    autoJoin: z.boolean(),
    enabled: z.boolean(),
  })
  .superRefine((r, ctx) => {
    if (r.matchKind === 'giftId' && !r.giftId) ctx.addIssue({ code: 'custom', message: 'Hediye kimliği gerekli' });
    if (r.matchKind === 'giftName' && !r.giftName) ctx.addIssue({ code: 'custom', message: 'Hediye adı gerekli' });
    if (r.matchKind === 'diamondRange') {
      if (r.minDiamonds === undefined) ctx.addIssue({ code: 'custom', message: 'Minimum jeton gerekli' });
      if (r.maxDiamonds !== undefined && r.minDiamonds !== undefined && r.maxDiamonds < r.minDiamonds)
        ctx.addIssue({ code: 'custom', message: 'Maksimum, minimumdan küçük olamaz' });
    }
  });

const unit = z.number().min(0).max(1);

const halatTeamSchema = z.object({
  name: z.string().trim().min(1).max(20),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  keywords: z.array(z.string().trim().min(1).max(20)).min(1).max(6),
});

export const settingsSchema = z.object({
  game: z.object({
    capacity: z.number().int().min(1).max(500),
    rotation: z.object({
      enabled: z.boolean(),
      intervalSec: z.number().min(10).max(3600),
      batch: z.number().int().min(1).max(20),
      minDanceSec: z.number().min(0).max(7200),
    }),
    rejoinCooldownSec: z.number().min(0).max(3600),
    idleSec: z.number().min(30).max(7200),
    giftersSkipQueue: z.boolean(),
    tiktokSafe: z.boolean(),
    maxQueue: z.number().int().min(0).max(5000),
    leaderMinHoldSec: z.number().min(0).max(600),
    restoreRoster: z.boolean(),
    genderWords: z.object({
      f: z.array(z.string().trim().min(1).max(20)).max(10),
      m: z.array(z.string().trim().min(1).max(20)).max(10),
    }),
    showAvatars: z.boolean(),
    maxQueuedEffectsPerUser: z.number().int().min(1).max(20),
  }),
  scene: z.object({
    venue: z.enum(['village', 'garden', 'square', 'hall', 'festival', 'kina']),
    timeOfDay: z.enum(['day', 'sunset', 'night']),
    cameraMode: z.enum(['wide', 'orbit', 'leader', 'dolly', 'crane', 'musicians', 'low']),
    autoDirector: z.boolean(),
    autoDirectorIntervalSec: z.number().min(4).max(120),
    danceStyle: z.enum(['duz', 'govend', 'omuz', 'agir', 'bar', 'cepik']),
    formation: z.enum(['circle', 'arc']),
    tempoBpm: z.number().min(70).max(170),
    danceIntensity: z.number().min(0.5).max(1.5),
    lightIntensity: z.number().min(0.4).max(1.8),
    musiciansVisible: z.boolean(),
    coupleVisible: z.boolean(),
    fillerDancers: z.number().int().min(0).max(30),
    quality: z.enum(['auto', 'ultra', 'high', 'medium', 'low']),
    showNameTags: z.boolean(),
    nameTagScale: z.number().min(0.5).max(2),
    cameraSmoothing: z.number().min(0.2).max(5),
  }),
  audio: z.object({
    muted: z.boolean(),
    master: unit,
    music: unit,
    drums: unit,
    zurna: unit,
    sfx: unit,
    announcer: unit,
    musicSource: z.string().min(1).max(200),
    playlist: z.array(z.string().min(1).max(200)).max(200),
    shuffle: z.boolean(),
  }),
  announcer: z.object({
    enabled: z.boolean(),
    voice: z.boolean(),
    voiceName: z.string().max(200),
    rate: z.number().min(0.5).max(2),
    pitch: z.number().min(0.5).max(2),
    minGapSec: z.number().min(0).max(120),
    maxQueue: z.number().int().min(1).max(50),
    hypeIntervalSec: z.number().min(10).max(3600),
    categories: z.object({
      join: z.boolean(),
      leader: z.boolean(),
      gift: z.boolean(),
      musician: z.boolean(),
      show: z.boolean(),
      follow: z.boolean(),
      share: z.boolean(),
      hype: z.boolean(),
      welcome: z.boolean(),
      taki: z.boolean(),
    }),
    speakNames: z.boolean(),
  }),
  likes: z.object({
    enabled: z.boolean(),
    meterTarget: z.number().int().min(10).max(1_000_000),
    action: actionTypeSchema,
    durationSec: z.number().min(1).max(120),
  }),
  moderation: z.object({
    filterNames: z.boolean(),
    filterComments: z.boolean(),
    extraBlockedWords: z.array(z.string().trim().min(1).max(40)).max(500),
    maxNameLength: z.number().int().min(6).max(40),
  }),
  overlay: z.object({
    brandTitle: z.string().max(40),
    joinHint: z.string().max(80),
    showJoinHint: z.boolean(),
    showLeaderCard: z.boolean(),
    showLikeMeter: z.boolean(),
    showFeed: z.boolean(),
    showSafeArea: z.boolean(),
    showGiftBoard: z.boolean(),
    layout: z.enum(['auto', 'portrait', 'landscape']),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  simulation: z.object({
    enabled: z.boolean(),
    commentsPerMin: z.number().min(0).max(6000),
    joinRatio: unit,
    giftsPerMin: z.number().min(0).max(3000),
    likesPerMin: z.number().min(0).max(30000),
    followsPerMin: z.number().min(0).max(600),
    viewerPool: z.number().int().min(5).max(5000),
  }),
  privacy: z.object({
    retainDays: z.number().int().min(1).max(365),
  }),
  tiktok: z.object({
    username: z
      .string()
      .trim()
      .max(64)
      .regex(/^@?[A-Za-z0-9._]*$/, 'Geçersiz kullanıcı adı'),
    autoReconnect: z.boolean(),
    signApiKey: z.string().max(256),
  }),
  halat: z.object({
    teams: z.object({ red: halatTeamSchema, blue: halatTeamSchema }),
    roundSec: z.number().int().min(20).max(1800),
    breakSec: z.number().int().min(3).max(120),
    autoNext: z.boolean(),
    pullSec: z.number().min(5).max(300),
    likePower: z.number().min(0).max(1000),
    commentPower: z.number().min(0).max(1000),
    coinPower: z.number().min(0).max(1000),
    followPower: z.number().min(0).max(10000),
    sharePower: z.number().min(0).max(10000),
    visiblePerTeam: z.number().int().min(2).max(20),
  }),
  ankara: z.object({
    joinHint: z.string().max(80),
    rotateSec: z.number().int().min(5).max(600),
    giftSec: z.number().int().min(3).max(600),
    musicians: z.boolean(),
    topGifterCenter: z.boolean(),
  }),
  tavaf: z.object({
    title: z.string().max(40),
    joinHint: z.string().max(80),
    lapSec: z.number().int().min(15).max(900),
    laps: z.number().int().min(1).max(21),
    leaveAfter: z.boolean(),
    crowd: z.number().int().min(0).max(150),
    music: z.boolean(),
  }),
  ramy: z.object({
    title: z.string().max(40),
    joinHint: z.string().max(80),
    jamarat: z.union([z.literal(1), z.literal(3)]),
    pebbles: z.number().int().min(1).max(21),
    throwSec: z.number().min(1.5).max(30),
    leaveAfter: z.boolean(),
    crowd: z.number().int().min(0).max(150),
    music: z.boolean(),
  }),
  cuval: z.object({
    title: z.string().max(40),
    joinHint: z.string().max(80),
    keywords: z.array(z.string().trim().min(1).max(24)).min(1).max(6),
    lanes: z.number().int().min(2).max(10),
    trackM: z.number().min(15).max(80),
    lobbySec: z.number().int().min(3).max(120),
    maxRaceSec: z.number().int().min(20).max(300),
    breakSec: z.number().int().min(4).max(60),
    autoNext: z.boolean(),
    bots: z.boolean(),
    minRunners: z.number().int().min(2).max(10),
    botSpeed: z.number().min(0.1).max(4),
    baseSpeed: z.number().min(0).max(2),
    maxSpeed: z.number().min(1).max(8),
    likePower: z.number().min(0).max(20),
    commentPower: z.number().min(0).max(50),
    coinPower: z.number().min(0).max(50),
    followPower: z.number().min(0).max(100),
    sharePower: z.number().min(0).max(100),
  }),
  mode: z.enum(['halay', 'halat', 'ankara', 'tavaf', 'ramy', 'cuval', 'bilek']),
});

export const loginSchema = z.object({ password: z.string().min(1).max(200) });

export const testJoinSchema = z.object({
  name: name.min(1).max(40).optional(),
  userId: z.string().max(64).optional(),
  count: z.number().int().min(1).max(500).default(1),
});

export const testCommentSchema = z.object({
  userId: z.string().max(64).optional(),
  name: name.max(40).optional(),
  text: z.string().min(1).max(300),
});

export const testGiftSchema = z.object({
  userId: z.string().max(64).optional(),
  name: name.max(40).optional(),
  giftId: z.string().min(1).max(64),
  count: z.number().int().min(1).max(500).default(1),
  /** true ise streak olarak art arda 1..count olaylari gonderilir */
  asStreak: z.boolean().default(false),
});

export const testSimpleSchema = z.object({
  type: z.enum(['like', 'follow', 'share', 'member']),
  userId: z.string().max(64).optional(),
  name: name.max(40).optional(),
  count: z.number().int().min(1).max(10000).default(1),
});

/** Halat cekme test paneli: bir takim adina sahte olay */
export const halatTestSchema = z.object({
  team: z.enum(['red', 'blue']),
  kind: z.enum(['join', 'comment', 'like', 'gift', 'follow', 'share']),
  count: z.number().int().min(1).max(200).default(1),
  giftId: z.string().min(1).max(64).optional(),
});

/** Cuval yarisi test paneli */
export const cuvalTestSchema = z.object({
  kind: z.enum(['join', 'comment', 'like', 'gift', 'follow', 'share']),
  count: z.number().int().min(1).max(200).default(1),
  giftId: z.string().min(1).max(64).optional(),
});

export const burstSchema = z.object({
  eventsPerSec: z.number().int().min(1).max(2000).default(200),
  seconds: z.number().min(1).max(60).default(10),
});

export const triggerEffectSchema = z.object({
  action: actionTypeSchema,
  variant: z.string().max(32).optional(),
  userId: z.string().max(64).optional(),
  durationSec: z.number().min(1).max(120).optional(),
});

export const announceSchema = z.object({ text: z.string().trim().min(1).max(200) });

export const connectSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^@?[A-Za-z0-9._]+$/, 'Geçersiz kullanıcı adı'),
});

export const musicTrackPatchSchema = z.object({
  bpm: z.number().min(60).max(200),
  offsetMs: z.number().min(-5000).max(5000).default(0),
  title: z.string().max(100).optional(),
  /** Vurus zamanlari (sn, artan); null: haritayi sil */
  beats: z.array(z.number().finite().min(0).max(36000)).min(8).max(20000).nullable().optional(),
});

/** Panelden yayin ekranindaki muzigi yonetme */
export const musicControlSchema = z.object({
  action: z.enum(['next', 'play']),
  file: z.string().min(1).max(200).optional(),
});

/** Yayin ekrani -> sunucu: su an calan sarki */
export const nowPlayingSchema = z.object({ file: z.string().min(1).max(200).nullable() });

export const overlayPerfSchema = z.object({
  fps: z.number().min(0).max(1000),
  quality: z.enum(['ultra', 'high', 'medium', 'low']),
  characters: z.number().int().min(0).max(10000),
  drawCalls: z.number().int().min(0).max(1_000_000),
  triangles: z.number().int().min(0).max(1_000_000_000),
  width: z.number().int().min(0).max(20000),
  height: z.number().int().min(0).max(20000),
});
