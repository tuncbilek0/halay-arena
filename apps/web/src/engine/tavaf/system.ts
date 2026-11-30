import { Group, Vector3, type Camera, type PerspectiveCamera } from 'three';
import type { GameStateSnapshot, Participant } from '@halay/shared';
import type { TagStyle } from '../characters/nameTag';
import { createCharacterMaterial } from '../dance/system';
import { Walker } from '../pilgrim/walker';
import { BLACK_STONE_ANGLE, CROWD_LANES, PARTICIPANT_LANES, SPAWN_R, chooseLane, ringPoint, wrapAngle } from './layout';

const _a = new Vector3();
const _p = new Vector3();

const TAG_TINT = '#17694a';

export interface TavafSystemSettings {
  lapSec: number;
  laps: number;
  crowd: number;
  showTags: boolean;
  tagScale: number;
  portrait: boolean;
}

/**
 * Kabe tavafi: katilimcilar (isimli) ve kalabalik (isimsiz) Kabe'nin etrafinda saat yonunun tersine yurur.
 * Katilimcinin acisi sunucudaki katilma zamanindan hesaplanir (sart sayisi sunucuyla ayni kalir).
 */
export class TavafSystem {
  readonly group = new Group();
  readonly material = createCharacterMaterial();
  private walkers = new Map<string, Walker>();
  private leaving: Walker[] = [];
  private crowd: Walker[] = [];
  private serverOffset = 0;
  private synced = false;
  private lastState: GameStateSnapshot | null = null;
  private giftSeen = new Map<string, number>();
  private giftAt = new Map<string, number>();
  private joinAt = new Map<string, number>();
  private doneAt = new Map<string, number>();
  private tagAlpha = new Map<string, number>();
  settings: TavafSystemSettings = { lapSec: 60, laps: 7, crowd: 50, showTags: true, tagScale: 1, portrait: true };

  private now(): number {
    return performance.now() / 1000;
  }

  /** Katilimcinin t anindaki acisi: Hacerul-Esved'den baslar, lapSec'te bir tur */
  private angleOf(joinedAt: number): number {
    const serverNow = Date.now() + this.serverOffset;
    return BLACK_STONE_ANGLE + ((Math.PI * 2) / this.settings.lapSec) * ((serverNow - joinedAt) / 1000);
  }

  lapsOf(joinedAt: number): number {
    const serverNow = Date.now() + this.serverOffset;
    return Math.max(0, Math.floor((serverNow - joinedAt) / (this.settings.lapSec * 1000)));
  }

