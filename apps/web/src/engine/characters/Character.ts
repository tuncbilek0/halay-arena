import { Bone, Euler, Group, Material, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import { appearanceFromSeed, applyTeamColors, type Appearance, type Role } from './appearance';
import { buildBodyGeometry } from './body';
import { solveTwoBone, setWorldQuaternion } from './ik';
import { NameTag, type TagStyle } from './nameTag';
import { BI, bodyDims, createSkeleton, type BodyType, type BoneName } from './rig';

const _e = new Euler();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _v = new Vector3();

export type Side = 'L' | 'R';

/**
 * Tek bir karakterin gorsel temsili: deri agirlikli mesh + iskelet + isim etiketi.
 * Poz verme API'si dans sistemi tarafindan her karede cagrilir.
 */
export class Character {
  readonly root = new Group();
  readonly mesh: SkinnedMesh;
  readonly bones: Bone[];
  readonly ap: Appearance;
  readonly restHipY: number;
  readonly legLength: number;
  tag: NameTag | null = null;
  private tagBaseY: number;

  /**
   * @param teamColor verilirse kiyafet takim rengine boyanir (halat cekme)
   * @param body izleyicinin sectigi cinsiyet (verilmezse tohumdan)
   */
  constructor(seed: number, role: Role, material: Material, teamColor?: string, body?: BodyType) {
    const ap = appearanceFromSeed(seed, role, body);
    this.ap = teamColor ? applyTeamColors(ap, teamColor) : ap;
    const geo = buildBodyGeometry(this.ap);
    const { bones, skeleton, root } = createSkeleton(this.ap.body);
    this.bones = bones;
    this.mesh = new SkinnedMesh(geo, material);
    this.mesh.add(root);
    this.mesh.bind(skeleton);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    // Sinir kutusu hesaplamasi pahali ve iskeletle degisir; gorunurluk kirpmasini kapatiyoruz
    this.mesh.frustumCulled = false;
    this.root.add(this.mesh);
    this.root.scale.setScalar(this.ap.scale);
    const d = bodyDims(this.ap.body);
    this.restHipY = d.hipY;
    this.legLength = d.thigh + d.shin;
    this.tagBaseY = 2.02;
  }

  bone(name: BoneName): Bone {
    return this.bones[BI[name]];
  }

  /** Tum kemikleri dinlenme pozuna dondurur (FK baslangici) */
  resetPose(): void {
    for (const b of this.bones) b.quaternion.identity();
    const hips = this.bones[BI.Hips];
    hips.position.set(0, this.restHipY, 0);
  }

  /** Kemige yerel Euler donusu uygular (mevcut donusun uzerine) */
  rotate(name: BoneName, x: number, y: number, z: number): void {
    _e.set(x, y, z, 'YXZ');
    _q.setFromEuler(_e);
    this.bones[BI[name]].quaternion.multiply(_q);
  }

  /** Kalca kemigi konumu (karakter yerel uzayinda, olceksiz metre) */
  setHips(x: number, y: number, z: number): void {
    this.bones[BI.Hips].position.set(x / this.ap.scale, y / this.ap.scale, z / this.ap.scale);
  }

  updateWorld(): void {
    this.root.updateMatrixWorld(true);
  }

  worldPos(name: BoneName, out: Vector3): Vector3 {
    return this.bones[BI[name]].getWorldPosition(out);
  }

  solveLeg(side: Side, target: Vector3, kneeDir: Vector3): boolean {
    const p = side === 'L' ? 'L_' : 'R_';
    return solveTwoBone(
      this.bones[BI[`${p}UpperLeg` as BoneName]],
      this.bones[BI[`${p}LowerLeg` as BoneName]],
      this.bones[BI[`${p}Foot` as BoneName]],
      target,
      kneeDir,
    );
  }

  solveArm(side: Side, target: Vector3, elbowDir: Vector3): boolean {
    const p = side === 'L' ? 'L_' : 'R_';
    return solveTwoBone(
      this.bones[BI[`${p}UpperArm` as BoneName]],
      this.bones[BI[`${p}ForeArm` as BoneName]],
      this.bones[BI[`${p}Hand` as BoneName]],
      target,
      elbowDir,
    );
  }

  /** Ayagi dunya yatayina gore hizalar; pitch > 0 burun asagi */
  orientFoot(side: Side, yaw: number, pitch: number, toe: number): void {
    const foot = this.bones[BI[side === 'L' ? 'L_Foot' : 'R_Foot']];
    _e.set(pitch, yaw, 0, 'YXZ');
    _q2.setFromEuler(_e);
    setWorldQuaternion(foot, _q2);
    const t = this.bones[BI[side === 'L' ? 'L_Toe' : 'R_Toe']];
    t.quaternion.setFromAxisAngle(_v.set(1, 0, 0), -toe);
    foot.updateMatrixWorld(true);
  }

  /** El kemigine yerel ek donus */
  handTwist(side: Side, x: number, y: number, z: number): void {
    const h = this.bones[BI[side === 'L' ? 'L_Hand' : 'R_Hand']];
    _e.set(x, y, z, 'YXZ');
    h.quaternion.setFromEuler(_e);
  }

  attach(name: BoneName, obj: Object3D): void {
    this.bones[BI[name]].add(obj);
  }

  setTag(name: string, seed: number, style: TagStyle, avatarUrl: string | undefined, scale: number, visible: boolean, tint?: string): void {
    if (!this.tag) {
      this.tag = new NameTag(name, seed, style, avatarUrl);
      this.root.add(this.tag.sprite);
    }
    this.tag.set(name, style, avatarUrl, tint);
    const s = ((style === 'leader' ? 0.44 : 0.36) * scale) / this.ap.scale;
    this.tag.sprite.scale.set(s * this.tag.aspect, s, 1);
    this.tag.sprite.position.set(0, this.tagBaseY / this.ap.scale + (style === 'leader' ? 0.05 : 0), 0);
    this.tag.sprite.visible = visible;
  }

  setTagOffset(dy: number): void {
    if (this.tag) this.tag.sprite.position.y = (this.tagBaseY + dy) / this.ap.scale;
  }

  /**
   * Etiketi bas ustunde yukari (dy) ve ekranda yana (dx, kameranin sag yonu boyunca) kaydirir.
   * Yakin duran komsularin isimleri yan yana sigsin diye kullanilir.
   */
  setTagPlacement(dy: number, dx: number, cameraRight: Vector3): void {
    if (!this.tag) return;
    const s = this.ap.scale;
    const p = this.tag.sprite.position;
    p.set(0, (this.tagBaseY + dy) / s, 0);
    if (dx !== 0) {
      _v.copy(cameraRight).applyQuaternion(_q2.copy(this.root.quaternion).invert()).multiplyScalar(dx / s);
      p.x += _v.x;
      p.z += _v.z;
    }
  }

  /** Etiketin dunya uzayindaki yuksekligi (m) */
  tagWorldHeight(): number {
    return this.tag ? this.tag.sprite.scale.y * this.ap.scale : 0;
  }

  /**
   * Etiketin ekrandaki boyutunu sinirlar: uzakta okunur kalsin, yakin planda ekrani kaplamasin.
   * @param dist kameraya uzaklik (m)  @param viewH kamera mesafesinde 1 m'deki gorus yuksekligi (2*tan(fov/2))
   */
  clampTagSize(dist: number, viewH: number, base: number, minFrac: number, maxFrac: number): void {
    if (!this.tag) return;
    const frac = base / Math.max(0.1, dist * viewH);
    const f = Math.min(maxFrac, Math.max(minFrac, frac));
    const h = (f * dist * viewH) / this.ap.scale;
    this.tag.sprite.scale.set(h * this.tag.aspect, h, 1);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    // Iskeletin kemik dokusu (bone texture) GPU'da kalmasin
    this.mesh.skeleton.dispose();
    this.tag?.dispose();
    this.root.removeFromParent();
  }
}
