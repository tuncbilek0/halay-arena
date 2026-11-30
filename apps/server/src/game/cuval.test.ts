import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type FxEvent, type LiveUser, type Settings } from '@halay/shared';
import type { ProcessedEvent } from '../pipeline/pipeline';
import { CUVAL_COUNTDOWN_MS, CuvalEngine } from './cuvalEngine';

function setup(over: Partial<Settings['cuval']> = {}) {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.game.tiktokSafe = false;
  s.mode = 'cuval';
  s.cuval = { ...s.cuval, ...over };
  const fx: FxEvent[] = [];
  const e = new CuvalEngine({
    settings: () => s,
    isBlocked: (id) => id === 'blocked',
    nameFor: (u: LiveUser) => u.nickname,
    avatarUrl: () => undefined,
    random: () => 0.5,
  });
  e.on('fx', (f) => fx.push(f));
  return { e, fx, s };
}

const user = (id: string) => ({ userId: id, uniqueId: `u${id}`, nickname: `Kişi ${id}` });
const base = (id: string) => ({ id: Math.random().toString(), source: 'test' as const, ts: 0, user: user(id) });
const chat = (id: string, text: string): ProcessedEvent => ({ ...base(id), type: 'chat', text });
const like = (id: string, n: number): ProcessedEvent => ({ ...base(id), type: 'like', likeCount: n });
const gift = (id: string, coins: number, delta = 1): ProcessedEvent => ({
  ...base(id),
  type: 'gift',
  giftId: 'g',
  giftName: 'Gül',
  diamondCount: coins,
  repeatCount: delta,
  repeatEnd: true,
  streakable: false,
  groupId: '',
  delta,
});

function run(e: CuvalEngine, from: number, ms: number, step = 200, each?: (t: number) => void): number {
  let t = from;
  for (; t < from + ms; t += step) {
    each?.(t);
    e.tick(t);
  }
  return t;
}

/** Yaris bitene kadar (en fazla ms) ilerletir */
function runUntilFinished(e: CuvalEngine, from: number, ms: number, each?: (t: number) => void): number {
  let t = from;
  for (; t < from + ms; t += 200) {
    each?.(t);
    e.tick(t);
    if (e.snapshot(t).status === 'finished') return t;
  }
  return t;
}

/** Lobi + geri sayimi gecip yarisin basladigi ani dondurur */
function toRace(e: CuvalEngine, from: number): number {
  const s = e.snapshot(from);
  const t = run(e, from, s.endsAt - from + 1);
  return run(e, t, CUVAL_COUNTDOWN_MS + 201);
}

