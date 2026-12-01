// P2-13 / NFR-06 — Silme davranışları: ON DELETE RESTRICT (23503) ve CASCADE (TC-N06.1 – TC-N06.14).
//
// İlke: geçmiş veri korunur. Başka kayıtça kullanılan bir satır silinmez (RESTRICT → 23503 + kısıt adı);
// yalnızca "bileşen" kayıtlar (pozisyon beklentileri) üst kayıtla birlikte silinir (CASCADE).
// Pasifleştirme (aktif_mi = FALSE) silme yerine kullanılır ve hiçbir satırı yok etmez.
//
// Not: RESTRICT ihlali 23503'tür (23001 değil; 23001 yalnızca İK-06 trigger'ının kodudur).
// TC-N06.13 (fk_ogrenci_yetkinlik_ogrenci CASCADE) katalog düzeltmesiyle TC-08.5'te sınanır.
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import {
  kullaniciEkle,
  dunyaIleIslem,
  dunyaKur,
  sektorTalebiEkle,
  stajliBasvuruIslemde,
  yetkinlikKaydiEkle,
  yetkinlikTalebiEkle,
  type Dunya,
} from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { geriAlinanIslem, savepointIcinde } from '../helpers/islem.js';
import { expectKisitIhlali } from '../helpers/pg-hata.js';
import { tanimlayici } from '../helpers/tanimlayici.js';
import {
  basvuruEkle,
  koordinatorEkle,
  ogrenciEkle,
  firmaEkle,
  kategoriEkle,
  pozisyonEkle,
  pozisyonYetkinlikEkle,
  sektorEkle,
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

// Tek bir DELETE'in RESTRICT ile 23503 üretmesini bekler. Tablo/sütun adları sabit test girdisidir.
function silinemez(c: PoolClient, tablo: string, kolon: string, deger: number, kisit: string) {
  return expectKisitIhlali(
    query(c, `DELETE FROM ${tanimlayici(tablo)} WHERE ${tanimlayici(kolon)} = $1`, [deger]),
    {
      sqlstate: '23503',
      kisit,
    },
  );
}

async function profilKullanicisi(
  c: PoolClient,
  tablo: 'ogrenci' | 'koordinator',
  kolon: string,
  id: number,
): Promise<number> {
  const satirlar = await query<{ kullanici_id: number }>(
    c,
    `SELECT kullanici_id FROM ${tanimlayici(tablo)} WHERE ${tanimlayici(kolon)} = $1`,
    [id],
  );
  const satir = satirlar[0];
  if (satir === undefined) throw new Error('Profil bulunamadı');
  return satir.kullanici_id;
}

describe('RESTRICT: kullanılan kayıt silinemez (NFR-06)', () => {
  it('TC-N06.1 [N] profili olan kullanıcı silinemez: firma, öğrenci, koordinatör (fk_*_kullanici)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ogrenciKullanicisi = await profilKullanicisi(c, 'ogrenci', 'ogrenci_id', d.ogrenciId);
      const koordinatorKullanicisi = await profilKullanicisi(
        c,
        'koordinator',
        'koordinator_id',
        d.koordinatorId,
      );
      const adimlar: [number, string][] = [
        [d.firma.kullaniciId, 'fk_firma_kullanici'],
        [ogrenciKullanicisi, 'fk_ogrenci_kullanici'],
        [koordinatorKullanicisi, 'fk_koordinator_kullanici'],
      ];
      for (const [kullaniciId, kisit] of adimlar) {
        await savepointIcinde(c, () =>
          silinemez(c, 'kullanici', 'kullanici_id', kullaniciId, kisit),
        );
      }
    });
  });

  it('TC-N06.2 [N] öğrencisi olan koordinatör silinemez (fk_ogrenci_koordinator)', async () => {
    await dunyaIleIslem(havuz, (c, d) =>
      silinemez(c, 'koordinator', 'koordinator_id', d.koordinatorId, 'fk_ogrenci_koordinator'),
    );
  });

  it('TC-N06.3 [N] bir firmaca kullanılan sektör silinemez (fk_firma_sektor)', async () => {
    await dunyaIleIslem(havuz, (c, d) =>
      silinemez(c, 'sektor', 'sektor_id', d.sektorId, 'fk_firma_sektor'),
    );
  });

  it('TC-N06.4 [N] yetkinliği olan kategori silinemez (fk_yetkinlik_kategori)', async () => {
    await dunyaIleIslem(havuz, (c, d) =>
      silinemez(c, 'yetkinlik_kategori', 'kategori_id', d.kategoriId, 'fk_yetkinlik_kategori'),
    );
  });

  it('TC-N06.5 [N] pozisyonu olan firma silinemez; geçmiş korunur (fk_pozisyon_firma)', async () => {
    await dunyaIleIslem(havuz, (c, d) =>
      silinemez(c, 'firma', 'firma_id', d.firma.firmaId, 'fk_pozisyon_firma'),
    );
  });

  it('TC-N06.6 [N] başvurusu olan öğrenci silinemez (fk_basvuru_ogrenci)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      await silinemez(c, 'ogrenci', 'ogrenci_id', d.ogrenciId, 'fk_basvuru_ogrenci');
    });
  });

  it('TC-N06.7 [N] başvurusu olan pozisyon silinemez (fk_basvuru_pozisyon)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      await silinemez(c, 'pozisyon', 'pozisyon_id', d.pozisyonId, 'fk_basvuru_pozisyon');
    });
  });

  it('TC-N06.8 [N] stajı olan başvuru silinemez (fk_staj_basvuru)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const { basvuruId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
      });
      await silinemez(c, 'basvuru', 'basvuru_id', basvuruId, 'fk_staj_basvuru');
    });
  });

  // Her yetkinlik YALNIZ bir yerde kullanılır; böylece hangi FK'nin kestiği kesin olarak ayırt edilir.
  it('TC-N06.9 [N] pozisyon, öğrenci kaydı veya talep tarafından kullanılan yetkinlik silinemez', async () => {
    await dunyaIleIslem(havuz, async (c: PoolClient, d: Dunya) => {
      const pozisyondaKullanilan = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
      await pozisyonYetkinlikEkle(c, {
        pozisyonId: d.pozisyonId,
        yetkinlikId: pozisyondaKullanilan,
      });

      const ogrencideKullanilan = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
      await yetkinlikKaydiEkle(c, {
        ogrenciId: d.ogrenciId,
        yetkinlikId: ogrencideKullanilan,
        seviyeId: 1,
      });

      const talepteKullanilan = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
      await yetkinlikTalebiEkle(c, {
        firmaId: d.firma.firmaId,
        kategoriId: d.kategoriId,
        durum: 'onaylandi',
        koordinatorId: d.koordinatorId,
        yetkinlikId: talepteKullanilan,
      });

      const adimlar: [number, string][] = [
        [pozisyondaKullanilan, 'fk_pozisyon_yetkinlik_yetkinlik'],
        [ogrencideKullanilan, 'fk_ogrenci_yetkinlik_yetkinlik'],
        [talepteKullanilan, 'fk_yetkinlik_talebi_yetkinlik'],
      ];
      for (const [yetkinlikId, kisit] of adimlar) {
        await savepointIcinde(c, () =>
          silinemez(c, 'yetkinlik', 'yetkinlik_id', yetkinlikId, kisit),
        );
      }
    });
  });

  it('TC-N06.10 [N] kullanılan seviye ve onay düzeyi sözlük satırı silinemez', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const d = await dunyaKur(c);
      // Seviye 1 yalnız pozisyon beklentisinde, seviye 2 yalnız öğrenci kaydında kullanılır.
      await query(
        c,
        'INSERT INTO pozisyon_yetkinlik (pozisyon_id, yetkinlik_id, min_seviye_id) VALUES ($1, $2, 1)',
        [d.pozisyonId, d.yetkinlikId],
      );
      await yetkinlikKaydiEkle(c, {
        ogrenciId: d.ogrenciId,
        yetkinlikId: d.yetkinlikId,
        seviyeId: 2,
      });
      const adimlar: [string, string, number, string][] = [
        ['seviye', 'seviye_id', 1, 'fk_pozisyon_yetkinlik_seviye'],
        ['seviye', 'seviye_id', 2, 'fk_ogrenci_yetkinlik_seviye'],
        ['onay_duzeyi', 'onay_duzeyi_id', 1, 'fk_pozisyon_yetkinlik_onay_duzeyi'],
      ];
      for (const [tablo, kolon, deger, kisit] of adimlar) {
        await savepointIcinde(c, () => silinemez(c, tablo, kolon, deger, kisit));
      }
    });
  });

  // Firma, pozisyonu olmadığı sürece yalnızca talep/karar kayıtları yüzünden silinemez. Firma kararı
  // (İK-11) için staj gerekir; staj ise pozisyon gerektirir. Bu yüzden firma kararı İK-11 trigger'ı
  // işlem içinde devre dışı bırakılarak (ROLLBACK ile geri gelir) pozisyonsuz firmada kurulur.
  it('TC-N06.11 [N] talebi veya kararı olan (pozisyonsuz) firma silinemez', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const yetkinlikTalepFirmasi = await firmaEkle(c);
      await yetkinlikTalebiEkle(c, {
        firmaId: yetkinlikTalepFirmasi.firmaId,
        kategoriId: d.kategoriId,
      });

      const sektorTalepFirmasi = await firmaEkle(c);
      await sektorTalebiEkle(c, { firmaId: sektorTalepFirmasi.firmaId });

      const kararFirmasi = await firmaEkle(c);
      // DİKKAT (K2): DISABLE TRIGGER, tablo üzerinde ACCESS EXCLUSIVE kilidi alır ve işlem sonuna (ROLLBACK) kadar tutar;
      // bu sürede başka oturumlar o tabloya erişemez. Bu yüzden vitest dosyaları SIRALI koşar (fileParallelism:false);
      // paralel çalıştırılırsa diğer dosyalardaki ogrenci_yetkinlik sorguları kilitte (lock_timeout) bekler/düşer.
      await query(
        c,
        'ALTER TABLE ogrenci_yetkinlik DISABLE TRIGGER trg_ogrenci_yetkinlik_ik11_firma_karar',
      );
      await yetkinlikKaydiEkle(c, {
        ogrenciId: d.ogrenciId,
        yetkinlikId: d.yetkinlikId,
        seviyeId: 1,
        firmaDurum: 'onaylandi',
        onaylayanFirmaId: kararFirmasi.firmaId,
      });

      const adimlar: [number, string][] = [
        [yetkinlikTalepFirmasi.firmaId, 'fk_yetkinlik_talebi_firma'],
        [sektorTalepFirmasi.firmaId, 'fk_sektor_talebi_firma'],
        [kararFirmasi.firmaId, 'fk_ogrenci_yetkinlik_firma'],
      ];
      for (const [firmaId, kisit] of adimlar) {
        await savepointIcinde(c, () => silinemez(c, 'firma', 'firma_id', firmaId, kisit));
      }
    });
  });
});

