import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial, Vector3 } from 'three';
import { appearanceFromSeed } from './characters/appearance';
import { Character } from './characters/Character';
import { FootState } from './dance/feet';
import { Formation } from './dance/formation';
import { CenterPicker } from './dance/ankara';
import { ANKARA_STYLE, DANCE_STYLES, ankaraPose } from './dance/styles';
import { BeatClock } from './clock';
import { PlaylistPicker, beatAt } from '../audio/playlist';
import { RAMY_WALK_BETWEEN, RAMY_WALK_IN, ramyProgress, ramyTotalSec } from '@halay/shared';

describe('Karakter ve IK', () => {
  const ch = new Character(12345, 'dancer', new MeshStandardMaterial());

  it('makul poligon sayisinda tek parca deri agirlikli mesh uretir', () => {
    const tris = ch.mesh.geometry.index!.count / 3;
    expect(tris).toBeGreaterThan(2500);
    expect(tris).toBeLessThan(9000);
    expect(ch.bones).toHaveLength(21);
    // Her vertex'in agirliklari toplami 1 olmali
    const w = ch.mesh.geometry.getAttribute('skinWeight');
    for (let i = 0; i < w.count; i += 37) {
      const sum = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i);
      expect(sum).toBeCloseTo(1, 3);
    }
  });

  it('iki kemikli IK eli ulasilabilir hedefe 1 cm hassasiyetle goturur', () => {
    ch.resetPose();
    ch.root.position.set(1, 0, -2);
    ch.root.rotation.set(0, 0.7, 0);
    ch.updateWorld();
    const shoulder = ch.worldPos('R_UpperArm', new Vector3());
    const target = shoulder.clone().add(new Vector3(0.25, -0.2, 0.25));
    ch.solveArm('R', target, new Vector3(0, -1, 0));
    const hand = ch.worldPos('R_Hand', new Vector3());
    expect(hand.distanceTo(target)).toBeLessThan(0.01);
  });

  it('bacak IK diz bukerek ayak bilegini hedefe indirir', () => {
    ch.resetPose();
    ch.root.position.set(0, 0, 0);
    ch.root.rotation.set(0, 0, 0);
    ch.setHips(0, ch.restHipY * ch.ap.scale - 0.15, 0); // comelme
    ch.updateWorld();
    const target = new Vector3(0.08, 0.085 * ch.ap.scale, 0.05);
    ch.solveLeg('L', target, new Vector3(0, 0, 1));
    const ankle = ch.worldPos('L_Foot', new Vector3());
    expect(ankle.distanceTo(target)).toBeLessThan(0.01);
    const knee = ch.worldPos('L_LowerLeg', new Vector3());
    expect(knee.z).toBeGreaterThan(0.02); // diz one bukuldu
  });

  it('ulasilamayan hedefte kol gerilir ama bozulmaz (NaN yok)', () => {
    ch.resetPose();
    ch.updateWorld();
    ch.solveArm('L', new Vector3(10, 10, 10), new Vector3(0, -1, 0));
    const hand = ch.worldPos('L_Hand', new Vector3());
    expect(Number.isFinite(hand.x + hand.y + hand.z)).toBe(true);
  });
});

describe('Ayak planlayici', () => {
  it('yerde duran ayak kaymaz, adim sonunda hedefe basar', () => {
    const f = new FootState();
    f.place(new Vector3(1, 0, 1));
    for (let t = 0; t < 1; t += 0.1) {
      f.update(t);
      expect(f.current.distanceTo(new Vector3(1, 0, 1))).toBeLessThan(1e-6);
    }
    f.begin(1, 0.4, new Vector3(1.3, 0, 1), 0.1, 0, new Vector3(0, 0, 1), false);
    f.update(1.2);
    expect(f.current.y).toBeGreaterThan(0.05); // havada
    f.update(1.5);
    expect(f.current.distanceTo(new Vector3(1.3, 0, 1))).toBeLessThan(1e-6);
    expect(f.justLanded).toBe(true);
  });
});

