import type { Server } from 'node:http';
import { createApp } from './app.js';
import { logger } from './config/logger.js';
import { KonfigurasyonHatasi, loadConfig, type UygulamaAyarlari } from './config/env.js';
import { createPool } from './db/pool.js';
import { query } from './db/query.js';

// Graceful shutdown: devam eden istekler en fazla 10 saniye beklenir (sözleşme 3.4).
const KAPANIS_ZAMAN_ASIMI_MS = 10_000;

// Fail-closed: kimlik doğrulama ve yetkilendirme uygulanana kadar production modunda
// başlatılmaz. Aksi halde tüm uç noktalar kimliksiz ve internete açık olabilirdi.
const YETKILENDIRME_UYGULANMADI_MESAJI =
  'Yetkilendirme uygulanmadan production modunda başlatılamaz';

function hataAdi(hata: unknown): string {
  return hata instanceof Error ? hata.name : 'BILINMEYEN';
}

function ayarlariYukle(): UygulamaAyarlari {
  try {
    return loadConfig();
  } catch (hata) {
    // Yalnızca anahtar adları yazılır; değerler (bağlantı dizesi dahil) yazılmaz.
    const mesaj = hata instanceof KonfigurasyonHatasi ? hata.message : 'Yapılandırma yüklenemedi';
    process.stderr.write(`${mesaj}\n`);
    process.exit(1);
  }
}

async function baslat(): Promise<void> {
  const ayarlar = ayarlariYukle();

  if (ayarlar.nodeEnv === 'production') {
    logger.fatal(YETKILENDIRME_UYGULANMADI_MESAJI);
    process.exit(1);
  }

  logger.level = ayarlar.logLevel;
  const pool = createPool(ayarlar.databaseUrl);

  // Açılış kontrolü: veri tabanına ulaşılamıyorsa süreç hata ile çıkar. Bağlantı dizesi yazılmaz.
  try {
    await query(pool, 'SELECT 1');
  } catch (hata) {
    logger.fatal({ hataAdi: hataAdi(hata) }, 'Veri tabanına bağlanılamadı');
    await pool.end().catch(() => undefined);
    process.exit(1);
  }

  const app = createApp({
    pool,
    corsOrigins: ayarlar.corsOrigins,
    bcryptRounds: ayarlar.bcryptRounds,
  });

  // Dinleyici başlatılamazsa (ör. port kullanımda) Express hatayı geri çağrıya verir.
  const sunucu: Server = app.listen(ayarlar.port, ayarlar.host, (hata?: Error) => {
    if (hata !== undefined) {
      logger.fatal({ hataAdi: hata.name }, 'API dinleyici başlatılamadı');
      pool
        .end()
        .catch(() => undefined)
        .finally(() => {
          process.exit(1);
        });
      return;
    }
    logger.info({ port: ayarlar.port, host: ayarlar.host }, 'API dinlemeye başladı');
  });

  let kapaniyor = false;
  const kapat = (sinyal: NodeJS.Signals): void => {
    if (kapaniyor) return;
    kapaniyor = true;
    logger.info({ sinyal }, 'Kapatma başladı; yeni bağlantı kabul edilmeyecek');

    // Zaman aşımı: 10 saniye içinde tamamlanmazsa zorla çıkılır (kod 1).
    const zamanAsimi = setTimeout(() => {
      logger.error('Kapatma 10 saniyede tamamlanamadı; zorla çıkılıyor');
      process.exit(1);
    }, KAPANIS_ZAMAN_ASIMI_MS);

    sunucu.close(() => {
      pool
        .end()
        .then(() => {
          clearTimeout(zamanAsimi);
          logger.info('Kapatma tamamlandı');
          process.exit(0);
        })
        .catch(() => {
          clearTimeout(zamanAsimi);
          process.exit(1);
        });
    });
    // Boşta bekleyen keep-alive bağlantıları hemen kapatılır; aktif istekler tamamlanır.
    sunucu.closeIdleConnections();
  };

  process.on('SIGINT', kapat);
  process.on('SIGTERM', kapat);
}

baslat().catch((hata: unknown) => {
  logger.fatal({ hataAdi: hataAdi(hata) }, 'Başlatma sırasında beklenmeyen hata');
  process.exit(1);
});
