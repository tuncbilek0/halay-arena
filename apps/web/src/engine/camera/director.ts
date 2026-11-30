import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { CameraMode } from '@halay/shared';
import type { FocusInfo } from '../dance/system';

type ShotId = CameraMode | 'newest' | 'special' | 'coupleClose' | 'tour';

interface Shot {
  pos: Vector3;
  target: Vector3;
  fov: number;
}

const UP = new Vector3(0, 1, 0);
const _fwd = new Vector3();
const _right = new Vector3();
const _rel = new Vector3();

/** Otomatik plan dizisi. 'tour': kamera halkada katilimcilarin onunden gecer, isimleri gorunur (her turda kaldigi yerden) */
const AUTO_SEQUENCE: ShotId[] = ['wide', 'tour', 'orbit', 'dolly', 'leader', 'tour', 'wide', 'low', 'crane', 'tour', 'musicians', 'orbit'];
/** Tur planinda kameranin halka boyunca gecis hizi (m/sn, halka uzerinde) */
const TOUR_SPEED = 1.15;

/**
 * Sinematik kamera yonetmeni.
 * - Elle secilen modda sabit davranir
 * - Otomatik modda plan dizisinde dolasir ve olaylara (yeni halay basi, davul sovu,
 *   sahne sovu, yeni katilim) tepki verir.
 * - Dikey (9:16) ve yatay (16:9) kadrajda zinciri sigdirmak icin mesafeyi hesaplar.
 */
export class CameraDirector {
  readonly pos = new Vector3(0, 7, 16);
  readonly target = new Vector3(0, 1, -2);
  fov = 46;
  private vel = new Vector3();
  private tvel = new Vector3();
  private autoIndex = 0;
  private shotStart = 0;
  /** ref: son bilinen konum; refFn: hareket eden kisinin (orn. yeni gelen) her karede guncel konumu */
  private override: { shot: ShotId; until: number; ref?: Vector3; refFn?: () => Vector3 | null | undefined } | null = null;
  private currentShot: ShotId = 'wide';
  private t = 0;
  /** Tur planinin halkadaki acisi: yalnizca tur surerken ilerler, bir sonraki turda kaldigi yerden devam eder */
  private tourAngle = Math.PI;
  mode: CameraMode = 'wide';
  auto = true;
  interval = 14;
  smoothing = 1.6;
  private initialized = false;

  event(kind: 'leader' | 'musicians' | 'show' | 'join' | 'special' | 'couple' | 'taki', ref?: Vector3 | (() => Vector3 | null | undefined)): void {
    if (!this.auto) return;
    const now = this.t;
    // Daha onemli bir plan surerken kucuk olaylar araya girmesin
    const prio: Record<string, number> = { show: 5, leader: 4, couple: 4, musicians: 3, special: 2, taki: 2, join: 1 };
    if (this.override && this.override.until > now) {
      const cur = this.override.shot;
      const curPrio = cur === 'crane' ? 5 : cur === 'leader' ? 4 : cur === 'musicians' ? 3 : cur === 'special' ? 2 : 1;
      if (prio[kind] < curPrio) return;
    }
    const map: Record<string, [ShotId, number]> = {
      show: ['crane', 6],
      leader: ['leader', 5],
      couple: ['wide', 5],
      musicians: ['musicians', 5],
      special: ['special', 3.5],
      taki: ['coupleClose', 3.4],
      // Yuruyerek gelisin tamami gorunsun
      join: ['newest', 4.2],
    };
    const [shot, dur] = map[kind];
    if (typeof ref === 'function') {
      const p = ref();
      this.override = { shot, until: now + dur, ref: p?.clone(), refFn: ref };
    } else this.override = { shot, until: now + dur, ref: ref?.clone() };
  }

  private fitDistance(halfWidth: number, halfHeight: number, aspect: number, fov: number): number {
    const vf = MathUtils.degToRad(fov) / 2;
    const hf = Math.atan(Math.tan(vf) * aspect);
    return Math.max(halfWidth / Math.tan(hf), halfHeight / Math.tan(vf));
  }