describe('Dizilim ve halay turleri', () => {
  it('hat uzayindan dunyaya ve geri donusum tutarli', () => {
    const fm = new Formation();
    fm.update(30, 20, 0.6, 'arc', 0, true);
    const p = fm.point(1.2, 0.3, new Vector3());
    const l = fm.toLine(p);
    expect(l.s).toBeCloseTo(1.2, 4);
    expect(l.n).toBeCloseTo(0.3, 4);
    // Lider (sira 0) izleyicinin solunda
    expect(fm.point(fm.slotS(0), 0, new Vector3()).x).toBeLessThan(0);
  });

  it('kalabalikta cok sirali yay: komsular el uzanimi icinde, arka sira aynali', () => {
    for (const portrait of [true, false]) {
      const fm = new Formation();
      const n = 120;
      fm.update(60, n, 0.62, 'arc', 0, portrait);
      fm.spacing = 0.62;
      fm.update(60, n, 0.62, 'arc', 0, portrait);
      expect(fm.rows.length).toBeGreaterThanOrEqual(2);
      let mirroredSeen = false;
      const a = new Vector3();
      const b = new Vector3();
      for (let k = 1; k < n; k++) {
        fm.point(fm.slotS(k - 1), 0, a);
        fm.point(fm.slotS(k), 0, b);
        // omuzlar arasi ~0.4 m daha kisa; el uzanimi ~1.0 m
        expect(a.distanceTo(b)).toBeLessThan(1.25);
        if (fm.mirrored(fm.slotS(k))) mirroredSeen = true;
        // tum dansçilar kameraya (+Z yonune) bakmaya yakin olmali: on yarim kure
        const f = fm.forward(fm.slotS(k), new Vector3());
        expect(f.z).toBeGreaterThan(-0.95);
        // hat uzayi donusumu tutarli
        const l = fm.toLine(b);
        expect(Math.abs(l.n)).toBeLessThan(0.05);
      }
      expect(mirroredSeen).toBe(true);
      expect(fm.mirrored(fm.slotS(0))).toBe(false);
    }
  });

  it('halka (tam daire) kapanir: son kisi ile halay basi arasinda yalnizca kucuk aciklik kalir', () => {
    for (const n of [12, 30, 40]) {
      const fm = new Formation();
      fm.centerFigures = false;
      const sp = 0.8;
      fm.spacing = sp;
      for (let i = 0; i < 20; i++) fm.update(1, n, sp, 'circle', 0, true);
      const first = fm.point(fm.slotS(0), 0, new Vector3());
      const last = fm.point(fm.slotS(n - 1), 0, new Vector3());
      // Bas ile son birbirine komsu kadar yakin (cember kapali), ama ust uste degil
      expect(first.distanceTo(last)).toBeLessThan(1.3);
      expect(first.distanceTo(last)).toBeGreaterThan(0.5);
      // Komsular el uzanimi icinde, herkes merkezden ayni uzaklikta
      const a = new Vector3();
      const b = new Vector3();
      for (let k = 1; k < n; k++) {
        fm.point(fm.slotS(k - 1), 0, a);
        fm.point(fm.slotS(k), 0, b);
        expect(a.distanceTo(b)).toBeLessThan(1.0);
        expect(Math.abs(b.length() - fm.R)).toBeLessThan(0.01);
      }
    }
  });

  it('ortada davul-zurna/gelin-damat varken: az kiside acik yay (aciklik kameraya), kalabalikta kapali halka', () => {
    const sp = 0.8;
    const make = (n: number) => {
      const fm = new Formation();
      fm.centerFigures = true;
      fm.spacing = sp;
      for (let i = 0; i < 30; i++) fm.update(1, n, sp, 'circle', 0.5, true);
      return fm;
    };
    // 10 kisi: ortadakilere yer kalacak yaricap, yay arkada ortali, on (kamera, +Z) bos
    const open = make(10);
    expect(open.closed).toBe(false);
    expect(open.R).toBeGreaterThan(2.5);
    const zs: number[] = [];
    const xs: number[] = [];
    for (let k = 0; k < 10; k++) {
      const p = open.point(open.slotS(k), 0, new Vector3());
      zs.push(p.z);
      xs.push(p.x);
      expect(p.length()).toBeGreaterThan(2.5); // ortadakilere carpmaz
    }
    expect(Math.max(...zs)).toBeLessThan(open.R * 0.6); // on taraf acik
    expect(Math.abs(xs.reduce((a, b) => a + b, 0) / xs.length)).toBeLessThan(0.15); // yay ortali
    // 40 kisi: halka kapanir
    const full = make(40);
    expect(full.closed).toBe(true);
    const a = full.point(full.slotS(0), 0, new Vector3());
    const b = full.point(full.slotS(39), 0, new Vector3());
    expect(a.distanceTo(b)).toBeLessThan(1.3);
  });

  it('yerinde (place) desenlerde her ayagin net yer degistirmesi sifir', () => {
    for (const st of Object.values(DANCE_STYLES)) {
      for (const foot of ['L', 'R'] as const) {
        const steps = st.place.steps.filter((s) => s.foot === foot && s.ox !== undefined);
        if (steps.length === 0) continue;
        expect(steps[steps.length - 1].ox).toBe(0);
      }
    }
  });

  it('vurus saati BPM degisiminde sicramaz', () => {
    let t = 0;
    const c = new BeatClock();
    c.setSource(() => t);
    c.setBpm(120);
    t = 10;
    const before = c.beat();
    c.setBpm(150);
    expect(c.beat()).toBeCloseTo(before, 6);
    t = 11;
    expect(c.beat() - before).toBeCloseTo(2.5, 6);
  });
});

