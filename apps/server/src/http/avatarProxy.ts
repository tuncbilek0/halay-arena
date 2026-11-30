/**
 * Profil fotografi vekil sunucusu.
 * TikTok CDN gorselleri CORS izni vermedigi icin WebGL dokusu olarak dogrudan
 * kullanilamaz. Yalnizca izinli TikTok CDN alan adlarindan, boyut ve sure sinirli
 * olarak gorsel ceker ve bellekte kisa sure saklar.
 */
const ALLOWED_SUFFIXES = [
  '.tiktokcdn.com',
  '.tiktokcdn-us.com',
  '.tiktokcdn-eu.com',
  '.ibyteimg.com',
  '.byteimg.com',
  '.muscdn.com',
  '.tiktokv.com',
];

const MAX_BYTES = 1_500_000;

export function isAllowedAvatarUrl(raw: string | undefined): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_SUFFIXES.some((s) => host.endsWith(s));
  } catch {
    return false;
  }
}

export function proxiedAvatarUrl(raw: string | undefined): string | undefined {
  return isAllowedAvatarUrl(raw) ? `/api/avatar?u=${encodeURIComponent(raw)}` : undefined;
}

interface CacheEntry {
  body: Buffer;
  type: string;
  at: number;
}

export class AvatarCache {
  private cache = new Map<string, CacheEntry>();
  private inflight = new Map<string, Promise<CacheEntry | null>>();

  constructor(
    private readonly maxEntries = 300,
    private readonly ttlMs = 30 * 60_000,
  ) {}

  async get(url: string): Promise<CacheEntry | null> {
    if (!isAllowedAvatarUrl(url)) return null;
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit;
    const pending = this.inflight.get(url);
    if (pending) return pending;
    const p = this.fetch(url).finally(() => this.inflight.delete(url));
    this.inflight.set(url, p);
    return p;
  }

  private async fetch(url: string): Promise<CacheEntry | null> {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(url, { signal: ctrl.signal, redirect: 'error' });
      clearTimeout(timer);
      if (!res.ok) return null;
      const type = res.headers.get('content-type') ?? '';
      if (!type.startsWith('image/')) return null;
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > MAX_BYTES) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) return null;
      const entry = { body: buf, type, at: Date.now() };
      this.cache.set(url, entry);
      if (this.cache.size > this.maxEntries) {
        const first = this.cache.keys().next().value;
        if (first) this.cache.delete(first);
      }
      return entry;
    } catch {
      return null;
    }
  }
}
