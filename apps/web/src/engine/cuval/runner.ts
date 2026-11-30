import { Group, Mesh, Vector3, type MeshStandardMaterial } from 'three';
import { Character } from '../characters/Character';
import type { BodyType } from '../characters/rig';
import { rimGeometry, rimMaterial, sackGeometry, sackMaterials, SACK_TOP_R } from './sack';

/* Cuval yariscisi: iki ayagi cuvalin icinde, ellerle cuvalin agzini tutarak ziplar. */

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _f = new Vector3();
const _r = new Vector3();

function clamp(x: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, x));
}

function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Yaris yonu (+X) */
export const RACE_YAW = Math.PI / 2;

export class SackRunner {
  readonly ch: Character;
  readonly sack = new Group();
  /** Ayaklarin yerdeki orta noktasi (havadayken de yatay konum) */
  readonly pos = new Vector3();
  /** Gidilecek nokta (x, z) */
  readonly target = new Vector3();
  /** Durdugu zeminin yuksekligi (kursu basamagi) */
  baseY = 0;
  yaw = RACE_YAW;
  /** Hedefe varinca bakacagi yon */
  faceYaw = RACE_YAW;
  /** Sunucunun bildirdigi hiz (m/sn): ziplama boyu ve sikligi */
  pace = 0;
  /** Hediye etkisi 0..1 */
  turbo = 0;
  /** Kutlama: yerinde ziplar, bir kolunu sallar */
  celebrate = false;
  /** Ayrilirken (lobide yerini birakan koylu) */
  leaving = false;
  name = '';
  avatarUrl: string | undefined;
  bot = false;
  lane = 0;
  place: number | undefined;
  /** Yere inis (konum, ziplama boyu) */
  onLand: ((p: Vector3, strength: number) => void) | null = null;

  // Sunucu konumu (yaris ekseninde) ve geldigi an (sn)
  serverPos = 0;
  serverSpeed = 0;
  serverAt = 0;

  private air = false;
  private hopping = false;
  /** Ziplama evresi: 0..G yerde (yaylanma, hazirlik), G..1 havada */
  private phase = 0;
  private height = 0.1;
  private hopLen = 0;
  private land = 0;
  private airY = 0;
  private t = Math.random() * 10;
  private readonly sackMesh: Mesh;
  readonly body: BodyType | undefined;

  constructor(
    readonly id: string,
    readonly seed: number,
    material: MeshStandardMaterial,
    body?: BodyType,
  ) {
    this.body = body;
    this.ch = new Character(seed, 'dancer', material, undefined, body);
    const mats = sackMaterials();
    this.sackMesh = new Mesh(sackGeometry(), mats[seed % mats.length]);
    this.sackMesh.castShadow = true;
    // Damga (doku ortasi) one baksin
    this.sackMesh.rotation.y = Math.PI;
    const rim = new Mesh(rimGeometry(), rimMaterial());
    rim.position.y = 1;
    rim.castShadow = true;
    this.sackMesh.add(rim);
    this.sack.add(this.sackMesh);
  }

  /** Aninda yerlestirir (kamera kesmesi) */
  placeAt(x: number, z: number, yaw = RACE_YAW): void {
    this.pos.set(x, 0, z);
    this.target.copy(this.pos);
    this.yaw = yaw;
    this.faceYaw = yaw;
    this.air = false;
    this.hopping = false;
    this.phase = 0;
    this.airY = 0;
    this.land = 0;
  }

  get airborne(): boolean {
    return this.air;
  }

