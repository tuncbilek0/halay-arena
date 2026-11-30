import { Group, MathUtils, MeshStandardMaterial, Vector3, type Camera, type PerspectiveCamera, type SpriteMaterial } from 'three';
import type { ActiveEffect, FormationId, GameStateSnapshot, Participant, VenueId } from '@halay/shared';
import { neighborHits } from '../../audio/patterns';
import { Character } from '../characters/Character';
import { createDrumSet, createZurna, Mendil, type DrumSet } from '../characters/props';
import { Dancer, type FrameCtx } from './dancer';
import { Formation } from './formation';
import { CenterPicker, SpoonDancer } from './ankara';
import { styleOf, type StyleId } from './styles';

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _tv = new Vector3();
const _td = new Vector3();
const _tr = new Vector3();

/** Ayni anda gorunen en fazla isim (halay basi dahil) */
const TAG_CAP_PORTRAIT = 9;
const TAG_CAP_LANDSCAPE = 14;
/** Sirayla gosterilen grup degisim suresi (sn) */
const TAG_CYCLE_SEC = 4;
/** Yeni katilanin / hediye gonderenin isminin one cikarildigi sure (sn) */
const TAG_JOIN_SEC = 8;
const TAG_GIFT_SEC = 10;

export interface TagBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const _b = new Vector3();
const _g = new Vector3();
const _ga = new Vector3();
const _gb = new Vector3();
const _f = new Vector3();
const _pa = new Vector3();
const _pb = new Vector3();
const _t = new Vector3();
const _u = new Vector3();

export interface SystemSettings {
  style: StyleId;
  /** Ankara havasi modu: el cirpan halka (el tutulmaz, halka donmez), ortada kasikla oynayan iki kisi */
  ankara?: { rotateSec: number; giftSec: number; topGifterCenter?: boolean; fair?: boolean } | null;
  formation: FormationId;
  intensity: number;
  showTags: boolean;
  tagScale: number;
  musicians: boolean;
  couple: boolean;
  portrait: boolean;
  /** Gercek katilimci azken zinciri dolduran isimsiz koylu dansci sayisi */
  filler: number;
  venue: VenueId;
  /** Yayin arayuzu kartlarinin ekrandaki alanlari (NDC); isim etiketleri buralara yerlesmez */
  tagBlockers?: readonly TagBox[];
}

/**
 * Yayin ekrani kartlarinin kapladigi bolgeler (NDC, -1..1). Tasarim olcusu dikeyde 1080x1920,
 * yatayda 1920x1080; OverlayApp'teki yerlesimle ayni tutulmalidir.
 */
const ndcBox = (x0: number, y0: number, x1: number, y1: number, W: number, H: number): TagBox => ({
  x0: (x0 / W) * 2 - 1,
  x1: (x1 / W) * 2 - 1,
  y0: 1 - (y1 / H) * 2,
  y1: 1 - (y0 / H) * 2,
});
export const HUD_TAG_BLOCKERS = {
  // Sol kolon: ust cubuk, son katilan, halay basi, begeni, katilim cagrisi
  // Spiker altyazisi (728+) gecici oldugu icin dahil degil: isimlere yer kalsin
  portrait: [ndcBox(120, 280, 690, 715, 1080, 1920)] as readonly TagBox[],
  landscape: [ndcBox(30, 120, 600, 560, 1920, 1080)] as readonly TagBox[],
};

export interface FocusInfo {
  center: Vector3;
  radius: number;
  leader: Vector3 | null;
  newest: Vector3 | null;
  newestAt: number;
  musicians: Vector3;
  couple: Vector3;
  count: number;
  extent: { minX: number; maxX: number; minZ: number; maxZ: number };
  specials: Vector3[];
  /** Halka dizilisi: kamera halkayi (acikken dolu yayi ve ortadakileri) cerceveler */
  ring: boolean;
  /** Halka kapali mi (acikken kamera arkadan gostermesin diye tam tur donmez) */
  ringClosed: boolean;
}

/** Halka modunda ortadaki davul-zurna ile gelin-damadin merkezden yana uzakligi (m) */
const RING_CENTER_SPLIT = 0.95;

/** Ortak karakter malzemesi (tum karakterler tek program, vertex renkli) */
export function createCharacterMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.0 });
}

/**
 * Tum karakterleri yoneten sistem: zincir senkronizasyonu (oyun durumu -> dansçilar),
 * kare kare dans, el ele tutusma IK'si, muzisyenler ve gelin-damat.
 */
export class CharacterSystem {
  readonly group = new Group();
  readonly formation = new Formation();
  readonly material = createCharacterMaterial();
  readonly dancers = new Map<string, Dancer>();
  private order: Dancer[] = [];
  private leaving: Dancer[] = [];
  private mendil = new Mendil();
  private mendilOwner: Dancer | null = null;
  private drummer: Character;
  private zurnaci: Character;
  private drum: DrumSet;
  private zurna: Group;
  private bride!: Character;
  private groom: Character;
  private newest: Dancer | null = null;
  private spawnCounter = 0;
  private lastSyncAt = 0;
  private effects: ActiveEffect[] = [];
  private serverOffset = 0;
  private musicianYaw = 0;
  private coupleSpin = 0;
  /** Takı takildiginda gelin/damadin kisa tesekkur (bas egme) animasyonu: 0..1 ilerleme, <0 pasif */
  private nod = { bride: -1, groom: -1 };
  drummerLabel = 'Davulcu';
  zurnaLabel = 'Zurnacı';
  drumSolo = false;
  zurnaSolo = false;
  settings: SystemSettings = {
    style: 'duz',
    formation: 'arc',
    intensity: 1,
    showTags: true,
    tagScale: 1,
    musicians: true,
    couple: true,
    portrait: true,
    filler: 8,
    venue: 'village',
  };
  private brideVenue: 'normal' | 'kina' = 'normal';
  // Ankara havasi
  private picker = new CenterPicker();
  private center: SpoonDancer[] = [];
  private centerLeaving: SpoonDancer[] = [];
  private giftSeen = new Map<string, number>();
  private lastPickAt = 0;
  private centerKey = '';
  /** Ortadakiler degisince (yayin arayuzu karti icin) */
  onCenterChange: ((ids: string[]) => void) | null = null;
  private lastState: GameStateSnapshot | null = null;
  private appliedFiller = -1;

  constructor() {
    this.drummer = new Character(0xd4a11, 'drummer', this.material);
    this.zurnaci = new Character(0x2a7e3, 'zurna', this.material);
    this.bride = new Character(0xb21de, 'bride', this.material);
    this.groom = new Character(0x6900d, 'groom', this.material);
    for (const c of [this.drummer, this.zurnaci, this.bride, this.groom]) this.group.add(c.root);

    this.drum = createDrumSet();
    this.drum.drum.position.set(0.02, -0.1, 0.3);
    this.drummer.attach('Chest', this.drum.drum);
    this.drum.tokmak.position.set(0, -0.075, 0.025);
    this.drum.tokmak.rotation.set(1.2, 0, 0);
    this.drummer.attach('R_Hand', this.drum.tokmak);
    this.drum.cubuk.position.set(0, -0.075, 0.02);
    this.drum.cubuk.rotation.set(1.1, 0, 0);
    this.drummer.attach('L_Hand', this.drum.cubuk);

    this.zurna = createZurna();
    this.zurna.position.set(0, 0.06, 0.115);
    this.zurna.rotation.set(2.15, 0, 0);
    this.zurnaci.attach('Head', this.zurna);
    this.mendil.mesh.position.set(0, -0.085, 0.03);
    this.mendil.mesh.rotation.set(0, Math.PI / 2, 0);
  }

  // -----------------------------------------------------------------
  //  Oyun durumu senkronizasyonu
  // -----------------------------------------------------------------

  private synced = false;

  /** Gercek zincir + (gerekirse) sona eklenen koylu (NPC) dansçilar */
  private withFillers(chain: Participant[]): Participant[] {
    const n = Math.max(0, Math.min(30, this.settings.filler) - chain.length);
    if (n === 0) return chain;
    const npcs: Participant[] = Array.from({ length: n }, (_, i) => ({
      userId: `npc-${i}`,
      uniqueId: '',
      displayName: '',
      seed: (Math.imul(i + 1, 2654435761) ^ 0x51ed27) >>> 0,
      joinedAt: 0,
      lastActiveAt: 0,
      giftValue: 0,
      source: 'test' as const,
    }));
    return [...chain, ...npcs];
  }

