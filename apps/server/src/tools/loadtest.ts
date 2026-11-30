/**
 * Komut satiri yuk testi: calisan bir HalayArena sunucusuna yogun sahte olay akisi gonderir
 * ve hattin durumunu raporlar.
 *
 *   npm run loadtest                     (varsayilan: 500 olay/sn, 15 sn)
 *   npm run loadtest -- 1500 20          (1500 olay/sn, 20 sn)
 *   HALAY_URL=http://127.0.0.1:3001 npm run loadtest   (gelistirme modu)
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, loadConfig } from '../config';

const cfg = loadConfig();
const base = process.env.HALAY_URL ?? `http://127.0.0.1:${existsSync(path.join(cfg.webDist, 'index.html')) ? 3000 : 3001}`;
const rate = Number(process.argv[2] ?? 500);
const seconds = Number(process.argv[3] ?? 15);

function password(): string {
  if (cfg.adminPassword) return cfg.adminPassword;
  const f = path.join(cfg.dataDir, 'admin-password.txt');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  throw new Error('Yonetici sifresi bulunamadi (.env ADMIN_PASSWORD veya data/admin-password.txt)');
}

async function main() {
  void ROOT_DIR;
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: password() }),
  });
  if (!login.ok) throw new Error(`Giris basarisiz (${login.status}). Sunucu ${base} adresinde calisiyor mu?`);
  const { token } = (await login.json()) as { token: string };
  const h = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
  const status = async () => ((await (await fetch(`${base}/api/admin/bootstrap`, { headers: h })).json()) as any).status.pipeline;

  const before = await status();
  console.log(`Yuk testi: ${rate} olay/sn x ${seconds} sn -> ${base}`);
  await fetch(`${base}/api/admin/test/burst`, { method: 'POST', headers: h, body: JSON.stringify({ eventsPerSec: rate, seconds }) });
  const lat: number[] = [];
  for (let t = 0; t < seconds + 3; t++) {
    await new Promise((r) => setTimeout(r, 1000));
    const t0 = performance.now();
    const ok = (await fetch(`${base}/api/health`)).ok;
    lat.push(performance.now() - t0);
    const p = await status();
    console.log(
      `${String(t + 1).padStart(3)} sn | saglik ${ok ? 'OK' : 'HATA'} ${lat[lat.length - 1].toFixed(0).padStart(4)} ms | alinan ${p.received - before.received} | islenen ${p.processed - before.processed} | kuyruk ${p.queueLength} | dusurulen ${p.dropped - before.dropped} | olay/sn ${p.eventsPerSec}`,
    );
  }
  const after = await status();
  console.log('\nSonuc:');
  console.log(`  Alinan    : ${after.received - before.received}`);
  console.log(`  Islenen   : ${after.processed - before.processed}`);
  console.log(`  Dusurulen : ${after.dropped - before.dropped} (dusuk oncelikli olaylar)`);
  console.log(`  Kuyruk    : ${after.queueLength}`);
  console.log(`  Saglik yaniti en kotu: ${Math.max(...lat).toFixed(0)} ms`);
}

main().catch((e) => {
  console.error('[yuk testi] ', (e as Error).message);
  process.exit(1);
});
