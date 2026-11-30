import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3, type Camera, type PerspectiveCamera } from 'three';
import type { HalatMember, HalatSnapshot, HalatTeamId } from '@halay/shared';
import { Character } from '../characters/Character';
import type { BodyType } from '../characters/rig';
import { createCharacterMaterial } from '../dance/system';

/*
 * Bilek guresi sahnesi. Masa "masa uzayinda" kurulur: kirmizi pehlivan −X'te (+X'e bakar), mavi +X'te.
 * Sag eller ortada kenetlenir; kazanan tarafa dogru (kendi soluna) devrilir: kirmizi kazaninca −Z, mavi kazaninca +Z.
 * Butun grup TABLE_YAW kadar dondurulur ki on kameradan bakinca devrilme sola-saga gorunsun.
 */

export const TABLE_YAW = Math.PI / 6;
/** Dirsek yuksekligi (masa ustu + dirseklik) */
const ELBOW_Y = 1.04;
/** Kenetli ellerin dirsekler ortasindan uzakligi */
const GRIP_L = 0.28;
/** Tam ustunlukte devrilme acisi (rad) */
const MAX_TILT = 1.22;

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();

function clamp(x: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, x));
}

/** Ahsap doku (masa) */
function woodTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7a4a26';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * 256;
    ctx.strokeStyle = `rgba(${40 + Math.random() * 30}, ${20 + Math.random() * 15}, 8, ${0.15 + Math.random() * 0.2})`;
    ctx.lineWidth = 1 + Math.random() * 2.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) ctx.lineTo(x, y + Math.sin(x / 60 + i) * 3);
    ctx.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Masa: ust tabla, ayaklar, renkli dirseklikler, tutamaklar, orta cizgi */
function buildTable(colors: Record<HalatTeamId, string>): { group: Group; pads: Record<HalatTeamId, MeshStandardMaterial>; dispose: () => void } {
  const g = new Group();
  const wood = new MeshStandardMaterial({ map: woodTexture(), roughness: 0.65 });
  const dark = new MeshStandardMaterial({ color: '#2b1a10', roughness: 0.8 });
  const metal = new MeshStandardMaterial({ color: '#b8bcc4', metalness: 0.8, roughness: 0.3 });
  const white = new MeshStandardMaterial({ color: '#f2efe6', roughness: 0.7 });
  const pads = {
    red: new MeshStandardMaterial({ color: colors.red, roughness: 0.55 }),
    blue: new MeshStandardMaterial({ color: colors.blue, roughness: 0.55 }),
  };
  const geos: { dispose(): void }[] = [];
  const box = (w: number, h: number, d: number, mat: MeshStandardMaterial, x: number, y: number, z: number) => {
    const geo = new BoxGeometry(w, h, d);
    geos.push(geo);
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  // Tabla (pehlivanlar X ekseninde karsilikli)
  box(0.86, 0.06, 0.82, wood, 0, 0.97, 0);
  box(0.9, 0.03, 0.86, dark, 0, 0.935, 0);
  // Ayaklar ve alt kiris
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.08, 0.92, 0.08, dark, sx * 0.35, 0.46, sz * 0.32);
  box(0.7, 0.05, 0.05, dark, 0, 0.25, 0);
  // Orta cizgi
  box(0.02, 0.005, 0.8, white, 0, 1.003, 0);
  // Dirseklikler (takim renginde, yuvarlak)
  for (const [team, sx] of [['red', -1], ['blue', 1]] as const) {
    const geo = new CylinderGeometry(0.09, 0.095, 0.03, 24);
    geos.push(geo);
    const pad = new Mesh(geo, pads[team]);
    pad.position.set(sx * 0.15, 1.015, 0);
    pad.castShadow = true;
    pad.receiveShadow = true;
    g.add(pad);
    // Serbest elin tutamagi (kendi solunda)
    const pg = new CylinderGeometry(0.022, 0.022, 0.2, 10);
    geos.push(pg);
    const peg = new Mesh(pg, metal);
    peg.position.set(sx * 0.33, 1.1, -sx * 0.3);
    peg.castShadow = true;
    g.add(peg);
  }
  return {
    group: g,
    pads,
    dispose: () => {
      for (const x of geos) x.dispose();
      wood.map?.dispose();
      for (const m of [wood, dark, metal, white, pads.red, pads.blue]) m.dispose();
    },
  };
}

