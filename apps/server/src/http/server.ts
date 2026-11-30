import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import {
  isGiftFx,
  announceSchema,
  burstSchema,
  commandSchema,
  connectSchema,
  cuvalTestSchema,
  giftRuleSchema,
  halatTestSchema,
  loginSchema,
  musicControlSchema,
  musicTrackPatchSchema,
  nowPlayingSchema,
  overlayPerfSchema,
  testCommentSchema,
  testGiftSchema,
  testJoinSchema,
  testSimpleSchema,
  triggerEffectSchema,
  type BlockedUser,
  type CommandDef,
  type FeedEntry,
  type FxEvent,
  type GiftRule,
} from '@halay/shared';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { Server as IOServer } from 'socket.io';
import { z } from 'zod';
import type { HalayApp } from '../app';
import { AdminAuth } from './auth';
import { AvatarCache } from './avatarProxy';

function bad(reply: FastifyReply, error: string, code = 400) {
  return reply.code(code).send({ ok: false, error });
}

function parse<T>(schema: z.ZodType<T>, body: unknown, reply: FastifyReply): T | null {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    const i = r.error.issues[0];
    bad(reply, `${i?.path.join('.') || 'istek'}: ${i?.message ?? 'geçersiz veri'}`);
    return null;
  }
  return r.data;
}

export interface HttpServer {
  fastify: FastifyInstance;
  io: IOServer;
  auth: AdminAuth;
  close(): Promise<void>;
}

