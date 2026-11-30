import { describe, expect, it } from 'vitest';
import {
  isGiftFx,
  ramyTotalSec,
  DEFAULT_COMMANDS,
  DEFAULT_GIFT_RULES,
  DEFAULT_SETTINGS,
  type FxEvent,
  type Settings,
} from '@halay/shared';
import type { ProcessedEvent } from '../pipeline/pipeline';
import { ANKARA_TEMPLATES } from './announcer';
import { GameEngine } from './gameEngine';
import { ParticipantManager } from './participants';
import { ROSTER_MAX_AGE_MS, parseRoster } from './roster';
import { RuleEngine } from './rules';
import { EffectScheduler } from './scheduler';

function settings(over: Partial<Settings['game']> = {}): Settings {
  const s = structuredClone(DEFAULT_SETTINGS);
  // Testlerin cogu hediye kurallarini sinar: TikTok uyumlu mod (varsayilan acik) burada kapali; uyumlu mod ayri sinanir
  s.game = { ...s.game, tiktokSafe: false, ...over };
  return s;
}

const info = (id: string, name = `Kişi ${id}`) => ({ userId: id, uniqueId: `u${id}`, displayName: name, source: 'test' as const });

describe('ParticipantManager', () => {
  it('ayni kullanici ikinci karakter olusturmaz', () => {
    const s = settings();
    const m = new ParticipantManager(() => s.game);
    expect(m.join(info('1'), 0).status).toBe('joined');
    expect(m.join({ ...info('1'), displayName: 'Yeni Ad' }, 10).status).toBe('already');
    expect(m.chain).toHaveLength(1);
    expect(m.chain[0].displayName).toBe('Yeni Ad');
  });

  it('kapasite dolunca siraya alir ve bos yer acilinca katilir', () => {
    const s = settings({ capacity: 3 });
    const m = new ParticipantManager(() => s.game);
    ['1', '2', '3'].forEach((id) => m.join(info(id), 0));
    const r = m.join(info('4'), 0);
    expect(r.status).toBe('queued');
    expect(m.queue).toHaveLength(1);
    m.remove('2', 100);
    const joined = m.fillFromQueue(100);
    expect(joined.map((p) => p.userId)).toEqual(['4']);
    expect(m.chain).toHaveLength(3);
  });

  it('donusumlu katilim halay basini cikarmaz ve en uzun dans edeni cikarir', () => {
    const s = settings({ capacity: 3, rotation: { enabled: true, intervalSec: 10, batch: 1, minDanceSec: 0 } });
    const m = new ParticipantManager(() => s.game);
    m.join(info('1'), 0);
    m.join(info('2'), 1000);
    m.join(info('3'), 2000);
    m.setLeader('1', 2000);
    m.join(info('4'), 3000); // sirada
    const r = m.rotate(20_000);
    expect(r.left.map((p) => p.userId)).toEqual(['2']);
    expect(r.joined.map((p) => p.userId)).toEqual(['4']);
    expect(m.effectiveLeaderId()).toBe('1');
  });

  it('ayrilan kullanici bekleme suresi dolmadan tekrar katilamaz (hediye haric)', () => {
    const s = settings({ rejoinCooldownSec: 60 });
    const m = new ParticipantManager(() => s.game);
    m.join(info('1'), 0);
    m.remove('1', 1000);
    expect(m.join(info('1'), 2000).status).toBe('cooldown');
    expect(m.join(info('1'), 2000, { viaGift: true }).status).toBe('joined');
  });

  it('sira ust sinirinda yeni istekleri reddeder, hediye gondereni yine alir', () => {
    const s = settings({ capacity: 1, maxQueue: 2 });
    const m = new ParticipantManager(() => s.game);
    m.join(info('1'), 0);
    expect(m.join(info('2'), 1).status).toBe('queued');
    expect(m.join(info('3'), 2).status).toBe('queued');
    expect(m.join(info('4'), 3).status).toBe('queue_full');
    expect(m.join(info('5'), 4, { viaGift: true, priority: 100 }).status).toBe('queued');
    expect(m.queue).toHaveLength(2);
    expect(m.queue[0].userId).toBe('5');
  });

  it('hediye gonderen sirada one gecer', () => {
    const s = settings({ capacity: 1 });
    const m = new ParticipantManager(() => s.game);
    m.join(info('1'), 0);
    m.join(info('2'), 1);
    m.join(info('3'), 2, { priority: 500 });
    expect(m.queue.map((q) => q.userId)).toEqual(['3', '2']);
  });

  it('zorunlu katilim (halay basi hediyesi) dolu zincire yer acar', () => {
    const s = settings({ capacity: 2 });
    const m = new ParticipantManager(() => s.game);
    m.join(info('1'), 0);
    m.join(info('2'), 10);
    const r = m.join(info('9'), 20, { force: true, viaGift: true });
    expect(r.status).toBe('joined');
    expect(m.chain.map((p) => p.userId)).toContain('9');
    expect(m.queue[0].userId).toBe('2'); // lider olmayan en eski kisi siraya doner
  });
});