/** Masadaki pehlivan */
class Wrestler {
  readonly ch: Character;
  /** 1: kazandi (kol havada), -1: kaybetti (yenik), 0: guresiyor */
  outcome = 0;
  private t = Math.random() * 10;
  constructor(
    readonly id: string,
    readonly team: HalatTeamId,
    readonly seed: number,
    readonly color: string,
    material: MeshStandardMaterial,
    readonly body: BodyType | undefined,
    readonly npc: boolean,
  ) {
    this.ch = new Character(seed, 'dancer', material, color, body);
  }

  /**
   * @param grip kenetli ellerin masa uzayindaki yeri
   * @param push bu pehlivanin ustunlugu (-1..1)
   * @param strain zorlanma titremesi 0..1
   */
  update(dt: number, grip: Vector3, push: number, strain: number, toWorld: (v: Vector3) => Vector3, yawWorld: number): void {
    const ch = this.ch;
    const s = ch.ap.scale;
    this.t += dt;
    const sx = this.team === 'red' ? -1 : 1;
    // Govde: masanin kendi tarafinda, sag omzu dirsegin ustune gelecek kadar sola kaymis
    const base = _a.set(sx * 0.56, 0, sx * 0.19);
    ch.resetPose();
    ch.root.position.copy(toWorld(base.clone()));
    ch.root.rotation.set(0, yawWorld + (this.team === 'red' ? Math.PI / 2 : -Math.PI / 2), 0);
    const jitter = strain * 0.012 * Math.sin(this.t * 37) + strain * 0.008 * Math.sin(this.t * 23 + 1);
    const won = this.outcome > 0;
    const lost = this.outcome < 0;
    const crouch = won ? 0.02 : 0.05;
    ch.setHips(0, ch.restHipY * s - crouch * s, won ? 0 : -0.02 * s);
    // Masaya dogru kalcadan egilir (omuz kenetli ellere yaklasir, dirsek dirseklige iner);
    // ustun olan omzunu iceri bastirir, yenilen geri kacar
    const tilt = won ? 0.04 : lost ? 0.4 : 0.3;
    const bend = won ? 0.12 : lost ? 0.6 : 0.45;
    ch.rotate('Hips', tilt, -push * 0.06, 0);
    ch.rotate('Spine', bend * 0.5, -push * 0.12, -push * 0.06 + jitter);
    ch.rotate('Chest', bend * 0.45, -push * 0.14, jitter * 0.6);
    ch.rotate('Neck', -(bend + tilt) * 0.5 + (lost ? 0.35 : 0), 0, 0);
    ch.rotate('Head', -0.1 + (won ? -0.2 : 0), -push * 0.1, jitter);
    ch.updateWorld();

    // Bacaklar: genis durus, sol ayak onde
    const yaw = ch.root.rotation.y;
    const f = _b.set(Math.sin(yaw), 0, Math.cos(yaw));
    const r = _c.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const root = ch.root.position;
    for (const side of ['L', 'R'] as const) {
      const lx = side === 'L' ? -1 : 1;
      const foot = new Vector3().copy(root).addScaledVector(r, lx * 0.17 * s).addScaledVector(f, side === 'L' ? 0.12 * s : -0.16 * s);
      foot.y = 0.085 * s;
      ch.solveLeg(side, foot, new Vector3().copy(f).addScaledVector(r, lx * 0.3));
      ch.orientFoot(side, yaw + lx * 0.15, 0, 0);
    }

    // Sag kol: kenetli ellere (kazanan kolunu kaldirir)
    const sh = ch.worldPos('R_UpperArm', new Vector3());
    let hand: Vector3;
    if (won) {
      const wave = Math.sin(this.t * 7) * 0.05 * s;
      hand = new Vector3().copy(sh).addScaledVector(UP, 0.55 * s).addScaledVector(r, 0.12 * s + wave).addScaledVector(f, 0.05 * s);
    } else hand = toWorld(grip.clone());
    const elbowPad = toWorld(new Vector3(sx * 0.15, ELBOW_Y, 0));
    const pole = new Vector3().subVectors(elbowPad, sh).normalize().addScaledVector(UP, -0.4);
    if (won) pole.copy(r).addScaledVector(UP, -0.3).addScaledVector(f, -0.3);
    ch.solveArm('R', hand, pole);
    // Sol el: masanin tutamagini tutar (kazanan yumruk yapip geri ceker)
    const peg = toWorld(new Vector3(sx * 0.33, 1.12, -sx * 0.3));
    const lh = won ? new Vector3().copy(ch.worldPos('L_UpperArm', new Vector3())).addScaledVector(UP, -0.35 * s).addScaledVector(f, 0.12 * s) : peg;
    ch.solveArm('L', lh, new Vector3().copy(r).multiplyScalar(-0.8).addScaledVector(UP, -0.3));
    ch.handTwist('R', 0, 0, sx * 0.3);
  }

