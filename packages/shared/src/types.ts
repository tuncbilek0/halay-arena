/* =====================================================================
 *  HalayArena paylasilan tipler (sunucu + web + kopru)
 * ===================================================================== */

// ---------------------------------------------------------------------
//  Normalize edilmis canli yayin olaylari
// ---------------------------------------------------------------------

export type EventSource = 'tiktok' | 'simulation' | 'test';

export interface LiveUser {
  /** TikTok'un sayisal benzersiz kullanici kimligi. Tekil anahtar budur. */
  userId: string;
  /** @kullaniciadi (degisebilir, tekil anahtar DEGILDIR) */
  uniqueId: string;
  /** Gorunen ad (degisebilir) */
  nickname: string;
  avatarUrl?: string;
}

interface BaseLiveEvent {
  /** Kaynaga ozgu mesaj kimligi (tekillestirme icin) */
  id: string;
  source: EventSource;
  /** Olayin olustugu zaman (ms) */
  ts: number;
  user: LiveUser;
}

export interface ChatLiveEvent extends BaseLiveEvent {
  type: 'chat';
  text: string;
}

export interface GiftLiveEvent extends BaseLiveEvent {
  type: 'gift';
  giftId: string;
  giftName: string;
  /** Tek bir hediyenin jeton (coin/diamond) degeri - TikTok'un bildirdigi deger */
  diamondCount: number;
  /** Streak icindeki toplam adet (kumulatif) */
  repeatCount: number;
  /** Streak bitti mi? Streak'siz hediyelerde true */
  repeatEnd: boolean;
  /** giftType === 1 => streak (kombo) yapilabilen hediye */
  streakable: boolean;
  /** Ayni streak'e ait olaylari baglayan kimlik */
  groupId: string;
  imageUrl?: string;
}

export interface LikeLiveEvent extends BaseLiveEvent {
  type: 'like';
  likeCount: number;
  totalLikes?: number;
}

export interface FollowLiveEvent extends BaseLiveEvent {
  type: 'follow';
}

export interface ShareLiveEvent extends BaseLiveEvent {
  type: 'share';
}

export interface MemberLiveEvent extends BaseLiveEvent {
  type: 'member';
}

export type LiveEvent =
  | ChatLiveEvent
  | GiftLiveEvent
  | LikeLiveEvent
  | FollowLiveEvent
  | ShareLiveEvent
  | MemberLiveEvent;

export type LiveEventType = LiveEvent['type'];

// ---------------------------------------------------------------------
//  Baglanti durumu
// ---------------------------------------------------------------------

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline' // yayinci su an canli degil
  | 'error';

export interface ConnectionStatus {
  state: ConnectionState;
  username: string;
  roomId?: string;
  message?: string;
  since: number;
  /** Bir sonraki yeniden baglanma denemesine kalan ms */
  retryInMs?: number;
  attempts: number;
  /** Kopru sureci calisiyor mu */
  bridgeAlive: boolean;
}

// ---------------------------------------------------------------------
//  Aksiyonlar, kurallar, komutlar
// ---------------------------------------------------------------------

export type ActionType =
  | 'none'
  | 'join'
  | 'special_dance'
  | 'figure'
  | 'drum_solo'
  | 'zurna_solo'
  | 'become_leader'
  | 'stage_show'
  | 'confetti'
  | 'fireworks'
  | 'tempo_boost'
  | 'couple_dance'
  | 'hearts'
  | 'taki';

/** Takı töreni parçaları (tamamen görsel/eğlence amaçlı; gerçek değer taşımaz) */
export type TakiKind = 'ceyrek' | 'yarim' | 'tam' | 'bilezik';
export type TakiTotals = Record<TakiKind, number>;

export type EffectLane = 'character' | 'chain' | 'musician' | 'stage' | 'leader' | 'instant';

export type SpecialDanceVariant = 'spin' | 'kick' | 'shimmy' | 'jump' | 'random';
export type FigureVariant = 'cokme' | 'omuz' | 'zipla' | 'don' | 'random';

export interface ActionParams {
  variant?: string;
  /** 0.5 - 2 arasi yogunluk carpani */
  intensity?: number;
}

