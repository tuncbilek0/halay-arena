import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  isTeamMode,
  deepMerge,
  hashString,
  settingsSchema,
  toPublicSettings,
  type AdminStatus,
  type CommandDef,
  type FeedEntry,
  type GiftCatalogItem,
  type GiftRule,
  type LiveEvent,
  type MusicTrack,
  type OverlayPerf,
  type Settings,
} from '@halay/shared';
import type { AppConfig } from './config';
import { Database } from './db/database';
import { Repositories } from './db/repositories';
import { GameEngine } from './game/gameEngine';
import { CuvalEngine } from './game/cuvalEngine';
import { HalatEngine } from './game/halatEngine';
import { RuleEngine } from './game/rules';
import { proxiedAvatarUrl } from './http/avatarProxy';
import { SimulationSource } from './live/simulationSource';
import { TikTokSource } from './live/tiktokSource';
import { EventPipeline } from './pipeline/pipeline';

const AUDIO_EXT = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.aac', '.flac', '.webm']);

/**
 * Uygulama servis katmani: veritabani, olay hatti, oyun motoru ve canli
 * kaynaklari birbirine baglar. HTTP katmanindan bagimsizdir (testlerde
 * dogrudan kullanilir).
 */
export class HalayApp {
  readonly database: Database;
  readonly repos: Repositories;
  settings: Settings;
  commands: CommandDef[];
  giftRules: GiftRule[];
  readonly engine: GameEngine;
  /** Halat cekme modu (ayarlarda mode = 'halat' iken olaylari isler) */
  readonly halat: HalatEngine;
  /** Cuval yarisi modu (ayarlarda mode = 'cuval' iken olaylari isler) */
  readonly cuval: CuvalEngine;
  readonly pipeline: EventPipeline;
  readonly tiktok: TikTokSource;
  readonly simulation: SimulationSource;
  overlayPerf: OverlayPerf | null = null;
  /** Yayin ekraninin bildirdigi, su an calan sarki */
  nowPlaying: AdminStatus['nowPlaying'] = null;
  overlayCount = 0;
  private catalogCache: GiftCatalogItem[] | null = null;
  private timers: NodeJS.Timeout[] = [];
  private readonly startedAt = Date.now();
  readonly systemFeed: ((e: FeedEntry) => void)[] = [];
  private sysSeq = 0;

  constructor(readonly config: AppConfig) {
    this.database = new Database(config.dbFile);
    this.repos = new Repositories(this.database);
    this.settings = this.repos.settings.load();
    this.commands = this.repos.commands.list();
    this.giftRules = this.repos.giftRules.list();

    const rules = new RuleEngine(
      () => this.commands,
      () => this.giftRules,
    );
    this.engine = new GameEngine({
      settings: () => this.settings,
      rules,
      isBlocked: (id) => this.repos.blocked.isBlocked(id),
      avatarUrl: (raw) => proxiedAvatarUrl(raw),
      genders: {
        get: (id) => this.repos.prefs.gender(id),
        set: (id, g) => {
          this.repos.prefs.setGender(id, g);
          // Halat cekme / cuval yarisindaki karakter de degissin
          this.halat?.touch();
          this.cuval?.touchView();
        },
      },
      onGiftSeen: (g) => {
        if (g.giftId.startsWith('sim-')) return;
        this.repos.catalog.learn({ ...g, source: 'tiktok' });
        this.catalogCache = null;
      },
    });
    this.halat = new HalatEngine({
      settings: () => this.settings,
      isBlocked: (id) => this.repos.blocked.isBlocked(id),
      nameFor: (u) => this.engine.displayNameFor(u),
      avatarUrl: (raw) => proxiedAvatarUrl(raw),
      genderOf: (id) => this.repos.prefs.gender(id),
    });
    this.cuval = new CuvalEngine({
      settings: () => this.settings,
      isBlocked: (id) => this.repos.blocked.isBlocked(id),
      nameFor: (u) => this.engine.displayNameFor(u),
      avatarUrl: (raw) => proxiedAvatarUrl(raw),
      genderOf: (id) => this.repos.prefs.gender(id),
    });
    // Ortak motor her olayi gorur (panel akisi, istatistik, hediye katalogu); halat / cuval modunda oyun kendi motorundadir
    this.pipeline = new EventPipeline((ev) => {
      this.engine.handle(ev);
      if (isTeamMode(this.settings.mode)) this.halat.handle(ev);
      else if (this.settings.mode === 'cuval') this.cuval.handle(ev);
    });
    this.tiktok = new TikTokSource(config.bridgeEntry, () => this.settings.tiktok.autoReconnect);
    this.tiktok.on('event', (raw) => this.pipeline.ingest(raw));
    this.tiktok.on('log', (m) => console.log(m));
    this.tiktok.on('status', (s) => {
      this.system(`TikTok: ${s.state}${s.message ? ` — ${s.message}` : ''}`);
      // Her yayinin kendi hediye siralamasi: yeni yayina (farkli oda) baglaninca sifirlanir
      if (s.state === 'connected' && s.roomId && this.engine.setLiveRoom(s.roomId)) {
        this.system('Yeni yayın: hediye sıralaması sıfırlandı');
        console.log(`[oyun] yeni yayın (oda ${s.roomId}): hediye sıralaması sıfırlandı`);
      }
    });
    this.simulation = new SimulationSource(
      () => this.settings.simulation,
      () => this.catalog(),
    );
    this.simulation.joinLines = () =>
      isTeamMode(this.settings.mode) ? this.halatJoinLines() : this.settings.mode === 'cuval' ? this.cuvalJoinLines() : null;
    this.simulation.on('event', (ev) => this.pipeline.ingest(ev));
    this.engine.on('feed', (e) => this.repos.eventLog.push(this.engine.stats.sessionId, e));
  }

