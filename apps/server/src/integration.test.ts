import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type { GameStateSnapshot } from '@halay/shared';
import { HalayApp } from './app';
import { loadConfig } from './config';
import { createHttpServer, type HttpServer } from './http/server';

/**
 * Uctan uca: HTTP + Socket.IO + SQLite + oyun motoru.
 * TikTok'a baglanmadan test panelinden kullanici ekleyip yayin ekraninin
 * dogru durumu aldigini dogrular. Ayarlarin yeniden baslatmada korundugunu sinar.
 */
describe('entegrasyon', () => {
  let dir: string;
  let app: HalayApp;
  let http: HttpServer;
  let base: string;
  let token: string;

  const api = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as any };
  };

  const boot = async () => {
    // Uretim modundaki statik sunumu da sinamak icin sahte bir derleme klasoru
    const web = path.join(dir, 'web');
    mkdirSync(web, { recursive: true });
    writeFileSync(path.join(web, 'index.html'), '<!doctype html><title>HalayArena</title>');
    const cfg = loadConfig({ dev: false, webDist: web, dataDir: dir, dbFile: path.join(dir, 'test.db'), musicDir: dir, port: 0, adminPassword: 'test-sifre' });
    app = new HalayApp(cfg);
    http = await createHttpServer(app);
    app.start();
    await http.fastify.listen({ host: '127.0.0.1', port: 0 });
    const addr = http.fastify.server.address();
    base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  };

  const stop = async () => {
    await http.close();
    app.shutdown();
  };

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'halay-'));
    await boot();
  });

  afterAll(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('yayin ekrani ve panel sayfalari ayri adreslerden sunulur', async () => {
    for (const p of ['/', '/overlay', '/admin']) {
      const r = await fetch(base + p);
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toContain('text/html');
    }
    expect((await fetch(`${base}/api/olmayan`)).status).toBe(404);
  });

  it('yetkisiz istekleri reddeder', async () => {
    token = 'sahte';
    const r = await api('GET', '/api/admin/bootstrap');
    expect(r.status).toBe(401);
    const bad = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'yanlis' }),
    });
    expect(bad.status).toBe(401);
  });

  it('giris yapar', async () => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'test-sifre' }),
    });
    const j = (await res.json()) as any;
    expect(j.ok).toBe(true);
    token = j.token;
  });

  it('test panelinden eklenen kullanicilar yayin ekranina ulasir', async () => {
    const overlay: Socket = ioc(`${base}/overlay`, { transports: ['websocket'] });
    const states: GameStateSnapshot[] = [];
    overlay.on('state', (s: GameStateSnapshot) => states.push(s));
    await new Promise<void>((r) => overlay.on('connect', () => r()));

    const r = await api('POST', '/api/admin/test/join', { name: 'Zeynep', count: 1 });
    expect(r.json.ok).toBe(true);
    await api('POST', '/api/admin/test/join', { name: 'Zeynep', count: 1 }); // ayni kisi
    await api('POST', '/api/admin/test/join', { name: 'Kişi', count: 29 });
    await new Promise((res) => setTimeout(res, 400));
    const last = states[states.length - 1];
    expect(last.chain).toHaveLength(30);
    expect(last.chain.filter((p) => p.displayName === 'Zeynep')).toHaveLength(1);
    overlay.close();
  });

  it('TikTok uyumlu mod (varsayilan) hediyeyle efekt baslatmaz; kapatilinca test hediyesi eslesen efekti baslatir', async () => {
    const st = await api('GET', '/api/admin/bootstrap');
    expect(st.json.settings.game.tiktokSafe).toBe(true);
    const userId = st.json.state.chain[1].userId;
    await api('POST', '/api/admin/test/gift', { giftId: 'sim-perfume', userId, name: 'Hediyeci', count: 1 });
    await new Promise((res) => setTimeout(res, 300));
    const safe = await api('GET', '/api/admin/bootstrap');
    expect(safe.json.state.effects.some((e: any) => e.action === 'figure')).toBe(false);

    await api('PUT', '/api/admin/settings', { game: { tiktokSafe: false } });
    const r = await api('POST', '/api/admin/test/gift', { giftId: 'sim-perfume', userId, name: 'Hediyeci', count: 1 });
    expect(r.json.ok).toBe(true);
    await new Promise((res) => setTimeout(res, 300));
    const after = await api('GET', '/api/admin/bootstrap');
    expect(after.json.state.effects.some((e: any) => e.action === 'figure')).toBe(true);
  });

  it('hatali veri ve yogun akis uygulamayi cokertmez', async () => {
    const inv = await api('POST', '/api/admin/test/invalid');
    expect(inv.json.results.every((x: string) => x === 'invalid')).toBe(true);
    for (let i = 0; i < 3000; i++) {
      app.pipeline.ingest(app.testEvent('chat', app.testUser(`Yük ${i % 500}`), { text: i % 2 ? 'HALAY' : 'selam' }));
    }
    await new Promise((res) => setTimeout(res, 800));
    const h = await fetch(`${base}/api/health`);
    expect(h.status).toBe(200);
    expect(app.pipeline.stats().queueLength).toBeLessThan(100);
  });

  it('ayar dogrulamasi gecersiz degeri reddeder', async () => {
    const r = await api('PUT', '/api/admin/settings', { scene: { tempoBpm: 9999 } });
    expect(r.status).toBe(400);
  });

  it('ayarlar ve halay kadrosu yeniden baslatmada korunur', async () => {
    const r = await api('PUT', '/api/admin/settings', { scene: { venue: 'hall', cameraMode: 'orbit' }, game: { capacity: 55 } });
    expect(r.json.ok).toBe(true);
    const before = (await api('GET', '/api/admin/bootstrap')).json.state;
    expect(before.chain.length).toBeGreaterThan(0);
    await stop();
    await boot();
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'test-sifre' }),
    });
    token = ((await login.json()) as any).token;
    const b = await api('GET', '/api/admin/bootstrap');
    expect(b.json.settings.scene.venue).toBe('hall');
    expect(b.json.settings.scene.cameraMode).toBe('orbit');
    expect(b.json.settings.game.capacity).toBe(55);
    expect(b.json.state.chain.map((p: any) => p.userId)).toEqual(before.chain.map((p: any) => p.userId));
    expect(b.json.state.leaderId).toBe(before.leaderId);
  });
});
