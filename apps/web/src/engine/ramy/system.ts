import { Group, InstancedMesh, MeshStandardMaterial, Object3D, SphereGeometry, Vector3, type Camera, type PerspectiveCamera } from 'three';
import { JAMARAT_NAMES, RAMY_RELEASE, ramyProgress, type GameStateSnapshot, type Participant, type RamyTiming } from '@halay/shared';
import type { TagStyle } from '../characters/nameTag';
import { createCharacterMaterial } from '../dance/system';
import { THROW_DUR, THROW_RELEASE, Walker } from '../pilgrim/walker';
import {
  BASIN_DEPTH,
  CROWD_Z,
  DECK_X0,
  DECK_X1,
  ENTRY_X,
  EXIT_X,
  JAMRAH_B,
  JAMRAH_X,
  PATH_Z,
  alongPath,
  faceWallYaw,
  slotCount,
  slotPoint,
  slotSide,
  wallHit,
} from './layout';

const _a = new Vector3();
const TAG_TINT = '#17694a';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------
//  Taslar: elden duvara yay, carpinca havuza duser, bir sure sonra kaybolur
// ---------------------------------------------------------------------
interface Pebble {
  from: Vector3;
  to: Vector3;
  floor: Vector3;
  t: number;
  stage: 0 | 1 | 2;
  life: number;
}

class Pebbles {
  readonly mesh: InstancedMesh;
  private list: Pebble[] = [];
  private readonly o = new Object3D();
  onHit: ((p: Vector3, loud: boolean) => void) | null = null;
  private loud = new WeakSet<Pebble>();

  constructor(private readonly max = 320) {
    const geo = new SphereGeometry(0.045, 6, 4);
    const mat = new MeshStandardMaterial({ color: '#8f8a82', roughness: 0.9 });
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
  }

  launch(from: Vector3, to: Vector3, loud: boolean): void {
    if (this.list.length >= this.max) this.list.shift();
    const side = Math.sign(to.z) || 1;
    const p: Pebble = { from: from.clone(), to: to.clone(), floor: new Vector3(to.x + (Math.random() - 0.5) * 0.4, -BASIN_DEPTH + 0.05, side * (0.7 + Math.random() * 1.2)), t: 0, stage: 0, life: 0 };
    if (loud) this.loud.add(p);
    this.list.push(p);
  }

