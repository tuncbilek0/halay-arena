import { Group, Mesh, MeshStandardMaterial, SphereGeometry, CylinderGeometry, Vector3, type Camera, type Material } from 'three';
import { Character, type Side } from '../characters/Character';
import type { BodyType } from '../characters/rig';
import type { TagStyle } from '../characters/nameTag';

/* Ankara havasi: halkanin ortasinda kasikla oynayan iki kisi. */

export interface CenterPickOptions {
  /** Ikinci kisinin degisme araligi (sn) */
  rotateSec: number;
  /** Hediye gonderenin ortada kalma suresi (sn) */
  giftSec: number;
  /** Hediye siralamasinin 1.'si ortada (kapaliysa siranin basi) */
  topGifterCenter?: boolean;
  /** TikTok uyumlu mod: hediye hicbir etki yapmaz; meydanin yildizi da herkes arasinda sirayla doner */
  fair?: boolean;
}

/** Siralama satiri (sunucunun giftBoard'u): jeton cok olan once, esitse en son gonderen once */
export interface CenterBoardEntry {
  userId: string;
  coins: number;
  at: number;
}

/**
 * Ortadaki iki kisiyi secer (durumlu, saf mantik; testlerde dogrudan kullanilir).
 * - Birinci ("meydanin yildizi"): hediye siralamasinin 1.'si (jeton esitse en son gonderen); siralamada zincirde
 *   kimse yoksa ya da ayar kapaliysa siranin basi.
 * - Ikinci: ozel dans eden > yeni hediye gonderen (giftSec boyunca) > hediye gonderenler sirayla (rotateSec) >
 *   hediye gonderen yoksa katilimcilar sirayla. Gercek katilimci varken koylu dolgular ortaya cikmaz.
 * Not: giftAt yalnizca gercek bir hediyede guncellenmelidir (karakter yeniden kurulurken degil); aksi halde
 * iki hediye gonderen ortaya girip cikarak birbirini sonsuza dek degistirir.
 */
export class CenterPicker {
  private b: string | null = null;
  private bSince = -1e9;
  private bUntil = -1e9;
  /** Bu turda ortaya cikmis olanlar (herkes cikinca bosalir) */
  private served = new Set<string>();
  /** Adil modda meydanin yildizi */
  private star: string | null = null;
  private starSince = -1e9;
  private starServed = new Set<string>();

  /** Adil mod: yildiz da sirayla (ikinci yerin iki kati surede bir) degisir; herkes bir kez cikmadan tekrar gelmez */
  private pickFairStar(ids: string[], now: number, period: number): string | null {
    if (!ids.length) {
      this.star = null;
      return null;
    }
    if (this.star && ids.includes(this.star) && now - this.starSince < period) return this.star;
    let next = ids.find((id) => !this.starServed.has(id) && id !== this.star);
    if (!next) {
      this.starServed.clear();
      next = ids.find((id) => id !== this.star) ?? ids[0];
    }
    this.starServed.add(next);
    this.star = next;
    this.starSince = now;
    return next;
  }