  sync(rawState: GameStateSnapshot): void {
    this.lastState = rawState;
    this.appliedFiller = this.settings.filler;
    const state = { ...rawState, chain: this.withFillers(rawState.chain) };
    this.serverOffset = state.serverTime - Date.now();
    this.effects = state.effects;
    const now = this.clock();
    // Ilk senkronda (sayfa acilisi / OBS yenilemesi) mevcut katilimcilar yerinde baslar
    const instant = !this.synced;
    this.synced = true;
    // Hediye takibi (dansçidan bagimsiz: ortadakiler icin de)
    for (const p of state.chain) {
      const prev = this.giftSeen.get(p.userId);
      if (!instant && prev !== undefined && p.giftValue > prev) this.giftAt.set(p.userId, now);
      this.giftSeen.set(p.userId, p.giftValue);
    }
    // Ankara havasi: ortadaki iki kisi halkadan cikar (ayni kisi iki karakter olmaz)
    const returning = new Map<string, { pos: Vector3; yaw: number }>();
    let ring = state.chain;
    if (this.settings.ankara) {
      const pick = this.pickCenter(state.chain, now);
      ring = state.chain.filter((p) => p.userId !== pick.a && p.userId !== pick.b);
      this.syncCenter(state.chain, pick, instant, returning);
    } else if (this.center.length) {
      this.clearCenter(state.chain, returning);
    }
    this.ankaraApplied = !!this.settings.ankara;
    if (instant) {
      const style = styleOf(this.settings.style);
      this.formation.centerFigures = this.centerFigures();
      this.formation.update(30, ring.length, this.ringSpacing(style.spacing), this.settings.formation, 0, this.settings.portrait);
      this.formation.spacing = style.spacing;
    }
    const ids = new Set(ring.map((p) => p.userId));

    // Ayrilanlar
    for (const [id, d] of this.dancers) {
      if (!ids.has(id) && d.state !== 'leaving' && d.state !== 'gone') this.startLeaving(d, now);
    }
    // Katilanlar ve sira guncellemeleri
    const newOrder: Dancer[] = [];
    let burst = 0;
    ring.forEach((p, k) => {
      let d = this.dancers.get(p.userId);
      // Izleyici karakter cinsiyetini degistirdi: karakter yerinde yeniden kurulur (dans ediyorsa ayni yerde, yuruyorsa kaldigi yerden)
      let rebuilt: { pos: Vector3; yaw: number } | null | undefined;
      if (d && d.state !== 'leaving' && d.state !== 'gone' && d.body !== p.gender) {
        rebuilt = d.state === 'dancing' ? null : { pos: d.pelvis.clone(), yaw: d.yaw };
        this.removeDancer(d);
        d = undefined;
      }
      if (!d || d.state === 'leaving' || d.state === 'gone') {
        if (d) this.removeDancer(d);
        const back = returning.get(p.userId) ?? rebuilt ?? undefined;
        d = this.createDancer(p, k, ring.length, burst++, (instant && !back) || rebuilt === null, back);
        if (!instant && rebuilt === undefined && !returning.has(p.userId) && !p.userId.startsWith('npc-')) {
          this.newest = d;
          this.joinAt.set(p.userId, now);
        }
      } else {
        const moved = Math.abs(d.slot - k);
        if (moved > 2 && d.state === 'dancing') this.reposition(d, k, ring.length);
      }
      d.slot = k;
      d.name = p.displayName;
      d.avatarUrl = p.avatarUrl;
      // Not: hediye zamani (giftAt) yukarida giftSeen ile tutulur; burada guncellenmez. Karakter yeniden
      // kurulurken (ortadan donus) "yeni hediye" sanilirsa iki hediye gonderen ortada surekli yer degistirir.
      d.giftValue = p.giftValue;
      newOrder.push(d);
    });
    this.order = newOrder;
    const ank = !!this.settings.ankara;
    this.order.forEach((d, i) => {
      // Ankara havasinda halkada halay basi / mendil yok (meydanin yildizi ortada)
      d.leader = i === 0 && !ank;
      d.tail = i === this.order.length - 1 && this.order.length > 1 && !ank;
    });
    // Mendil yeni halay basina gecer
    const leader = ank ? null : (this.order[0] ?? null);
    if (leader !== this.mendilOwner) {
      this.mendil.mesh.removeFromParent();
      if (leader) leader.ch.attach('R_Hand', this.mendil.mesh);
      this.mendilOwner = leader;
    }
    // Muzisyen etiketleri (solo durumu update() icinde etkin efektlerden hesaplanir)
    this.drummerLabel = state.musicians.drummer.label;
    this.zurnaLabel = state.musicians.zurna.label;
    this.lastSyncAt = now;
  }

  private entrance(count: number, burst: number): Vector3 {
    const f = this.formation;
    const jitter = ((this.spawnCounter++ * 0.7) % 3) - 1.5;
    if (f.kind === 'arc') {
      // Zincirin sonuna en yakin yandan, arka taraftan gelir (kimsenin icinden gecmez)
      const tail = f.point(f.slotS(Math.max(0, count - 1)), 0, new Vector3());
      const side = tail.x >= f.center.x ? 1 : -1;
      const R = f.outerRadius();
      return new Vector3(f.center.x + side * (R + 4.5 + burst * 0.5), 0, Math.min(tail.z, f.center.z) - 1.5 + jitter);
    }
    const tailS = f.slotS(Math.max(0, count - 1));
    return f.point(tailS - 1.5, -6 - burst * 0.4, new Vector3()).add(new Vector3(jitter * 0.3, 0, 0));
  }

  private createDancer(p: Participant, k: number, count: number, burst: number, instant = false, from?: { pos: Vector3; yaw: number }): Dancer {
    const d = new Dancer(p.userId, p.displayName, p.seed, this.material, p.avatarUrl, p.gender);
    d.slot = k;
    this.dancers.set(p.userId, d);
    this.group.add(d.ch.root);
    const slotPoint = this.formation.point(this.formation.slotS(k), 0, new Vector3());
    if (instant) {
      d.spawnAt(slotPoint, this.formation.yaw(this.formation.slotS(k)));
      d.originS = this.formation.slotS(k);
      d.originInit = true;
      d.state = 'dancing';
      d.danceW = 1;
      d.gripReady = 1;
      return d;
    }
    if (from) {
      // Ortadan halkadaki yerine yurur (halkanin icinden, kimsenin arasindan gecmez)
      d.spawnAt(from.pos, from.yaw);
      d.walkTo([slotPoint], 'entering');
      d.walkSpeed = 1.4;
      return d;
    }
    const start = this.entrance(count, burst);
    const outside = this.formation.point(this.formation.slotS(k), -1.3, new Vector3());
    d.spawnAt(start, Math.atan2(slotPoint.x - start.x, slotPoint.z - start.z));
    d.walkTo([outside, slotPoint], 'entering');
    d.walkSpeed = 1.5 + Math.min(1.2, burst * 0.08);
    return d;
  }

  private reposition(d: Dancer, k: number, count: number): void {
    void count;
    // Zincirin disindan dolasarak yeni yerine yuru (baskalarinin icinden gecmez)
    const f = this.formation;
    const fromS = d.originS;
    const toS = f.slotS(k);
    const pts: Vector3[] = [];
    if (f.kind === 'arc') {
      // Yayin ic tarafindan (bos alan) yuru: once ice adim, ic yay boyunca, sonra yerine
      const lead = f.slotS(0);
      const inner = (s: number) => f.point(Math.min(s, lead + 0.4), Math.min(0.95, 0.5 + f.R * 0.08), new Vector3());
      const fromRow0 = Math.max(Math.min(fromS, lead), f.slotS(Math.min(f.count, 36) - 1));
      pts.push(inner(fromRow0));
      const n = Math.max(2, Math.ceil(Math.abs(toS - fromRow0) / 1.2));
      for (let i = 1; i <= n; i++) pts.push(inner(fromRow0 + ((toS - fromRow0) * i) / n));
    } else {
      const n = Math.max(2, Math.ceil(Math.abs(toS - fromS) / 1.2));
      for (let i = 0; i <= n; i++) {
        const s = fromS + ((toS - fromS) * i) / n;
        pts.push(f.point(s, -1.1, new Vector3()));
      }
    }
    pts.push(f.point(toS, 0, new Vector3()));
    d.walkPos.copy(d.pelvis);
    d.walkYaw = d.yaw;
    d.walkSpeed = 2.2;
    d.walkTo(pts, 'repositioning');
    d.originS = toS;
  }

