#!/usr/bin/env node
// HalayArena vurus haritasi araci.
//
// Sarkinin her vurusunun zamanini cikarir; yayin ekrani dansi bu haritaya kilitler (tempo sarki icinde
// degisse de kayma olmaz). Ayrica ortalama BPM ve ilk vurus kaymasini hesaplar ve (istenirse) sunucuya yazar.
//
// Kullanim:
//   node tools/beatmap.mjs music/sarki.mp3 [music/diger.mp3 ...]                 -> sonuclari yazdirir
//   node tools/beatmap.mjs --push http://localhost:3001 data/admin-password.txt music/sarki.mp3 ...
//   Dosya adindan sonra ":alt:ust" ile tempo araligi verilebilir (orn. yavas sarki: "sarki.mp3:70:100").
//   --title "Baslik" tek dosyada basligi belirler (verilmezse dosya adindan uretilir ya da sunucudaki korunur).
//
// Gereksinim: ffmpeg (PATH'te ya da FFMPEG ortam degiskeninde).
// Yontem: spektral aki ile vurus baslangic egrisi; 30 sn pencerelerde tarak filtresiyle tempo (ortanca);
// Ellis (2007) dinamik programlama vurus takibi.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const SR = 11025;
const HOP = 128;
const WIN = 1024;

function decode(file) {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(String(r.stderr));
  const b = r.stdout;
  const x = new Float32Array(b.length / 2);
  for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2) / 32768;
  return x;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

function onsetEnvelope(x) {
  const frames = Math.floor((x.length - WIN) / HOP);
  const bins = WIN / 2;
  const win = new Float32Array(WIN).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN));
  let prev = new Float32Array(bins);
  const o = new Float32Array(frames);
  const re = new Float64Array(WIN);
  const im = new Float64Array(WIN);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < WIN; i++) {
      re[i] = x[f * HOP + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    const cur = new Float32Array(bins);
    let flux = 0;
    for (let k = 1; k < bins; k++) {
      cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = cur[k] - prev[k];
      if (d > 0) flux += d;
    }
    o[f] = flux;
    prev = cur;
  }
  // Yavas degisimi cikar (yerel ortalama ~0.6 sn), negatifleri sifirla, normalize
  const w = Math.round((0.6 * SR) / HOP);
  const out = new Float32Array(frames);
  let acc = 0;
  for (let i = 0; i < frames; i++) {
    acc += o[i];
    if (i >= w) acc -= o[i - w];
    const m = acc / Math.min(i + 1, w);
    out[i] = Math.max(0, o[i] - m);
  }
  let mx = 0;
  for (const v of out) mx = Math.max(mx, v);
  for (let i = 0; i < frames; i++) out[i] /= mx || 1;
  return out;
}

const fps = SR / HOP;

/** Verilen tempoda en iyi faz ve tarak skoru (vuruslarin ortalama baslangic gucu) */
function comb(o, bpm) {
  const P = (60 / bpm) * fps;
  const steps = Math.max(8, Math.round(P));
  let best = -1;
  let bestPhi = 0;
  for (let s = 0; s < steps; s++) {
    const phi = (s / steps) * P;
    let sum = 0;
    let n = 0;
    for (let t = phi; t < o.length - 1; t += P) {
      const i = Math.floor(t);
      const a = t - i;
      sum += o[i] * (1 - a) + o[i + 1] * a;
      n++;
    }
    const sc = sum / n;
    if (sc > best) {
      best = sc;
      bestPhi = phi;
    }
  }
  return { score: best, phi: bestPhi };
}

function bestIn(o, lo, hi, step) {
  let best = { bpm: lo, score: -1, phi: 0 };
  for (let bpm = lo; bpm <= hi + 1e-9; bpm += step) {
    const c = comb(o, bpm);
    if (c.score > best.score) best = { bpm, score: c.score, phi: c.phi };
  }
  return best;
}


function track(o, period, tightness = 100) {
  // Ellis: normalize (std), DP
  let mean = 0;
  for (const v of o) mean += v;
  mean /= o.length;
  let sd = 0;
  for (const v of o) sd += (v - mean) ** 2;
  sd = Math.sqrt(sd / o.length) || 1;
  const n = o.length;
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const lo = Math.round(period / 2);
  const hi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    const local = o[t] / sd;
    let best = 0;
    let arg = -1;
    for (let p = t - hi; p <= t - lo; p++) {
      if (p < 0) continue;
      const pen = -tightness * Math.log((t - p) / period) ** 2;
      const v = score[p] + pen;
      if (arg === -1 || v > best) {
        best = v;
        arg = p;
      }
    }
    score[t] = local + (arg >= 0 ? best : 0);
    back[t] = arg;
  }
  // Son periyottaki en iyi kare: geriye izle
  let end = n - 1;
  for (let t = n - 1; t >= Math.max(0, n - Math.round(period)); t--) if (score[t] > score[end]) end = t;
  const beats = [];
  for (let t = end; t >= 0; t = back[t]) {
    beats.push(t);
    if (back[t] < 0) break;
  }
  return beats.reverse();
}


