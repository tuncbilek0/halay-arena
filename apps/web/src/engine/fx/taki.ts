import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  type Bone,
  type Camera,
} from 'three';
import { EMPTY_TAKI, TAKI_KINDS, type TakiKind, type TakiTotals } from '@halay/shared';
import type { Character } from '../characters/Character';
import { beltRing, torsoFront } from '../characters/body';
import { restPositions, type BoneName } from '../characters/rig';
import { getGlowTexture } from '../env/props';

/*
 * Takı töreni: hediye gonderenin konumundan gelin/damada ucan altinlar ve
 * kusakta / boyun kurdelesinde biriken takılar. Tamamen gorsel; gercek deger tasimaz.
 */

/** Gorunurluk icin stilize boyutlar (gercek cap ~2-3,5 cm; uzaktan secilebilsin diye buyutuldu) */
const COIN_R: Record<Exclude<TakiKind, 'bilezik'>, number> = { ceyrek: 0.026, yarim: 0.031, tam: 0.038 };
const FLIGHT_SEC = 1.35;
const STAGGER_SEC = 0.22;
const UP = new Vector3(0, 1, 0);
const _o = new Object3D();
const _v = new Vector3();
const _q = new Quaternion();

/** Altin yuzu: isikli gradyan, kenar halkasi, nokta dizisi ve ortada yildiz (koddan uretilir) */
function coinFaceTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(46, 42, 4, 64, 64, 70);
  g.addColorStop(0, '#fff3b8');
  g.addColorStop(0.4, '#f6c945');
  g.addColorStop(0.85, '#c88a14');
  g.addColorStop(1, '#9c6608');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  x.lineWidth = 7;
  x.strokeStyle = '#a5690a';
  x.beginPath();
  x.arc(64, 64, 59, 0, Math.PI * 2);
  x.stroke();
  x.lineWidth = 2;
  x.strokeStyle = 'rgba(255,240,190,0.9)';
  x.beginPath();
  x.arc(64, 64, 53, 0, Math.PI * 2);
  x.stroke();
  x.fillStyle = 'rgba(140,88,8,0.75)';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    x.beginPath();
    x.arc(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46, 2, 0, Math.PI * 2);
    x.fill();
  }
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 24 : 10;
    x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  x.closePath();
  x.fillStyle = 'rgba(150,95,10,0.6)';
  x.fill();
  x.strokeStyle = 'rgba(255,236,170,0.8)';
  x.lineWidth = 1.5;
  x.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type GroupId = 'belt' | 'brideV' | 'groomV' | 'wristL' | 'wristR';
type Who = 'bride' | 'groom';

interface Slot {
  pos: Vector3;
  normal: Vector3;
}

interface Holder {
  id: GroupId;
  who: Who;
  bone: Bone;
  slots: Slot[];
  mesh: InstancedMesh;
  /** Gorunen (yerine oturmus) parca sayisi */
  shown: number;
  /** Ucusta olanlar dahil ayrilmis yuva sayisi */
  claimed: number;
  kinds: TakiKind[];
  ribbon?: Mesh;
}

interface Flight {
  /** Ucan parca + etrafindaki isilti (genis planda da secilsin) */
  obj: Group;
  mesh: Mesh;
  from: Vector3;
  holder: Holder | null;
  slot: number;
  kind: TakiKind;
  t: number;
  delay: number;
}

export interface CoupleRefs {
  bride: Character | null;
  groom: Character | null;
}