export interface CommandDef {
  id: string;
  /** Yorumda aranacak anahtar kelime, orn. HALAY */
  keyword: string;
  match: 'exact' | 'startsWith' | 'contains';
  action: ActionType;
  params: ActionParams;
  enabled: boolean;
  /** Ayni kullanicinin bu komutu tekrar tetikleyebilmesi icin bekleme (sn) */
  cooldownSec: number;
}

export type GiftMatchKind = 'giftId' | 'giftName' | 'diamondRange';

export interface GiftRule {
  id: string;
  label: string;
  matchKind: GiftMatchKind;
  giftId?: string;
  giftName?: string;
  minDiamonds?: number;
  maxDiamonds?: number;
  action: ActionType;
  params: ActionParams;
  /** 0-100, yuksek olan once oynatilir */
  priority: number;
  durationSec: number;
  /** Kullanici basina bekleme (sn) */
  cooldownSec: number;
  /** Hediye gonderen kisi otomatik olarak halaya katilsin mi */
  autoJoin: boolean;
  enabled: boolean;
}

export interface GiftCatalogItem {
  giftId: string;
  name: string;
  diamondCount: number;
  imageUrl?: string;
  streakable: boolean;
  source: 'tiktok' | 'sample';
}

export interface BlockedUser {
  userId: string;
  uniqueId: string;
  nickname: string;
  reason: string;
  createdAt: number;
}

// ---------------------------------------------------------------------
//  Ayarlar
// ---------------------------------------------------------------------

export type VenueId = 'village' | 'garden' | 'square' | 'hall' | 'festival' | 'kina';
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type CameraMode =
  | 'wide'
  | 'orbit'
  | 'leader'
  | 'dolly'
  | 'crane'
  | 'musicians'
  | 'low';
export type DanceStyleId = 'duz' | 'govend' | 'omuz' | 'agir' | 'bar' | 'cepik';
export type FormationId = 'circle' | 'arc';
export type QualityLevel = 'ultra' | 'high' | 'medium' | 'low';
export type QualitySetting = 'auto' | QualityLevel;
export type LayoutMode = 'auto' | 'portrait' | 'landscape';

export interface SceneSettings {
  venue: VenueId;
  timeOfDay: TimeOfDay;
  cameraMode: CameraMode;
  autoDirector: boolean;
  autoDirectorIntervalSec: number;
  danceStyle: DanceStyleId;
  formation: FormationId;
  tempoBpm: number;
  /** Dans enerjisi 0.5 - 1.5 */
  danceIntensity: number;
  /** Isik siddeti carpani 0.5 - 1.5 */
  lightIntensity: number;
  musiciansVisible: boolean;
  coupleVisible: boolean;
  /** Gercek katilimci az iken halayi dolduran isimsiz koylu (NPC) dansci sayisi */
  fillerDancers: number;
  quality: QualitySetting;
  showNameTags: boolean;
  nameTagScale: number;
  /** Kamera gecis yumusakligi (sn) */
  cameraSmoothing: number;
}

export interface AudioSettings {
  muted: boolean;
  master: number;
  music: number;
  drums: number;
  zurna: number;
  sfx: number;
  announcer: number;
  /** 'procedural' (dahili davul-zurna), 'playlist' (calma listesi) veya music klasorundeki tek dosya (dongu) */
  musicSource: string;
  /** Calma listesindeki sarkilar (sirasiyla) */
  playlist: string[];
  /** Calma listesi karisik calsin */
  shuffle: boolean;
}

export type AnnounceCategory =
  | 'join'
  | 'leader'
  | 'gift'
  | 'musician'
  | 'show'
  | 'follow'
  | 'share'
  | 'hype'
  | 'welcome'
  | 'taki';

export interface AnnouncerSettings {
  enabled: boolean;
  /** Tarayicinin konusma sentezini kullan (Web Speech API) */
  voice: boolean;
  voiceName: string;
  rate: number;
  pitch: number;
  minGapSec: number;
  maxQueue: number;
  hypeIntervalSec: number;
  categories: Record<AnnounceCategory, boolean>;
  /** Uygunsuz isimleri hic seslendirme */
  speakNames: boolean;
}

