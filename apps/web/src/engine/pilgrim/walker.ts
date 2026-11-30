import { Vector3, type MeshStandardMaterial } from 'three';
import { Character, type Side } from '../characters/Character';
import type { BodyType } from '../characters/rig';

/* Ibadet modlarindaki (Kabe tavafi, Seytan taslama) haci: yuruyus, istilam ve tas atma hareketleri. */

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _f = new Vector3();
const _r = new Vector3();
const _p = new Vector3();
const _d = new Vector3();

const STEP = 0.62;
/** Tas atma hareketinin suresi (sn) ve tasin elden ciktigi an (oran) */
export const THROW_DUR = 0.9;
export const THROW_RELEASE = 0.47;

function smooth01(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Foot {
  readonly planted = new Vector3();
  readonly current = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private t = 1;
  private dur = 0.3;
  get stepping(): boolean {
    return this.t < 1;
  }
  init(p: Vector3): void {
    this.planted.copy(p).setY(0);
    this.current.copy(this.planted);
    this.t = 1;
  }
  begin(to: Vector3, dur: number): void {
    this.from.copy(this.current).setY(0);
    this.to.copy(to).setY(0);
    this.t = 0;
    this.dur = dur;
  }
  update(dt: number): void {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / this.dur);
    this.current.lerpVectors(this.from, this.to, smooth01(this.t));
    this.current.y = Math.sin(Math.PI * this.t) * 0.07;
    if (this.t >= 1) this.planted.copy(this.to);
  }
}

export type WalkState = 'enter' | 'circle' | 'leave';

/** Hedef noktayi izleyen, adimlari yere sabit basan haci */
export class Walker {
  readonly ch: Character;
  readonly pos = new Vector3();
  readonly target = new Vector3();
  yaw = 0;
  speed = 0;
  state: WalkState = 'circle';
  // Kabe tavafi
  lane = 0;
  radius = 12;
  angle = 0;
  omega = 0;
  // Seytan taslama
  slot = -1;
  /** Dururken donecegi yon (orn. cemreye) */
  faceYaw: number | null = null;
  lastThrow = -1;
  nextThrowAt = 0;
  /** Tas elden ciktiginda (el konumu, hedef) */
  onRelease: ((from: Vector3, to: Vector3) => void) | null = null;
  name = '';
  avatarUrl: string | undefined;
  joinedAt = 0;
  leftAt = 0;
  readonly body: BodyType | undefined;
  private readonly feet = { L: new Foot(), R: new Foot() };
  private nextFoot: Side = 'L';
  private phase = 0;
  /** Istilam (Hacerul-Esved'i selamlama): 0..1 ilerleme, <0 pasif */
  private salute = -1;
  private lastStoneSide = 0;
  /** Tas atma: 0..1 ilerleme, <0 pasif */
  private throwT = -1;
  private released = false;
  private readonly throwTarget = new Vector3();

  constructor(
    readonly id: string,
    readonly seed: number,
    readonly npc: boolean,
    material: MeshStandardMaterial,
    body?: BodyType,
  ) {
    this.body = body;
    this.ch = new Character(seed, 'pilgrim', material, undefined, body);
  }

  place(p: Vector3, yaw: number): void {
    this.pos.copy(p).setY(0);
    this.target.copy(this.pos);
    this.yaw = yaw;
    const r = _r.set(-Math.cos(yaw), 0, Math.sin(yaw));
    this.feet.L.init(_a.copy(this.pos).addScaledVector(r, -0.1));
    this.feet.R.init(_a.copy(this.pos).addScaledVector(r, 0.1));
  }

  get throwing(): boolean {
    return this.throwT >= 0;
  }

  /** Tas atma hareketini baslatir; tas THROW_RELEASE aninda onRelease ile birakilir */
  throwAt(target: Vector3): void {
    this.throwTarget.copy(target);
    this.throwT = 0;
    this.released = false;
  }