  start(): void {
    // Kadro, simulasyon/canli olaylar zinciri doldurmadan once geri yuklenir
    this.restoreRoster();
    this.restoreHalat();
    this.restoreCuval();
    this.pipeline.start();
    // Yeniden baslatmadan once TikTok'a bagliysa (yonetici "Yayina bagla" demis, "kes" dememisse) yeniden baglan
    this.safe(() => {
      const want = this.repos.settings.getKv('tiktok-active');
      if (want && this.settings.tiktok.autoReconnect) {
        this.tiktok.connect(want, this.settings.tiktok.signApiKey);
        this.system(`TikTok bağlantısı yeniden kuruluyor (@${want})`);
        console.log(`[tiktok] yeniden başlatma sonrası otomatik bağlanılıyor: @${want}`);
      }
    });
    if (this.settings.simulation.enabled) this.simulation.start();
    this.timers.push(
      setInterval(() => {
        this.safe(() => this.engine.tick());
        if (isTeamMode(this.settings.mode)) this.safe(() => this.halat.tick());
        else if (this.settings.mode === 'cuval') this.safe(() => this.cuval.tick());
      }, 200),
    );
    this.timers.push(
      setInterval(() => {
        this.safe(() => this.repos.eventLog.flush());
        this.safe(() => this.repos.sessions.save(this.engine.stats.snapshot()));
        this.safe(() => this.repos.roster.save(this.engine.exportRoster()));
        this.safe(() => this.saveHalat());
        this.safe(() => this.saveCuval());
      }, 5000),
    );
    this.timers.push(
      setInterval(() => this.safe(() => this.repos.eventLog.purgeOlderThan(this.settings.privacy.retainDays)), 3600_000),
    );
    this.safe(() => this.repos.eventLog.purgeOlderThan(this.settings.privacy.retainDays));
    for (const t of this.timers) t.unref?.();
    this.system('HalayArena başlatıldı');
  }

  /** Yonetici baglantisi: istek kalici olarak hatirlanir, yeniden baslatmada surdurulur */
  connectTikTok(username: string): void {
    this.tiktok.connect(username, this.settings.tiktok.signApiKey);
    this.safe(() => this.repos.settings.setKv('tiktok-active', username));
  }

  disconnectTikTok(): void {
    this.tiktok.disconnect();
    this.safe(() => this.repos.settings.setKv('tiktok-active', null));
  }

  private restoreRoster(): void {
    if (!this.settings.game.restoreRoster) return;
    this.safe(() => {
      const r = this.engine.restoreRoster(this.repos.roster.load());
      if (r) this.system(`Önceki oturumdan ${r.chain} katılımcı${r.queue ? ` ve sırada bekleyen ${r.queue} kişi` : ''} geri yüklendi`);
    });
  }

