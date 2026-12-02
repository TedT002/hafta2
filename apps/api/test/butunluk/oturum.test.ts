// #22 PR-1 — oturum tablosu bütünlüğü (TC-N04.126, TC-N04.347, TC-N04.427, TC-N04.428) ve
// İK-45 trigger'ı (TC-45.1: trg_kullanici_ik45_oturum_iptal).
//
// Başlıklar kapsam meta-testinin (TC-N04.703) aradığı biçimdedir: "<TC> [" ile başlar ve ilgili
// kısıt/trigger adını (fk_oturum_kullanici, pk_oturum, ck_oturum_token_hash, ck_oturum_son_kullanma,
// trg_kullanici_ik45_oturum_iptal) bu dosya anar.
//
// Zorunlu sütunlar (TC-N04.250 – 252) not-null.test.ts döngüsünde, ortak satır kurucuyla
// (helpers/satir-kurucu.ts) sınanır.
import { randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { dunyaIleIslem, kullaniciEkle } from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { expectKisitIhlali } from '../helpers/pg-hata.js';

let havuz: Pool;

beforeAll(() => {
  havuz = createTestPool();
});

// Önceki test dosyalarından kalan kalıcı veri, dunyaKur'daki benzersiz adlarla çakışabilir.
beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

const OLMAYAN_KULLANICI = 2_000_000_000;

function ozet(): Buffer {
  return randomBytes(32);
}

async function oturumEkle(
  c: PoolClient,
  kullaniciId: number,
  tokenHash: Buffer = ozet(),
): Promise<Buffer> {
  await query(
    c,
    `INSERT INTO oturum (token_hash, kullanici_id, son_kullanma)
     VALUES ($1, $2, now() + interval '8 hours')`,
    [tokenHash, kullaniciId],
  );
  return tokenHash;
}

async function oturumSayisi(c: PoolClient, kullaniciId: number): Promise<number> {
  const satirlar = await query<{ n: number }>(
    c,
    'SELECT count(*)::int AS n FROM oturum WHERE kullanici_id = $1',
    [kullaniciId],
  );
  return satirlar[0]?.n ?? 0;
}

describe('oturum: yabancı anahtar (fk_oturum_kullanici)', () => {
  it('TC-N04.126 [N] oturum.kullanici_id var olmayan kullanıcıya bağlanamaz (fk_oturum_kullanici)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      await expectKisitIhlali(oturumEkle(c, OLMAYAN_KULLANICI), {
        sqlstate: '23503',
        kisit: 'fk_oturum_kullanici',
      });
    });
  });

  it('TC-N04.126 [P] kullanıcı silinince oturumları da silinir (ON DELETE CASCADE, fk_oturum_kullanici)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await oturumEkle(c, kullaniciId);
      expect(await oturumSayisi(c, kullaniciId)).toBe(1);

      await query(c, 'DELETE FROM kullanici WHERE kullanici_id = $1', [kullaniciId]);

      expect(await oturumSayisi(c, kullaniciId)).toBe(0);
    });
  });
});

describe('oturum: birincil anahtar (pk_oturum)', () => {
  it('TC-N04.347 [N] aynı token özeti iki kez yazılamaz (pk_oturum)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      const tokenHash = await oturumEkle(c, kullaniciId);
      await expectKisitIhlali(oturumEkle(c, kullaniciId, tokenHash), {
        sqlstate: '23505',
        kisit: 'pk_oturum',
      });
    });
  });

  it('TC-N04.347 [P] farklı token özetleriyle aynı kullanıcıya birden çok oturum yazılır', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await oturumEkle(c, kullaniciId);
      await oturumEkle(c, kullaniciId);
      expect(await oturumSayisi(c, kullaniciId)).toBe(2);
    });
  });
});

