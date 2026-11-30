import {
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  type BufferAttribute,
} from 'three';

/* Karakter aksesuarlari: kirmizi mendil, davul + tokmak + cubuk, zurna */

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------------
//  Mendil (oyali kirmizi halay mendili) - kumas dalgalanmasi CPU'da
// ---------------------------------------------------------------------

let mendilTex: CanvasTexture | null = null;
function getMendilTexture(): CanvasTexture {
  if (mendilTex) return mendilTex;
  mendilTex = canvasTex(128, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 128, 128);
    g.addColorStop(0, '#e0102a');
    g.addColorStop(1, '#b0071c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    // Oya kenari
    ctx.fillStyle = '#ffd56b';
    for (let i = 0; i < 128; i += 8) {
      for (const [x, y] of [
        [i + 4, 4],
        [i + 4, 124],
        [4, i + 4],
        [124, i + 4],
      ]) {
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(255,220,140,0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 108, 108);
  });
  return mendilTex;
}

export class Mendil {
  readonly mesh: Mesh;
  private base: Float32Array;
  private geo: PlaneGeometry;

  constructor(size = 0.36) {
    this.geo = new PlaneGeometry(size, size, 8, 8);
    // Kose (sol ust) tutma noktasi olsun
    this.geo.translate(size / 2, -size / 2, 0);
    this.base = (this.geo.getAttribute('position').array as Float32Array).slice();
    const mat = new MeshStandardMaterial({ map: getMendilTexture(), side: DoubleSide, roughness: 0.85 });
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.castShadow = true;
  }

  /** @param energy 0-2 arasi sallanma enerjisi */
  update(t: number, energy: number): void {
    const pos = this.geo.getAttribute('position') as BufferAttribute;
    const a = pos.array as Float32Array;
    const b = this.base;
    for (let i = 0; i < a.length; i += 3) {
      const x = b[i];
      const y = b[i + 1];
      const d = Math.hypot(x, y);
      const w1 = Math.sin(t * 9 - d * 14) * 0.06 * d * energy;
      const w2 = Math.sin(t * 6.3 + x * 11 + y * 7) * 0.035 * d * energy;
      a[i] = x + w2 * 0.6;
      a[i + 1] = y - d * d * 0.35 + Math.cos(t * 7 - d * 10) * 0.02 * d * energy;
      a[i + 2] = w1 + w2;
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
  }
}

// ---------------------------------------------------------------------
//  Davul
// ---------------------------------------------------------------------

let drumShellTex: CanvasTexture | null = null;
function getDrumShellTexture(): CanvasTexture {
  if (drumShellTex) return drumShellTex;
  drumShellTex = canvasTex(256, 64, (ctx) => {
    ctx.fillStyle = '#7a2a12';
    ctx.fillRect(0, 0, 256, 64);
    // Zikzak gergi ipleri ve suslemeler
    ctx.strokeStyle = '#f1dfb8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const x = i * 16;
      ctx.lineTo(x, i % 2 === 0 ? 6 : 58);
    }
    ctx.stroke();
    ctx.fillStyle = '#d6a73c';
    ctx.fillRect(0, 0, 256, 4);
    ctx.fillRect(0, 60, 256, 4);
    ctx.fillStyle = '#1d6e9e';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.arc(i * 16 + 8, 32, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  return drumShellTex;
}

let skinTex: CanvasTexture | null = null;
function getDrumHeadTexture(): CanvasTexture {
  if (skinTex) return skinTex;
  skinTex = canvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
    g.addColorStop(0, '#efe0bf');
    g.addColorStop(0.85, '#dcc59a');
    g.addColorStop(1, '#a8875a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(120,90,50,${Math.random() * 0.08})`;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
  });
  return skinTex;
}

export interface DrumSet {
  drum: Group;
  tokmak: Group;
  cubuk: Group;
  /** Davul derilerinin davul grubuna gore yerel x konumu */
  headX: number;
  radius: number;
}

export function createDrumSet(): DrumSet {
  const radius = 0.27;
  const depth = 0.3;
  const drum = new Group();
  const shell = new Mesh(
    new CylinderGeometry(radius, radius, depth, 32, 1, true),
    new MeshStandardMaterial({ map: getDrumShellTexture(), roughness: 0.6, side: DoubleSide }),
  );
  shell.rotation.z = Math.PI / 2;
  shell.castShadow = true;
  drum.add(shell);
  const headMat = new MeshStandardMaterial({ map: getDrumHeadTexture(), roughness: 0.9 });
  const rimMat = new MeshStandardMaterial({ color: new Color('#3b1a0c'), roughness: 0.5 });
  for (const s of [1, -1]) {
    const head = new Mesh(new CircleGeometry(radius * 0.99, 32), headMat);
    head.position.x = (s * depth) / 2;
    head.rotation.y = (s * Math.PI) / 2;
    drum.add(head);
    const rim = new Mesh(new TorusGeometry(radius, 0.014, 8, 40), rimMat);
    rim.position.x = (s * depth) / 2;
    rim.rotation.y = Math.PI / 2;
    drum.add(rim);
  }
  // Askı kayisi
  const strap = new Mesh(new CylinderGeometry(0.012, 0.012, 0.42, 6), new MeshStandardMaterial({ color: '#4a2b16' }));
  strap.position.set(0.05, radius + 0.15, -0.12);
  strap.rotation.z = -0.4;
  drum.add(strap);

  const wood = new MeshStandardMaterial({ color: '#8a5a32', roughness: 0.55 });
  const felt = new MeshStandardMaterial({ color: '#5a3a22', roughness: 1 });
  const tokmak = new Group();
  const stick = new Mesh(new CylinderGeometry(0.012, 0.014, 0.34, 8), wood);
  stick.position.y = -0.17;
  tokmak.add(stick);
  const ball = new Mesh(new SphereGeometry(0.048, 12, 10), felt);
  ball.position.y = -0.34;
  tokmak.add(ball);

  const cubuk = new Group();
  const thin = new Mesh(new CylinderGeometry(0.005, 0.007, 0.44, 6), wood);
  thin.position.y = -0.22;
  cubuk.add(thin);
  return { drum, tokmak, cubuk, headX: depth / 2, radius };
}

// ---------------------------------------------------------------------
//  Zurna
// ---------------------------------------------------------------------

export function createZurna(): Group {
  const g = new Group();
  const pts: Vector2[] = [];
  const len = 0.44;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    // Dar govdeden genis kalaga (bell)
    const r = 0.011 + 0.012 * t + 0.045 * Math.pow(t, 6);
    pts.push(new Vector2(r, t * len));
  }
  const body = new Mesh(
    new LatheGeometry(pts, 18),
    new MeshStandardMaterial({ color: '#5a2414', roughness: 0.45, side: DoubleSide }),
  );
  body.castShadow = true;
  g.add(body);
  const metal = new MeshStandardMaterial({ color: '#cfd2d6', metalness: 0.85, roughness: 0.3 });
  for (const y of [0.04, 0.12, 0.3]) {
    const ring = new Mesh(new TorusGeometry(0.0125 + y * 0.03, 0.0035, 6, 16), metal);
    ring.position.y = y;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  const disc = new Mesh(new CylinderGeometry(0.022, 0.022, 0.004, 16), metal);
  disc.position.y = -0.005;
  g.add(disc);
  const reed = new Mesh(new CylinderGeometry(0.004, 0.006, 0.035, 6), new MeshStandardMaterial({ color: '#c9a76a' }));
  reed.position.y = -0.024;
  g.add(reed);
  return g;
}