  /**
   * Noktayi (orn. halay basi ve etiketi) yatay kadrajin `frac` oraninin icinde tutar.
   * Kamera uzaklasmaz (karakterler kuculmez); kamera ve hedef birlikte yana kayar.
   */
  private keepInFrame(out: Shot, p: Vector3, aspect: number, frac: number): void {
    _fwd.subVectors(out.target, out.pos);
    _fwd.y = 0;
    if (_fwd.lengthSq() < 1e-6) return;
    _fwd.subVectors(out.target, out.pos).normalize();
    _right.crossVectors(_fwd, UP).normalize();
    _rel.subVectors(p, out.pos);
    const z = _rel.dot(_fwd);
    if (z < 0.5) return;
    const x = _rel.dot(_right);
    const tanH = Math.tan(MathUtils.degToRad(out.fov) / 2) * aspect * frac;
    const excess = Math.abs(x) - z * tanH;
    if (excess <= 0) return;
    const shift = Math.sign(x) * excess;
    out.pos.addScaledVector(_right, shift);
    out.target.addScaledVector(_right, shift);
  }

  /**
   * Halka icin planlar: hedef halkanin merkezi (davul-zurna ve gelin-damat burada), kamera daha
   * yuksekten bakar ki halka ekranda yuvarlak gorunsun ve isimler alt alta yayilsin. Dikeyde
   * telefonun iki yandan kestigi bolge hesaba katilir (halka ortadaki %80'e sigar).
   */
  private composeRing(shot: ShotId, f: FocusInfo, aspect: number, out: Shot, ref?: Vector3): void {
    const portrait = aspect < 1;
    const baseFov = portrait ? 52 : 42;
    out.fov = baseFov;
    const t = this.t;
    const c = f.center;
    const R = f.radius;
    // Genel planlar halkanin dolu kismini cerceveler (acik yayda bos on yari degil)
    const ex = f.extent;
    const gc = new Vector3((ex.minX + ex.maxX) / 2, 0, (ex.minZ + ex.maxZ) / 2);
    const rx = (ex.maxX - ex.minX) / 2;
    const rz = (ex.maxZ - ex.minZ) / 2;
    // Halka + kenardaki dansçilarin kol/etiket payi
    const halfW = (rx + 0.7) / (portrait ? 0.8 : 0.92);
    const at = (elev: number, az: number, dist: number, ty: number) => {
      const e = MathUtils.degToRad(elev);
      // Dikeyde halka merkezini ekranin ~%60'ina indir: ust-soldaki kartlar isimleri kapatmasin
      const lift = portrait ? (0.24 * Math.tan(MathUtils.degToRad(baseFov) / 2) * dist) / Math.max(0.5, Math.cos(e)) : 0;
      out.target.set(gc.x, ty + lift, gc.z);
      out.pos.set(gc.x + Math.sin(az) * Math.cos(e) * dist, Math.sin(e) * dist + 0.4, gc.z + Math.cos(az) * Math.cos(e) * dist);
    };
    const fit = (elev: number) => {
      const e = MathUtils.degToRad(elev);
      // Dikey: halkanin izdusumu + bas ve isim etiketi payi. Halkanin kameraya yakin on kismi
      // perspektifle daha genis gorunur; mesafe on kenara gore hesaplanir (yanlara tasmasin).
      return this.fitDistance(halfW, rz * Math.sin(e) + 1.5, aspect, baseFov) + rz * Math.cos(e) * 0.9;
    };
    switch (shot) {
      case 'wide':
      default: {
        const elev = portrait ? 38 : 30;
        at(elev, 0, fit(elev), 0.75);
        break;
      }
      case 'orbit':
      case 'dolly': {
        // Halkanin etrafinda yavas tam tur
        const elev = portrait ? 33 : 26;
        // Kapali halkada tam tur; acik yayda yalnizca onden saga sola (halay arkadan gorunmesin)
        const az = shot === 'dolly' || !f.ringClosed ? Math.sin(t * (shot === 'dolly' ? 0.15 : 0.1)) * 0.7 : t * 0.07;
        at(elev, az, fit(elev) * 0.97, 0.8);
        break;
      }
      case 'crane': {
        const elev = 64;
        at(elev, t * 0.04, fit(elev) * 0.95, 0.4);
        out.fov = baseFov + 2;
        break;
      }
      case 'low': {
        const elev = portrait ? 14 : 10;
        at(elev, Math.sin(t * 0.08) * 0.25, fit(elev) * 0.8, 1.3);
        out.fov = baseFov + 4;
        break;
      }
      case 'leader':
      case 'newest':
      case 'special': {
        // Dansçilar merkeze baktigi icin yuzleri halkanin icinden gorunur: kamera merkezin
        // ustunde, kisinin karsi tarafinda; yuksekten baktigi icin aradaki dansçilar kapatmaz.
        const p = ref ?? (shot === 'newest' ? f.newest : f.leader) ?? f.leader ?? c;
        const out2 = new Vector3(p.x - c.x, 0, p.z - c.z);
        if (out2.lengthSq() < 0.01) out2.set(0, 0, -1);
        out2.normalize();
        const moving = shot === 'newest';
        const back = Math.min(R * 0.6, 1.6) + (moving ? 1.2 : 0.4);
        out.target.set(p.x, moving ? 1.0 : 1.15, p.z);
        out.pos.set(c.x - out2.x * back, portrait ? (moving ? 3.8 : 3.3) : moving ? 3.4 : 3.0, c.z - out2.z * back);
        out.fov = baseFov - (moving ? 0 : 6);
        break;
      }
      case 'tour': {
        // Kamera merkezin biraz gerisinde ve yukarida, halkanin bir kesimine bakar; aci yavasca ilerler.
        // Dansçilar merkeze baktigi icin yuzleri ve isimleri on taraftan gorunur.
        const a = this.tourAngle;
        const dir = new Vector3(Math.sin(a), 0, Math.cos(a));
        const back = Math.min(R * 0.35, 2.2);
        out.pos.set(c.x - dir.x * back, portrait ? 3.4 : 2.9, c.z - dir.z * back);
        out.target.set(c.x + dir.x * R, 1.15, c.z + dir.z * R);
        out.fov = baseFov - (portrait ? 4 : 8);
        break;
      }
      case 'musicians':
      case 'coupleClose': {
        // Ortadakiler: kamera halkanin onunde, disarida ve yuksekte; on siradaki dansçilarin
        // baslarinin ustunden bakar (aradan gecmez, kapatilmaz)
        const p = shot === 'musicians' ? f.musicians : (ref ?? f.couple);
        const front = c.z + R + (portrait ? 1.6 : 1.2);
        out.target.set(p.x, 1.05, p.z);
        out.pos.set(p.x + Math.sin(t * (shot === 'musicians' ? 0.1 : 0.2)) * 0.4, portrait ? 3.1 : 2.7, Math.max(front, p.z + 2.6));
        out.fov = baseFov - (shot === 'musicians' ? 10 : 14);
        break;
      }
    }
  }

