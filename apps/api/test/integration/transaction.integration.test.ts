// withTransaction uçtan uca (gerçek PostgreSQL ve gerçek İK-22 tetikleyicisi). Mock yok:
// ertelenmiş (DEFERRABLE INITIALLY DEFERRED) tetikleyici hatayı COMMIT anında üretir ve
// bu hatanın eşlenmesi ile bağlantı yönetimi yalnızca gerçek sunucuyla kanıtlanabilir.
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withTransaction } from '../../src/db/query.js';
import { AppError } from '../../src/errors/app-error.js';
import { MESAJ } from '../../src/errors/messages.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import {
  basvuruEkle,
  firmaEkle,
  koordinatorEkle,
  ogrenciEkle,
  pozisyonEkle,
} from '../setup/fixtures.js';

let havuz: pg.Pool;

beforeAll(() => {
  havuz = createTestPool();
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

async function bekleyenBasvuru(): Promise<number> {
  const koordinatorId = await koordinatorEkle(havuz);
  const ogrenciId = await ogrenciEkle(havuz, { koordinatorId });
  const firma = await firmaEkle(havuz);
  const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
  return basvuruEkle(havuz, { ogrenciId, pozisyonId });
}

describe('withTransaction: İK-22 COMMIT hatası (uçtan uca)', () => {
  it('stajsız kabul COMMIT anında 422 IS_KURALI_IHLALI olur; başvuru beklemede kalır; bağlantı sızmaz', async () => {
    const basvuruId = await bekleyenBasvuru();

    // Staj eklenmeden başvuruyu 'kabul' yapar: tetikleyici kuyruğa girer, hata COMMIT'te çıkar.
    const hata: unknown = await withTransaction(havuz, async (istemci) => {
      await istemci.query(
        "UPDATE basvuru SET durum = 'kabul', karar_tarihi = now() WHERE basvuru_id = $1",
        [basvuruId],
      );
      // fn içinde hata YOK; ertelenmiş kontrol yalnızca COMMIT'te çalışır.
    }).then(
      () => null,
      (e: unknown) => e,
    );

    expect(hata).toBeInstanceOf(AppError);
    expect(hata).toMatchObject({
      httpDurum: 422,
      kod: 'IS_KURALI_IHLALI',
      message: MESAJ.ik.IK22,
      alanlar: { basvuru_id: MESAJ.ik.IK22 },
    });
    // Ham tetikleyici metni istemciye taşınmaz.
    expect((hata as AppError).message).not.toContain('aynı işlemde');

    // COMMIT başarısız → işlem geri alındı: başvuru hâlâ beklemede.
    const satir = await havuz.query<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [basvuruId],
    );
    expect(satir.rows[0]?.durum).toBe('beklemede');
    const staj = await havuz.query('SELECT 1 FROM staj WHERE basvuru_id = $1', [basvuruId]);
    expect(staj.rowCount).toBe(0);

    // Bağlantı sızıntısı yok: bekleyen istek yok, kullanımdaki bağlantı kalmadı.
    expect(havuz.waitingCount).toBe(0);
    expect(havuz.idleCount).toBe(havuz.totalCount);
  });

  it('hata tekrarlandığında da havuz tükenmez (havuz boyutundan fazla ardışık başarısız COMMIT)', async () => {
    const basvuruId = await bekleyenBasvuru();

    // Havuz max=10: sızıntı olsaydı 10. denemeden sonra connect() beklerdi.
    for (let deneme = 0; deneme < 12; deneme++) {
      await expect(
        withTransaction(havuz, async (istemci) => {
          await istemci.query(
            "UPDATE basvuru SET durum = 'kabul', karar_tarihi = now() WHERE basvuru_id = $1",
            [basvuruId],
          );
        }),
      ).rejects.toMatchObject({ kod: 'IS_KURALI_IHLALI' });
    }

    expect(havuz.waitingCount).toBe(0);
    expect(havuz.idleCount).toBe(havuz.totalCount);
    // Havuz hâlâ kullanılabilir.
    const sonuc = await havuz.query<{ n: number }>('SELECT 1 AS n');
    expect(sonuc.rows[0]?.n).toBe(1);
  });
});