  dispose(): void {
    this.ch.dispose();
  }
}

/** Takim destekcisi: pehlivanin arkasinda yay seklinde durur; alkis, tezahurat */
class Supporter {
  readonly ch: Character;
  cheer = 0;
  private readonly rate: number;
  private readonly phase: number;
  private t = 0;
  readonly pos = new Vector3();
  name = '';
  avatarUrl: string | undefined;
  constructor(
    readonly id: string,
    readonly team: HalatTeamId,
    readonly seed: number,
    material: MeshStandardMaterial,
    color: string,
    readonly body: BodyType | undefined,
  ) {
    this.ch = new Character(seed, 'dancer', material, color, body);
    this.rate = 1.8 + (seed % 7) / 10;
    this.phase = (seed % 100) / 100;
  }

  update(dt: number, faceYaw: number, mood: number): void {
    const ch = this.ch;
    const s = ch.ap.scale;
    this.t += dt;
    ch.resetPose();
    ch.root.position.copy(this.pos);
    ch.root.rotation.set(0, faceYaw, 0);
    const jump = this.cheer > 0 ? Math.max(0, Math.sin((this.t * this.rate + this.phase) * Math.PI * 2)) * 0.12 : 0;
    ch.setHips(0, ch.restHipY * s - 0.01 + jump, 0);
    ch.rotate('Spine', 0.05 - mood * 0.08, Math.sin(this.t * 0.7 + this.phase * 5) * 0.08, 0);
    ch.rotate('Head', -0.08, 0, 0);
    ch.updateWorld();
    const f = _b.set(Math.sin(faceYaw), 0, Math.cos(faceYaw));
    const r = _c.set(-Math.cos(faceYaw), 0, Math.sin(faceYaw));
    const chest = ch.worldPos('Chest', new Vector3());
    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? -1 : 1;
      const target = new Vector3();
      if (this.cheer > 0) {
        const sh = ch.worldPos(side === 'L' ? 'L_UpperArm' : 'R_UpperArm', new Vector3());
        const w = Math.sin((this.t * this.rate * 1.3 + this.phase + (sx > 0 ? 0.5 : 0)) * Math.PI * 2) * 0.1;
        target.copy(sh).addScaledVector(UP, 0.5 * s).addScaledVector(r, sx * (0.12 + w) * s).addScaledVector(f, 0.06 * s);
      } else if (mood < -0.3) {
        // Takim geride: eller basta
        const head = ch.worldPos('Head', new Vector3());
        target.copy(head).addScaledVector(UP, 0.1 * s).addScaledVector(r, sx * 0.11 * s);
      } else {
        const k = 0.5 + 0.5 * Math.cos((this.t * this.rate + this.phase) * Math.PI * 2);
        target.copy(chest).addScaledVector(f, 0.3 * s).addScaledVector(r, sx * (0.03 + 0.13 * k) * s);
      }
      ch.solveArm(side, target, new Vector3().copy(r).multiplyScalar(sx * 0.7).addScaledVector(f, -0.5).addScaledVector(UP, -0.3));
    }
    this.cheer = Math.max(0, this.cheer - dt);
  }

  dispose(): void {
    this.ch.dispose();
  }
}