  private compose(shot: ShotId, f: FocusInfo, aspect: number, out: Shot, ref?: Vector3): void {
    if (f.ring) {
      this.composeRing(shot, f, aspect, out, ref);
      return;
    }
    const portrait = aspect < 1;
    const ex = f.extent;
    const cx = (ex.minX + ex.maxX) / 2;
    const cz = (ex.minZ + ex.maxZ) / 2;
    // Uclardaki davul-zurna ve gelin-damat da kadraja girsin. Dikeyde kalabalik zincirin
    // tamamini sigdirmak karakterleri cok kucultur; uclar kismen kadraj disinda kalabilir.
    const rawHalf = (ex.maxX - ex.minX) / 2;
    const halfW = portrait ? Math.min(rawHalf + 1.3, 4.6 + Math.max(0, rawHalf - 3) * 0.75) : rawHalf + 1.6;
    const halfD = (ex.maxZ - ex.minZ) / 2 + 0.6;
    const center = new Vector3(cx, 0, cz);
    const baseFov = portrait ? 52 : 42;
    out.fov = baseFov;
    const t = this.t;
    switch (shot) {
      case 'wide': {
        const elev = MathUtils.degToRad(portrait ? 24 : 17);
        const d = this.fitDistance(halfW, halfD * 0.5 + 1.2, aspect, baseFov) * 0.95 + halfD * 0.3;
        // Hedefi dansçilarin bulundugu arka yaya dogru kaydir: on planda bos zemin kalmasin
        out.target.set(cx, 1.2, cz - halfD * 0.3);
        out.pos.set(cx, Math.sin(elev) * d + 0.6, cz + Math.cos(elev) * d);
        break;
      }
      case 'orbit': {
        const elev = MathUtils.degToRad(portrait ? 22 : 15);
        const d = this.fitDistance(halfW, halfD * 0.5 + 1.2, aspect, baseFov) * 0.88 + halfD * 0.3;
        const az = Math.sin(t * 0.06) * 0.65;
        out.target.set(cx, 1.1, cz);
        out.pos.set(cx + Math.sin(az) * Math.cos(elev) * d, Math.sin(elev) * d + 0.6, cz + Math.cos(az) * Math.cos(elev) * d);
        break;
      }
      case 'crane': {
        const d = this.fitDistance(halfW, halfD + 1, aspect, baseFov) * (portrait ? 0.82 : 0.95);
        const az = t * 0.05;
        out.target.set(cx, 0.6, cz - halfD * 0.15);
        out.pos.set(cx + Math.sin(az) * d * 0.25, d * 0.85 + 2, cz + Math.cos(az) * d * 0.5 + 1);
        out.fov = baseFov + 4;
        break;
      }
      case 'dolly': {
        // Zincirin onunde yanal kayan plan
        const sweep = Math.sin(t * 0.12);
        const r = Math.max(2, f.radius - (portrait ? 4.6 : 3.4));
        const th = sweep * Math.min(1.2, (ex.maxX - ex.minX) / (2 * Math.max(1, f.radius)));
        const back = new Vector3(f.center.x + Math.sin(th) * f.radius, 1.25, f.center.z - Math.cos(th) * f.radius);
        out.target.copy(back);
        out.pos.set(f.center.x + Math.sin(th) * r * 0.2, portrait ? 2.6 : 2.1, f.center.z - Math.cos(th) * r * 0.2 + (portrait ? 3.5 : 2));
        out.fov = baseFov - 4;
        void center;
        break;
      }
      case 'low': {
        const d = this.fitDistance(halfW * 0.8, 2.4, aspect, baseFov) * 0.85;
        out.target.set(cx, 1.9, cz - halfD * 0.2);
        out.pos.set(cx + Math.sin(t * 0.08) * 1.5, 0.55, cz + d * 0.75 + 1);
        out.fov = baseFov + 4;
        break;
      }
      case 'leader':
      case 'newest':
      case 'special': {
        const p = ref ?? (shot === 'newest' ? f.newest : f.leader) ?? f.leader ?? center;
        const inward = new Vector3().subVectors(f.center, p).setY(0);
        if (inward.lengthSq() < 0.01) inward.set(0, 0, 1);
        inward.normalize();
        // Kameraya yakin taraftan bakalim (sahnenin onu +Z)
        const toCam = new Vector3(0, 0, 1);
        const dir = inward.clone().lerp(toCam, 0.35).normalize();
        // Yeni gelen yurudugu icin daha genis cekilir; sabit duranlar (halay basi, ozel dans) daha yakin
        const moving = shot === 'newest';
        const dist = moving ? (portrait ? 5.6 : 4.4) : portrait ? 4.2 : 3.3;
        out.target.set(p.x, moving ? 1.1 : 1.25, p.z);
        out.pos.set(p.x + dir.x * dist, moving ? (portrait ? 2.6 : 2.2) : portrait ? 2.2 : 1.9, p.z + dir.z * dist);
        out.fov = baseFov - (moving ? 2 : 6);
        break;
      }
      case 'coupleClose': {
        // Takı töreni: gelin-damada yakin, hafif kayan plan
        const p = ref ?? f.couple;
        out.target.set(p.x, portrait ? 1.12 : 1.05, p.z);
        out.pos.set(p.x + Math.sin(t * 0.2) * 0.35, portrait ? 1.5 : 1.4, p.z + (portrait ? 2.7 : 2.2));
        out.fov = baseFov - 8;
        break;
      }
      case 'musicians': {
        const m = f.musicians;
        const dist = portrait ? 4.6 : 3.6;
        out.target.set(m.x, 1.25, m.z);
        out.pos.set(m.x + Math.sin(t * 0.1) * 0.8, portrait ? 2.1 : 1.8, m.z + dist);
        out.fov = baseFov - 4;
        break;
      }
    }
    // Genel planlarda halay basi asla kadraj disinda kalmasin (dikeyde uclar kesilebilir, bas kesilmez)
    if (f.leader && (shot === 'wide' || shot === 'orbit' || shot === 'crane' || shot === 'low')) {
      _rel.set(f.leader.x, 1.6, f.leader.z);
      // Dikeyde telefonlar iki yandan ~%9-10 keser: halay basi ve etiketi ortadaki %66'lik bolgede kalsin
      this.keepInFrame(out, _rel.clone(), aspect, portrait ? 0.66 : 0.9);
    }
  }

