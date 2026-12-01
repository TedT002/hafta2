// İşlem (transaction) yardımcıları.
import type { Pool, PoolClient } from 'pg';

// BEGIN → fn → HER DURUMDA ROLLBACK → release.
//
// Neden? Bütünlük testlerinde hatalı ifade işlemi "aborted" durumuna sokar ve test verisi
// başka testlere sızmamalıdır. Her şey ROLLBACK ile geri alındığı için testler birbirini
// etkilemez; DDL (DISABLE TRIGGER, seviye tablosu değişikliği) de PostgreSQL'de işlemseldir.
export async function geriAlinanIslem<T>(
  havuz: Pool,
  fn: (istemci: PoolClient) => Promise<T>,
): Promise<T> {
  const istemci = await havuz.connect();
  let bozuk: Error | undefined;
  try {
    await istemci.query('BEGIN');
    return await fn(istemci);
  } finally {
    try {
      await istemci.query('ROLLBACK');
    } catch (hata) {
      // ROLLBACK başarısızsa bağlantı belirsizdir; havuza geri verilmez.
      bozuk = hata instanceof Error ? hata : new Error('ROLLBACK başarısız');
    }
    istemci.release(bozuk);
  }
}

// BEGIN → fn → COMMIT. COMMIT anında ertelenmiş (DEFERRED) trigger hatası (İK-22) yukarı
// taşınır; fn içindeki hata ise ROLLBACK sonrası yeniden fırlatılır. Veri kalıcıdır:
// çağıran testin beforeEach'te veriTabaniniTemizle çağırması gerekir.
export async function commitliIslem(
  havuz: Pool,
  fn: (istemci: PoolClient) => Promise<void>,
): Promise<void> {
  const istemci = await havuz.connect();
  let bozuk: Error | undefined;
  try {
    await istemci.query('BEGIN');
    try {
      await fn(istemci);
    } catch (hata) {
      await istemci.query('ROLLBACK');
      throw hata;
    }
    // COMMIT'in kendi hatası (23514 İK-22) olduğu gibi yükselir; sunucu işlemi zaten geri almıştır.
    await istemci.query('COMMIT');
  } catch (hata) {
    try {
      await istemci.query('ROLLBACK');
    } catch (rollbackHatasi) {
      bozuk = rollbackHatasi instanceof Error ? rollbackHatasi : new Error('ROLLBACK başarısız');
    }
    throw hata;
  } finally {
    istemci.release(bozuk);
  }
}

// Savepoint adı için süreç boyunca artan sayaç: iç içe veya art arda kullanımda ad çakışmaz ve
// hatalarda hangi adımın başarısız olduğu izlenebilir. Ad tamamen içeride üretilir (girdiden gelmez).
let savepointSayaci = 0;

// SAVEPOINT → fn → HER DURUMDA ROLLBACK TO SAVEPOINT.
//
// Neden? Başarısız bir ifade işlemi "aborted" yapar; aynı işlemde art arda birden çok negatif
// adım denenecekse her adım kendi savepoint'inde koşar ve işlem canlı kalır. fn başarılı olsa
// bile geri alınır: adımlar birbirinin verisini görmez (izole).
//
// Özgün hata korunur: fn hata fırlatırsa ve temizlik de başarısız olursa, temizlik hatası özgün hatayı
// MASKELEMEZ; özgün hata `cause` alanında taşınır. Temizlik başarılıysa özgün hata aynen yeniden fırlatılır.
export async function savepointIcinde<T>(istemci: PoolClient, fn: () => Promise<T>): Promise<T> {
  savepointSayaci += 1;
  const ad = `adim_${String(savepointSayaci)}`;
  await istemci.query(`SAVEPOINT ${ad}`);
  let sonuc: { deger: T } | undefined;
  let ozgunHata: { hata: unknown } | undefined;
  try {
    sonuc = { deger: await fn() };
  } catch (hata) {
    ozgunHata = { hata };
  }
  try {
    await istemci.query(`ROLLBACK TO SAVEPOINT ${ad}`);
    await istemci.query(`RELEASE SAVEPOINT ${ad}`);
  } catch (temizlikHatasi) {
    // Özgün (fn) hatası varsa o `cause` olarak taşınır; temizlik hatası ikincildir. Kural bilinçli aşılır.
    throw new Error(`Savepoint ${ad} geri alınamadı`, {
      // eslint-disable-next-line preserve-caught-error
      cause: ozgunHata === undefined ? temizlikHatasi : ozgunHata.hata,
    });
  }
  if (ozgunHata !== undefined) throw ozgunHata.hata;
  if (sonuc === undefined) throw new Error('savepointIcinde: sonuç üretilemedi');
  return sonuc.deger;
}
