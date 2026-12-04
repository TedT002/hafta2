import type { Server } from 'node:http';
import { createApp } from './app.js';
import { logger } from './config/logger.js';
import { baslatmaEngeli, demoHesapEngeli, rolEngeli } from './config/baslatma-korumasi.js';
import { KonfigurasyonHatasi, loadConfig, type UygulamaAyarlari } from './config/env.js';
import { createPool } from './db/pool.js';
import { query } from './db/query.js';
import { mevcutRolYetkileri } from './db/rol-denetimi.js';
import { ortakOzetVarMi } from './modules/oturum/oturum.repository.js';
import { VARSAYILAN_HIZ_SINIRLARI } from './middleware/hiz-siniri.js';

// Graceful shutdown: devam eden istekler en fazla 10 saniye beklenir (sözleşme 3.4).
const KAPANIS_ZAMAN_ASIMI_MS = 10_000;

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

  // Fail-closed: production'da TLS (verify-full) şart; development'ta loopback dışı HOST reddedilir.
  const engel = baslatmaEngeli(ayarlar);
  if (engel !== null) {
    // stderr'e SENKRON yazılır: log hedefi asenkron bir transport olursa process.exit() mesajı
    // yutabilir; operatör neden başlamadığını görebilmeli.
    process.stderr.write(`${engel}\n`);
    logger.fatal(engel);
    process.exit(1);
  }

  logger.level = ayarlar.logLevel;
  const pool = createPool(ayarlar.databaseUrl, ayarlar.lockTimeoutMs, {
    mod: ayarlar.databaseSsl,
    ...(ayarlar.databaseSslCa !== undefined && { caYolu: ayarlar.databaseSslCa }),
  });

  // Açılış kontrolü: veri tabanına ulaşılamıyorsa süreç hata ile çıkar. Bağlantı dizesi yazılmaz.
  try {
    await query(pool, 'SELECT 1');
  } catch (hata) {
    logger.fatal({ hataAdi: hataAdi(hata) }, 'Veri tabanına bağlanılamadı');
    await pool.end().catch(() => undefined);
    process.exit(1);
  }

  // Rol denetimi: production'da süper kullanıcı vb. yetkili rolle bağlanılmışsa başlatılmaz (sözleşme 8.3).
  try {
    const rolMesaji = rolEngeli(ayarlar.nodeEnv, await mevcutRolYetkileri(pool));
    if (rolMesaji !== null) {
      process.stderr.write(`${rolMesaji}\n`);
      logger.fatal(rolMesaji);
      await pool.end().catch(() => undefined);
      process.exit(1);
    }
  } catch (hata) {
    logger.fatal({ hataAdi: hataAdi(hata) }, 'Veri tabanı rol denetimi yapılamadı');
    await pool.end().catch(() => undefined);
    process.exit(1);
  }

  // Demo hesap denetimi: production'da seed'in ortak parola özeti varsa başlatılmaz (sözleşme 4.9).
  try {
    const demoEngeli = demoHesapEngeli(ayarlar.nodeEnv, await ortakOzetVarMi(pool));
    if (demoEngeli !== null) {
      process.stderr.write(`${demoEngeli}\n`);
      logger.fatal(demoEngeli);
      await pool.end().catch(() => undefined);
      process.exit(1);
    }
  } catch (hata) {
    logger.fatal({ hataAdi: hataAdi(hata) }, 'Demo hesap denetimi yapılamadı');
    await pool.end().catch(() => undefined);
    process.exit(1);
  }

  // Demo koruması production'da AÇIK. Secure çerez + __Host- öneki ayarlardan gelir (COOKIE_SECURE).
  const uretim = ayarlar.nodeEnv === 'production';
  const app = createApp({
    pool,
    guvenliCerez: ayarlar.guvenliCerez,
    demoHesapKorumasi: uretim,
    hizSinirlari: {
      ...VARSAYILAN_HIZ_SINIRLARI,
      giris: { ...VARSAYILAN_HIZ_SINIRLARI.giris, adet: ayarlar.girisHizSiniri },
      kayit: { ...VARSAYILAN_HIZ_SINIRLARI.kayit, adet: ayarlar.kayitHizSiniri },
      rapor: { ...VARSAYILAN_HIZ_SINIRLARI.rapor, adet: ayarlar.raporHizSiniri },
    },
    corsOrigins: ayarlar.corsOrigins,
    bcryptRounds: ayarlar.bcryptRounds,
    izinliHostlar: ayarlar.izinliHostlar,
    trustProxy: ayarlar.trustProxy,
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
    // İkinci sinyal (ör. operatörün tekrar Ctrl+C'si) "beklemeyi bırak" demektir: 10 saniyelik
    // zaman aşımını beklemeden hemen çıkılır. Devam eden istekler yarım kalabilir; bu bilinçli.
    if (kapaniyor) {
      logger.warn({ sinyal }, 'İkinci kapatma sinyali alındı; hemen çıkılıyor');
      // Kabuk geleneği: 128 + sinyal numarası (SIGINT=2 → 130, SIGTERM=15 → 143).
      process.exit(sinyal === 'SIGINT' ? 130 : 143);
    }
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