  private restoreHalat(): void {
    this.safe(() => {
      const raw = this.repos.settings.getKv('halat');
      if (!raw) return;
      const n = this.halat.restoreState(JSON.parse(raw));
      if (n) this.system(`Halat çekme: önceki oturumdan ${n} takım üyesi ve skor geri yüklendi`);
    });
  }

  private lastHalatSave = '';
  private lastHalatSavedAt = 0;
  private saveHalat(): void {
    const st = this.halat.exportState();
    const key = JSON.stringify({ ...st, savedAt: 0 });
    // Degismediyse yalnizca dakikada bir tazele (kayit "taze" kalsin)
    if (key === this.lastHalatSave && Date.now() - this.lastHalatSavedAt < 60_000) return;
    this.lastHalatSave = key;
    this.lastHalatSavedAt = Date.now();
    this.repos.settings.setKv('halat', JSON.stringify(st));
  }

  private restoreCuval(): void {
    this.safe(() => {
      const raw = this.repos.settings.getKv('cuval');
      if (!raw) return;
      const n = this.cuval.restoreState(JSON.parse(raw));
      if (n) this.system(`Çuval yarışı: önceki oturumdan ${n} şampiyon geri yüklendi`);
    });
  }

  private lastCuvalSave = '';
  private saveCuval(): void {
    const st = this.cuval.exportState();
    const key = JSON.stringify({ ...st, savedAt: 0 });
    if (key === this.lastCuvalSave) return;
    this.lastCuvalSave = key;
    this.repos.settings.setKv('cuval', JSON.stringify(st));
  }

  /** Simulasyonda cuval yarisi modunda yazilacak katilim yorumlari */
  private cuvalJoinLines(): string[] {
    const k = this.settings.cuval.keywords;
    return [...k, ...k.map((x) => x.toLocaleLowerCase('tr-TR')), `${k[0]}!`];
  }

  /** Simulasyonda halat modunda yazilacak takim secimi yorumlari */
  private halatJoinLines(): string[] {
    const t = this.settings.halat.teams;
    const lines: string[] = [];
    for (const team of [t.red, t.blue]) {
      for (const k of team.keywords) lines.push(k, k.toLocaleLowerCase('tr-TR'));
      lines.push(`${team.keywords[0]} takım!`);
    }
    return lines;
  }

  /** Yonetici anonsu: aktif oyunun spikerine gider */
  announce(text: string): void {
    if (isTeamMode(this.settings.mode)) this.halat.announcer.manual(text.trim().slice(0, 200), Date.now());
    else if (this.settings.mode === 'cuval') this.cuval.announcer.manual(text.trim().slice(0, 200), Date.now());
    else this.engine.manualAnnounce(text);
  }

  private safe(fn: () => void): void {
    try {
      fn();
    } catch (e) {
      console.error('[uygulama] periyodik görev hatası', e);
    }
  }

  system(text: string): void {
    const e: FeedEntry = { id: `s-${++this.sysSeq}`, ts: Date.now(), type: 'system', source: 'system', text };
    for (const fn of this.systemFeed) fn(e);
  }

  // ------------------------------------------------------------------
  //  Ayarlar
  // ------------------------------------------------------------------

  updateSettings(patch: unknown): { ok: true; settings: Settings } | { ok: false; error: string } {
    const cleaned = structuredClone(patch) as any;
    // Maskelenmis API anahtari geri gelirse mevcut degeri koru
    if (cleaned?.tiktok?.signApiKey === MASK) delete cleaned.tiktok.signApiKey;
    const merged = deepMerge(structuredClone(this.settings), cleaned);
    const parsed = settingsSchema.safeParse(merged);
    if (!parsed.success) {
      const i = parsed.error.issues[0];
      return { ok: false, error: `${i?.path.join('.')}: ${i?.message}` };
    }
    const prevSim = this.settings.simulation.enabled;
    this.settings = parsed.data as Settings;
    this.settings.tiktok.username = this.settings.tiktok.username.replace(/^@/, '');
    this.repos.settings.save(this.settings);
    if (prevSim !== this.settings.simulation.enabled) {
      if (this.settings.simulation.enabled) this.simulation.start();
      else this.simulation.stop();
      this.system(`Simülasyon ${this.settings.simulation.enabled ? 'açıldı' : 'kapatıldı'}`);
    }
    this.engine.onSettingsChanged();
    return { ok: true, settings: this.settings };
  }

