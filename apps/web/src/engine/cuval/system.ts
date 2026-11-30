import {
  CanvasTexture,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
  type Camera,
  type PerspectiveCamera,
} from 'three';
import type { CuvalRunner, CuvalSnapshot } from '@halay/shared';
import { Character } from '../characters/Character';
import type { TagStyle } from '../characters/nameTag';
import { createCharacterMaterial } from '../dance/system';
import { CROWD_GAP, entryPoint, halfWidth, laneZ, PODIUM_STEPS, podiumPos, RUN_OUT } from './layout';
import { RACE_YAW, SackRunner } from './runner';
import { disposeSackAssets } from './sack';

const _a = new Vector3();
const _b = new Vector3();
const _dummy = new Object3D();

const TAG_TINT = '#1d6fb8';
const BOT_TINT = '#5b6470';

/* Toz bulutlari: inislerde ayak dibinden kalkan yumusak lekeler (kameraya donuk duzlemler) */
class Dust {
  readonly mesh: InstancedMesh;
  private readonly items: { p: Vector3; v: Vector3; age: number; life: number; size: number }[] = [];
  private readonly max = 220;

  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const map = new CanvasTexture(c);
    const mat = new MeshBasicMaterial({ map, color: '#c8ad80', transparent: true, depthWrite: false, opacity: 0.6 });
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), mat, this.max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  puff(p: Vector3, strength: number): void {
    const n = Math.round(1 + strength * 3);
    for (let i = 0; i < n && this.items.length < this.max; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.4 + Math.random() * 0.7 * (0.5 + strength);
      this.items.push({
        p: new Vector3(p.x + Math.cos(a) * 0.18, 0.06, p.z + Math.sin(a) * 0.18),
        v: new Vector3(Math.cos(a) * sp - 0.3, 0.25 + Math.random() * 0.35, Math.sin(a) * sp),
        age: 0,
        life: 0.7 + Math.random() * 0.6,
        size: 0.16 + Math.random() * 0.12 + strength * 0.1,
      });
    }
  }

  update(dt: number, camera: Camera): void {
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const d = this.items[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.items.splice(i, 1);
        continue;
      }
      d.v.multiplyScalar(Math.exp(-dt * 2.5));
      d.p.addScaledVector(d.v, dt);
      const k = d.age / d.life;
      _dummy.position.copy(d.p);
      _dummy.quaternion.copy(camera.quaternion);
      _dummy.scale.setScalar(d.size * (0.6 + k * 1.4) * (1 - k * k));
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(n++, _dummy.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    const m = this.mesh.material as MeshBasicMaterial;
    m.map?.dispose();
    m.dispose();
  }
}

/* Seyirci: pistin uzak tarafinda durur, alkis tutar; tezahuratta kollarini kaldirir */
class Spectator {
  readonly ch: Character;
  private readonly rate: number;
  private readonly phase: number;
  private cheerUntil = 0;
  private t = 0;
  constructor(seed: number, material: ReturnType<typeof createCharacterMaterial>, x: number, z: number) {
    this.ch = new Character(seed, 'dancer', material);
    this.ch.root.position.set(x, 0, z);
    // Piste (+Z) bakar, hafif yana donuk
    this.ch.root.rotation.y = (((seed % 7) - 3) / 3) * 0.25;
    this.rate = 1.7 + ((seed >> 3) % 10) / 14;
    this.phase = ((seed >> 5) % 100) / 100;
  }

  cheer(until: number): void {
    this.cheerUntil = Math.max(this.cheerUntil, until - Math.random() * 0.8);
  }

