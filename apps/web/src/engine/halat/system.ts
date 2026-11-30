import {
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type PerspectiveCamera,
} from 'three';
import type { HalatMember, HalatSnapshot, HalatTeamId } from '@halay/shared';
import { Character, type Side } from '../characters/Character';
import type { BodyType } from '../characters/rig';
import type { TagStyle } from '../characters/nameTag';
import { createCharacterMaterial } from '../dance/system';

/** Bayrak bu uzakliga (m) ulasinca tur biter: zemindeki takim cizgileri */
export const HALAT_LINE = 2.4;
/** Merkezden ilk cekiciye uzaklik ve cekiciler arasi mesafe (m) */
const FIRST = 1.2;
const GAP = 0.92;
/** Gergin ipin yerden yuksekligi */
const ROPE_Y = 0.94;
/** Cekicilerin ipin iki yanina dagilimi */
const SIDE_Z = 0.2;
/** Bos takim cirkin durmasin: en az bu kadar cekici (eksikler koylu dolgu) */
const MIN_PER_TEAM = 3;
const WALK_SPEED = 1.5;
/** Ipin en hizli kayma hizi (m/sn) */
const ROPE_MAX_SPEED = 2.2;

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _d = new Vector3();
const _f = new Vector3();
const _r = new Vector3();

function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / Math.max(1e-4, tau));
}
function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}
function smooth01(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}
function angleLerp(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
/** Takimin "hep birlikte asil" ritmi: vurusun basinda hizli cekis, sonra tutma */
function heavePulse(p: number): number {
  const x = ((p % 1) + 1) % 1;
  return x < 0.4 ? Math.sin((Math.PI * x) / 0.4) ** 2 : 0;
}
const fwdOf = (yaw: number, out: Vector3) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
/** Karakterin sag yonu (karakter +Z'ye bakarken sol eli +X tarafindadir) */
const rightOf = (yaw: number, out: Vector3) => out.set(-Math.cos(yaw), 0, Math.sin(yaw));

// ---------------------------------------------------------------------
//  Ayak: yerde sabit durur, govdeden cok uzaklasinca kucuk bir adimla yetisir
// ---------------------------------------------------------------------
class Foot {
  readonly planted = new Vector3();
  readonly current = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private t = 1;
  private dur = 0.2;
  private lift = 0.07;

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
    const e = smooth01(this.t);
    this.current.lerpVectors(this.from, this.to, e);
    this.current.y = Math.sin(Math.PI * this.t) * this.lift;
    if (this.t >= 1) this.planted.copy(this.to);
  }
}

type PullerState = 'enter' | 'pull' | 'leave';

class Puller {
  readonly ch: Character;
  readonly feet = { L: new Foot(), R: new Foot() };
  /** Govdenin yer noktasi (dunya) */
  readonly pos = new Vector3();
  yaw: number;
  state: PullerState = 'pull';
  slot = 0;
  /** Sira degisiminde akici kayma icin yumusatilmis sira */
  slotPos = 0;
  grip = 1;
  /** Sahneye ilk konumu verildi mi */
  placed = false;
  leftAt = 0;
  name = '';
  avatarUrl: string | undefined;
  joinedAt = 0;
  power = 0;
  readonly phase: number;
  readonly scale: number;
  readonly armLen: number;
  private nextFoot: Side = 'L';
  private airborne = 0;

  constructor(
    readonly id: string,
    readonly team: HalatTeamId,
    readonly seed: number,
    readonly filler: boolean,
    /** Ipin hangi yaninda: +1 kameraya yakin taraf, -1 arka taraf */
    readonly zSide: 1 | -1,
    readonly color: string,
    material: MeshStandardMaterial,
    /** Izleyicinin sectigi cinsiyet */
    readonly body?: BodyType,
  ) {
    this.ch = new Character(seed, 'dancer', material, color, body);
    this.scale = this.ch.ap.scale;
    this.armLen = 0.5 * this.scale;
    this.phase = ((seed % 97) / 97) * 0.08;
    this.yaw = team === 'red' ? Math.PI / 2 : -Math.PI / 2;
  }

  get dir(): number {
    return this.team === 'red' ? 1 : -1;
  }

  placeFeet(): void {
    this.desiredFoot('L', _a);
    this.feet.L.init(_a);
    this.desiredFoot('R', _a);
    this.feet.R.init(_a);
  }

  /** Cekis durusunda ayagin olmasi gereken yer */
  desiredFoot(side: Side, out: Vector3): Vector3 {
    const f = fwdOf(this.yaw, _f);
    const r = rightOf(this.yaw, _r);
    // Ipe yakin taraftaki ayak onde (hamle ayagi), diger ayak arkada ve biraz disarida
    const ropeOnLeft = this.ropeOnLeft();
    const front = (side === 'L') === ropeOnLeft;
    const lat = side === 'L' ? -1 : 1;
    if (this.state === 'pull') {
      out.copy(this.pos).addScaledVector(f, front ? 0.3 : -0.2).addScaledVector(r, lat * (front ? 0.08 : 0.13));
    } else {
      out.copy(this.pos).addScaledVector(r, lat * 0.1);
    }
    return out.setY(0);
  }

