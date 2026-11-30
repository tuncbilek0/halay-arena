import { fork, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { ConnectionState, ConnectionStatus, GiftCatalogItem } from '@halay/shared';

/** tsx ESM yukleyicisinin dosya URL'si (kopru surecini TypeScript ile calistirmak icin) */
function resolveTsxLoader(): string {
  try {
    const r = (import.meta as unknown as { resolve?: (s: string) => string }).resolve?.('tsx');
    if (r) return r;
  } catch {
    /* asagidaki yonteme dus */
  }
  return pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
}

type Events = {
  status: [ConnectionStatus];
  event: [unknown];
  log: [string];
};

/**
 * TikTok baglanti yoneticisi. Baglayici ayri bir surecte (kopru) calisir.
 * - Kopru cokerse yeniden baslatir
 * - Baglanti koparsa ustel geri cekilme ile yeniden baglanir
 * - Yayinci cevrimdisiysa 30 sn'de bir tekrar dener
 * Bu sinifin hicbir parcasi oyun mantigina bagli degildir.
 */
export class TikTokSource extends EventEmitter<Events> {
  private child: ChildProcess | null = null;
  private desired = false;
  private username = '';
  private signApiKey = '';
  private reconnectTimer: NodeJS.Timeout | null = null;
  private st: ConnectionStatus = {
    state: 'disconnected',
    username: '',
    since: Date.now(),
    attempts: 0,
    bridgeAlive: false,
  };
  private giftWaiters: ((r: { ok: boolean; gifts: GiftCatalogItem[]; error?: string }) => void)[] = [];
  private shuttingDown = false;

  constructor(
    private readonly bridgeEntry: string,
    private readonly autoReconnect: () => boolean,
  ) {
    super();
  }

  status(): ConnectionStatus {
    return { ...this.st };
  }

  private setStatus(state: ConnectionState, extra: Partial<ConnectionStatus> = {}): void {
    const changed = state !== this.st.state;
    this.st = {
      ...this.st,
      state,
      username: this.username,
      since: changed ? Date.now() : this.st.since,
      message: extra.message,
      roomId: extra.roomId ?? (state === 'connected' ? this.st.roomId : undefined),
      retryInMs: extra.retryInMs,
      bridgeAlive: this.child !== null && this.child.connected,
      attempts: extra.attempts ?? this.st.attempts,
    };
    this.emit('status', this.status());
  }

  private ensureBridge(): ChildProcess | null {
    if (this.child && this.child.connected) return this.child;
    if (!existsSync(this.bridgeEntry)) {
      this.setStatus('error', { message: `Köprü dosyası bulunamadı: ${this.bridgeEntry}` });
      return null;
    }
    let tsxLoader: string;
    try {
      tsxLoader = resolveTsxLoader();
    } catch {
      this.setStatus('error', { message: 'tsx yükleyicisi bulunamadı (npm install çalıştırın)' });
      return null;
    }
    const child = fork(this.bridgeEntry, [], {
      execArgv: ['--import', tsxLoader, '--disable-warning=ExperimentalWarning'],
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      env: { ...process.env },
    });
    child.stdout?.on('data', (d: Buffer) => this.emit('log', `[köprü] ${d.toString().trim()}`));
    child.stderr?.on('data', (d: Buffer) => this.emit('log', `[köprü:hata] ${d.toString().trim()}`));
    child.on('message', (m: any) => this.onMessage(m));
    child.on('exit', (code) => {
      if (this.child === child) this.child = null;
      if (this.shuttingDown) return;
      this.emit('log', `[köprü] süreç kapandı (kod ${code})`);
      if (this.desired) {
        this.setStatus('reconnecting', { message: 'Köprü süreci yeniden başlatılıyor' });
        this.scheduleReconnect(3000);
      } else {
        this.setStatus('disconnected');
      }
    });
    child.on('error', (e) => this.emit('log', `[köprü] hata: ${e.message}`));
    this.child = child;
    return child;
  }

  private send(msg: Record<string, unknown>): boolean {
    const c = this.ensureBridge();
    if (!c) return false;
    try {
      c.send(msg);
      return true;
    } catch (e) {
      this.emit('log', `[köprü] mesaj gönderilemedi: ${(e as Error).message}`);
      return false;
    }
  }

  private onMessage(m: any): void {
    if (!m || typeof m !== 'object') return;
    switch (m.type) {
      case 'event':
        this.emit('event', m.event);
        break;
      case 'log':
        this.emit('log', `[tiktok] ${String(m.message ?? '')}`);
        break;
      case 'gifts': {
        const gifts: GiftCatalogItem[] = Array.isArray(m.gifts)
          ? m.gifts
              .filter((g: any) => g && typeof g.giftId === 'string' && typeof g.name === 'string')
              .map((g: any) => ({
                giftId: String(g.giftId).slice(0, 64),
                name: String(g.name).slice(0, 100),
                diamondCount: Math.max(0, Number(g.diamondCount) || 0),
                imageUrl: typeof g.imageUrl === 'string' ? g.imageUrl.slice(0, 2048) : undefined,
                streakable: Boolean(g.streakable),
                source: 'tiktok' as const,
              }))
          : [];
        const w = this.giftWaiters;
        this.giftWaiters = [];
        w.forEach((fn) => fn({ ok: Boolean(m.ok), gifts, error: m.error }));
        break;
      }
      case 'status':
        this.onBridgeStatus(String(m.state), m);
        break;
    }
  }

  private onBridgeStatus(state: string, m: any): void {
    if (!this.desired && state !== 'disconnected') {
      // Kullanici baglantiyi kesti; gec gelen durum mesajlarini yoksay
      return;
    }
    switch (state) {
      case 'connecting':
        this.setStatus(this.st.attempts > 0 ? 'reconnecting' : 'connecting', { message: m.message });
        break;
      case 'connected':
        this.setStatus('connected', { roomId: m.roomId, message: undefined, attempts: 0 });
        break;
      case 'offline':
        this.setStatus('offline', { message: m.message ?? 'Yayıncı çevrimdışı', retryInMs: 30_000 });
        if (this.desired && this.autoReconnect()) this.scheduleReconnect(30_000);
        break;
      case 'disconnected':
      case 'error': {
        if (!this.desired) {
          this.setStatus('disconnected', { message: m.message });
          break;
        }
        const attempts = this.st.attempts + 1;
        if (this.autoReconnect()) {
          const delay = Math.min(60_000, 2000 * 2 ** Math.min(attempts - 1, 5)) + Math.floor(Math.random() * 1000);
          this.setStatus(state === 'error' ? 'error' : 'reconnecting', { message: m.message, retryInMs: delay, attempts });
          this.scheduleReconnect(delay);
        } else {
          this.desired = false;
          this.setStatus(state === 'error' ? 'error' : 'disconnected', { message: m.message, attempts });
        }
        break;
      }
    }
  }

  private scheduleReconnect(delay: number): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.desired) this.send({ type: 'connect', username: this.username, signApiKey: this.signApiKey });
    }, delay);
    this.reconnectTimer.unref?.();
  }

  connect(username: string, signApiKey = ''): void {
    this.username = username.replace(/^@/, '').trim();
    this.signApiKey = signApiKey;
    this.desired = true;
    this.st.attempts = 0;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.setStatus('connecting');
    if (!this.send({ type: 'connect', username: this.username, signApiKey })) {
      this.setStatus('error', { message: 'Köprü başlatılamadı' });
    }
  }

  disconnect(): void {
    this.desired = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.child?.connected) this.child.send({ type: 'disconnect' });
    this.setStatus('disconnected', { message: 'Bağlantı kapatıldı', attempts: 0 });
  }

  /** Kopru surecinin calisip yanit verdigini dogrular */
  ping(timeoutMs = 15_000): Promise<boolean> {
    return new Promise((resolve) => {
      const c = this.ensureBridge();
      if (!c) return resolve(false);
      const timer = setTimeout(() => {
        c.off('message', on);
        resolve(false);
      }, timeoutMs);
      const on = (m: any) => {
        if (m?.type === 'pong' || m?.type === 'ready') {
          if (m.type === 'ready') {
            c.send({ type: 'ping' });
            return;
          }
          clearTimeout(timer);
          c.off('message', on);
          resolve(true);
        }
      };
      c.on('message', on);
      try {
        c.send({ type: 'ping' });
      } catch {
        /* surec henuz hazir degil; 'ready' bekleniyor */
      }
    });
  }

  fetchGifts(username?: string, timeoutMs = 20_000): Promise<{ ok: boolean; gifts: GiftCatalogItem[]; error?: string }> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.giftWaiters = this.giftWaiters.filter((w) => w !== done);
        resolve({ ok: false, gifts: [], error: 'Zaman aşımı' });
      }, timeoutMs);
      const done = (r: { ok: boolean; gifts: GiftCatalogItem[]; error?: string }) => {
        clearTimeout(timer);
        resolve(r);
      };
      this.giftWaiters.push(done);
      if (!this.send({ type: 'fetchGifts', username: username ?? this.username })) {
        clearTimeout(timer);
        this.giftWaiters = this.giftWaiters.filter((w) => w !== done);
        resolve({ ok: false, gifts: [], error: 'Köprü başlatılamadı' });
      }
    });
  }

  shutdown(): void {
    this.shuttingDown = true;
    this.desired = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.child) {
      try {
        this.child.send({ type: 'disconnect' });
      } catch {
        /* yoksay */
      }
      const c = this.child;
      setTimeout(() => c.kill(), 1500).unref?.();
    }
  }
}