export interface GameSettings {
  capacity: number;
  /** Ayni anda ekranda gosterilecek azami katilimci; kapasite dolunca bekleme sirasi */
  rotation: {
    enabled: boolean;
    intervalSec: number;
    /** Her rotasyonda cikacak kisi sayisi */
    batch: number;
    /** Halayda en az kalma suresi (sn) */
    minDanceSec: number;
  };
  /** Halaydan ayrilan kisinin tekrar katilabilmesi icin bekleme (sn) */
  rejoinCooldownSec: number;
  /** Bu sure boyunca hic etkilesim olmazsa rotasyonda once cikar (sn) */
  idleSec: number;
  /** Hediye gonderenler bekleme sirasinda one gecsin (TikTok uyumlu modda uygulanmaz) */
  giftersSkipQueue: boolean;
  /**
   * TikTok uyumlu mod: hediyeler oyunda hicbir avantaj saglamaz ve yayin ekraninda otomatik tepki uretmez
   * (TikTok "otomatik sistemlerle / programlanmis dongulerle hediye istemek" kurali). Katilim, ortadakiler ve
   * sira herkes icin esit doner. Hediyeler yalnizca yonetim panelinde gorunur; tesekkuru yayinci kendisi yapar.
   */
  tiktokSafe: boolean;
  /** Bekleme sirasinin ust siniri (dolunca yeni katilim istekleri alinmaz) */
  maxQueue: number;
  /** Halay basinin minimum kalma suresi (sn) */
  leaderMinHoldSec: number;
  /** Uygulama yeniden baslatilinca halaydakileri, sirayi ve halay basini geri yukle */
  restoreRoster: boolean;
  /**
   * Karakter cinsiyetini secme kelimeleri. Yorum yalnizca bu kelimeyse ("KADIN") ya da bir katilma /
   * takim kelimesiyle basliyorsa ("HALAY KADIN", "KIRMIZI ERKEK") gecerlidir; sohbet icinde gecmesi sayilmaz.
   */
  genderWords: { f: string[]; m: string[] };
  /** Profil fotografi gosterimi (izin/ayar) */
  showAvatars: boolean;
  /** Bir kullanicinin kuyrukta bekleyebilecek azami efekt sayisi */
  maxQueuedEffectsPerUser: number;
}

export interface LikeSettings {
  enabled: boolean;
  /** Topluluk sayacinin dolmasi icin gereken begeni */
  meterTarget: number;
  action: ActionType;
  durationSec: number;
}

export interface ModerationSettings {
  filterNames: boolean;
  filterComments: boolean;
  extraBlockedWords: string[];
  maxNameLength: number;
}

export interface OverlaySettings {
  brandTitle: string;
  joinHint: string;
  showJoinHint: boolean;
  showLeaderCard: boolean;
  showLikeMeter: boolean;
  showFeed: boolean;
  showSafeArea: boolean;
  /** Yayin ekraninda "en cok hediye gonderenler" siralamasi (halay / Ankara havasi) */
  showGiftBoard: boolean;
  layout: LayoutMode;
  accentColor: string;
}

export interface SimulationSettings {
  enabled: boolean;
  /** Dakikadaki ortalama yorum sayisi */
  commentsPerMin: number;
  /** Yorumlarin katilim komutu olma olasiligi 0-1 */
  joinRatio: number;
  giftsPerMin: number;
  likesPerMin: number;
  followsPerMin: number;
  /** Simule edilen benzersiz izleyici havuzu */
  viewerPool: number;
}

export interface PrivacySettings {
  /** Olay gecmisinin saklanacagi gun */
  retainDays: number;
}

export interface TikTokSettings {
  username: string;
  autoReconnect: boolean;
  /** Euler Stream imza API anahtari (istege bagli). Asla istemciye gonderilmez. */
  signApiKey: string;
}

// ---------------------------------------------------------------------
//  Oyun modu: halay / halat cekme
// ---------------------------------------------------------------------

/** Yayinda hangi oyun oynaniyor (ayni sunucu, ayni TikTok baglantisi, ayni yayin ekrani adresi) */
export type GameMode = 'halay' | 'halat' | 'ankara' | 'tavaf' | 'ramy' | 'cuval' | 'bilek';
export type HalatTeamId = 'red' | 'blue';

export interface HalatTeamSettings {
  name: string;
  color: string;
  /** Takima katilma yorumlari (buyuk/kucuk harf ve Turkce karakter farki gozetilmez) */
  keywords: string[];
}

