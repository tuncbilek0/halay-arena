import { Vector3, type Material } from 'three';
import { Character } from '../characters/Character';
import type { BodyType } from '../characters/rig';
import { FootState } from './feet';
import type { Formation } from './formation';
import { ankaraPose, type DanceStyle, type StepDef } from './styles';

export type DancerState = 'entering' | 'dancing' | 'repositioning' | 'leaving' | 'gone';

export interface ChainFigure {
  variant: string;
  /** 0-1 gecis agirligi */
  w: number;
}

export interface FrameCtx {
  now: number;
  dt: number;
  beat: number;
  bpm: number;
  style: DanceStyle;
  formation: Formation;
  mode: 'travel' | 'place';
  /** Hat ilerleme hizi (m/sn) - sadece halka modunda */
  travelSpeed: number;
  intensity: number;
  figure: ChainFigure | null;
  /** Sahne sovu vb. genel enerji carpani */
  energy: number;
}

export interface SpecialMove {
  variant: string;
  start: number;
  end: number;
  intensity: number;
}

const HW = 0.1; // ayaklar arasi yari genislik
const UP = new Vector3(0, 1, 0);
const _t = new Vector3();
const _p = new Vector3();
const _f = new Vector3();
const _r = new Vector3();
const _k = new Vector3();

function angleLerp(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / Math.max(1e-4, tau));
}

/**
 * Halaydaki tek bir katilimcinin denetleyicisi: durum makinesi (giris, dans,
 * yer degistirme, cikis), ayak planlamasi, govde pozu ve serbest el hedefleri.
 * Kol tutuslari (komsu ile el ele) CharacterSystem tarafinda hesaplanir.
 */
export class Dancer {
  readonly ch: Character;
  state: DancerState = 'entering';
  slot = 0;
  originS = 0;
  originInit = false;
  readonly feet = { L: new FootState(), R: new FootState() };
  readonly pelvis = new Vector3();
  yaw = 0;
  danceW = 0;
  gripReady = 0;
  /** Yurume yolu */
  path: Vector3[] = [];
  readonly walkPos = new Vector3();
  walkYaw = 0;
  walkSpeed = 1.35;
  private gaitTimer = 0;
  private gaitFoot: 'L' | 'R' = 'L';
  private gaitPhase = 0;
  private lastBeat: number | null = null;
  readonly jitter: number;
  readonly amp: number;
  special: SpecialMove | null = null;
  private spinAngle = 0;
  leader = false;
  tail = false;
  /** Arka (ters) sirada: zincirin lider tarafi bu dansçinin solunda */
  mirror = false;
  leftAt = 0;
  enteredAt = 0;
  /** Bu kare icin hesaplanan yonler */
  readonly forward = new Vector3(0, 0, 1);
  readonly right = new Vector3(-1, 0, 0);
  readonly shoulderL = new Vector3();
  readonly shoulderR = new Vector3();
  readonly freeL = new Vector3();
  readonly freeR = new Vector3();
  readonly poleFreeL = new Vector3();
  readonly poleFreeR = new Vector3();
  /** Serbest el tercihi (true ise komsu ile tutusmaz) */
  releaseHands = 0;
  name: string;
  avatarUrl?: string;
  /** Bu oturumda gonderdigi hediye degeri (etiket vurgusu icin) */
  giftValue = 0;
  readonly seed: number;
  readonly userId: string;
  private lookPhase: number;

  /** Izleyicinin sectigi cinsiyet (secmediyse undefined: tohumdan) */
  readonly body: BodyType | undefined;

  constructor(userId: string, name: string, seed: number, material: Material, avatarUrl?: string, body?: BodyType) {
    this.userId = userId;
    this.body = body;
    this.name = name;
    this.seed = seed;
    this.avatarUrl = avatarUrl;
    this.ch = new Character(seed, 'dancer', material, undefined, body);
    const r = ((seed >>> 8) % 1000) / 1000;
    this.jitter = (r - 0.5) * 0.06;
    this.amp = 0.88 + ((seed >>> 4) % 100) / 400;
    this.lookPhase = r * 10;
  }