describe('EffectScheduler', () => {
  const req = (o: Partial<Parameters<EffectScheduler['request']>[0]>) => ({
    action: 'figure' as const,
    lane: 'chain' as const,
    intensity: 1,
    durationSec: 5,
    priority: 10,
    ...o,
  });

  it('ozel kanalda efektleri oncelik sirasiyla kuyruga alir', () => {
    const s = new EffectScheduler({ gapMs: 0 });
    expect(s.request(req({ userId: 'a' }), 0).status).toBe('started');
    expect(s.request(req({ userId: 'b', priority: 10 }), 100).status).toBe('queued');
    expect(s.request(req({ userId: 'c', priority: 90 }), 200).status).toBe('queued');
    const t = s.tick(5000);
    expect(t.ended).toHaveLength(1);
    expect(t.started[0].userId).toBe('c');
  });

  it('suresi dolan efektler otomatik sonlanir', () => {
    const s = new EffectScheduler();
    s.request(req({ lane: 'instant', action: 'confetti', durationSec: 2 }), 0);
    expect(s.active).toHaveLength(1);
    s.tick(2500);
    expect(s.active).toHaveLength(0);
  });

  it('ayni kullanicinin karakter efektini birlestirip uzatir', () => {
    const s = new EffectScheduler();
    const a = s.request(req({ lane: 'character', action: 'special_dance', userId: 'u' }), 0);
    const b = s.request(req({ lane: 'character', action: 'special_dance', userId: 'u' }), 100);
    expect(a.status).toBe('started');
    expect(b.status).toBe('merged');
    expect(s.active).toHaveLength(1);
    expect(s.active[0].endsAt).toBeGreaterThan(5000);
  });

  it('kullanici basina kuyruk sinirini uygular', () => {
    const s = new EffectScheduler({ maxQueuedPerUser: () => 2 });
    s.request(req({ userId: 'x', action: 'figure' }), 0);
    s.request(req({ userId: 'y', action: 'drum_solo', lane: 'musician' }), 0);
    expect(s.request(req({ userId: 'u', action: 'figure' }), 0).status).toBe('queued');
    expect(s.request(req({ userId: 'u', action: 'tempo_boost' }), 0).status).toBe('queued');
    expect(s.request(req({ userId: 'u', action: 'zurna_solo', lane: 'musician' }), 0).status).toBe('dropped');
  });

  it('lider kanalinda minimum tutma suresine uyar', () => {
    const s = new EffectScheduler({ laneHoldSec: () => ({ leader: 30 }), gapMs: 0 });
    s.request(req({ lane: 'leader', action: 'become_leader', userId: 'a', durationSec: 5 }), 0);
    s.request(req({ lane: 'leader', action: 'become_leader', userId: 'b', durationSec: 5 }), 0);
    expect(s.tick(10_000).started).toHaveLength(0);
    expect(s.tick(30_001).started[0].userId).toBe('b');
  });
});