  ropeOnLeft(): boolean {
    // Ip z=0'da; karakterin sag yonu ile ipe dogru yonun isareti
    const r = rightOf(this.yaw, _c);
    return r.z * -this.pos.z < 0;
  }

  updateFeet(dt: number, moving: boolean): void {
    this.feet.L.update(dt);
    this.feet.R.update(dt);
    if (this.airborne > 0) return;
    if (this.feet.L.stepping || this.feet.R.stepping) return;
    const thr = moving ? 0.12 : 0.17;
    let worst: Side | null = null;
    let worstD = thr;
    for (const side of ['L', 'R'] as const) {
      const d = this.desiredFoot(side, _a).distanceTo(this.feet[side].planted);
      if (d > worstD || (d > thr && side === this.nextFoot)) {
        worstD = d;
        worst = side;
      }
    }
    if (!worst) return;
    this.desiredFoot(worst, _a);
    // Hareket halindeyken biraz ileri bas (yetisme payi)
    if (moving) _a.addScaledVector(_b.copy(_a).sub(this.feet[worst].planted).setY(0).normalize(), 0.08);
    this.feet[worst].begin(_a, moving ? 0.2 : 0.24, moving ? 0.08 : 0.06);
    this.nextFoot = worst === 'L' ? 'R' : 'L';
  }

  setAirborne(v: number): void {
    this.airborne = v;
  }

  dispose(): void {
    this.ch.dispose();
  }
}

// ---------------------------------------------------------------------
//  Dokular
// ---------------------------------------------------------------------
function ropeTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b48a52';
  g.fillRect(0, 0, 64, 32);
  // Burgulu halat: capraz seritler
  for (let i = -2; i < 6; i++) {
    const x = i * 16;
    const grd = g.createLinearGradient(x, 0, x + 16, 32);
    grd.addColorStop(0, '#d8b479');
    grd.addColorStop(0.5, '#a57a43');
    grd.addColorStop(1, '#6e4d26');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 10, 32);
    g.lineTo(x + 26, 0);
    g.lineTo(x + 16, 0);
    g.closePath();
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

function ribbonTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 160;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 160);
  grd.addColorStop(0, '#ffe066');
  grd.addColorStop(1, '#ffb703');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 160);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 60, 64, 14);
  g.fillRect(0, 96, 64, 14);
  // Catal uc
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.moveTo(0, 160);
  g.lineTo(32, 128);
  g.lineTo(64, 160);
  g.closePath();
  g.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface HalatFocus {
  rope: number;
  /** Ipin ortasinin dunya konumu */
  center: Vector3;
  status: HalatSnapshot['status'];
  winner: HalatTeamId | null;
}

export interface HalatSystemSettings {
  showTags: boolean;
  tagScale: number;
  portrait: boolean;
  visiblePerTeam: number;
}

/**
 * Halat cekme sahnesi: iki takimin cekicileri, ip, ortadaki kurdele (bayrak), zemin cizgileri.
 * Sunucu durumundan (HalatSnapshot) beslenir; ipin konumu ve cekicilerin pozu her karede hesaplanir.
 */
export class HalatSystem {
  readonly group = new Group();
  readonly material = createCharacterMaterial();
  private pullers = new Map<string, Puller>();
  private leaving: Puller[] = [];
  private ropeMat: MeshStandardMaterial;
  private ropeMesh: Mesh;
  private ropeKey = '';
  private readonly ropeGroup = new Group();
  private readonly flag = new Group();
  private ribbonA: Mesh;
  private ribbonB: Mesh;
  private readonly markings = new Group();
  private lineMats: Record<HalatTeamId, MeshStandardMaterial>;
  private pennantMats: Record<HalatTeamId, MeshStandardMaterial>;
  private initialized = false;
  private sideCounter: Record<HalatTeamId, number> = { red: 0, blue: 0 };
  private colors: Record<HalatTeamId, string> = { red: '#e5383b', blue: '#2f80ed' };
  private targetRope = 0;
  /** Gorunen (yumusatilmis) ip kaymasi, metre */
  ropeX = 0;
  private ropeVel = 0;
  private visRopeX = 0;
  private ropeLevel = 1;
  private status: HalatSnapshot['status'] = 'waiting';
  private winner: HalatTeamId | null = null;
  private statusAt = 0;
  private pullTarget: Record<HalatTeamId, number> = { red: 0, blue: 0 };
  private pull: Record<HalatTeamId, number> = { red: 0, blue: 0 };
  private captain: Record<HalatTeamId, string | null> = { red: null, blue: null };
  private lastSwap: Record<HalatTeamId, number> = { red: -1e9, blue: -1e9 };
  private giftAt = new Map<string, number>();
  private joinAt = new Map<string, number>();
  private time = 0;
  settings: HalatSystemSettings = { showTags: true, tagScale: 1, portrait: true, visiblePerTeam: 8 };

