/**
 * HalayArena TikTok LIVE koprusu.
 *
 * Bu surec ana sunucudan AYRI calisir ve onunla yalnizca Node IPC mesajlari
 * (JSON) uzerinden konusur. Nedenleri:
 *  1. Hata izolasyonu: TikTok protokolu degisirse veya baglayici cokerse
 *     ana uygulama ve yayin ekrani calismaya devam eder; sunucu koprüyü yeniden baslatir.
 *  2. Lisans ayrimi: tiktok-live-connector v2 AGPL-3.0 lisanslidir ve yalnizca
 *     bu pakette kullanilir. (Hukuki tavsiye degildir; ticari dagitimdan once
 *     bir hukukcuya danisin. Ayrinti: docs/LISANSLAR.md)
 *
 * Gelen mesajlar:  { type: 'connect', username, signApiKey? } | { type: 'disconnect' } | { type: 'fetchGifts', username? }
 * Giden mesajlar:  { type: 'status', ... } | { type: 'event', event } | { type: 'gifts', ... } | { type: 'log', ... }
 */
import { ControlEvent, TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';
import { mapGiftList, normalizeChat, normalizeGift, normalizeLike, normalizeSimple, type AnyObj } from './normalize';

let connection: TikTokLiveConnection | null = null;
let currentUsername = '';
let manualDisconnect = false;

function send(msg: AnyObj): void {
  try {
    process.send?.(msg);
  } catch {
    /* ana surec kapanmis olabilir */
  }
}

function log(level: 'info' | 'warn' | 'error', message: string): void {
  send({ type: 'log', level, message });
}

function status(state: string, extra: AnyObj = {}): void {
  send({ type: 'status', state, username: currentUsername, ...extra });
}

function errMessage(e: unknown): string {
  if (!e) return 'Bilinmeyen hata';
  if (e instanceof Error) return `${e.constructor?.name ?? 'Error'}: ${e.message}`;
  try {
    return JSON.stringify(e).slice(0, 300);
  } catch {
    return String(e);
  }
}

function isOfflineError(e: unknown): boolean {
  const name = (e as AnyObj)?.constructor?.name ?? '';
  const msg = String((e as AnyObj)?.message ?? '');
  return name === 'UserOfflineError' || /offline|not.*live|isn't online/i.test(msg);
}

function emitEvent(ev: AnyObj | null): void {
  if (ev) send({ type: 'event', event: ev });
}

function attach(conn: TikTokLiveConnection): void {
  conn.on(WebcastEvent.CHAT, (data: AnyObj) => emitEvent(normalizeChat(data)));
  conn.on(WebcastEvent.GIFT, (data: AnyObj) => emitEvent(normalizeGift(data)));
  conn.on(WebcastEvent.LIKE, (data: AnyObj) => emitEvent(normalizeLike(data)));
  conn.on(WebcastEvent.FOLLOW, (data: AnyObj) => emitEvent(normalizeSimple('follow', data)));
  conn.on(WebcastEvent.SHARE, (data: AnyObj) => emitEvent(normalizeSimple('share', data)));
  conn.on(WebcastEvent.MEMBER, (data: AnyObj) => emitEvent(normalizeSimple('member', data)));

  conn.on(WebcastEvent.STREAM_END, () => {
    status('offline', { message: 'Yayın sona erdi' });
  });

  conn.on(ControlEvent.DISCONNECTED, (info: AnyObj) => {
    if (manualDisconnect) return;
    status('disconnected', { message: `Bağlantı koptu${info?.reason ? `: ${info.reason}` : ''}`, code: info?.code });
  });

  conn.on(ControlEvent.ERROR, (err: AnyObj) => {
    log('warn', `Bağlayıcı hatası: ${errMessage(err?.exception ?? err?.info ?? err)}`);
  });
}

async function connect(username: string, signApiKey?: string): Promise<void> {
  await disconnect(true);
  manualDisconnect = false;
  currentUsername = username.replace(/^@/, '');
  status('connecting');
  try {
    connection = new TikTokLiveConnection(currentUsername, {
      processInitialData: false, // eski yorumlari tekrar islememek icin
      // Kapali: oda hediye listesini cekmek imzali istek ister ve Euler Stream bunu yalnizca ucretli planda yapiyor.
      // Hediye olaylari ad ve jeton degerini zaten tasir (giftDetails), liste gerekmez.
      enableExtendedGiftInfo: false,
      fetchRoomInfoOnConnect: true,
      ...(signApiKey ? { signApiKey } : {}),
    });
    attach(connection);
    const state = await connection.connect();
    status('connected', { roomId: String(state?.roomId ?? connection.roomId ?? '') });
  } catch (e) {
    const offline = isOfflineError(e);
    status(offline ? 'offline' : 'error', {
      message: offline ? `@${currentUsername} şu an canlı yayında değil` : errMessage(e),
    });
    try {
      await connection?.disconnect();
    } catch {
      /* yoksay */
    }
    connection = null;
  }
}

async function disconnect(silent = false): Promise<void> {
  manualDisconnect = true;
  const c = connection;
  connection = null;
  if (c) {
    try {
      c.removeAllListeners();
      await c.disconnect();
    } catch {
      /* yoksay */
    }
  }
  if (!silent) status('disconnected', { message: 'Bağlantı kapatıldı' });
}

async function fetchGifts(username?: string): Promise<void> {
  try {
    let conn = connection;
    let temp = false;
    if (!conn) {
      const u = (username || currentUsername).replace(/^@/, '');
      if (!u) throw new Error('Kullanıcı adı yok');
      conn = new TikTokLiveConnection(u, { processInitialData: false });
      temp = true;
      if (!conn.roomId) await conn.fetchRoomId();
    }
    const raw = await conn.fetchAvailableGifts();
    const gifts = mapGiftList(raw);
    send({ type: 'gifts', ok: true, gifts });
    if (temp) {
      try {
        await conn.disconnect();
      } catch {
        /* yoksay */
      }
    }
  } catch (e) {
    send({ type: 'gifts', ok: false, error: errMessage(e), gifts: [] });
  }
}

process.on('message', (msg: AnyObj) => {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'connect':
      if (typeof msg.username === 'string' && msg.username) void connect(msg.username, msg.signApiKey || undefined);
      break;
    case 'disconnect':
      void disconnect();
      break;
    case 'fetchGifts':
      void fetchGifts(msg.username);
      break;
    case 'ping':
      send({ type: 'pong' });
      break;
  }
});

process.on('disconnect', () => {
  // Ana surec kapandi
  void disconnect(true).finally(() => process.exit(0));
});

process.on('uncaughtException', (e) => {
  log('error', `Yakalanmamış hata: ${errMessage(e)}`);
});
process.on('unhandledRejection', (e) => {
  log('error', `İşlenmemiş söz: ${errMessage(e)}`);
});

send({ type: 'ready' });