  update(dt: number): void {
    const ch = this.ch;
    const s = ch.ap.scale;
    this.t += dt;
    _a.copy(this.target).sub(this.pos).setY(0);
    let dist = _a.length();

    // ----- Ziplama: hedefi kesintisiz izler, ziplama evresi hiza gore -----
    // Ekran cok yavas kaldiysa (sekme gizliydi, dusuk FPS) geride kalmasin: yaklastir
    if (dist > 5) {
      this.pos.addScaledVector(_a, (dist - 1.5) / dist);
      _a.copy(this.target).sub(this.pos).setY(0);
      dist = _a.length();
    }
    const vd = Math.min(dist * 3, 7);
    const wants = vd > 0.12 || this.celebrate;
    if (!this.hopping && wants) {
      this.hopping = true;
      this.phase = this.celebrate && dist < 0.12 ? -Math.random() * 0.8 : 0;
    }
    const G = 0.32;
    if (this.hopping) {
      const f = this.celebrate && vd < 0.12 ? 1.25 : clamp(1.5 + 0.36 * vd + 0.3 * this.turbo, 1.5, 3.4);
      const prev = this.phase;
      this.phase += f * dt;
      if (prev < G && this.phase >= G) {
        // Kalkis: ziplama yuksekligi o anki hizdan
        this.height = this.celebrate && vd < 0.12 ? 0.2 : clamp(0.05 + 0.065 * vd, 0.05, 0.3) + 0.1 * this.turbo;
        this.hopLen = vd / f;
      }
      if (this.phase >= 1) {
        this.phase -= 1;
        this.land = 1;
        this.onLand?.(this.pos, this.hopLen + this.turbo * 0.6);
        if (!wants) {
          this.hopping = false;
          this.phase = 0;
        }
      }
    }
    this.air = this.hopping && this.phase >= G;
    const u = this.air ? (this.phase - G) / (1 - G) : 0;
    this.airY = this.air ? 4 * this.height * u * (1 - u) : 0;
    // Yatay hareket cogunlukla havadayken (yerdeyken cuval kaymasin)
    if (dist > 1e-4 && vd > 0) {
      const m = this.hopping ? (this.air ? 0.12 + 0.88 / (1 - G) : 0.12) : 1;
      const step = Math.min(dist, vd * m * dt);
      this.pos.addScaledVector(_a, step / dist);
    }
    this.land = Math.max(0, this.land - dt / 0.16);

    // ----- Yon -----
    const moving = dist > 0.12;
    const wantYaw = moving && Math.abs(_a.z) > Math.abs(_a.x) * 0.6 ? Math.atan2(_a.x, _a.z) : this.faceYaw;
    this.yaw += angleDiff(this.yaw, wantYaw) * (1 - Math.exp(-dt / 0.18));

    // ----- Poz -----
    // Comelme: yerdeyken (inis yaylanmasi + kalkis hazirligi), dururken hafif nefes
    let crouch = this.land * this.land * 0.5;
    if (this.hopping && !this.air && this.phase >= 0) crouch = Math.max(crouch, Math.sin((Math.PI * this.phase) / G) * (0.5 + 0.3 * clamp(vd / 3, 0, 1)));
    if (!this.hopping) crouch = Math.max(crouch, 0.08 + 0.04 * Math.sin(this.t * 2.1));
    const tuck = this.air ? Math.sin(Math.PI * u) : 0;
    const groundY = this.baseY;
    // Elbiseli karakterde diz az bukulur (etek onden cuvali delmesin)
    const dress = !!ch.ap.dress;
    if (dress) crouch *= 0.6;
    const hipsY = ch.restHipY * s - crouch * 0.15 * s - 0.01 + this.airY;
    const feetLift = this.airY + tuck * 0.04 * s;

    ch.resetPose();
    ch.root.position.set(this.pos.x, groundY, this.pos.z);
    ch.root.rotation.set(0, this.yaw, 0);
    ch.setHips(0, hipsY, -0.035 * s * crouch);
    const pace01 = clamp(this.pace / 3, 0, 1);
    const lean = 0.08 + crouch * 0.28 + pace01 * 0.1 + tuck * 0.06;
    ch.rotate('Spine', lean * 0.6, 0, 0);
    ch.rotate('Chest', lean * 0.4, Math.sin(this.t * 1.3) * 0.03, 0);
    // Bas one bakar (egilince yukari kalkar), kutlamada yukari
    ch.rotate('Neck', -lean * 0.5 - (this.celebrate ? 0.12 : 0), 0, 0);
    ch.rotate('Head', -0.05, Math.sin(this.t * 0.7) * 0.06, 0);
    ch.updateWorld();

    const f = _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const r = _r.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    // Bacaklar: ayaklar bitisik, cuvalin icinde
    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? -1 : 1;
      _a.copy(this.pos).addScaledVector(r, sx * 0.075 * s).addScaledVector(f, 0.025 * s);
      _a.y = groundY + feetLift + 0.085 * s;
      ch.solveLeg(side, _a, _b.copy(f));
      ch.orientFoot(side, this.yaw, tuck * 0.3, 0);
    }

    // Cuval: altı ayaklarda, agzi bel hizasinda (ellerle yukari cekilir)
    const pull = tuck * 0.05 * s;
    const top = groundY + hipsY + 0.07 * s + pull;
    const bottom = groundY + feetLift - 0.015;
    const squash = this.land * this.land;
    const radius = s * (1 + squash * 0.07) * (dress ? 1.12 : 1);
    this.sack.position.set(this.pos.x, bottom, this.pos.z).addScaledVector(_b.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), 0.035 * s);
    this.sack.rotation.set(0, this.yaw, 0);
    this.sack.scale.set(radius, Math.max(0.3, top - bottom), radius * 1.06);

    // Kollar: eller cuvalin agzini iki yandan tutar
    const rimR = SACK_TOP_R * s;
    const hold = (side: 'L' | 'R', raise: number) => {
      const sx = side === 'L' ? -1 : 1;
      const t = _a
        .copy(this.pos)
        .addScaledVector(r, sx * rimR * 0.92)
        .addScaledVector(f, 0.06 * s);
      t.y = top + 0.03 * s;
      if (raise > 0) {
        // Kutlama: el omuz ustunde sallanir
        const sh = ch.worldPos(side === 'L' ? 'L_UpperArm' : 'R_UpperArm', _c);
        const wave = Math.sin(this.t * 9) * 0.08 * s;
        const up = _b
          .copy(sh)
          .addScaledVector(UP, 0.5 * s)
          .addScaledVector(r, sx * (0.14 * s + wave))
          .addScaledVector(f, 0.05 * s);
        t.lerp(up, raise);
      }
      const pole = _c.copy(r).multiplyScalar(sx * 0.8).addScaledVector(f, -0.55).addScaledVector(UP, raise > 0 ? 0.2 : -0.15);
      ch.solveArm(side, t, pole);
    };
    hold('L', 0);
    hold('R', this.celebrate ? 1 : 0);
    ch.handTwist('L', 0, 0, -0.4);
    ch.handTwist('R', 0, 0, this.celebrate ? 0 : 0.4);
  }

  dispose(): void {
    this.ch.dispose();
    this.sack.removeFromParent();
  }
}
