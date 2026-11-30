import {
  DEFAULT_COMMANDS,
  DEFAULT_GIFT_RULES,
  DEFAULT_SETTINGS,
  SAMPLE_GIFT_CATALOG,
  commandSchema,
  deepMerge,
  giftRuleSchema,
  settingsSchema,
  type BlockedUser,
  type CommandDef,
  type FeedEntry,
  type GiftCatalogItem,
  type Gender,
  type GiftRule,
  type MusicTrack,
  type SessionStats,
  type Settings,
} from '@halay/shared';
import type { Database } from './database';

type Row = Record<string, unknown>;

export class SettingsRepo {
  constructor(private readonly database: Database) {}

  /** Kayitli ayarlari varsayilanlarla birlestirip dogrular (eski surum ayarlari bozulmaz). */
  load(): Settings {
    const row = this.database.db.prepare('SELECT value FROM settings WHERE key = ?').get('app') as Row | undefined;
    if (!row) return structuredClone(DEFAULT_SETTINGS);
    try {
      const stored = JSON.parse(String(row.value));
      const merged = deepMerge(structuredClone(DEFAULT_SETTINGS), stored);
      const parsed = settingsSchema.safeParse(merged);
      if (parsed.success) return parsed.data as Settings;
      console.warn('[ayarlar] Kayitli ayarlar gecersiz, varsayilanlar kullaniliyor:', parsed.error.issues[0]?.message);
    } catch (e) {
      console.warn('[ayarlar] Kayitli ayarlar okunamadi:', e);
    }
    return structuredClone(DEFAULT_SETTINGS);
  }

  /** Kucuk anahtar-deger kayitlari (ayarlar disi calisma durumu) */
  getKv(key: string): string | null {
    const row = this.database.db.prepare('SELECT value FROM settings WHERE key = ?').get(`kv:${key}`) as Row | undefined;
    return row ? String(row.value) : null;
  }

  setKv(key: string, value: string | null): void {
    if (value === null) this.database.db.prepare('DELETE FROM settings WHERE key = ?').run(`kv:${key}`);
    else
      this.database.db
        .prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
        .run(`kv:${key}`, value, Date.now());
  }

  save(settings: Settings): void {
    this.database.db
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      )
      .run('app', JSON.stringify(settings), Date.now());
  }
}

abstract class JsonListRepo<T extends { id: string }> {
  constructor(
    protected readonly database: Database,
    private readonly table: 'commands' | 'gift_rules',
    private readonly defaults: T[],
    private readonly validate: (v: unknown) => T | null,
    /** Sonraki surumlerde eklenen varsayilan kayitlar: mevcut kurulumlara bir kez eklenir, silinirse geri gelmez */
    private readonly addedLater: string[] = [],
  ) {}

  private flag(key: string): boolean {
    return !!this.database.db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  }

  private setFlag(key: string): void {
    this.database.db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(key, '1', Date.now());
  }

  list(): T[] {
    let rows = this.database.db.prepare(`SELECT data FROM ${this.table} ORDER BY sort, rowid`).all() as Row[];
    if (rows.length === 0 && !this.flag(`seeded:${this.table}`)) {
      this.replaceAll(this.defaults);
      this.setFlag(`seeded:${this.table}`);
      for (const id of this.addedLater) this.setFlag(`seeded:${this.table}:${id}`);
      return structuredClone(this.defaults);
    }
    let added = false;
    for (const id of this.addedLater) {
      if (this.flag(`seeded:${this.table}:${id}`)) continue;
      const item = this.defaults.find((d) => d.id === id);
      if (item && !this.database.db.prepare(`SELECT 1 FROM ${this.table} WHERE id = ?`).get(id)) {
        this.upsert(structuredClone(item));
        added = true;
      }
      this.setFlag(`seeded:${this.table}:${id}`);
    }
    if (added) rows = this.database.db.prepare(`SELECT data FROM ${this.table} ORDER BY sort, rowid`).all() as Row[];
    const out: T[] = [];
    for (const r of rows) {
      try {
        const v = this.validate(JSON.parse(String(r.data)));
        if (v) out.push(v);
      } catch {
        /* bozuk kayit atlanir */
      }
    }
    return out;
  }