  get scale(): number {
    return this.ch.ap.scale;
  }

  spawnAt(p: Vector3, yaw: number): void {
    this.walkPos.copy(p);
    this.pelvis.copy(p);
    this.walkYaw = yaw;
    this.yaw = yaw;
    _r.set(-Math.cos(yaw), 0, Math.sin(yaw));
    this.feet.L.place(_p.copy(p).addScaledVector(_r, -HW));
    this.feet.R.place(_p.copy(p).addScaledVector(_r, HW));
  }

  walkTo(points: Vector3[], next: DancerState): void {
    this.path = points.map((p) => p.clone().setY(0));
    this.state = next;
  }

  // -----------------------------------------------------------------
  //  Hareket (konum + ayaklar)
  // -----------------------------------------------------------------

  updateLocomotion(ctx: FrameCtx, targetS: number): void {
    const { dt, formation } = ctx;
    if (!this.originInit) {
      this.originS = targetS;
      this.originInit = true;
    }
    // Sira degisikliklerini yumusak takip et
    this.originS += (targetS - this.originS) * damp(dt, 0.55);

    const walking = this.state === 'entering' || this.state === 'repositioning' || this.state === 'leaving';
    if (walking) {
      this.danceW = Math.max(0, this.danceW - dt * 2.5);
      this.stepWalk(ctx);
    } else if (this.state === 'dancing') {
      this.danceW = Math.min(1, this.danceW + dt * 1.4);
      this.stepDance(ctx);
    }

    const releasing = this.special && (this.special.variant === 'spin' || this.special.variant === 'shimmy') ? 1 : 0;
    this.releaseHands += (releasing - this.releaseHands) * damp(dt, 0.15);
    const ready = this.state === 'dancing' ? this.danceW * (1 - this.releaseHands) : 0;
    this.gripReady += (ready - this.gripReady) * damp(dt, this.state === 'leaving' ? 0.08 : 0.25);

    this.feet.L.update(ctx.now);
    this.feet.R.update(ctx.now);

    // Kalca zemin noktasi: destek ayagina agirlik vererek ayaklarin ortalamasi
    const wl = this.feet.L.swinging ? 0.32 : 0.5;
    const wr = this.feet.R.swinging ? 0.32 : 0.5;
    _p.set(0, 0, 0)
      .addScaledVector(this.feet.L.current, wl)
      .addScaledVector(this.feet.R.current, wr)
      .multiplyScalar(1 / (wl + wr))
      .setY(0);
    if (walking) {
      // Yururken kalca yol konumunu takip eder (ayaklar onu izler)
      _p.lerp(this.walkPos, 0.75);
    }
    this.pelvis.lerp(_p, damp(dt, walking ? 0.05 : 0.09));

    // Yon
    let targetYaw = walking ? this.walkYaw : formation.yaw(this.originS);
    if (this.special?.variant === 'spin' || this.spinAngle !== 0) targetYaw += this.spinAngle;
    if (ctx.figure?.variant === 'don' && !walking) {
      targetYaw += Math.sin((Math.PI * ctx.beat) / 2) * 0.55 * ctx.figure.w;
    }
    this.yaw = angleLerp(this.yaw, targetYaw, damp(dt, this.spinAngle !== 0 ? 0.03 : 0.12));
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.right.set(-this.forward.z, 0, this.forward.x);
    void formation;
  }

