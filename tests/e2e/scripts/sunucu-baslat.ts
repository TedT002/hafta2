// E2E sunucu başlatıcı: hazırlık → derleme → API'yi başlatma, TEK Node sürecinde ve sıralı.
//
// Neden kabuk komutu zinciri (`a && b && DATABASE_URL=... node`) değil? `VAR=değer komut` söz dizimi
// ve `$VAR` genişletmesi POSIX kabuğuna özeldir; Windows'ta (cmd/PowerShell) çalışmaz. Bu betik
// aynı sırayı yalnızca Node API'leriyle yapar: işletim sisteminden bağımsızdır.
//
// DATABASE_URL sırası KRİTİKTİR: hazırlık adımındaki kapı, E2E adresini ortamdaki GERÇEK
// DATABASE_URL ile karşılaştırır. Bu yüzden DATABASE_URL, kapıdan GEÇTİKTEN SONRA e2e adresine
// çevrilir; daha önce çevrilseydi kapı kendi kendini kandırır ve karşılaştırma anlamsızlaşırdı.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { e2eAyarlariniAl } from '../destek/ortam.js';
import { veritabaniniHazirla } from './veritabani-hazirla.js';

const depoKoku = fileURLToPath(new URL('../../..', import.meta.url));

function derle(): void {
  // Derleme `npm run build` değil doğrudan tsconfig.build.json ile yapılır: build betiği testleri
  // de tip denetimine sokar; e2e'nin başlaması başka bir test dosyasının tip hatasına bağlı olmamalı.
  // tsc, kabuk veya .cmd kabuğu aracılığıyla değil node ile çalıştırılır (Windows uyumu).
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const sonuc = spawnSync(process.execPath, [tsc, '-p', 'apps/api/tsconfig.build.json'], {
    cwd: depoKoku,
    stdio: 'inherit',
  });
  if (sonuc.status !== 0) {
    throw new Error('API derlenemedi (tsc hata kodu ile çıktı).');
  }
}

async function main(): Promise<void> {
  // 1) Kapı + DB sıfırlama + şema + seed (DATABASE_URL hâlâ GERÇEK değerinde).
  await veritabaniniHazirla();
  // 2) API derleme.
  derle();
  // 3) Kapıdan geçildi: sunucu yalnızca _e2e veri tabanına bağlanacak. Kapı yeniden çalıştırılır
  //    (ayarlar ortamdan okunur) ve adres ancak sonra atanır.
  const { e2eDatabaseUrl } = e2eAyarlariniAl();
  process.env.DATABASE_URL = e2eDatabaseUrl;
  // 4) API'yi aynı süreçte başlat: server.js içe aktarılınca dinlemeye başlar ve süreç açık kalır.
  await import(pathToFileURL(`${depoKoku}apps/api/dist/server.js`).href);
}

main().catch((hata: unknown) => {
  const mesaj = hata instanceof Error ? hata.message : 'bilinmeyen hata';
  process.stderr.write(`E2E sunucusu başlatılamadı: ${mesaj}\n`);
  process.exit(1);
});