export class TakiSystem {
  readonly group = new Group();
  private coinGeo = new CylinderGeometry(1, 1, 0.16, 22);
  private ringGeo = new TorusGeometry(1, 0.17, 8, 22);
  private face = coinFaceTexture();
  // Ortam haritasi olmadigi icin tam metalik altin kararir: yari metalik + hafif oz isik, altin sari okunur
  private gold = new MeshStandardMaterial({ map: this.face, metalness: 0.3, roughness: 0.3, emissive: '#6b4300', emissiveIntensity: 0.45 });
  private ringGold = new MeshStandardMaterial({ color: '#f4c443', metalness: 0.35, roughness: 0.28, emissive: '#6b4300', emissiveIntensity: 0.5 });
  private glowGold = new MeshStandardMaterial({ color: '#ffd36b', metalness: 0.3, roughness: 0.25, emissive: '#ffae1f', emissiveIntensity: 1.5 });
  private ribbonMat = new MeshStandardMaterial({ color: '#c3122c', roughness: 0.42, side: DoubleSide });
  private glowMat = new SpriteMaterial({ map: getGlowTexture(), color: '#ffc947', blending: AdditiveBlending, depthWrite: false, transparent: true });
  private holders: Holder[] = [];
  private flights: Flight[] = [];
  private bride: Character | null = null;
  private groom: Character | null = null;
  /** Ucusa cikmis + yerlesmis parcalar (sunucu toplamiyla karsilastirmak icin) */
  private accounted: TakiTotals = { ...EMPTY_TAKI };
  private serverTotals: TakiTotals = { ...EMPTY_TAKI };
  private behindSince = 0;
  private coinSeq = 0;
  private time = 0;
  private initialized = false;
  onLand: ((who: Who, kind: TakiKind, at: Vector3) => void) | null = null;
  /** Gelin/damat gizlenip yeniden gorundugunde takılar kaybolmasin */
  private saved = new Map<GroupId, { shown: number; claimed: number; kinds: TakiKind[] }>();

  // -----------------------------------------------------------------
  //  Gelin / damat baglantisi
  // -----------------------------------------------------------------

  /** Her karede cagrilir; gelin/damat nesnesi degistiyse (mekan degisimi) takılar yeniden takılır */
  setCouple(c: CoupleRefs): void {
    if (c.bride === this.bride && c.groom === this.groom) return;
    for (const h of this.holders) this.saved.set(h.id, { shown: h.shown, claimed: h.claimed, kinds: h.kinds });
    for (const h of this.holders) {
      h.mesh.removeFromParent();
      h.ribbon?.removeFromParent();
      h.ribbon?.geometry.dispose();
      h.mesh.dispose();
    }
    this.holders = [];
    this.bride = c.bride;
    this.groom = c.groom;
    if (c.bride) {
      this.holders.push(this.makeBelt(c.bride));
      this.holders.push(this.makeV(c.bride, 'brideV', 'bride'));
      this.holders.push(this.makeWrist(c.bride, 'L'));
      this.holders.push(this.makeWrist(c.bride, 'R'));
    }
    if (c.groom) this.holders.push(this.makeV(c.groom, 'groomV', 'groom'));
    // Onceki gelinde gorunenleri yeni gelinde de goster (kaybolmasin)
    for (const h of this.holders) {
      const k = this.saved.get(h.id);
      if (k) {
        h.claimed = Math.min(k.claimed, h.slots.length);
        h.shown = Math.min(k.shown, h.claimed);
        h.kinds = k.kinds.slice(0, h.slots.length);
        this.refresh(h);
      }
    }
    // Hedefi kaybolan ucuslar ortada biter
    for (const f of this.flights) if (f.holder && !this.holders.includes(f.holder)) f.holder = null;
    // Gelin-damat gizliyken takılanlar: yuvasi olmayanlari simdi yerlestir
    if (this.holders.length) {
      for (const k of TAKI_KINDS) {
        let placed = 0;
        for (const h of this.holders) for (let i = 0; i < h.claimed; i++) if (h.kinds[i] === k) placed++;
        const inFlight = this.flights.filter((f) => f.kind === k && f.holder).length;
        const missing = this.accounted[k] - placed - inFlight;
        if (missing > 0) this.placeDirect(k, missing, false);
      }
    }
  }

  private boneRest(ch: Character, name: BoneName): Vector3 {
    return restPositions(ch.ap.body)[name];
  }

  private holder(id: GroupId, who: Who, ch: Character, boneName: BoneName, slots: Slot[], ring = false): Holder {
    const mesh = new InstancedMesh(ring ? this.ringGeo : this.coinGeo, ring ? this.ringGold : this.gold, slots.length);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    const bone = ch.bone(boneName);
    bone.add(mesh);
    return { id, who, bone, slots, mesh, shown: 0, claimed: 0, kinds: [] };
  }