  pick(
    chain: readonly { userId: string; giftValue?: number }[],
    now: number,
    opt: CenterPickOptions,
    giftAt: ReadonlyMap<string, number>,
    special: string | null,
    board?: readonly CenterBoardEntry[],
  ): { a: string | null; b: string | null } {
    const inChain = new Set(chain.map((p) => p.userId));
    let a: string | null = chain[0]?.userId ?? null;
    if (opt.fair) {
      const real = chain.filter((p) => !p.userId.startsWith('npc-')).map((p) => p.userId);
      a = this.pickFairStar(real.length ? real : chain.map((p) => p.userId), now, opt.rotateSec * 2);
    } else if (opt.topGifterCenter !== false) {
      const top = board?.find((e) => e.coins > 0 && inChain.has(e.userId) && !e.userId.startsWith('npc-'));
      if (top) a = top.userId;
      else {
        // Siralamada zincirdeki kimse yoksa: zincirde en cok hediye gonderen (esitse en son gonderen);
        // hediye gonderen varken hediyesiz biri meydanin yildizi olmaz
        let best: { userId: string; giftValue?: number } | null = null;
        for (const p of chain) {
          const v = p.giftValue ?? 0;
          if (v <= 0 || p.userId.startsWith('npc-')) continue;
          const bv = best?.giftValue ?? 0;
          if (!best || v > bv || (v === bv && (giftAt.get(p.userId) ?? -1e12) > (giftAt.get(best.userId) ?? -1e12))) best = p;
        }
        if (best) a = best.userId;
      }
    }
    const rest = chain.filter((p) => p.userId !== a);
    const real = rest.filter((p) => !p.userId.startsWith('npc-'));
    const pool = (real.length ? real : rest).map((p) => p.userId);
    if (pool.length === 0) {
      this.b = null;
      return { a, b: null };
    }
    if (this.b && !pool.includes(this.b)) {
      this.b = null;
      this.bUntil = -1e9;
    }
    if (special && pool.includes(special) && !opt.fair) {
      if (this.b !== special) this.bSince = now;
      this.b = special;
      this.bUntil = now + 1;
      return { a, b: this.b };
    }
    // Yeni hediye gonderen hemen ortaya (suresi dolmamis en son hediye)
    let gifted: string | null = null;
    let gt = -1e9;
    for (const id of pool) {
      const t = giftAt.get(id);
      if (t !== undefined && now - t < opt.giftSec && t > gt) {
        gt = t;
        gifted = id;
      }
    }
    if (gifted && gifted !== this.b && gt > this.bSince - 0.001 && !opt.fair) {
      this.served.add(gifted);
      this.b = gifted;
      this.bSince = now;
      this.bUntil = gt + opt.giftSec;
      return { a, b: this.b };
    }
    if (!this.b || (now >= this.bUntil && now - this.bSince >= opt.rotateSec)) {
      // Sirayla, adil: herkes bir kez ortaya cikmadan kimse tekrar gelmez; her turun basinda hediye gonderenler.
      // (Yeni hediye gonderen yukarida zaten hemen ortaya gecer.)
      const isGifter = (id: string) =>
        !opt.fair && ((chain.find((p) => p.userId === id)?.giftValue ?? 0) > 0 || (board?.some((e) => e.userId === id && e.coins > 0) ?? false));
      const ring = [...pool.filter(isGifter), ...pool.filter((id) => !isGifter(id))];
      let next = ring.find((id) => !this.served.has(id) && id !== this.b);
      if (!next) {
        // Herkes sirasini aldi: yeni tur
        this.served.clear();
        next = ring.find((id) => id !== this.b) ?? ring[0];
      }
      this.served.add(next);
      this.b = next;
      this.bSince = now;
      this.bUntil = now;
    }
    return { a, b: this.b };
  }
}

// ---------------------------------------------------------------------
//  Tahta kasik
// ---------------------------------------------------------------------
let spoonMat: MeshStandardMaterial | null = null;
let spoonBowl: SphereGeometry | null = null;
let spoonHandle: CylinderGeometry | null = null;

/** Bir el icin sirt sirta iki tahta kasik (el kemigine baglanir; kemigin -Y yonu parmak ucudur) */
function createSpoonPair(): { group: Group; outer: Group } {
  spoonMat ??= new MeshStandardMaterial({ color: '#b97a3e', roughness: 0.45, metalness: 0.05 });
  spoonBowl ??= new SphereGeometry(0.03, 12, 8);
  spoonHandle ??= new CylinderGeometry(0.0065, 0.008, 0.12, 8);
  const one = () => {
    const g = new Group();
    const h = new Mesh(spoonHandle!, spoonMat!);
    h.position.y = -0.1;
    const bowl = new Mesh(spoonBowl!, spoonMat!);
    bowl.scale.set(0.95, 1.35, 0.42);
    bowl.position.y = -0.185;
    h.castShadow = bowl.castShadow = true;
    g.add(h, bowl);
    return g;
  };
  const group = new Group();
  const inner = one();
  inner.position.z = -0.009;
  const outer = one();
  outer.position.z = 0.009;
  group.add(inner, outer);
  return { group, outer };
}