describe('Ankara havasi', () => {
  const chain = (...ids: string[]) => ids.map((userId) => ({ userId }));
  const opt = { rotateSec: 25, giftSec: 20 };

  it('ilk kisi siranin basi; ikinci kisi sirayla doner, gercek katilimci varken koylu ortaya cikmaz', () => {
    const p = new CenterPicker();
    const c = chain('a', 'b', 'npc-0', 'c');
    expect(p.pick(c, 0, opt, new Map(), null)).toEqual({ a: 'a', b: 'b' });
    expect(p.pick(c, 10, opt, new Map(), null).b).toBe('b');
    expect(p.pick(c, 26, opt, new Map(), null).b).toBe('c');
    expect(p.pick(c, 52, opt, new Map(), null).b).toBe('b');
    // Yalnizca koylu varsa koylu oynar; kimse yoksa ikinci yer bos
    expect(new CenterPicker().pick(chain('a', 'npc-0', 'npc-1'), 0, opt, new Map(), null).b).toBe('npc-0');
    expect(new CenterPicker().pick(chain('a'), 0, opt, new Map(), null)).toEqual({ a: 'a', b: null });
    expect(new CenterPicker().pick([], 0, opt, new Map(), null)).toEqual({ a: null, b: null });
  });

  it('hediye gonderen hemen ortaya gecer ve suresi boyunca kalir; ozel dans onceliklidir', () => {
    const p = new CenterPicker();
    const c = chain('a', 'b', 'c', 'd');
    p.pick(c, 0, opt, new Map(), null);
    const gifts = new Map([['d', 5]]);
    expect(p.pick(c, 5, opt, gifts, null).b).toBe('d');
    // Donus suresi dolsa da hediye suresi (5+20) bitmeden degismez
    expect(p.pick(c, 24, opt, gifts, null).b).toBe('d');
    expect(p.pick(c, 31, opt, gifts, null).b).not.toBe('d');
    expect(p.pick(c, 32, opt, gifts, 'c').b).toBe('c');
    // Ortadan ayrilan (zincirden cikan) kisi yerine digeri gelir
    expect(p.pick(chain('a', 'b'), 33, opt, gifts, null).b).toBe('b');
  });

  it('hediye siralamasinin 1.si ortada; digerleri sirayla yalnizca hediye gonderenler arasindan; esitlikte siralama sirasi', () => {
    const p = new CenterPicker();
    const c = [
      { userId: 'a', giftValue: 0 },
      { userId: 'b', giftValue: 5 },
      { userId: 'c', giftValue: 0 },
      { userId: 'd', giftValue: 5 },
      { userId: 'e', giftValue: 50 },
    ];
    // Sunucu siralamasi: jeton cok once, esitse en son gonderen once (d, b'den sonra gonderdi)
    const board = [
      { userId: 'e', coins: 50, at: 3 },
      { userId: 'd', coins: 5, at: 2 },
      { userId: 'b', coins: 5, at: 1 },
    ];
    const r0 = p.pick(c, 100, opt, new Map(), null, board);
    expect(r0.a).toBe('e');
    expect(['b', 'd']).toContain(r0.b);
    // Sirayla, adil: herkes (a, b, c, d) bir kez cikmadan kimse tekrar gelmez; her turda once hediye gonderenler
    const seq: string[] = [];
    for (let t = 100; t < 400; t += 1) {
      const b = p.pick(c, t, opt, new Map(), null, board).b!;
      if (seq[seq.length - 1] !== b) seq.push(b);
    }
    expect(new Set(seq.slice(0, 4))).toEqual(new Set(['a', 'b', 'c', 'd']));
    expect(new Set(seq.slice(4, 8))).toEqual(new Set(['a', 'b', 'c', 'd']));
    const g = (id: string) => id === 'b' || id === 'd';
    expect(seq.slice(4, 6).every(g)).toBe(true);
    // Siralamada zincirde kimse yoksa zincirde en cok hediye gonderen; ayar kapaliysa sira basi
    expect(new CenterPicker().pick(c, 0, opt, new Map(), null, [{ userId: 'x', coins: 99, at: 1 }]).a).toBe('e');
    expect(new CenterPicker().pick(c, 0, { ...opt, topGifterCenter: false }, new Map(), null, board).a).toBe('a');
  });

  it('siralama bossa bile hediye gonderen varken hediyesiz kisi (sira basi) meydanin yildizi olmaz', () => {
    const c = [
      { userId: 'salih', giftValue: 0 },
      { userId: 'x', giftValue: 0 },
      { userId: 'hazal', giftValue: 1 },
      { userId: 'nisa', giftValue: 1 },
    ];
    const p2 = new CenterPicker();
    const r = p2.pick(c, 0, opt, new Map([['nisa', 5]]), null, []);
    // Esit hediyede en son gonderen (nisa) yildiz, digeri (hazal) ikinci
    expect(r).toEqual({ a: 'nisa', b: 'hazal' });
    // Tek hediye gonderen kalsa da her iki turda bir gelmez: herkes sirasini alir (hazal, salih, x, hazal, ...)
    const seq: string[] = [];
    for (let t = 0; t < 200; t += 1) {
      const b = p2.pick(c, t, opt, new Map([['nisa', -100]]), null, []).b!;
      if (seq[seq.length - 1] !== b) seq.push(b);
    }
    expect(seq.slice(0, 6)).toEqual(['hazal', 'salih', 'x', 'hazal', 'salih', 'x']);
    // Hic hediye yoksa sira basi
    expect(new CenterPicker().pick([{ userId: 'salih' }, { userId: 'x' }], 0, opt, new Map(), null, []).a).toBe('salih');
  });

  it('TikTok uyumlu mod: ortadaki iki yer de herkes arasinda sirayla doner, hediye etkisi yok', () => {
    const p = new CenterPicker();
    const c = [
      { userId: 'a', giftValue: 0 },
      { userId: 'b', giftValue: 99 },
      { userId: 'c', giftValue: 0 },
      { userId: 'd', giftValue: 0 },
    ];
    const fair = { ...opt, fair: true };
    const board = [{ userId: 'b', coins: 99, at: 1 }];
    const stars: string[] = [];
    for (let t = 0; t < 400; t += 1) {
      const r = p.pick(c, t, fair, new Map([['b', t]]), 'b', board);
      expect(r.a).not.toBe(r.b);
      if (stars[stars.length - 1] !== r.a) stars.push(r.a!);
    }
    // Yildiz da sirayla degisir ve herkes (hediye gondermis b dahil, oncelik yok) sirasini alir
    expect(new Set(stars.slice(0, 4))).toEqual(new Set(['a', 'b', 'c', 'd']));
    expect(stars[0]).toBe('a');
  });

  it('ortadaki ikinci kisi ayni hediye zamaniyla gidip gelmez (takilma hatasi)', () => {
    const p = new CenterPicker();
    const c = [{ userId: 'a' }, { userId: 'b', giftValue: 1 }, { userId: 'c', giftValue: 1 }];
    const gifts = new Map([
      ['b', 10],
      ['c', 12],
    ]);
    const picks: string[] = [];
    for (let t = 12; t < 30; t += 0.5) {
      const r = p.pick(c, t, opt, gifts, null);
      picks.push(`${r.a}/${r.b}`);
    }
    // Esit hediyede en son gonderen (c) yildiz, diger hediye gonderen (b) ikinci; arada yer degistirmezler
    expect(new Set(picks)).toEqual(new Set(['c/b']));
  });

  it('alkis dongusu: egilerek diz onunde baslar, son vurusta bas ustunde; halka dansi el tutmaz', () => {
    expect(ankaraPose(0).bend).toBeCloseTo(1, 5);
    expect(ankaraPose(0).up).toBeLessThan(-0.3);
    expect(ankaraPose(3.2).bend).toBe(0);
    expect(ankaraPose(3.2).up).toBeGreaterThan(0.3);
    expect(ankaraPose(4).bend).toBeCloseTo(ankaraPose(0).bend, 5);
    expect(ankaraPose(-1).bend).toBeCloseTo(ankaraPose(3).bend, 5);
    expect(ANKARA_STYLE.grip).toBe('clap');
    for (const foot of ['L', 'R'] as const) {
      const steps = ANKARA_STYLE.place.steps.filter((s) => s.foot === foot);
      expect(steps[steps.length - 1].ox).toBe(0);
    }
  });
});

