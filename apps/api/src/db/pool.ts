import { readFileSync } from 'node:fs';
import type { ConnectionOptions } from 'node:tls';
import pg, { type Pool } from 'pg';
import type { VeritabaniSslModu } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  IDLE_IN_TRANSACTION_ZAMAN_ASIMI_MS,
  STATEMENT_TIMEOUT_MS,
  VARSAYILAN_KILIT_ZAMAN_ASIMI_MS,
} from '../config/zaman-asimlari.js';

export interface SslSecenekleri {
  mod: VeritabaniSslModu;
  /** verify-full için CA dosyası yolu (PEM). Verilmezse Node'un sistem CA deposu kullanılır. */
  caYolu?: string;
}

// DATABASE_SSL → pg `ssl` ayarı. Saf (dosya okuyucu enjekte edilir): birim test edilebilir.
//  - disable: TLS yok (yerel geliştirme).
//  - require: şifreli ama sertifika DOĞRULANMAZ (ortadaki adam riski kalır); yalnızca geçiş/iç ağ için.
//  - verify-full: sertifika zinciri VE sunucu adı doğrulanır; production'da zorunlu olan budur.
export function sslAyariOlustur(
  secenek: SslSecenekleri,
  dosyaOku: (yol: string) => string = (yol) => readFileSync(yol, 'utf8'),
): false | ConnectionOptions {
  switch (secenek.mod) {
    case 'disable':
      return false;
    case 'require':
      return { rejectUnauthorized: false };
    case 'verify-full':
      return {
        rejectUnauthorized: true,
        ...(secenek.caYolu !== undefined && { ca: dosyaOku(secenek.caYolu) }),
      };
  }
}

// Tip ayarları modül yüklenirken bir kez uygulanır (sözleşme 3.1).
// DATE: saat dilimi kaymasını önlemek için düz metin 'YYYY-MM-DD' olarak okunur.
// TIMESTAMPTZ: pg'nin kendi ayrıştırıcısı çalıştırılır, sonuç UTC ISO 8601 metnine çevrilir.
pg.types.setTypeParser(pg.types.builtins.DATE, (deger: string) => deger);
// pg tip tanımı dönüş tipini any olarak verir; beklenen imza burada açıkça belirtilir.
const zamanAyristiricisi = pg.types.getTypeParser(pg.types.builtins.TIMESTAMPTZ) as (
  deger: string,
) => unknown;
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (deger: string) =>
  (zamanAyristiricisi(deger) as Date).toISOString(),
);

// Havuz ayarları sabittir (ortam değişkeni değildir, sözleşme 3.1).
// max=10: tek instance PostgreSQL varsayılan bağlantı sınırının içinde kalır.
// connectionTimeoutMillis: havuz tükenince sonsuz beklemeyi engeller.
// statement_timeout: takılan sorgu bağlantıyı kilitleyip havuzu tüketmez.
// lock_timeout: satır kilidi bekleyen sorgu en fazla bu kadar bekler, sonra 55P03 ile düşer
// (→ 409). Neden statement_timeout yetmez? O 10 sn'dir; kilit bekleyen istekler bu sürede
// havuz bağlantılarını tutar ve birkaç uzun kilit tüm havuzu (max=10) tüketir. Daha kısa
// bir sınır, havuzun tükenmesini önler. Değer LOCK_TIMEOUT_MS ile yapılandırılabilir.
export function createPool(
  baglantiDizesi: string,
  kilitZamanAsimiMs: number = VARSAYILAN_KILIT_ZAMAN_ASIMI_MS,
  ssl: SslSecenekleri = { mod: 'disable' },
): Pool {
  const pool = new pg.Pool({
    connectionString: baglantiDizesi,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    lock_timeout: kilitZamanAsimiMs,
    // Açık transaction'da boşta kalan oturumu sunucu koparır (bkz. zaman-asimlari.ts).
    idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_ZAMAN_ASIMI_MS,
    ssl: sslAyariOlustur(ssl),
    application_name: 'staj-api',
  });

  // Boşta bekleyen bağlantıda oluşan hata süreci düşürmez; yalnızca loglanır.
  // Bağlantı dizesi veya hata ayrıntısı (detail) log'a yazılmaz.
  pool.on('error', (hata: Error & { code?: string }) => {
    logger.error({ sqlstate: hata.code, hataAdi: hata.name }, 'Boşta bağlantıda hata');
  });

  return pool;
}
