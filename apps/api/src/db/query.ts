import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { logger } from '../config/logger.js';
import { eszamanliIslem } from '../errors/app-error.js';
import { isPgHatasi, pgHatasiniEsle } from '../errors/pg-error-map.js';

// Sorgu yapan her yer Pool (tek sorgu) veya PoolClient (transaction içi) alabilir.
// Repository fonksiyonları bu tipi alır; böylece aynı SQL iki bağlamda çalışır.
export type Queryable = Pool | PoolClient;

// text her zaman sabit bir SQL metnidir; kullanıcı girdisi yalnızca params ile gider (sözleşme 3.3).
export async function query<T>(db: Queryable, text: string, params: unknown[] = []): Promise<T[]> {
  const sonuc = await db.query<QueryResultRow>(text, params);
  // pg satırları genel tip olarak döner; repository her sorguda beklenen
  // satır tipini açıkça belirtir. Dönüşüm tek noktada, burada yapılır.
  return sonuc.rows as T[];
}

// En fazla bir satır beklenir. Birden fazla satır, benzersiz anahtar varsayımının
// bozulduğunu gösterir; bu bir iç hatadır ve kullanıcıya ayrıntısı verilmez.
export async function queryOne<T>(
  db: Queryable,
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const satirlar = await query<T>(db, text, params);
  if (satirlar.length > 1) {
    throw new Error('queryOne: en fazla bir satır beklenirken birden fazla satır döndü');
  }
  return satirlar[0] ?? null;
}

const MAKSIMUM_DENEME = 2;
const YENIDEN_DENENEBILIR_KODLAR = new Set(['40001', '40P01']);

// Yeniden denemeden önce rastgele bekleme (jitter). Aynı anda çakışan iki işlem
// hemen tekrar denenirse yine çakışabilir; kısa ve rastgele bekleme bu tekrarı azaltır.
const YENIDEN_DENEME_MIN_MS = 10;
const YENIDEN_DENEME_ARALIK_MS = 41;

function yenidenDenenebilirMi(hata: unknown): boolean {
  return isPgHatasi(hata) && YENIDEN_DENENEBILIR_KODLAR.has(hata.code);
}

function bekle(ms: number): Promise<void> {
  return new Promise((cozumle) => setTimeout(cozumle, ms));
}

function rastgeleBeklemeMs(): number {
  return YENIDEN_DENEME_MIN_MS + Math.floor(Math.random() * YENIDEN_DENEME_ARALIK_MS);
}

// Transaction sınırı: BEGIN → fn → COMMIT; hata olursa ROLLBACK; her durumda
// bağlantı havuza geri verilir (sızıntı = havuz tükenmesi).
//
// Neden fn bağımsız tekrar çalıştırılabilir olmalı? 40001 / 40P01 durumunda
// tüm transaction yeniden başlatılır. fn içinde dış yan etki (ör. e-posta
// gönderimi, bcrypt hash'i) bulunmamalıdır; hash bilerek transaction DIŞINDA hesaplanır.
export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  for (let deneme = 1; ; deneme++) {
    try {
      return await transactionCalistir(pool, fn);
    } catch (hata) {
      if (!yenidenDenenebilirMi(hata)) {
        throw hata;
      }
      if (deneme >= MAKSIMUM_DENEME) {
        logger.warn({ sqlstate: sqlstateAl(hata), deneme }, 'Eşzamanlılık çakışması tekrarlandı');
        throw eszamanliIslem();
      }
      logger.warn(
        { sqlstate: sqlstateAl(hata), deneme },
        'Eşzamanlılık çakışması; yeniden deneniyor',
      );
      await bekle(rastgeleBeklemeMs());
    }
  }
}

async function transactionCalistir<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  // ROLLBACK da başarısızsa bağlantının durumu belirsizdir. Böyle bir bağlantı
  // havuza geri verilmez; release(hata) bağlantıyı kapatıp havuzdan çıkarır.
  let bozukBaglanti: Error | undefined;
  try {
    await client.query('BEGIN');
    try {
      const sonuc = await fn(client);
      await commitEt(client);
      return sonuc;
    } catch (hata) {
      bozukBaglanti = await geriAl(client);
      throw hata;
    }
  } finally {
    client.release(bozukBaglanti);
  }
}

// COMMIT hatası ayrıca yakalanır. Neden? Ertelenmiş (DEFERRABLE INITIALLY
// DEFERRED) trigger İK-22 kontrolü hatayı tam COMMIT anında üretir; fn içindeki
// sorgular bu hatayı görmez. 40001/40P01 yeniden denemeye bırakılır.
async function commitEt(client: PoolClient): Promise<void> {
  try {
    await client.query('COMMIT');
  } catch (hata) {
    if (yenidenDenenebilirMi(hata)) {
      throw hata;
    }
    const esleme = pgHatasiniEsle(hata, 'guncelleme');
    throw esleme ?? hata;
  }
}

// ROLLBACK hatası ana hatayı maskelemez: ROLLBACK başarısızsa yalnızca loglanır
// ve özgün hata yukarı taşınır.
async function geriAl(client: PoolClient): Promise<Error | undefined> {
  try {
    await client.query('ROLLBACK');
    return undefined;
  } catch (rollbackHatasi) {
    logger.error(
      { sqlstate: sqlstateAl(rollbackHatasi) },
      'ROLLBACK başarısız oldu; bağlantı havuzdan kaldırılıyor',
    );
    return rollbackHatasi instanceof Error ? rollbackHatasi : new Error('ROLLBACK başarısız');
  }
}

function sqlstateAl(hata: unknown): string | undefined {
  return isPgHatasi(hata) ? hata.code : undefined;
}