export interface BilekSettings {
  showTags: boolean;
  tagScale: number;
  portrait: boolean;
  /** Takim basina ekranda destekci */
  supporters: number;
}

/** Bilek guresi sahne sistemi (durum: halat motorunun HalatSnapshot'i) */
export class BilekSystem {
  readonly group = new Group();
  readonly material = createCharacterMaterial();
  settings: BilekSettings = { showTags: true, tagScale: 1, portrait: false, supporters: 5 };
  private readonly table: ReturnType<typeof buildTable>;
  private wrestlers: Record<HalatTeamId, Wrestler | null> = { red: null, blue: null };
  private supporters = new Map<string, Supporter>();
  private colors: Record<HalatTeamId, string> = { red: '#e5383b', blue: '#2f80ed' };
  private snap: HalatSnapshot | null = null;
  private rope = 0;
  private tagAlpha = new Map<string, number>();
  private giftAt = new Map<string, number>();
  private readonly cos = Math.cos(TABLE_YAW);
  private readonly sin = Math.sin(TABLE_YAW);

  constructor() {
    this.group.name = 'bilek';
    this.table = buildTable(this.colors);
    this.table.group.rotation.y = TABLE_YAW;
    this.group.add(this.table.group);
  }

  /** Masa uzayindan dunyaya */
  toWorld = (v: Vector3): Vector3 => {
    const x = v.x * this.cos + v.z * this.sin;
    const z = -v.x * this.sin + v.z * this.cos;
    return v.set(x, v.y, z);
  };

  private bodyOf(m: HalatMember | undefined): BodyType | undefined {
    return m?.gender;
  }

