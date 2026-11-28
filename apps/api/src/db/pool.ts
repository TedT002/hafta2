import pg, { type Pool } from 'pg';
import { logger } from '../config/logger.js';

// Tip ayarları modül yüklenirken bir kez uygulanır (sözleşme 3.1).
// DATE: saat dilimi kaymasını önlemek için düz metin 'YYYY-MM-DD' olarak okunur.
// TIMESTAMPTZ: pg'nin kendi ayrıştırıcısı çalıştırılır, sonuç UTC ISO 8601 metnine çevrilir.
pg.types.setTypeParser(pg.types.builtins.DATE, (deger: string) => deger);
// pg tip tanımı dönüş tipini any olarak verir; beklenen imza burada açıkça belirtilir.
const zamanAyristiricisi = pg.types.getTypeParser(
  pg.types.builtins.TIMESTAMPTZ,
) as (deger: string) => unknown;
pg.types.setTypeParser(
  pg.types.builtins.TIMESTAMPTZ,
  (deger: string) => (zamanAyristiricisi(deger) as Date).toISOString(),
);

// Havuz ayarları sabittir (ortam değişkeni değildir, sözleşme 3.1).
// max=10: tek instance PostgreSQL varsayılan bağlantı sınırının içinde kalır.
// connectionTimeoutMillis: havuz tükenince sonsuz beklemeyi engeller.
// statement_timeout: takılan sorgu bağlantıyı kilitleyip havuzu tüketmez.
export function createPool(baglantiDizesi: string): Pool {
  const pool = new pg.Pool({
    connectionString: baglantiDizesi,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    application_name: 'staj-api',
  });

  // Boşta bekleyen bağlantıda oluşan hata süreci düşürmez; yalnızca loglanır.
  // Bağlantı dizesi veya hata ayrıntısı (detail) log'a yazılmaz.
  pool.on('error', (hata: Error & { code?: string }) => {
    logger.error({ sqlstate: hata.code, hataAdi: hata.name }, 'Boşta bağlantıda hata');
  });

  return pool;
}