export interface HalatSettings {
  teams: Record<HalatTeamId, HalatTeamSettings>;
  /** Tur suresi (sn); sure bitince onde olan kazanir */
  roundSec: number;
  /** Tur sonu kutlama / ara (sn) */
  breakSec: number;
  /** Tur bitince yeni tur kendiliginden baslasin */
  autoNext: boolean;
  /** Tek tarafli tam ustunlukte bayragin ortadan cizgiye gitme suresi (sn): oyunun zorlugu */
  pullSec: number;
  /** Takim uyesinin her begenisi */
  likePower: number;
  /** Takim uyesinin her yorumu (kisi basi 2 sn'de bir) */
  commentPower: number;
  /** Hediyenin her jetonu */
  coinPower: number;
  followPower: number;
  sharePower: number;
  /** Takim basina ekranda ipe asilan en fazla karakter */
  visiblePerTeam: number;
}

/** Ankara havasi modu: halay motoru (katilim, kapasite, hediyeler) + el cirpan halka + ortada kasikla oynayan iki kisi */
export interface AnkaraSettings {
  /** Yayin ekranindaki katilim cagrisi */
  joinHint: string;
  /** Ortadaki ikinci kisi kac saniyede bir degisir (ilk kisi her zaman siranin basindaki "meydanin yildizi") */
  rotateSec: number;
  /** Hediye gonderen kac saniye ortada oynar */
  giftSec: number;
  /** Davul-zurna halkanin arkasinda gorunsun */
  musicians: boolean;
  /** Hediye siralamasinin 1.'si ortada oynasin (meydanin yildizi); kapaliysa halay basi */
  topGifterCenter: boolean;
}

/**
 * Kabe tavafi modu: izleyiciler TAVAF yazinca ihramli bir haci olarak Kabe'nin etrafinda saat yonunun
 * tersine yurur; sart sayisi isminde gorunur, tamamlayinca anons edilir. Muzik/dans/gosteri efekti yoktur.
 */
export interface TavafSettings {
  /** Yayin ekranindaki baslik (bu modda marka basligi yerine) */
  title: string;
  joinHint: string;
  /** Bir sartin (turun) suresi (sn) */
  lapSec: number;
  /** Tavaf kac sart (geleneksel: 7) */
  laps: number;
  /** Tavafini tamamlayan metaftan ayrilip yerini siradakine birakir */
  leaveAfter: boolean;
  /** Kalabaligi dolduran isimsiz haci sayisi */
  crowd: number;
  /** true: muzik ayari (calma listesi vb.) calar; false: yalnizca hafif kalabalik ugultusu */
  music: boolean;
}

/**
 * Seytan taslama (cemrelerde tas atma): izleyiciler TASLA yazinca ihramli bir haci olarak sirayla cemrelere
 * yedişer tas atar. Seytan figuru yoktur; cemreler gercekteki gibi tas duvarlardir. Muzik/gosteri efekti yoktur.
 */
export interface RamySettings {
  title: string;
  joinHint: string;
  /** 1: bayramin ilk gunu yalniz Akabe; 3: tesrik gunleri uc cemre */
  jamarat: 1 | 3;
  /** Cemre basina tas */
  pebbles: number;
  /** Iki tas arasi sure (sn) */
  throwSec: number;
  leaveAfter: boolean;
  crowd: number;
  music: boolean;
}

/**
 * Cuval yarisi: izleyiciler YARIŞ yazinca bir kulvara girer; begeni, yorum ve hediyeleriyle cuvalin icinde
 * ziplayarak bitis cizgisine kosar. Yarislar arka arkaya gelir, ilk uce giren kursuye cikar.
 */