  constructor() {
    this.group.name = 'halat';
    // Ip
    const tex = ropeTexture();
    this.ropeMat = new MeshStandardMaterial({ map: tex, roughness: 0.92, color: '#e9d2a8' });
    this.ropeMesh = new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(-1, 1, 0), new Vector3(1, 1, 0)]), 4, 0.025, 6), this.ropeMat);
    this.ropeMesh.castShadow = true;
    this.ropeGroup.add(this.ropeMesh);
    this.group.add(this.ropeGroup);

    // Orta kurdele: iki capraz serit + dugum
    const rt = ribbonTexture();
    const rm = new MeshStandardMaterial({ map: rt, transparent: true, alphaTest: 0.4, side: DoubleSide, roughness: 0.7 });
    const rg = new PlaneGeometry(0.17, 0.46);
    rg.translate(0, -0.23, 0);
    this.ribbonA = new Mesh(rg, rm);
    this.ribbonB = new Mesh(rg, rm);
    this.ribbonB.rotation.y = Math.PI / 2;
    this.ribbonA.castShadow = true;
    const knot = new Mesh(new SphereGeometry(0.05, 12, 10), new MeshStandardMaterial({ color: '#ffc21a', roughness: 0.6 }));
    knot.scale.set(1.3, 1, 1);
    this.flag.add(this.ribbonA, this.ribbonB, knot);
    this.group.add(this.flag);

    // Zemin cizgileri: orta (beyaz) ve iki takim cizgisi
    const lineGeo = (w: number, len: number): BufferGeometry => {
      const g = new PlaneGeometry(w, len);
      g.rotateX(-Math.PI / 2);
      return g;
    };
    const mk = (color: string) => new MeshStandardMaterial({ color, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
    const center = new Mesh(lineGeo(0.07, 3.0), mk('#f4f1ea'));
    center.position.set(0, 0.02, 0);
    center.receiveShadow = true;
    this.lineMats = { red: mk(this.colors.red), blue: mk(this.colors.blue) };
    this.pennantMats = {
      red: new MeshStandardMaterial({ color: this.colors.red, side: DoubleSide, roughness: 0.75 }),
      blue: new MeshStandardMaterial({ color: this.colors.blue, side: DoubleSide, roughness: 0.75 }),
    };
    this.markings.add(center);
    for (const team of ['red', 'blue'] as const) {
      const x = team === 'red' ? -HALAT_LINE : HALAT_LINE;
      const line = new Mesh(lineGeo(0.12, 3.0), this.lineMats[team]);
      line.position.set(x, 0.021, 0);
      line.receiveShadow = true;
      this.markings.add(line);
      // Cizginin arka ucunda takim flamasi
      const pole = new Mesh(new CylinderGeometry(0.022, 0.026, 1.5, 8), new MeshStandardMaterial({ color: '#e8e2d4', roughness: 0.6 }));
      pole.position.set(x, 0.75, -1.65);
      pole.castShadow = true;
      const pg = new PlaneGeometry(0.5, 0.32);
      pg.translate(0.25 * (team === 'red' ? -1 : 1), 0, 0);
      const pennant = new Mesh(pg, this.pennantMats[team]);
      pennant.position.set(x, 1.32, -1.65);
      pennant.castShadow = true;
      pennant.name = `pennant-${team}`;
      this.markings.add(pole, pennant);
    }
    this.group.add(this.markings);
  }

  // -----------------------------------------------------------------
  //  Durum senkronizasyonu
  // -----------------------------------------------------------------

  sync(s: HalatSnapshot): void {
    const now = performance.now() / 1000;
    if (s.status !== this.status || s.winner !== this.winner) this.statusAt = now;
    this.status = s.status;
    this.winner = s.winner;
    this.targetRope = s.rope;
    for (const team of ['red', 'blue'] as const) {
      const t = s.teams[team];
      this.pullTarget[team] = t.pull;
      if (t.color !== this.colors[team]) this.setColor(team, t.color);
      this.syncTeam(team, t.members);
      this.captain[team] = t.members[0] && t.members[0].power > 0 ? t.members[0].userId : null;
    }
    if (!this.initialized) {
      // Ilk durum: herkes yerinde baslar (sayfa yenilemede kimse yuruyerek gelmesin)
      this.initialized = true;
      this.ropeX = this.visRopeX = this.targetRope * HALAT_LINE;
      for (const p of this.pullers.values()) {
        p.state = 'pull';
        p.placed = true;
        p.slotPos = p.slot;
        p.pos.set(this.anchorX(p), 0, p.zSide * SIDE_Z);
        p.placeFeet();
      }
    }
  }

  private setColor(team: HalatTeamId, color: string): void {
    this.colors[team] = color;
    this.lineMats[team].color.set(color);
    this.pennantMats[team].color.set(color);
    // Formalar yeni renkle yeniden olusturulur (yerinde)
    for (const p of [...this.pullers.values()]) {
      if (p.team === team) this.rebuildPuller(p, color, p.body);
    }
  }

  /** Cekiciyi yerinde yeniden kurar (forma rengi ya da karakter cinsiyeti degisti) */
  private rebuildPuller(p: Puller, color: string, body: BodyType | undefined): Puller {
    const q = new Puller(p.id, p.team, p.seed, p.filler, p.zSide, color, this.material, body);
    q.state = p.state;
    q.slot = p.slot;
    q.slotPos = p.slotPos;
    q.pos.copy(p.pos);
    q.name = p.name;
    q.avatarUrl = p.avatarUrl;
    q.joinedAt = p.joinedAt;
    q.power = p.power;
    q.placed = true;
    q.placeFeet();
    q.grip = p.grip;
    p.dispose();
    this.pullers.set(p.id, q);
    this.group.add(q.ch.root);
    return q;
  }

  /**
   * Ekranda kimin cekici olarak duracagi. Kararli secim: guc her an degistigi icin "en guclu N kisi"
   * dogrudan alinirsa karakterler surekli girip cikar. Bunun yerine ekrandakiler kalir, bos yer en
   * gucluyle dolar; degisim takim basina en fazla 4 sn'de bir ve ancak belirgin guc farkiyla olur.
   */
  private chooseVisible(team: HalatTeamId, members: HalatMember[]): HalatMember[] {
    const max = this.settings.visiblePerTeam;
    const byId = new Map(members.map((m) => [m.userId, m]));
    let keep = [...this.pullers.values()]
      .filter((p) => p.team === team && !p.filler && byId.has(p.id))
      .map((p) => byId.get(p.id)!);
    if (keep.length > max) keep = keep.sort((a, b) => b.power - a.power).slice(0, max);
    const kept = new Set(keep.map((m) => m.userId));
    for (const m of members) {
      if (keep.length >= max) break;
      if (!kept.has(m.userId)) {
        keep.push(m);
        kept.add(m.userId);
      }
    }
    const now = performance.now() / 1000;
    if (keep.length >= max && now - this.lastSwap[team] > 4) {
      const best = members.find((m) => !kept.has(m.userId));
      const weakest = keep.reduce<HalatMember | null>((w, m) => (!w || m.power < w.power ? m : w), null);
      if (best && weakest && best.power > weakest.power * 1.5 + 30) {
        keep = keep.filter((m) => m !== weakest);
        keep.push(best);
        this.lastSwap[team] = now;
      }
    }
    return keep;
  }

  private syncTeam(team: HalatTeamId, members: HalatMember[]): void {
    const visible = this.chooseVisible(team, members);
    const want = new Set(visible.map((m) => m.userId));
    // Koylu dolgu: gercek uye azsa
    const fillers = Math.max(0, MIN_PER_TEAM - visible.length);
    for (let k = 0; k < fillers; k++) want.add(`npc-${team}-${k}`);

    for (const [id, p] of this.pullers) {
      if (p.team !== team || want.has(id)) continue;
      this.pullers.delete(id);
      p.state = 'leave';
      p.leftAt = performance.now() / 1000;
      this.leaving.push(p);
    }
    const byId = new Map(visible.map((m) => [m.userId, m]));
    for (const id of want) {
      let p = this.pullers.get(id);
      const m = byId.get(id);
      if (!p) {
        const filler = !m;
        const seed = m ? m.seed : 0x9e3779b1 ^ (id.charCodeAt(id.length - 1) * 2654435761) ^ (team === 'red' ? 17 : 91);
        const zSide: 1 | -1 = this.sideCounter[team]++ % 2 === 0 ? 1 : -1;
        p = new Puller(id, team, seed >>> 0, filler, zSide, this.colors[team], this.material, m?.gender);
        p.state = this.initialized ? 'enter' : 'pull';
        p.grip = this.initialized ? 0 : 1;
        this.pullers.set(id, p);
        this.group.add(p.ch.root);
        if (m && this.initialized) this.joinAt.set(id, performance.now() / 1000);
      }
      if (m && p.body !== m.gender) p = this.rebuildPuller(p, this.colors[team], m.gender);
      if (m) {
        p.name = m.displayName;
        p.avatarUrl = m.avatarUrl;
        p.joinedAt = m.joinedAt;
        p.power = m.power;
      } else {
        p.joinedAt = Number.MAX_SAFE_INTEGER - (p.id.charCodeAt(p.id.length - 1) || 0);
      }
    }
    // Siralama: once katilanlar onde (sabit dizilim), koylu dolgu en arkada
    const list = [...this.pullers.values()].filter((p) => p.team === team);
    list.sort((a, b) => Number(a.filler) - Number(b.filler) || a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
    list.forEach((p, i) => (p.slot = i));
    // Yeni gelenler kendi yerlerinin hizasindan, ipin yan tarafindan yuruyerek gelir
    for (const p of list) {
      if (p.state === 'enter' && !p.placed) {
        p.placed = true;
        p.slotPos = p.slot;
        p.pos.set(this.anchorX(p), 0, p.zSide * 2.4);
        p.yaw = p.zSide > 0 ? Math.PI : 0;
        p.placeFeet();
      }
    }
  }

  private anchorX(p: Puller): number {
    return this.visRopeX - p.dir * (FIRST + p.slotPos * GAP);
  }

  markGift(userId: string): void {
    this.giftAt.set(userId, performance.now() / 1000);
  }

  /** Kullanicinin karakterinin gogus hizasi (kamera yakin plani icin) */
  pullerPosition(userId: string): Vector3 | null {
    const p = this.pullers.get(userId);
    if (!p || p.state === 'leave') return null;
    return new Vector3(p.pos.x, 1.15, p.pos.z);
  }

  /** Takimin on cekicilerinin ortasi */
  teamFront(team: HalatTeamId): Vector3 {
    const dir = team === 'red' ? -1 : 1;
    return new Vector3(this.visRopeX + dir * (FIRST + GAP), 1.1, 0);
  }

  focus(): HalatFocus {
    return { rope: this.targetRope, center: new Vector3(this.visRopeX, ROPE_Y, 0), status: this.status, winner: this.winner };
  }

  get count(): number {
    return this.pullers.size;
  }

  // -----------------------------------------------------------------
  //  Kare guncellemesi
  // -----------------------------------------------------------------

  update(dt: number, beat: number, camera: PerspectiveCamera | null): void {
    this.time += dt;
    const now = performance.now() / 1000;
    const running = this.status === 'running';
    const won = this.status === 'won';

    // Ip konumu: sunucu degerine yay benzeri yaklasma (titremesiz, hafif gecikmeli)
    const target = this.targetRope * HALAT_LINE;
    const k = 18;
    const c = 2 * Math.sqrt(k) * 0.95;
    this.ropeVel += (k * (target - this.ropeX) - c * this.ropeVel) * dt;
    // Ip, cekicilerin yuruyerek yetisebilecegi hizdan hizli kaymaz (yeni turda ortaya donus dahil)
    this.ropeVel = clamp(this.ropeVel, -ROPE_MAX_SPEED, ROPE_MAX_SPEED);
    this.ropeX += this.ropeVel * dt;
    for (const t of ['red', 'blue'] as const) this.pull[t] += (this.pullTarget[t] - this.pull[t]) * damp(dt, 0.4);

    // Takim gerginligi ve ritmik asilma (takimlar sirayla asilir: bir it bir cek hissi)
    const tension: Record<HalatTeamId, number> = {
      red: running ? 0.32 + 0.68 * this.pull.red : this.status === 'waiting' ? 0.06 : 0,
      blue: running ? 0.32 + 0.68 * this.pull.blue : this.status === 'waiting' ? 0.06 : 0,
    };
    const heave: Record<HalatTeamId, number> = {
      red: running ? heavePulse(beat / 2) * (0.35 + 0.65 * this.pull.red) : 0,
      blue: running ? heavePulse(beat / 2 + 0.5) * (0.35 + 0.65 * this.pull.blue) : 0,
    };
    // Ipin kucuk gidip gelmesi (asilma anlarinda)
    const wobble = running ? 0.045 * (heave.blue - heave.red) : 0;
    this.visRopeX = this.ropeX + wobble;

    // Kazanma aninda ip birakilir ve yere duser
    // Yeni turda ip ortaya tasinirken yerde kalir; herkes yerine gecince kaldirilir
    const settling = Math.abs(target - this.ropeX) > 0.25;
    const levelTarget = (won && now - this.statusAt > 0.35) || (settling && this.ropeLevel < 0.5) ? 0 : 1;
    this.ropeLevel += (levelTarget - this.ropeLevel) * damp(dt, levelTarget < this.ropeLevel ? 0.18 : 0.5);
    const ropeH = 0.04 + (ROPE_Y - 0.04) * this.ropeLevel;
    const ropeVib = running ? 0.008 * Math.sin(beat * Math.PI * 2) * (tension.red + tension.blue) : 0;

    // Cekiciler
    const counts = { red: 0, blue: 0 };
    for (const p of this.pullers.values()) counts[p.team] = Math.max(counts[p.team], p.slot + 1);
    for (const p of this.pullers.values()) this.updatePuller(p, dt, beat, now, tension[p.team], heave[p.team], ropeH + ropeVib);
    for (const p of this.leaving) this.updatePuller(p, dt, beat, now, 0, 0, ropeH);
    this.leaving = this.leaving.filter((p) => {
      const gone = now - p.leftAt > 4.5 || Math.abs(p.pos.z) > 5;
      if (gone) p.dispose();
      return !gone;
    });

    // Ip geometrisi (takim boyutu ya da ip yuksekligi degistiginde)
    const key = `${counts.red},${counts.blue},${Math.round(this.ropeLevel * 40)}`;
    if (key !== this.ropeKey) {
      this.ropeKey = key;
      this.buildRope(counts.red, counts.blue, ropeH);
    }
    this.ropeGroup.position.set(this.visRopeX, ropeVib, 0);

    // Kurdele: ipin ortasinda asili, hareketle sallanir
    this.flag.position.set(this.visRopeX, ropeH + ropeVib, 0);
    const swing = clamp(-this.ropeVel * 0.25, -0.5, 0.5) + Math.sin(this.time * 2.3) * 0.06;
    this.flag.rotation.set(0, 0, swing);
    this.flag.visible = this.ropeLevel > 0.15;

    // Flamalar hafif dalgalanir
    for (const o of this.markings.children) {
      if (o.name.startsWith('pennant')) o.rotation.y = Math.sin(this.time * 1.7 + (o.name.endsWith('red') ? 0 : 1.3)) * 0.25;
    }

    this.updateTags(now, camera);
  }

  private updatePuller(p: Puller, dt: number, beat: number, now: number, T: number, heave: number, ropeH: number): void {
    const ch = p.ch;
    const s = p.scale;
    const dir = p.dir;
    const won = this.status === 'won';
    const isWinner = won && this.winner === p.team;
    const isLoser = won && this.winner !== null && this.winner !== p.team;

    // Sira kaymasi
    p.slotPos += clamp(p.slot - p.slotPos, -dt * 1.6, dt * 1.6);

    // Hedef konum ve hareket
    let moving = false;
    const pullYaw = p.team === 'red' ? Math.PI / 2 : -Math.PI / 2;
    if (p.state === 'enter' || p.state === 'leave') {
      const tx = p.state === 'enter' ? this.anchorX(p) : p.pos.x;
      const tz = p.state === 'enter' ? p.zSide * SIDE_Z : p.zSide * 5.5;
      _a.set(tx - p.pos.x, 0, tz - p.pos.z);
      const d = _a.length();
      if (p.state === 'enter' && d < 0.05) {
        p.state = 'pull';
      } else if (d > 1e-3) {
        const step = Math.min(d, WALK_SPEED * dt);
        p.pos.addScaledVector(_a.normalize(), step);
        p.yaw = angleLerp(p.yaw, Math.atan2(_a.x, _a.z), damp(dt, 0.12));
        moving = true;
      }
      p.grip = Math.max(0, p.grip - dt * 3);
      if (p.state === 'enter' && d < 0.6) p.yaw = angleLerp(p.yaw, pullYaw, damp(dt, 0.15));
    }
    if (p.state === 'pull') {
      // Ipi tutan govde ip ile birlikte kayar
      const ax = this.anchorX(p);
      const dx = ax - p.pos.x;
      p.pos.x += Math.abs(dx) > 0.4 ? Math.sign(dx) * Math.min(Math.abs(dx), (ROPE_MAX_SPEED + 0.4) * dt) : dx;
      p.pos.z += (p.zSide * SIDE_Z - p.pos.z) * damp(dt, 0.2);
      moving = Math.abs(this.ropeVel) > 0.15 || Math.abs(p.slot - p.slotPos) > 0.02;
      let yawT = pullYaw;
      if (isWinner) yawT = p.zSide > 0 ? 0 : pullYaw * 0.4; // kazananlar kameraya doner
      p.yaw = angleLerp(p.yaw, yawT, damp(dt, isWinner ? 0.35 : 0.2));
      const gripT = won || this.ropeLevel < 0.5 ? 0 : 1;
      p.grip += clamp(gripT - p.grip, -dt * 4, dt * 2.5);
    }

    // Kazanan sevinci: vurusta zipla
    let jump = 0;
    if (isWinner && now - this.statusAt > 0.5) {
      const c = ((beat + p.phase * 4) % 1 + 1) % 1;
      jump = c < 0.5 ? 0.17 * Math.sin(Math.PI * (c / 0.5)) : 0;
    }
    p.setAirborne(jump);
    p.updateFeet(dt, moving);

    // ---------------- Govde pozu ----------------
    ch.resetPose();
    ch.root.position.copy(p.pos);
    ch.root.rotation.set(0, p.yaw, 0);
    const pulling = p.state === 'pull' && !won;
    const g = pulling ? p.grip : 0;
    const lean = pulling ? (0.06 + 0.42 * T + 0.12 * heave) * g : 0;
    const back = pulling ? (0.03 + 0.24 * T + 0.07 * heave) * g : 0;
    const crouch = pulling ? (0.05 + 0.13 * T + 0.05 * heave) * g : 0;
    const ropeLeft = p.ropeOnLeft();
    const twist = pulling ? (ropeLeft ? 1 : -1) * (0.32 + 0.12 * T) * g : 0;

    let hipY = ch.restHipY * s - crouch + jump;
    let fwdLean = 0;
    if (isLoser && now - this.statusAt > 0.3) {
      // Kaybedenler: yorgun, eller dizlerde
      fwdLean = 0.55 * smooth01((now - this.statusAt - 0.3) / 0.6);
      hipY -= 0.1 * fwdLean;
    }
    if (moving && p.state !== 'pull') hipY -= 0.02;
    ch.setHips(0, hipY, -back);
    ch.rotate('Hips', -lean + fwdLean * 0.5, twist, 0);
    ch.rotate('Spine', lean * 0.18 + fwdLean * 0.35, twist * 0.35, 0);
    ch.rotate('Chest', lean * 0.08 + fwdLean * 0.2, twist * 0.2, 0);
    // Bas: hep ileriye (rakibe) bakar
    ch.rotate('Neck', lean * 0.35 - fwdLean * 0.1, -twist * 0.45, 0);
    ch.rotate('Head', lean * 0.3 + (isLoser ? 0.25 : 0), -twist * 0.25, isWinner ? Math.sin(beat * Math.PI) * 0.08 : 0);
    ch.updateWorld();

    // Bacaklar
    const f = fwdOf(p.yaw, _f);
    for (const side of ['L', 'R'] as const) {
      const ft = p.feet[side];
      _a.copy(ft.current);
      _a.y += 0.085 * s + jump * 0.9;
      ch.solveLeg(side, _a, _b.copy(f));
      ch.orientFoot(side, p.yaw, ft.current.y > 0.01 ? 0.15 : 0, 0);
    }

    // Kollar
    const r = rightOf(p.yaw, _r);
    const sL = ch.worldPos('L_UpperArm', new Vector3());
    const sR = ch.worldPos('R_UpperArm', new Vector3());
    const free = (sh: Vector3, side: number, out: Vector3) => {
      const sw = moving ? Math.sin(this.time * 9 + (side > 0 ? 0 : Math.PI)) * 0.15 : 0;
      return out.copy(sh).addScaledVector(UP, -0.48 * s).addScaledVector(f, 0.04 * s + sw).addScaledVector(r, side * 0.07 * s);
    };
    const pole = (side: number, out: Vector3) => out.copy(UP).multiplyScalar(-0.7).addScaledVector(f, -0.5).addScaledVector(r, side * 0.5);
    let tL = free(sL, -1, new Vector3());
    let tR = free(sR, 1, new Vector3());
    const pL = pole(-1, new Vector3());
    const pR = pole(1, new Vector3());

    if (g > 0.001) {
      // Ipte tutus: ipe yakin el arkada (kalca yaninda), diger el onde capraz
      const reach = p.armLen * 0.97;
      const handOnRope = (sh: Vector3, ahead: number, out: Vector3) => {
        const dy = sh.y - ropeH;
        const dz = sh.z;
        const dmin = Math.sqrt(dy * dy + dz * dz);
        const along = dmin < reach ? Math.sqrt(reach * reach - dmin * dmin) * ahead : 0;
        return out.set(sh.x + dir * along, ropeH, 0);
      };
      const nearIsLeft = ropeLeft;
      const near = handOnRope(nearIsLeft ? sL : sR, 0.3, _c);
      const far = handOnRope(nearIsLeft ? sR : sL, 0.9, _d);
      if (nearIsLeft) {
        tL.lerp(near, g);
        tR.lerp(far, g);
      } else {
        tR.lerp(near, g);
        tL.lerp(far, g);
      }
    } else if (isWinner && now - this.statusAt > 0.4) {
      const wave = Math.sin(beat * Math.PI) * 0.1;
      tL = _c.copy(sL).addScaledVector(UP, 0.44 * s).addScaledVector(r, (-0.14 + wave) * s).addScaledVector(f, 0.08 * s).clone();
      tR = _d.copy(sR).addScaledVector(UP, 0.44 * s).addScaledVector(r, (0.14 + wave) * s).addScaledVector(f, 0.08 * s).clone();
      pL.copy(r).multiplyScalar(-1).addScaledVector(UP, -0.5);
      pR.copy(r).addScaledVector(UP, -0.5);
    } else if (isLoser && now - this.statusAt > 0.5) {
      const kL = ch.worldPos('L_LowerLeg', new Vector3());
      const kR = ch.worldPos('R_LowerLeg', new Vector3());
      tL = kL.addScaledVector(f, 0.07).addScaledVector(UP, 0.05);
      tR = kR.addScaledVector(f, 0.07).addScaledVector(UP, 0.05);
      pL.copy(r).multiplyScalar(-1).addScaledVector(UP, 0.3);
      pR.copy(r).addScaledVector(UP, 0.3);
    } else if (won && this.winner === null) {
      // Berabere: eller belde
      const y = p.pos.y + (ch.restHipY + 0.08) * s;
      tL = _c.copy(p.pos).setY(y).addScaledVector(r, -0.24 * s).addScaledVector(f, 0.02).clone();
      tR = _d.copy(p.pos).setY(y).addScaledVector(r, 0.24 * s).addScaledVector(f, 0.02).clone();
      pL.copy(r).multiplyScalar(-1).addScaledVector(f, -0.5);
      pR.copy(r).addScaledVector(f, -0.5);
    }
    ch.solveArm('L', tL, pL);
    ch.solveArm('R', tR, pR);
  }

  /** Ip: on cekicilerin arasinda gergin duz, son cekiciden sonra yere sarkan kuyruklar */
  private buildRope(nRed: number, nBlue: number, h: number): void {
    const er = FIRST + Math.max(0, nRed - 1) * GAP + 0.55;
    const eb = FIRST + Math.max(0, nBlue - 1) * GAP + 0.55;
    const pts: Vector3[] = [];
    const tail = (e: number, sgn: number) => [
      new Vector3(sgn * (e + 2.4), 0.03, 0.42),
      new Vector3(sgn * (e + 1.7), 0.03, 0.2),
      new Vector3(sgn * (e + 1.0), 0.035, 0.04),
      new Vector3(sgn * (e + 0.45), 0.03 + (h - 0.03) * 0.45, 0),
    ];
    pts.push(...tail(er, -1));
    const straight = 8;
    for (let i = 0; i <= straight; i++) {
      const x = -er + ((er + eb) * i) / straight;
      pts.push(new Vector3(x, h, 0));
    }
    pts.push(...tail(eb, 1).reverse());
    const curve = new CatmullRomCurve3(pts, false, 'centripetal');
    const len = curve.getLength();
    const old = this.ropeMesh.geometry;
    this.ropeMesh.geometry = new TubeGeometry(curve, Math.round(len * 10), 0.031, 8, false);
    old.dispose();
    if (this.ropeMat.map) {
      this.ropeMat.map.repeat.set(len / 0.07, 1);
      this.ropeMat.map.needsUpdate = true;
    }
  }

  private updateTags(now: number, camera: PerspectiveCamera | null): void {
    const st = this.settings;
    const viewH = camera?.fov ? 2 * Math.tan((camera.fov * Math.PI) / 360) : 0.85;
    for (const p of [...this.pullers.values(), ...this.leaving]) {
      if (p.filler) continue;
      const visible = st.showTags && p.state !== 'leave';
      const captain = this.captain[p.team] === p.id;
      const gifted = (this.giftAt.get(p.id) ?? -1e9) > now - 10;
      const style: TagStyle = captain ? 'leader' : gifted ? 'gifter' : 'dancer';
      p.ch.setTag(p.name || 'Misafir', p.seed, style, p.avatarUrl, st.tagScale, visible, captain ? undefined : this.colors[p.team]);
      // Kaptan etiketi komsu etiketlerin ustunde cizilsin
      if (p.ch.tag) p.ch.tag.sprite.renderOrder = captain ? 12 : gifted ? 11 : 10;
      if (!visible || !camera) continue;
      const dist = camera.position.distanceTo(p.pos) + 0.001;
      const base = (captain ? 0.36 : 0.3) * st.tagScale;
      // Yatay ekranda goruntu alani alcak: etiketler oransal olarak biraz daha buyuk
      const k = (st.portrait ? 1 : 1.35) * st.tagScale;
      p.ch.clampTagSize(dist, viewH, base, (captain ? 0.022 : 0.017) * k, (captain ? 0.036 : 0.03) * k);
      // Komsu etiketler ust uste binmesin: sira tek/cift iki seviye; yeni gelen/hediye veren ustte belirgin
      const lvl = p.slot % 2;
      const h = p.ch.tagWorldHeight();
      const fresh = (this.joinAt.get(p.id) ?? -1e9) > now - 6;
      p.ch.setTagOffset(0.02 + lvl * h * 0.92 + (fresh || gifted ? 0.03 : 0));
    }
  }

  dispose(): void {
    for (const p of this.pullers.values()) p.dispose();
    for (const p of this.leaving) p.dispose();
    this.pullers.clear();
    this.leaving = [];
    this.ropeMesh.geometry.dispose();
    this.ropeMat.map?.dispose();
    this.ropeMat.dispose();
    this.material.dispose();
    this.group.removeFromParent();
  }
}
