import { Vector3 } from 'three';

/**
 * Ayak yerlestirme planlayicisi.
 * Ayak yerdeyken dunya uzayinda SABITTIR (kayma olmaz). Yeni bir adim
 * basladiginda hedef hesaplanir ve ayak bir kavis cizerek oraya gider.
 */
export class FootState {
  readonly planted = new Vector3();
  readonly from = new Vector3();
  readonly to = new Vector3();
  readonly kickDir = new Vector3();
  t0 = 0;
  t1 = 0;
  lift = 0;
  kick = 0;
  stomp = false;
  swinging = false;
  /** Bu karedeki ayak konumu (y dahil) */
  readonly current = new Vector3();
  /** Ayak egimi (rad, + burun asagi) */
  pitch = 0;
  toe = 0;
  /** Yeni basildi (ses/ toz efekti icin) */
  justLanded = false;

  place(p: Vector3): void {
    this.planted.copy(p).setY(0);
    this.current.copy(this.planted);
    this.swinging = false;
  }

  begin(now: number, dur: number, target: Vector3, lift: number, kick: number, kickDir: Vector3, stomp: boolean): void {
    // Hala havadaysa mevcut konumdan devam et
    if (this.swinging) this.planted.copy(this.current).setY(0);
    this.from.copy(this.planted);
    this.to.copy(target).setY(0);
    this.t0 = now;
    this.t1 = now + Math.max(0.08, dur);
    this.lift = lift;
    this.kick = kick;
    this.kickDir.copy(kickDir);
    this.stomp = stomp;
    this.swinging = true;
  }

  update(now: number): void {
    this.justLanded = false;
    if (!this.swinging) {
      this.current.copy(this.planted);
      this.pitch *= 0.8;
      this.toe *= 0.8;
      return;
    }
    let u = (now - this.t0) / (this.t1 - this.t0);
    if (u >= 1) {
      this.swinging = false;
      this.planted.copy(this.to);
      this.current.copy(this.planted);
      this.justLanded = true;
      this.pitch = 0;
      this.toe = 0;
      return;
    }
    u = Math.max(0, u);
    const e = u * u * u * (u * (u * 6 - 15) + 10); // smootherstep
    this.current.lerpVectors(this.from, this.to, e);
    const arc = Math.sin(Math.PI * u);
    if (this.kick > 0) this.current.addScaledVector(this.kickDir, this.kick * Math.pow(arc, 1.4));
    const yArc = this.stomp ? Math.sin(Math.PI * Math.pow(u, 0.65)) : arc;
    this.current.y = this.lift * yArc;
    // Kalkista burun asagi, tekmede burun yukari
    this.pitch = this.kick > 0.05 ? -0.45 * arc : 0.35 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u);
    this.toe = this.kick > 0.05 ? 0 : 0.5 * Math.sin(Math.PI * Math.min(1, u * 2));
  }
}
