import { DatabaseSync } from 'node:sqlite';

/**
 * SQLite erisimi. Node.js'in yerlesik `node:sqlite` modulu kullanilir:
 * Windows'ta yerel derleme (node-gyp / Visual Studio) gerektirmez.
 * Prisma yerine hafif bir migration + repository katmani tercih edildi;
 * gerekce docs/ARCHITECTURE.md icinde.
 */

const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS commands (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        sort INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS gift_rules (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        sort INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS blocked_users (
        user_id TEXT PRIMARY KEY,
        unique_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS gift_catalog (
        gift_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        diamond_count INTEGER NOT NULL,
        image_url TEXT,
        streakable INTEGER NOT NULL,
        source TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        stats TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS event_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        ts INTEGER NOT NULL,
        type TEXT NOT NULL,
        source TEXT NOT NULL,
        user_id TEXT,
        name TEXT,
        text TEXT NOT NULL,
        value REAL
      );
      CREATE INDEX IF NOT EXISTS idx_event_log_session ON event_log(session_id, id);
      CREATE INDEX IF NOT EXISTS idx_event_log_ts ON event_log(ts);
      CREATE TABLE IF NOT EXISTS music_tracks (
        file TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        bpm REAL NOT NULL,
        offset_ms REAL NOT NULL DEFAULT 0
      );
    `,
  },
  {
    // Izleyici tercihleri (karakter cinsiyeti): yayinlar arasi kalici
    version: 2,
    sql: `
      CREATE TABLE IF NOT EXISTS user_prefs (
        user_id TEXT PRIMARY KEY,
        gender TEXT,
        updated_at INTEGER NOT NULL
      );
    `,
  },
  {
    // Sarki vurus haritasi (JSON dizi, saniye)
    version: 3,
    sql: `ALTER TABLE music_tracks ADD COLUMN beats TEXT;`,
  },
];

export class Database {
  readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);');
    const row = this.db.prepare('SELECT MAX(version) AS v FROM schema_version').get() as { v: number | null };
    const current = row?.v ?? 0;
    for (const m of MIGRATIONS) {
      if (m.version <= current) continue;
      this.transaction(() => {
        this.db.exec(m.sql);
        this.db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(m.version);
      });
    }
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      /* zaten kapali */
    }
  }
}
