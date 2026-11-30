import { Vector3, type PerspectiveCamera } from 'three';

type Target = Vector3 | (() => Vector3 | null);

interface Shot {
  kind: 'closeup' | 'win' | 'start';
  until: number;
  target: Target | null;
  /** Kadraja sigacak genislik (m) */
  width: number;
}

function damp(dt: number, tau: number): number {
  return 1 - Math.exp(-dt / Math.max(1e-4, tau));
}

/**
 * Halat cekme kamerasi: yandan, hafif yukaridan ve hafif capraz (derinlik hissi) bakar.
 * Ipin ortasini (bayragi) takip eder; olaylarda kisa yakin planlar yapar.
 */
export class HalatCamera {
  private readonly target = new Vector3(0, 1.1, 0);
  private readonly pos = new Vector3(0, 4, 16);
  private width = 8;
  private shot: Shot | null = null;
  private shake = 0;
  private t = 0;
  private init = false;
  smoothing = 1;

  event(kind: Shot['kind'], target: Target | null, seconds: number, width: number): void {
    // Zafer plani yakin planlarca bolunmesin
    if (this.shot?.kind === 'win' && kind === 'closeup' && performance.now() / 1000 < this.shot.until) return;
    this.shot = { kind, target, width, until: performance.now() / 1000 + seconds };
  }

  addShake(v: number): void {
    this.shake = Math.min(0.5, this.shake + v);
  }

  /** Acilis: genis plandan yavasca iceri */
  startWide(mult: number): void {
    this.width *= mult;
  }

  update(dt: number, cam: PerspectiveCamera, ropeX: number, portrait: boolean): void {
    this.t += dt;
    const now = performance.now() / 1000;
    if (this.shot && now > this.shot.until) this.shot = null;

    // Temel plan: bayrak ekranin ortasina yakin; dikeyde on 2 cekici, yatayda 4-5 cekici
    const baseW = portrait ? 5.0 : 11;
    let tx = ropeX * 0.8;
    let tz = 0;
    let w = baseW;
    let tau = 0.9 * this.smoothing;
    if (this.shot) {
      const t = typeof this.shot.target === 'function' ? this.shot.target() : this.shot.target;
      if (t) {
        tx = t.x;
        tz = t.z * 0.5;
      }
      w = this.shot.width;
      tau = (this.shot.kind === 'closeup' ? 0.55 : 0.8) * this.smoothing;
    }
    const first = !this.init;
    this.init = true;
    // Ilk karede kadraj dogrudan hedefte (acilista uzaktan yaklasma olmasin)
    this.width = first ? w : this.width + (w - this.width) * damp(dt, tau * 1.2);

    // Genislige gore mesafe (yatay gorus acisindan)
    const vf = (cam.fov * Math.PI) / 180;
    const tanH = Math.tan(vf / 2) * cam.aspect;
    const dist = Math.min(32, Math.max(3.2, this.width / 2 / tanH));
    // Dikey kadraj zemine gore: zemin cizgisi ekranin sabit bir yuksekliginde durur.
    // Dikeyde ust %40 arayuze ayrilir (skor, listeler), alt kisim TikTok yorumlarinin altinda kalan zemindir.
    const groundFrac = portrait ? 0.7 : 0.83;
    const viewH = 2 * dist * Math.tan(vf / 2);
    const ty = (groundFrac - 0.5) * viewH;
    const el = 0.13 + (portrait ? 0.03 : 0);
    const az = 0.1 + Math.sin(this.t * 0.06) * 0.07;
    const desired = new Vector3(tx, ty, tz);
    if (first) this.target.copy(desired);
    this.target.lerp(desired, damp(dt, tau));
    const p = new Vector3(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist).add(this.target);
    if (first) this.pos.copy(p);
    this.pos.lerp(p, damp(dt, tau * 0.8));

    cam.position.copy(this.pos);
    if (this.shake > 0.001) {
      const k = this.shake * 0.12;
      cam.position.x += Math.sin(this.t * 61) * k;
      cam.position.y += Math.sin(this.t * 47 + 1) * k;
      this.shake *= Math.exp(-dt * 5);
    }
    cam.lookAt(this.target);
  }
}
