import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type FxEvent, type LiveUser, type Settings } from '@halay/shared';
import type { ProcessedEvent } from '../pipeline/pipeline';
import { HalatEngine } from './halatEngine';

function setup(over: Partial<Settings['halat']> = {}) {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.game.tiktokSafe = false;
  s.mode = 'halat';
  s.halat = { ...s.halat, ...over };
  const fx: FxEvent[] = [];
  const e = new HalatEngine({
    settings: () => s,
    isBlocked: (id) => id === 'blocked',
    nameFor: (u: LiveUser) => u.nickname,
    avatarUrl: () => undefined,
    random: () => 0.3,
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

/** dt adimlariyla zamani ilerletir */
function run(e: HalatEngine, from: number, ms: number, step = 200): number {
  let t = from;
  for (; t < from + ms; t += step) e.tick(t);
  return t;
}

describe('HalatEngine', () => {
  it('takim anahtar kelimeleri: Turkce harf ve buyuk/kucuk harf farki onemsiz, kisa anahtar tam eslesmeli', () => {
    const { e } = setup();
    expect(e.teamForText('kırmızı')).toBe('red');
    expect(e.teamForText('KIRMIZI takım!')).toBe('red');
    expect(e.teamForText('mavi')).toBe('blue');
    expect(e.teamForText('Mavİ')).toBe('blue');
    expect(e.teamForText('MAVİLER')).toBe('blue');
    expect(e.teamForText('1')).toBe('red');
    expect(e.teamForText('2')).toBe('blue');
    expect(e.teamForText('12')).toBeNull();
    expect(e.teamForText('selam')).toBeNull();
  });

  it('ilk katilimla tur baslar; ayni kisi ikinci kez eklenmez; engelli katilamaz', () => {
    const { e } = setup();
    expect(e.snapshot(0).status).toBe('waiting');
    e.handle(chat('1', 'KIRMIZI'), 1000);
    e.handle(chat('1', 'kırmızı'), 1100);
    e.handle(chat('2', 'MAVİ'), 1200);
    e.handle(chat('blocked', 'MAVİ'), 1300);
    const s = e.snapshot(1300);
    expect(s.status).toBe('running');
    expect(s.teams.red.count).toBe(1);
    expect(s.teams.blue.count).toBe(1);
    expect(s.endsAt).toBe(1000 + 180_000);
  });

  it('takim degistirme bekleme suresine tabidir', () => {
    const { e } = setup();
    e.handle(chat('1', 'KIRMIZI'), 0);
    e.handle(chat('1', 'MAVİ'), 5_000);
    expect(e.snapshot(5_000).teams.red.count).toBe(1);
    e.handle(chat('1', 'MAVİ'), 25_000);
    expect(e.snapshot(25_000).teams.blue.count).toBe(1);
    expect(e.snapshot(25_000).teams.red.count).toBe(0);
  });

  it('takimsiz hediye gonderen az kisili takima yazilir ve guc kazandirir', () => {
    const { e } = setup();
    e.handle(chat('1', 'KIRMIZI'), 0);
    e.handle(chat('2', 'KIRMIZI'), 10);
    e.handle(gift('3', 10), 20);
    const s = e.snapshot(20);
    expect(s.teams.blue.count).toBe(1);
    expect(s.teams.blue.power).toBe(10 * DEFAULT_SETTINGS.halat.coinPower);
    expect(s.lastGift?.team).toBe('blue');
  });

  it('guclu takim bayragi kendine ceker ve cizgiye ulasinca turu kazanir', () => {
    const { e, fx } = setup({ pullSec: 10 });
    e.handle(chat('r', 'KIRMIZI'), 0);
    e.handle(chat('b', 'MAVİ'), 0);
    e.tick(0);
    let t = 0;
    // Mavi surekli begeni gonderir, kirmizi sessiz
    while (e.snapshot(t).status === 'running' && t < 120_000) {
      e.handle(like('b', 15), t);
      t = run(e, t, 1000);
    }
    const s = e.snapshot(t);
    expect(s.status).toBe('won');
    expect(s.winner).toBe('blue');
    expect(s.teams.blue.score).toBe(1);
    expect(s.rope).toBeGreaterThanOrEqual(1);
    expect(fx.some((f) => f.kind === 'halat' && f.event === 'round_end' && f.team === 'blue')).toBe(true);
    expect(fx.some((f) => f.kind === 'halat' && f.event === 'lead' && f.team === 'blue')).toBe(true);
  });

  it('esit cekiste bayrak ortada kalir; sure bitince berabere', () => {
    const { e } = setup({ roundSec: 20 });
    e.handle(chat('r', 'KIRMIZI'), 0);
    e.handle(chat('b', 'MAVİ'), 0);
    e.tick(0);
    let t = 0;
    while (t < 21_000) {
      e.handle(like('r', 5), t);
      e.handle(like('b', 5), t);
      t = run(e, t, 1000);
    }
    const s = e.snapshot(t);
    expect(s.status).toBe('won');
    expect(s.winner).toBeNull();
    expect(s.teams.red.score + s.teams.blue.score).toBe(0);
  });

  it('buyuk hediye bayragi aninda kaydirir', () => {
    const { e, fx } = setup();
    e.handle(chat('r', 'KIRMIZI'), 0);
    e.handle(gift('r', 300), 10);
    expect(e.snapshot(10).rope).toBeLessThan(-0.15);
    expect(fx.some((f) => f.kind === 'halat' && f.event === 'surge' && f.team === 'red')).toBe(true);
  });

  it('mola sonrasi yeni tur otomatik baslar, skor korunur, bayrak ortalanir', () => {
    const { e } = setup({ pullSec: 5, breakSec: 5 });
    e.handle(chat('b', 'MAVİ'), 0);
    e.tick(0);
    let t = 0;
    while (e.snapshot(t).status === 'running' && t < 60_000) {
      e.handle(like('b', 15), t);
      t = run(e, t, 1000);
    }
    expect(e.snapshot(t).status).toBe('won');
    t = run(e, t, 6000);
    const s = e.snapshot(t);
    expect(s.status).toBe('running');
    expect(s.round).toBe(2);
    expect(s.rope).toBe(0);
    expect(s.teams.blue.score).toBe(1);
  });

  it('yorum gucu kisi basina bekleme suresiyle sinirli', () => {
    const { e } = setup();
    e.handle(chat('1', 'KIRMIZI'), 0);
    for (let i = 0; i < 10; i++) e.handle(chat('1', 'hadi'), 3000 + i * 100);
    expect(e.snapshot(4000).teams.red.power).toBe(DEFAULT_SETTINGS.halat.commentPower);
  });

  it('kalici kayit: takimlar ve skor geri yuklenir, eski kayit yok sayilir', () => {
    const { e } = setup();
    e.handle(chat('1', 'KIRMIZI'), 0);
    e.handle(chat('2', 'MAVİ'), 0);
    const saved = JSON.parse(JSON.stringify(e.exportState(1000)));
    const { e: e2 } = setup();
    expect(e2.restoreState(saved, 2000)).toBe(2);
    const s = e2.snapshot(2000);
    expect(s.teams.red.count).toBe(1);
    expect(s.status).toBe('running');
    const { e: e3 } = setup();
    expect(e3.restoreState(saved, 1000 + 31 * 60_000)).toBe(0);
    expect(e3.restoreState({ savedAt: 'x', members: 5 }, 0)).toBe(0);
  });

  it('TikTok uyumlu mod: hediye takima guc vermez, ipi kaydirmaz, kimseyi takima yazmaz', () => {
    const { e, s } = setup();
    s.game.tiktokSafe = true;
    e.handle(chat('1', 'KIRMIZI'), 0);
    e.handle(chat('2', 'MAVİ'), 0);
    e.handle(gift('2', 5000), 100);
    e.handle(gift('9', 5000), 100);
    const snap = e.snapshot(200);
    expect(snap.teams.blue.power).toBe(0);
    expect(snap.rope).toBe(0);
    expect(snap.teams.red.count + snap.teams.blue.count).toBe(2);
  });

  it('mod kapaliyken gecen sure turu bitirmez', () => {
    const { e } = setup({ roundSec: 30 });
    e.handle(chat('1', 'KIRMIZI'), 0);
    e.tick(0);
    e.tick(200);
    // 10 dakika tick yok (halay modunda)
    e.tick(600_200);
    expect(e.snapshot(600_200).status).toBe('running');
  });

  it('bilek guresi: masadaki guresci tur basinda en cok katki veren, tur boyunca degismez; spiker bilek cumleleri', () => {
    const { e, fx, s } = setup({ roundSec: 30, breakSec: 3 });
    s.mode = 'bilek';
    s.announcer = { ...s.announcer, enabled: true, minGapSec: 0 };
    e.handle(chat('1', 'KIRMIZI'), 0);
    e.handle(chat('2', 'KIRMIZI'), 100);
    e.handle(chat('3', 'MAVİ'), 200);
    let snap = e.snapshot(300);
    // Ilk tur: henuz kimsenin katkisi yok, en eski uye
    expect(snap.teams.red.captain).toBe('1');
    expect(snap.teams.blue.captain).toBe('3');
    // Tur icinde 2 cok guc verir ama guresci degismez
    e.handle(like('2', 200), 1000);
    run(e, 300, 2000);
    expect(e.snapshot(2300).teams.red.captain).toBe('1');
    // Sonraki turda en cok toplam katki veren masaya gecer
    e.newRound(3000);
    expect(e.snapshot(3000).teams.red.captain).toBe('2');
    // Guresci ayrilirsa takimdan yenisi
    e.removeMember('2');
    e.tick(3200);
    expect(e.snapshot(3200).teams.red.captain).toBe('1');
    const texts = fx.filter((f) => f.kind === 'announce').map((f) => (f as { text: string }).text).join(' | ');
    expect(texts).not.toMatch(/ipe|İp |bayrak/i);
  });
});