export interface CuvalSettings {
  title: string;
  joinHint: string;
  /** Yarisa katilma yorumlari (buyuk/kucuk harf ve Turkce karakter farki gozetilmez) */
  keywords: string[];
  /** Kulvar sayisi (bir yarista en fazla kisi) */
  lanes: number;
  /** Pist uzunlugu (m) */
  trackM: number;
  /** Ilk katilimdan sonra yeni kisilerin beklendigi sure (sn); kulvarlar dolarsa erken baslar */
  lobbySec: number;
  /** Kimse bitiremezse yaris bu surede biter, en ondeki kazanir (sn) */
  maxRaceSec: number;
  /** Kursu / sonraki yarisa kadar ara (sn) */
  breakSec: number;
  autoNext: boolean;
  /** Bos kulvarlara koylu cocuklar (yapay yarisci) girsin */
  bots: boolean;
  /** Yapay yariscilarla tamamlanacak en az yarisci sayisi */
  minRunners: number;
  /** Yapay yariscilarin ortalama hizi (m/sn) */
  botSpeed: number;
  /** Hic destek almayan yariscinin hizi (m/sn) */
  baseSpeed: number;
  /** Ust hiz (m/sn) */
  maxSpeed: number;
  /** Yariscinin her begenisi (m) */
  likePower: number;
  /** Yariscinin her yorumu (m, kisi basi 1,5 sn'de bir) */
  commentPower: number;
  /** Hediyenin her jetonu (m) */
  coinPower: number;
  followPower: number;
  sharePower: number;
}

export interface Settings {
  /** Aktif oyun */
  mode: GameMode;
  game: GameSettings;
  scene: SceneSettings;
  audio: AudioSettings;
  announcer: AnnouncerSettings;
  likes: LikeSettings;
  moderation: ModerationSettings;
  overlay: OverlaySettings;
  simulation: SimulationSettings;
  privacy: PrivacySettings;
  tiktok: TikTokSettings;
  halat: HalatSettings;
  ankara: AnkaraSettings;
  tavaf: TavafSettings;
  ramy: RamySettings;
  cuval: CuvalSettings;
}

/** Yayin ekranina gonderilen (gizli bilgi icermeyen) ayarlar */
export type PublicSettings = Pick<Settings, 'mode' | 'scene' | 'audio' | 'announcer' | 'overlay' | 'likes' | 'halat' | 'ankara' | 'tavaf' | 'ramy' | 'cuval'> & {
  game: Pick<GameSettings, 'capacity' | 'showAvatars' | 'tiktokSafe'>;
};

export interface HalatMember {
  userId: string;
  gender?: Gender;
  displayName: string;
  avatarUrl?: string;
  seed: number;
  /** Bu turdaki katkisi (guc) */
  power: number;
  joinedAt: number;
}

export interface HalatTeamState {
  id: HalatTeamId;
  name: string;
  color: string;
  /** Takimdaki kisi sayisi */
  count: number;
  /** Bu turda en cok katki yapandan baslayarak (en fazla 24 kisi) */
  members: HalatMember[];
  /** Bu turdaki toplam guc */
  power: number;
  /** Anlik cekis gucu 0..1 (son saniyelerin katkisi) */
  pull: number;
  /** Kazanilan tur sayisi */
  score: number;
  /** Bilek guresi: masadaki guresci (tur basinda takimin en cok katki vereni; tur boyunca degismez) */
  captain?: string | null;
}

export interface HalatSnapshot {
  status: 'waiting' | 'running' | 'won' | 'paused';
  round: number;
  serverTime: number;
  /** running: turun bitisi; won: yeni turun baslangici (ms) */
  endsAt: number;
  /** Bayragin konumu: -1 kirmizi kazandi ... 0 orta ... 1 mavi kazandi */
  rope: number;
  teams: Record<HalatTeamId, HalatTeamState>;
  winner: HalatTeamId | null;
  lastGift?: { userId: string; displayName: string; giftName: string; count: number; team: HalatTeamId; at: number };
  version: number;
}

export interface CuvalRunner {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  gender?: Gender;
  seed: number;
  /** 0'dan baslayan kulvar numarasi */
  lane: number;
  /** Koylu (yapay yarisci) */
  bot: boolean;
  /** Baslangic cizgisinden uzaklik (m) */
  pos: number;
  /** Anlik hiz (m/sn); ekran iki durum arasini bununla tahmin eder */
  speed: number;
  /** Hediye etkisi 0..1 (gorsel: daha yuksek ziplama, toz) */
  turbo: number;
  /** Bitis suresi (ms, yaris basindan) */
  timeMs?: number;
  /** Bitis sirasi (1: birinci) */
  place?: number;
}

export interface CuvalChampion {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  wins: number;
}

