import { describe, expect, it } from 'vitest';
import type { GiftLiveEvent } from '@halay/shared';
import { Deduplicator } from './dedup';
import { GiftStreakTracker } from './giftStreak';
import { EventPipeline, type ProcessedEvent } from './pipeline';

const user = { userId: '111', uniqueId: 'ahmet', nickname: 'Ahmet' };

function gift(partial: Partial<GiftLiveEvent>): GiftLiveEvent {
  return {
    id: Math.random().toString(36),
    source: 'test',
    ts: Date.now(),
    type: 'gift',
    user,
    giftId: 'rose',
    giftName: 'Rose',
    diamondCount: 1,
    repeatCount: 1,
    repeatEnd: false,
    streakable: true,
    groupId: 'g1',
    ...partial,
  };
}

describe('GiftStreakTracker', () => {
  it('streak hediyelerini iki kez saymaz (1,2,3,3-son => 3)', () => {
    const t = new GiftStreakTracker();
    const deltas = [
      t.process(gift({ repeatCount: 1 })).delta,
      t.process(gift({ repeatCount: 2 })).delta,
      t.process(gift({ repeatCount: 3 })).delta,
      t.process(gift({ repeatCount: 3, repeatEnd: true })).delta,
    ];
    expect(deltas).toEqual([1, 1, 1, 0]);
    expect(deltas.reduce((a, b) => a + b)).toBe(3);
  });

  it('tek gonderilen streak hediyesi (1, 1-son) => 1', () => {
    const t = new GiftStreakTracker();
    expect(t.process(gift({ repeatCount: 1 })).delta).toBe(1);
    expect(t.process(gift({ repeatCount: 1, repeatEnd: true })).delta).toBe(0);
  });

  it('sira disi ve atlamali olaylari dogru isler', () => {
    const t = new GiftStreakTracker();
    expect(t.process(gift({ repeatCount: 5 })).delta).toBe(5); // ortadan baglanildi
    expect(t.process(gift({ repeatCount: 4 })).delta).toBe(0); // gec gelen eski olay
    expect(t.process(gift({ repeatCount: 9, repeatEnd: true })).delta).toBe(4);
  });

  it('streak olmayan hediyede repeatCount adet sayilir', () => {
    const t = new GiftStreakTracker();
    expect(t.process(gift({ streakable: false, repeatCount: 3, repeatEnd: true })).delta).toBe(3);
  });

  it('farkli groupId ayri streak sayilir', () => {
    const t = new GiftStreakTracker();
    t.process(gift({ repeatCount: 3, groupId: 'a' }));
    expect(t.process(gift({ repeatCount: 2, groupId: 'b' })).delta).toBe(2);
  });
});

describe('Deduplicator', () => {
  it('ayni anahtari ikinci kez reddeder', () => {
    const d = new Deduplicator();
    expect(d.check('x', 1000)).toBe(true);
    expect(d.check('x', 2000)).toBe(false);
    expect(d.check('y', 2000)).toBe(true);
  });

  it('boyut sinirini asmaz', () => {
    const d = new Deduplicator(60_000, 1000);
    for (let i = 0; i < 5000; i++) d.check(`k${i}`, 1000);
    expect(d.size).toBeLessThanOrEqual(1000);
  });
});

describe('EventPipeline', () => {
  const chat = (id: string, text = 'HALAY', u = user) => ({ id, source: 'test', ts: Date.now(), type: 'chat', user: u, text });

  it('gecersiz veriyi reddeder, cokmeye neden olmaz', () => {
    const got: ProcessedEvent[] = [];
    const p = new EventPipeline((e) => got.push(e));
    expect(p.ingest(null)).toBe('invalid');
    expect(p.ingest({ type: 'gift' })).toBe('invalid');
    expect(p.ingest('çöp')).toBe('invalid');
    expect(p.ingest({ ...chat('a'), user: { userId: '' } })).toBe('invalid');
    p.drain();
    expect(got).toHaveLength(0);
    expect(p.stats().invalid).toBe(4);
  });

  it('ayni olayi bir kez isler', () => {
    const got: ProcessedEvent[] = [];
    const p = new EventPipeline((e) => got.push(e));
    p.ingest(chat('m1'));
    p.ingest(chat('m1'));
    p.drain();
    expect(got).toHaveLength(1);
    expect(p.stats().duplicates).toBe(1);
  });

  it('hediyeleri begeni ve yorumlardan once isler', () => {
    const got: string[] = [];
    const p = new EventPipeline((e) => got.push(e.type));
    p.ingest({ id: 'l1', source: 'test', ts: Date.now(), type: 'like', user, likeCount: 3 });
    p.ingest(chat('c1'));
    p.ingest({ ...gift({ streakable: false, repeatEnd: true }), id: 'g1' });
    p.drain();
    expect(got).toEqual(['gift', 'chat', 'like']);
  });

  it('ayni kullanicinin begenilerini birlestirir', () => {
    const got: ProcessedEvent[] = [];
    const p = new EventPipeline((e) => got.push(e));
    for (let i = 0; i < 10; i++) p.ingest({ id: `l${i}`, source: 'test', ts: Date.now(), type: 'like', user, likeCount: 2 });
    p.drain();
    expect(got).toHaveLength(1);
    expect((got[0] as any).likeCount).toBe(20);
  });

  it('kuyruk tasinca dusuk oncelikli olaylari atar, hediyeleri korur', () => {
    const got: ProcessedEvent[] = [];
    const p = new EventPipeline((e) => got.push(e), { maxQueue: 50 });
    for (let i = 0; i < 200; i++) {
      p.ingest({ id: `m${i}`, source: 'test', ts: Date.now(), type: 'member', user: { ...user, userId: `u${i}` } });
    }
    for (let i = 0; i < 20; i++) p.ingest({ ...gift({ streakable: false, repeatEnd: true }), id: `gg${i}` });
    expect(p.queueLength()).toBeLessThanOrEqual(50);
    p.drain(1000);
    expect(got.filter((e) => e.type === 'gift')).toHaveLength(20);
    expect(p.stats().dropped).toBeGreaterThan(0);
  });

  it('isleyici hata atsa da hat calismaya devam eder', () => {
    let n = 0;
    const p = new EventPipeline(
      () => {
        n++;
        if (n === 1) throw new Error('boom');
      },
      {},
      () => {},
    );
    p.ingest(chat('e1'));
    p.ingest(chat('e2'));
    p.drain();
    expect(n).toBe(2);
    expect(p.stats().processed).toBe(1);
  });
});