describe('RuleEngine', () => {
  const r = new RuleEngine(
    () => DEFAULT_COMMANDS,
    () => DEFAULT_GIFT_RULES,
  );
  it('Turkce karakter ve buyuk/kucuk harf farkindan bagimsiz komut eslestirir', () => {
    expect(r.matchCommand('halay')?.id).toBe('cmd-halay');
    expect(r.matchCommand('Katıl!!')?.id).toBe('cmd-katil');
    expect(r.matchCommand('katil')?.id).toBe('cmd-katil');
    expect(r.matchCommand('halay 💃')?.id).toBe('cmd-halay');
    expect(r.matchCommand('halaybaşı kim')).toBeNull();
    expect(r.matchCommand('selam')).toBeNull();
  });
  it('hediye kurallarinda kimlik > ad > jeton araligi onceligini uygular', () => {
    expect(r.matchGift({ giftId: 'x', giftName: 'Rose', diamondCount: 1 })?.id).toBe('rule-rose');
    expect(r.matchGift({ giftId: 'x', giftName: 'Perfume', diamondCount: 20 })?.id).toBe('rule-tier-2');
    expect(r.matchGift({ giftId: 'x', giftName: 'Lion', diamondCount: 29999 })?.action).toBe('stage_show');
    expect(r.matchGift({ giftId: 'x', giftName: 'Bedava', diamondCount: 0 })).toBeNull();
  });
});