  private stepWalk(ctx: FrameCtx): void {
    const { dt, now } = ctx;
    const target = this.path[0];
    if (!target) {
      this.onArrive(ctx);
      return;
    }
    _t.subVectors(target, this.walkPos).setY(0);
    const dist = _t.length();
    const speed = this.walkSpeed * (this.state === 'leaving' ? 1.15 : 1);
    if (dist < 0.06) {
      this.path.shift();
      if (this.path.length === 0) this.onArrive(ctx);
      return;
    }
    _t.normalize();
    const stepLen = Math.min(dist, speed * dt);
    this.walkPos.addScaledVector(_t, stepLen);
    this.walkYaw = angleLerp(this.walkYaw, Math.atan2(_t.x, _t.z), damp(dt, 0.18));

    // Yurume adimlari
    const period = 0.62;
    const dur = 0.3;
    this.gaitPhase += dt / period;
    this.gaitTimer -= dt;
    if (this.gaitTimer <= 0) {
      this.gaitTimer = period / 2;
      this.gaitFoot = this.gaitFoot === 'L' ? 'R' : 'L';
      const side = this.gaitFoot === 'R' ? 1 : -1;
      const f = _f.set(Math.sin(this.walkYaw), 0, Math.cos(this.walkYaw));
      const r = _r.set(-f.z, 0, f.x);
      const remain = Math.min(dist, speed * (dur + period * 0.25));
      _p.copy(this.walkPos).addScaledVector(_t, remain).addScaledVector(r, side * HW);
      this.feet[this.gaitFoot].begin(now, dur, _p, 0.075, 0, f, false);
    }
  }

  private onArrive(ctx: FrameCtx): void {
    if (this.state === 'leaving') {
      this.state = 'gone';
      return;
    }
    if (this.state === 'entering' || this.state === 'repositioning') {
      this.state = 'dancing';
      this.lastBeat = ctx.beat + this.jitter;
      if (!this.enteredAt) this.enteredAt = ctx.now;
    }
  }

  private stepDance(ctx: FrameCtx): void {
    const { style, mode, formation, now, bpm } = ctx;
    const pat = mode === 'travel' ? style.travel : style.place;
    const b = ctx.beat + this.jitter;
    const prev = this.lastBeat;
    this.lastBeat = b;
    if (prev === null || b <= prev || b - prev > 2) return;
    const secPerBeat = 60 / bpm;

    // Donus (spin) ozel hareketi: ayaklari govdenin etrafinda yeniden yerlestir
    const spinning = this.special?.variant === 'spin' || this.spinAngle !== 0;
    if (spinning) {
      const prevHalf = Math.floor(prev * 2);
      const curHalf = Math.floor(b * 2);
      if (curHalf > prevHalf) {
        const foot: 'L' | 'R' = curHalf % 2 === 0 ? 'R' : 'L';
        const side = foot === 'R' ? 1 : -1;
        const yaw = this.yaw + 0.6;
        _r.set(-Math.cos(yaw), 0, Math.sin(yaw));
        formation.point(this.originS, 0, _p).addScaledVector(_r, side * HW);
        this.feet[foot].begin(now, secPerBeat * 0.4, _p, 0.06, 0, this.forward, false);
      }
      return;
    }

    for (const st of pat.steps) {
      const occ = Math.floor((b - st.at) / pat.beats) * pat.beats + st.at;
      if (occ > prev && occ <= b) this.triggerStep(st, ctx, pat.beats, secPerBeat);
    }
  }

  private triggerStep(st: StepDef, ctx: FrameCtx, patBeats: number, secPerBeat: number): void {
    const { formation, style, now } = ctx;
    const foot = this.feet[st.foot];
    const side = st.foot === 'R' ? 1 : -1;
    const durSec = st.dur * secPerBeat;
    const travelAhead = ctx.mode === 'travel' ? ctx.travelSpeed * durSec : 0;
    const predS = this.originS + travelAhead;
    const n = (st.oz ?? 0) + (this.seed % 7) * 0.004 - 0.012;
    // Aynali dansçida "sag" zincirin ters yonudur
    const m = this.mirror ? -1 : 1;
    const neutral = formation.point(predS + m * side * HW, n, _k);
    let lift = st.lift * this.amp * (0.7 + 0.3 * ctx.intensity) * ctx.energy;
    let kick = (st.kick ?? 0) * this.amp * ctx.intensity;
    const sv = this.special?.variant;
    if (sv === 'kick') {
      lift *= 1.9;
      kick = Math.max(kick, 0.34);
    }
    if (ctx.figure?.variant === 'zipla') lift *= 1 + ctx.figure.w * 0.6;

    let target: Vector3;
    if (st.travel) {
      const lead = 0.5 * style.travelPerCycle * (1 - st.dur / patBeats);
      target = formation.point(predS + m * side * HW + lead, n, _p);
    } else if (st.ox !== undefined) {
      target = formation.point(predS + m * (side * HW + st.ox), n, _p);
    } else {
      // Yerinde vurus: ayak cok uzaklastiysa notr konuma don
      target = foot.planted.distanceTo(neutral) > 0.3 ? neutral : _p.copy(foot.planted);
    }
    formation.forward(predS, _f);
    foot.begin(now, durSec, target, lift, kick, _f, !!st.stomp);
  }