  update(dt: number, now: number, excited: boolean): void {
    const ch = this.ch;
    const s = ch.ap.scale;
    this.t += dt;
    const cheering = now < this.cheerUntil;
    const clap = excited || cheering;
    ch.resetPose();
    const bounce = cheering ? Math.abs(Math.sin((this.t * this.rate + this.phase) * Math.PI)) * 0.05 : 0;
    ch.setHips(0, ch.restHipY * s - 0.01 + bounce, 0);
    ch.rotate('Spine', 0.03, Math.sin(this.t * 0.6 + this.phase * 6) * 0.08, 0);
    ch.rotate('Head', -0.06, Math.sin(this.t * 0.45 + this.phase * 4) * 0.25, 0);
    ch.updateWorld();
    const yaw = ch.root.rotation.y;
    const f = _a.set(Math.sin(yaw), 0, Math.cos(yaw));
    const r = _b.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const chest = ch.worldPos('Chest', new Vector3());
    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? -1 : 1;
      const target = new Vector3();
      if (cheering) {
        // Kollar yukarida, sallanir
        const sh = ch.worldPos(side === 'L' ? 'L_UpperArm' : 'R_UpperArm', new Vector3());
        const w = Math.sin((this.t * this.rate * 1.4 + this.phase + (sx > 0 ? 0.5 : 0)) * Math.PI * 2) * 0.1;
        target.copy(sh).addScaledVector(new Vector3(0, 1, 0), 0.52 * s).addScaledVector(r, sx * (0.12 + w) * s).addScaledVector(f, 0.08 * s);
      } else if (clap) {
        // Alkis: eller gogus onunde birlesip ayrilir
        const k = 0.5 + 0.5 * Math.cos((this.t * this.rate + this.phase) * Math.PI * 2);
        target.copy(chest).addScaledVector(f, 0.3 * s).addScaledVector(r, sx * (0.03 + 0.13 * k) * s).addScaledVector(new Vector3(0, 1, 0), 0.02 * s);
      } else {
        const sh = ch.worldPos(side === 'L' ? 'L_UpperArm' : 'R_UpperArm', new Vector3());
        target.copy(sh).addScaledVector(new Vector3(0, -1, 0), 0.5 * s).addScaledVector(r, sx * 0.06 * s).addScaledVector(f, 0.04 * s);
      }
      const pole = new Vector3().copy(r).multiplyScalar(sx * 0.7).addScaledVector(f, -0.5).addScaledVector(new Vector3(0, 1, 0), -0.3);
      ch.solveArm(side, target, pole);
    }
  }

  dispose(): void {
    this.ch.dispose();
  }
}

export interface CuvalSystemSettings {
  showTags: boolean;
  tagScale: number;
  portrait: boolean;
  /** Seyirci sayisi (kaliteye gore) */
  crowd: number;
  laneW: number;
}

/** Kursu basamagindaki yer (1., 2., 3.) */
function podiumSpot(place: number, trackM: number, lanes: number, laneW: number): { x: number; z: number; y: number } {
  const p = podiumPos(trackM, lanes, laneW);
  const [h, dx] = PODIUM_STEPS[place - 1];
  return { x: p.x + dx, z: p.z, y: h };
}

/**
 * Cuval yarisi sahnesi: yariscilar (sunucu konumu + aradaki tahmin), lobiye yandan ziplayarak gelis, bitisten
 * sonra kutlama, kursu, seyirciler ve toz.
 */
export class CuvalSystem {
  readonly group = new Group();
  readonly material = createCharacterMaterial();
  readonly dust = new Dust();
  settings: CuvalSystemSettings = { showTags: true, tagScale: 1, portrait: false, crowd: 30, laneW: 1.7 };
  /** Inis olayi (ses icin): yarisci kimligi ve guc */
  onHop: ((id: string, strength: number) => void) | null = null;
  private runners = new Map<string, SackRunner>();
  private leaving: SackRunner[] = [];
  private spectators: Spectator[] = [];
  private crowdKey = '';
  private snap: CuvalSnapshot | null = null;
  private status: CuvalSnapshot['status'] | null = null;
  private race = -1;
  private onPodium = new Set<string>();
  /** Kamera kesmesi gerektiren durum degisimi oldu (StageCamera okur ve sifirlar) */
  cut = false;
  private tagAlpha = new Map<string, number>();
  private giftAt = new Map<string, number>();

  constructor() {
    this.group.name = 'cuval';
    this.group.add(this.dust.mesh);
  }

  private bodyOf(r: CuvalRunner) {
    return r.gender;
  }

  private make(r: CuvalRunner): SackRunner {
    const w = new SackRunner(r.userId, r.seed, this.material, this.bodyOf(r));
    w.onLand = (p, strength) => {
      if (strength > 0.95) this.dust.puff(p, Math.min(1.5, strength - 0.4));
      this.onHop?.(w.id, strength);
    };
    this.group.add(w.ch.root);
    this.group.add(w.sack);
    return w;
  }

