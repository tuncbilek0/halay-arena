import { HalayApp } from './app';
import { loadConfig } from './config';
import { createHttpServer } from './http/server';

async function main() {
  const config = loadConfig();
  const app = new HalayApp(config);
  const http = await createHttpServer(app);
  app.start();

  await http.fastify.listen({ host: config.host, port: config.port });

  const base = config.dev ? 'http://localhost:3000' : `http://localhost:${config.port}`;
  console.log('');
  console.log('  ╔══════════════════════════════════════════════════╗');
  console.log('  ║                 HALAY ARENA hazır                ║');
  console.log('  ╚══════════════════════════════════════════════════╝');
  console.log(`  Yönetim paneli : ${base}/admin`);
  console.log(`  Yayın ekranı   : ${base}/overlay`);
  if (config.dev) console.log(`  API (geliştirme): http://${config.host}:${config.port}`);
  if (http.auth.generatedPasswordFile) {
    console.log(`  Yönetici şifresi: ${http.auth.passwordForTests}`);
    console.log(`  (Şifre ${http.auth.generatedPasswordFile} dosyasında. .env içinde ADMIN_PASSWORD ile değiştirebilirsiniz.)`);
  }
  console.log('');

  let closing = false;
  const shutdown = async (sig: string) => {
    if (closing) return;
    closing = true;
    console.log(`\n[${sig}] Kapatılıyor...`);
    const force = setTimeout(() => process.exit(1), 5000);
    force.unref();
    try {
      await http.close();
    } catch {
      /* yoksay */
    }
    app.shutdown();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  // Windows'ta konsol penceresi kapatilinca SIGHUP gelir; kadro ve istatistikler kaydedilsin
  process.on('SIGHUP', () => void shutdown('SIGHUP'));
  process.on('uncaughtException', (e) => console.error('[kritik] yakalanmamış hata (uygulama çalışmaya devam ediyor):', e));
  process.on('unhandledRejection', (e) => console.error('[kritik] işlenmemiş söz:', e));
}

main().catch((e) => {
  if ((e as NodeJS.ErrnoException)?.code === 'EADDRINUSE') {
    console.error('\n[hata] Port kullanımda. Başka bir HalayArena açık olabilir ya da .env içindeki PORT değerini değiştirin.\n');
  } else {
    console.error('[hata] Başlatılamadı:', e);
  }
  process.exit(1);
});