  private startLeaving(d: Dancer, now: number): void {
    const f = this.formation;
    const { s } = f.toLine(d.pelvis);
    let path: Vector3[];
    if (f.kind === 'arc') {
      // Yayin icine adim at, acik on taraftan cik (diger dansçilarin icinden gecmez)
      const side = d.pelvis.x >= f.center.x ? 1 : -1;
      const R = f.R;
      path = [
        f.point(s, 0.7, new Vector3()),
        new Vector3(f.center.x + side * R * 0.45, 0, f.center.z + R * 0.95),
        new Vector3(f.center.x + side * (f.outerRadius() + 7), 0, f.center.z + R * 1.1),
      ];
    } else {
      path = [f.point(s, -1.4, new Vector3()), f.point(s, -9, new Vector3())];
    }
    d.walkPos.copy(d.pelvis);
    d.walkYaw = d.yaw;
    d.walkSpeed = 1.7;
    d.walkTo(path, 'leaving');
    d.leftAt = now;
    this.leaving.push(d);
    if (this.newest === d) this.newest = null;
  }

  private removeDancer(d: Dancer): void {
    if (this.mendilOwner === d) {
      this.mendil.mesh.removeFromParent();
      this.mendilOwner = null;
    }
    this.dancers.delete(d.userId);
    this.leaving = this.leaving.filter((x) => x !== d);
    d.dispose();
  }

  // -----------------------------------------------------------------
  //  Kare guncellemesi
  // -----------------------------------------------------------------

  /** Saat kaynagi (testlerde ve ileri sarmada degistirilebilir) */
  clock: () => number = () => performance.now() / 1000;

  update(dt: number, beat: number, bpm: number, camera: Camera | null): void {
    const now = this.clock();
    const st = this.settings;
    const style = styleOf(st.style);
    // Koylu sayisi ayari degistiyse zinciri yeniden kur
    if (this.lastState && st.filler !== this.appliedFiller) this.sync(this.lastState);
    // Ankara havasi: ortadakilerin sirasi zamanla degisir (durum guncellemesi olmasa da); mod degisince de yeniden kur
    if (this.lastState && (!!st.ankara !== this.ankaraApplied || (st.ankara && now - this.lastPickAt > 0.5))) {
      this.lastPickAt = now;
      if (!!st.ankara !== this.ankaraApplied) this.sync(this.lastState);
      else {
        const chain = this.withFillers(this.lastState.chain);
        if (this.centerKeyOf(this.picker.pick(chain, now, st.ankara!, this.giftAt, this.activeSpecial(), this.lastState.giftBoard)) !== this.centerKey) this.sync(this.lastState);
      }
    }
    // Kina gecesinde gelin bindalli ve al duvakla gorunur
    const wantBride = st.venue === 'kina' ? 'kina' : 'normal';
    if (wantBride !== this.brideVenue) this.rebuildBride(wantBride);
    const serverNow = Date.now() + this.serverOffset;
    const active = this.effects.filter((e) => e.startedAt <= serverNow + 200 && e.endsAt > serverNow - 600);

    // Toplu figur (zincir kanali)
    let figure: FrameCtx['figure'] = null;
    const fe = active.find((e) => e.action === 'figure');
    if (fe) {
      const w = Math.min(1, (serverNow - fe.startedAt) / 500, (fe.endsAt - serverNow) / 600);
      if (w > 0) figure = { variant: fe.variant ?? 'cokme', w };
    }
    const show = active.some((e) => e.action === 'stage_show');
    // Davul/zurna sovu: kullanici hediyesiyle veya panelden elle tetiklenmis olabilir
    this.drumSolo = active.some((e) => e.action === 'drum_solo' && e.endsAt > serverNow);
    this.zurnaSolo = active.some((e) => e.action === 'zurna_solo' && e.endsAt > serverNow);
    const tempo = active.some((e) => e.action === 'tempo_boost');
    const energy = 1 + (show ? 0.3 : 0) + (tempo ? 0.15 : 0);

    // Ozel karakter hareketleri
    const specials = new Map<string, ActiveEffect>();
    for (const e of active) if (e.action === 'special_dance' && e.userId && e.endsAt > serverNow) specials.set(e.userId, e);
    for (const d of this.dancers.values()) {
      const e = specials.get(d.userId);
      d.special = e ? { variant: e.variant ?? 'shimmy', start: e.startedAt, end: e.endsAt, intensity: e.intensity } : null;
    }
    // Halay basinin kendi figurleri: her 8 olcunun son kisminda sirayla donus, ziplama, tekme
    const lead = this.order[0];
    if (lead && !lead.special && lead.state === 'dancing' && !figure) {
      const cycle = Math.floor(beat / 32);
      const pos = beat - cycle * 32;
      if (pos >= 24 && pos < 28) {
        const variant = (['spin', 'jump', 'kick'] as const)[((cycle % 3) + 3) % 3];
        lead.special = { variant, start: 0, end: 0, intensity: 1 };
      }
    }

    const count = this.order.length;
    // Ankara havasinda halka donmez: herkes yerinde egilip el cirpar
    const mode = st.formation === 'circle' && !st.ankara ? 'travel' : 'place';
    const beatsPerSec = bpm / 60;
    const travelSpeed = mode === 'travel' ? (style.travelPerCycle / style.travel.beats) * beatsPerSec : 0;
    this.formation.centerFigures = this.centerFigures();
    this.formation.update(dt, count, this.ringSpacing(style.spacing), st.formation, travelSpeed, st.portrait);

    const ctx: FrameCtx = {
      now,
      dt,
      beat,
      bpm,
      style,
      formation: this.formation,
      mode,
      travelSpeed,
      intensity: st.intensity,
      figure,
      energy,
    };

    // Gecis 1: hareket + govde + bacaklar
    this.order.forEach((d, k) => {
      d.mirror = this.formation.kind === 'arc' && this.formation.mirrored(this.formation.slotS(k));
      d.updateLocomotion(ctx, this.formation.slotS(k));
      d.applyBody(ctx);
    });
    for (const d of [...this.leaving]) {
      d.updateLocomotion(ctx, d.originS);
      d.applyBody(ctx);
      if (d.state === 'gone' || now - d.leftAt > 9) this.removeDancer(d);
    }

    // Gecis 2: el ele tutusma (komsu omuzlarina gore kol IK)
    this.solveGrips(ctx);
    for (const d of this.leaving) {
      d.ch.solveArm('L', d.freeL, d.poleFreeL);
      d.ch.solveArm('R', d.freeR, d.poleFreeR);
    }

    // Mendil
    if (this.mendilOwner) this.mendil.update(now, 1 + (this.mendilOwner.state === 'dancing' ? 0.6 : 0));

    // Isim etiketleri: ekran boyutu sinirli (yakin planda dev, uzakta okunmaz olmasin)
    const persp = camera as unknown as { fov?: number; position: Vector3 } | null;
    const viewH = persp?.fov ? 2 * Math.tan(((persp.fov * Math.PI) / 180) / 2) : 0.85;
    const tagged: { d: Dancer; k: number }[] = [];
    this.order.forEach((d, k) => {
      if (d.userId.startsWith('npc-')) return; // koylulerin etiketi yok
      const style = k === 0 && !st.ankara ? 'leader' : specials.has(d.userId) ? 'special' : d.giftValue > 0 ? 'gifter' : 'dancer';
      d.ch.setTag(d.name, d.seed, style, d.avatarUrl, st.tagScale, st.showTags);
      if (persp) {
        const dist = persp.position.distanceTo(d.pelvis) + 0.001;
        const base = (style === 'leader' ? 0.42 : 0.33) * st.tagScale;
        const lead = style === 'leader' || style === 'special';
        d.ch.clampTagSize(dist, viewH, base, (lead ? 0.026 : 0.017) * st.tagScale, (lead ? 0.052 : 0.038) * st.tagScale);
      }
      tagged.push({ d, k });
    });
    const cam = camera as PerspectiveCamera | null;
    if (cam?.isPerspectiveCamera && st.showTags) {
      // Kalabalikta herkesin ismi ayni anda gosterilmez: oncelikliler + sirayla donen kucuk gruplar
      const shown = this.placeTags(this.chooseTags(tagged, specials, now, cam), cam);
      this.fadeTags(tagged, shown, dt);
    } else {
      // Kamera bilgisi yok (on izleme vb.): herkes, basit zikzakla
      for (const { d, k } of tagged) {
        const th = d.ch.tagWorldHeight();
        d.ch.setTagPlacement(k === 0 ? th * 0.25 : count > 6 ? (k % 3) * th * 0.8 : 0, 0, _tr);
        this.setTagAlpha(d, st.showTags ? 1 : 0);
      }
    }
    for (const d of this.leaving) if (d.ch.tag) d.ch.tag.sprite.visible = false;

    this.updateMusicians(ctx, camera);
    this.updateCouple(ctx, active, serverNow);
    this.updateCenter(ctx, camera, viewH);
    void this.lastSyncAt;
  }