  /** Hacerul-Esved hizasindan gecis: istilam */
  checkStone(angle: number, stoneAngle: number): void {
    let d = angle - stoneAngle;
    d = ((((d + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    const side = Math.sign(d);
    if (this.lastStoneSide < 0 && side > 0 && this.salute < 0) this.salute = 0;
    this.lastStoneSide = side;
  }

  private desiredFoot(side: Side, out: Vector3, lead: number): Vector3 {
    const f = _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const r = _r.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    return out.copy(this.pos).addScaledVector(f, lead).addScaledVector(r, side === 'R' ? 0.1 : -0.1).setY(0);
  }

  /** Karakteri hedef noktaya dogru yurutur ve pozu kurar */
  update(dt: number, maxSpeed: number): void {
    const ch = this.ch;
    const s = ch.ap.scale;
    _a.copy(this.target).sub(this.pos).setY(0);
    const d = _a.length();
    const step = Math.min(d, maxSpeed * dt);
    if (d > 1e-4) {
      this.pos.addScaledVector(_a.normalize(), step);
      if (d > 0.02) this.yaw += angleDiff(this.yaw, Math.atan2(_a.x, _a.z)) * (1 - Math.exp(-dt / 0.25));
    }
    this.speed += (step / Math.max(dt, 1e-4) - this.speed) * (1 - Math.exp(-dt / 0.3));
    const moving = this.speed > 0.15;
    if (!moving && d < 0.05 && this.faceYaw !== null) this.yaw += angleDiff(this.yaw, this.faceYaw) * (1 - Math.exp(-dt / 0.3));

    // Ayaklar
    this.feet.L.update(dt);
    this.feet.R.update(dt);
    const lead = moving ? STEP * 0.42 : 0;
    if (!this.feet.L.stepping && !this.feet.R.stepping) {
      const side = this.nextFoot;
      const want = this.desiredFoot(side, _b, lead);
      const thr = moving ? STEP * 0.5 : 0.12;
      if (want.distanceTo(this.feet[side].planted) > thr) {
        this.feet[side].begin(want, moving ? Math.min(0.42, Math.max(0.2, (STEP / Math.max(this.speed, 0.3)) * 0.48)) : 0.3);
        this.nextFoot = side === 'L' ? 'R' : 'L';
      }
    }
    this.phase += (this.speed * dt) / (STEP * 2);

    // Tas atma ilerlemesi
    let tk = 0;
    if (this.throwT >= 0) {
      this.throwT += dt / THROW_DUR;
      tk = this.throwT >= 1 ? 0 : Math.sin(Math.PI * Math.min(1, this.throwT));
    }

    // Govde
    ch.resetPose();
    ch.root.position.copy(this.pos);
    ch.root.rotation.set(0, this.yaw, 0);
    const bob = moving ? 0.022 * Math.abs(Math.sin(Math.PI * 2 * this.phase)) : 0;
    ch.setHips(0, ch.restHipY * s - 0.02 - bob, 0);
    const sw = moving ? Math.sin(Math.PI * 2 * this.phase) : 0;
    ch.rotate('Hips', 0, sw * 0.06, 0);
    // Atista govde hafif doner ve one egilir
    ch.rotate('Spine', 0.05 + tk * 0.1, -sw * 0.05 - tk * 0.22, 0);
    const lookSide = this.slot >= 0 ? 0 : 0.12;
    ch.rotate('Neck', 0, lookSide, 0);
    ch.rotate('Head', 0.04, lookSide, 0);
    ch.updateWorld();
    const f = _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    for (const side of ['L', 'R'] as const) {
      const ft = this.feet[side];
      _a.copy(ft.current);
      _a.y += 0.085 * s;
      ch.solveLeg(side, _a, _b.copy(f));
      ch.orientFoot(side, this.yaw, ft.current.y > 0.01 ? 0.18 : 0, 0);
    }

    // Kollar
    const r = _r.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const sL = ch.worldPos('L_UpperArm', new Vector3());
    const sR = ch.worldPos('R_UpperArm', new Vector3());
    const tL = _a.copy(sL).addScaledVector(UP, -0.48 * s).addScaledVector(f, -sw * 0.12 + 0.03).addScaledVector(r, -0.06 * s);
    if (tk > 0) tL.addScaledVector(f, 0.18 * tk).addScaledVector(UP, 0.12 * tk);
    ch.solveArm('L', tL, _b.copy(r).multiplyScalar(-0.5).addScaledVector(f, -0.6).addScaledVector(UP, -0.3));
    const tR = _p.copy(sR).addScaledVector(UP, -0.48 * s).addScaledVector(f, sw * 0.12 + 0.03).addScaledVector(r, 0.06 * s);
    if (this.salute >= 0) {
      this.salute += dt / 1.6;
      const k = Math.sin(Math.PI * Math.min(1, this.salute));
      // Kabe yuruyenin solunda: el sola-yukari (Kabe'ye dogru) kalkar
      _b.copy(sR).addScaledVector(UP, 0.32 * s).addScaledVector(r, -0.22 * s).addScaledVector(f, 0.22 * s);
      tR.lerp(_b, k);
      if (this.salute >= 1) this.salute = -1;
    }
    let pole = _b.copy(r).multiplyScalar(0.6).addScaledVector(UP, -0.5).addScaledVector(f, -0.3);
    if (this.throwT >= 0 && this.throwT < 1) {
      // Kurma: el omzun arkasina-yukari; savurma: hedefe dogru; sonra asagi
      const p = this.throwT;
      const toT = _d.copy(this.throwTarget).sub(sR).normalize();
      const back = new Vector3().copy(sR).addScaledVector(UP, 0.24 * s).addScaledVector(toT, -0.2 * s).addScaledVector(r, 0.1 * s);
      const fwd = new Vector3().copy(sR).addScaledVector(toT, 0.46 * s).addScaledVector(UP, 0.06 * s);
      const rest = tR.clone();
      if (p < 0.4) tR.lerpVectors(rest, back, smooth01(p / 0.4));
      else if (p < 0.56) tR.lerpVectors(back, fwd, smooth01((p - 0.4) / 0.16));
      else tR.lerpVectors(fwd, rest, smooth01((p - 0.56) / 0.44));
      pole = _b.copy(r).multiplyScalar(0.7).addScaledVector(UP, -0.4).addScaledVector(toT, -0.3);
    }
    ch.solveArm('R', tR, pole);
    if (this.throwT >= 0) {
      if (!this.released && this.throwT >= THROW_RELEASE) {
        this.released = true;
        ch.updateWorld();
        this.onRelease?.(ch.worldPos('R_Hand', new Vector3()), this.throwTarget.clone());
      }
      if (this.throwT >= 1) this.throwT = -1;
    }
  }

  dispose(): void {
    this.ch.dispose();
  }
}