describe('oturum: CHECK kısıtları', () => {
  it('TC-N04.427 [N] 31 baytlık token özeti reddedilir (ck_oturum_token_hash)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await expectKisitIhlali(oturumEkle(c, kullaniciId, randomBytes(31)), {
        sqlstate: '23514',
        kisit: 'ck_oturum_token_hash',
      });
    });
  });

  it('TC-N04.427 [N] 33 baytlık token özeti de reddedilir (ck_oturum_token_hash)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await expectKisitIhlali(oturumEkle(c, kullaniciId, randomBytes(33)), {
        sqlstate: '23514',
        kisit: 'ck_oturum_token_hash',
      });
    });
  });

  it('TC-N04.427 [P] 32 baytlık token özeti kabul edilir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await oturumEkle(c, kullaniciId, randomBytes(32));
      expect(await oturumSayisi(c, kullaniciId)).toBe(1);
    });
  });

  it("TC-N04.428 [N] son_kullanma, olusturma_tarihi'nden sonra olmalıdır (ck_oturum_son_kullanma)", async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await expectKisitIhlali(
        query(
          c,
          `INSERT INTO oturum (token_hash, kullanici_id, olusturma_tarihi, son_kullanma)
           VALUES ($1, $2, now(), now())`,
          [ozet(), kullaniciId],
        ),
        { sqlstate: '23514', kisit: 'ck_oturum_son_kullanma' },
      );
    });
  });

  it("TC-N04.428 [P] son_kullanma, olusturma_tarihi'nden sonraysa kabul edilir", async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await oturumEkle(c, kullaniciId);
      expect(await oturumSayisi(c, kullaniciId)).toBe(1);
    });
  });
});

describe('TC-45.1: hesap pasifleşince oturumlar silinir (İK-45, trg_kullanici_ik45_oturum_iptal)', () => {
  it('TC-45.1 [P] aktif_mi TRUE→FALSE yalnızca o kullanıcının oturumlarını siler (trg_kullanici_ik45_oturum_iptal)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const hedef = await kullaniciEkle(c, 'ogrenci');
      const baska = await kullaniciEkle(c, 'ogrenci');
      await oturumEkle(c, hedef);
      await oturumEkle(c, hedef);
      await oturumEkle(c, baska);

      await query(c, 'UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [hedef]);

      expect(await oturumSayisi(c, hedef)).toBe(0);
      expect(await oturumSayisi(c, baska)).toBe(1);
    });
  });

  it('TC-45.1 [P] aktif_mi değişmeyen UPDATE oturumları silmez (trg_kullanici_ik45_oturum_iptal)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await oturumEkle(c, kullaniciId);

      // aktif_mi SET listesinde ama değer aynı (ORM davranışı) ve başka bir sütun güncelleniyor.
      await query(c, 'UPDATE kullanici SET aktif_mi = TRUE WHERE kullanici_id = $1', [kullaniciId]);
      await query(c, 'UPDATE kullanici SET sifre_degistirilmeli = TRUE WHERE kullanici_id = $1', [
        kullaniciId,
      ]);

      expect(await oturumSayisi(c, kullaniciId)).toBe(1);
    });
  });

  it('TC-45.1 [P] zaten pasif hesaba FALSE yazmak ve yeniden aktifleştirmek oturum geri getirmez (trg_kullanici_ik45_oturum_iptal)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kullaniciId = await kullaniciEkle(c, 'ogrenci');
      await oturumEkle(c, kullaniciId);
      await query(c, 'UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [
        kullaniciId,
      ]);
      expect(await oturumSayisi(c, kullaniciId)).toBe(0);

      await query(c, 'UPDATE kullanici SET aktif_mi = TRUE WHERE kullanici_id = $1', [kullaniciId]);

      expect(await oturumSayisi(c, kullaniciId)).toBe(0);
    });
  });

  it('TC-45.1 [P] firma pasifleştirme yolu da (kullanici güncellemesi) oturumu düşürür (trg_kullanici_ik45_oturum_iptal)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await oturumEkle(c, d.firma.kullaniciId);

      await query(c, 'UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [
        d.firma.kullaniciId,
      ]);

      expect(await oturumSayisi(c, d.firma.kullaniciId)).toBe(0);
    });
  });
});
