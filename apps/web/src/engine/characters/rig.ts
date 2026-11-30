import { Bone, Skeleton, Vector3 } from 'three';

/**
 * Insansi iskelet tanimi. Isimler Mixamo adlandirmasina benzer tutuldu;
 * ileride GLB karakterlere yeniden hedefleme (retarget) kolay olsun diye.
 * Dinlenme pozunda (rest pose) tum kemik donusleri birimdir (identity);
 * kemik ekseni = cocuk kemigin ofset yonu.
 */
export const BONE_NAMES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'L_Shoulder',
  'L_UpperArm',
  'L_ForeArm',
  'L_Hand',
  'R_Shoulder',
  'R_UpperArm',
  'R_ForeArm',
  'R_Hand',
  'L_UpperLeg',
  'L_LowerLeg',
  'L_Foot',
  'L_Toe',
  'R_UpperLeg',
  'R_LowerLeg',
  'R_Foot',
  'R_Toe',
] as const;

export type BoneName = (typeof BONE_NAMES)[number];

export const BI = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i])) as Record<BoneName, number>;

const PARENT: Record<BoneName, BoneName | null> = {
  Hips: null,
  Spine: 'Hips',
  Chest: 'Spine',
  Neck: 'Chest',
  Head: 'Neck',
  L_Shoulder: 'Chest',
  L_UpperArm: 'L_Shoulder',
  L_ForeArm: 'L_UpperArm',
  L_Hand: 'L_ForeArm',
  R_Shoulder: 'Chest',
  R_UpperArm: 'R_Shoulder',
  R_ForeArm: 'R_UpperArm',
  R_Hand: 'R_ForeArm',
  L_UpperLeg: 'Hips',
  L_LowerLeg: 'L_UpperLeg',
  L_Foot: 'L_LowerLeg',
  L_Toe: 'L_Foot',
  R_UpperLeg: 'Hips',
  R_LowerLeg: 'R_UpperLeg',
  R_Foot: 'R_LowerLeg',
  R_Toe: 'R_Foot',
};

export type BodyType = 'm' | 'f';

export interface BodyDims {
  hipY: number;
  shoulderHalf: number;
  hipHalf: number;
  upperArm: number;
  foreArm: number;
  thigh: number;
  shin: number;
}

export function bodyDims(type: BodyType): BodyDims {
  return type === 'm'
    ? { hipY: 0.98, shoulderHalf: 0.195, hipHalf: 0.09, upperArm: 0.28, foreArm: 0.25, thigh: 0.42, shin: 0.425 }
    : { hipY: 0.97, shoulderHalf: 0.178, hipHalf: 0.097, upperArm: 0.265, foreArm: 0.235, thigh: 0.415, shin: 0.42 };
}

/** Ebeveyne gore dinlenme ofsetleri (metre, olcek 1) */
export function restOffsets(type: BodyType): Record<BoneName, Vector3> {
  const d = bodyDims(type);
  const sw = d.shoulderHalf;
  const o: Record<BoneName, Vector3> = {
    Hips: new Vector3(0, d.hipY, 0),
    Spine: new Vector3(0, 0.1, 0),
    Chest: new Vector3(0, type === 'm' ? 0.17 : 0.16, 0),
    Neck: new Vector3(0, type === 'm' ? 0.21 : 0.2, -0.005),
    Head: new Vector3(0, 0.08, 0.008),
    L_Shoulder: new Vector3(0.035, type === 'm' ? 0.155 : 0.15, -0.01),
    L_UpperArm: new Vector3(sw - 0.035, 0, 0),
    L_ForeArm: new Vector3(0.012, -d.upperArm, 0),
    L_Hand: new Vector3(0.006, -d.foreArm, 0.004),
    R_Shoulder: new Vector3(-0.035, type === 'm' ? 0.155 : 0.15, -0.01),
    R_UpperArm: new Vector3(-(sw - 0.035), 0, 0),
    R_ForeArm: new Vector3(-0.012, -d.upperArm, 0),
    R_Hand: new Vector3(-0.006, -d.foreArm, 0.004),
    L_UpperLeg: new Vector3(d.hipHalf, -0.05, 0),
    L_LowerLeg: new Vector3(-0.004, -d.thigh, 0.006),
    L_Foot: new Vector3(-0.004, -d.shin, -0.012),
    L_Toe: new Vector3(0, -0.05, 0.125),
    R_UpperLeg: new Vector3(-d.hipHalf, -0.05, 0),
    R_LowerLeg: new Vector3(0.004, -d.thigh, 0.006),
    R_Foot: new Vector3(0.004, -d.shin, -0.012),
    R_Toe: new Vector3(0, -0.05, 0.125),
  };
  return o;
}

/** Dinlenme pozunda kemiklerin karakter uzayindaki konumlari */
export function restPositions(type: BodyType): Record<BoneName, Vector3> {
  const off = restOffsets(type);
  const out = {} as Record<BoneName, Vector3>;
  for (const n of BONE_NAMES) {
    const p = PARENT[n];
    out[n] = p ? out[p].clone().add(off[n]) : off[n].clone();
  }
  return out;
}

export function createSkeleton(type: BodyType): { bones: Bone[]; skeleton: Skeleton; root: Bone } {
  const off = restOffsets(type);
  const bones = BONE_NAMES.map((n) => {
    const b = new Bone();
    b.name = n;
    b.position.copy(off[n]);
    return b;
  });
  for (const n of BONE_NAMES) {
    const p = PARENT[n];
    if (p) bones[BI[p]].add(bones[BI[n]]);
  }
  const root = bones[BI.Hips];
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones);
  return { bones, skeleton, root };
}