export interface CuvalSnapshot {
  status: 'waiting' | 'lobby' | 'countdown' | 'running' | 'finished';
  race: number;
  serverTime: number;
  /** lobby: geri sayimin baslangici; countdown: yarisin baslangici; running: sure sonu; finished: sonraki yaris */
  endsAt: number;
  /** running / finished: yarisin basladigi an (ms) */
  startedAt: number;
  trackM: number;
  lanes: number;
  /** Bu yaristakiler (kulvar sirasiyla) */
  runners: CuvalRunner[];
  /** Sonraki yarisi bekleyen kisi sayisi */
  waiting: number;
  /** finished: ilk uc */
  podium: CuvalRunner[];
  /** En cok yaris kazananlar (en fazla 5) */
  champions: CuvalChampion[];
  lastGift?: { userId: string; displayName: string; giftName: string; count: number; at: number };
  version: number;
}

// ---------------------------------------------------------------------
//  Oyun durumu
// ---------------------------------------------------------------------

/** Karakter cinsiyeti: izleyici secer (KADIN / ERKEK); secmediyse kullanici kimliginden belirlenir */
export type Gender = 'm' | 'f';

export interface Participant {
  userId: string;
  /** Izleyicinin sectigi karakter cinsiyeti (yoksa tohumdan) */
  gender?: Gender;
  uniqueId: string;
  displayName: string;
  /** Ayar ve izin uygunsa avatar URL'si (proxy uzerinden) */
  avatarUrl?: string;
  /** Gorunumu belirleyen deterministik tohum */
  seed: number;
  joinedAt: number;
  lastActiveAt: number;
  /** Bu oturumdaki toplam hediye degeri (tahmini jeton) */
  giftValue: number;
  source: EventSource;
}

export interface QueueEntry {
  userId: string;
  displayName: string;
  enqueuedAt: number;
  priority: number;
}

export interface ActiveEffect {
  id: string;
  action: ActionType;
  lane: EffectLane;
  userId?: string;
  displayName?: string;
  variant?: string;
  intensity: number;
  startedAt: number;
  endsAt: number;
  priority: number;
  /** Tetikleyen hediye adi vb. */
  label?: string;
  /** Ayni olaydaki adet (orn. seri hediyede takilan altin sayisi) */
  count?: number;
}

export interface MusicianState {
  /** Muzisyenin uzerinde gorunen etiket */
  label: string;
  /** Etkinligi tetikleyen kullanici */
  byUserId?: string;
  byName?: string;
  soloUntil?: number;
}

export interface GiftBoardEntry {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  /** Bu yayinda gonderdigi hediyelerin toplam jetonu (tahmini) */
  coins: number;
  /** Son hediye zamani (ms) */
  at: number;
}

export interface GameStateSnapshot {
  status: 'running' | 'paused';
  serverTime: number;
  /** Halay zinciri - index 0 halay basi */
  chain: Participant[];
  leaderId: string | null;
  queue: QueueEntry[];
  capacity: number;
  effects: ActiveEffect[];
  musicians: { drummer: MusicianState; zurna: MusicianState };
  likeMeter: { value: number; target: number };
  lastJoin?: { userId: string; displayName: string; at: number };
  lastGift?: { userId: string; displayName: string; giftName: string; count: number; imageUrl?: string; at: number };
  /** Bu oturumda gelin ve damada takilan takilar (gorsel) */
  taki: TakiTotals;
  /** Bu oturumda tavafini tamamlayan sayisi (Kabe tavafi modu) */
  tavafDone?: number;
  /** Bu oturumda taslamayi tamamlayan sayisi (Seytan taslama modu) */
  ramyDone?: number;
  /** Bu yayinda en cok hediye gonderenler (jeton toplamina gore, en fazla 5) */
  giftBoard?: GiftBoardEntry[];
  /** Sahne/ayar degisikliklerini istemcilere bildirmek icin surum */
  version: number;
}

// ---------------------------------------------------------------------
//  Yayin ekranina giden anlik olaylar (bildirim, efekt, anons)
// ---------------------------------------------------------------------

