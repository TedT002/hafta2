// Test veri tabanı yardımcıları: bağlantı havuzu ve tablo temizliği.
import pg from 'pg';
import { loadTestConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { tanimlayici } from './tanimlayici.js';

// Sabit sözlük tabloları (seviye, onay_duzeyi) şemayla birlikte gelir; temizlenmez (sözleşme 8.4).
const KORUNAN_TABLOLAR = ['seviye', 'onay_duzeyi'];

// Yalnızca _test ile biten test veri tabanına bağlanır: loadTestConfig bu kapıyı zaten uygular.
export function createTestPool(kilitZamanAsimiMs?: number): pg.Pool {
  return createPool(loadTestConfig().testDatabaseUrl, kilitZamanAsimiMs);
}

// Her test öncesi çağrılır: kullanıcı tablolarını boşaltır, kimlik sayaçlarını sıfırlar.
// Testler birbirinden bağımsız çalışır; sıra bağımlılığı yoktur.
export async function veriTabaniniTemizle(havuz: pg.Pool): Promise<void> {
  const sonuc = await havuz.query<{ tablo: string }>(
    `SELECT tablename AS tablo
       FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename <> ALL($1::text[])`,
    [KORUNAN_TABLOLAR],
  );
  if (sonuc.rows.length === 0) return;
  const liste = sonuc.rows.map((satir) => tanimlayici(satir.tablo)).join(', ');
  // CASCADE: tablolar arası FK bağımlılıkları tek ifadede çözülür.
  await havuz.query(`TRUNCATE ${liste} RESTART IDENTITY CASCADE`);
}