  private startSpot(lane: number, lanes: number): { x: number; z: number } {
    return { x: -0.45, z: laneZ(lane, lanes, this.settings.laneW) };
  }

  /** Durumuna gore aninda yerlestirir (ilk yukleme, yeni yaris, dikey/yatay degisimi) */
  private placeFor(w: SackRunner, r: CuvalRunner, snap: CuvalSnapshot): void {
    const z = laneZ(r.lane, snap.lanes, this.settings.laneW);
    w.baseY = 0;
    w.celebrate = false;
    if (snap.status === 'running' || snap.status === 'finished') w.placeAt(r.place ? snap.trackM + RUN_OUT + ((r.lane * 37) % 10) * 0.08 : r.pos, z);
    else w.placeAt(-0.45, z);
  }

  /** Kulvar genisligi degisti (dikey / yatay): herkes yeniden yerlesir */
  relayout(): void {
    const s = this.snap;
    if (!s) return;
    this.status = null;
    this.sync(s);
  }

  sync(snap: CuvalSnapshot): void {
    const prev = this.status;
    const lanes = snap.lanes;
    const laneW = this.settings.laneW;
    const newRace = snap.race !== this.race;
    // Yeni lobi (yeni yaris) ya da ilk yukleme: herkes yerinde baslar, kamera keser
    const reset = prev === null || (newRace && snap.status === 'lobby') || (snap.status === 'lobby' && (prev === 'finished' || prev === 'waiting'));
    const toPodium = snap.status === 'finished' && prev !== 'finished';
    if (reset || toPodium) this.cut = true;
    this.status = snap.status;
    this.race = snap.race;
    this.snap = snap;

    const seen = new Set<string>();
    const now = performance.now() / 1000;
    for (const r of snap.runners) {
      seen.add(r.userId);
      let w = this.runners.get(r.userId);
      if (w && w.body !== this.bodyOf(r)) {
        // Cinsiyet degisti: karakter yerinde yeniden kurulur
        const old = w;
        w = this.make(r);
        w.placeAt(old.pos.x, old.pos.z, old.yaw);
        w.target.copy(old.target);
        old.dispose();
        this.runners.set(r.userId, w);
      }
      if (!w) {
        w = this.make(r);
        this.runners.set(r.userId, w);
        if (snap.status === 'lobby' && !reset) {
          // Lobiye sonradan gelen: seyircilerin onunden ziplayarak kulvarina gelir
          const e = entryPoint(r.lane, lanes, laneW);
          w.placeAt(e.x, e.z, 0);
        } else this.placeFor(w, r, snap);
      } else if (reset) this.placeFor(w, r, snap);
      w.name = r.displayName;
      w.avatarUrl = r.avatarUrl;
      w.bot = r.bot;
      w.lane = r.lane;
      w.place = r.place;
      w.turbo = r.turbo;
      w.serverPos = r.pos;
      w.serverSpeed = r.speed;
      w.serverAt = now;
    }
    for (const [id, w] of this.runners) {
      if (seen.has(id)) continue;
      this.runners.delete(id);
      this.tagAlpha.delete(id);
      if (snap.status === 'lobby' && !reset) {
        // Yerini gercek yarisciya birakan koylu yana ziplayarak cekilir
        w.leaving = true;
        const e = entryPoint(w.lane, lanes, laneW);
        w.target.set(e.x - 2.5, 0, e.z - 1.2);
        w.faceYaw = Math.PI;
        this.leaving.push(w);
      } else w.dispose();
    }
    if (reset) {
      this.onPodium.clear();
      for (const w of this.leaving) w.dispose();
      this.leaving = [];
    }
    if (toPodium) {
      this.onPodium.clear();
      for (const p of snap.podium) {
        const w = this.runners.get(p.userId);
        if (!w || !p.place || p.place > 3) continue;
        const spot = podiumSpot(p.place, snap.trackM, lanes, laneW);
        w.placeAt(spot.x, spot.z, 0);
        w.baseY = spot.y;
        w.celebrate = true;
        this.onPodium.add(p.userId);
      }
    }
  }