describe('CASCADE ve pasifleştirme', () => {
  it('TC-N06.12 [P] başvurusuz pozisyon silinince beklentileri de silinir (fk_pozisyon_yetkinlik_pozisyon CASCADE)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await pozisyonYetkinlikEkle(c, { pozisyonId: d.pozisyonId, yetkinlikId: d.yetkinlikId });
      await query(c, 'DELETE FROM pozisyon WHERE pozisyon_id = $1', [d.pozisyonId]);
      const kalan = await query<{ n: number }>(
        c,
        'SELECT count(*)::int AS n FROM pozisyon_yetkinlik WHERE pozisyon_id = $1',
        [d.pozisyonId],
      );
      expect(kalan[0]?.n).toBe(0);
    });
  });

  it('TC-N06.14 [P] öğrenci hesabı pasifleştirilince başvuru, staj ve yetkinlik satırları korunur', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ikinciPozisyon = await pozisyonEkle(c, { firmaId: d.firma.firmaId });
      await stajliBasvuruIslemde(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: ikinciPozisyon });
      await yetkinlikKaydiEkle(c, {
        ogrenciId: d.ogrenciId,
        yetkinlikId: d.yetkinlikId,
        seviyeId: 1,
      });
      const kullaniciId = await profilKullanicisi(c, 'ogrenci', 'ogrenci_id', d.ogrenciId);

      const sayimlar = () =>
        query<{ basvuru: number; staj: number; yetkinlik: number }>(
          c,
          `SELECT (SELECT count(*)::int FROM basvuru)           AS basvuru,
                  (SELECT count(*)::int FROM staj)              AS staj,
                  (SELECT count(*)::int FROM ogrenci_yetkinlik) AS yetkinlik`,
        );
      const once = await sayimlar();
      expect(once[0]).toEqual({ basvuru: 2, staj: 1, yetkinlik: 1 });

      await query(c, 'UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [
        kullaniciId,
      ]);

      expect(await sayimlar()).toEqual(once);
      const hesap = await query<{ aktif_mi: boolean }>(
        c,
        'SELECT aktif_mi FROM kullanici WHERE kullanici_id = $1',
        [kullaniciId],
      );
      expect(hesap[0]?.aktif_mi).toBe(false);
    });
  });
});