  /** Gelinin bel kusagi: iki sira, ortadan kenarlara dogru dolar */
  private makeBelt(ch: Character): Holder {
    const b = beltRing(ch.ap);
    const rest = this.boneRest(ch, 'Spine');
    const angles: number[] = [];
    const perRow = 9;
    for (let i = 0; i < perRow; i++) angles.push(-1.2 + (2.4 * i) / (perRow - 1));
    angles.sort((a, c) => Math.abs(a) - Math.abs(c));
    const slots: Slot[] = [];
    for (const th of angles) {
      for (const row of [0, 1]) {
        const a = th + (row ? 0.13 : 0);
        const y = b.y + (row ? -0.022 : 0.018);
        const pos = new Vector3(b.rx * Math.sin(a), y, b.f * Math.cos(a));
        const normal = new Vector3(Math.sin(a) / b.rx, 0, Math.cos(a) / b.f).normalize();
        pos.addScaledVector(normal, row ? 0.004 : 0.008).sub(rest);
        slots.push({ pos, normal });
      }
    }
    return this.holder('belt', 'bride', ch, 'Spine', slots);
  }

  /** Boyundan gogse inen V seklinde kirmizi takı kurdelesi */
  private makeV(ch: Character, id: GroupId, who: Who): Holder {
    const m = ch.ap.body === 'm';
    const rest = this.boneRest(ch, 'Chest');
    const top = m ? 1.425 : 1.395;
    const bottom = m ? 1.205 : 1.17;
    const topX = m ? 0.068 : 0.06;
    const surf = (x: number, y: number) => {
      const t = torsoFront(ch.ap, y);
      const k = Math.min(0.95, Math.abs(x) / t.rx);
      return new Vector3(x, y, t.f * Math.sqrt(1 - k * k) + 0.006);
    };
    const normalAt = (x: number, y: number) => {
      const t = torsoFront(ch.ap, y);
      return new Vector3(x / (t.rx * t.rx), 0, 1 / Math.max(0.05, t.f)).normalize();
    };
    // Kurdele seridi (iki kol + uc)
    const pos: number[] = [];
    const W = 0.022;
    const strap = (side: number) => {
      const steps = 10;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const a = surf(side * topX * (1 - t0), top + (bottom - top) * t0);
        const c = surf(side * topX * (1 - t1), top + (bottom - top) * t1);
        const dir = c.clone().sub(a).normalize();
        const n = normalAt(a.x, a.y);
        const side2 = new Vector3().crossVectors(dir, n).normalize().multiplyScalar(W);
        const p = [a.clone().add(side2), a.clone().sub(side2), c.clone().add(side2), c.clone().sub(side2)];
        for (const v of [p[0], p[1], p[2], p[1], p[3], p[2]]) pos.push(v.x - rest.x, v.y - rest.y, v.z - rest.z);
      }
    };
    strap(1);
    strap(-1);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const ribbon = new Mesh(g, this.ribbonMat);
    ribbon.visible = false;
    ribbon.frustumCulled = false;
    ch.bone('Chest').add(ribbon);