  update(dt: number): void {
    const o = this.o;
    let n = 0;
    this.list = this.list.filter((p) => {
      p.life += dt;
      if (p.stage === 0) {
        p.t += dt / 0.5;
        if (p.t >= 1) {
          p.stage = 1;
          p.t = 0;
          this.onHit?.(p.to, this.loud.has(p));
        }
      } else if (p.stage === 1) {
        p.t += dt / 0.45;
        if (p.t >= 1) {
          p.stage = 2;
          p.t = 0;
        }
      } else p.t += dt / 2.5;
      return p.stage < 2 || p.t < 1;
    });
    for (const p of this.list) {
      if (p.stage === 0) {
        o.position.lerpVectors(p.from, p.to, p.t);
        o.position.y += Math.sin(Math.PI * p.t) * 0.7;
      } else if (p.stage === 1) {
        o.position.lerpVectors(p.to, p.floor, p.t);
        o.position.y = p.to.y + (p.floor.y - p.to.y) * p.t * p.t;
      } else o.position.copy(p.floor);
      o.scale.setScalar(p.stage === 2 ? Math.max(0.01, 1 - p.t) : 1);
      o.updateMatrix();
      this.mesh.setMatrixAt(n++, o.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
  }
}

export interface RamySystemSettings extends RamyTiming {
  crowd: number;
  showTags: boolean;
  tagScale: number;
  portrait: boolean;
}

/**
 * Seytan taslama: katilimcilar ortak zaman cizelgesine (ramyProgress) gore cemreden cemreye yurur ve
 * duvara tas atar; kalabaligin bir kismi havuz kenarlarinda tas atar, bir kismi kopru boyunca yurur.
 */
export class RamySystem {
  readonly group = new Group();
  readonly material = createCharacterMaterial();
  readonly pebbles = new Pebbles();
  private walkers = new Map<string, Walker>();
  private leaving: Walker[] = [];
  private flow: Walker[] = [];
  private throwers: Walker[] = [];
  /** Katilimcinin her cemredeki atis yeri */
  private slots = new Map<string, Map<number, number>>();
  /** Dolu atis yerleri: "cemre:yer" -> kimlik */
  private taken = new Map<string, string>();
  private serverOffset = 0;
  private synced = false;
  private giftSeen = new Map<string, number>();
  private giftAt = new Map<string, number>();
  private joinAt = new Map<string, number>();
  private doneAt = new Map<string, number>();
  private tagAlpha = new Map<string, number>();
  private appliedCrowd = -1;
  private readonly rnd = rng(1234);
  settings: RamySystemSettings = { jamarat: 3, pebbles: 7, throwSec: 4, crowd: 50, showTags: true, tagScale: 1, portrait: true };

  constructor() {
    this.group.add(this.pebbles.mesh);
  }

  private now(): number {
    return performance.now() / 1000;
  }

  private elapsed(joinedAt: number): number {
    return (Date.now() + this.serverOffset - joinedAt) / 1000;
  }

  /** Bu kisinin bu cemredeki atis yeri (ilk istendiginde bos yerlerden secilir) */
  private slotFor(id: string, j: number, seed: number): number {
    let m = this.slots.get(id);
    if (!m) this.slots.set(id, (m = new Map()));
    const have = m.get(j);
    if (have !== undefined) return have;
    // Once ilk sira (kenar dibi), dolarsa ikinci sira
    const half = slotCount(j) / 2;
    const start = seed % half;
    let pick = start;
    search: for (const row of [0, half]) {
      for (let k = 0; k < half; k++) {
        const s = row + ((start + k * 7) % half);
        if (!this.taken.has(`${j}:${s}`)) {
          pick = s;
          break search;
        }
      }
    }
    m.set(j, pick);
    this.taken.set(`${j}:${pick}`, id);
    return pick;
  }

  private releaseSlots(id: string, keep?: number): void {
    const m = this.slots.get(id);
    if (!m) return;
    for (const [j, s] of m) {
      if (j === keep) continue;
      if (this.taken.get(`${j}:${s}`) === id) this.taken.delete(`${j}:${s}`);
      m.delete(j);
    }
    if (m.size === 0) this.slots.delete(id);
  }

  sync(state: GameStateSnapshot): void {
    this.serverOffset = state.serverTime - Date.now();
    const instant = !this.synced;
    this.synced = true;
    const now = this.now();
    const ids = new Set(state.chain.map((p) => p.userId));
    for (const [id, w] of this.walkers) {
      if (ids.has(id)) continue;
      this.walkers.delete(id);
      this.releaseSlots(id);
      w.state = 'leave';
      w.leftAt = now;
      w.faceYaw = null;
      this.leaving.push(w);
    }
    for (const p of state.chain) {
      const prev = this.giftSeen.get(p.userId);
      if (!instant && prev !== undefined && p.giftValue > prev) this.giftAt.set(p.userId, now);
      this.giftSeen.set(p.userId, p.giftValue);
      let w = this.walkers.get(p.userId);
      if (w && w.body !== p.gender) {
        const old = w;
        w = this.createWalker(p);
        w.place(old.pos, old.yaw);
        old.dispose();
      }
      if (!w) {
        w = this.createWalker(p);
        w.joinedAt = p.joinedAt;
        // Sayfa yenilendiyse ya da zaten yoldaysa bulundugu yerde baslar
        const target = this.targetOf(w, p.seed);
        if (instant || this.elapsed(p.joinedAt) > 2) w.place(target.pos, target.face ?? 0);
        else {
          w.place(new Vector3(ENTRY_X - 4, 0, PATH_Z * (p.seed % 2 ? 1 : -1)), Math.PI / 2);
          this.joinAt.set(p.userId, now);
        }
      }
      w.joinedAt = p.joinedAt;
      w.name = p.displayName;
      w.avatarUrl = p.avatarUrl;
      this.walkers.set(p.userId, w);
    }
  }

  private createWalker(p: Participant): Walker {
    const w = new Walker(p.userId, p.seed, false, this.material, p.gender);
    w.onRelease = (from, to) => this.pebbles.launch(from, to, true);
    this.group.add(w.ch.root);
    return w;
  }

  /** Zaman cizelgesine gore katilimcinin olmasi gereken yer ve bakis yonu */
  private targetOf(w: Walker, seed: number): { pos: Vector3; face: number | null; prog: ReturnType<typeof ramyProgress>; slot: number } {
    const prog = ramyProgress(this.settings, this.elapsed(w.joinedAt));
    if (prog.phase === 'done') {
      // Bitti: yerini birakir, cikisa yurur
      this.releaseSlots(w.id);
      return { pos: new Vector3(EXIT_X + 6, 0, Math.sign(w.pos.z || 1) * PATH_Z), face: null, prog, slot: -1 };
    }
    const j = prog.jamrah;
    const slot = this.slotFor(w.id, j, seed);
    const side = slotSide(slot);
    const lane = side * PATH_Z;
    const at = slotPoint(j, slot);
    if (prog.phase === 'throw') {
      // Onceki cemredeki yer, yenisinde atisa baslayinca birakilir (yuruyus cizgisi bozulmasin)
      this.releaseSlots(w.id, j);
      return { pos: at, face: faceWallYaw(side), prog, slot };
    }
    // Yuruyus: onceki yerden (giris ya da onceki cemre) bu cemrenin atis yerine, seritten
    let pts: Vector3[];
    if (prog.from < 0) pts = [new Vector3(ENTRY_X, 0, lane), new Vector3(at.x - 2, 0, lane), at];
    else {
      const prevSlot = this.slots.get(w.id)?.get(prog.from);
      const prev = prevSlot !== undefined ? slotPoint(prog.from, prevSlot) : new Vector3(JAMRAH_X[prog.from], 0, lane);
      const prevLane = Math.sign(prev.z) * PATH_Z;
      pts = [prev, new Vector3(prev.x + 1, 0, prevLane), new Vector3(at.x - 2, 0, lane), at];
    }
    return { pos: alongPath(pts, prog.walkFrac), face: null, prog, slot };
  }

  /** Kalabalik: havuz kenarlarinda tas atanlar + kopru boyunca yuruyenler */
  private syncCrowd(): void {
    const n = Math.max(0, Math.min(150, Math.round(this.settings.crowd)));
    if (n === this.appliedCrowd) return;
    this.appliedCrowd = n;
    for (const w of [...this.flow, ...this.throwers]) {
      if (w.slot >= 0) this.taken.delete(`${Math.floor(w.slot / 1000)}:${w.slot % 1000}`);
      w.dispose();
    }
    this.flow = [];
    this.throwers = [];
    // Kenarda atanlar kalabaligin dortte biri: katilimcilara yer kalsin
    const nThrow = Math.round(n * 0.25);
    const r = rng(99);
    // Havuz kenarlari: her cemrede yerlerin yarisindan azi dolar (katilimcilara yer kalsin)
    for (let i = 0; i < nThrow; i++) {
      const j = i % 3;
      const total = slotCount(j) / 2;
      let s = Math.floor(r() * total);
      for (let k = 0; k < total && this.taken.has(`${j}:${s}`); k++) s = (s + 3) % total;
      const seed = (Math.imul(i + 501, 2654435761) ^ 0x1f2e3d4c) >>> 0;
      const w = new Walker(`npc-r-${i}`, seed, true, this.material);
      w.slot = j * 1000 + s;
      this.taken.set(`${j}:${s}`, w.id);
      const p = slotPoint(j, s);
      w.place(p, faceWallYaw(slotSide(s)));
      w.faceYaw = faceWallYaw(slotSide(s));
      w.nextThrowAt = this.now() + r() * 4;
      w.onRelease = (from, to) => this.pebbles.launch(from, to, false);
      this.throwers.push(w);
      this.group.add(w.ch.root);
    }
    // Yuruyenler: seritlerde +X yonunde, kopru sonunda basa doner
    for (let i = 0; i < n - nThrow; i++) {
      const seed = (Math.imul(i + 901, 2654435761) ^ 0x51ed27) >>> 0;
      const w = new Walker(`npc-f-${i}`, seed, true, this.material);
      const lane = CROWD_Z[i % CROWD_Z.length] * (i % 2 ? 1 : -1);
      w.radius = lane;
      w.omega = 1.0 + r() * 0.3;
      const x = DECK_X0 + 4 + r() * (DECK_X1 - DECK_X0 - 8);
      w.place(new Vector3(x, 0, lane), Math.PI / 2);
      this.flow.push(w);
      this.group.add(w.ch.root);
    }
  }

  update(dt: number, camera: Camera | null): void {
    this.syncCrowd();
    const now = this.now();
    const r = this.rnd;
    // Kenarda tas atan kalabalik
    for (const w of this.throwers) {
      if (!w.throwing && now >= w.nextThrowAt) {
        const j = Math.floor(w.slot / 1000);
        const side = slotSide(w.slot % 1000);
        w.throwAt(wallHit(j, side, w.pos.x, r));
        w.nextThrowAt = now + 2.6 + r() * 2.4;
      }
      w.update(dt, 1);
    }
    // Yuruyen kalabalik
    for (const w of this.flow) {
      if (w.pos.x > DECK_X1 - 3) w.place(new Vector3(DECK_X0 + 3, 0, w.radius), Math.PI / 2);
      w.target.set(w.pos.x + 2, 0, w.radius);
      w.update(dt, w.omega);
    }
    // Katilimcilar
    const startFrac = Math.max(0, RAMY_RELEASE - (THROW_RELEASE * THROW_DUR) / this.settings.throwSec);
    for (const w of this.walkers.values()) {
      const t = this.targetOf(w, w.seed);
      w.target.copy(t.pos);
      w.faceYaw = t.face;
      if (t.prog.phase === 'throw') {
        // Bu cemredeki kacinci atis (tas elden ciktiktan sonra sayac bir artar)
        const k = t.prog.thrown - (t.prog.throwFrac >= RAMY_RELEASE ? 1 : 0);
        const idx = t.prog.jamrah * 100 + k;
        if (idx !== w.lastThrow && t.prog.throwFrac >= startFrac && t.prog.throwFrac < 0.95 && w.pos.distanceTo(t.pos) < 0.6) {
          w.lastThrow = idx;
          w.throwAt(wallHit(t.prog.jamrah, slotSide(t.slot), w.pos.x, r));
        }
      }
      w.update(dt, 2.6);
    }
    // Ayrilanlar: cikisa yurur
    for (const w of this.leaving) {
      w.target.set(EXIT_X + 8, 0, Math.sign(w.pos.z || 1) * PATH_Z);
      w.update(dt, 1.6);
    }
    this.leaving = this.leaving.filter((w) => {
      const gone = now - w.leftAt > 30 || w.pos.x > EXIT_X + 6;
      if (gone) {
        w.dispose();
        this.tagAlpha.delete(w.id);
      }
      return !gone;
    });
    this.pebbles.update(dt);
    this.updateTags(now, camera, dt);
  }

  markDone(userId: string): void {
    this.doneAt.set(userId, this.now());
  }

  private updateTags(now: number, camera: Camera | null, dt: number): void {
    const st = this.settings;
    const cam = camera as PerspectiveCamera | null;
    const cap = st.portrait ? 8 : 12;
    const list = [...this.walkers.values()];
    const pri = new Map<Walker, number>();
    for (const w of list) {
      let p = -1;
      const j = this.joinAt.get(w.id);
      const g = this.giftAt.get(w.id);
      const d = this.doneAt.get(w.id);
      if (d !== undefined && now - d < 10) p = 3e6;
      if (g !== undefined && now - g < 15) p = Math.max(p, 2e6 + g);
      if (j !== undefined && now - j < 10) p = Math.max(p, 1e6 + j);
      if (p >= 0) pri.set(w, p);
    }
    const rest = list.filter((w) => !pri.has(w));
    const slots = Math.max(0, cap - pri.size);
    if (rest.length && slots > 0) {
      // Yer yetmezse kayan pencere: her 6 sn'de sonraki kisiler, ekranda hep `slots` kadar isim
      const start = rest.length > slots ? (Math.floor(now / 6) * slots) % rest.length : 0;
      for (let k = 0; k < Math.min(slots, rest.length); k++) pri.set(rest[(start + k) % rest.length], 1 - k * 1e-3);
    }
    const ordered = [...pri.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
    const viewH = cam?.fov ? 2 * Math.tan((cam.fov * Math.PI) / 360) : 0.85;
    for (const w of [...list, ...this.leaving]) {
      const prog = ramyProgress(st, this.elapsed(w.joinedAt));
      const done = prog.phase === 'done';
      const gifted = (this.giftAt.get(w.id) ?? -1e9) > now - 15;
      const style: TagStyle = done ? 'special' : gifted ? 'gifter' : 'dancer';
      const label = `${w.name || 'Misafir'} · ${done ? '✓' : `${JAMARAT_NAMES[prog.jamrah]} ${prog.thrown}/${st.pebbles}`}`;
      w.ch.setTag(label, w.seed, style, w.avatarUrl, st.tagScale, st.showTags, style === 'dancer' ? TAG_TINT : undefined);
      if (cam) {
        const dist = cam.position.distanceTo(w.pos) + 0.001;
        const k = st.portrait ? 1 : 1.25;
        w.ch.clampTagSize(dist, viewH, 0.32 * st.tagScale, 0.018 * k * st.tagScale, 0.032 * k * st.tagScale);
      }
    }
    const shown = new Set<string>();
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    if (cam) {
      for (const w of ordered) {
        if (shown.size >= cap) break;
        const tag = w.ch.tag;
        if (!tag) continue;
        _a.copy(w.pos).setY(2.2).project(cam);
        if (_a.z > 1 || Math.abs(_a.x) > 1.1 || Math.abs(_a.y) > 1.1) continue;
        const hN = (w.ch.tagWorldHeight() / ((cam.position.distanceTo(w.pos) + 0.001) * viewH)) * 2;
        const wN = (hN * tag.aspect) / cam.aspect;
        const box = { x0: _a.x - wN * 0.32, x1: _a.x + wN * 0.32, y0: _a.y, y1: _a.y + hN * 0.75 };
        if (boxes.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) continue;
        boxes.push(box);
        shown.add(w.id);
      }
    }
    for (const w of [...list, ...this.leaving]) {
      const want = st.showTags && shown.has(w.id) && w.state !== 'leave' ? 1 : 0;
      const a0 = this.tagAlpha.get(w.id) ?? 0;
      const a = a0 + (want - a0) * Math.min(1, dt * 5);
      this.tagAlpha.set(w.id, a);
      const tag = w.ch.tag;
      if (tag) {
        tag.sprite.visible = a > 0.02;
        (tag.sprite.material as { opacity: number }).opacity = a;
      }
    }
  }

  walkerPosition(userId: string): Vector3 | null {
    const w = this.walkers.get(userId);
    return w ? w.pos.clone() : null;
  }

  get count(): number {
    return this.walkers.size + this.flow.length + this.throwers.length;
  }

  dispose(): void {
    for (const w of [...this.walkers.values(), ...this.leaving, ...this.flow, ...this.throwers]) w.dispose();
    this.walkers.clear();
    this.leaving = [];
    this.flow = [];
    this.throwers = [];
    this.pebbles.dispose();
    this.material.dispose();
    this.group.removeFromParent();
    void JAMRAH_B;
  }
}