  markGift(userId: string): void {
    this.giftAt.set(userId, performance.now() / 1000);
  }

  /** Seyirciler birkac saniye tezahurat yapar */
  cheer(seconds: number): void {
    const until = performance.now() / 1000 + seconds;
    for (const s of this.spectators) s.cheer(until);
  }

  private ensureCrowd(trackM: number, lanes: number): void {
    const key = `${this.settings.crowd}:${trackM}:${lanes}:${this.settings.laneW}`;
    if (key === this.crowdKey) return;
    this.crowdKey = key;
    for (const s of this.spectators) s.dispose();
    this.spectators = [];
    const n = this.settings.crowd;
    if (n <= 0) return;
    const z0 = -(halfWidth(lanes, this.settings.laneW) + CROWD_GAP);
    const x0 = -6;
    const x1 = trackM + 3;
    const perRow = Math.ceil(n / 2);
    const podium = podiumPos(trackM, lanes, this.settings.laneW);
    for (let i = 0; i < n; i++) {
      const row = i % 2;
      const k = Math.floor(i / 2);
      const seed = 7919 * (i + 11);
      const x = x0 + ((x1 - x0) * (k + (row ? 0.5 : 0) + ((seed % 5) - 2) * 0.08)) / perRow;
      const z = z0 - row * 1.15 - ((seed >> 4) % 5) * 0.06;
      if (Math.abs(x - podium.x) < 3.2 && row === 0) continue;
      const s = new Spectator(seed, this.material, x, z);
      this.group.add(s.ch.root);
      this.spectators.push(s);
    }
  }

  /** Ekranda takip icin: en ondeki, sonuncu ve ortalama konum (x) */
  focus(): { lead: number; last: number; mean: number; leaderId: string | null } {
    let lead = -Infinity;
    let last = Infinity;
    let sum = 0;
    let n = 0;
    let leaderId: string | null = null;
    for (const w of this.runners.values()) {
      if (this.onPodium.has(w.id)) continue;
      if (w.pos.x > lead) {
        lead = w.pos.x;
        leaderId = w.id;
      }
      last = Math.min(last, w.pos.x);
      sum += w.pos.x;
      n++;
    }
    if (!n) return { lead: 0, last: 0, mean: 0, leaderId: null };
    return { lead, last, mean: sum / n, leaderId };
  }

  runnerPosition(userId: string): Vector3 | null {
    const w = this.runners.get(userId);
    return w ? new Vector3(w.pos.x, w.baseY, w.pos.z) : null;
  }

  update(dt: number, camera: Camera | null): void {
    const snap = this.snap;
    const now = performance.now() / 1000;
    if (!snap) return;
    const lanes = snap.lanes;
    const laneW = this.settings.laneW;
    this.ensureCrowd(snap.trackM, lanes);
    for (const w of this.runners.values()) {
      const z = laneZ(w.lane, lanes, laneW);
      if (this.onPodium.has(w.id)) {
        w.target.copy(w.pos);
        w.pace = 0;
      } else if (snap.status === 'running' || snap.status === 'finished') {
        let x: number;
        if (w.place) x = snap.trackM + RUN_OUT + ((w.lane * 37) % 10) * 0.08;
        else {
          // Sunucu konumu + son durumdan bu yana hizla tahmin; izleme gecikmesini karsilamak icin biraz ileri.
          // Sunucu "bitirdi" demeden bitis cizgisini gecmez.
          const ahead = Math.min(0.4, now - w.serverAt) + 0.3;
          x = w.serverPos + w.serverSpeed * (snap.status === 'running' ? ahead : 0);
          x = Math.min(x, snap.trackM - 0.06);
        }
        w.target.set(x, 0, z);
        w.pace = w.place ? 1.2 : w.serverSpeed;
        w.faceYaw = RACE_YAW;
        w.celebrate = !!w.place && w.place <= 3 && Math.abs(w.pos.x - x) < 0.4;
      } else {
        const st = this.startSpot(w.lane, lanes);
        w.target.set(st.x, 0, st.z);
        w.pace = 1.4;
        w.faceYaw = RACE_YAW;
        w.celebrate = false;
      }
      w.update(dt);
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const w = this.leaving[i];
      w.pace = 1.5;
      w.update(dt);
      if (w.pos.distanceTo(w.target) < 0.2) {
        w.dispose();
        this.leaving.splice(i, 1);
      }
    }
    const excited = snap.status === 'running' || snap.status === 'countdown';
    for (const s of this.spectators) s.update(dt, now, excited);
    if (camera) this.dust.update(dt, camera);
    this.updateTags(camera, dt, now);
  }