    // Yuvalar: once uctaki iki altin, sonra sag-sol sirayla yukari
    const slots: Slot[] = [];
    for (let j = 0; j < 2; j++) {
      const y = bottom - 0.012 - j * 0.05;
      const p = surf(0, y).addScaledVector(normalAt(0, y), 0.006);
      slots.push({ pos: p.sub(rest), normal: normalAt(0, y) });
    }
    const per = 7;
    for (let i = 0; i < per; i++) {
      const t = 0.88 - (i * 0.8) / (per - 1);
      for (const side of [1, -1]) {
        const x = side * topX * (1 - t);
        const y = top + (bottom - top) * t;
        const p = surf(x, y).addScaledVector(normalAt(x, y), 0.006);
        slots.push({ pos: p.sub(rest), normal: normalAt(x, y) });
      }
    }
    const h = this.holder(id, who, ch, 'Chest', slots);
    h.ribbon = ribbon;
    return h;
  }

  /** Bilekteki bilezikler (on kol kemigine, el bilegine yakin) */
  private makeWrist(ch: Character, side: 'L' | 'R'): Holder {
    const fore = side === 'L' ? 'L_ForeArm' : 'R_ForeArm';
    const len = restPositions(ch.ap.body)[side === 'L' ? 'L_Hand' : 'R_Hand'].distanceTo(restPositions(ch.ap.body)[fore]);
    const slots: Slot[] = [];
    for (let i = 0; i < 4; i++) slots.push({ pos: new Vector3(0, -len * (0.86 - i * 0.07), 0), normal: UP.clone() });
    return this.holder(side === 'L' ? 'wristL' : 'wristR', 'bride', ch, fore, slots, true);
  }

  private refresh(h: Holder): void {
    for (let i = 0; i < h.shown; i++) {
      const s = h.slots[i];
      const kind = h.kinds[i] ?? 'ceyrek';
      _o.position.copy(s.pos);
      if (kind === 'bilezik') {
        // Halka ekseni on kol boyunca (+Y): torus XY duzleminde, X etrafinda 90 derece cevrilir
        _o.quaternion.setFromAxisAngle(_v.set(1, 0, 0), Math.PI / 2);
        _o.scale.setScalar(0.036 + i * 0.002);
      } else {
        _o.quaternion.setFromUnitVectors(UP, s.normal);
        // Hafif rastgele egim: dizili ama "elle takılmış" gorunsun
        _o.quaternion.multiply(_q.setFromAxisAngle(UP, (i * 1.7) % Math.PI));
        _o.scale.setScalar(COIN_R[kind]);
      }
      _o.updateMatrix();
      h.mesh.setMatrixAt(i, _o.matrix);
    }
    h.mesh.count = h.shown;
    h.mesh.instanceMatrix.needsUpdate = true;
    if (h.ribbon) h.ribbon.visible = h.shown > 0 || h.claimed > 0;
  }

  // -----------------------------------------------------------------
  //  Yuva secimi
  // -----------------------------------------------------------------

  private pick(kind: TakiKind): Holder | null {
    const free = (id: GroupId) => {
      const h = this.holders.find((x) => x.id === id);
      return h && h.claimed < h.slots.length ? h : null;
    };
    if (kind === 'bilezik') {
      const l = free('wristL');
      const r = free('wristR');
      if (l && r) return l.claimed <= r.claimed ? l : r;
      return l ?? r ?? free('belt') ?? free('brideV');
    }
    this.coinSeq++;
    const toGroom = this.coinSeq % 3 === 0;
    const bride = free('belt') ?? free('brideV');
    const groom = free('groomV');
    return toGroom ? (groom ?? bride) : (bride ?? groom);
  }

  private claim(h: Holder, kind: TakiKind): number {
    const i = h.claimed++;
    h.kinds[i] = kind;
    if (h.ribbon) h.ribbon.visible = true;
    return i;
  }

  // -----------------------------------------------------------------
  //  Olaylar
  // -----------------------------------------------------------------

  /** Hediye ile takı: `from` hediye gonderenin konumu (dunya) */
  launch(kind: TakiKind, count: number, from: Vector3): void {
    for (let i = 0; i < count; i++) {
      this.accounted[kind]++;
      const holder = this.pick(kind);
      const slot = holder ? this.claim(holder, kind) : -1;
      const obj = new Group();
      const mesh = new Mesh(kind === 'bilezik' ? this.ringGeo : this.coinGeo, this.glowGold);
      mesh.frustumCulled = false;
      const glow = new Sprite(this.glowMat);
      glow.scale.setScalar(kind === 'bilezik' || kind === 'tam' ? 0.75 : 0.6);
      obj.add(mesh, glow);
      obj.visible = false;
      this.group.add(obj);
      this.flights.push({ obj, mesh, from: from.clone(), holder, slot, kind, t: 0, delay: i * STAGGER_SEC });
    }
  }

  /** Sunucudaki toplamlar (durum guncellemesi). Ilk yuklemede ve kacan olaylarda dogrudan yerlestirir. */
  syncTotals(t: TakiTotals | undefined): void {
    if (!t) return;
    this.serverTotals = { ...t };
    const sum = (x: TakiTotals) => TAKI_KINDS.reduce((a, k) => a + x[k], 0);
    if (sum(t) < sum(this.accounted)) {
      // Oyun sifirlandi
      this.clear();
      return;
    }
    if (!this.initialized) {
      this.initialized = true;
      for (const k of TAKI_KINDS) this.placeDirect(k, t[k]);
    }
  }

  private placeDirect(kind: TakiKind, n: number, count = true): void {
    for (let i = 0; i < n; i++) {
      if (count) this.accounted[kind]++;
      const h = this.pick(kind);
      if (!h) continue;
      this.claim(h, kind);
      h.shown = h.claimed;
      this.refresh(h);
    }
  }

  clear(): void {
    for (const f of this.flights) f.obj.removeFromParent();
    this.flights = [];
    for (const h of this.holders) {
      h.shown = 0;
      h.claimed = 0;
      h.kinds = [];
      this.refresh(h);
    }
    this.accounted = { ...EMPTY_TAKI };
    this.saved.clear();
    this.coinSeq = 0;
  }

  /** Yuvanin guncel dunya konumu */
  private slotWorld(h: Holder, i: number, out: Vector3): Vector3 {
    return h.bone.localToWorld(out.copy(h.slots[Math.min(i, h.slots.length - 1)].pos));
  }

  update(dt: number, camera: Camera, sparkle: (p: Vector3, n: number) => void): void {
    this.time += dt;
    // Kacan olaylar: sunucu toplami birkac saniye ileride kalirsa ucus olmadan yerlestir
    const behind = TAKI_KINDS.some((k) => this.serverTotals[k] > this.accounted[k]);
    if (behind) {
      if (!this.behindSince) this.behindSince = this.time;
      if (this.time - this.behindSince > 3) {
        for (const k of TAKI_KINDS) this.placeDirect(k, this.serverTotals[k] - this.accounted[k]);
        this.behindSince = 0;
      }
    } else this.behindSince = 0;

    const target = new Vector3();
    const camFwd = new Vector3();
    for (const f of this.flights) {
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.t += dt / FLIGHT_SEC;
      if (f.holder) this.slotWorld(f.holder, f.slot, target);
      else {
        // Gelin-damat gorunmuyorsa altin kameraya dogru yukselip parlar
        camera.getWorldDirection(camFwd);
        target.copy(camera.position).addScaledVector(camFwd, 4).addScaledVector(UP, 1.2);
      }
      const t = Math.min(1, f.t);
      const e = t * t * (3 - 2 * t);
      const ctrl = _v.copy(f.from).add(target).multiplyScalar(0.5);
      ctrl.y += Math.max(1.4, f.from.distanceTo(target) * 0.32);
      const a = 1 - e;
      f.obj.position.set(
        a * a * f.from.x + 2 * a * e * ctrl.x + e * e * target.x,
        a * a * f.from.y + 2 * a * e * ctrl.y + e * e * target.y,
        a * a * f.from.z + 2 * a * e * ctrl.z + e * e * target.z,
      );
      f.obj.visible = true;
      f.mesh.rotation.set(this.time * 9 + f.slot, this.time * 5, 0.4);
      // Ucarken buyuk ve parlak (genis planda okunur), inise yaklasirken yuvadaki boyuta kuculur
      const land = Math.max(0, (t - 0.72) / 0.28);
      const fly = f.kind === 'bilezik' ? 0.09 : COIN_R[f.kind] * 2.8;
      const rest = f.kind === 'bilezik' ? 0.04 : COIN_R[f.kind];
      f.mesh.scale.setScalar(fly + (rest - fly) * land);
      f.obj.children[1].scale.setScalar((f.kind === 'bilezik' || f.kind === 'tam' ? 0.75 : 0.6) * (1 - 0.6 * land));
      sparkle(f.obj.position, 1);
      if (f.t >= 1) {
        f.obj.removeFromParent();
        sparkle(target, 14);
        if (f.holder) {
          f.holder.shown = Math.max(f.holder.shown, Math.min(f.holder.claimed, f.slot + 1));
          this.refresh(f.holder);
          this.onLand?.(f.holder.who, f.kind, target.clone());
        } else this.onLand?.('bride', f.kind, target.clone());
      }
    }
    this.flights = this.flights.filter((f) => f.t < 1);
  }

  dispose(): void {
    this.clear();
    for (const h of this.holders) {
      h.mesh.removeFromParent();
      h.mesh.dispose();
      h.ribbon?.removeFromParent();
      h.ribbon?.geometry.dispose();
    }
    this.coinGeo.dispose();
    this.ringGeo.dispose();
    this.gold.dispose();
    this.ringGold.dispose();
    this.face.dispose();
    this.glowGold.dispose();
    this.ribbonMat.dispose();
    this.glowMat.dispose();
  }
}