  // -----------------------------------------------------------------
  //  Govde pozu + bacak IK
  // -----------------------------------------------------------------

  applyBody(ctx: FrameCtx): void {
    const ch = this.ch;
    const { beat, style, now, dt } = ctx;
    const w = this.danceW * ctx.intensity * this.amp;
    const walking = this.state !== 'dancing';
    const s = this.scale;

    // Ozel donus acisi
    if (this.special?.variant === 'spin') {
      this.spinAngle += dt * ((Math.PI * 2) / (2 * (60 / ctx.bpm)));
    } else if (this.spinAngle !== 0) {
      const next = Math.ceil(this.spinAngle / (Math.PI * 2) - 0.001) * Math.PI * 2;
      this.spinAngle += dt * ((Math.PI * 2) / (2 * (60 / ctx.bpm)));
      if (this.spinAngle >= next) this.spinAngle = 0;
    }

    ch.resetPose();
    ch.root.position.copy(this.pelvis);
    ch.root.rotation.set(0, this.yaw, 0);

    // Kalca yuksekligi
    const pb = beat / style.bouncePeriod - 0.45;
    const pulse = 0.5 + 0.5 * Math.cos(Math.PI * 2 * pb);
    let drop = (style.knee + style.bounce * pulse * ctx.energy) * w;
    let jump = 0;
    const fig = ctx.figure;
    if (fig && !walking) {
      const c4 = ((beat % 4) + 4) % 4;
      if (fig.variant === 'cokme') {
        const sq = c4 >= 1.6 && c4 < 3.8 ? Math.sin(Math.PI * ((c4 - 1.6) / 2.2)) : 0;
        drop += 0.3 * sq * fig.w;
      }
      if (fig.variant === 'zipla') {
        const c2 = ((beat % 2) + 2) % 2;
        jump += c2 > 1 && c2 < 1.6 ? 0.13 * Math.sin(Math.PI * ((c2 - 1) / 0.6)) * fig.w : 0;
      }
    }
    if (this.special?.variant === 'jump') {
      const c = ((beat % 1) + 1) % 1;
      jump += c < 0.55 ? 0.16 * Math.sin(Math.PI * (c / 0.55)) : 0;
    }
    if (walking) drop = 0.025 + 0.015 * Math.abs(Math.sin(this.gaitPhase * Math.PI * 2));
    // Ankara havasi halkasi: ritimle one egilip kalkma (alkis ile ayni dongu)
    const ank = style.id === 'ankara' && !walking ? ankaraPose(beat + this.jitter) : null;
    const bend = ank ? ank.bend * Math.min(1, w + 0.2) : 0;
    drop += bend * 0.09;
    const hipY = ch.restHipY * s - drop + jump;
    ch.setHips(0, hipY, -0.03 * bend * s);

    // Govde donusleri
    const sway = Math.sin(Math.PI * (beat + this.jitter)) * w;
    const lean = walking ? 0.05 : (style.lean + (fig?.variant === 'cokme' ? 0.18 * fig.w : 0)) * Math.min(1, w + 0.3) + bend * 0.46;
    // Egilme govdeden (bel/gogus): kalca dondurulurse etek/entari bacaklarla birlikte bozulur
    ch.rotate('Hips', bend * 0.04, sway * 0.06, sway * 0.05);
    ch.rotate('Spine', lean * 0.55, -sway * 0.03, -sway * 0.035);
    let shimmy = style.shimmy;
    let shFreq = style.shimmyFreq;
    if (fig?.variant === 'omuz') {
      shimmy += 0.22 * fig.w;
      shFreq = 4;
    }
    if (this.special?.variant === 'shimmy') {
      shimmy += 0.25;
      shFreq = 4;
    }
    const sh = Math.sin(Math.PI * 2 * shFreq * (beat + this.jitter)) * shimmy * w;
    ch.rotate('Chest', lean * 0.45, -sway * 0.03, sh * 0.25);
    // Omuz titretme: govend'de omuzlar birlikte, digerlerinde sirayla
    const together = style.grip === 'pinky';
    ch.rotate('L_Shoulder', 0, 0, sh * 0.6);
    ch.rotate('R_Shoulder', 0, 0, together ? -sh * 0.6 : sh * 0.6);
    const nod = Math.sin(Math.PI * 2 * (beat - 0.2)) * style.headNod * w;
    const look = walking ? 0 : Math.sin(now * 0.37 + this.lookPhase) * 0.22 * Math.max(0, Math.sin(now * 0.11 + this.lookPhase * 2));
    ch.rotate('Neck', -lean * 0.4 + nod * 0.4, look * 0.4, 0);
    ch.rotate('Head', nod * 0.6 - lean * 0.2, look * 0.6, -sway * 0.02);
    ch.updateWorld();

    // Bacak IK
    const kneeDir = _k.copy(this.forward).multiplyScalar(1);
    for (const side of ['L', 'R'] as const) {
      const ft = this.feet[side];
      _t.copy(ft.current);
      _t.y += 0.085 * s + (jump > 0 && !ft.swinging ? jump * 0.85 : 0);
      ch.solveLeg(side, _t, kneeDir);
      ch.orientFoot(side, this.yaw, ft.pitch, ft.toe);
    }

    // Omuz konumlari ve serbest el hedefleri
    ch.worldPos('L_UpperArm', this.shoulderL);
    ch.worldPos('R_UpperArm', this.shoulderR);
    this.computeFreeHands(ctx, walking);
  }

