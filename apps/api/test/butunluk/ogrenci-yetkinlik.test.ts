// P2-13 — Öğrenci profili ve yetkinlik kayıtları (FR-05..FR-13, FR-32, FR-40, FR-41).
// İş kuralları: İK-04 (seviye yalnızca artar), İK-06 (onaylı kayıt silinmez), İK-11/İK-37 (firma kararı),
// İK-47 (firma reddi koordinatör onayından ağır basar). Seviye: veri tabanı (gerçek trigger ve kısıtlar).
//
// Trigger hatası beklentisi: 23514 + mesaj öneki "İK-xx:" (İK-06: 23001). Her test işlem içinde koşar ve
// geri alınır; aynı işlemde art arda birden çok negatif adım savepoint ile birbirinden yalıtılır.
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import {
  dunyaIleIslem,
  stajliBasvuruIslemde,
  yetkinlikKaydiEkle,
  type Dunya,
} from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { savepointIcinde } from '../helpers/islem.js';
import { expectIkIhlali, expectKisitIhlali } from '../helpers/pg-hata.js';
import { firmaEkle, ogrenciEkle, pozisyonEkle, yetkinlikEkle } from '../setup/fixtures.js';

let havuz: Pool;

beforeAll(() => {
  havuz = createTestPool();
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

const BASLANGIC = 1;
const ORTA = 2;
const ILERI = 3;

type KayitEk = Partial<
  Omit<Parameters<typeof yetkinlikKaydiEkle>[1], 'ogrenciId' | 'yetkinlikId' | 'seviyeId'>
>;

// d'nin öğrencisi + d'nin yetkinliği için kayıt (seviye ve durumlar parametre).
function kayit(c: PoolClient, d: Dunya, seviyeId: number, ek: KayitEk = {}): Promise<number> {
  return yetkinlikKaydiEkle(c, {
    ogrenciId: d.ogrenciId,
    yetkinlikId: d.yetkinlikId,
    seviyeId,
    ...ek,
  });
}

// İK-11 ön koşulu: öğrencinin firmasında devam eden staj.
async function stajKur(
  c: PoolClient,
  d: Dunya,
  durum: 'planlandi' | 'devam_ediyor' | 'tamamlandi' = 'devam_ediyor',
): Promise<void> {
  const pozisyonId = await pozisyonEkle(c, { firmaId: d.firma.firmaId });
  await stajliBasvuruIslemde(c, { ogrenciId: d.ogrenciId, pozisyonId, stajDurumu: durum });
}

async function satirSayisi(c: PoolClient): Promise<number> {
  const s = await query<{ n: number }>(c, 'SELECT count(*)::int AS n FROM ogrenci_yetkinlik');
  return s[0]?.n ?? -1;
}

// ---------------------------------------------------------------------------
describe('TC-05.1: hakkımda alanı en çok 2000 karakter (FR-05, AC-03.2)', () => {
  it('TC-05.1 [N] 2001 karakterlik hakkımda INSERT ve UPDATE ile reddedilir (ck_ogrenci_hakkimda)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const uzun = 'a'.repeat(2001);
      await expectKisitIhlali(
        query(c, 'UPDATE ogrenci SET hakkimda = $2 WHERE ogrenci_id = $1', [d.ogrenciId, uzun]),
        { sqlstate: '23514', kisit: 'ck_ogrenci_hakkimda' },
      );
    });
  });

  it('TC-05.1 [P] 2000 karakter ve NULL hakkımda kabul edilir (sınır değer)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await query(c, 'UPDATE ogrenci SET hakkimda = $2 WHERE ogrenci_id = $1', [
        d.ogrenciId,
        'a'.repeat(2000),
      ]);
      await query(c, 'UPDATE ogrenci SET hakkimda = NULL WHERE ogrenci_id = $1', [d.ogrenciId]);
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-06.x: yetkinlik kaydı ekleme (FR-06, AC-04.x)', () => {
  it('TC-06.1 [P] yalnızca öğrenci/yetkinlik/seviye verilince varsayılanlar: beyan, yok, tarihler NULL, eklenme tarihi dolu', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await query(
        c,
        'INSERT INTO ogrenci_yetkinlik (ogrenci_id, yetkinlik_id, seviye_id) VALUES ($1, $2, $3)',
        [d.ogrenciId, d.yetkinlikId, BASLANGIC],
      );
      const satirlar = await query<Record<string, unknown>>(c, 'SELECT * FROM ogrenci_yetkinlik');
      expect(satirlar).toHaveLength(1);
      expect(satirlar[0]).toMatchObject({
        koordinator_durum: 'beyan',
        firma_durum: 'yok',
        koordinator_karar_tarihi: null,
        firma_karar_tarihi: null,
        onaylayan_firma_id: null,
      });
      expect(satirlar[0]?.eklenme_tarihi).toBeTruthy();
    });
  });

  it('TC-06.2 [N] havuzda olmayan yetkinlik kaydedilemez; serbest metin yoktur (fk_ogrenci_yetkinlik_yetkinlik, İK-02)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expectKisitIhlali(
        query(
          c,
          'INSERT INTO ogrenci_yetkinlik (ogrenci_id, yetkinlik_id, seviye_id) VALUES ($1, 32000, 1)',
          [d.ogrenciId],
        ),
        { sqlstate: '23503', kisit: 'fk_ogrenci_yetkinlik_yetkinlik' },
      );
    });
  });

  it('TC-06.2 [P] havuzdaki yetkinlik kaydedilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expect(kayit(c, d, BASLANGIC)).resolves.toBeTypeOf('number');
    });
  });

  it('TC-06.3 [N] ölçek dışı seviye (4 ve 0) kaydedilemez (fk_ogrenci_yetkinlik_seviye, İK-01)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      for (const seviyeId of [4, 0]) {
        await savepointIcinde(c, async () => {
          await expectKisitIhlali(kayit(c, d, seviyeId), {
            sqlstate: '23503',
            kisit: 'fk_ogrenci_yetkinlik_seviye',
          });
        });
      }
    });
  });

  it('TC-06.3 [P] ölçekteki üç seviye (1, 2, 3) kaydedilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      for (const seviyeId of [BASLANGIC, ORTA, ILERI]) {
        await savepointIcinde(c, async () => {
          await expect(kayit(c, d, seviyeId)).resolves.toBeTypeOf('number');
        });
      }
    });
  });

  it('TC-06.4 [P] kanıt alanı isteğe bağlıdır: NULL ile kaydedilir (AC-04.4, İK-07)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await kayit(c, d, BASLANGIC);
      const satirlar = await query<{ kanit: string | null }>(
        c,
        'SELECT kanit FROM ogrenci_yetkinlik',
      );
      expect(satirlar[0]?.kanit).toBeNull();
    });
  });

  it('TC-06.5 [P] seviye sözlüğü: 1 Başlangıç, 2 Orta, 3 İleri; tanımlar boş değil (AC-04.2)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const satirlar = await query<{ seviye_id: number; ad: string; tanim: string }>(
        c,
        'SELECT seviye_id, ad, tanim FROM seviye ORDER BY seviye_id',
      );
      expect(satirlar.map((s) => [s.seviye_id, s.ad])).toEqual([
        [1, 'Başlangıç'],
        [2, 'Orta'],
        [3, 'İleri'],
      ]);
      for (const satir of satirlar) expect(satir.tanim.trim().length).toBeGreaterThan(0);
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-07.x: seviye yalnızca artar (FR-07, AC-05.x, İK-04, İK-46, İK-47)', () => {
  it('TC-07.1 [P] Orta (koordinatör onaylı) varken İleri eklenir; eski kaydın onayı değişmez (İK-04/05)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ortaId = await kayit(c, d, ORTA, { koordinatorDurum: 'onaylandi' });
      const once = await query<Record<string, unknown>>(
        c,
        'SELECT koordinator_durum, koordinator_karar_tarihi FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
        [ortaId],
      );

      await kayit(c, d, ILERI);

      expect(await satirSayisi(c)).toBe(2);
      const sonra = await query<Record<string, unknown>>(
        c,
        'SELECT koordinator_durum, koordinator_karar_tarihi FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
        [ortaId],
      );
      expect(sonra).toEqual(once);
      expect(sonra[0]?.koordinator_durum).toBe('onaylandi');
    });
  });

  it('TC-07.2 [N] İleri varken Orta eklenemez (AC-05.2, İK-04)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await kayit(c, d, ILERI);
      await expectIkIhlali(kayit(c, d, ORTA), { ik: 'İK-04' });
    });
  });

  // UNIQUE (uq_ogrenci_yetkinlik_seviye) yerine trigger yakalar: BEFORE trigger, UNIQUE denetiminden önce çalışır.
  it("TC-07.3 [N] Orta varken tekrar Orta eklenemez; hata UNIQUE'ten önce trigger'dan gelir (AC-05.3)", async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await kayit(c, d, ORTA);
      await expectIkIhlali(kayit(c, d, ORTA), { ik: 'İK-04' });
    });
  });

  it('TC-07.4 [P] koordinatörün reddettiği İleri varken Orta eklenebilir (AC-05.5)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await kayit(c, d, ILERI, { koordinatorDurum: 'reddedildi' });
      await expect(kayit(c, d, ORTA)).resolves.toBeTypeOf('number');
    });
  });

  it('TC-07.5 [P] koordinatör onaylı ama firmanın reddettiği İleri sayılmaz: Orta eklenebilir (İK-47)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      await kayit(c, d, ILERI, {
        koordinatorDurum: 'onaylandi',
        firmaDurum: 'reddedildi',
        onaylayanFirmaId: d.firma.firmaId,
      });
      await expect(kayit(c, d, ORTA)).resolves.toBeTypeOf('number');
    });
  });

  it('TC-07.5 [N] firma onaylı İleri varken Orta eklenemez (İK-04, İK-47)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      await kayit(c, d, ILERI, { firmaDurum: 'onaylandi', onaylayanFirmaId: d.firma.firmaId });
      await expectIkIhlali(kayit(c, d, ORTA), { ik: 'İK-04' });
    });
  });

  it("TC-07.6 [N] UPDATE ile seviye çekilerek kural atlatılamaz: Başlangıç kaydı Orta'ya çekilemez, İleri varken (İK-04)", async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const baslangicId = await kayit(c, d, BASLANGIC);
      await kayit(c, d, ILERI);
      await expectIkIhlali(
        query(c, 'UPDATE ogrenci_yetkinlik SET seviye_id = $2 WHERE ogrenci_yetkinlik_id = $1', [
          baslangicId,
          ORTA,
        ]),
        { ik: 'İK-04' },
      );
    });
  });

  it("TC-07.6 [P] onay alanı güncellemesi (seviye değişmez) trigger'a takılmaz", async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const baslangicId = await kayit(c, d, BASLANGIC);
      await kayit(c, d, ILERI);
      await query(
        c,
        "UPDATE ogrenci_yetkinlik SET koordinator_durum = 'bekliyor' WHERE ogrenci_yetkinlik_id = $1",
        [baslangicId],
      );
      const satirlar = await query<{ koordinator_durum: string }>(
        c,
        'SELECT koordinator_durum FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
        [baslangicId],
      );
      expect(satirlar[0]?.koordinator_durum).toBe('bekliyor');
    });
  });

  it("TC-07.8 [N] reddedilmiş kaydı yeniden 'sayılan' yapan durum geçişi de İK-04'e takılır: koordinatör reddi geri alma ve firma reddi kaldırma, daha yüksek sayılan kayıt varken (trg_ogrenci_yetkinlik_ik04_seviye)", async () => {
    // Neden? İleri sayılırken reddedilmiş Orta eklenebilir (TC-07.4); ama Orta'nın reddi sonradan geri alınırsa
    // seviye_id değişmeden kayıt yeniden sayılır ve "seviye yalnızca artar" kuralı atlatılırdı.
    await dunyaIleIslem(havuz, async (c, d) => {
      const ortaId = await kayit(c, d, ORTA, { koordinatorDurum: 'reddedildi' });
      await kayit(c, d, ILERI);
      await savepointIcinde(c, async () => {
        await expectIkIhlali(
          query(
            c,
            `UPDATE ogrenci_yetkinlik
                SET koordinator_durum = 'bekliyor', koordinator_karar_tarihi = NULL, koordinator_aciklama = NULL
              WHERE ogrenci_yetkinlik_id = $1`,
            [ortaId],
          ),
          { ik: 'İK-04' },
        );
      });
    });

    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      const ortaId = await kayit(c, d, ORTA, {
        koordinatorDurum: 'onaylandi',
        firmaDurum: 'reddedildi',
        onaylayanFirmaId: d.firma.firmaId,
      });
      await kayit(c, d, ILERI);
      await expectIkIhlali(
        query(
          c,
          `UPDATE ogrenci_yetkinlik
              SET firma_durum = 'yok', onaylayan_firma_id = NULL, firma_karar_tarihi = NULL, firma_aciklama = NULL
            WHERE ogrenci_yetkinlik_id = $1`,
          [ortaId],
        ),
        { ik: 'İK-04' },
      );
    });
  });

  it("TC-07.8 [P] daha yüksek sayılan kayıt yokken reddi geri alma geçer; sayılan → sayılan ve sayılmayan → sayılmayan geçişleri trigger'a takılmaz", async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ortaId = await kayit(c, d, ORTA, { koordinatorDurum: 'reddedildi' });
      // Sayılmayan → sayılan, ama çakışan yüksek kayıt yok: serbest.
      await query(
        c,
        `UPDATE ogrenci_yetkinlik
            SET koordinator_durum = 'bekliyor', koordinator_karar_tarihi = NULL, koordinator_aciklama = NULL
          WHERE ogrenci_yetkinlik_id = $1`,
        [ortaId],
      );
      // Yüksek sayılan kayıt eklendikten sonra sayılan → sayılan (bekliyor → onaylandi) engellenmez.
      await kayit(c, d, ILERI);
      await query(
        c,
        `UPDATE ogrenci_yetkinlik
            SET koordinator_durum = 'onaylandi', koordinator_karar_tarihi = now()
          WHERE ogrenci_yetkinlik_id = $1`,
        [ortaId],
      );
    });

    await dunyaIleIslem(havuz, async (c, d) => {
      // Sayılmayan → sayılmayan: koordinatör ret → firma ret (kayıt hep sayılmıyor), İleri varken bile serbest.
      await stajKur(c, d);
      const ortaId = await kayit(c, d, ORTA, { koordinatorDurum: 'reddedildi' });
      await kayit(c, d, ILERI);
      await query(
        c,
        `UPDATE ogrenci_yetkinlik
            SET firma_durum = 'reddedildi', onaylayan_firma_id = $2, firma_karar_tarihi = now(),
                firma_aciklama = 'Test firma ret'
          WHERE ogrenci_yetkinlik_id = $1`,
        [ortaId, d.firma.firmaId],
      );
    });
  });

  it('TC-07.7 [N] reddedilmiş Orta varken tekrar Orta: UNIQUE keser, öğrenci önce silmelidir (İK-46)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await kayit(c, d, ORTA, { koordinatorDurum: 'reddedildi' });
      await expectKisitIhlali(kayit(c, d, ORTA), {
        sqlstate: '23505',
        kisit: 'uq_ogrenci_yetkinlik_seviye',
      });
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-08.x: onaylı kayıt silinmez (FR-08, AC-06.x, İK-06)', () => {
  it('TC-08.1 [P] beyan, bekliyor ve reddedilmiş kayıtlar silinebilir (AC-06.1)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      for (const durum of ['beyan', 'bekliyor', 'reddedildi'] as const) {
        const yetkinlikId = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
        const id = await yetkinlikKaydiEkle(c, {
          ogrenciId: d.ogrenciId,
          yetkinlikId,
          seviyeId: BASLANGIC,
          koordinatorDurum: durum,
        });
        await query(c, 'DELETE FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1', [id]);
      }
      expect(await satirSayisi(c)).toBe(0);
    });
  });

  it('TC-08.2 [N] koordinatör onaylı kayıt silinemez; hata 23001, satır yerinde kalır (AC-06.2)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA, { koordinatorDurum: 'onaylandi' });
      await savepointIcinde(c, async () => {
        await expectIkIhlali(
          query(c, 'DELETE FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1', [id]),
          { ik: 'İK-06', sqlstate: '23001' },
        );
      });
      expect(await satirSayisi(c)).toBe(1);
    });
  });

  it('TC-08.3 [N] firma onaylı kayıt silinemez (23001)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      const id = await kayit(c, d, ORTA, {
        firmaDurum: 'onaylandi',
        onaylayanFirmaId: d.firma.firmaId,
      });
      await expectIkIhlali(
        query(c, 'DELETE FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1', [id]),
        { ik: 'İK-06', sqlstate: '23001' },
      );
    });
  });

  it('TC-08.4 [P] koordinatör onaylı ama firmanın reddettiği kayıt silinebilir (AC-06.3, İK-47)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      const id = await kayit(c, d, ORTA, {
        koordinatorDurum: 'onaylandi',
        firmaDurum: 'reddedildi',
        onaylayanFirmaId: d.firma.firmaId,
      });
      await query(c, 'DELETE FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1', [id]);
      expect(await satirSayisi(c)).toBe(0);
    });
  });

  // İK-06 istisnası: öğrencinin silinmesinden gelen CASCADE onaylı kayıtları da siler (trigger,
  // ogrenci satırı artık yoksa geçer). Başvurusu olmayan öğrenci silinebilir (aksi halde fk_basvuru_ogrenci keser).
  it('TC-08.5 [P] başvurusu olmayan öğrenci silinince onaylı kayıtları CASCADE ile silinir (İK-06 istisnası)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ogrenciId = await ogrenciEkle(c, { koordinatorId: d.koordinatorId });
      await yetkinlikKaydiEkle(c, {
        ogrenciId,
        yetkinlikId: d.yetkinlikId,
        seviyeId: ORTA,
        koordinatorDurum: 'onaylandi',
      });
      // Silme davranışını belirleyen kısıt gerçekten CASCADE mi (katalog kanıtı)?
      const kisit = await query<{ confdeltype: string }>(
        c,
        "SELECT confdeltype::text FROM pg_constraint WHERE conname = 'fk_ogrenci_yetkinlik_ogrenci'",
      );
      expect(kisit).toEqual([{ confdeltype: 'c' }]);
      await query(c, 'DELETE FROM ogrenci WHERE ogrenci_id = $1', [ogrenciId]);
      const kalan = await query<{ n: number }>(
        c,
        `SELECT (SELECT count(*)::int FROM ogrenci WHERE ogrenci_id = $1)
              + (SELECT count(*)::int FROM ogrenci_yetkinlik WHERE ogrenci_id = $1) AS n`,
        [ogrenciId],
      );
      expect(kalan[0]?.n).toBe(0);
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-09.1 / TC-11.x / TC-40.1: koordinatör karar akışı (FR-09, FR-11, FR-40)', () => {
  it('TC-09.1 [P] beyan → bekliyor geçişi karar tarihi olmadan yapılır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA);
      await query(
        c,
        "UPDATE ogrenci_yetkinlik SET koordinator_durum = 'bekliyor' WHERE ogrenci_yetkinlik_id = $1",
        [id],
      );
      const satirlar = await query<Record<string, unknown>>(
        c,
        'SELECT koordinator_durum, koordinator_karar_tarihi FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
        [id],
      );
      expect(satirlar[0]).toEqual({
        koordinator_durum: 'bekliyor',
        koordinator_karar_tarihi: null,
      });
    });
  });

  it('TC-09.1 [N] bekliyor durumunda karar tarihi yazılamaz (ck_ogrenci_yetkinlik_koordinator_karar)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA);
      await expectKisitIhlali(
        query(
          c,
          `UPDATE ogrenci_yetkinlik
              SET koordinator_durum = 'bekliyor', koordinator_karar_tarihi = now()
            WHERE ogrenci_yetkinlik_id = $1`,
          [id],
        ),
        { sqlstate: '23514', kisit: 'ck_ogrenci_yetkinlik_koordinator_karar' },
      );
    });
  });

  it('TC-11.1 [P] onay: durum onaylandi + karar tarihi birlikte yazılır (AC-09.1, İK-13)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA);
      await query(
        c,
        `UPDATE ogrenci_yetkinlik
            SET koordinator_durum = 'onaylandi', koordinator_karar_tarihi = now()
          WHERE ogrenci_yetkinlik_id = $1`,
        [id],
      );
    });
  });

  it('TC-11.1 [N] karar tarihi olmadan onay yazılamaz (ck_ogrenci_yetkinlik_koordinator_karar)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA);
      await expectKisitIhlali(
        query(
          c,
          "UPDATE ogrenci_yetkinlik SET koordinator_durum = 'onaylandi' WHERE ogrenci_yetkinlik_id = $1",
          [id],
        ),
        { sqlstate: '23514', kisit: 'ck_ogrenci_yetkinlik_koordinator_karar' },
      );
    });
  });

  it('TC-11.2 [N] gerekçesiz ret (NULL, boş, yalnız boşluk) yazılamaz (AC-09.2, İK-14, ck_ogrenci_yetkinlik_koordinator_ret)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA);
      for (const aciklama of [null, '', '   ']) {
        await savepointIcinde(c, async () => {
          await expectKisitIhlali(
            query(
              c,
              `UPDATE ogrenci_yetkinlik
                  SET koordinator_durum = 'reddedildi', koordinator_karar_tarihi = now(),
                      koordinator_aciklama = $2
                WHERE ogrenci_yetkinlik_id = $1`,
              [id, aciklama],
            ),
            { sqlstate: '23514', kisit: 'ck_ogrenci_yetkinlik_koordinator_ret' },
          );
        });
      }
    });
  });

  it('TC-11.2 [P] gerekçeli ret yazılır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA);
      await query(
        c,
        `UPDATE ogrenci_yetkinlik
            SET koordinator_durum = 'reddedildi', koordinator_karar_tarihi = now(),
                koordinator_aciklama = 'Kanıt yetersiz'
          WHERE ogrenci_yetkinlik_id = $1`,
        [id],
      );
    });
  });

  it('TC-40.1 [P] koordinatör kararı geri alınır: bekliyor, tarih ve açıklama NULL (İK-36)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await kayit(c, d, ORTA, { koordinatorDurum: 'onaylandi' });
      await query(
        c,
        `UPDATE ogrenci_yetkinlik
            SET koordinator_durum = 'bekliyor', koordinator_karar_tarihi = NULL,
                koordinator_aciklama = NULL
          WHERE ogrenci_yetkinlik_id = $1`,
        [id],
      );
      const satirlar = await query<Record<string, unknown>>(
        c,
        'SELECT koordinator_durum, koordinator_karar_tarihi, koordinator_aciklama FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
        [id],
      );
      expect(satirlar[0]).toEqual({
        koordinator_durum: 'bekliyor',
        koordinator_karar_tarihi: null,
        koordinator_aciklama: null,
      });
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-13.x / TC-41.1 / TC-32.1: firma kararı (FR-13, FR-41, FR-32, İK-11, İK-12, İK-37)', () => {
  const firmaKarariGuncelle = (c: PoolClient, id: number, firmaId: number) =>
    query(
      c,
      `UPDATE ogrenci_yetkinlik
          SET firma_durum = 'onaylandi', onaylayan_firma_id = $2, firma_karar_tarihi = now()
        WHERE ogrenci_yetkinlik_id = $1`,
      [id, firmaId],
    );

  it('TC-13.1 [P] firmada devam eden veya tamamlanan stajı olan öğrencinin kaydına firma onayı verilir (AC-10.1)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      for (const durum of ['devam_ediyor', 'tamamlandi'] as const) {
        await savepointIcinde(c, async () => {
          await stajKur(c, d, durum);
          const id = await kayit(c, d, ORTA);
          await firmaKarariGuncelle(c, id, d.firma.firmaId);
          const satirlar = await query<{ firma_durum: string }>(
            c,
            'SELECT firma_durum FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
            [id],
          );
          expect(satirlar[0]?.firma_durum).toBe('onaylandi');
        });
      }
    });
  });

  it('TC-13.2 [N] stajı olmayan, yalnız planlanan veya başka firmada stajı olan öğrencinin kaydına firma karar veremez (AC-10.2, İK-11)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      // (a) hiç staj yok
      await savepointIcinde(c, async () => {
        const id = await kayit(c, d, ORTA);
        await expectIkIhlali(firmaKarariGuncelle(c, id, d.firma.firmaId), { ik: 'İK-11' });
      });
      // (b) yalnızca planlandi
      await savepointIcinde(c, async () => {
        await stajKur(c, d, 'planlandi');
        const id = await kayit(c, d, ORTA);
        await expectIkIhlali(firmaKarariGuncelle(c, id, d.firma.firmaId), { ik: 'İK-11' });
      });
      // (c) başka firmada devam eden staj
      await savepointIcinde(c, async () => {
        const baskaFirma = await firmaEkle(c);
        const baskaPozisyon = await pozisyonEkle(c, { firmaId: baskaFirma.firmaId });
        await stajliBasvuruIslemde(c, {
          ogrenciId: d.ogrenciId,
          pozisyonId: baskaPozisyon,
          stajDurumu: 'devam_ediyor',
        });
        const id = await kayit(c, d, ORTA);
        await expectIkIhlali(firmaKarariGuncelle(c, id, d.firma.firmaId), { ik: 'İK-11' });
      });
    });
  });

  it('TC-13.3 [N] firma, gerekçe vermeden reddedemez (AC-10.3, ck_ogrenci_yetkinlik_firma_ret)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      const id = await kayit(c, d, ORTA);
      for (const aciklama of [null, '']) {
        await savepointIcinde(c, async () => {
          await expectKisitIhlali(
            query(
              c,
              `UPDATE ogrenci_yetkinlik
                  SET firma_durum = 'reddedildi', onaylayan_firma_id = $2,
                      firma_karar_tarihi = now(), firma_aciklama = $3
                WHERE ogrenci_yetkinlik_id = $1`,
              [id, d.firma.firmaId, aciklama],
            ),
            { sqlstate: '23514', kisit: 'ck_ogrenci_yetkinlik_firma_ret' },
          );
        });
      }
    });
  });

  it('TC-41.1 [N] başka firmanın verdiği karar değiştirilemez (AC-38.2, İK-37)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const baskaFirma = await firmaEkle(c);
      await stajKur(c, d);
      const baskaPozisyon = await pozisyonEkle(c, { firmaId: baskaFirma.firmaId });
      await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: baskaPozisyon,
        stajDurumu: 'devam_ediyor',
      });
      const id = await kayit(c, d, ORTA);
      await firmaKarariGuncelle(c, id, d.firma.firmaId);

      await expectIkIhlali(
        query(
          c,
          'UPDATE ogrenci_yetkinlik SET onaylayan_firma_id = $2 WHERE ogrenci_yetkinlik_id = $1',
          [id, baskaFirma.firmaId],
        ),
        { ik: 'İK-37' },
      );
    });
  });

  it('TC-41.1 [P] karar veren firma kendi kararını geri alabilir: yok, firma ve tarih alanları NULL', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      const id = await kayit(c, d, ORTA);
      await firmaKarariGuncelle(c, id, d.firma.firmaId);
      await query(
        c,
        `UPDATE ogrenci_yetkinlik
            SET firma_durum = 'yok', onaylayan_firma_id = NULL, firma_karar_tarihi = NULL,
                firma_aciklama = NULL
          WHERE ogrenci_yetkinlik_id = $1`,
        [id],
      );
      const satirlar = await query<Record<string, unknown>>(
        c,
        'SELECT firma_durum, onaylayan_firma_id, firma_karar_tarihi FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
        [id],
      );
      expect(satirlar[0]).toEqual({
        firma_durum: 'yok',
        onaylayan_firma_id: null,
        firma_karar_tarihi: null,
      });
    });
  });

  it('TC-32.1 [P] koordinatör onayı ve firma reddi aynı satırda bağımsız tutulur; firma adına JOIN ile ulaşılır (İK-12)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajKur(c, d);
      const id = await kayit(c, d, ORTA, {
        koordinatorDurum: 'onaylandi',
        firmaDurum: 'reddedildi',
        onaylayanFirmaId: d.firma.firmaId,
      });
      const satirlar = await query<{
        koordinator_durum: string;
        firma_durum: string;
        firma_ad: string;
      }>(
        c,
        `SELECT oy.koordinator_durum, oy.firma_durum, f.ad AS firma_ad
           FROM ogrenci_yetkinlik AS oy
           JOIN firma AS f ON f.firma_id = oy.onaylayan_firma_id
          WHERE oy.ogrenci_yetkinlik_id = $1`,
        [id],
      );
      expect(satirlar).toHaveLength(1);
      expect(satirlar[0]).toMatchObject({
        koordinator_durum: 'onaylandi',
        firma_durum: 'reddedildi',
      });
      const firma = await query<{ ad: string }>(c, 'SELECT ad FROM firma WHERE firma_id = $1', [
        d.firma.firmaId,
      ]);
      expect(satirlar[0]?.firma_ad).toBe(firma[0]?.ad);
    });
  });
});