  sync(s: HalatSnapshot): void {
    this.snap = s;
    for (const team of ['red', 'blue'] as const) {
      const t = s.teams[team];
      if (t.color !== this.colors[team]) {
        this.colors[team] = t.color;
        this.table.pads[team].color.set(t.color);
        // Formalar yeni renkte yeniden kurulur
        const w = this.wrestlers[team];
        if (w) {
          w.dispose();
          this.wrestlers[team] = null;
        }
        for (const [id, sp] of this.supporters) {
          if (sp.team !== team) continue;
          sp.dispose();
          this.supporters.delete(id);
        }
      }
      // Pehlivan: sunucunun sectigi (yoksa takimin renginde isimsiz pehlivan)
      const capId = t.captain ?? null;
      const cap = capId ? t.members.find((m) => m.userId === capId) : undefined;
      const wantId = cap ? cap.userId : `npc-${team}`;
      const cur = this.wrestlers[team];
      if (!cur || cur.id !== wantId || cur.body !== this.bodyOf(cap)) {
        cur?.dispose();
        const seed = cap ? cap.seed : team === 'red' ? 4242 : 9191;
        const w = new Wrestler(wantId, team, seed, this.colors[team], this.material, this.bodyOf(cap), !cap);
        this.wrestlers[team] = w;
        this.group.add(w.ch.root);
      }
      const w = this.wrestlers[team]!;
      w.outcome = s.status === 'won' && s.winner ? (s.winner === team ? 1 : -1) : 0;
      if (cap) {
        w.ch.setTag(cap.displayName, cap.seed, 'special', cap.avatarUrl, this.settings.tagScale * 1.1, this.settings.showTags);
        // One egik durdugu icin etiket bas hizasina iner
        w.ch.setTagOffset(w.outcome > 0 ? -0.05 : -0.5);
      }
      // Destekciler: pehlivan disindaki uyeler (katkiya gore, kararli)
      const want = t.members.filter((m) => m.userId !== capId).slice(0, this.settings.supporters);
      const keep = new Set(want.map((m) => m.userId));
      for (const [id, sp] of this.supporters) {
        if (sp.team === team && !keep.has(id)) {
          sp.dispose();
          this.supporters.delete(id);
          this.tagAlpha.delete(id);
        }
      }
      want.forEach((m, i) => {
        let sp = this.supporters.get(m.userId);
        if (sp && (sp.team !== team || sp.body !== this.bodyOf(m))) {
          sp.dispose();
          this.supporters.delete(m.userId);
          sp = undefined;
        }
        if (!sp) {
          sp = new Supporter(m.userId, team, m.seed, this.material, this.colors[team], this.bodyOf(m));
          this.supporters.set(m.userId, sp);
          this.group.add(sp.ch.root);
        }
        sp.name = m.displayName;
        sp.avatarUrl = m.avatarUrl;
        // Pehlivanin arkasinda (dunya uzayinda): iki sira halinde, kameradan uzaga dogru dizilir
        const sx = team === 'red' ? -1 : 1;
        const row = i % 2;
        const k = Math.floor(i / 2);
        sp.pos.set(sx * (1.6 + row * 0.6 + k * 0.15), 0, -0.25 - k * 0.85 - row * 0.45);
      });
    }
  }

  markGift(userId: string): void {
    this.giftAt.set(userId, performance.now() / 1000);
    const sp = this.supporters.get(userId);
    if (sp) sp.cheer = 2.5;
  }

  /** Takimin destekcileri tezahurat yapar */
  cheer(team: HalatTeamId, seconds: number): void {
    for (const sp of this.supporters.values()) if (sp.team === team) sp.cheer = Math.max(sp.cheer, seconds);
  }

  /** Kenetli eller (dunya) */
  gripWorld(): Vector3 {
    const th = clamp(this.rope, -1, 1) * MAX_TILT;
    return this.toWorld(new Vector3(0, ELBOW_Y + GRIP_L * Math.cos(th) - 0.02, GRIP_L * Math.sin(th)));
  }

  wrestlerPosition(team: HalatTeamId): Vector3 {
    const w = this.wrestlers[team];
    return w ? w.ch.root.position.clone() : this.toWorld(new Vector3(team === 'red' ? -0.66 : 0.66, 0, 0));
  }

  memberPosition(userId: string): Vector3 | null {
    for (const team of ['red', 'blue'] as const) if (this.wrestlers[team]?.id === userId) return this.wrestlerPosition(team);
    const sp = this.supporters.get(userId);
    return sp ? sp.pos.clone() : null;
  }

  update(dt: number, camera: Camera | null): void {
    const s = this.snap;
    if (!s) return;
    // Bilek konumu yumusak izlenir (sunucu 10/sn gonderir)
    const target = s.status === 'won' ? (s.winner === 'red' ? -1 : s.winner === 'blue' ? 1 : this.rope) : s.status === 'waiting' ? 0 : s.rope;
    this.rope += (target - this.rope) * (1 - Math.exp(-dt / 0.18));
    const th = clamp(this.rope, -1, 1) * MAX_TILT;
    const grip = new Vector3(0, ELBOW_Y + GRIP_L * Math.cos(th) - 0.02, GRIP_L * Math.sin(th));
    const strain = s.status === 'running' ? clamp((s.teams.red.pull + s.teams.blue.pull) * 1.2, 0.15, 1) : 0;
    for (const team of ['red', 'blue'] as const) {
      const w = this.wrestlers[team];
      if (!w) continue;
      const push = team === 'red' ? -this.rope : this.rope;
      w.update(dt, grip, push, strain, this.toWorld, TABLE_YAW);
    }
    for (const sp of this.supporters.values()) {
      const sx = sp.team === 'red' ? -1 : 1;
      // Masaya bakar
      const faceYaw = Math.atan2(-sp.pos.x, -sp.pos.z);
      const lead = sx < 0 ? -this.rope : this.rope;
      const won = s.status === 'won' && s.winner === sp.team;
      if (won) sp.cheer = Math.max(sp.cheer, 0.5);
      sp.update(dt, faceYaw, won ? 1 : lead);
    }
    this.updateTags(camera, dt);
  }