/** Bir sarkinin vurus haritasi, ortalama BPM ve ilk vurus kaymasi */
export function analyze(file, lo = 80, hi = 160) {
  const x = decode(file);
  const o = onsetEnvelope(x);
  const W = Math.round(30 * fps);
  const wins = [];
  for (let s = 0; s + W <= o.length; s += W) wins.push(bestIn(o.subarray(s, s + W), lo, hi, 0.25).bpm);
  if (wins.length === 0) wins.push(bestIn(o, lo, hi, 0.25).bpm);
  const sorted = wins.sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const frames = track(o, (60 / median) * fps);
  const t = frames.map((f) => Math.round(((f * HOP + WIN / 2) / SR) * 1000) / 1000);
  // Ortalama tempo: orta %80 (giris/cikis sessizligi etkilemesin)
  const a = Math.floor(t.length * 0.1);
  const b = Math.max(a + 1, Math.floor(t.length * 0.9));
  const bpm = Math.round(((60 * (b - a)) / (t[b] - t[a])) * 10) / 10;
  const offsetMs = Math.round((t[0] % (60 / bpm)) * 1000);
  const local = [];
  for (let i = 8; i < t.length; i += 8) local.push(480 / (t[i] - t[i - 8]));
  local.sort((p, q) => p - q);
  return {
    bpm,
    offsetMs,
    beats: t,
    duration: x.length / SR,
    localBpm: [local[Math.floor(local.length * 0.1)] ?? bpm, local[Math.floor(local.length * 0.9)] ?? bpm],
  };
}

function titleFromFile(f) {
  return path
    .basename(f, path.extname(f))
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(^|\s)\S/g, (c) => c.toLocaleUpperCase('tr-TR'));
}

async function main() {
  const args = process.argv.slice(2);
  let push = null;
  let title = null;
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--push') {
      push = { base: args[i + 1], pwFile: args[i + 2] };
      i += 2;
    } else if (args[i] === '--title') {
      title = args[++i];
    } else files.push(args[i]);
  }
  if (!files.length) {
    console.log('Kullanim: node tools/beatmap.mjs [--push <sunucu> <sifre-dosyasi>] [--title "Baslik"] dosya.mp3[:alt:ust] ...');
    process.exit(1);
  }
  let headers = null;
  let known = new Map();
  if (push) {
    const pw = readFileSync(push.pwFile, 'utf8').trim();
    const r = await (await fetch(`${push.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) })).json();
    if (!r.token) throw new Error('Sunucuya giris yapilamadi');
    headers = { 'content-type': 'application/json; charset=utf-8', authorization: `Bearer ${r.token}` };
    const list = await (await fetch(`${push.base}/api/music`)).json();
    known = new Map((list.music ?? []).map((t) => [t.file, t]));
  }
  for (const arg of files) {
    const [file, lo, hi] = arg.split(/:(?=\d)/);
    const name = path.basename(file);
    const r = analyze(file, lo ? Number(lo) : 80, hi ? Number(hi) : 160);
    const drift = r.localBpm[1] - r.localBpm[0] > 1.5 ? ` (tempo degisiyor: ${r.localBpm[0].toFixed(1)}-${r.localBpm[1].toFixed(1)})` : '';
    let status = '';
    if (push) {
      if (!known.has(name)) status = ' -> sunucuda bu dosya yok (once music/ klasorune koyun)';
      else {
        const t = title ?? (known.get(name).title !== titleFromFile(name).toLowerCase() ? known.get(name).title : titleFromFile(name));
        const res = await fetch(`${push.base}/api/admin/music/${encodeURIComponent(name)}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ bpm: r.bpm, offsetMs: r.offsetMs, title: t, beats: r.beats }),
        });
        status = res.ok ? ' -> sunucuya yazildi' : ` -> hata ${res.status}`;
      }
    }
    console.log(`${name}: ${r.bpm} BPM, ${r.beats.length} vurus, ilk vurus ${r.offsetMs} ms${drift}${status}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(String(e?.message ?? e));
    process.exit(1);
  });
}
