// P2-13 — Pozisyon, başvuru ve staj kuralları (FR-18..FR-22, FR-31; İK-18/19/22/23/24/26/51/52).
// Seviye: veri tabanı (gerçek trigger'lar, kısmi benzersiz indeks, ertelenmiş kısıt tetikleyici).
//
// İK-22 COMMIT anında denetlenir; bu yüzden o testler gerçek COMMIT yapar (commitliIslem) ve
// her testten önce veriTabaniniTemizle ile temizlenir. Diğerleri işlem içinde koşar ve geri alınır.
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import {
  dunyaIleIslem,
  dunyaKur,
  stajliBasvuruIslemde,
  type Dunya,
} from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { commitliIslem } from '../helpers/islem.js';
import { savepointIcinde } from '../helpers/islem.js';
import { expectIkIhlali, expectKisitIhlali } from '../helpers/pg-hata.js';
import { gecerliSatir, satirEkle } from '../helpers/satir-kurucu.js';
import {
  basvuruEkle,
  pozisyonEkle,
  pozisyonYetkinlikEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';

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

async function tekDeger<T>(c: PoolClient | Pool, metin: string, params: unknown[]): Promise<T> {
  const satirlar = await query<{ v: T }>(c, metin, params);
  const satir = satirlar[0];
  if (satir === undefined) throw new Error('Beklenen satır yok');
  return satir.v;
}

const basvuruDurumu = (c: PoolClient | Pool, id: number) =>
  tekDeger<string>(c, 'SELECT durum AS v FROM basvuru WHERE basvuru_id = $1', [id]);

// ---------------------------------------------------------------------------
describe('TC-18.x / TC-19.x: pozisyon ve beklentileri (FR-18, FR-19)', () => {
  it('TC-18.1 [P] pozisyon varsayılanları: aktif_mi TRUE, oluşturma tarihi dolu (AC-15.1)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const [satir] = await query<{ aktif_mi: boolean; olusturma_tarihi: string | null }>(
        c,
        `INSERT INTO pozisyon (firma_id, baslik, pozisyon_turu, calisma_sekli)
         VALUES ($1, 'Varsayılan test', 'staj', 'hibrit')
         RETURNING aktif_mi, olusturma_tarihi`,
        [d.firma.firmaId],
      );
      expect(satir?.aktif_mi).toBe(true);
      expect(satir?.olusturma_tarihi).toBeTruthy();
    });
  });

  it('TC-18.2 [N] pasif pozisyona başvuru yapılamaz (AC-15.4, İK-18)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const pasif = await pozisyonEkle(c, { firmaId: d.firma.firmaId, aktif: false });
      await expectIkIhlali(basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: pasif }), {
        ik: 'İK-18',
      });
    });
  });

  it('TC-18.2 [P] aktif pozisyona başvuru yapılır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expect(
        basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId }),
      ).resolves.toBeTypeOf('number');
    });
  });

  it('TC-19.1 [N] aynı pozisyona aynı yetkinlik ikinci kez eklenemez (AC-15.3, pk_pozisyon_yetkinlik)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await pozisyonYetkinlikEkle(c, { pozisyonId: d.pozisyonId, yetkinlikId: d.yetkinlikId });
      await expectKisitIhlali(
        pozisyonYetkinlikEkle(c, { pozisyonId: d.pozisyonId, yetkinlikId: d.yetkinlikId }),
        { sqlstate: '23505', kisit: 'pk_pozisyon_yetkinlik' },
      );
    });
  });

  it('TC-19.1 [P] aynı pozisyona başka yetkinlik eklenir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await pozisyonYetkinlikEkle(c, { pozisyonId: d.pozisyonId, yetkinlikId: d.yetkinlikId });
      const baska = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
      await expect(
        pozisyonYetkinlikEkle(c, { pozisyonId: d.pozisyonId, yetkinlikId: baska }),
      ).resolves.toBeUndefined();
    });
  });

  it('TC-19.2 [P] beklenti varsayılanları: min_onay_duzeyi_id 1 (Beyan), onem zorunlu (AC-15.2)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await query(
        c,
        'INSERT INTO pozisyon_yetkinlik (pozisyon_id, yetkinlik_id, min_seviye_id) VALUES ($1, $2, 2)',
        [d.pozisyonId, d.yetkinlikId],
      );
      const [satir] = await query<{ min_onay_duzeyi_id: number; onem: string }>(
        c,
        'SELECT min_onay_duzeyi_id, onem FROM pozisyon_yetkinlik WHERE pozisyon_id = $1',
        [d.pozisyonId],
      );
      expect(satir).toEqual({ min_onay_duzeyi_id: 1, onem: 'zorunlu' });
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-20.x: başvuru kuralları (FR-20, AC-16.x, İK-18, İK-19, İK-51)', () => {
  it('TC-20.1 [N] beklemede başvuru varken aynı çifte yeni başvuru yapılamaz (AC-16.2, İK-19, uq_basvuru_etkin)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      await expectKisitIhlali(
        basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId }),
        {
          sqlstate: '23505',
          kisit: 'uq_basvuru_etkin',
        },
      );
    });
  });

  it('TC-20.2 [N] kabul edilmiş (stajlı) başvuru varken yeni başvuru yapılamaz (AC-16.2, uq_basvuru_etkin)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajliBasvuruIslemde(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      await expectKisitIhlali(
        basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId }),
        {
          sqlstate: '23505',
          kisit: 'uq_basvuru_etkin',
        },
      );
    });
  });

  it('TC-20.3 [N] pasif pozisyona başvuru eklenemez; başvuru UPDATE ile pasif pozisyona taşınamaz (AC-16.3, İK-18)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const pasif = await pozisyonEkle(c, { firmaId: d.firma.firmaId, aktif: false });
      await savepointIcinde(c, async () => {
        await expectIkIhlali(basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: pasif }), {
          ik: 'İK-18',
        });
      });
      await savepointIcinde(c, async () => {
        const basvuruId = await basvuruEkle(c, {
          ogrenciId: d.ogrenciId,
          pozisyonId: d.pozisyonId,
        });
        await expectIkIhlali(
          query(c, 'UPDATE basvuru SET pozisyon_id = $2 WHERE basvuru_id = $1', [basvuruId, pasif]),
          { ik: 'İK-18' },
        );
      });
    });
  });

  it('TC-20.4 [P] ret sonrası aynı pozisyona yeniden başvurulabilir; iki satır saklanır (AC-16.6)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId, durum: 'ret' });
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      const adet = await tekDeger<number>(
        c,
        'SELECT count(*)::int AS v FROM basvuru WHERE ogrenci_id = $1 AND pozisyon_id = $2',
        [d.ogrenciId, d.pozisyonId],
      );
      expect(adet).toBe(2);
    });
  });

  it('TC-20.5 [P] geri çekilen başvurudan sonra yeniden başvurulabilir (AC-16.6)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await basvuruEkle(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
        durum: 'geri_cekildi',
      });
      await expect(
        basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId }),
      ).resolves.toBeTypeOf('number');
    });
  });

  it('TC-20.6 [P] staj tamamlanınca başvuru kapanır ve aynı pozisyona yeniden başvurulabilir (AC-16.6, İK-51)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const { basvuruId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
        stajDurumu: 'tamamlandi',
      });
      expect(await basvuruDurumu(c, basvuruId)).toBe('kapandi');
      await expect(
        basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId }),
      ).resolves.toBeTypeOf('number');
    });
  });

  it('TC-20.7 [P] başvuru varsayılanı: durum beklemede, karar tarihi NULL (AC-16.1)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      const [satir] = await query<{ durum: string; karar_tarihi: string | null }>(
        c,
        'SELECT durum, karar_tarihi FROM basvuru WHERE basvuru_id = $1',
        [id],
      );
      expect(satir).toEqual({ durum: 'beklemede', karar_tarihi: null });
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-21.x: başvuru kabulü ve staj (FR-21, İK-22, İK-23, İK-24)', () => {
  it('TC-21.1 [N] beklemede veya reddedilmiş başvurudan staj oluşturulamaz (trg_staj_ik23_kabul_basvuru, İK-23)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      for (const durum of ['beklemede', 'ret'] as const) {
        await savepointIcinde(c, async () => {
          const basvuruId = await basvuruEkle(c, {
            ogrenciId: d.ogrenciId,
            pozisyonId: d.pozisyonId,
            durum,
          });
          await expectIkIhlali(
            query(c, "INSERT INTO staj (basvuru_id, baslangic_tarihi) VALUES ($1, '2027-02-01')", [
              basvuruId,
            ]),
            { ik: 'İK-23' },
          );
        });
      }
    });
  });

  it('TC-21.2 [N] kabul edilen başvurunun stajı aynı işlemde yoksa COMMIT reddedilir; başvuru beklemede kalır (İK-22)', async () => {
    const d = await dunyaKur(havuz);
    const basvuruId = await basvuruEkle(havuz, {
      ogrenciId: d.ogrenciId,
      pozisyonId: d.pozisyonId,
    });

    await expectIkIhlali(
      commitliIslem(havuz, async (c) => {
        await query(
          c,
          "UPDATE basvuru SET durum = 'kabul', karar_tarihi = now() WHERE basvuru_id = $1",
          [basvuruId],
        );
      }),
      { ik: 'İK-22' },
    );
    // COMMIT başarısız → tüm işlem geri alındı.
    expect(await basvuruDurumu(havuz, basvuruId)).toBe('beklemede');
  });

  it('TC-21.2 [P] aynı işlemde staj da oluşturulursa COMMIT başarılı olur', async () => {
    const d = await dunyaKur(havuz);
    const basvuruId = await basvuruEkle(havuz, {
      ogrenciId: d.ogrenciId,
      pozisyonId: d.pozisyonId,
    });

    await commitliIslem(havuz, async (c) => {
      await query(
        c,
        "UPDATE basvuru SET durum = 'kabul', karar_tarihi = now() WHERE basvuru_id = $1",
        [basvuruId],
      );
      await query(c, "INSERT INTO staj (basvuru_id, baslangic_tarihi) VALUES ($1, '2027-02-01')", [
        basvuruId,
      ]);
    });

    expect(await basvuruDurumu(havuz, basvuruId)).toBe('kabul');
    const stajAdedi = await tekDeger<number>(
      havuz,
      'SELECT count(*)::int AS v FROM staj WHERE basvuru_id = $1',
      [basvuruId],
    );
    expect(stajAdedi).toBe(1);
  });

  it('TC-21.3 [N] aynı başvuruya ikinci staj oluşturulamaz (İK-24, uq_staj_basvuru)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const { basvuruId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
      });
      await expectKisitIhlali(
        query(c, "INSERT INTO staj (basvuru_id, baslangic_tarihi) VALUES ($1, '2027-03-01')", [
          basvuruId,
        ]),
        { sqlstate: '23505', kisit: 'uq_staj_basvuru' },
      );
    });
  });

  it("TC-21.4 [N] stajı oluşmuş kabul başvurusu ret veya beklemede'ye çevrilemez (trg_basvuru_ik23_kabul_geri_alma, İK-23)", async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const { basvuruId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
      });
      await savepointIcinde(c, async () => {
        await expectIkIhlali(
          query(c, "UPDATE basvuru SET durum = 'ret' WHERE basvuru_id = $1", [basvuruId]),
          { ik: 'İK-23' },
        );
      });
      await savepointIcinde(c, async () => {
        await expectIkIhlali(
          query(
            c,
            "UPDATE basvuru SET durum = 'beklemede', karar_tarihi = NULL WHERE basvuru_id = $1",
            [basvuruId],
          ),
          { ik: 'İK-23' },
        );
      });
      expect(await basvuruDurumu(c, basvuruId)).toBe('kabul');
    });
  });

  it('TC-21.6 [N] oluşmuş stajın basvuru_id değeri değiştirilemez: başka kabul başvurusuna bile taşınamaz (trg_staj_ik23_kabul_basvuru, İK-23)', async () => {
    // Neden? Taşıma, eski başvurunun İK-22 (kabul ama stajsız) ve yeni başvurunun İK-51 kapanışını tutarsız
    // bırakırdı. Yetki katmanı (roller.sql) da bu sütunu kapatır; trigger ikinci savunma hattıdır.
    await dunyaIleIslem(havuz, async (c, d) => {
      const { stajId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
      });
      const baskaBasvuru = await basvuruEkle(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: await pozisyonEkle(c, { firmaId: d.firma.firmaId }),
      });
      await query(
        c,
        "UPDATE basvuru SET durum = 'kabul', karar_tarihi = now() WHERE basvuru_id = $1",
        [baskaBasvuru],
      );
      await expectIkIhlali(
        query(c, 'UPDATE staj SET basvuru_id = $2 WHERE staj_id = $1', [stajId, baskaBasvuru]),
        { ik: 'İK-23' },
      );
    });
  });

  it("TC-21.6 [P] basvuru_id'yi aynı değerle yazan UPDATE ve staj diğer alanlarının güncellenmesi serbesttir", async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const { basvuruId, stajId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
      });
      await query(c, 'UPDATE staj SET basvuru_id = $2, bitis_tarihi = $3 WHERE staj_id = $1', [
        stajId,
        basvuruId,
        '2027-06-01',
      ]);
    });
  });

  it('TC-21.5 [P] ret: karar tarihi ve gerekçe yazılır, staj oluşmaz (AC-17.2)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const id = await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      await query(
        c,
        `UPDATE basvuru SET durum = 'ret', karar_tarihi = now(), karar_aciklama = 'Kontenjan doldu'
          WHERE basvuru_id = $1`,
        [id],
      );
      expect(await basvuruDurumu(c, id)).toBe('ret');
      expect(
        await tekDeger<number>(c, 'SELECT count(*)::int AS v FROM staj WHERE basvuru_id = $1', [
          id,
        ]),
      ).toBe(0);
    });
  });
});