  private solveGrips(ctx: FrameCtx): void {
    const { beat, style } = ctx;
    const n = this.order.length;
    const targetsL: Vector3[] = [];
    const targetsR: Vector3[] = [];
    const polesL: Vector3[] = [];
    const polesR: Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const d = this.order[i];
      targetsL.push(d.freeL.clone());
      targetsR.push(d.freeR.clone());
      polesL.push(d.poleFreeL.clone());
      polesR.push(d.poleFreeR.clone());
    }
    // El cirpmali turde komsular el ele tutusmaz
    for (let k = 1; k < n && style.grip !== 'clap'; k++) {
      const a = this.order[k - 1]; // zincirde lidere yakin olan
      const b = this.order[k];
      // Hangi eller tutusur: normalde a'nin sol eli ile b'nin sag eli; aynali (arka) sirada tersi
      const aLeft = !a.mirror;
      const bRight = !b.mirror;
      const aSh = aLeft ? a.shoulderL : a.shoulderR;
      const bSh = bRight ? b.shoulderR : b.shoulderL;
      const aOut = aLeft ? -1 : 1; // a'nin tutan elinin disa (yana) yonu, a.right cinsinden
      const bOut = bRight ? 1 : -1;
      const s = (a.scale + b.scale) / 2;
      const dist = bSh.distanceTo(aSh);
      const reach = 1.02 * s;
      const distW = Math.max(0, Math.min(1, (reach - dist) / 0.25));
      const w = Math.min(a.gripReady, b.gripReady) * distW;
      if (w <= 0.001) continue;
      _f.addVectors(a.forward, b.forward).normalize();
      _g.addVectors(bSh, aSh).multiplyScalar(0.5);
      const inten = ctx.intensity * ctx.energy;
      if (style.grip === 'low') {
        const swing = Math.sin(Math.PI * beat) * style.armSwing * inten;
        _g.y -= 0.5 * s;
        _g.addScaledVector(_f, (0.13 + swing) * s);
        _ga.copy(_g);
        _gb.copy(_g);
        _pa.copy(_f).multiplyScalar(-0.5).addScaledVector(UP, -0.6).addScaledVector(a.right, 0.5 * aOut);
        _pb.copy(_f).multiplyScalar(-0.5).addScaledVector(UP, -0.6).addScaledVector(b.right, 0.5 * bOut);
      } else if (style.grip === 'pinky') {
        const pump = Math.sin(Math.PI * 2 * (beat - 0.3)) * 0.055 * inten;
        _g.y += (-0.03 + pump) * s;
        _g.addScaledVector(_f, 0.15 * s);
        _ga.copy(_g);
        _gb.copy(_g);
        _pa.copy(UP).multiplyScalar(-1).addScaledVector(a.right, 0.5 * aOut).addScaledVector(_f, -0.3);
        _pb.copy(UP).multiplyScalar(-1).addScaledVector(b.right, 0.5 * bOut).addScaledVector(_f, -0.3);
      } else {
        // Omuz halayi: eller komsunun omzunda
        _ga.copy(bSh).addScaledVector(UP, 0.07 * s).addScaledVector(b.forward, -0.06 * s);
        _gb.copy(aSh).addScaledVector(UP, 0.08 * s).addScaledVector(a.forward, -0.02 * s);
        _pa.copy(a.right).multiplyScalar(aOut).addScaledVector(UP, -0.5).addScaledVector(_f, -0.2);
        _pb.copy(b.right).multiplyScalar(bOut).addScaledVector(UP, -0.5).addScaledVector(_f, -0.2);
      }
      (aLeft ? targetsL : targetsR)[k - 1].lerp(_ga, w);
      (aLeft ? polesL : polesR)[k - 1].lerp(_pa, w);
      (bRight ? targetsR : targetsL)[k].lerp(_gb, w);
      (bRight ? polesR : polesL)[k].lerp(_pb, w);
    }
    for (let i = 0; i < n; i++) {
      const d = this.order[i];
      d.ch.solveArm('L', targetsL[i], polesL[i]);
      d.ch.solveArm('R', targetsR[i], polesR[i]);
    }
  }

  // -----------------------------------------------------------------
  //  Muzisyenler
  // -----------------------------------------------------------------

  /**
   * Davul-zurna: yarim daire modunda zincirin lider ucunda; halka modunda halayin ortasinda
   * (gelenekte oldugu gibi halay davul-zurnanin etrafinda doner), gelin-damadin solunda.
   */
  musicianPositions(): { drummer: Vector3; zurna: Vector3; mid: Vector3 } {
    const f = this.formation;
    if (f.kind === 'arc') {
      const leadS = f.slotS(0);
      const drummer = f.point(leadS + 1.25, 0.75, new Vector3());
      const zurna = f.point(leadS + 1.05, 1.55, new Vector3());
      const mid = drummer.clone().add(zurna).multiplyScalar(0.5);
      return { drummer, zurna, mid };
    }
    if (this.settings.ankara) {
      // Ankara havasi: orta oyunculara ait; davul-zurna halkanin arkasinda (kameranin karsisinda)
      const mid = new Vector3(f.center.x, 0, f.center.z - f.R - 1.5);
      return { drummer: mid.clone().add(new Vector3(-0.45, 0, 0)), zurna: mid.clone().add(new Vector3(0.45, 0, 0)), mid };
    }
    const solo = !this.settings.couple;
    const mid = new Vector3(f.center.x - (solo ? 0 : RING_CENTER_SPLIT), 0, f.center.z - 0.15);
    return {
      drummer: mid.clone().add(new Vector3(-0.38, 0, -0.18)),
      zurna: mid.clone().add(new Vector3(0.38, 0, 0.18)),
      mid,
    };
  }

  /** Gelin-damat: yarim dairede zincirin son ucunda, halkada halayin ortasinda (davul-zurnanin saginda) */
  couplePosition(): Vector3 {
    const f = this.formation;
    if (f.kind === 'arc') return f.frontRightEnd(1.3, 1.0, new Vector3());
    const solo = !this.settings.musicians;
    return new Vector3(f.center.x + (solo ? 0 : RING_CENTER_SPLIT), 0, f.center.z + 0.15);
  }

  private updateMusicians(ctx: FrameCtx, camera: Camera | null): void {
    const vis = this.settings.musicians;
    this.drummer.root.visible = vis;
    this.zurnaci.root.visible = vis;
    if (!vis) return;
    const { beat, dt, now } = ctx;
    const pos = this.musicianPositions();
    // Kameraya donuk dur (yumusak)
    let targetYaw = 0;
    if (camera) targetYaw = Math.atan2(camera.position.x - pos.mid.x, camera.position.z - pos.mid.z) * 0.6;
    this.musicianYaw += (targetYaw - this.musicianYaw) * (1 - Math.exp(-dt / 1.5));
    const styleId = this.settings.style;

    // --- Davulcu ---
    {
      const ch = this.drummer;
      const s = ch.ap.scale;
      const solo = this.drumSolo;
      const bounce = 0.5 + 0.5 * Math.cos(Math.PI * 2 * (beat - 0.1));
      ch.resetPose();
      ch.root.position.copy(pos.drummer);
      ch.root.rotation.set(0, this.musicianYaw + 0.25, 0);
      ch.setHips(0, ch.restHipY * s - 0.04 - bounce * (solo ? 0.05 : 0.03), 0);
      const sway = Math.sin(Math.PI * beat) * (solo ? 0.08 : 0.04);
      ch.rotate('Hips', 0, sway * 0.5, sway * 0.4);
      ch.rotate('Spine', 0.05 + (solo ? 0.08 : 0), 0, -sway * 0.3);
      ch.rotate('Chest', 0.02, 0.15, 0);
      ch.rotate('Neck', 0, -0.1, 0);
      ch.rotate('Head', Math.sin(Math.PI * 2 * beat) * 0.06 - 0.05, -0.15, 0);
      ch.updateWorld();
      this.plantFeet(ch, pos.drummer, this.musicianYaw + 0.25, 0.12);

      // Davul derilerinin dunya konumlari
      const h = neighborHits(styleId, beat, solo);
      const drumGroup = this.drum.drum;
      drumGroup.updateMatrixWorld(true);
      const headR = _a.set(-this.drum.headX, 0.02, 0.0).applyMatrix4(drumGroup.matrixWorld);
      const headL = _b.set(this.drum.headX, 0.02, 0.0).applyMatrix4(drumGroup.matrixWorld);
      _u.set(-1, 0, 0).transformDirection(drumGroup.matrixWorld); // sag deri disa normal
      // Tokmak: sag deriye vurur
      const tokSpan = Math.max(0.25, h.tokNext - h.tokPrev);
      const tu = Math.min(1, Math.max(0, (beat - h.tokPrev) / tokSpan));
      const raise = Math.sin(Math.PI * Math.pow(tu, 0.8)) * (solo ? 1.25 : 1);
      _t.copy(headR).addScaledVector(_u, 0.14 + 0.2 * raise).addScaledVector(UP, 0.18 * raise + 0.02);
      ch.solveArm('R', _t, _f.copy(UP).multiplyScalar(-0.3).addScaledVector(_u, 1));
      // Cubuk: sol deriye
      const cubSpan = Math.max(0.25, h.cubNext - h.cubPrev);
      const cu = Math.min(1, Math.max(0, (beat - h.cubPrev) / cubSpan));
      const craise = Math.sin(Math.PI * Math.pow(cu, 0.8));
      _u.multiplyScalar(-1);
      _t.copy(headL).addScaledVector(_u, 0.1 + 0.12 * craise).addScaledVector(UP, 0.12 * craise - 0.02);
      ch.solveArm('L', _t, _f.copy(UP).multiplyScalar(-0.3).addScaledVector(_u, 1));
      ch.setTag(`Davul: ${this.drummerLabel}`, 7, 'musician', undefined, this.settings.tagScale, solo && this.settings.showTags);
      if (camera) ch.clampTagSize(camera.position.distanceTo(ch.root.position), 0.9, 0.4, 0.024, 0.05);
    }

    // --- Zurnaci ---
    {
      const ch = this.zurnaci;
      const s = ch.ap.scale;
      const solo = this.zurnaSolo;
      const sway = Math.sin((Math.PI * beat) / 2) * (solo ? 0.12 : 0.07);
      ch.resetPose();
      ch.root.position.copy(pos.zurna);
      ch.root.rotation.set(0, this.musicianYaw - 0.25, 0);
      const bounce = 0.5 + 0.5 * Math.cos(Math.PI * 2 * (beat - 0.1));
      ch.setHips(0, ch.restHipY * s - 0.03 - bounce * 0.025, 0);
      ch.rotate('Hips', 0, 0, sway * 0.5);
      ch.rotate('Spine', -0.04, 0, -sway * 0.4);
      ch.rotate('Chest', -0.03, 0, -sway * 0.3);
      ch.rotate('Neck', 0, 0, 0);
      const lift = solo ? -0.35 + Math.sin(now * 1.3) * 0.1 : -0.08 + Math.sin(Math.PI * beat * 0.5) * 0.05;
      ch.rotate('Head', lift, sway * 0.4, 0);
      ch.updateWorld();
      this.plantFeet(ch, pos.zurna, this.musicianYaw - 0.25, 0.13);
      this.zurna.updateMatrixWorld(true);
      const upper = _a.set(0, 0.15, 0).applyMatrix4(this.zurna.matrixWorld);
      const lower = _b.set(0, 0.27, 0).applyMatrix4(this.zurna.matrixWorld);
      upper.y -= 0.02;
      lower.y -= 0.025;
      _f.set(Math.sin(ch.root.rotation.y), 0, Math.cos(ch.root.rotation.y));
      const right = _u.set(-_f.z, 0, _f.x);
      ch.solveArm('L', upper.addScaledVector(right, -0.015), _t.copy(right).multiplyScalar(-1).addScaledVector(UP, -0.6));
      ch.solveArm('R', lower.addScaledVector(right, 0.015), _g.copy(right).addScaledVector(UP, -0.6));
      ch.setTag(`Zurna: ${this.zurnaLabel}`, 11, 'musician', undefined, this.settings.tagScale, solo && this.settings.showTags);
      if (camera) ch.clampTagSize(camera.position.distanceTo(ch.root.position), 0.9, 0.4, 0.024, 0.05);
    }
  }

  /** Muzisyen/gelin-damat icin sabit ayak + bacak IK */
  private plantFeet(ch: Character, at: Vector3, yaw: number, half: number): void {
    const s = ch.ap.scale;
    const r = _pa.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const f = _pb.set(Math.sin(yaw), 0, Math.cos(yaw));
    for (const side of ['L', 'R'] as const) {
      const sg = side === 'R' ? 1 : -1;
      _ga.copy(at).addScaledVector(r, sg * half).addScaledVector(f, sg * 0.03);
      _ga.y = 0.085 * s;
      ch.solveLeg(side, _ga, f);
      ch.orientFoot(side, yaw + sg * -0.15, 0, 0);
    }
  }

  // -----------------------------------------------------------------
  //  Isim etiketlerinin ekranda cakismasini onleme
  // -----------------------------------------------------------------

  /** Halkada kollar biraz daha acik: cember genisler, isimlere ve yuzlere yer kalir */
  private ringSpacing(sp: number): number {
    return this.settings.formation === 'circle' ? sp * 1.3 : sp;
  }

  /** Etiketin bir onceki karedeki yeri (kat*3 + yan); titremesin diye ayni katta ayni yan once denenir */
  private tagLevel = new Map<string, number>();
  /** Katilma / son hediye zamani (isim bir sure one cikarilir) */
  private joinAt = new Map<string, number>();
  private giftAt = new Map<string, number>();
  /** Etiketlerin anlik opakligi (yumusak acilip kapanma) */
  private tagAlpha = new Map<string, number>();
  /** Kamera turu suruyor: kadrajdakilerin isimleri gosterilir (World her karede ayarlar) */
  tourMode = false;

  /**
   * Hangi isimlerin gorunecegini secer (deger = oncelik):
   * halay basi her zaman; ozel dans eden; yeni katilan (8 sn); hediye gonderen (10 sn);
   * kalanlar halka boyunca dagilmis kucuk gruplar halinde birkac saniyede bir sirayla.
   * Toplam gorunen isim sinirlidir: kalabalikta ekran karismaz, herkesin ismi duzenli olarak gelir.
   */
  private chooseTags(tagged: { d: Dancer; k: number }[], specials: { has(id: string): boolean }, now: number, cam?: PerspectiveCamera | null): Map<Dancer, number> {
    const cap = this.settings.portrait ? TAG_CAP_PORTRAIT : TAG_CAP_LANDSCAPE;
    const pri = new Map<Dancer, number>();
    for (const { d, k } of tagged) {
      let p = -1;
      if (k === 0 && !this.settings.ankara) p = 1e9;
      else if (specials.has(d.userId)) p = 1e8;
      else {
        const j = this.joinAt.get(d.userId);
        if (j !== undefined && now - j < TAG_JOIN_SEC) p = 5e7 + (TAG_JOIN_SEC - (now - j)) * 1e5;
        const g = this.giftAt.get(d.userId);
        if (g !== undefined && now - g < TAG_GIFT_SEC) p = Math.max(p, 4e7 + Math.min(1e6, d.giftValue));
      }
      if (p >= 0) pri.set(d, p);
    }
    // One cikanlar sinirdan fazlaysa en onceliklileri kalsin
    if (pri.size > cap) {
      const keep = [...pri.entries()].sort((a, b) => b[1] - a[1]).slice(0, cap);
      pri.clear();
      for (const [d, p] of keep) pri.set(d, p);
    }
    const rest = tagged.filter((t) => !pri.has(t.d));
    const slots = cap - pri.size;
    if (this.tourMode && cam && rest.length && slots > 0) {
      // Kamera turu: kadrajdaki herkesin ismi (ekranin ortasina yakin olan once)
      const seen: { d: Dancer; x: number }[] = [];
      for (const t of rest) {
        _tv.set(t.d.pelvis.x, 2, t.d.pelvis.z).project(cam);
        if (_tv.z > 1 || Math.abs(_tv.x) > 0.95 || Math.abs(_tv.y) > 1) continue;
        seen.push({ d: t.d, x: Math.abs(_tv.x) });
      }
      seen.sort((a, b) => a.x - b.x);
      seen.slice(0, slots + 4).forEach((s, i) => pri.set(s.d, 2e3 - i));
      return pri;
    }
    if (rest.length && slots > 0) {
      // Gruplar halka boyunca seyrek secilir (her "groups"uncu kisi): komsu isimler ust uste binmez
      const groups = Math.max(1, Math.ceil(rest.length / slots));
      const gi = Math.floor(now / TAG_CYCLE_SEC) % groups;
      rest.forEach((t, i) => {
        if (i % groups === gi) pri.set(t.d, 1e3 - i);
      });
    }
    return pri;
  }

  /**
   * Secilen isimleri ekranda cakismayacak sekilde yerlestirir (oncelik sirasiyla): once kendi
   * hizasi, sonra yarim etiket saga/sola, gerekirse bir kat yukari. Yer yoksa o isim bu turda
   * gosterilmez (halay basi her zaman). Yayin kartlarinin alanina isim konmaz.
   */
  private placeTags(pri: Map<Dancer, number>, cam: PerspectiveCamera): Set<string> {
    const tanH = Math.tan(MathUtils.degToRad(cam.fov) / 2);
    cam.getWorldDirection(_td);
    _tr.setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    // Dunyada yukari kaydirma ekranda kamera egimi kadar kisalir
    const cosP = Math.max(0.45, Math.sqrt(Math.max(0, 1 - _td.y * _td.y)));
    const items: { d: Dancer; lead: boolean; x: number; y: number; hw: number; hh: number; H: number; prio: number }[] = [];
    for (const [d, prio] of pri) {
      const tag = d.ch.tag;
      if (!tag) continue;
      const H = d.ch.tagWorldHeight();
      const lead = prio >= 1e9;
      // Konumu hesaplamak icin once temel (bas ustu) yere al
      d.ch.setTagPlacement(lead ? H * 0.25 : 0, 0, _tr);
      tag.sprite.getWorldPosition(_tv);
      const dist = _tv.distanceTo(cam.position);
      _tv.project(cam);
      if (_tv.z > 1 || Math.abs(_tv.x) > 1.3 || Math.abs(_tv.y) > 1.3) continue;
      const hh = H / 2 / (dist * tanH);
      const hw = (H * tag.aspect) / 2 / (dist * tanH * cam.aspect);
      items.push({ d, lead, x: _tv.x, y: _tv.y, hw, hh, H, prio });
    }
    items.sort((a, b) => b.prio - a.prio);
    const placed: TagBox[] = [...(this.settings.tagBlockers ?? [])];
    const shown = new Set<string>();
    const pad = 0.006;
    for (const it of items) {
      const prev = this.tagLevel.get(it.d.userId);
      const codes: number[] = [];
      for (let lvl = 0; lvl <= 1; lvl++) {
        const sides = [0, 1, 2];
        if (prev !== undefined && prev >= 0 && Math.floor(prev / 3) === lvl) sides.unshift(sides.splice(prev % 3, 1)[0]);
        for (const side of sides) codes.push(lvl * 3 + side);
      }
      const step = it.hh * 2 * 1.06;
      const shift = it.hw * 1.1;
      let chosen = -1;
      for (const code of codes) {
        const lvl = Math.floor(code / 3);
        const side = code % 3;
        const cx = it.x + (side === 1 ? shift : side === 2 ? -shift : 0);
        const cy = it.y + lvl * step;
        const box = { x0: cx - it.hw - pad, x1: cx + it.hw + pad, y0: cy - it.hh - pad, y1: cy + it.hh + pad };
        if (!placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) {
          chosen = code;
          placed.push(box);
          break;
        }
      }
      if (chosen < 0 && it.lead) chosen = 0;
      if (chosen < 0) continue;
      this.tagLevel.set(it.d.userId, chosen);
      shown.add(it.d.userId);
      const lvl = Math.floor(chosen / 3);
      const side = chosen % 3;
      const W = it.H * it.d.ch.tag!.aspect;
      it.d.ch.setTagPlacement((it.lead ? it.H * 0.25 : 0) + (lvl * it.H * 1.06) / cosP, side === 1 ? W * 0.55 : side === 2 ? -W * 0.55 : 0, _tr);
    }
    return shown;
  }

  /** Gosterilecek isimler yumusakca belirir, digerleri yumusakca kaybolur (son yerinde) */
  private fadeTags(tagged: { d: Dancer }[], shown: Set<string>, dt: number): void {
    const k = 1 - Math.exp(-dt / 0.16);
    for (const { d } of tagged) {
      const cur = this.tagAlpha.get(d.userId) ?? 0;
      this.setTagAlpha(d, cur + ((shown.has(d.userId) ? 1 : 0) - cur) * k);
    }
    // Ayrilanlarin kayitlarini temizle
    if (this.tagAlpha.size > this.dancers.size + 16) {
      for (const id of [...this.tagAlpha.keys()]) {
        if (this.dancers.has(id)) continue;
        this.tagAlpha.delete(id);
        this.tagLevel.delete(id);
        this.joinAt.delete(id);
        this.giftAt.delete(id);
      }
    }
  }

  private setTagAlpha(d: Dancer, a: number): void {
    this.tagAlpha.set(d.userId, a);
    const tag = d.ch.tag;
    if (!tag) return;
    (tag.sprite.material as SpriteMaterial).opacity = a;
    tag.sprite.visible = a > 0.02;
  }

  // -----------------------------------------------------------------
  //  Gelin ve damat
  // -----------------------------------------------------------------

  private rebuildBride(kind: 'normal' | 'kina'): void {
    this.brideVenue = kind;
    this.bride.dispose();
    this.bride = new Character(0xb21de, kind === 'kina' ? 'bride_kina' : 'bride', this.material);
    this.group.add(this.bride.root);
  }

  /** Gorunur gelin/damat (takı sistemi icin) */
  couple(): { bride: Character | null; groom: Character | null } {
    const vis = this.settings.couple;
    return { bride: vis ? this.bride : null, groom: vis && this.settings.venue !== 'kina' ? this.groom : null };
  }

  /** Takı yerine oturunca bas egerek tesekkur */
  takiReact(who: 'bride' | 'groom'): void {
    if (this.nod[who] < 0 || this.nod[who] > 0.6) this.nod[who] = 0;
  }

  private nodAmount(who: 'bride' | 'groom', dt: number): number {
    const t = this.nod[who];
    if (t < 0) return 0;
    this.nod[who] = t + dt / 0.9;
    if (this.nod[who] >= 1) this.nod[who] = -1;
    return Math.sin(Math.PI * Math.min(1, t));
  }

  private updateCouple(ctx: FrameCtx, active: ActiveEffect[], serverNow: number): void {
    const vis = this.settings.couple;
    this.bride.root.visible = vis;
    // Kina gecesi geleneksel olarak gelinin gecesidir: damat sahnede yer almaz
    this.groom.root.visible = vis && this.settings.venue !== 'kina';
    if (!vis) return;
    const { beat, dt } = ctx;
    const c = this.couplePosition();
    const dancing = active.some((e) => e.action === 'couple_dance' && e.endsAt > serverNow);
    if (!this.groom.root.visible) {
      this.updateSoloBride(ctx, c, dancing);
      return;
    }
    if (dancing) this.coupleSpin += dt * ((Math.PI * 2) / (8 * (60 / ctx.bpm)));
    else {
      const next = Math.round(this.coupleSpin / (Math.PI * 2)) * Math.PI * 2;
      this.coupleSpin += (next - this.coupleSpin) * (1 - Math.exp(-dt / 0.8));
    }
    const facing = dancing ? 1 : 0;
    const sway = Math.sin((Math.PI * beat) / 2);
    const pair: [Character, number][] = [
      [this.groom, 1],
      [this.bride, -1],
    ];
    const hands: Vector3[] = [];
    for (const [ch, side] of pair) {
      const s = ch.ap.scale;
      const ang = this.coupleSpin + (side > 0 ? 0 : Math.PI);
      const dist = dancing ? 0.36 : 0.34;
      const p = _t.set(c.x + Math.cos(ang) * dist * (dancing ? 1 : 1), 0, c.z + Math.sin(ang) * dist * (dancing ? 0.8 : 0.1));
      if (!dancing) p.set(c.x - side * 0.34, 0, c.z);
      const yawFront = 0;
      const yawFace = Math.atan2(c.x - p.x, c.z - p.z);
      const yaw = yawFront * (1 - facing) + yawFace * facing + (dancing ? 0 : side * 0.18);
      ch.resetPose();
      ch.root.position.copy(p);
      ch.root.rotation.set(0, yaw, 0);
      ch.setHips(0, ch.restHipY * s - 0.03 - Math.abs(sway) * 0.02, 0);
      ch.rotate('Hips', 0, 0, sway * 0.05);
      ch.rotate('Spine', 0.02, 0, -sway * 0.03);
      ch.rotate('Head', 0.05, -side * 0.15 * (1 - facing), sway * 0.03);
      const nod = this.nodAmount(ch === this.bride ? 'bride' : 'groom', dt);
      if (nod > 0) {
        ch.rotate('Spine', nod * 0.09, 0, 0);
        ch.rotate('Head', nod * 0.26, 0, 0);
      }
      ch.updateWorld();
      this.plantFeet(ch, p, yaw, 0.1);
      hands.push(p.clone());
    }
    // El ele: damadin sol eli, gelinin sag eli
    const g = this.groom;
    const b = this.bride;
    const gs = g.worldPos('L_UpperArm', new Vector3());
    const bs = b.worldPos('R_UpperArm', new Vector3());
    const mid = gs.clone().add(bs).multiplyScalar(0.5);
    mid.y -= dancing ? 0.15 : 0.45;
    mid.z += 0.12;
    g.solveArm('L', mid, new Vector3(0, -1, -0.5));
    b.solveArm('R', mid, new Vector3(0, -1, -0.5));
    // Diger eller: dansta havada, normalde yanda
    const gR = g.worldPos('R_UpperArm', new Vector3());
    const bL = b.worldPos('L_UpperArm', new Vector3());
    if (dancing) {
      g.solveArm('R', gR.clone().add(new Vector3(0, 0.38, 0.12)), new Vector3(0, -1, 0));
      b.solveArm('L', bL.clone().add(new Vector3(0, 0.36, 0.12)), new Vector3(0, -1, 0));
    } else {
      g.solveArm('R', gR.clone().add(new Vector3(-0.05, -0.52, 0.05)), new Vector3(0, -0.3, -1));
      b.solveArm('L', bL.clone().add(new Vector3(0.05, -0.52, 0.05)), new Vector3(0, -0.3, -1));
    }
    void hands;
  }

  /** Gelin tek basina (kina gecesi): ortada, elleri onde birlesik; dansta kollar havada doner */
  private updateSoloBride(ctx: FrameCtx, c: Vector3, dancing: boolean): void {
    const { beat, dt } = ctx;
    const b = this.bride;
    const s = b.ap.scale;
    if (dancing) this.coupleSpin += dt * ((Math.PI * 2) / (8 * (60 / ctx.bpm)));
    else {
      const next = Math.round(this.coupleSpin / (Math.PI * 2)) * Math.PI * 2;
      this.coupleSpin += (next - this.coupleSpin) * (1 - Math.exp(-dt / 0.8));
    }
    const sway = Math.sin((Math.PI * beat) / 2);
    const yaw = this.coupleSpin + sway * 0.08;
    b.resetPose();
    b.root.position.copy(c);
    b.root.rotation.set(0, yaw, 0);
    b.setHips(0, b.restHipY * s - 0.03 - Math.abs(sway) * 0.02, 0);
    b.rotate('Hips', 0, 0, sway * 0.05);
    b.rotate('Spine', 0.03, 0, -sway * 0.03);
    b.rotate('Head', 0.08, 0, sway * 0.04);
    const nod = this.nodAmount('bride', dt);
    if (nod > 0) {
      b.rotate('Spine', nod * 0.09, 0, 0);
      b.rotate('Head', nod * 0.26, 0, 0);
    }
    b.updateWorld();
    this.plantFeet(b, c, yaw, 0.1);
    const f = _f.set(Math.sin(yaw), 0, Math.cos(yaw));
    const r = _u.set(-f.z, 0, f.x);
    const sl = b.worldPos('L_UpperArm', new Vector3());
    const sr = b.worldPos('R_UpperArm', new Vector3());
    if (dancing) {
      const wave = Math.sin(Math.PI * 2 * beat) * 0.06;
      b.solveArm('L', sl.clone().addScaledVector(UP, 0.4 * s).addScaledVector(r, (-0.16 + wave) * s).addScaledVector(f, 0.1 * s), r.clone().multiplyScalar(-1).addScaledVector(UP, -0.5));
      b.solveArm('R', sr.clone().addScaledVector(UP, 0.4 * s).addScaledVector(r, (0.16 + wave) * s).addScaledVector(f, 0.1 * s), r.clone().addScaledVector(UP, -0.5));
    } else {
      // Eller onde, belde birlesik (mahcup gelin pozu)
      const mid = sl.clone().add(sr).multiplyScalar(0.5).addScaledVector(UP, -0.44 * s).addScaledVector(f, 0.2 * s);
      b.solveArm('L', mid.clone().addScaledVector(r, -0.035 * s), r.clone().multiplyScalar(-1).addScaledVector(f, -0.6).addScaledVector(UP, -0.3));
      b.solveArm('R', mid.clone().addScaledVector(r, 0.035 * s), r.clone().addScaledVector(f, -0.6).addScaledVector(UP, -0.3));
    }
  }

  // -----------------------------------------------------------------
  //  Kamera icin odak bilgisi
  // -----------------------------------------------------------------

  focus(): FocusInfo {
    const f = this.formation;
    const leader = this.order[0];
    const m = this.musicianPositions();
    const specials: Vector3[] = [];
    for (const d of this.order) if (d.special) specials.push(d.pelvis.clone());
    const star = this.settings.ankara ? this.center.find((c) => c.role === 0) : undefined;
    const centerMid = this.center.length ? this.center.reduce((v, c) => v.add(c.pos), new Vector3()).multiplyScalar(1 / this.center.length) : null;
    const center = f.kind === 'arc' ? new Vector3(f.center.x, 0, f.center.z - f.R * 0.55) : f.center.clone();
    return {
      center,
      radius: f.R,
      leader: star ? star.pos.clone() : this.settings.ankara ? null : leader ? leader.pelvis.clone() : null,
      newest: this.newest && this.newest.state !== 'gone' ? this.newest.pelvis.clone() : null,
      newestAt: this.newest?.enteredAt ?? 0,
      musicians: m.mid,
      couple: this.settings.ankara ? (centerMid ?? f.center.clone()) : this.couplePosition(),
      count: this.order.length + this.center.length,
      extent: f.extent(),
      specials,
      ring: f.kind === 'circle',
      ringClosed: f.kind === 'circle' && f.closed,
    };
  }

  /** Efekt halkalari icin dansci konumu */
  dancerPosition(userId: string): Vector3 | null {
    const d = this.dancers.get(userId);
    if (d) return d.pelvis;
    const c = this.center.find((x) => x.userId === userId);
    return c ? c.pos : null;
  }

  // -----------------------------------------------------------------
  //  Ankara havasi: ortada kasikla oynayan iki kisi
  // -----------------------------------------------------------------

  private ankaraApplied = false;

  /** Halka yaricapi icin: ortada figur var mi */
  private centerFigures(): boolean {
    return !!this.settings.ankara || this.settings.musicians || this.settings.couple;
  }

  private activeSpecial(): string | null {
    const now = Date.now() + this.serverOffset;
    let best: ActiveEffect | null = null;
    for (const e of this.effects) {
      if (e.action === 'special_dance' && e.userId && e.startedAt <= now && e.endsAt > now && (!best || e.startedAt > best.startedAt)) best = e;
    }
    return best?.userId ?? null;
  }

  private centerKeyOf(p: { a: string | null; b: string | null }): string {
    return `${p.a ?? ''}|${p.b ?? ''}`;
  }

  private pickCenter(chain: Participant[], now: number): { a: string | null; b: string | null } {
    const opt = this.settings.ankara!;
    return this.picker.pick(chain, now, opt, this.giftAt, this.activeSpecial(), this.lastState?.giftBoard);
  }

  /** Ortadakileri senkronlar: halkadan gelen yerinden yuruyerek gelir, ortadan donen halkadaki yerine yurur */
  private syncCenter(
    chain: Participant[],
    pick: { a: string | null; b: string | null },
    instant: boolean,
    returning: Map<string, { pos: Vector3; yaw: number }>,
  ): void {
    this.ankaraApplied = true;
    const want = [pick.a, pick.b];
    const inChain = new Map(chain.map((p) => [p.userId, p]));
    // Artik ortada olmayanlar
    for (const c of [...this.center]) {
      if (want.includes(c.userId)) continue;
      this.center = this.center.filter((x) => x !== c);
      if (inChain.has(c.userId) && !instant) {
        returning.set(c.userId, { pos: c.pos.clone(), yaw: c.yaw });
        c.dispose();
      } else {
        c.leaving = true;
        c.leftAt = this.clock();
        this.centerLeaving.push(c);
      }
    }
    want.forEach((id, role) => {
      if (!id) return;
      const p = inChain.get(id)!;
      let c = this.center.find((x) => x.userId === id);
      if (c && c.body !== p.gender) {
        // Cinsiyet degisti: ortadaki oyuncu yerinde yeniden kurulur
        const old = c;
        c = new SpoonDancer(id, p.seed, role as 0 | 1, this.material, old.pos, old.yaw, p.gender);
        c.walking = old.walking;
        old.dispose();
        this.center[this.center.indexOf(old)] = c;
        this.group.add(c.ch.root);
      }
      if (!c) {
        const d = this.dancers.get(id);
        const f = this.formation;
        let from: Vector3;
        let yaw = 0;
        if (d && d.state !== 'leaving' && d.state !== 'gone' && !instant) {
          from = d.pelvis.clone();
          yaw = d.yaw;
        } else if (instant) {
          from = f.center.clone().add(new Vector3(role === 0 ? -0.7 : 0.7, 0, 0));
        } else {
          // Halkada karakteri yoksa (yeni katilim) disaridan gelir
          from = this.entrance(this.order.length, 0);
          yaw = Math.atan2(f.center.x - from.x, f.center.z - from.z);
        }
        if (d) this.removeDancer(d);
        c = new SpoonDancer(id, p.seed, role as 0 | 1, this.material, from, yaw, p.gender);
        if (instant) c.walking = false;
        this.center.push(c);
        this.group.add(c.ch.root);
      }
      c.role = role as 0 | 1;
      c.name = p.displayName;
      c.avatarUrl = p.avatarUrl;
    });
    const key = this.centerKeyOf(pick);
    if (key !== this.centerKey) {
      this.centerKey = key;
      this.onCenterChange?.(want.filter((x): x is string => !!x && !x.startsWith('npc-')));
    }
  }

  /** Mod kapandi: ortadakiler halkaya doner */
  private clearCenter(chain: Participant[], returning: Map<string, { pos: Vector3; yaw: number }>): void {
    this.ankaraApplied = false;
    const inChain = new Set(chain.map((p) => p.userId));
    for (const c of this.center) {
      if (inChain.has(c.userId)) returning.set(c.userId, { pos: c.pos.clone(), yaw: c.yaw });
      c.dispose();
    }
    this.center = [];
    this.centerKey = '';
    this.onCenterChange?.([]);
  }

  private updateCenter(ctx: FrameCtx, camera: Camera | null, viewH: number): void {
    const { beat, dt, bpm, energy } = ctx;
    const c = this.formation.center;
    // Iki oyuncu karsilikli; 32 vurusta bir yer degistirirler (biri onden, biri arkadan dolasir)
    const k = Math.floor(beat / 32);
    const c32 = beat - k * 32;
    const sw = c32 >= 28 ? (c32 - 28) / 4 : 0;
    const swap = k + sw * sw * (3 - 2 * sw);
    const sway = Math.sin((Math.PI * beat) / 8) * 0.22;
    const radius = 0.72 + 0.08 * Math.sin((Math.PI * beat) / 4);
    const camPos = camera?.position;
    for (const sd of this.center) {
      const th = -Math.PI / 2 + Math.PI * swap + (sd.role === 1 ? Math.PI : 0) + sway;
      const target = new Vector3(c.x + Math.sin(th) * radius, 0, c.z + Math.cos(th) * radius);
      // Esine (merkeze) donuk, biraz da kameraya
      const toCenter = Math.atan2(c.x - target.x, c.z - target.z);
      const toCam = camPos ? Math.atan2(camPos.x - target.x, camPos.z - target.z) : toCenter;
      let d = toCam - toCenter;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      sd.update(dt, beat, bpm, target, toCenter + d * 0.45, energy);
    }
    // Etiketler: iki oyuncu kameradan bakinca yan yanaysa ayni hizada, ust ustelerse ikincisi bir kat yukarida
    let stack = false;
    if (camera && this.center.length === 2) {
      const right = _tr.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
      const dx = Math.abs(_t.copy(this.center[0].pos).sub(this.center[1].pos).dot(right));
      const h = Math.max(this.center[0].ch.tagWorldHeight(), this.center[1].ch.tagWorldHeight());
      stack = dx < h * 3.4;
    }
    for (const sd of this.center) sd.setTag(this.settings.tagScale, this.settings.showTags, camera, viewH, stack);
    for (const sd of this.centerLeaving) {
      const out = new Vector3(c.x + (sd.pos.x >= c.x ? 1 : -1) * (this.formation.R + 6), 0, c.z - 2);
      sd.update(dt, beat, bpm, out, 0, energy);
      if (sd.ch.tag) sd.ch.tag.sprite.visible = false;
    }
    const now = this.clock();
    this.centerLeaving = this.centerLeaving.filter((sd) => {
      const gone = now - sd.leftAt > 7;
      if (gone) sd.dispose();
      return !gone;
    });
  }

  /** Ortadaki oyuncularin kimlikleri (0: meydanin yildizi) */
  centerIds(): string[] {
    return this.center.slice().sort((a, b) => a.role - b.role).map((c) => c.userId);
  }

  get count(): number {
    return this.order.length;
  }

  dispose(): void {
    for (const d of this.dancers.values()) d.dispose();
    for (const d of this.leaving) d.dispose();
    for (const c of [...this.center, ...this.centerLeaving]) c.dispose();
    this.center = [];
    this.centerLeaving = [];
    this.dancers.clear();
    this.drummer.dispose();
    this.zurnaci.dispose();
    this.bride.dispose();
    this.groom.dispose();
    this.mendil.dispose();
    this.material.dispose();
  }
}
