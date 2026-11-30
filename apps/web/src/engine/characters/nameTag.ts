import { CanvasTexture, LinearFilter, SRGBColorSpace, Sprite, SpriteMaterial } from 'three';

/* Karakter uzerindeki isim etiketi: canvas dokulu, her zaman kameraya bakan sprite. */

const W = 512;
const H = 128;

const avatarCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Canvas'a yazmadan once yazi tipinin yuklenmesini bekle (yoksa yedek yazi tipiyle cizilir) */
const fontReady: Promise<unknown> | null =
  typeof document !== 'undefined' && document.fonts
    ? Promise.all([document.fonts.load('800 50px "Baloo 2"'), document.fonts.load('800 40px "Baloo 2"')]).catch(() => undefined)
    : null;

function loadAvatar(url: string): Promise<HTMLImageElement | null> {
  let p = avatarCache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
      setTimeout(() => resolve(null), 8000);
    });
    avatarCache.set(url, p);
    // Bellek siniri: en eski kayitlari at
    if (avatarCache.size > 400) {
      const first = avatarCache.keys().next().value;
      if (first) avatarCache.delete(first);
    }
  }
  return p;
}

export type TagStyle = 'dancer' | 'leader' | 'musician' | 'special' | 'gifter';

/** #rrggbb rengini siyaha dogru koyulastirir */
function shade(hex: string, t: number): string {
  const p = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.round(((p >> s) & 255) * (1 - t));
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}

function hueFromSeed(seed: number) {
  return seed % 360;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-16, 8);
  ctx.lineTo(-18, -8);
  ctx.lineTo(-8, 0);
  ctx.lineTo(0, -12);
  ctx.lineTo(8, 0);
  ctx.lineTo(18, -8);
  ctx.lineTo(16, 8);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -12, 0, 8);
  g.addColorStop(0, '#fff1b0');
  g.addColorStop(1, '#e0a21a');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#8a5a00';
  ctx.stroke();
  ctx.restore();
}

export class NameTag {
  readonly sprite: Sprite;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private texture: CanvasTexture;
  private name = '';
  private style: TagStyle = 'dancer';
  private tint: string | undefined;
  private avatar: HTMLImageElement | null = null;
  private avatarUrl?: string;
  private disposed = false;
  aspect = W / H;

  constructor(
    name: string,
    private readonly seed: number,
    style: TagStyle = 'dancer',
    avatarUrl?: string,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    const mat = new SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, depthTest: true });
    this.sprite = new Sprite(mat);
    this.sprite.renderOrder = 10;
    this.sprite.center.set(0.5, 0);
    this.set(name, style, avatarUrl);
    void fontReady?.then(() => {
      if (!this.disposed) this.draw();
    });
  }

  /** @param tint takim rengi (halat cekme): normal etiketin zemini bu renge boyanir */
  set(name: string, style: TagStyle, avatarUrl?: string, tint?: string): void {
    if (name === this.name && style === this.style && avatarUrl === this.avatarUrl && tint === this.tint) return;
    this.name = name;
    this.style = style;
    this.tint = tint;
    if (avatarUrl !== this.avatarUrl) {
      this.avatarUrl = avatarUrl;
      this.avatar = null;
      if (avatarUrl) {
        void loadAvatar(avatarUrl).then((img) => {
          if (this.disposed || this.avatarUrl !== avatarUrl) return;
          this.avatar = img;
          this.draw();
        });
      }
    }
    this.draw();
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    const leader = this.style === 'leader';
    const special = this.style === 'special' || this.style === 'musician';
    const gifter = this.style === 'gifter';
    const font = `800 ${leader ? 50 : 46}px "Baloo 2", "Segoe UI", sans-serif`;
    ctx.font = font;
    const text = this.name;
    const tw = Math.min(ctx.measureText(text).width, W - 150);
    const avatarSize = 72;
    const padX = 22;
    const w = tw + padX * 2 + avatarSize + 12;
    const h = 92;
    const x = (W - w) / 2;
    const y = H - h - 6;

    // Golge
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    roundRect(ctx, x, y, w, h, h / 2);
    if (leader) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, '#ffdf7a');
      g.addColorStop(1, '#e09a12');
      ctx.fillStyle = g;
    } else if (special) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, '#ff5a7a');
      g.addColorStop(1, '#c4123a');
      ctx.fillStyle = g;
    } else if (this.tint) {
      // Takim rengi: ustte rengin kendisi, altta koyu tonu (beyaz yazi okunur kalsin)
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, this.tint);
      g.addColorStop(1, shade(this.tint, 0.45));
      ctx.fillStyle = g;
    } else if (gifter) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, 'rgba(120, 50, 190, 0.92)');
      g.addColorStop(1, 'rgba(60, 20, 110, 0.92)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = 'rgba(14, 16, 26, 0.78)';
    }
    ctx.fill();
    ctx.restore();
    roundRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, h / 2 - 1.5);
    ctx.lineWidth = 3;
    ctx.strokeStyle = leader ? 'rgba(255,255,255,0.75)' : special ? 'rgba(255,255,255,0.6)' : gifter ? '#ffc94a' : 'rgba(255,255,255,0.22)';
    ctx.stroke();

    // Avatar dairesi
    const ax = x + 10 + avatarSize / 2;
    const ay = y + h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, avatarSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (this.avatar) {
      ctx.drawImage(this.avatar, ax - avatarSize / 2, ay - avatarSize / 2, avatarSize, avatarSize);
    } else {
      const hue = hueFromSeed(this.seed);
      const g = ctx.createLinearGradient(ax - 36, ay - 36, ax + 36, ay + 36);
      g.addColorStop(0, `hsl(${hue}, 70%, 58%)`);
      g.addColorStop(1, `hsl(${(hue + 40) % 360}, 70%, 42%)`);
      ctx.fillStyle = g;
      ctx.fillRect(ax - 40, ay - 40, 80, 80);
      ctx.fillStyle = '#fff';
      ctx.font = '800 40px "Baloo 2", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const initial = Array.from(text.replace(/^[^\p{L}\p{N}]+/u, ''))[0] ?? '?';
      ctx.fillText(initial.toLocaleUpperCase('tr-TR'), ax, ay + 3);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(ax, ay, avatarSize / 2, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = leader ? '#fff6d0' : 'rgba(255,255,255,0.85)';
    ctx.stroke();

    // Isim
    ctx.font = font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = leader ? '#3b2200' : '#ffffff';
    const tx = ax + avatarSize / 2 + 12;
    let display = text;
    // "Isim · durum" etiketlerinde (tavaf / taslama) durum korunur, isim kisaltilir
    const sep = text.lastIndexOf(' · ');
    if (sep > 0 && ctx.measureText(text).width > tw + 1) {
      const tail = text.slice(sep);
      let head = text.slice(0, sep);
      while (head.length > 1 && ctx.measureText(`${head}…${tail}`).width > tw + 1) head = head.slice(0, -1);
      display = `${head.trimEnd()}…${tail}`;
    }
    while (ctx.measureText(display).width > tw + 1 && display.length > 1) display = display.slice(0, -1);
    if (display !== text && !display.endsWith('…') && sep < 0) display = display.slice(0, -1) + '…';
    ctx.fillText(display, tx, ay + 3);

    if (leader) drawCrown(ctx, W / 2, y - 6, 1.5);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.disposed = true;
    this.texture.dispose();
    this.sprite.material.dispose();
  }
}