// Pozitif eşler: RESTRICT yalnızca bağlı kayıt VARKEN keser. Bağımlılığı olmayan kayıt silinebilir
// (veya pasifleştirilebilir). Her [N] testinin kendi [P] eşi vardır; "her şey silinemez" yanlış
// pozitifini (ör. kısıt fazla geniş) bu eşler yakalar.
describe('Pozitif eşler: bağımlılığı olmayan kayıt silinir', () => {
  // Tek satırı siler ve gerçekten yok olduğunu doğrular.
  async function silVeDogrula(
    c: PoolClient,
    tablo: string,
    kolon: string,
    deger: number,
  ): Promise<void> {
    await query(c, `DELETE FROM ${tanimlayici(tablo)} WHERE ${tanimlayici(kolon)} = $1`, [deger]);
    const kalan = await query<{ n: number }>(
      c,
      `SELECT count(*)::int AS n FROM ${tanimlayici(tablo)} WHERE ${tanimlayici(kolon)} = $1`,
      [deger],
    );
    expect(kalan[0]?.n, `${tablo}.${kolon}=${String(deger)}`).toBe(0);
  }

  it('TC-N06.1 [P] profili olmayan kullanıcı silinebilir (fk_*_kullanici yalnızca profil varken keser)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      for (const rol of ['firma', 'ogrenci', 'koordinator'] as const) {
        const kullaniciId = await kullaniciEkle(c, rol);
        await silVeDogrula(c, 'kullanici', 'kullanici_id', kullaniciId);
      }
    });
  });

  it('TC-N06.2 [P] öğrencisi olmayan koordinatör silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const koordinatorId = await koordinatorEkle(c);
      await silVeDogrula(c, 'koordinator', 'koordinator_id', koordinatorId);
    });
  });

  it('TC-N06.3 [P] hiçbir firmanın kullanmadığı sektör silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const sektorId = await sektorEkle(c);
      await silVeDogrula(c, 'sektor', 'sektor_id', sektorId);
    });
  });

  it('TC-N06.4 [P] hiçbir yetkinliği olmayan kategori silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kategoriId = await kategoriEkle(c);
      await silVeDogrula(c, 'yetkinlik_kategori', 'kategori_id', kategoriId);
    });
  });

  it('TC-N06.5 [P] pozisyonu olmayan firma silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const firma = await firmaEkle(c);
      await silVeDogrula(c, 'firma', 'firma_id', firma.firmaId);
    });
  });

  it('TC-N06.6 [P] başvurusu olmayan öğrenci silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ogrenciId = await ogrenciEkle(c, { koordinatorId: d.koordinatorId });
      await silVeDogrula(c, 'ogrenci', 'ogrenci_id', ogrenciId);
    });
  });

  it('TC-N06.7 [P] başvurusu olmayan pozisyon silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const pozisyonId = await pozisyonEkle(c, { firmaId: d.firma.firmaId });
      await silVeDogrula(c, 'pozisyon', 'pozisyon_id', pozisyonId);
    });
  });

  it('TC-N06.8 [P] stajı olmayan (beklemede) başvuru silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const basvuruId = await basvuruEkle(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      await silVeDogrula(c, 'basvuru', 'basvuru_id', basvuruId);
    });
  });

  it('TC-N06.9 [P] hiçbir pozisyon, öğrenci kaydı veya talepte kullanılmayan yetkinlik silinebilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const yetkinlikId = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
      await silVeDogrula(c, 'yetkinlik', 'yetkinlik_id', yetkinlikId);
    });
  });

  // Seviye/onay düzeyi sözlük satırlarını silmek (ROLLBACK ile geri alınır) kullanılmıyorsa serbesttir.
  it('TC-N06.10 [P] hiçbir kayıtça kullanılmayan seviye ve onay düzeyi sözlük satırı silinebilir', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      await silVeDogrula(c, 'seviye', 'seviye_id', 3);
      await silVeDogrula(c, 'onay_duzeyi', 'onay_duzeyi_id', 3);
    });
  });

  it('TC-N06.11 [P] talebi veya kararı olmayan firma silinebilir; talebi olan firmanın kaydı etkilenmez', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const talepsiz = await firmaEkle(c);
      const talepli = await firmaEkle(c);
      await yetkinlikTalebiEkle(c, { firmaId: talepli.firmaId, kategoriId: d.kategoriId });

      await silVeDogrula(c, 'firma', 'firma_id', talepsiz.firmaId);

      const talepliKalan = await query<{ n: number }>(
        c,
        'SELECT count(*)::int AS n FROM firma WHERE firma_id = $1',
        [talepli.firmaId],
      );
      expect(talepliKalan[0]?.n).toBe(1);
    });
  });
});