// ---------------------------------------------------------------------
//  Ortadaki oyuncu
// ---------------------------------------------------------------------
class Foot {
  readonly planted = new Vector3();
  readonly current = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private t = 1;
  private dur = 0.2;
  private lift = 0.06;
  get stepping(): boolean {
    return this.t < 1;
  }
  init(p: Vector3): void {
    this.planted.copy(p).setY(0);
    this.current.copy(this.planted);
    this.t = 1;
  }
  begin(to: Vector3, dur: number, lift: number): void {
    this.from.copy(this.current).setY(0);
    this.to.copy(to).setY(0);
    this.t = 0;
    this.dur = dur;
    this.lift = lift;
  }
  update(dt: number): void {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / this.dur);
    const e = this.t * this.t * (3 - 2 * this.t);
    this.current.lerpVectors(this.from, this.to, e);
    this.current.y = Math.sin(Math.PI * this.t) * this.lift;
    if (this.t >= 1) this.planted.copy(this.to);
  }
}

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _f = new Vector3();
const _r = new Vector3();

function angleLerp(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class SpoonDancer {
  readonly ch: Character;
  readonly pos = new Vector3();
  yaw: number;
  /** Ortaya yuruyor mu */
  walking = true;
  leaving = false;
  leftAt = 0;
  name = '';
  avatarUrl: string | undefined;
  private readonly feet = { L: new Foot(), R: new Foot() };
  private readonly spoons: Record<Side, { group: Group; outer: Group }>;
  private lastStep = -1;
  private nextFoot: Side = 'R';
  private spin = 0;

  constructor(
    readonly userId: string,
    readonly seed: number,
    /** 0: meydanin yildizi (soldaki), 1: ikinci kisi */
    public role: 0 | 1,
    material: Material,
    from: Vector3,
    yaw: number,
    /** Izleyicinin sectigi cinsiyet */
    readonly body?: BodyType,
  ) {
    this.ch = new Character(seed, 'dancer', material, undefined, body);
    this.pos.copy(from).setY(0);
    this.yaw = yaw;
    this.spoons = { L: createSpoonPair(), R: createSpoonPair() };
    this.ch.attach('L_Hand', this.spoons.L.group);
    this.ch.attach('R_Hand', this.spoons.R.group);
    this.placeFeet();
  }

  get npc(): boolean {
    return this.userId.startsWith('npc-');
  }

  private desiredFoot(side: Side, out: Vector3): Vector3 {
    const r = _r.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    return out.copy(this.pos).addScaledVector(r, side === 'R' ? 0.12 : -0.12).setY(0);
  }

  private placeFeet(): void {
    this.feet.L.init(this.desiredFoot('L', _a));
    this.feet.R.init(this.desiredFoot('R', _a));
  }

  /** Ayaklar: dansta her vurusta sirayla (ritimli yerinde adim), yururken mesafeye gore */
  private updateFeet(dt: number, beat: number, secPerBeat: number, dancing: boolean): void {
    this.feet.L.update(dt);
    this.feet.R.update(dt);
    if (this.feet.L.stepping || this.feet.R.stepping) return;
    if (dancing) {
      const b = Math.floor(beat * 2) / 2;
      if (b === this.lastStep) return;
      this.lastStep = b;
      const side = this.nextFoot;
      this.feet[side].begin(this.desiredFoot(side, _a), secPerBeat * 0.32, 0.07);
      this.nextFoot = side === 'L' ? 'R' : 'L';
      return;
    }
    for (const side of [this.nextFoot, this.nextFoot === 'L' ? 'R' : 'L'] as Side[]) {
      const d = this.desiredFoot(side, _a);
      if (d.distanceTo(this.feet[side].planted) > 0.14) {
        _b.copy(d).sub(this.feet[side].planted).setY(0).normalize();
        this.feet[side].begin(d.addScaledVector(_b, 0.1), 0.2, 0.08);
        this.nextFoot = side === 'L' ? 'R' : 'L';
        return;
      }
    }
  }

  /**
   * @param target ortadaki duragi (yururken hedef)
   * @param faceYaw dans yonu (esine ve kameraya donuk)
   */
  update(dt: number, beat: number, bpm: number, target: Vector3, faceYaw: number, energy: number): void {
    const ch = this.ch;
    const s = ch.ap.scale;
    const secPerBeat = 60 / bpm;

    // Konum
    _a.copy(target).sub(this.pos).setY(0);
    const d = _a.length();
    if (this.walking || this.leaving) {
      if (d > 0.08) {
        const step = Math.min(d, 1.6 * dt);
        this.pos.addScaledVector(_a.normalize(), step);
        this.yaw = angleLerp(this.yaw, Math.atan2(_a.x, _a.z), 1 - Math.exp(-dt / 0.12));
      } else if (!this.leaving) this.walking = false;
    } else {
      // Dansta duragi yumusak takip eder (ayaklar vurusta yetisir)
      this.pos.lerp(target, 1 - Math.exp(-dt / 0.35));
    }
    const dancing = !this.walking && !this.leaving;
    // Ara ara kendi etrafinda donus (32 vurusluk dongunun 24-26. vuruslari)
    const c32 = ((beat % 32) + 32) % 32;
    const spinT = dancing && c32 >= 24 && c32 < 26 ? (c32 - 24) / 2 : 0;
    this.spin = spinT > 0 ? spinT * spinT * (3 - 2 * spinT) * Math.PI * 2 * (this.role ? -1 : 1) : 0;
    if (dancing) this.yaw = angleLerp(this.yaw, faceYaw, 1 - Math.exp(-dt / 0.3));
    const yaw = this.yaw + this.spin;
    this.updateFeet(dt, beat, secPerBeat, dancing);

    // ---------------- Govde ----------------
    ch.resetPose();
    ch.root.position.copy(this.pos);
    ch.root.rotation.set(0, yaw, 0);
    const w = dancing ? 1 : 0;
    const pulse = 0.5 + 0.5 * Math.cos(Math.PI * 2 * (beat - 0.1));
    const drop = (0.05 + 0.06 * pulse * energy) * w + (dancing ? 0 : 0.02);
    ch.setHips(0, ch.restHipY * s - drop, 0);
    const sway = Math.sin(Math.PI * beat) * w;
    // Omuz titretme: 16 vurusluk ifadenin ikinci yarisinda guclu
    const c16 = ((beat % 16) + 16) % 16;
    const shim = (0.05 + (c16 >= 8 && c16 < 14 ? 0.12 : 0)) * w * energy;
    const sh = Math.sin(Math.PI * 2 * 4 * beat) * shim;
    ch.rotate('Hips', 0, sway * 0.12, sway * 0.1);
    ch.rotate('Spine', -0.06 * w, -sway * 0.05, -sway * 0.06);
    ch.rotate('Chest', -0.05 * w, sh * 0.15, sh * 0.35);
    ch.rotate('L_Shoulder', 0, 0, sh * 0.8);
    ch.rotate('R_Shoulder', 0, 0, sh * 0.8);
    ch.rotate('Neck', 0.04 * w, 0, -sway * 0.08);
    ch.rotate('Head', Math.sin(Math.PI * 2 * (beat - 0.25)) * 0.05 * w, 0, sway * 0.1);
    ch.updateWorld();

    // Bacaklar
    const f = _f.set(Math.sin(yaw), 0, Math.cos(yaw));
    for (const side of ['L', 'R'] as const) {
      const ft = this.feet[side];
      _a.copy(ft.current);
      _a.y += 0.085 * s;
      ch.solveLeg(side, _a, _b.copy(f));
      ch.orientFoot(side, yaw + (side === 'L' ? 0.12 : -0.12), ft.current.y > 0.01 ? 0.2 : 0, 0);
    }

    // Kollar: havada, kasiklar sakirdar. 4 vurusta bir: iki kol yukarida V / sag kol yukarida sol gogus onunde
    const r = _r.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const sL = ch.worldPos('L_UpperArm', new Vector3());
    const sR = ch.worldPos('R_UpperArm', new Vector3());
    const tL = new Vector3();
    const tR = new Vector3();
    if (dancing) {
      const c4 = ((beat % 4) + 4) % 4;
      const alt = Math.floor(((beat % 8) + 8) % 8 / 4) === 1; // 4 vurusta bir kollar el degistirir
      const v = c4 < 2;
      const wave = Math.sin(Math.PI * beat) * 0.05;
      const hi = (sh0: Vector3, side: number, out: Vector3) =>
        out.copy(sh0).addScaledVector(UP, (0.3 + wave * side) * s).addScaledVector(r, side * 0.2 * s).addScaledVector(f, 0.16 * s);
      const low = (sh0: Vector3, side: number, out: Vector3) =>
        out.copy(sh0).addScaledVector(UP, -0.05 * s).addScaledVector(r, -side * 0.06 * s).addScaledVector(f, 0.3 * s);
      if (v) {
        hi(sL, -1, tL);
        hi(sR, 1, tR);
      } else if (alt) {
        hi(sL, -1, tL);
        low(sR, 1, tR);
      } else {
        low(sL, -1, tL);
        hi(sR, 1, tR);
      }
    } else {
      const sw = Math.sin(performance.now() / 120) * 0.12;
      tL.copy(sL).addScaledVector(UP, -0.48 * s).addScaledVector(f, sw).addScaledVector(r, -0.07 * s);
      tR.copy(sR).addScaledVector(UP, -0.48 * s).addScaledVector(f, -sw).addScaledVector(r, 0.07 * s);
    }
    ch.solveArm('L', tL, _a.copy(r).multiplyScalar(-1).addScaledVector(UP, -0.6));
    ch.solveArm('R', tR, _b.copy(r).addScaledVector(UP, -0.6));
    // Bilek sallama + kasiklarin sekizlik vuruslarda sirt sirta carpmasi
    const flick = Math.sin(Math.PI * 2 * 2 * beat) * 0.35 * w;
    ch.handTwist('L', flick, 0, 0);
    ch.handTwist('R', -flick, 0, 0);
    const open = Math.abs(Math.sin(Math.PI * 2 * beat)) * 0.45 * w;
    this.spoons.L.outer.rotation.x = open;
    this.spoons.R.outer.rotation.x = open;
  }

  /** @param stack iki oyuncu ekranda ust uste geliyorsa ikincinin etiketi bir kat yukari */
  setTag(scale: number, visible: boolean, camera: Camera | null, viewH: number, stack = false): void {
    if (this.npc) return;
    const style: TagStyle = this.role === 0 ? 'leader' : 'special';
    this.ch.setTag(this.name || 'Misafir', this.seed, style, this.avatarUrl, scale, visible);
    if (camera && this.ch.tag) {
      const dist = camera.position.distanceTo(this.pos) + 0.001;
      this.ch.clampTagSize(dist, viewH, 0.4 * scale, 0.024 * scale, 0.042 * scale);
      this.ch.tag.sprite.renderOrder = 12;
      this.ch.setTagOffset(stack && this.role === 1 ? this.ch.tagWorldHeight() * 0.9 : 0);
    }
  }

  dispose(): void {
    this.ch.dispose();
  }
}
