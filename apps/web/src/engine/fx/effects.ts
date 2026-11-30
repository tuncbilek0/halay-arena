import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';

const _m = new Matrix4();
const _q = new Quaternion();
const _s = new Vector3();
const _p = new Vector3();
const _o = new Object3D();

const CONFETTI_COLORS = ['#ff3b5c', '#ffc94a', '#3bd3ff', '#7cff6b', '#ff8a3b', '#c56bff', '#ffffff', '#ff5ec4'];

function glowTexture(inner: string, outer: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function ringTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 16);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 16);
  const t = new CanvasTexture(c);
  return t;
}

function beamTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.0)');
  g.addColorStop(0.15, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(255,255,255,0.75)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const h = ctx.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)');
  h.addColorStop(0.5, 'rgba(0,0,0,0)');
  h.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 64, 256);
  return new CanvasTexture(c);
}

// ---------------------------------------------------------------------
//  Konfeti
// ---------------------------------------------------------------------
class Confetti {
  readonly mesh: InstancedMesh;
  private max: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private life: Float32Array;
  private next = 0;

  constructor(max: number) {
    this.max = max;
    const geo = new PlaneGeometry(0.06, 0.1);
    const mat = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.5, metalness: 0.2 });
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const color = new Color();
    for (let i = 0; i < max; i++) {
      color.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      this.mesh.setColorAt(i, color);
      this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    }
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.rot = new Float32Array(max * 3);
    this.spin = new Float32Array(max * 3);
    this.life = new Float32Array(max);
  }

  burst(origin: Vector3, dir: Vector3, count: number, speed: number, spread: number): void {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const i3 = i * 3;
      this.pos[i3] = origin.x;
      this.pos[i3 + 1] = origin.y;
      this.pos[i3 + 2] = origin.z;
      const v = speed * (0.6 + Math.random() * 0.6);
      this.vel[i3] = dir.x * v + (Math.random() - 0.5) * spread;
      this.vel[i3 + 1] = dir.y * v + (Math.random() - 0.5) * spread;
      this.vel[i3 + 2] = dir.z * v + (Math.random() - 0.5) * spread;
      for (let a = 0; a < 3; a++) {
        this.rot[i3 + a] = Math.random() * Math.PI * 2;
        this.spin[i3 + a] = (Math.random() - 0.5) * 14;
      }
      this.life[i] = 5 + Math.random() * 3;
    }
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      const i3 = i * 3;
      this.life[i] -= dt;
      // Hava direnci + yer cekimi + sallanma
      const drag = Math.exp(-dt * 1.6);
      this.vel[i3] *= drag;
      this.vel[i3 + 2] *= drag;
      this.vel[i3 + 1] = this.vel[i3 + 1] * drag - 3.2 * dt;
      if (this.vel[i3 + 1] < -1.1) this.vel[i3 + 1] = -1.1;
      this.pos[i3] += (this.vel[i3] + Math.sin(this.rot[i3] * 2) * 0.25) * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.01) {
        this.pos[i3 + 1] = 0.01;
        this.vel[i3] = this.vel[i3 + 1] = this.vel[i3 + 2] = 0;
        this.spin[i3] = this.spin[i3 + 1] = this.spin[i3 + 2] = 0;
        this.rot[i3] = Math.PI / 2;
      }
      for (let a = 0; a < 3; a++) this.rot[i3 + a] += this.spin[i3 + a] * dt;
      const sc = this.life[i] < 1 ? Math.max(0, this.life[i]) : 1;
      _o.position.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]);
      _o.rotation.set(this.rot[i3], this.rot[i3 + 1], this.rot[i3 + 2]);
      _o.scale.setScalar(sc);
      _o.updateMatrix();
      this.mesh.setMatrixAt(i, _o.matrix);
      if (this.life[i] <= 0) this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------
//  Havai fisek
// ---------------------------------------------------------------------
class Fireworks {
  readonly points: Points;
  private max: number;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private base: Float32Array;
  private next = 0;
  private rockets: { p: Vector3; v: Vector3; t: number; color: Color }[] = [];

