import { CanvasTexture, ClampToEdgeWrapping, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';

/* Prosedurel (kodla uretilen) dokular: dis kaynak veya lisans gerektirmez. */

const cache = new Map<string, CanvasTexture>();

function make(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = 1,
  /** Maske dokulari (alphaMap) dogrusal okunmali ve kenarda tekrar etmemeli */
  mask = false,
): CanvasTexture {
  const k = `${key}:${repeat}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = mask ? NoColorSpace : SRGBColorSpace;
  t.wrapS = t.wrapT = mask ? ClampToEdgeWrapping : RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  cache.set(k, t);
  return t;
}

function rnd(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Dikissiz (periyodik) deger gurultusu, [0,1]. Her oktavin hucre sayisi dokuyu tam boler,
 * kafes kenarda sarildigi icin doku tekrarlandiginda ek yeri gorunmez.
 */
function tileNoise(size: number, cells: number[], weights: number[], seed: number): Float32Array {
  const out = new Float32Array(size * size);
  const r = rnd(seed);
  cells.forEach((n, o) => {
    const lat = new Float32Array(n * n).map(() => r());
    const cs = size / n;
    for (let y = 0; y < size; y++) {
      const fy = y / cs;
      const y0 = Math.floor(fy) % n;
      const y1 = (y0 + 1) % n;
      let ty = fy - Math.floor(fy);
      ty = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = x / cs;
        const x0 = Math.floor(fx) % n;
        const x1 = (x0 + 1) % n;
        let tx = fx - Math.floor(fx);
        tx = tx * tx * (3 - 2 * tx);
        const a = lat[y0 * n + x0] + (lat[y0 * n + x1] - lat[y0 * n + x0]) * tx;
        const b = lat[y1 * n + x0] + (lat[y1 * n + x1] - lat[y1 * n + x0]) * tx;
        out[y * size + x] += (a + (b - a) * ty) * weights[o];
      }
    }
  });
  return out;
}

/** Kenara yakin cizimleri karsi kenarda da tekrarlar (tekrarlanan dokuda dikis olmasin) */
function wrapDraw(w: number, h: number, x: number, y: number, pad: number, draw: (x: number, y: number) => void) {
  const xs = [x];
  const ys = [y];
  if (x < pad) xs.push(x + w);
  if (x > w - pad) xs.push(x - w);
  if (y < pad) ys.push(y + h);
  if (y > h - pad) ys.push(y - h);
  for (const px of xs) for (const py of ys) draw(px, py);
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, colors: string[], size: [number, number], seed: number) {
  const r = rnd(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    const s = size[0] + r() * (size[1] - size[0]);
    ctx.globalAlpha = 0.25 + r() * 0.5;
    ctx.beginPath();
    ctx.ellipse(r() * w, r() * h, s, s * (0.5 + r() * 0.7), r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Yumusak kenarli daire leke (radyal gradyan) */
function blob(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rgb: string, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, s);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - s, y - s, s * 2, s * 2);
}

export const tex = {
  /**
   * Toprak zeminin kenar maskesi (alphaMap, tekrar 1): dairenin kenari cimene
   * keskin bir cizgiyle degil, duzensiz ve yumusak bir gecisle karisir.
   */
  dirtEdge: () =>
    make(
      'dirtEdge',
      512,
      512,
      (ctx, w) => {
        const c = w / 2;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, w);
        const g = ctx.createRadialGradient(c, c, c * 0.74, c, c, c * 0.97);
        g.addColorStop(0, '#fff');
        g.addColorStop(1, '#000');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c, c, c, 0, Math.PI * 2);
        ctx.fill();
        const r = rnd(11);
        for (let i = 0; i < 320; i++) {
          const a = r() * Math.PI * 2;
          const rr = c * (0.76 + r() * 0.18);
          blob(ctx, c + Math.cos(a) * rr, c + Math.sin(a) * rr, 8 + r() * 26, r() < 0.5 ? '255,255,255' : '0,0,0', 0.3 + r() * 0.45);
        }
      },
      1,
      true,
    ),
  /**
   * Toprak zeminde buyuk olcekli cesitlilik (tekrar 1, saydam): nemli/koyu ve tozlu/acik
   * lekeler, dans alaninda cignenmis halka. Tekrarlayan ince dokunun "zimpara" gorunumunu kirar.
   */
  dirtMacro: () =>
    make('dirtMacro', 1024, 1024, (ctx, w) => {
      ctx.clearRect(0, 0, w, w);
      const c = w / 2;
      const r = rnd(21);
      for (let i = 0; i < 90; i++) {
        const dark = r() < 0.55;
        blob(ctx, r() * w, r() * w, 50 + r() * 170, dark ? '62,44,26' : '214,190,150', dark ? 0.1 + r() * 0.16 : 0.08 + r() * 0.12);
      }
      // Dans edilen bolge: daha koyu ve sikismis toprak
      for (let i = 0; i < 520; i++) {
        const a = r() * Math.PI * 2;
        const rr = c * (0.2 + r() * 0.42);
        blob(ctx, c + Math.cos(a) * rr, c + Math.sin(a) * rr, 14 + r() * 36, '74,52,32', 0.04 + r() * 0.07);
      }
      // Ince catlak/iz cizgileri
      ctx.lineCap = 'round';
      for (let i = 0; i < 160; i++) {
        let x = r() * w;
        let y = r() * w;
        let a = r() * Math.PI * 2;
        ctx.strokeStyle = `rgba(70,50,30,${0.08 + r() * 0.12})`;
        ctx.lineWidth = 1 + r() * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
          a += (r() - 0.5) * 1.2;
          x += Math.cos(a) * (6 + r() * 12);
          y += Math.sin(a) * (6 + r() * 12);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }),

  dirt: (repeat = 1) =>
    make('dirt', 512, 512, (ctx, w, h) => {
      // Cok olcekli, kendini tekrarlayan (dikissiz) gurultu: duzgun noktali "zimpara" yerine dogal toprak
      const img = ctx.createImageData(w, h);
      const base = [156, 123, 86];
      const n1 = tileNoise(w, [8, 16, 32, 64, 128], [0.32, 0.24, 0.18, 0.14, 0.12], 5);
      const n2 = tileNoise(w, [4, 12], [0.6, 0.4], 9);
      const r = rnd(13);
      for (let i = 0; i < w * h; i++) {
        const v = (n1[i] - 0.5) * 0.42 + (r() - 0.5) * 0.07;
        const warm = (n2[i] - 0.5) * 0.18;
        img.data[i * 4] = clamp255(base[0] * (1 + v + warm));
        img.data[i * 4 + 1] = clamp255(base[1] * (1 + v));
        img.data[i * 4 + 2] = clamp255(base[2] * (1 + v - warm));
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      // Kucuk taneler ve tas golgeleri (kenarda sarilarak cizilir, dikis olusmaz)
      const q = rnd(14);
      for (let i = 0; i < 260; i++) {
        const x = q() * w;
        const y = q() * h;
        const s = 1 + q() * 2.6;
        const rot = q() * Math.PI;
        wrapDraw(w, h, x, y, s + 2, (px, py) => {
          ctx.fillStyle = 'rgba(40,28,16,0.35)';
          ctx.beginPath();
          ctx.ellipse(px + s * 0.35, py + s * 0.35, s, s * 0.75, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = ['#b9a183', '#a08a70', '#cbb594', '#8f7b63'][i % 4];
          ctx.beginPath();
          ctx.ellipse(px, py, s, s * 0.75, rot, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }, repeat),
  grass: (repeat = 1) =>
    make('grass', 512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#5d7d3a';
      ctx.fillRect(0, 0, w, h);
      speckle(ctx, w, h, 4000, ['#6b8c42', '#4f6d30', '#77984a', '#58763a', '#86a656'], [1, 5], 3);
      const r = rnd(4);
      ctx.strokeStyle = 'rgba(140,170,90,0.35)';
      for (let i = 0; i < 1500; i++) {
        const x = r() * w;
        const y = r() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (r() - 0.5) * 4, y - 4 - r() * 6);
        ctx.stroke();
      }
    }, repeat),
  lawn: (repeat = 1) =>
    make('lawn', 512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#4f8a3a';
      ctx.fillRect(0, 0, w, h);
      // Bicilmis cim seritleri
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(0, (i * h) / 8, w, h / 8);
      }
      speckle(ctx, w, h, 3000, ['#5a9944', '#45793a', '#66a64c'], [1, 3], 5);
    }, repeat),
  cobble: (repeat = 1) =>
    make('cobble', 512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#6e6862';
      ctx.fillRect(0, 0, w, h);
      const r = rnd(6);
      const n = 12;
      const s = w / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const ox = (y % 2) * s * 0.5;
          const g = 150 + Math.floor(r() * 40);
          ctx.fillStyle = `rgb(${g},${g - 6},${g - 14})`;
          ctx.beginPath();
          const cx = x * s + ox + s / 2;
          const cy = y * s + s / 2;
          ctx.ellipse(cx % w, cy, s * 0.46, s * 0.44, r() * 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.25)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      speckle(ctx, w, h, 800, ['#5a5550', '#9a948c'], [0.5, 2], 7);
    }, repeat),
  plaza: (repeat = 1) =>
    make('plaza', 512, 512, (ctx, w, h) => {
      const r = rnd(8);
      const n = 8;
      const s = w / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const g = 175 + Math.floor(r() * 30);
          ctx.fillStyle = (x + y) % 2 ? `rgb(${g},${g - 8},${g - 18})` : `rgb(${g - 25},${g - 30},${g - 38})`;
          ctx.fillRect(x * s, y * s, s, s);
        }
      }
      ctx.strokeStyle = 'rgba(60,50,40,0.5)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath();
        ctx.moveTo(i * s, 0);
        ctx.lineTo(i * s, h);
        ctx.moveTo(0, i * s);
        ctx.lineTo(w, i * s);
        ctx.stroke();
      }
      speckle(ctx, w, h, 1500, ['#8a8075', '#c9bfb2'], [0.5, 2], 9);
    }, repeat),
  parquet: (repeat = 1) =>
    make('parquet', 512, 512, (ctx, w, h) => {
      const r = rnd(10);
      const pw = w / 8;
      const ph = h / 2;
      for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 8; x++) {
          const hue = 26 + r() * 8;
          const l = 32 + r() * 12;
          ctx.fillStyle = `hsl(${hue}, 45%, ${l}%)`;
          const off = (x % 2) * ph * 0.5;
          ctx.fillRect(x * pw, y * ph + off, pw, ph);
          ctx.fillRect(x * pw, y * ph + off - h, pw, ph);
          // Damar
          ctx.strokeStyle = `hsla(${hue}, 40%, ${l - 10}%, 0.4)`;
          for (let k = 0; k < 6; k++) {
            ctx.beginPath();
            const gx = x * pw + r() * pw;
            ctx.moveTo(gx, 0);
            ctx.bezierCurveTo(gx + 4, h * 0.3, gx - 4, h * 0.6, gx + 2, h);
            ctx.stroke();
          }
        }
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= 8; x++) {
        ctx.beginPath();
        ctx.moveTo(x * pw, 0);
        ctx.lineTo(x * pw, h);
        ctx.stroke();
      }
    }, repeat),
  marble: (repeat = 1) =>
    make('marble', 512, 512, (ctx, w, h) => {
      const n = 4;
      const s = w / n;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          ctx.fillStyle = (x + y) % 2 ? '#e9e1d4' : '#8a7a86';
          ctx.fillRect(x * s, y * s, s, s);
        }
      const r = rnd(11);
      ctx.globalAlpha = 0.18;
      for (let i = 0; i < 60; i++) {
        ctx.strokeStyle = r() < 0.5 ? '#9a8f80' : '#ffffff';
        ctx.lineWidth = 1 + r() * 2;
        ctx.beginPath();
        let x = r() * w;
        let y = r() * h;
        ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          x += (r() - 0.5) * 80;
          y += (r() - 0.3) * 60;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(200,170,100,0.6)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath();
        ctx.moveTo(i * s, 0);
        ctx.lineTo(i * s, h);
        ctx.moveTo(0, i * s);
        ctx.lineTo(w, i * s);
        ctx.stroke();
      }
    }, repeat),
  plaster: (repeat = 1) =>
    make('plaster', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e9dfcc';
      ctx.fillRect(0, 0, w, h);
      speckle(ctx, w, h, 1200, ['#d9cdb6', '#f3ebdc', '#cfc2a8'], [1, 5], 12);
    }, repeat),
  stoneWall: (repeat = 1) =>
    make('stonewall', 512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#7b6f60';
      ctx.fillRect(0, 0, w, h);
      const r = rnd(13);
      let y = 0;
      while (y < h) {
        const rh = 18 + r() * 22;
        let x = -r() * 30;
        while (x < w) {
          const rw = 30 + r() * 50;
          const g = 120 + Math.floor(r() * 60);
          ctx.fillStyle = `rgb(${g},${g - 10},${g - 25})`;
          ctx.beginPath();
          ctx.roundRect(x + 2, y + 2, rw - 4, rh - 4, 6);
          ctx.fill();
          x += rw;
        }
        y += rh;
      }
    }, repeat),
  wood: (repeat = 1) =>
    make('wood', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#7a5332';
      ctx.fillRect(0, 0, w, h);
      const r = rnd(14);
      for (let i = 0; i < 40; i++) {
        ctx.strokeStyle = `rgba(${60 + r() * 40},${35 + r() * 20},${15},0.35)`;
        ctx.lineWidth = 1 + r() * 2;
        ctx.beginPath();
        const y = r() * h;
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.3, y + 6, w * 0.6, y - 6, w, y + 2);
        ctx.stroke();
      }
    }, repeat),
  roof: (repeat = 1) =>
    make('roof', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#9b3d22';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const ox = (y % 2) * 16;
          ctx.fillStyle = `hsl(${12 + Math.random() * 6}, 55%, ${30 + Math.random() * 10}%)`;
          ctx.beginPath();
          ctx.arc(x * 32 + ox + 16, y * 32 + 28, 16, Math.PI, 0);
          ctx.fill();
        }
      }
    }, repeat),
  kilim: () =>
    make('kilim', 512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#8e1b1b';
      ctx.fillRect(0, 0, w, h);
      const cols = ['#e9b44c', '#1b3a6b', '#f3ead7', '#2f6b4f', '#c2410c'];
      ctx.fillStyle = cols[1];
      ctx.fillRect(0, 0, w, 24);
      ctx.fillRect(0, h - 24, w, 24);
      for (let i = 0; i < 8; i++) {
        const cx = 40 + i * 62;
        const cy = h / 2;
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy - 60);
        ctx.lineTo(cx + 26, cy);
        ctx.lineTo(cx, cy + 60);
        ctx.lineTo(cx - 26, cy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = cols[(i + 2) % cols.length];
        ctx.beginPath();
        ctx.moveTo(cx, cy - 26);
        ctx.lineTo(cx + 11, cy);
        ctx.lineTo(cx, cy + 26);
        ctx.lineTo(cx - 11, cy);
        ctx.closePath();
        ctx.fill();
      }
      for (let x = 0; x < w; x += 16) {
        ctx.fillStyle = cols[(x / 16) % cols.length];
        ctx.beginPath();
        ctx.moveTo(x, 24);
        ctx.lineTo(x + 8, 36);
        ctx.lineTo(x + 16, 24);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, h - 24);
        ctx.lineTo(x + 8, h - 36);
        ctx.lineTo(x + 16, h - 24);
        ctx.fill();
      }
    }),
  /** Kina gecesi: madalyonlu buyuk hali */
  carpet: (repeat = 1) =>
    make('carpet', 512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#7a1018';
      ctx.fillRect(0, 0, w, h);
      // kenar bordurleri
      const bands = ['#1d2a5a', '#d6a73c', '#f2e6c8', '#d6a73c'];
      bands.forEach((c, i) => {
        ctx.strokeStyle = c;
        ctx.lineWidth = 10 - i * 2;
        ctx.strokeRect(14 + i * 12, 14 + i * 12, w - 28 - i * 24, h - 28 - i * 24);
      });
      // orta madalyon
      const cx = w / 2;
      const cy = h / 2;
      for (let r = 5; r > 0; r--) {
        ctx.fillStyle = ['#7a1018', '#d6a73c', '#1d2a5a', '#f2e6c8', '#c4202e', '#d6a73c'][r];
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 34);
        ctx.lineTo(cx + r * 24, cy);
        ctx.lineTo(cx, cy + r * 34);
        ctx.lineTo(cx - r * 24, cy);
        ctx.closePath();
        ctx.fill();
      }
      // kose motifleri
      for (const [x, y] of [
        [90, 90],
        [w - 90, 90],
        [90, h - 90],
        [w - 90, h - 90],
      ]) {
        ctx.fillStyle = '#d6a73c';
        ctx.beginPath();
        ctx.arc(x, y, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d2a5a';
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      speckle(ctx, w, h, 900, ['rgba(0,0,0,0.25)', 'rgba(255,220,160,0.15)'], [0.5, 1.5], 21);
    }, repeat),
  /** Kina gecesi: kirmizi-altin cizgili, kivrimli kumas */
  drape: (repeat = 1) =>
    make('drape', 256, 256, (ctx, w, h) => {
      const cols = ['#8e1020', '#b0182a', '#6a0c18', '#b0182a'];
      for (let i = 0; i < 16; i++) {
        const g = ctx.createLinearGradient(i * 16, 0, i * 16 + 16, 0);
        const c = cols[i % cols.length];
        g.addColorStop(0, c);
        g.addColorStop(0.5, '#d23040');
        g.addColorStop(1, c);
        ctx.fillStyle = i % 4 === 3 ? '#c99a3a' : g;
        ctx.fillRect(i * 16, 0, i % 4 === 3 ? 4 : 16, h);
      }
      ctx.fillStyle = 'rgba(214,167,60,0.9)';
      for (let x = 0; x < w; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, h - 18);
        ctx.lineTo(x + 8, h - 4);
        ctx.lineTo(x + 16, h - 18);
        ctx.fill();
      }
    }, repeat),
  tablecloth: () =>
    make('cloth', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f6f1e7';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(190,40,40,0.5)';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, w - 20, h - 20);
    }),
  window: (lit: boolean) =>
    make(`window-${lit}`, 64, 96, (ctx, w, h) => {
      ctx.fillStyle = '#3b2a1c';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      if (lit) {
        g.addColorStop(0, '#ffd27a');
        g.addColorStop(1, '#ff9d3c');
      } else {
        g.addColorStop(0, '#6d8fa8');
        g.addColorStop(1, '#2d4256');
      }
      ctx.fillStyle = g;
      ctx.fillRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#3b2a1c';
      ctx.fillRect(w / 2 - 2, 6, 4, h - 12);
      ctx.fillRect(6, h / 2 - 2, w - 12, 4);
    }),
  facade: (hue: number, lit: boolean) =>
    make(`facade-${hue}-${lit}`, 256, 512, (ctx, w, h) => {
      ctx.fillStyle = `hsl(${hue}, 35%, 68%)`;
      ctx.fillRect(0, 0, w, h);
      speckle(ctx, w, h, 600, [`hsl(${hue}, 30%, 60%)`, `hsl(${hue}, 35%, 74%)`], [1, 4], hue);
      const r = rnd(hue + 1);
      for (let fl = 0; fl < 4; fl++) {
        for (let i = 0; i < 3; i++) {
          const x = 30 + i * 75;
          const y = 40 + fl * 120;
          const on = lit && r() < 0.65;
          const g = ctx.createLinearGradient(0, y, 0, y + 70);
          g.addColorStop(0, on ? '#ffe2a0' : '#5d7b91');
          g.addColorStop(1, on ? '#ffad4a' : '#23384a');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x - 5, y - 5, 50, 80);
          ctx.fillStyle = g;
          ctx.fillRect(x, y, 40, 70);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(x - 6, y + 72, 52, 6);
        }
      }
    }),
};