  upsert(item: T): void {
    const exists = this.database.db.prepare(`SELECT sort FROM ${this.table} WHERE id = ?`).get(item.id) as Row | undefined;
    if (exists) {
      this.database.db.prepare(`UPDATE ${this.table} SET data = ? WHERE id = ?`).run(JSON.stringify(item), item.id);
    } else {
      const max = this.database.db.prepare(`SELECT COALESCE(MAX(sort), 0) AS m FROM ${this.table}`).get() as Row;
      this.database.db
        .prepare(`INSERT INTO ${this.table} (id, data, sort) VALUES (?, ?, ?)`)
        .run(item.id, JSON.stringify(item), Number(max.m) + 1);
    }
  }

  remove(id: string): boolean {
    const r = this.database.db.prepare(`DELETE FROM ${this.table} WHERE id = ?`).run(id);
    return Number(r.changes) > 0;
  }

  replaceAll(items: T[]): void {
    this.database.transaction(() => {
      this.database.db.prepare(`DELETE FROM ${this.table}`).run();
      const stmt = this.database.db.prepare(`INSERT INTO ${this.table} (id, data, sort) VALUES (?, ?, ?)`);
      items.forEach((it, i) => stmt.run(it.id, JSON.stringify(it), i));
    });
  }

  resetToDefaults(): T[] {
    this.replaceAll(this.defaults);
    return structuredClone(this.defaults);
  }
}

export class CommandsRepo extends JsonListRepo<CommandDef> {
  constructor(database: Database) {
    super(
      database,
      'commands',
      DEFAULT_COMMANDS,
      (v) => {
        const p = commandSchema.safeParse(v);
        return p.success ? (p.data as CommandDef) : null;
      },
      // Ankara havasi ile gelen OYNA komutu mevcut kurulumlara bir kez eklenir
      ['cmd-oyna', 'cmd-tavaf', 'cmd-tasla'],
    );
  }
}

export class GiftRulesRepo extends JsonListRepo<GiftRule> {
  constructor(database: Database) {
    super(
      database,
      'gift_rules',
      DEFAULT_GIFT_RULES,
      (v) => {
        const p = giftRuleSchema.safeParse(v);
        return p.success ? (p.data as GiftRule) : null;
      },
      ['rule-taki'],
    );
  }
}

export class BlockedRepo {
  private cache = new Map<string, BlockedUser>();

  constructor(private readonly database: Database) {
    for (const r of this.database.db.prepare('SELECT * FROM blocked_users').all() as Row[]) {
      const b: BlockedUser = {
        userId: String(r.user_id),
        uniqueId: String(r.unique_id),
        nickname: String(r.nickname),
        reason: String(r.reason),
        createdAt: Number(r.created_at),
      };
      this.cache.set(b.userId, b);
    }
  }

  isBlocked(userId: string): boolean {
    return this.cache.has(userId);
  }

  list(): BlockedUser[] {
    return [...this.cache.values()].sort((a, b) => b.createdAt - a.createdAt);
  }

  add(b: BlockedUser): void {
    this.database.db
      .prepare(
        'INSERT OR REPLACE INTO blocked_users (user_id, unique_id, nickname, reason, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(b.userId, b.uniqueId, b.nickname, b.reason, b.createdAt);
    this.cache.set(b.userId, b);
  }

  remove(userId: string): boolean {
    this.database.db.prepare('DELETE FROM blocked_users WHERE user_id = ?').run(userId);
    return this.cache.delete(userId);
  }
}

export class CatalogRepo {
  constructor(private readonly database: Database) {}

  list(): GiftCatalogItem[] {
    const rows = this.database.db.prepare('SELECT * FROM gift_catalog ORDER BY diamond_count, name').all() as Row[];
    const fromDb: GiftCatalogItem[] = rows.map((r) => ({
      giftId: String(r.gift_id),
      name: String(r.name),
      diamondCount: Number(r.diamond_count),
      imageUrl: r.image_url ? String(r.image_url) : undefined,
      streakable: Number(r.streakable) === 1,
      source: r.source === 'tiktok' ? 'tiktok' : 'sample',
    }));
    // Ornek katalog her zaman simulasyon/test icin mevcut
    const ids = new Set(fromDb.map((g) => g.giftId));
    return [...SAMPLE_GIFT_CATALOG.filter((g) => !ids.has(g.giftId)), ...fromDb];
  }

