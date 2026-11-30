import { Object3D, Quaternion, Vector3 } from 'three';

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _dir = new Vector3();
const _pole = new Vector3();
const _e = new Vector3();
const _end = new Vector3();
const _u = new Vector3();
const _v = new Vector3();
const _q = new Quaternion();
const _qw = new Quaternion();
const _pq = new Quaternion();

/** Nesneye dunya uzayinda donus atar (yerel donusu ebeveyne gore hesaplar) */
export function setWorldQuaternion(obj: Object3D, qWorld: Quaternion): void {
  if (obj.parent) {
    obj.parent.getWorldQuaternion(_pq);
    obj.quaternion.copy(_pq.invert().multiply(qWorld));
  } else {
    obj.quaternion.copy(qWorld);
  }
}

/**
 * Analitik iki kemikli ters kinematik (kol: omuz-dirsek-bilek, bacak: kalca-diz-ayak bilegi).
 * Dunya uzayinda calisir; karakter olcegi ve donusunden bagimsizdir.
 * @param pole Eklemin (dirsek/diz) bukulecegi dunya yonu
 * @returns hedefe ulasildiysa true, uzaksa (gerilmis) false
 */
export function solveTwoBone(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, pole: Vector3): boolean {
  upper.getWorldPosition(_a);
  lower.getWorldPosition(_b);
  end.getWorldPosition(_c);
  const l1 = _a.distanceTo(_b);
  const l2 = _b.distanceTo(_c);
  _dir.subVectors(target, _a);
  let d = _dir.length();
  if (d < 1e-5 || l1 < 1e-5 || l2 < 1e-5) return false;
  _dir.divideScalar(d);
  const reach = l1 + l2;
  const reached = d <= reach * 0.999;
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.002), reach * 0.9995);
  const cosA = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  _pole.copy(pole).addScaledVector(_dir, -pole.dot(_dir));
  if (_pole.lengthSq() < 1e-8) {
    _pole.set(0, -1, 0).addScaledVector(_dir, -_dir.y);
    if (_pole.lengthSq() < 1e-8) _pole.set(0, 0, 1);
  }
  _pole.normalize();

  _e.copy(_a).addScaledVector(_dir, l1 * cosA).addScaledVector(_pole, l1 * sinA);
  _end.copy(_a).addScaledVector(_dir, d);

  // Ust kemigi dirsege cevir
  _u.subVectors(_b, _a).normalize();
  _v.subVectors(_e, _a).normalize();
  _q.setFromUnitVectors(_u, _v);
  upper.getWorldQuaternion(_qw);
  _qw.premultiply(_q);
  setWorldQuaternion(upper, _qw);
  upper.updateMatrixWorld(true);

  // Alt kemigi hedefe cevir
  lower.getWorldPosition(_b);
  end.getWorldPosition(_c);
  _u.subVectors(_c, _b).normalize();
  _v.subVectors(_end, _b).normalize();
  _q.setFromUnitVectors(_u, _v);
  lower.getWorldQuaternion(_qw);
  _qw.premultiply(_q);
  setWorldQuaternion(lower, _qw);
  lower.updateMatrixWorld(true);
  return reached;
}