describe('CuvalEngine', () => {
  it('katilim kelimesi: Turkce harf ve buyuk/kucuk harf farki onemsiz, sohbet icindeki kelime sayilmaz', () => {
    const { e } = setup();
    expect(e.isJoinText('yarış')).toBe(true);
    expect(e.isJoinText('YARIS!')).toBe(true);
    expect(e.isJoinText('Çuval')).toBe(true);
    expect(e.isJoinText('yarış kadın')).toBe(true);
    expect(e.isJoinText('bu yarış güzel')).toBe(false);
    expect(e.isJoinText('selam')).toBe(false);
  });

  it('ilk katilimla lobi acilir, koyluler bos kulvarlari doldurur, gercek yarisci ortadaki kulvara girer', () => {
    const { e, fx } = setup({ lanes: 6, minRunners: 4 });
    e.handle(chat('1', 'YARIŞ'), 1000);
    e.handle(chat('blocked', 'YARIŞ'), 1000);
    const s = e.snapshot(1000);
    expect(s.status).toBe('lobby');
    expect(s.runners).toHaveLength(4);
    expect(s.runners.filter((r) => r.bot)).toHaveLength(3);
    const me = s.runners.find((r) => r.userId === '1')!;
    expect([2, 3]).toContain(me.lane);
    expect(fx.some((f) => f.kind === 'cuval' && f.event === 'join' && f.userId === '1')).toBe(true);
    // Ikinci kisi bir koylunun yerini alir; toplam yine 4
    e.handle(chat('2', 'yarış'), 1100);
    const s2 = e.snapshot(1100);
    expect(s2.runners).toHaveLength(4);
    expect(s2.runners.filter((r) => !r.bot).map((r) => r.userId).sort()).toEqual(['1', '2']);
    expect(new Set(s2.runners.map((r) => r.lane)).size).toBe(4);
  });

  it('koylu kapaliyken yalnizca gercek yariscilar; kulvarlar dolunca lobi kisalir, fazlasi siraya girer', () => {
    const { e, fx } = setup({ lanes: 3, bots: false, lobbySec: 30 });
    for (const id of ['1', '2', '3']) e.handle(chat(id, 'YARIŞ'), 1000);
    const s = e.snapshot(1000);
    expect(s.runners).toHaveLength(3);
    expect(s.endsAt).toBeLessThanOrEqual(4000);
    e.handle(chat('4', 'YARIŞ'), 1200);
    expect(e.snapshot(1200).runners.map((r) => r.userId)).not.toContain('4');
    expect(e.snapshot(1200).waiting).toBe(1);
    expect(fx.some((f) => f.kind === 'cuval' && f.event === 'queued' && f.userId === '4')).toBe(true);
  });

  it('geri sayim, yaris ve destek: begenen yarisci desteksiz rakibini gecer ve kazanir', () => {
    const { e, fx } = setup({ bots: false, trackM: 20, maxRaceSec: 120 });
    e.handle(chat('1', 'YARIŞ'), 0);
    e.handle(chat('2', 'YARIŞ'), 0);
    let t = run(e, 0, e.snapshot(0).endsAt + 1);
    expect(e.snapshot(t).status).toBe('countdown');
    t = run(e, t, CUVAL_COUNTDOWN_MS + 201);
    expect(e.snapshot(t).status).toBe('running');
    expect(fx.some((f) => f.kind === 'cuval' && f.event === 'start')).toBe(true);
    // Lobide verilen destek sayilmaz, yaris surerken sayilir
    t = runUntilFinished(e, t, 40_000, (now) => {
      if (now % 1000 === 0) e.handle(like('1', 10), now);
    });
    const s = e.snapshot(t);
    expect(s.status).toBe('finished');
    expect(s.podium[0].userId).toBe('1');
    expect(s.podium[0].place).toBe(1);
    expect(s.podium[0].timeMs).toBeGreaterThan(0);
    expect(s.champions[0]).toMatchObject({ userId: '1', wins: 1 });
    const finish = fx.filter((f) => f.kind === 'cuval' && f.event === 'finish');
    expect(finish[0]).toMatchObject({ userId: '1', place: 1 });
  });

  it('kimse bitiremezse sure sonunda en ondeki kazanir', () => {
    const { e } = setup({ bots: false, trackM: 80, maxRaceSec: 20, baseSpeed: 0.2 });
    e.handle(chat('1', 'YARIŞ'), 0);
    e.handle(chat('2', 'YARIŞ'), 0);
    let t = toRace(e, 0);
    e.handle(like('2', 20), t);
    t = run(e, t, 21_000);
    const s = e.snapshot(t);
    expect(s.status).toBe('finished');
    expect(s.podium.map((r) => r.userId)).toEqual(['2', '1']);
    expect(s.podium[0].timeMs).toBeUndefined();
  });

  it('buyuk hediye turbo verir ve ust hizi gecici olarak arttirir', () => {
    const { e, fx, s: st } = setup({ bots: false, trackM: 80, maxRaceSec: 120 });
    e.handle(chat('1', 'YARIŞ'), 0);
    let t = toRace(e, 0);
    e.handle(gift('1', 199), t);
    expect(fx.some((f) => f.kind === 'cuval' && f.event === 'turbo' && f.userId === '1')).toBe(true);
    t = run(e, t, 1000);
    const r = e.snapshot(t).runners[0];
    expect(r.speed).toBeGreaterThan(st.cuval.maxSpeed * 1.05);
    expect(r.turbo).toBe(1);
  });

  it('yarista olmayanin hediyesi onu siradaki yarista one alir; yaris bitince yeni lobi ve sira', () => {
    const { e } = setup({ lanes: 2, bots: false, trackM: 15, maxRaceSec: 30, breakSec: 5 });
    e.handle(chat('1', 'YARIŞ'), 0);
    e.handle(chat('2', 'YARIŞ'), 0);
    let t = toRace(e, 0);
    e.handle(chat('3', 'YARIŞ'), t);
    e.handle(chat('4', 'YARIŞ'), t + 10);
    e.handle(gift('4', 1), t + 20);
    t = run(e, t, 31_000);
    expect(e.snapshot(t).status).toBe('finished');
    t = run(e, t, 5200);
    const s = e.snapshot(t);
    expect(s.status).toBe('lobby');
    expect(s.race).toBe(2);
    // Hediye gonderen 4 ve hic kosmamis 3 once girer
    expect(s.runners.map((r) => r.userId).sort()).toEqual(['3', '4']);
  });

  it('koylu kazanirsa sampiyonlara yazilmaz; sampiyonlar kayittan geri gelir', () => {
    const { e } = setup({ lanes: 2, minRunners: 2, botSpeed: 3, trackM: 15, maxRaceSec: 60 });
    e.handle(chat('1', 'YARIŞ'), 0);
    let t = toRace(e, 0);
    t = runUntilFinished(e, t, 40_000);
    const s = e.snapshot(t);
    expect(s.podium[0].bot).toBe(true);
    expect(s.champions).toHaveLength(0);

    const a = setup({ bots: false, trackM: 15 });
    a.e.handle(chat('9', 'YARIŞ'), 0);
    let t2 = toRace(a.e, 0);
    a.e.handle(gift('9', 100), t2);
    t2 = runUntilFinished(a.e, t2, 30_000);
    expect(a.e.snapshot(t2).champions[0]).toMatchObject({ userId: '9', wins: 1 });
    const saved = JSON.parse(JSON.stringify(a.e.exportState(t2)));
    const b = setup();
    expect(b.e.restoreState(saved, t2 + 1000)).toBe(1);
    expect(b.e.snapshot(t2 + 1000).champions[0]).toMatchObject({ userId: '9', wins: 1 });
    expect(b.e.restoreState({ ...saved, savedAt: t2 - 7 * 3600_000 }, t2)).toBe(0);
    expect(b.e.restoreState('bozuk', t2)).toBe(0);
  });

  it('TikTok uyumlu mod: hediye hiz, turbo ya da yarisa giris saglamaz', () => {
    const { e, fx, s: st } = setup({ bots: false, trackM: 80, maxRaceSec: 120 });
    st.game.tiktokSafe = true;
    e.handle(chat('1', 'YARIŞ'), 0);
    let t = toRace(e, 0);
    e.handle(gift('1', 999), t);
    e.handle(gift('7', 999), t);
    t = run(e, t, 1000);
    const r = e.snapshot(t).runners[0];
    expect(r.speed).toBeLessThanOrEqual(st.cuval.baseSpeed + 1e-6);
    expect(r.turbo).toBe(0);
    expect(e.snapshot(t).waiting).toBe(0);
    expect(fx.some((f) => f.kind === 'cuval' && (f.event === 'gift' || f.event === 'turbo'))).toBe(false);
  });

  it('mod kapaliyken gecen sure yarisi bitirmez', () => {
    const { e } = setup({ bots: false, maxRaceSec: 30 });
    e.handle(chat('1', 'YARIŞ'), 0);
    let t = toRace(e, 0);
    t = run(e, t, 5000);
    // 10 dakika tick gelmedi (baska moddaydik)
    e.tick(t + 600_000);
    expect(e.snapshot(t + 600_000).status).toBe('running');
  });
});