  update(dt: number, f: FocusInfo, cam: PerspectiveCamera): void {
    this.t += dt;
    const aspect = cam.aspect;
    let shot: ShotId;
    let ref: Vector3 | undefined;
    if (this.override && this.override.until > this.t) {
      shot = this.override.shot;
      if (this.override.refFn) {
        // Hareket eden kisiyi canli izle; kaybolursa son bilinen konumda kal
        const live = this.override.refFn();
        if (live) this.override.ref = (this.override.ref ?? new Vector3()).copy(live);
      }
      ref = this.override.ref;
      if (shot === 'newest' && !f.newest && !ref) shot = 'wide';
      if (shot === 'special' && !ref) shot = f.specials.length ? 'special' : 'wide';
      if (shot === 'special' && !ref) ref = f.specials[0];
    } else if (this.auto) {
      this.override = null;
      if (this.t - this.shotStart > this.interval) {
        this.autoIndex = (this.autoIndex + 1) % AUTO_SEQUENCE.length;
        this.shotStart = this.t;
      }
      shot = AUTO_SEQUENCE[this.autoIndex];
      // Tur yalnizca halkada ve yeterli kalabalikta (yarim dairede kamera arkadan gostermesin)
      if (shot === 'tour' && (!f.ring || !f.ringClosed || f.count < 6)) shot = 'orbit';
      // Kucuk kalabalikta kusbakisi ve yanal plan sikici olabilir
      if (f.count < 3 && (shot === 'crane' || shot === 'dolly')) shot = 'orbit';
      if (!f.leader && shot === 'leader') shot = 'wide';
    } else {
      shot = this.mode;
      if (!f.leader && shot === 'leader') shot = 'wide';
    }
    if (shot === 'tour') this.tourAngle += (TOUR_SPEED / Math.max(2, f.radius)) * dt;
    this.currentShot = shot;

    const desired: Shot = { pos: new Vector3(), target: new Vector3(), fov: this.fov };
    this.compose(shot, f, aspect, desired, ref);

    if (!this.initialized) {
      this.pos.copy(desired.pos);
      this.target.copy(desired.target);
      this.fov = desired.fov;
      this.initialized = true;
    }
    // Kritik sonumlu yay ile yumusak gecis
    // Hareketli kisiyi izlerken kamera daha cevik olsun (yoksa yay gecikmesiyle kadrajdan kacar)
    const st = Math.max(0.2, this.smoothing) * (shot === 'newest' ? 0.45 : 1);
    springTo(this.pos, this.vel, desired.pos, st, dt);
    springTo(this.target, this.tvel, desired.target, st * 0.8, dt);
    this.fov += (desired.fov - this.fov) * (1 - Math.exp(-dt / st));

    cam.position.copy(this.pos);
    cam.lookAt(this.target);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }

  get shot(): ShotId {
    return this.currentShot;
  }
}

function springTo(x: Vector3, v: Vector3, target: Vector3, smoothTime: number, dt: number): void {
  // Unity SmoothDamp benzeri kritik sonumlu yay
  const omega = 2 / smoothTime;
  const xd = omega * dt;
  const exp = 1 / (1 + xd + 0.48 * xd * xd + 0.235 * xd * xd * xd);
  const cx = x.x - target.x;
  const cy = x.y - target.y;
  const cz = x.z - target.z;
  const tx = (v.x + omega * cx) * dt;
  const ty = (v.y + omega * cy) * dt;
  const tz = (v.z + omega * cz) * dt;
  v.x = (v.x - omega * tx) * exp;
  v.y = (v.y - omega * ty) * exp;
  v.z = (v.z - omega * tz) * exp;
  x.x = target.x + (cx + tx) * exp;
  x.y = target.y + (cy + ty) * exp;
  x.z = target.z + (cz + tz) * exp;
}