  adminSettings(): Settings {
    const s = structuredClone(this.settings);
    if (s.tiktok.signApiKey) s.tiktok.signApiKey = MASK;
    return s;
  }

  publicSettings() {
    return toPublicSettings(this.settings);
  }

  // ------------------------------------------------------------------
  //  Kurallar
  // ------------------------------------------------------------------

  setCommands(list: CommandDef[]): void {
    this.repos.commands.replaceAll(list);
    this.commands = this.repos.commands.list();
  }

  setGiftRules(list: GiftRule[]): void {
    this.repos.giftRules.replaceAll(list);
    this.giftRules = this.repos.giftRules.list();
  }

  catalog(): GiftCatalogItem[] {
    if (!this.catalogCache) this.catalogCache = this.repos.catalog.list();
    return this.catalogCache;
  }

  async fetchTikTokGifts(): Promise<{ ok: boolean; count: number; error?: string }> {
    const username = this.settings.tiktok.username;
    if (!username) return { ok: false, count: 0, error: 'Önce TikTok kullanıcı adını girin' };
    const r = await this.tiktok.fetchGifts(username);
    if (!r.ok) return { ok: false, count: 0, error: r.error };
    const n = this.repos.catalog.replaceTikTok(r.gifts);
    this.catalogCache = null;
    this.system(`TikTok hediye kataloğu güncellendi (${n} hediye)`);
    return { ok: true, count: n };
  }

  // ------------------------------------------------------------------
  //  Test olaylari (test paneli) - normal hattan gecer
  // ------------------------------------------------------------------

  testUser(name?: string, userId?: string): LiveEvent['user'] {
    const n = (name ?? '').trim() || `Test ${Math.floor(Math.random() * 900 + 100)}`;
    const id = userId?.trim() || `test-${hashString(n.toLocaleLowerCase('tr-TR'))}`;
    const uniqueId = n
      .toLocaleLowerCase('tr-TR')
      .replace(/[^a-z0-9çğıöşü._]+/g, '_')
      .slice(0, 30);
    return { userId: id, uniqueId, nickname: n };
  }

  private testSeq = 0;
  testEvent<T extends Record<string, unknown>>(type: LiveEvent['type'], user: LiveEvent['user'], extra: T): unknown {
    return { id: `test-${type}-${Date.now()}-${++this.testSeq}`, source: 'test', ts: Date.now(), type, user, ...extra };
  }

  // ------------------------------------------------------------------
  //  Muzik
  // ------------------------------------------------------------------

  listMusic(): MusicTrack[] {
    const meta = this.repos.music.all();
    let files: string[] = [];
    try {
      files = readdirSync(this.config.musicDir).filter((f) => {
        if (!AUDIO_EXT.has(path.extname(f).toLowerCase())) return false;
        try {
          return statSync(path.join(this.config.musicDir, f)).isFile();
        } catch {
          return false;
        }
      });
    } catch {
      files = [];
    }
    return files.map(
      (f) => meta.get(f) ?? { file: f, title: path.basename(f, path.extname(f)), bpm: 120, offsetMs: 0 },
    );
  }

  status(): AdminStatus {
    return {
      connection: this.tiktok.status(),
      simulation: this.simulation.running,
      pipeline: this.pipeline.stats(),
      overlays: this.overlayCount,
      overlayPerf: this.overlayPerf && Date.now() - this.overlayPerf.at < 10_000 ? this.overlayPerf : null,
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      nowPlaying: this.nowPlaying,
    };
  }

  shutdown(): void {
    for (const t of this.timers) clearInterval(t);
    this.simulation.stop();
    this.pipeline.stop();
    this.tiktok.shutdown();
    this.safe(() => this.repos.eventLog.flush());
    this.safe(() => this.repos.sessions.save(this.engine.stats.snapshot(), true));
    this.safe(() => this.repos.roster.save(this.engine.exportRoster()));
    this.safe(() => this.repos.settings.setKv('halat', JSON.stringify(this.halat.exportState())));
    this.safe(() => this.repos.settings.setKv('cuval', JSON.stringify(this.cuval.exportState())));
    this.database.close();
  }
}

export const MASK = '••••••••';