describe('GameEngine', () => {
  function engine(over: Partial<Settings['game']> = {}) {
    const s = settings(over);
    const fx: FxEvent[] = [];
    const e = new GameEngine({
      settings: () => s,
      rules: new RuleEngine(
        () => DEFAULT_COMMANDS,
        () => DEFAULT_GIFT_RULES,
      ),
      isBlocked: (id) => id === 'blocked',
      avatarUrl: () => undefined,
      random: () => 0.1,
    });
    e.on('fx', (f) => fx.push(f));
    return { e, fx, s };
  }
  const chat = (userId: string, text: string, nickname = `Kişi ${userId}`): ProcessedEvent => ({
    id: Math.random().toString(),
    source: 'test',
    ts: Date.now(),
    type: 'chat',
    user: { userId, uniqueId: `u${userId}`, nickname },
    text,
  });

  it('Kabe tavafi: sartlar katilma anindan sayilir, tamamlayan anons edilir ve yerini siradakine birakir; gosteri efekti yok', () => {
    const { e, fx, s } = engine({ capacity: 1 });
    s.mode = 'tavaf';
    s.tavaf = { ...s.tavaf, lapSec: 15, laps: 2, leaveAfter: true };
    s.announcer.minGapSec = 0;
    const t0 = Date.now();
    e.handle(chat('1', 'TAVAF'), t0);
    e.handle(chat('2', 'tavaf'), t0 + 10);
    expect(e.snapshot().chain.map((p) => p.userId)).toEqual(['1']);
    expect(e.snapshot().queue.map((q) => q.userId)).toEqual(['2']);
    expect(e.triggerManual('confetti', t0 + 20, {})).toBe('ignored');
    expect(e.triggerManual('stage_show', t0 + 20, {})).toBe('ignored');
    e.tick(t0 + 29_000);
    expect(fx.some((f) => f.kind === 'tavaf')).toBe(false);
    e.tick(t0 + 30_100);
    const done = fx.find((f) => f.kind === 'tavaf');
    expect(done).toMatchObject({ kind: 'tavaf', event: 'complete', userId: '1' });
    expect(fx.some((f) => f.kind === 'leave' && f.userId === '1' && f.reason === 'completed')).toBe(true);
    const snap = e.snapshot(t0 + 30_200);
    expect(snap.tavafDone).toBe(1);
    expect(snap.chain.map((p) => p.userId)).toEqual(['2']);
    // Begeni hedefi bu modda yok
    e.handle({ id: 'l1', source: 'test', ts: t0, type: 'like', user: { userId: '2', uniqueId: 'u2', nickname: 'Kişi 2' }, likeCount: 5000 }, t0 + 31_000);
    expect(fx.some((f) => f.kind === 'likeMeter')).toBe(false);
  });

  it('Seytan taslama: ortak zaman cizelgesi bitince tamamlanir, ayrilir; sifirlama sayaci temizler', () => {
    const { e, fx, s } = engine();
    s.mode = 'ramy';
    s.ramy = { ...s.ramy, jamarat: 3, pebbles: 7, throwSec: 4, leaveAfter: true };
    const t0 = Date.now();
    e.handle(chat('1', 'TAŞLA'), t0);
    expect(e.snapshot().chain).toHaveLength(1);
    const total = ramyTotalSec(s.ramy) * 1000;
    expect(total).toBe((14 + 3 * 7 * 4 + 2 * 14) * 1000);
    e.tick(t0 + total - 500);
    expect(fx.some((f) => f.kind === 'ramy')).toBe(false);
    e.tick(t0 + total + 100);
    expect(fx.find((f) => f.kind === 'ramy')).toMatchObject({ kind: 'ramy', event: 'complete', userId: '1' });
    expect(e.snapshot().ramyDone).toBe(1);
    expect(e.snapshot().chain).toHaveLength(0);
    expect(e.triggerManual('fireworks', t0, {})).toBe('ignored');
    e.reset();
    expect(e.snapshot().ramyDone).toBe(0);
  });

  it('Kabe tavafi: tamamlayan kalirsa bir kez sayilir', () => {
    const { e, fx, s } = engine();
    s.mode = 'tavaf';
    s.tavaf = { ...s.tavaf, lapSec: 15, laps: 1, leaveAfter: false };
    const t0 = Date.now();
    e.handle(chat('1', 'TAVAF'), t0);
    e.tick(t0 + 16_000);
    e.tick(t0 + 40_000);
    expect(fx.filter((f) => f.kind === 'tavaf')).toHaveLength(1);
    expect(e.snapshot().chain).toHaveLength(1);
    expect(e.snapshot().tavafDone).toBe(1);
  });

  it('cuval yarisi modunda halay motoru katilim ve efekt almaz (oyun kendi motorunda)', () => {
    const { e, fx, s } = engine();
    s.mode = 'cuval';
    const t0 = Date.now();
    e.handle(chat('1', 'HALAY'), t0);
    e.handle(chat('2', 'YARIŞ'), t0);
    e.tick(t0 + 1000);
    expect(e.snapshot().chain).toHaveLength(0);
    expect(fx.some((f) => f.kind === 'join')).toBe(false);
  });

  it('karakter cinsiyeti: yalnizca tek kelime ya da katilma/takim kelimesi + cinsiyet; sohbet icinde sayilmaz', () => {
    const { e } = engine();
    expect(e.genderFromText('KADIN')).toBe('f');
    expect(e.genderFromText('kız')).toBe('f');
    expect(e.genderFromText('Erkek!')).toBe('m');
    expect(e.genderFromText('HALAY KADIN')).toBe('f');
    expect(e.genderFromText('oyna erkek')).toBe('m');
    expect(e.genderFromText('KIRMIZI KADIN')).toBe('f');
    expect(e.genderFromText('yarış kadın')).toBe('f');
    expect(e.genderFromText('bu kız çok güzel')).toBeNull();
    expect(e.genderFromText('güzel kadın')).toBeNull();
    expect(e.genderFromText('kadın kadın kadın kadın')).toBeNull();
    expect(e.genderFromText('selam')).toBeNull();
  });

  it('cinsiyet secimi kaydedilir, durum goruntusune yansir; halay disi yorumlarda da calisir', () => {
    const store = new Map<string, 'm' | 'f'>();
    const s = settings();
    const e = new GameEngine({
      settings: () => s,
      rules: new RuleEngine(
        () => DEFAULT_COMMANDS,
        () => DEFAULT_GIFT_RULES,
      ),
      isBlocked: () => false,
      avatarUrl: () => undefined,
      random: () => 0.1,
      genders: { get: (id) => store.get(id), set: (id, g) => (g ? store.set(id, g) : store.delete(id)) },
    });
    e.handle(chat('1', 'HALAY ERKEK'));
    expect(store.get('1')).toBe('m');
    expect(e.snapshot().chain[0]).toMatchObject({ userId: '1', gender: 'm' });
    e.handle(chat('1', 'kadın'));
    expect(e.snapshot().chain[0].gender).toBe('f');
    // Halaya katilmamis biri de secebilir (halat cekme / sonraki katilim icin)
    e.handle(chat('2', 'ERKEK'));
    expect(store.get('2')).toBe('m');
    expect(e.setGender('1', null)).toBe(true);
    expect(e.snapshot().chain[0].gender).toBeUndefined();
  });

  it('Ankara havasi: OYNA ile katilinir, spiker o oyunun cumlelerini kullanir; halay modunda halay cumleleri', () => {
    const { e, fx, s } = engine();
    s.mode = 'ankara';
    s.announcer.minGapSec = 0;
    const t0 = Date.now();
    e.handle(chat('1', 'oyna'), t0);
    expect(e.snapshot().chain.map((p) => p.userId)).toEqual(['1']);
    e.tick(t0 + 50);
    const said = fx.filter((f) => f.kind === 'announce').map((f) => (f as { text: string }).text);
    const ankaraJoin = ANKARA_TEMPLATES.join!.map((t) => t.replace('{name}', 'Kişi 1'));
    expect(said.some((t) => ankaraJoin.includes(t))).toBe(true);

    // Gelin-damat olmadigi icin takı toreni sayilmaz
    expect(e.triggerManual('taki', t0 + 60, { userId: '1' })).toBe('ignored');
    expect(Object.values(e.snapshot().taki).reduce((x, y) => x + y, 0)).toBe(0);

    s.mode = 'halay';
    e.handle(chat('2', 'HALAY'), t0 + 100);
    e.tick(t0 + 200);
    const later = fx.filter((f) => f.kind === 'announce').map((f) => (f as { text: string }).text);
    const last = later[later.length - 1];
    expect(ANKARA_TEMPLATES.join!.map((t) => t.replace('{name}', 'Kişi 2'))).not.toContain(last);
  });

  it('HALAY yorumu ile katilim; ayni kullanici tekrar yazinca ikinci karakter olusmaz', () => {
    const { e } = engine();
    e.handle(chat('1', 'HALAY'));
    e.handle(chat('1', 'halay'));
    e.handle(chat('2', 'katıl'));
    e.handle(chat('3', 'merhaba'));
    const snap = e.snapshot();
    expect(snap.chain.map((p) => p.userId)).toEqual(['1', '2']);
    expect(snap.leaderId).toBe('1');
  });

  it('gorunen ad degisse de kimlik ile eslesir', () => {
    const { e } = engine();
    e.handle(chat('42', 'HALAY', 'Ali'));
    e.handle(chat('42', 'HALAY', 'Ali Değişti'));
    const snap = e.snapshot();
    expect(snap.chain).toHaveLength(1);
    expect(snap.chain[0].displayName).toBe('Ali Değişti');
  });

  it('uygunsuz isimleri filtreler ve engelli kullaniciyi yok sayar', () => {
    const { e } = engine();
    e.handle(chat('7', 'HALAY', 'siktir_git'));
    e.handle(chat('blocked', 'HALAY', 'Engelli'));
    const snap = e.snapshot();
    expect(snap.chain).toHaveLength(1);
    expect(snap.chain[0].displayName).toMatch(/^Misafir/);
  });

  it('buyuk hediye gonderen halay basi olur', () => {
    const { e, fx } = engine();
    e.handle(chat('1', 'HALAY'));
    e.handle({
      id: 'g',
      source: 'test',
      ts: Date.now(),
      type: 'gift',
      user: { userId: '9', uniqueId: 'zengin', nickname: 'Zengin' },
      giftId: 'sim-money-gun',
      giftName: 'Money Gun',
      diamondCount: 500,
      repeatCount: 1,
      repeatEnd: true,
      streakable: false,
      groupId: '',
      delta: 1,
    });
    const snap = e.snapshot();
    expect(snap.leaderId).toBe('9');
    expect(snap.chain[0].userId).toBe('9');
    expect(fx.some((f) => f.kind === 'leader')).toBe(true);
  });

  it('kucuk hediye karakter ozel dansi baslatir; dans sonra otomatik biter', () => {
    const { e } = engine();
    const now = Date.now();
    e.handle(
      {
        id: 'r',
        source: 'test',
        ts: now,
        type: 'gift',
        user: { userId: '5', uniqueId: 'gul', nickname: 'Gül' },
        giftId: 'sim-rose',
        giftName: 'Rose',
        diamondCount: 1,
        repeatCount: 1,
        repeatEnd: true,
        streakable: true,
        groupId: 'x',
        delta: 1,
      },
      now,
    );
    const fx = e.snapshot(now).effects;
    expect(fx).toHaveLength(1);
    expect(fx[0].action).toBe('special_dance');
    expect(fx[0].userId).toBe('5');
    e.tick(now + 60_000);
    expect(e.snapshot().effects).toHaveLength(0);
  });

  it('30 katilimci ayni anda zincirde olabilir', () => {
    const { e } = engine({ capacity: 40 });
    for (let i = 0; i < 30; i++) e.handle(chat(String(i), 'HALAY'));
    expect(e.snapshot().chain).toHaveLength(30);
  });

  it('kadro yeniden baslatmada geri yuklenir; simulasyon/engelli alinmaz, kapasite uygulanir', () => {
    const a = engine({ capacity: 3, maxQueue: 10 });
    for (const id of ['1', '2', '3', '4', '5']) a.e.handle(chat(id, 'HALAY'));
    a.e.participants.setLeader('2', 1000);
    const saved = JSON.parse(JSON.stringify(a.e.exportRoster(10_000)));
    // Kayda simulasyon ve engellenmis kullanici karistir
    saved.chain.push({ ...saved.chain[0], userId: 'sim-1', source: 'simulation' }, { ...saved.chain[0], userId: 'blocked' });

    const b = engine({ capacity: 2, maxQueue: 10 });
    const r = b.e.restoreRoster(saved, 70_000);
    expect(r).toEqual({ chain: 2, queue: 3 });
    const snap = b.e.snapshot(70_000);
    expect(snap.chain.map((p) => p.userId)).toEqual(['2', '1']);
    expect(snap.leaderId).toBe('2');
    expect(snap.queue.map((q) => q.userId)).toEqual(['3', '4', '5']);
    // Kapali kalinan sure zamanlara eklenir (hemen "etkilesimsiz" sayilmasin)
    expect(snap.chain[0].lastActiveAt).toBe(saved.chain[0].lastActiveAt + 60_000);
  });

  it('bozuk ya da eski kadro kaydi geri yuklenmez, bozuk satirlar ayiklanir', () => {
    const { e } = engine();
    e.handle(chat('1', 'HALAY'));
    const r = JSON.parse(JSON.stringify(e.exportRoster(1_000)));
    expect(parseRoster(r, 1_000 + ROSTER_MAX_AGE_MS + 1)).toBeNull();
    expect(parseRoster({ ...r, v: 2 }, 2_000)).toBeNull();
    expect(parseRoster('çöp', 2_000)).toBeNull();
    const mixed = parseRoster({ ...r, chain: [...r.chain, { userId: 5 }, null] }, 2_000);
    expect(mixed?.chain.map((p) => p.userId)).toEqual(['1']);
  });

  const gift = (userId: string, giftName: string, diamondCount: number, delta = 1): ProcessedEvent => ({
    id: Math.random().toString(),
    source: 'test',
    ts: Date.now(),
    type: 'gift',
    user: { userId, uniqueId: `u${userId}`, nickname: `Kişi ${userId}` },
    giftId: `sim-${giftName}`,
    giftName,
    diamondCount,
    repeatCount: delta,
    repeatEnd: true,
    streakable: true,
    groupId: '',
    delta,
  });

  it('hediye siralamasi: jeton toplamina gore; esitse en son gonderen once; kadro kaydiyla geri gelir', () => {
    const { e } = engine();
    const t0 = Date.now();
    e.handle(gift('1', 'Rose', 1, 5), t0);
    e.handle(gift('2', 'Rose', 1, 3), t0 + 100);
    e.handle(gift('3', 'Rose', 1, 5), t0 + 200);
    let board = e.snapshot(t0 + 300).giftBoard!;
    expect(board.map((b) => b.userId)).toEqual(['3', '1', '2']);
    expect(board[0].coins).toBe(5);
    // 2 bir pahali hediyeyle zirveye cikar
    e.handle(gift('2', 'Lion', 100, 1), t0 + 400);
    board = e.snapshot(t0 + 500).giftBoard!;
    expect(board[0]).toMatchObject({ userId: '2', coins: 103 });
    // Esitlikte son gonderen once: 1 bir gul daha atarsa 3'un onune gecer (6 > 5)
    e.handle(gift('1', 'Rose', 1, 1), t0 + 600);
    expect(e.snapshot(t0 + 700).giftBoard!.map((b) => b.userId)).toEqual(['2', '1', '3']);
    // Kadro kaydiyla geri gelir
    const saved = JSON.parse(JSON.stringify(e.exportRoster(t0 + 800)));
    const b = engine();
    b.e.restoreRoster(saved, t0 + 900);
    expect(b.e.snapshot(t0 + 1000).giftBoard!.map((x) => x.userId)).toEqual(['2', '1', '3']);
    // Eski bicimli kayit (siralama yok): kadrodakilerin hediye toplamindan baslar
    const old = { ...saved };
    delete old.board;
    const c = engine();
    c.e.restoreRoster(old, t0 + 900);
    expect(c.e.snapshot(t0 + 1000).giftBoard![0].userId).toBe('2');
    e.resetGiftBoard();
    expect(e.snapshot().giftBoard).toEqual([]);
  });

  it('her yayinin kendi hediye siralamasi: yeni odada sifirlanir, ayni odaya yeniden baglanmada ve yeniden baslatmada korunur', () => {
    const { e } = engine();
    const t0 = Date.now();
    e.handle(gift('1', 'Rose', 1, 4), t0);
    // Oda henuz bilinmiyordu: mevcut siralama bu yayina ait sayilir
    expect(e.setLiveRoom('oda-A')).toBe(false);
    expect(e.snapshot().giftBoard!.length).toBe(1);
    // Ayni yayina yeniden baglanma: korunur
    expect(e.setLiveRoom('oda-A')).toBe(false);
    expect(e.snapshot().giftBoard!.length).toBe(1);
    // Yeniden baslatma: oda kayitla gelir, ayni odada korunur
    const saved = JSON.parse(JSON.stringify(e.exportRoster(t0 + 100)));
    const b = engine();
    b.e.restoreRoster(saved, t0 + 200);
    expect(b.e.setLiveRoom('oda-A')).toBe(false);
    expect(b.e.snapshot().giftBoard!.length).toBe(1);
    // Yeni yayin: sifirdan (katilimcilarin hediye degerleri de)
    expect(b.e.setLiveRoom('oda-B')).toBe(true);
    expect(b.e.snapshot().giftBoard).toEqual([]);
    expect(b.e.snapshot().chain.every((p) => p.giftValue === 0)).toBe(true);
    b.e.handle(gift('2', 'Rose', 1, 1), t0 + 300);
    expect(b.e.snapshot().giftBoard!.map((x) => x.userId)).toEqual(['2']);
  });

  it('TikTok uyumlu mod: hediye kural, efekt, katilim, oncelik ve son hediye uretmez; yalnizca panel olayi', () => {
    const { e, fx } = engine({ tiktokSafe: true, capacity: 2, rotation: { enabled: true, intervalSec: 10, batch: 1, minDanceSec: 0 } });
    const t0 = Date.now();
    e.handle(chat('1', 'HALAY'), t0);
    e.handle(chat('2', 'HALAY'), t0);
    // Halayda olmayan kisi pahali hediye gonderir: halaya girmez, halay basi olmaz, efekt baslamaz
    e.handle(gift('9', 'Lion', 500), t0 + 100);
    let s = e.snapshot(t0 + 200);
    expect(s.chain.map((p) => p.userId)).toEqual(['1', '2']);
    expect(s.effects).toEqual([]);
    expect(s.lastGift).toBeUndefined();
    expect(s.taki.ceyrek + s.taki.yarim + s.taki.tam + s.taki.bilezik).toBe(0);
    // Halaydaki kisinin hediyesi de avantaj saglamaz
    e.handle(gift('2', 'Lion', 500), t0 + 300);
    s = e.snapshot(t0 + 400);
    expect(s.chain.find((p) => p.userId === '2')!.giftValue).toBe(0);
    expect(fx.some((f) => f.kind === 'announce' && f.category === 'gift')).toBe(false);
    // Panel icin hediye olayi uretilir (yayin ekranina sunucu gondermez)
    expect(fx.filter((f) => f.kind === 'gift')).toHaveLength(2);
    expect(isGiftFx(fx.find((f) => f.kind === 'gift')!)).toBe(true);
    // Sirada bekleyen hediyeli kisi one gecmez; rotasyonda halay basi da cikabilir
    e.handle(chat('3', 'HALAY'), t0 + 500);
    e.handle(gift('3', 'Lion', 500), t0 + 600);
    e.handle(chat('4', 'HALAY'), t0 + 700);
    expect(e.snapshot(t0 + 800).queue.map((q) => q.userId)).toEqual(['3', '4']);
  });

  it('takı töreni: Finger Heart serisi kadar çeyrek altın sayılır ve efekt adet bilgisini taşır', () => {
    const { e, fx } = engine();
    e.handle(gift('5', 'Finger Heart', 5, 3));
    const snap = e.snapshot();
    expect(snap.taki).toEqual({ ceyrek: 3, yarim: 0, tam: 0, bilezik: 0 });
    const ef = fx.find((f) => f.kind === 'effect' && f.effect.action === 'taki');
    expect(ef && ef.kind === 'effect' && ef.effect.variant).toBe('ceyrek');
    expect(ef && ef.kind === 'effect' && ef.effect.count).toBe(3);
    // Kural otomatik katilim icerir: hediye gonderen halaya da katilir
    expect(snap.chain.some((p) => p.userId === '5')).toBe(true);
  });

  it('takı türü elle secilebilir; sifirlama takıları da temizler; kadro kaydiyla geri gelir', () => {
    const { e } = engine();
    expect(e.triggerManual('taki', 1000, { variant: 'bilezik' })).toBe('started');
    e.triggerManual('taki', 1000, { variant: 'tam' });
    expect(e.snapshot().taki).toEqual({ ceyrek: 0, yarim: 0, tam: 1, bilezik: 1 });
    const saved = JSON.parse(JSON.stringify(e.exportRoster(2000)));
    e.reset(3000);
    expect(e.snapshot().taki).toEqual({ ceyrek: 0, yarim: 0, tam: 0, bilezik: 0 });
    const b = engine().e;
    b.restoreRoster(saved, 4000);
    expect(b.snapshot().taki).toEqual({ ceyrek: 0, yarim: 0, tam: 1, bilezik: 1 });
  });

  it('duraklatildiginda katilim olmaz, devam edince olur', () => {
    const { e } = engine();
    e.setStatus('paused');
    e.handle(chat('1', 'HALAY'));
    expect(e.snapshot().chain).toHaveLength(0);
    e.setStatus('running');
    e.handle(chat('1', 'HALAY'));
    expect(e.snapshot().chain).toHaveLength(1);
  });
});