export async function createHttpServer(app: HalayApp): Promise<HttpServer> {
  const fastify = Fastify({
    logger: false,
    bodyLimit: 512 * 1024,
    // Ters vekil arkasinda (VPS kurulumu) giris deneme sinirinin kisi basina calismasi icin gercek istemci IP'si gerekir
    trustProxy: app.config.trustProxy ? ['127.0.0.1', '::1'] : false,
  });
  const auth = new AdminAuth(app.config.dataDir, app.config.adminPassword);
  const avatars = new AvatarCache();

  // Bos govdeli JSON isteklerini {} olarak kabul et (hatali istemcilerde 500 yerine dogrulama)
  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (!text.trim()) return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch {
      const err = Object.assign(new Error('Geçersiz JSON'), { statusCode: 400 });
      done(err, undefined);
    }
  });

  // Guvenlik basliklari
  fastify.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    return payload;
  });

  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!auth.verifyToken(token)) return bad(reply, 'Yetkisiz. Lütfen giriş yapın.', 401);
  };

  // ------------------------------------------------------------------
  //  Herkese acik uclar
  // ------------------------------------------------------------------

  fastify.get('/api/health', async () => ({ ok: true, uptimeSec: app.status().uptimeSec }));

  fastify.post('/api/auth/login', async (req, reply) => {
    if (!auth.allowAttempt(req.ip)) return bad(reply, 'Çok fazla deneme. Bir dakika bekleyin.', 429);
    const body = parse(loginSchema, req.body, reply);
    if (!body) return;
    if (!auth.checkPassword(body.password)) return bad(reply, 'Şifre hatalı', 401);
    return { ok: true, token: auth.issueToken() };
  });

  fastify.get('/api/avatar', async (req, reply) => {
    const u = (req.query as Record<string, string>)?.u;
    const entry = u ? await avatars.get(u) : null;
    if (!entry) return reply.code(404).send();
    reply.header('Content-Type', entry.type);
    reply.header('Cache-Control', 'public, max-age=1800');
    reply.header('Access-Control-Allow-Origin', '*');
    return reply.send(entry.body);
  });

  // Kullanici muzik dosyalari
  await fastify.register(fastifyStatic, {
    root: app.config.musicDir,
    prefix: '/media/music/',
    decorateReply: false,
    index: false,
    list: false,
  });

  // ------------------------------------------------------------------
  //  Yonetici uclari
  // ------------------------------------------------------------------

  await fastify.register(async (admin) => {
    admin.addHook('preHandler', requireAdmin);

    admin.get('/api/admin/bootstrap', async () => ({
      ok: true,
      settings: app.adminSettings(),
      commands: app.commands,
      giftRules: app.giftRules,
      blocked: app.repos.blocked.list(),
      catalog: app.catalog(),
      status: app.status(),
      stats: app.engine.stats.snapshot(),
      state: app.engine.snapshot(),
      halat: app.halat.snapshot(),
      cuval: app.cuval.snapshot(),
      music: app.listMusic(),
      feed: app.repos.eventLog.recent(80, app.engine.stats.sessionId).reverse(),
    }));

    admin.put('/api/admin/settings', async (req, reply) => {
      const r = app.updateSettings(req.body);
      if (!r.ok) return bad(reply, r.error);
      broadcastSettings();
      return { ok: true, settings: app.adminSettings() };
    });

    admin.post('/api/admin/settings/reset', async (req) => {
      const section = (req.body as any)?.section as string | undefined;
      const { DEFAULT_SETTINGS } = await import('@halay/shared');
      const patch = section && section in DEFAULT_SETTINGS ? { [section]: (DEFAULT_SETTINGS as any)[section] } : DEFAULT_SETTINGS;
      const r = app.updateSettings(structuredClone(patch));
      broadcastSettings();
      return r.ok ? { ok: true, settings: app.adminSettings() } : { ok: false, error: r.error };
    });

    // Oyun kontrolu
    admin.post('/api/admin/game/:action', async (req, reply) => {
      const action = (req.params as any).action as string;
      switch (action) {
        case 'start':
          app.engine.setStatus('running');
          break;
        case 'pause':
          app.engine.setStatus('paused');
          break;
        case 'reset':
          app.engine.reset();
          break;
        case 'reset-gift-board':
          app.engine.resetGiftBoard();
          app.system('Hediye sıralaması sıfırlandı');
          break;
        case 'reset-stats':
          app.repos.sessions.save(app.engine.stats.snapshot(), true);
          app.engine.resetStats();
          break;
        default:
          return bad(reply, 'Bilinmeyen işlem');
      }
      app.system(`Oyun: ${action}`);
      return { ok: true };
    });

    // TikTok
    admin.post('/api/admin/tiktok/connect', async (req, reply) => {
      const body = parse(connectSchema, req.body, reply);
      if (!body) return;
      const username = body.username.replace(/^@/, '');
      app.updateSettings({ tiktok: { username } });
      app.connectTikTok(username);
      return { ok: true, status: app.tiktok.status() };
    });

    admin.post('/api/admin/tiktok/disconnect', async () => {
      app.disconnectTikTok();
      return { ok: true, status: app.tiktok.status() };
    });

    admin.post('/api/admin/tiktok/fetch-gifts', async (_req, reply) => {
      const r = await app.fetchTikTokGifts();
      if (!r.ok) return bad(reply, `Katalog alınamadı: ${r.error ?? 'bilinmeyen hata'}`, 502);
      return { ok: true, count: r.count, catalog: app.catalog() };
    });

    // Kurallar
    admin.put('/api/admin/commands', async (req, reply) => {
      const list = parse(z.array(commandSchema).max(50), req.body, reply);
      if (!list) return;
      app.setCommands(list as CommandDef[]);
      return { ok: true, commands: app.commands };
    });

    admin.post('/api/admin/commands/reset', async () => {
      app.commands = app.repos.commands.resetToDefaults();
      return { ok: true, commands: app.commands };
    });

    admin.put('/api/admin/gift-rules', async (req, reply) => {
      const list = parse(z.array(giftRuleSchema).max(200), req.body, reply);
      if (!list) return;
      app.setGiftRules(list as GiftRule[]);
      return { ok: true, giftRules: app.giftRules };
    });

    admin.post('/api/admin/gift-rules/reset', async () => {
      app.giftRules = app.repos.giftRules.resetToDefaults();
      return { ok: true, giftRules: app.giftRules };
    });

    // Katilimcilar
    admin.post('/api/admin/participants/:userId/:op', async (req, reply) => {
      const { userId, op } = req.params as { userId: string; op: string };
      if (!userId || userId.length > 64) return bad(reply, 'Geçersiz kullanıcı');
      switch (op) {
        case 'leader':
          return app.engine.forceLeader(userId) ? { ok: true } : bad(reply, 'Kullanıcı halayda değil');
        case 'female':
        case 'male':
        case 'auto':
          app.engine.setGender(userId, op === 'female' ? 'f' : op === 'male' ? 'm' : null);
          return { ok: true };
        case 'remove':
          return app.engine.removeParticipant(userId, 'removed') ? { ok: true } : bad(reply, 'Kullanıcı bulunamadı');
        case 'block': {
          const p = app.engine.participants.get(userId);
          const q = app.engine.participants.queue.find((x) => x.userId === userId);
          const b: BlockedUser = {
            userId,
            uniqueId: p?.uniqueId ?? '',
            nickname: p?.displayName ?? q?.displayName ?? userId,
            reason: String((req.body as any)?.reason ?? 'Yönetici tarafından engellendi').slice(0, 100),
            createdAt: Date.now(),
          };
          app.repos.blocked.add(b);
          app.engine.removeParticipant(userId, 'blocked');
          return { ok: true, blocked: app.repos.blocked.list() };
        }
        default:
          return bad(reply, 'Bilinmeyen işlem');
      }
    });

    admin.delete('/api/admin/blocked/:userId', async (req) => {
      app.repos.blocked.remove((req.params as any).userId);
      return { ok: true, blocked: app.repos.blocked.list() };
    });

    // Efekt tetikleme ve anons
    admin.post('/api/admin/effects/trigger', async (req, reply) => {
      const body = parse(triggerEffectSchema, req.body, reply);
      if (!body) return;
      const r = app.engine.triggerManual(body.action, Date.now(), body);
      return { ok: true, result: r };
    });

    admin.post('/api/admin/announce', async (req, reply) => {
      const body = parse(announceSchema, req.body, reply);
      if (!body) return;
      app.announce(body.text);
      return { ok: true };
    });

    // Halat cekme
    admin.post('/api/admin/halat/:action', async (req, reply) => {
      const action = (req.params as any).action as string;
      switch (action) {
        case 'new-round':
          app.halat.newRound();
          app.system('Halat çekme: yeni tur başlatıldı');
          break;
        case 'reset-scores':
          app.halat.resetScores();
          app.system('Halat çekme: skorlar sıfırlandı');
          break;
        case 'reset-all':
          app.halat.resetAll();
          app.system('Halat çekme: takımlar boşaltıldı, skorlar sıfırlandı');
          break;
        default:
          return bad(reply, 'Bilinmeyen işlem');
      }
      return { ok: true, halat: app.halat.snapshot() };
    });

    // Cuval yarisi
    admin.post('/api/admin/cuval/:action', async (req, reply) => {
      const action = (req.params as any).action as string;
      switch (action) {
        case 'new-race':
          app.cuval.newRace();
          app.system('Çuval yarışı: yeni yarış açıldı');
          break;
        case 'start-now':
          if (!app.cuval.startNow()) return bad(reply, 'Şu an bekleme (lobi) aşamasında yarışçı yok');
          break;
        case 'reset-champions':
          app.cuval.resetChampions();
          app.system('Çuval yarışı: şampiyonlar sıfırlandı');
          break;
        case 'reset-all':
          app.cuval.resetAll();
          app.system('Çuval yarışı: herkes çıkarıldı, şampiyonlar sıfırlandı');
          break;
        default:
          return bad(reply, 'Bilinmeyen işlem');
      }
      return { ok: true, cuval: app.cuval.snapshot() };
    });

    admin.post('/api/admin/cuval/remove/:userId', async (req, reply) => {
      const userId = (req.params as any).userId as string;
      if (!userId || userId.length > 64) return bad(reply, 'Geçersiz kullanıcı');
      return app.cuval.removeMember(userId) ? { ok: true } : bad(reply, 'Kullanıcı yarışta yok');
    });

    admin.post('/api/admin/cuval/test', async (req, reply) => {
      const body = parse(cuvalTestSchema, req.body, reply);
      if (!body) return;
      if (app.settings.mode !== 'cuval') return bad(reply, 'Önce oyun modunu "Çuval yarışı" yapın');
      const kw = app.settings.cuval.keywords[0] ?? 'YARIŞ';
      const fresh = () => app.testUser(`Yarışçı ${Math.floor(Math.random() * 9000 + 1000)}`);
      // Yaristaki rastgele bir gercek yarisci (yoksa yeni test kullanicisi katilir)
      const runnerUser = () => {
        const r = app.cuval.pickRunner();
        if (r) return { userId: r.userId, uniqueId: '', nickname: r.displayName };
        const user = fresh();
        app.pipeline.ingest(app.testEvent('chat', user, { text: kw }));
        return user;
      };
      switch (body.kind) {
        case 'join':
          for (let i = 0; i < Math.min(body.count, 30); i++) app.pipeline.ingest(app.testEvent('chat', fresh(), { text: kw }));
          break;
        case 'comment':
          for (let i = 0; i < body.count; i++) app.pipeline.ingest(app.testEvent('chat', runnerUser(), { text: 'Hadi zıpla!' }));
          break;
        case 'like':
          app.pipeline.ingest(app.testEvent('like', runnerUser(), { likeCount: Math.min(body.count, 10_000) }));
          break;
        case 'follow':
        case 'share':
          app.pipeline.ingest(app.testEvent(body.kind, runnerUser(), {}));
          break;
        case 'gift': {
          const cat = app.catalog();
          const gift = body.giftId ? cat.find((g) => g.giftId === body.giftId) : cat.find((g) => g.diamondCount >= 5) ?? cat[0];
          if (!gift) return bad(reply, 'Hediye katalogda yok');
          app.simulation.sendGift(runnerUser(), gift, body.count, false, 'test');
          break;
        }
      }
      return { ok: true };
    });

    admin.post('/api/admin/halat/remove/:userId', async (req, reply) => {
      const userId = (req.params as any).userId as string;
      if (!userId || userId.length > 64) return bad(reply, 'Geçersiz kullanıcı');
      return app.halat.removeMember(userId) ? { ok: true } : bad(reply, 'Kullanıcı takımlarda yok');
    });

    admin.post('/api/admin/halat/test', async (req, reply) => {
      const body = parse(halatTestSchema, req.body, reply);
      if (!body) return;
      if (app.settings.mode !== 'halat' && app.settings.mode !== 'bilek') return bad(reply, 'Önce oyun modunu "Halat çekme" ya da "Bilek güreşi" yapın');
      const team = app.settings.halat.teams[body.team];
      // Yeni test uyesi (katilim) ya da takimdan mevcut bir uye
      const memberUser = (fresh: boolean) => {
        const existing = fresh ? null : app.halat.pickMember(body.team);
        if (existing) return { userId: existing.userId, uniqueId: '', nickname: existing.displayName };
        const user = app.testUser(`${team.name} ${Math.floor(Math.random() * 9000 + 1000)}`);
        app.halat.ensureMember(user, body.team);
        return user;
      };
      switch (body.kind) {
        case 'join':
          for (let i = 0; i < Math.min(body.count, 50); i++) {
            const user = app.testUser(`${team.name} ${Math.floor(Math.random() * 9000 + 1000)}`);
            app.pipeline.ingest(app.testEvent('chat', user, { text: team.keywords[0] }));
          }
          break;
        case 'comment':
          for (let i = 0; i < body.count; i++) app.pipeline.ingest(app.testEvent('chat', memberUser(false), { text: 'Hadi çekin!' }));
          break;
        case 'like':
          app.pipeline.ingest(app.testEvent('like', memberUser(false), { likeCount: Math.min(body.count, 10_000) }));
          break;
        case 'follow':
        case 'share':
          app.pipeline.ingest(app.testEvent(body.kind, memberUser(false), {}));
          break;
        case 'gift': {
          const cat = app.catalog();
          const gift = body.giftId ? cat.find((g) => g.giftId === body.giftId) : cat.find((g) => g.diamondCount >= 5) ?? cat[0];
          if (!gift) return bad(reply, 'Hediye katalogda yok');
          app.simulation.sendGift(memberUser(false), gift, body.count, false, 'test');
          break;
        }
      }
      return { ok: true };
    });

    // Test paneli
    admin.post('/api/admin/test/join', async (req, reply) => {
      const body = parse(testJoinSchema, req.body, reply);
      if (!body) return;
      const results: string[] = [];
      for (let i = 0; i < body.count; i++) {
        const name = body.count > 1 ? `${body.name ?? 'Test'} ${i + 1}` : body.name;
        const user = app.testUser(name, body.count > 1 ? undefined : body.userId);
        results.push(app.pipeline.ingest(app.testEvent('chat', user, { text: 'HALAY' })));
      }
      return { ok: true, results };
    });

    admin.post('/api/admin/test/comment', async (req, reply) => {
      const body = parse(testCommentSchema, req.body, reply);
      if (!body) return;
      const user = app.testUser(body.name, body.userId);
      return { ok: true, result: app.pipeline.ingest(app.testEvent('chat', user, { text: body.text })) };
    });

    admin.post('/api/admin/test/gift', async (req, reply) => {
      const body = parse(testGiftSchema, req.body, reply);
      if (!body) return;
      const gift = app.catalog().find((g) => g.giftId === body.giftId);
      if (!gift) return bad(reply, 'Hediye katalogda yok');
      const user = app.testUser(body.name, body.userId);
      app.simulation.sendGift(user, gift, body.count, body.asStreak, 'test');
      return { ok: true };
    });

    admin.post('/api/admin/test/event', async (req, reply) => {
      const body = parse(testSimpleSchema, req.body, reply);
      if (!body) return;
      const user = app.testUser(body.name, body.userId);
      const extra = body.type === 'like' ? { likeCount: body.count } : {};
      return { ok: true, result: app.pipeline.ingest(app.testEvent(body.type, user, extra)) };
    });

    admin.post('/api/admin/test/invalid', async () => {
      // Hatali veri dayanikliligi testi
      const samples: unknown[] = [
        null,
        { type: 'gift' },
        { id: 'x', source: 'test', ts: Date.now(), type: 'gift', user: { userId: '' }, giftId: '', repeatCount: -5 },
        { id: 'y', source: 'test', ts: 'dün', type: 'chat', user: { userId: '1', uniqueId: 'a', nickname: 'b' }, text: 42 },
        { id: 'z', source: 'hacker', ts: Date.now(), type: 'chat', user: { userId: '1', uniqueId: 'a', nickname: '<script>' }, text: 'x' },
        'çöp veri',
      ];
      const results = samples.map((s) => app.pipeline.ingest(s));
      return { ok: true, results };
    });

    admin.post('/api/admin/test/burst', async (req, reply) => {
      const body = parse(burstSchema, req.body, reply);
      if (!body) return;
      startBurst(body.eventsPerSec, body.seconds);
      return { ok: true };
    });

    // Analitik
    admin.get('/api/admin/stats', async () => ({
      ok: true,
      current: app.engine.stats.snapshot(),
      sessions: app.repos.sessions.list(20),
    }));

    admin.get('/api/admin/events', async (req) => {
      const limit = Math.min(1000, Math.max(1, Number((req.query as any)?.limit ?? 300)));
      app.repos.eventLog.flush();
      return { ok: true, events: app.repos.eventLog.recent(limit) };
    });

    // Muzik
    admin.get('/api/admin/music', async () => ({ ok: true, music: app.listMusic() }));
    admin.put('/api/admin/music/:file', async (req, reply) => {
      const file = decodeURIComponent((req.params as any).file ?? '');
      const track = app.listMusic().find((t) => t.file === file);
      if (!track) return bad(reply, 'Dosya bulunamadı', 404);
      const body = parse(musicTrackPatchSchema, req.body, reply);
      if (!body) return;
      const beats = body.beats === undefined ? undefined : body.beats === null ? null : [...body.beats].sort((a, b) => a - b);
      app.repos.music.upsert({ ...track, bpm: body.bpm, offsetMs: body.offsetMs, title: body.title ?? track.title }, beats);
      broadcastSettings();
      return { ok: true, music: app.listMusic() };
    });

    // Yayin ekranindaki muzik: siradaki sarki / listeden bir sarkiyi hemen cal
    admin.post('/api/admin/music/control', async (req, reply) => {
      const body = parse(musicControlSchema, req.body, reply);
      if (!body) return;
      if (body.action === 'play' && !app.listMusic().some((t) => t.file === body.file)) return bad(reply, 'Dosya bulunamadı', 404);
      overlayNs.emit('music:cmd', body);
      return { ok: true };
    });
  });

  // Yayin ekrani icin muzik meta verisi (BPM) - gizli bilgi icermez
  fastify.get('/api/music', async () => ({ ok: true, music: app.listMusic() }));
  // Sarkinin vurus haritasi (yayin ekrani dansi her vurusa kilitler)
  fastify.get('/api/music/beats/:file', async (req, reply) => {
    const file = decodeURIComponent((req.params as any).file ?? '');
    const beats = file.length <= 200 ? app.repos.music.beats(file) : null;
    if (!beats) return bad(reply, 'Vuruş haritası yok', 404);
    reply.header('Cache-Control', 'public, max-age=300');
    return { ok: true, beats };
  });

  // ------------------------------------------------------------------
  //  Uretim modunda derlenmis web arayuzu
  // ------------------------------------------------------------------
  const dist = app.config.webDist;
  const hasDist = !app.config.dev && existsSync(path.join(dist, 'index.html'));
  if (hasDist) {
    await fastify.register(fastifyStatic, { root: dist, prefix: '/', wildcard: false, decorateReply: true });
    const spa = (_req: FastifyRequest, reply: FastifyReply) => reply.sendFile('index.html', dist);
    // '/' (index.html) statik eklenti tarafindan zaten sunulur
    fastify.get('/overlay', spa);
    fastify.get('/admin', spa);
    fastify.get('/preview', spa);
  }
  fastify.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return bad(reply, 'Bulunamadı', 404);
    if (hasDist && req.method === 'GET' && !path.extname(req.url.split('?')[0])) return reply.sendFile('index.html', dist);
    return reply.code(404).send('Bulunamadı');
  });
  fastify.setErrorHandler((err, _req, reply) => {
    console.error('[http] hata', err);
    const code = (err as any).statusCode && (err as any).statusCode < 500 ? (err as any).statusCode : 500;
    return bad(reply, code === 500 ? 'Sunucu hatası' : String((err as Error)?.message ?? err), code);
  });

  // ------------------------------------------------------------------
  //  Socket.IO
  // ------------------------------------------------------------------
  const io = new IOServer(fastify.server, {
    cors: app.config.dev ? { origin: true } : undefined,
    maxHttpBufferSize: 64 * 1024,
  });
  const overlayNs = io.of('/overlay');
  const adminNs = io.of('/admin');

  adminNs.use((socket, next) => {
    const token = (socket.handshake.auth as any)?.token;
    if (auth.verifyToken(token)) next();
    else next(new Error('yetkisiz'));
  });

  const updateOverlayCount = () => {
    app.overlayCount = overlayNs.sockets.size;
  };

  // index.html icerigi (paket adlari kariyla degisir) -> kisa kimlik
  let buildId = '';
  try {
    const html = path.join(app.config.webDist, 'index.html');
    if (!app.config.dev && existsSync(html)) buildId = createHash('sha1').update(readFileSync(html)).digest('hex').slice(0, 12);
  } catch {
    buildId = '';
  }

  overlayNs.on('connection', (socket) => {
    updateOverlayCount();
    // Derleme kimligi: yayin ekrani yeni surum yuklendiyse kendini yeniler (OBS / LIVE Studio'da elle yenileme gerekmez)
    if (buildId) socket.emit('build', buildId);
    socket.emit('settings', app.publicSettings());
    socket.emit('music', app.listMusic());
    socket.emit('state', app.engine.snapshot());
    socket.emit('halat', app.halat.snapshot());
    socket.emit('cuval', app.cuval.snapshot());
    let lastPerf = 0;
    let lastSize = '';
    const ua = String(socket.handshake.headers['user-agent'] ?? '');
    const client = /TikTokLIVEStudio/i.test(ua) ? 'TikTok LIVE Studio' : /OBS/i.test(ua) ? 'OBS' : 'tarayıcı';
    socket.on('perf', (raw: unknown) => {
      const now = Date.now();
      if (now - lastPerf < 900) return;
      lastPerf = now;
      const r = overlayPerfSchema.safeParse(raw);
      if (!r.success) return;
      app.overlayPerf = { ...r.data, at: now };
      // Kurulum sorunlarini teshis icin: yayin ekraninin gercek boyutu (kaynak boyutu yanlis ayarlandiysa burada gorunur)
      const size = `${r.data.width}x${r.data.height}`;
      if (size !== lastSize) {
        lastSize = size;
        const layout = r.data.height >= r.data.width ? 'dikey' : 'yatay';
        console.log(`[yayın ekranı] ${client}: ${size} (${layout}), ${r.data.fps} FPS, kalite ${r.data.quality}`);
      }
    });
    socket.on('nowPlaying', (raw: unknown) => {
      const r = nowPlayingSchema.safeParse(raw);
      if (!r.success) return;
      const f = r.data.file;
      const track = f ? app.listMusic().find((t) => t.file === f) : undefined;
      app.nowPlaying = f && track ? { file: f, title: track.title, at: Date.now() } : null;
      adminNs.emit('status', app.status());
    });
    socket.on('disconnect', () => {
      updateOverlayCount();
      if (app.overlayCount === 0) app.nowPlaying = null;
    });
  });

  adminNs.on('connection', (socket) => {
    socket.emit('status', app.status());
    socket.emit('state', app.engine.snapshot());
    socket.emit('halat', app.halat.snapshot());
    socket.emit('cuval', app.cuval.snapshot());
    socket.emit('stats', app.engine.stats.snapshot());
  });

  function broadcastSettings() {
    overlayNs.emit('settings', app.publicSettings());
    overlayNs.emit('music', app.listMusic());
    adminNs.emit('settings', app.adminSettings());
  }

  // Durum yayini: degisiklik varsa en fazla saniyede 10 kez
  const stateTimer = setInterval(() => {
    if (!app.engine.consumeDirty()) return;
    const snap = app.engine.snapshot();
    overlayNs.emit('state', snap);
    adminNs.emit('state', snap);
  }, 100);

  // Halat cekme durumu: bayrak akici kaysin diye saniyede 10 kez; yonetim paneline saniyede 2 kez yeter
  let halatAdminAt = 0;
  const halatTimer = setInterval(() => {
    if (!app.halat.consumeDirty()) return;
    const snap = app.halat.snapshot();
    overlayNs.emit('halat', snap);
    const now = Date.now();
    if (now - halatAdminAt >= 500) {
      halatAdminAt = now;
      adminNs.emit('halat', snap);
    }
  }, 100);

  // Cuval yarisi: konumlar akici olsun diye saniyede 10 kez (ekran arada hizla tahmin eder); panele saniyede 2 kez
  let cuvalAdminAt = 0;
  const cuvalTimer = setInterval(() => {
    if (!app.cuval.consumeDirty()) return;
    const snap = app.cuval.snapshot();
    overlayNs.emit('cuval', snap);
    const now = Date.now();
    if (now - cuvalAdminAt >= 500) {
      cuvalAdminAt = now;
      adminNs.emit('cuval', snap);
    }
  }, 100);

  const forwardFx = (fx: FxEvent) => {
    // TikTok uyumlu mod: hediye olaylari yalnizca panele (yayin ekraninda otomatik hediye tepkisi olmaz)
    if (!(app.settings.game.tiktokSafe && isGiftFx(fx))) overlayNs.emit('fx', fx);
    adminNs.emit('fx', fx);
  };
  app.engine.on('fx', forwardFx);
  app.halat.on('fx', forwardFx);
  app.cuval.on('fx', forwardFx);

  // Yonetici olay akisi: saniyede en fazla ~25 kayit (begeni/giris ornekleme)
  let feedBudget = 25;
  let skipped = 0;
  const feedTimer = setInterval(() => {
    feedBudget = 25;
    if (skipped > 0) {
      adminNs.emit('feed', {
        id: `skip-${Date.now()}`,
        ts: Date.now(),
        type: 'system',
        source: 'system',
        text: `Yoğun akış: ${skipped} düşük öncelikli kayıt gösterilmedi (işlendi)`,
      } satisfies FeedEntry);
      skipped = 0;
    }
  }, 1000);
  const sendFeed = (e: FeedEntry) => {
    const important = e.type === 'gift' || e.type === 'system' || e.type === 'follow' || e.type === 'share';
    if (!important && feedBudget <= 0) {
      skipped++;
      return;
    }
    feedBudget--;
    adminNs.emit('feed', e);
  };
  app.engine.on('feed', sendFeed);
  app.systemFeed.push(sendFeed);

  app.tiktok.on('status', () => adminNs.emit('status', app.status()));
  const statusTimer = setInterval(() => adminNs.emit('status', app.status()), 1000);
  const statsTimer = setInterval(() => adminNs.emit('stats', app.engine.stats.snapshot()), 3000);

  // Yuk testi: belirtilen hizda karisik sahte olay uretir
  let burstTimer: NodeJS.Timeout | null = null;
  function startBurst(perSec: number, seconds: number) {
    if (burstTimer) clearInterval(burstTimer);
    const until = Date.now() + seconds * 1000;
    let n = 0;
    app.system(`Yük testi başladı: ${perSec} olay/sn, ${seconds} sn`);
    burstTimer = setInterval(() => {
      if (Date.now() > until) {
        clearInterval(burstTimer!);
        burstTimer = null;
        app.system(`Yük testi bitti: ${n} olay gönderildi`);
        return;
      }
      const batch = Math.ceil(perSec / 20);
      const cat = app.catalog();
      for (let i = 0; i < batch; i++) {
        n++;
        const user = app.testUser(`Yük ${Math.floor(Math.random() * 1500)}`);
        const r = Math.random();
        if (r < 0.45) app.pipeline.ingest(app.testEvent('chat', user, { text: Math.random() < 0.5 ? 'HALAY' : 'selam' }));
        else if (r < 0.75) app.pipeline.ingest(app.testEvent('like', user, { likeCount: 1 + Math.floor(Math.random() * 10) }));
        else if (r < 0.9) app.pipeline.ingest(app.testEvent('member', user, {}));
        else {
          const g = cat[Math.floor(Math.random() * Math.min(cat.length, 8))];
          app.pipeline.ingest(
            app.testEvent('gift', user, {
              giftId: g.giftId,
              giftName: g.name,
              diamondCount: g.diamondCount,
              repeatCount: 1,
              repeatEnd: true,
              streakable: false,
              groupId: '',
            }),
          );
        }
      }
    }, 50);
  }

  return {
    fastify,
    io,
    auth,
    async close() {
      clearInterval(stateTimer);
      clearInterval(halatTimer);
      clearInterval(cuvalTimer);
      clearInterval(feedTimer);
      clearInterval(statusTimer);
      clearInterval(statsTimer);
      if (burstTimer) clearInterval(burstTimer);
      io.close();
      await fastify.close();
    },
  };
}