  private updateTags(camera: Camera | null, dt: number, now: number): void {
    const st = this.settings;
    const cam = camera as PerspectiveCamera | null;
    const viewH = cam?.fov ? 2 * Math.tan((cam.fov * Math.PI) / 360) : 0.85;
    const list = [...this.runners.values()];
    for (const w of list) {
      const gifted = (this.giftAt.get(w.id) ?? -1e9) > now - 12;
      const style: TagStyle = w.place && w.place <= 3 && (this.status === 'finished' || this.onPodium.has(w.id)) ? 'special' : gifted || w.turbo >= 1 ? 'gifter' : 'dancer';
      const label = w.place && (this.status === 'finished' || w.pos.x > (this.snap?.trackM ?? 1e9)) ? `${w.place}. ${w.name}` : w.name;
      w.ch.setTag(label, w.seed, style, w.avatarUrl, st.tagScale * (w.bot ? 0.85 : 1), st.showTags, style === 'dancer' ? (w.bot ? BOT_TINT : TAG_TINT) : undefined);
      if (cam) {
        const dist = cam.position.distanceTo(w.pos) + 0.001;
        const k = st.portrait ? 1 : 1.45;
        w.ch.clampTagSize(dist, viewH, 0.32 * st.tagScale, 0.018 * k * st.tagScale, 0.03 * k * st.tagScale);
        // Kursudekiler ve yan yana kulvarlar: etiketler sirayla biraz yukseltilir
        w.ch.setTagOffset(w.lane % 2 ? 0.22 : 0);
      }
    }
    // Ekranda cakisan etiketlerden onemsizi gizlenir (gercek yarisci > koylu, onde olan > arkada)
    const shown = new Set<string>();
    if (cam) {
      const order = [...list].sort((a, b) => Number(a.bot) - Number(b.bot) || (a.place ?? 99) - (b.place ?? 99) || b.pos.x - a.pos.x);
      const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
      for (const w of order) {
        const tag = w.ch.tag;
        if (!tag) continue;
        _a.set(w.pos.x, w.baseY + 2.2 + (w.lane % 2 ? 0.22 : 0), w.pos.z).project(cam);
        if (_a.z > 1 || Math.abs(_a.x) > 1.1 || Math.abs(_a.y) > 1.1) continue;
        const hN = (w.ch.tagWorldHeight() / ((cam.position.distanceTo(w.pos) + 0.001) * viewH)) * 2;
        const wN = (hN * tag.aspect) / cam.aspect;
        const box = { x0: _a.x - wN * 0.4, x1: _a.x + wN * 0.4, y0: _a.y, y1: _a.y + hN * 0.7 };
        if (boxes.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) continue;
        boxes.push(box);
        shown.add(w.id);
      }
    }
    for (const w of list) {
      const want = st.showTags && (!cam || shown.has(w.id)) ? 1 : 0;
      const a0 = this.tagAlpha.get(w.id) ?? 0;
      const a = a0 + (want - a0) * Math.min(1, dt * 6);
      this.tagAlpha.set(w.id, a);
      const tag = w.ch.tag;
      if (tag) {
        tag.sprite.visible = a > 0.02;
        (tag.sprite.material as { opacity: number }).opacity = a;
      }
    }
    for (const w of this.leaving) if (w.ch.tag) w.ch.tag.sprite.visible = false;
  }

  get count(): number {
    return this.runners.size + this.spectators.length + this.leaving.length;
  }

  dispose(): void {
    for (const w of [...this.runners.values(), ...this.leaving]) w.dispose();
    for (const s of this.spectators) s.dispose();
    this.runners.clear();
    this.leaving = [];
    this.spectators = [];
    this.dust.dispose();
    this.material.dispose();
    disposeSackAssets();
    this.group.removeFromParent();
  }
}