  sync(state: GameStateSnapshot): void {
    this.lastState = state;
    this.serverOffset = state.serverTime - Date.now();
    const instant = !this.synced;
    this.synced = true;
    const now = this.now();
    const ids = new Set(state.chain.map((p) => p.userId));
    for (const [id, w] of this.walkers) {
      if (ids.has(id)) continue;
      this.walkers.delete(id);
      w.state = 'leave';
      w.leftAt = now;
      this.leaving.push(w);
    }
    for (const p of state.chain) {
      const prev = this.giftSeen.get(p.userId);
      if (!instant && prev !== undefined && p.giftValue > prev) this.giftAt.set(p.userId, now);
      this.giftSeen.set(p.userId, p.giftValue);
      let w = this.walkers.get(p.userId);
      if (w && w.body !== p.gender) {
        // Karakter cinsiyeti degisti: yerinde yeniden kurulur
        const old = w;
        w = this.createWalker(p);
        w.place(old.pos, old.yaw);
        w.lane = old.lane;
        w.radius = old.radius;
        w.state = old.state;
        old.dispose();
      }
      if (!w) {
        w = this.createWalker(p);
        const a = this.angleOf(p.joinedAt);
        const others = [...this.walkers.values()].filter((x) => x !== w).map((x) => ({ lane: x.lane, angle: this.angleOf(x.joinedAt) }));
        w.lane = chooseLane(a, others);
        w.radius = PARTICIPANT_LANES[w.lane];
        if (instant || this.lapsOf(p.joinedAt) > 0) {
          // Sayfa yenilendi / zaten tavaftaydi: yerinde baslar
          w.state = 'circle';
          w.place(ringPoint(w.radius, a), a + Math.PI);
        } else {
          // Metafin disindan Hacerul-Esved hizasina yuruyerek girer
          w.state = 'enter';
          w.place(ringPoint(SPAWN_R, a - 0.08), a + Math.PI / 2 + Math.PI);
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
    this.group.add(w.ch.root);
    return w;
  }

  markDone(userId: string): void {
    this.doneAt.set(userId, this.now());
  }

  /** Kalabalik: halkalara cevreyle orantili dagitilir, ayni halkada esit aralikli ve ayni hizda */
  private syncCrowd(): void {
    const n = Math.max(0, Math.min(150, Math.round(this.settings.crowd)));
    if (this.crowd.length === n) return;
    for (const w of this.crowd) w.dispose();
    this.crowd = [];
    if (n === 0) return;
    const total = CROWD_LANES.reduce((a, r) => a + r, 0);
    let made = 0;
    CROWD_LANES.forEach((r, li) => {
      const k = li === CROWD_LANES.length - 1 ? n - made : Math.round((n * r) / total);
      const speed = 1.0 + ((li * 37) % 7) * 0.04;
      for (let i = 0; i < k && made < n; i++, made++) {
        const seed = (Math.imul(made + 101, 2654435761) ^ 0x7f4a7c15) >>> 0;
        const w = new Walker(`npc-t-${made}`, seed, true, this.material);
        w.lane = li;
        w.radius = r;
        w.omega = speed / r;
        w.angle = (i / k) * Math.PI * 2 + li * 0.37 + ((seed % 100) / 100) * 0.05;
        w.place(ringPoint(r, w.angle), w.angle + Math.PI);
        this.crowd.push(w);
        this.group.add(w.ch.root);
      }
    });
  }

  update(dt: number, camera: Camera | null): void {
    this.syncCrowd();
    const now = this.now();
    // Kalabalik
    for (const w of this.crowd) {
      w.angle += w.omega * dt;
      ringPoint(w.radius, w.angle, w.target);
      w.update(dt, w.omega * w.radius * 1.4);
      w.checkStone(w.angle, BLACK_STONE_ANGLE);
    }
    // Katilimcilar
    for (const w of this.walkers.values()) {
      const a = this.angleOf(w.joinedAt);
      const lane = ringPoint(w.radius, a, _p);
      if (w.state === 'enter') {
        w.target.copy(lane);
        if (w.pos.distanceTo(lane) < 0.25) w.state = 'circle';
        w.update(dt, 1.7);
      } else {
        w.target.copy(lane);
        w.update(dt, ((Math.PI * 2) / this.settings.lapSec) * w.radius * 1.6 + 0.5);
      }
      w.checkStone(a, BLACK_STONE_ANGLE);
    }
    // Ayrilanlar: disari yurur
    for (const w of this.leaving) {
      const a = Math.atan2(-w.pos.z, w.pos.x) + 0.05;
      ringPoint(SPAWN_R + 4, a, w.target);
      w.update(dt, 1.4);
    }
    this.leaving = this.leaving.filter((w) => {
      const gone = now - w.leftAt > 14 || w.pos.length() > SPAWN_R + 3;
      if (gone) {
        w.dispose();
        this.tagAlpha.delete(w.id);
      }
      return !gone;
    });
    this.updateTags(now, camera, dt);
  }

  private updateTags(now: number, camera: Camera | null, dt: number): void {
    const st = this.settings;
    const cam = camera as PerspectiveCamera | null;
    const cap = st.portrait ? 8 : 12;
    // Oncelik: yeni gelen (10 sn), hediye (15 sn), tamamlayan (10 sn); kalanlar 5 sn'de bir sirayla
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
    const shown = new Set<string>();
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const viewH = cam?.fov ? 2 * Math.tan((cam.fov * Math.PI) / 360) : 0.85;
    for (const w of [...list, ...this.leaving]) {
      const laps = Math.min(st.laps, this.lapsOf(w.joinedAt));
      const done = laps >= st.laps;
      const gifted = (this.giftAt.get(w.id) ?? -1e9) > now - 15;
      const style: TagStyle = done ? 'special' : gifted ? 'gifter' : 'dancer';
      const label = `${w.name || 'Misafir'} · ${done ? '✓' : `${laps}/${st.laps}`}`;
      w.ch.setTag(label, w.seed, style, w.avatarUrl, st.tagScale, st.showTags, style === 'dancer' ? TAG_TINT : undefined);
      if (cam) {
        const dist = cam.position.distanceTo(w.pos) + 0.001;
        const k = st.portrait ? 1 : 1.25;
        w.ch.clampTagSize(dist, viewH, 0.32 * st.tagScale, 0.018 * k * st.tagScale, 0.032 * k * st.tagScale);
      }
    }
    // Ekranda ust uste binmeyen secim (oncelik sirasiyla)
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

  /** Kamera icin: katilimcinin konumu */
  walkerPosition(userId: string): Vector3 | null {
    const w = this.walkers.get(userId);
    return w ? w.pos.clone() : null;
  }

  get count(): number {
    return this.walkers.size + this.crowd.length;
  }

  dispose(): void {
    for (const w of [...this.walkers.values(), ...this.leaving, ...this.crowd]) w.dispose();
    this.walkers.clear();
    this.leaving = [];
    this.crowd = [];
    this.material.dispose();
    this.group.removeFromParent();
    void this.lastState;
  }
}