export type FxEvent =
  | {
      kind: 'join';
      userId: string;
      displayName: string;
      avatarUrl?: string;
      /** DAVUL / ZURNA komutlariyla katilimda muzisyen selami */
      cheer?: 'drum' | 'zurna';
      at: number;
    }
  | { kind: 'leave'; userId: string; displayName: string; reason: 'rotation' | 'removed' | 'blocked' | 'reset' | 'completed'; at: number }
  | { kind: 'tavaf'; event: 'complete'; userId: string; displayName: string; avatarUrl?: string; at: number }
  | { kind: 'ramy'; event: 'complete'; userId: string; displayName: string; avatarUrl?: string; at: number }
  | { kind: 'queued'; userId: string; displayName: string; position: number; at: number }
  | {
      kind: 'gift';
      userId: string;
      displayName: string;
      giftName: string;
      count: number;
      diamondCount: number;
      imageUrl?: string;
      tier: 'small' | 'medium' | 'large' | 'huge';
      at: number;
    }
  | { kind: 'effect'; effect: ActiveEffect; at: number }
  | { kind: 'leader'; userId: string; displayName: string; at: number }
  | { kind: 'follow'; displayName: string; at: number }
  | { kind: 'share'; displayName: string; at: number }
  | { kind: 'likeMeter'; at: number }
  | { kind: 'announce'; id: string; text: string; speak: string; category: AnnounceCategory; at: number }
  | { kind: 'toast'; text: string; tone: 'info' | 'warn'; at: number }
  | {
      kind: 'cuval';
      event: 'join' | 'queued' | 'gift' | 'turbo' | 'lobby' | 'countdown' | 'start' | 'finish' | 'race_end';
      userId?: string;
      displayName?: string;
      avatarUrl?: string;
      giftName?: string;
      count?: number;
      /** Hediye jetonu / yaris numarasi */
      value?: number;
      /** finish: bitis sirasi */
      place?: number;
      at: number;
    }
  | {
      kind: 'halat';
      event: 'join' | 'gift' | 'surge' | 'round_start' | 'round_end' | 'lead';
      team: HalatTeamId | null;
      userId?: string;
      displayName?: string;
      avatarUrl?: string;
      giftName?: string;
      count?: number;
      /** Hediye jetonu / katki gucu */
      value?: number;
      at: number;
    };

// ---------------------------------------------------------------------
//  Yonetim paneli verileri
// ---------------------------------------------------------------------

export interface FeedEntry {
  id: string;
  ts: number;
  type: LiveEventType | 'system';
  source: EventSource | 'system';
  userId?: string;
  name?: string;
  text: string;
  value?: number;
}

export interface PipelineStats {
  received: number;
  processed: number;
  duplicates: number;
  dropped: number;
  invalid: number;
  queueLength: number;
  eventsPerSec: number;
}

export interface OverlayPerf {
  fps: number;
  quality: QualityLevel;
  characters: number;
  drawCalls: number;
  triangles: number;
  width: number;
  height: number;
  at: number;
}

export interface SessionStats {
  sessionId: string;
  startedAt: number;
  totals: {
    participants: number;
    uniqueViewers: number;
    comments: number;
    likeEvents: number;
    likes: number;
    gifts: number;
    giftItems: number;
    follows: number;
    shares: number;
    joins: number;
  };
  /** TikTok'un bildirdigi hediye jeton degerlerinden hesaplanan TAHMINI toplam.
   *  Yayincinin gercek kazanci DEGILDIR. */
  estimatedCoins: number;
  giftsByType: { giftId: string; giftName: string; count: number; coins: number }[];
  topParticipants: { userId: string; displayName: string; score: number; gifts: number; comments: number }[];
}

export interface AdminStatus {
  connection: ConnectionStatus;
  simulation: boolean;
  pipeline: PipelineStats;
  overlays: number;
  overlayPerf: OverlayPerf | null;
  uptimeSec: number;
  /** Yayin ekraninda su an calan sarki (dahili muzikte null) */
  nowPlaying: { file: string; title: string; at: number } | null;
}

export interface MusicTrack {
  file: string;
  title: string;
  /** Ortalama tempo; vurus haritasi yoksa dans bu tempoya kilitlenir */
  bpm: number;
  offsetMs: number;
  /** Otomatik cikarilmis vurus haritasi var (dans her vurusa kilitlenir, kayan tempoda bile) */
  hasBeats?: boolean;
}