  private computeFreeHands(ctx: FrameCtx, walking: boolean): void {
    const f = this.forward;
    const r = this.right;
    const s = this.scale;
    const { beat } = ctx;
    // Varsayilan: kollar asagida, hafif onde
    const swing = walking ? Math.sin(this.gaitPhase * Math.PI * 2) * 0.17 : Math.sin(Math.PI * beat) * 0.05;
    this.freeL.copy(this.shoulderL).addScaledVector(UP, -0.5 * s).addScaledVector(f, 0.05 * s - swing).addScaledVector(r, -0.07 * s);
    this.freeR.copy(this.shoulderR).addScaledVector(UP, -0.5 * s).addScaledVector(f, 0.05 * s + swing).addScaledVector(r, 0.07 * s);
    this.poleFreeL.copy(f).multiplyScalar(-0.6).addScaledVector(r, -0.4).addScaledVector(UP, -0.3);
    this.poleFreeR.copy(f).multiplyScalar(-0.6).addScaledVector(r, 0.4).addScaledVector(UP, -0.3);

    const sv = this.special?.variant;
    if (sv === 'shimmy') {
      // Kollar havada, eller sallaniyor
      const wv = Math.sin(Math.PI * 2 * beat) * 0.12;
      this.freeL.copy(this.shoulderL).addScaledVector(UP, 0.42 * s).addScaledVector(r, (-0.2 + wv) * s).addScaledVector(f, 0.08 * s);
      this.freeR.copy(this.shoulderR).addScaledVector(UP, 0.42 * s).addScaledVector(r, (0.2 + wv) * s).addScaledVector(f, 0.08 * s);
      this.poleFreeL.copy(r).multiplyScalar(-1).addScaledVector(UP, -0.4);
      this.poleFreeR.copy(r).addScaledVector(UP, -0.4);
      return;
    }
    if (sv === 'spin' || this.spinAngle !== 0) {
      this.handsOnHips(f, r, s);
      return;
    }
    if (ctx.style.id === 'ankara' && !walking) {
      // Ankara havasi: egikken diz onunde, dogrulurken gogus hizasinda, son vurusta bas ustunde alkis
      const b = beat + this.jitter;
      const ph = ankaraPose(b);
      const open = 0.5 - 0.5 * Math.cos(Math.PI * 2 * b);
      const sep = (0.025 + 0.19 * open) * s;
      _t.copy(this.shoulderL).add(this.shoulderR).multiplyScalar(0.5);
      _t.addScaledVector(f, ph.fwd * s).addScaledVector(UP, ph.up * s);
      const w = Math.min(1, this.danceW);
      this.freeL.lerp(_p.copy(_t).addScaledVector(r, -sep), w);
      this.freeR.lerp(_p.copy(_t).addScaledVector(r, sep), w);
      const high = ph.up > 0.1;
      this.poleFreeL.copy(r).multiplyScalar(-0.8).addScaledVector(UP, high ? -0.3 : -0.7).addScaledVector(f, high ? 0 : -0.25);
      this.poleFreeR.copy(r).multiplyScalar(0.8).addScaledVector(UP, high ? -0.3 : -0.7).addScaledVector(f, high ? 0 : -0.25);
      return;
    }
    if (ctx.style.grip === 'clap' && !walking && !this.leader) {
      // Cepikli halay: eller serbest, vuruslarda gogus onunde el cirpma
      const open = 0.5 - 0.5 * Math.cos(Math.PI * 2 * (beat + this.jitter));
      const sep = (0.03 + 0.17 * open) * s;
      _t.copy(this.shoulderL).add(this.shoulderR).multiplyScalar(0.5);
      _t.addScaledVector(f, 0.3 * s).addScaledVector(UP, (-0.12 + 0.1 * open) * s);
      const w = Math.min(1, this.danceW);
      this.freeL.lerp(_p.copy(_t).addScaledVector(r, -sep), w);
      this.freeR.lerp(_p.copy(_t).addScaledVector(r, sep), w);
      this.poleFreeL.copy(r).multiplyScalar(-0.8).addScaledVector(UP, -0.7);
      this.poleFreeR.copy(r).multiplyScalar(0.8).addScaledVector(UP, -0.7);
      return;
    }
    if (this.leader && !walking) {
      // Halay basi: sag elde mendil, havada daire cizer
      const a = Math.PI * beat;
      this.freeR
        .copy(this.shoulderR)
        .addScaledVector(UP, (0.42 + 0.06 * Math.sin(a * 2)) * s)
        .addScaledVector(r, (0.18 + 0.12 * Math.sin(a)) * s)
        .addScaledVector(f, (0.16 + 0.1 * Math.cos(a)) * s);
      this.poleFreeR.copy(r).addScaledVector(UP, -0.5).addScaledVector(f, -0.2);
    }
    if (this.tail && !walking) {
      // Son kisi: bos eli belde (aynali sirada sag el)
      const y = this.pelvis.y + (this.ch.restHipY + 0.1) * s;
      if (this.mirror) {
        this.freeR.copy(this.pelvis).setY(y).addScaledVector(r, 0.25 * s).addScaledVector(f, 0.02 * s);
        this.poleFreeR.copy(r).addScaledVector(f, -0.5);
      } else {
        this.freeL.copy(this.pelvis).setY(y).addScaledVector(r, -0.25 * s).addScaledVector(f, 0.02 * s);
        this.poleFreeL.copy(r).multiplyScalar(-1).addScaledVector(f, -0.5);
      }
    }
  }

  private handsOnHips(f: Vector3, r: Vector3, s: number): void {
    const y = this.ch.restHipY * s + 0.08 * s;
    this.freeL.copy(this.pelvis).setY(y).addScaledVector(r, -0.24 * s).addScaledVector(f, 0.02 * s);
    this.freeR.copy(this.pelvis).setY(y).addScaledVector(r, 0.24 * s).addScaledVector(f, 0.02 * s);
    this.poleFreeL.copy(r).multiplyScalar(-1).addScaledVector(f, -0.5);
    this.poleFreeR.copy(r).addScaledVector(f, -0.5);
  }

  dispose(): void {
    this.ch.dispose();
  }
}