  replaceTikTok(items: GiftCatalogItem[]): number {
    const now = Date.now();
    this.database.transaction(() => {
      this.database.db.prepare("DELETE FROM gift_catalog WHERE source = 'tiktok'").run();
      const stmt = this.database.db.prepare(
        'INSERT OR REPLACE INTO gift_catalog (gift_id, name, diamond_count, image_url, streakable, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      for (const g of items) {
        stmt.run(g.giftId, g.name, g.diamondCount, g.imageUrl ?? null, g.streakable ? 1 : 0, 'tiktok', now);
      }
    });
    return items.length;
  }

  /** Yayindan gelen hediye bilgisini katalogda yoksa ekler (ogrenen katalog) */
  learn(g: GiftCatalogItem): void {
    this.database.db
      .prepare(
        "INSERT INTO gift_catalog (gift_id, name, diamond_count, image_url, streakable, source, updated_at) VALUES (?, ?, ?, ?, ?, 'tiktok', ?) ON CONFLICT(gift_id) DO NOTHING",
      )
      .run(g.giftId, g.name, g.diamondCount, g.imageUrl ?? null, g.streakable ? 1 : 0, Date.now());
  }
}

export class SessionsRepo {
  constructor(private readonly database: Database) {}

  save(stats: SessionStats, ended = false): void {
    this.database.db
      .prepare(
        'INSERT INTO sessions (id, started_at, ended_at, stats) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET stats = excluded.stats, ended_at = excluded.ended_at',
      )
      .run(stats.sessionId, stats.startedAt, ended ? Date.now() : null, JSON.stringify(stats));
  }

  list(limit = 20): { id: string; startedAt: number; endedAt: number | null; stats: SessionStats }[] {
    const rows = this.database.db
      .prepare('SELECT * FROM sessions ORDER BY started_at DESC LIMIT ?')
      .all(limit) as Row[];
    return rows.map((r) => ({
      id: String(r.id),
      startedAt: Number(r.started_at),
      endedAt: r.ended_at == null ? null : Number(r.ended_at),
      stats: JSON.parse(String(r.stats)) as SessionStats,
    }));
  }
}

export class EventLogRepo {
  private buffer: { sessionId: string; e: FeedEntry }[] = [];

  constructor(private readonly database: Database) {}

  push(sessionId: string, e: FeedEntry): void {
    this.buffer.push({ sessionId, e });
    if (this.buffer.length > 5000) this.buffer.splice(0, this.buffer.length - 5000);
  }

  flush(): void {
    if (this.buffer.length === 0) return;
    const items = this.buffer;
    this.buffer = [];
    this.database.transaction(() => {
      const stmt = this.database.db.prepare(
        'INSERT INTO event_log (session_id, ts, type, source, user_id, name, text, value) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      );
      for (const { sessionId, e } of items) {
        stmt.run(sessionId, e.ts, e.type, e.source, e.userId ?? null, e.name ?? null, e.text, e.value ?? null);
      }
    });
  }

  recent(limit = 200, sessionId?: string): FeedEntry[] {
    const rows = (
      sessionId
        ? this.database.db
            .prepare('SELECT * FROM event_log WHERE session_id = ? ORDER BY id DESC LIMIT ?')
            .all(sessionId, limit)
        : this.database.db.prepare('SELECT * FROM event_log ORDER BY id DESC LIMIT ?').all(limit)
    ) as Row[];
    return rows.map((r) => ({
      id: `log-${r.id}`,
      ts: Number(r.ts),
      type: String(r.type) as FeedEntry['type'],
      source: String(r.source) as FeedEntry['source'],
      userId: r.user_id ? String(r.user_id) : undefined,
      name: r.name ? String(r.name) : undefined,
      text: String(r.text),
      value: r.value == null ? undefined : Number(r.value),
    }));
  }

  purgeOlderThan(days: number): number {
    const cutoff = Date.now() - days * 86_400_000;
    const r = this.database.db.prepare('DELETE FROM event_log WHERE ts < ?').run(cutoff);
    return Number(r.changes);
  }
}

export class MusicRepo {
  constructor(private readonly database: Database) {}

  all(): Map<string, MusicTrack> {
    const rows = this.database.db.prepare('SELECT file, title, bpm, offset_ms, beats IS NOT NULL AS has_beats FROM music_tracks').all() as Row[];
    return new Map(
      rows.map((r) => [
        String(r.file),
        { file: String(r.file), title: String(r.title), bpm: Number(r.bpm), offsetMs: Number(r.offset_ms), hasBeats: !!Number(r.has_beats) },
      ]),
    );
  }