describe('Karakter cinsiyeti', () => {
  it('secilen cinsiyet uygulanir; ten, goz ve boy ayni tohumdan gelir (kisi tanidik kalir)', () => {
    for (const seed of [1, 42, 98765, 0xabcdef]) {
      const a = appearanceFromSeed(seed);
      const f = appearanceFromSeed(seed, 'dancer', 'f');
      const m = appearanceFromSeed(seed, 'dancer', 'm');
      expect(f.body).toBe('f');
      expect(m.body).toBe('m');
      expect(f.skin).toBe(m.skin);
      expect(f.eye).toBe(m.eye);
      expect(a.skin).toBe(f.skin);
      expect(f.dress).not.toBeNull();
      expect(m.dress).toBeNull();
    }
    const ch = new Character(7, 'dancer', new MeshStandardMaterial(), undefined, 'f');
    expect(ch.ap.body).toBe('f');
  });
});

describe('Calma listesi ve vurus haritasi', () => {
  it('sirali liste: sonrakine gecer, basa doner; listeden cikan sarkidan sonra ilk sarki', () => {
    const p = new PlaylistPicker();
    const l = ['a', 'b', 'c'];
    expect(p.next(l, null, false)).toBe('a');
    expect(p.next(l, 'a', false)).toBe('b');
    expect(p.next(l, 'c', false)).toBe('a');
    expect(p.next(l, 'x', false)).toBe('a');
    expect(p.next([], 'a', false)).toBeNull();
  });

  it('karisik liste: her sarki bir kez calar, torba bitince yeniden karisir, ayni sarki art arda gelmez', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const p = new PlaylistPicker();
    const l = ['a', 'b', 'c', 'd', 'e'];
    let cur: string | null = null;
    const played: string[] = [];
    for (let i = 0; i < 25; i++) {
      const n: string = p.next(l, cur, true, rnd)!;
      expect(n).not.toBe(cur);
      played.push(n);
      cur = n;
    }
    // Her 5'lik turda butun sarkilar bir kez
    for (let k = 0; k < 25; k += 5) expect(new Set(played.slice(k, k + 5)).size).toBe(5);
    expect(new PlaylistPicker().next(['tek'], 'tek', true, rnd)).toBe('tek');
  });

  it('vurus haritasi: vuruslar arasinda dogrusal konum, yerel tempo, harita disinda uzatma', () => {
    // 120 BPM'den 100 BPM'e yavaslayan sarki
    const map: number[] = [];
    let t = 0.5;
    for (let i = 0; i < 40; i++) {
      map.push(t);
      t += 60 / (120 - i * 0.5);
    }
    expect(beatAt(map, map[10]).beat).toBeCloseTo(10, 6);
    expect(beatAt(map, (map[10] + map[11]) / 2).beat).toBeCloseTo(10.5, 6);
    expect(beatAt(map, map[2]).bpm).toBeGreaterThan(beatAt(map, map[35]).bpm);
    expect(beatAt(map, map[20]).bpm).toBeCloseTo(110, 0);
    expect(beatAt(map, 0).beat).toBeLessThan(0);
    expect(beatAt(map, map[39] + 1).beat).toBeGreaterThan(39);
  });
});

