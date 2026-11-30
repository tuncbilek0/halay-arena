import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(here, '../../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true });

const isDev = process.argv.includes('--dev');

function intEnv(name: string, def: number): number {
  const v = process.env[name];
  if (!v) return def;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

export interface AppConfig {
  dev: boolean;
  host: string;
  port: number;
  dataDir: string;
  dbFile: string;
  musicDir: string;
  webDist: string;
  bridgeEntry: string;
  adminPassword: string | undefined;
  /** Hata ayiklama icin ayrintili log */
  verbose: boolean;
  /**
   * Ayni makinedeki ters vekil sunucuya (Caddy/Nginx) guven: istemci IP'si X-Forwarded-For'dan okunur.
   * Yalnizca 127.0.0.1 / ::1'den gelen vekil basliklari kabul edilir; disaridan sahte baslik etkisizdir.
   */
  trustProxy: boolean;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const dataDir = path.resolve(ROOT_DIR, process.env.DATA_DIR ?? 'data');
  const cfg: AppConfig = {
    dev: isDev,
    host: process.env.HOST ?? '127.0.0.1',
    port: isDev ? intEnv('DEV_API_PORT', 3001) : intEnv('PORT', 3000),
    dataDir,
    dbFile: path.join(dataDir, 'halayarena.db'),
    musicDir: path.resolve(ROOT_DIR, process.env.MUSIC_DIR ?? 'music'),
    webDist: path.join(ROOT_DIR, 'apps/web/dist'),
    bridgeEntry: path.join(ROOT_DIR, 'apps/tiktok-bridge/src/bridge.ts'),
    adminPassword: process.env.ADMIN_PASSWORD || undefined,
    verbose: process.env.LOG_LEVEL === 'debug',
    trustProxy: /^(1|true|yes|evet)$/i.test(process.env.TRUST_PROXY ?? ''),
    ...overrides,
  };
  for (const d of [cfg.dataDir, cfg.musicDir]) {
    if (!existsSync(d)) mkdirSync(d, { recursive: true });
  }
  return cfg;
}