// ---------------------------------------------------------------------------
describe('TC-22.x: staj tarihleri ve yaşam döngüsü (FR-22, İK-26, İK-51, İK-52)', () => {
  it('TC-22.1 [N] bitiş tarihi başlangıçtan önce olamaz: INSERT ve UPDATE (AC-18.3, ck_staj_bitis_tarihi)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await savepointIcinde(c, async () => {
        const satir = {
          ...(await gecerliSatir(c, 'staj', d)),
          baslangic_tarihi: '2027-03-01',
          bitis_tarihi: '2027-02-28',
        };
        await expectKisitIhlali(satirEkle(c, 'staj', satir), {
          sqlstate: '23514',
          kisit: 'ck_staj_bitis_tarihi',
        });
      });
      await savepointIcinde(c, async () => {
        const { stajId } = await stajliBasvuruIslemde(c, {
          ogrenciId: d.ogrenciId,
          pozisyonId: d.pozisyonId,
          baslangicTarihi: '2027-03-01',
        });
        await expectKisitIhlali(
          query(c, "UPDATE staj SET bitis_tarihi = '2027-02-01' WHERE staj_id = $1", [stajId]),
          { sqlstate: '23514', kisit: 'ck_staj_bitis_tarihi' },
        );
      });
    });
  });

  it('TC-22.1 [P] bitiş tarihi başlangıca eşit olabilir (sınır değer)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const satir = {
        ...(await gecerliSatir(c, 'staj', d)),
        baslangic_tarihi: '2027-03-01',
        bitis_tarihi: '2027-03-01',
      };
      await expect(satirEkle(c, 'staj', satir)).resolves.toBeUndefined();
    });
  });

  it('TC-22.2 [P] staj tamamlanınca (veya planlandi → iptal) başvuru kapanır; karar tarihi ve açıklama korunur (AC-18.5, İK-51)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const durumGecisleri: [string, string][] = [
        ['devam_ediyor', 'tamamlandi'],
        ['planlandi', 'iptal'],
      ];
      for (const [baslangicDurumu, hedef] of durumGecisleri) {
        await savepointIcinde(c, async () => {
          const { basvuruId, stajId } = await stajliBasvuruIslemde(c, {
            ogrenciId: d.ogrenciId,
            pozisyonId: d.pozisyonId,
            stajDurumu: baslangicDurumu as 'planlandi' | 'devam_ediyor',
          });
          const once = await query<Record<string, unknown>>(
            c,
            'SELECT karar_tarihi, karar_aciklama FROM basvuru WHERE basvuru_id = $1',
            [basvuruId],
          );
          await query(c, 'UPDATE staj SET durum = $2 WHERE staj_id = $1', [stajId, hedef]);

          expect(await basvuruDurumu(c, basvuruId)).toBe('kapandi');
          const sonra = await query<Record<string, unknown>>(
            c,
            'SELECT karar_tarihi, karar_aciklama FROM basvuru WHERE basvuru_id = $1',
            [basvuruId],
          );
          expect(sonra).toEqual(once);
          expect(sonra[0]?.karar_tarihi).toBeTruthy();
          expect(sonra[0]?.karar_aciklama).toBe('Test kabul notu');
        });
      }
    });
  });

  it('TC-22.3 [N] sonlanmış staj başka duruma geçemez: tamamlandi → devam_ediyor, iptal → planlandi (trg_staj_ik52_sonlanmis, İK-52)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const geriDonusler: ['tamamlandi' | 'iptal', string][] = [
        ['tamamlandi', 'devam_ediyor'],
        ['iptal', 'planlandi'],
      ];
      for (const [sonDurum, hedef] of geriDonusler) {
        await savepointIcinde(c, async () => {
          const { stajId } = await stajliBasvuruIslemde(c, {
            ogrenciId: d.ogrenciId,
            pozisyonId: d.pozisyonId,
            stajDurumu: sonDurum,
          });
          await expectIkIhlali(
            query(c, 'UPDATE staj SET durum = $2 WHERE staj_id = $1', [stajId, hedef]),
            { ik: 'İK-52' },
          );
        });
      }
    });
  });

  it('TC-22.3 [P] sonlanmış stajın durum dışı alanı (bitiş tarihi, durum aynı) güncellenebilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const { stajId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
        stajDurumu: 'tamamlandi',
      });
      await query(
        c,
        "UPDATE staj SET bitis_tarihi = '2027-06-30', durum = 'tamamlandi' WHERE staj_id = $1",
        [stajId],
      );
      expect(
        await tekDeger<string>(c, 'SELECT bitis_tarihi AS v FROM staj WHERE staj_id = $1', [
          stajId,
        ]),
      ).toBe('2027-06-30');
    });
  });

  it('TC-22.4 [N] başvuru kapanışı yalnız sonlanmış stajdan gelir: doğrudan kapandi, stajı sürerken kapandi ve kapandi → beklemede reddedilir (trg_basvuru_ik51_kapanma, İK-51)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      // (1) Doğrudan 'kapandi' olarak ekleme (karar tarihi CHECK için dolu)
      await savepointIcinde(c, async () => {
        await expectIkIhlali(
          query(
            c,
            `INSERT INTO basvuru (ogrenci_id, pozisyon_id, durum, karar_tarihi)
             VALUES ($1, $2, 'kapandi', now())`,
            [d.ogrenciId, d.pozisyonId],
          ),
          { ik: 'İK-51' },
        );
      });
      // (2) Stajı sonlanmamış (planlandi) kabul başvurusunu kapatma
      await savepointIcinde(c, async () => {
        const { basvuruId } = await stajliBasvuruIslemde(c, {
          ogrenciId: d.ogrenciId,
          pozisyonId: d.pozisyonId,
        });
        await expectIkIhlali(
          query(c, "UPDATE basvuru SET durum = 'kapandi' WHERE basvuru_id = $1", [basvuruId]),
          { ik: 'İK-51' },
        );
      });
      // (3) Kapanmış başvuruyu yeniden açma
      await savepointIcinde(c, async () => {
        const { basvuruId } = await stajliBasvuruIslemde(c, {
          ogrenciId: d.ogrenciId,
          pozisyonId: d.pozisyonId,
          stajDurumu: 'tamamlandi',
        });
        await expectIkIhlali(
          query(
            c,
            "UPDATE basvuru SET durum = 'beklemede', karar_tarihi = NULL WHERE basvuru_id = $1",
            [basvuruId],
          ),
          { ik: 'İK-51' },
        );
      });
    });
  });

  it('TC-31.1 [P] aynı çift için ret ve yeni beklemede başvuru birlikte saklanır; geçmiş korunur (AC-28.1)', async () => {
    await dunyaIleIslem(havuz, async (c: PoolClient, d: Dunya) => {
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId, durum: 'ret' });
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      const durumlar = await query<{ durum: string }>(
        c,
        'SELECT durum FROM basvuru WHERE ogrenci_id = $1 AND pozisyon_id = $2',
        [d.ogrenciId, d.pozisyonId],
      );
      expect(durumlar.map((s) => s.durum).sort()).toEqual(['beklemede', 'ret']);
    });
  });
});