  constructor(max: number) {
    this.max = max;
    const geo = new BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute('color', new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    const mat = new PointsMaterial({
      size: 0.35,
      map: glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.4)'),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new Points(geo, mat);
    this.points.frustumCulled = false;
  }

  launch(from: Vector3, height: number): void {
    const color = new Color().setHSL(Math.random(), 0.9, 0.6);
    this.rockets.push({
      p: from.clone(),
      v: new Vector3((Math.random() - 0.5) * 2, height, (Math.random() - 0.5) * 2),
      t: 0.9 + Math.random() * 0.4,
      color,
    });
  }

  private explode(at: Vector3, color: Color, n: number): void {
    const c2 = color.clone().offsetHSL(0.1, 0, 0.1);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const i3 = i * 3;
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = 6 + Math.random() * 3.5;
      this.pos[i3] = at.x;
      this.pos[i3 + 1] = at.y;
      this.pos[i3 + 2] = at.z;
      this.vel[i3] = r * Math.cos(th) * sp;
      this.vel[i3 + 1] = u * sp;
      this.vel[i3 + 2] = r * Math.sin(th) * sp;
      const c = k % 3 === 0 ? c2 : color;
      this.base[i3] = c.r;
      this.base[i3 + 1] = c.g;
      this.base[i3 + 2] = c.b;
      this.life[i] = 1.3 + Math.random() * 0.8;
    }
  }

  update(dt: number, count: number): void {
    for (const r of this.rockets) {
      r.t -= dt;
      r.v.y -= 9 * dt;
      r.p.addScaledVector(r.v, dt);
      // Iz
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const i3 = i * 3;
      this.pos[i3] = r.p.x;
      this.pos[i3 + 1] = r.p.y;
      this.pos[i3 + 2] = r.p.z;
      this.vel[i3] = this.vel[i3 + 1] = this.vel[i3 + 2] = 0;
      this.base[i3] = 1;
      this.base[i3 + 1] = 0.8;
      this.base[i3 + 2] = 0.5;
      this.life[i] = 0.35;
      if (r.t <= 0) this.explode(r.p, r.color, count);
    }
    this.rockets = this.rockets.filter((r) => r.t > 0);
    for (let i = 0; i < this.max; i++) {
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.col[i3] = this.col[i3 + 1] = this.col[i3 + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const drag = Math.exp(-dt * 2.2);
      this.vel[i3] *= drag;
      this.vel[i3 + 1] = this.vel[i3 + 1] * drag - 2.5 * dt;
      this.vel[i3 + 2] *= drag;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const a = Math.min(1, this.life[i] / 0.8) * (0.75 + Math.random() * 0.25);
      this.col[i3] = this.base[i3] * a;
      this.col[i3 + 1] = this.base[i3 + 1] * a;
      this.col[i3 + 2] = this.base[i3 + 2] * a;
    }
    const g = this.points.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('color').needsUpdate = true;
  }
}

// ---------------------------------------------------------------------
//  Kalpler
// ---------------------------------------------------------------------
class Hearts {
  readonly mesh: InstancedMesh;
  private max: number;
  private items: { p: Vector3; v: Vector3; life: number; s: number; ph: number }[] = [];

  constructor(max: number) {
    this.max = max;
    const sh = new Shape();
    sh.moveTo(0, -0.5);
    sh.bezierCurveTo(-0.1, -0.35, -0.55, -0.15, -0.55, 0.15);
    sh.bezierCurveTo(-0.55, 0.45, -0.2, 0.55, 0, 0.3);
    sh.bezierCurveTo(0.2, 0.55, 0.55, 0.45, 0.55, 0.15);
    sh.bezierCurveTo(0.55, -0.15, 0.1, -0.35, 0, -0.5);
    const geo = new ShapeGeometry(sh, 8);
    geo.scale(0.32, 0.32, 0.32);
    const mat = new MeshBasicMaterial({ color: '#ff3b6b', side: DoubleSide, transparent: true, opacity: 0.95 });
    this.mesh = new InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const c = new Color();
    for (let i = 0; i < max; i++) {
      c.setHSL(0.95 + Math.random() * 0.08, 0.9, 0.55 + Math.random() * 0.15);
      this.mesh.setColorAt(i, c);
    }
    this.mesh.count = 0;
  }

  burst(center: Vector3, radius: number, n: number): void {
    for (let k = 0; k < n && this.items.length < this.max; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      this.items.push({
        p: new Vector3(center.x + Math.cos(a) * r, 0.5 + Math.random() * 1.5, center.z + Math.sin(a) * r),
        v: new Vector3((Math.random() - 0.5) * 0.4, 1.2 + Math.random() * 1.4, (Math.random() - 0.5) * 0.4),
        life: 2.5 + Math.random() * 1.5,
        s: 0.6 + Math.random() * 0.8,
        ph: Math.random() * 10,
      });
    }
  }

  update(dt: number, cam: Vector3): void {
    this.items = this.items.filter((h) => (h.life -= dt) > 0);
    this.items.forEach((h, i) => {
      h.p.addScaledVector(h.v, dt);
      h.p.x += Math.sin(h.ph + h.life * 3) * 0.01;
      _o.position.copy(h.p);
      _o.lookAt(cam);
      _o.scale.setScalar(h.s * Math.min(1, h.life / 0.6) * Math.min(1, (4 - h.life) * 3 + 0.2));
      _o.updateMatrix();
      this.mesh.setMatrixAt(i, _o.matrix);
    });
    this.mesh.count = this.items.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------
//  Isik huzmeleri (sahte hacimsel)
// ---------------------------------------------------------------------
class Beams {
  readonly group = new Group();
  private beams: { mesh: Mesh; base: Vector3; phase: number; color: Color }[] = [];
  level = 0;
  target = 0;

  constructor() {
    const tex = beamTexture();
    const colors = ['#ff3b5c', '#3bd3ff', '#ffc94a', '#c56bff', '#7cff6b', '#ff8a3b'];
    for (let i = 0; i < 6; i++) {
      const geo = new ConeGeometry(1.4, 14, 24, 1, true);
      geo.translate(0, -7, 0);
      const mat = new MeshBasicMaterial({
        map: tex,
        color: colors[i],
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      const m = new Mesh(geo, mat);
      this.group.add(m);
      this.beams.push({ mesh: m, base: new Vector3(), phase: i * 1.1, color: new Color(colors[i]) });
    }
    this.group.visible = false;
  }

  layout(center: Vector3, radius: number): void {
    this.beams.forEach((b, i) => {
      const a = (i / this.beams.length) * Math.PI * 2;
      b.base.set(center.x + Math.cos(a) * (radius + 2), 11, center.z + Math.sin(a) * (radius + 2) - 1);
    });
  }

  update(dt: number, t: number, center: Vector3): void {
    this.level += (this.target - this.level) * (1 - Math.exp(-dt / 0.5));
    this.group.visible = this.level > 0.01;
    if (!this.group.visible) return;
    for (const b of this.beams) {
      b.mesh.position.copy(b.base);
      _p.set(center.x + Math.sin(t * 0.9 + b.phase) * 4, 0, center.z + Math.cos(t * 0.7 + b.phase * 1.3) * 3);
      // Koni asagi (-Y) bakiyor; hedefe cevir
      const dir = _p.clone().sub(b.base).normalize();
      _q.setFromUnitVectors(new Vector3(0, -1, 0), dir);
      b.mesh.quaternion.copy(_q);
      (b.mesh.material as MeshBasicMaterial).opacity = 0.32 * this.level;
    }
  }
}

// ---------------------------------------------------------------------
//  Karakter altindaki parlayan halkalar
// ---------------------------------------------------------------------
class Rings {
  readonly group = new Group();
  private pool: Mesh[] = [];
  private geo = new RingGeometry(0.42, 0.62, 48, 1);
  private tex = ringTexture();

  update(items: { p: Vector3; color: string; scale: number }[], t: number): void {
    while (this.pool.length < items.length) {
      const m = new Mesh(
        this.geo,
        new MeshBasicMaterial({ map: this.tex, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
      );
      m.rotation.x = -Math.PI / 2;
      this.group.add(m);
      this.pool.push(m);
    }
    this.pool.forEach((m, i) => {
      const it = items[i];
      m.visible = !!it;
      if (!it) return;
      m.position.set(it.p.x, 0.03, it.p.z);
      const pulse = 1 + Math.sin(t * 5 + i) * 0.08;
      m.scale.setScalar(it.scale * pulse);
      m.rotation.z = t * 0.8;
      (m.material as MeshBasicMaterial).color.set(it.color).multiplyScalar(1.6);
      (m.material as MeshBasicMaterial).opacity = 0.85;
    });
  }
}

/** Tum sahne efektleri */
export class EffectsSystem {
  readonly group = new Group();
  private confetti: Confetti;
  private fireworks: Fireworks;
  private hearts: Hearts;
  readonly beams = new Beams();
  readonly rings = new Rings();
  private sparkle: Points;
  private sparkleItems: { p: Vector3; v: Vector3; life: number }[] = [];
  private sparkleMax = 300;
  private time = 0;
  quality = 1;

  constructor() {
    this.confetti = new Confetti(900);
    this.fireworks = new Fireworks(2500);
    this.hearts = new Hearts(160);
    this.group.add(this.confetti.mesh, this.fireworks.points, this.hearts.mesh, this.beams.group, this.rings.group);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.sparkleMax * 3), 3).setUsage(DynamicDrawUsage));
    this.sparkle = new Points(
      g,
      new PointsMaterial({
        size: 0.18,
        color: '#ffe9a8',
        map: glowTexture('rgba(255,255,255,1)', 'rgba(255,220,140,0.5)'),
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.sparkle.frustumCulled = false;
    this.group.add(this.sparkle);
  }

  confettiBurst(center: Vector3, radius: number): void {
    const n = Math.round(260 * this.quality);
    for (const side of [-1, 1]) {
      const origin = new Vector3(center.x + side * (radius + 1), 0.6, center.z + 1);
      const dir = new Vector3(-side * 0.45, 1, -0.2).normalize();
      this.confetti.burst(origin, dir, n / 2, 11, 3);
    }
    this.confetti.burst(new Vector3(center.x, 7, center.z), new Vector3(0, -0.2, 0), Math.round(n * 0.6), 1.5, 4);
  }

  fireworksShow(center: Vector3, radius: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const from = new Vector3(center.x + (Math.random() - 0.5) * (radius * 2 + 6), 0, center.z - radius - 4 - Math.random() * 6);
        this.fireworks.launch(from, 15 + Math.random() * 6);
      }, i * 380 + Math.random() * 200);
    }
  }

  heartBurst(center: Vector3, radius: number): void {
    this.hearts.burst(center, radius, Math.round(70 * this.quality));
  }

  sparkleAt(p: Vector3, n: number): void {
    for (let k = 0; k < n && this.sparkleItems.length < this.sparkleMax; k++) {
      this.sparkleItems.push({
        p: new Vector3(p.x + (Math.random() - 0.5) * 0.7, 0.2 + Math.random() * 1.6, p.z + (Math.random() - 0.5) * 0.7),
        v: new Vector3((Math.random() - 0.5) * 0.3, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3),
        life: 0.8 + Math.random() * 0.8,
      });
    }
  }

  update(dt: number, camPos: Vector3, center: Vector3): void {
    this.time += dt;
    this.confetti.update(dt);
    this.fireworks.update(dt, Math.round(110 * this.quality));
    this.hearts.update(dt, camPos);
    this.beams.update(dt, this.time, center);
    this.sparkleItems = this.sparkleItems.filter((s) => (s.life -= dt) > 0);
    const arr = this.sparkle.geometry.getAttribute('position') as BufferAttribute;
    const a = arr.array as Float32Array;
    for (let i = 0; i < this.sparkleMax; i++) {
      const s = this.sparkleItems[i];
      if (s) {
        s.p.addScaledVector(s.v, dt);
        a[i * 3] = s.p.x;
        a[i * 3 + 1] = s.p.y;
        a[i * 3 + 2] = s.p.z;
      } else {
        a[i * 3] = 0;
        a[i * 3 + 1] = -100;
        a[i * 3 + 2] = 0;
      }
    }
    arr.needsUpdate = true;
  }
}

void _s;