  private updateTags(camera: Camera | null, dt: number): void {
    const st = this.settings;
    const cam = camera as PerspectiveCamera | null;
    const viewH = cam?.fov ? 2 * Math.tan((cam.fov * Math.PI) / 360) : 0.85;
    const now = performance.now() / 1000;
    const shown = new Set<string>();
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const place = (id: string, ch: Character, pos: Vector3) => {
      if (!cam || !ch.tag) return;
      const dist = cam.position.distanceTo(pos) + 0.001;
      ch.clampTagSize(dist, viewH, 0.3 * st.tagScale, 0.02 * st.tagScale, (st.portrait ? 0.03 : 0.034) * st.tagScale);
      _a.copy(pos).setY(ch.tag.sprite.getWorldPosition(_b).y).project(cam);
      if (_a.z > 1 || Math.abs(_a.x) > 1.1 || Math.abs(_a.y) > 1.1) return;
      const hN = (ch.tagWorldHeight() / (dist * viewH)) * 2;
      const wN = (hN * ch.tag.aspect) / cam.aspect;
      const box = { x0: _a.x - wN * 0.42, x1: _a.x + wN * 0.42, y0: _a.y, y1: _a.y + hN * 0.75 };
      if (boxes.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) return;
      boxes.push(box);
      shown.add(id);
    };
    // Once pehlivanlar, sonra destekciler (hediye gonderen once)
    for (const team of ['red', 'blue'] as const) {
      const w = this.wrestlers[team];
      if (w && !w.npc) place(w.id, w.ch, w.ch.root.position);
    }
    const sups = [...this.supporters.values()].sort((a, b) => (this.giftAt.get(b.id) ?? 0) - (this.giftAt.get(a.id) ?? 0));
    for (const sp of sups) {
      const gifted = (this.giftAt.get(sp.id) ?? -1e9) > now - 12;
      sp.ch.setTag(sp.name, sp.seed, gifted ? 'gifter' : 'dancer', sp.avatarUrl, st.tagScale * 0.85, st.showTags, gifted ? undefined : this.colors[sp.team]);
      place(sp.id, sp.ch, sp.pos);
    }
    const all: [string, Character][] = [
      ...(['red', 'blue'] as const).map((t) => this.wrestlers[t]).filter((w): w is Wrestler => !!w).map((w) => [w.id, w.ch] as [string, Character]),
      ...sups.map((sp) => [sp.id, sp.ch] as [string, Character]),
    ];
    for (const [id, ch] of all) {
      const want = st.showTags && shown.has(id) ? 1 : 0;
      const a0 = this.tagAlpha.get(id) ?? 0;
      const a = a0 + (want - a0) * Math.min(1, dt * 6);
      this.tagAlpha.set(id, a);
      if (ch.tag) {
        ch.tag.sprite.visible = a > 0.02;
        (ch.tag.sprite.material as { opacity: number }).opacity = a;
      }
    }
  }

  get count(): number {
    return 2 + this.supporters.size;
  }

  dispose(): void {
    for (const team of ['red', 'blue'] as const) this.wrestlers[team]?.dispose();
    for (const sp of this.supporters.values()) sp.dispose();
    this.supporters.clear();
    this.table.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