describe('Seytan taslama zaman cizelgesi', () => {
  const r = { jamarat: 3 as const, pebbles: 7, throwSec: 4 };
  it('giris yuruyusu, sirayla uc cemre, aradaki yuruyusler ve bitis', () => {
    expect(ramyProgress(r, 0)).toMatchObject({ phase: 'walk', jamrah: 0, from: -1, total: 0 });
    // Ilk tas: atisin RAMY_RELEASE aninda elden cikar
    expect(ramyProgress(r, RAMY_WALK_IN + 0.5)).toMatchObject({ phase: 'throw', jamrah: 0, thrown: 0 });
    expect(ramyProgress(r, RAMY_WALK_IN + 2)).toMatchObject({ phase: 'throw', jamrah: 0, thrown: 1 });
    expect(ramyProgress(r, RAMY_WALK_IN + 28 - 0.01).thrown).toBe(7);
    expect(ramyProgress(r, RAMY_WALK_IN + 28 + 1)).toMatchObject({ phase: 'walk', jamrah: 1, from: 0, total: 7 });
    expect(ramyProgress(r, RAMY_WALK_IN + 28 + RAMY_WALK_BETWEEN + 2)).toMatchObject({ phase: 'throw', jamrah: 1, thrown: 1, total: 8 });
    expect(ramyProgress(r, ramyTotalSec(r) + 1)).toMatchObject({ phase: 'done', total: 21 });
  });
  it('bayramin ilk gunu yalniz Akabe', () => {
    const one = { jamarat: 1 as const, pebbles: 7, throwSec: 4 };
    expect(ramyProgress(one, 0).jamrah).toBe(2);
    expect(ramyTotalSec(one)).toBe(RAMY_WALK_IN + 28);
    expect(ramyProgress(one, ramyTotalSec(one) + 0.1)).toMatchObject({ phase: 'done', total: 7 });
  });
});