  /**
   * @param beats vurus haritasi: verilmezse (undefined) mevcut harita korunur, null ise silinir
   */
  upsert(t: MusicTrack, beats?: number[] | null): void {
    this.database.db
      .prepare(
        'INSERT INTO music_tracks (file, title, bpm, offset_ms) VALUES (?, ?, ?, ?) ON CONFLICT(file) DO UPDATE SET title = excluded.title, bpm = excluded.bpm, offset_ms = excluded.offset_ms',
      )
      .run(t.file, t.title, t.bpm, t.offsetMs);
    if (beats !== undefined) {
      this.database.db.prepare('UPDATE music_tracks SET beats = ? WHERE file = ?').run(beats ? JSON.stringify(beats) : null, t.file);
    }
  }

  beats(file: string): number[] | null {
    const row = this.database.db.prepare('SELECT beats FROM music_tracks WHERE file = ?').get(file) as Row | undefined;
    if (!row?.beats) return null;
    try {
      const v = JSON.parse(String(row.beats));
      return Array.isArray(v) ? v.filter((x) => typeof x === 'number') : null;
    } catch {
      return null;
    }
  }
}

/** Izleyici tercihleri (karakter cinsiyeti). Sik okunur: bellekte onbellekli */
export class UserPrefsRepo {
  private cache = new Map<string, Gender | null>();
  constructor(private readonly database: Database) {}

  gender(userId: string): Gender | undefined {
    let g = this.cache.get(userId);
    if (g === undefined) {
      const row = this.database.db.prepare('SELECT gender FROM user_prefs WHERE user_id = ?').get(userId) as Row | undefined;
      const v = row ? String(row.gender ?? '') : '';
      g = v === 'm' || v === 'f' ? v : null;
      this.cache.set(userId, g);
      // Bellek siniri
      if (this.cache.size > 20000) this.cache.delete(this.cache.keys().next().value!);
    }
    return g ?? undefined;
  }

  setGender(userId: string, g: Gender | null): void {
    this.cache.set(userId, g);
    if (g === null) this.database.db.prepare('DELETE FROM user_prefs WHERE user_id = ?').run(userId);
    else
      this.database.db
        .prepare('INSERT INTO user_prefs (user_id, gender, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET gender = excluded.gender, updated_at = excluded.updated_at')
        .run(userId, g, Date.now());
  }
}

/** Yeniden baslatmada geri yuklenecek kadro (zincir/sira); ayarlar tablosunda tek satir */
export class RosterRepo {
  private last = '';
  constructor(private readonly database: Database) {}

  load(): unknown {
    const row = this.database.db.prepare('SELECT value FROM settings WHERE key = ?').get('roster') as Row | undefined;
    if (!row) return null;
    try {
      return JSON.parse(String(row.value));
    } catch {
      return null;
    }
  }

  /** Icerik degismediyse diske yazmaz. Zaman damgasi karsilastirmaya katilmaz. */
  save(roster: { savedAt: number }): void {
    const { savedAt, ...rest } = roster;
    const key = JSON.stringify(rest);
    if (key === this.last) {
      // Yalnizca zaman damgasini tazele (kayit "taze" kalsin); ucuz bir guncelleme
      this.database.db.prepare("UPDATE settings SET value = json_set(value, '$.savedAt', ?), updated_at = ? WHERE key = ?").run(savedAt, savedAt, 'roster');
      return;
    }
    this.last = key;
    this.database.db
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      )
      .run('roster', JSON.stringify(roster), savedAt);
  }
}

export class Repositories {
  readonly settings: SettingsRepo;
  readonly commands: CommandsRepo;
  readonly giftRules: GiftRulesRepo;
  readonly blocked: BlockedRepo;
  readonly catalog: CatalogRepo;
  readonly sessions: SessionsRepo;
  readonly eventLog: EventLogRepo;
  readonly music: MusicRepo;
  readonly roster: RosterRepo;
  readonly prefs: UserPrefsRepo;

  constructor(database: Database) {
    this.settings = new SettingsRepo(database);
    this.commands = new CommandsRepo(database);
    this.giftRules = new GiftRulesRepo(database);
    this.blocked = new BlockedRepo(database);
    this.catalog = new CatalogRepo(database);
    this.sessions = new SessionsRepo(database);
    this.eventLog = new EventLogRepo(database);
    this.music = new MusicRepo(database);
    this.roster = new RosterRepo(database);
    this.prefs = new UserPrefsRepo(database);
  }
}
