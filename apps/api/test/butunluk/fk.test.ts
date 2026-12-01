// P2-13 / NFR-04 — Yabancı anahtar (FK) bütünlüğü (TC-N04.101 – TC-N04.125).
//
// Her satır: var olmayan bir referansla INSERT → 23503 + kısıt adı ([N]);
// aynı satır geçerli referansla → başarılı ([P], "kısıt yalnızca geçersiz referansı keser" kanıtı).
//
// Seviye: veri tabanı (gerçek PostgreSQL 16, trigger'lar etkin). Her test kendi verisini
// bir işlem içinde kurar ve ROLLBACK ile geri alır; testler birbirini etkilemez.
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { dunyaIleIslem, dunyaKur, type Dunya } from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { geriAlinanIslem } from '../helpers/islem.js';
import { expectIkIhlali, expectKisitIhlali } from '../helpers/pg-hata.js';
import { gecerliSatir, satirEkle, type Kolonlar, type TabloAdi } from '../helpers/satir-kurucu.js';

// 32767 SMALLINT sınırının altında, hiçbir test verisinde üretilmeyen kimlikler.
const OLMAYAN_INT = 999999;
const OLMAYAN_SMALLINT = 32000;

interface FkSatiri {
  baslik: string;
  kisit: string;
  ekle: (c: PoolClient, d: Dunya, gecersiz: boolean) => Promise<void>;
}

// Ortak kalıp: geçerli satır kur, (gecersiz ise) tek sütunu var olmayan değere çevir, ekle.
// ekstra: her iki modda da eklenen sütunlar (ör. karar alanlarını CHECK'e uyduran değerler).
function fk(
  baslik: string,
  kisit: string,
  tablo: TabloAdi,
  sutun: string,
  gecersizDeger: number,
  secenek: {
    ekstra?: (d: Dunya) => Kolonlar;
    gecerli?: (d: Dunya) => unknown;
  } = {},
): FkSatiri {
  return {
    baslik,
    kisit,
    ekle: async (c, d, gecersiz) => {
      const satir: Kolonlar = {
        ...(await gecerliSatir(c, tablo, d)),
        ...secenek.ekstra?.(d),
      };
      if (gecersiz) satir[sutun] = gecersizDeger;
      else if (secenek.gecerli) satir[sutun] = secenek.gecerli(d);
      await satirEkle(c, tablo, satir);
    },
  };
}

const retKarari = (): Kolonlar => ({
  durum: 'reddedildi',
  karar_tarihi: new Date(),
  karar_aciklama: 'Test ret gerekçesi',
});

const FK_SATIRLARI: FkSatiri[] = [
  fk(
    "TC-N04.101 [N] koordinator.kullanici_id var olmayan kullanıcıya bağlanamaz (İK-28 trigger kaydı bulamayınca FK'ye bırakır)",
    'fk_koordinator_kullanici',
    'koordinator',
    'kullanici_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.102 [N] ogrenci.kullanici_id var olmayan kullanıcıya bağlanamaz',
    'fk_ogrenci_kullanici',
    'ogrenci',
    'kullanici_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.103 [N] ogrenci.koordinator_id var olmayan koordinatöre bağlanamaz',
    'fk_ogrenci_koordinator',
    'ogrenci',
    'koordinator_id',
    OLMAYAN_SMALLINT,
  ),
  fk(
    'TC-N04.104 [N] firma.kullanici_id var olmayan kullanıcıya bağlanamaz',
    'fk_firma_kullanici',
    'firma',
    'kullanici_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.105 [N] firma.sektor_id var olmayan sektöre bağlanamaz (INSERT)',
    'fk_firma_sektor',
    'firma',
    'sektor_id',
    OLMAYAN_SMALLINT,
  ),
  fk(
    'TC-N04.106 [N] yetkinlik.kategori_id var olmayan kategoriye bağlanamaz',
    'fk_yetkinlik_kategori',
    'yetkinlik',
    'kategori_id',
    OLMAYAN_SMALLINT,
  ),
  fk(
    'TC-N04.107 [N] yetkinlik_talebi.firma_id var olmayan firmaya bağlanamaz',
    'fk_yetkinlik_talebi_firma',
    'yetkinlik_talebi',
    'firma_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.108 [N] yetkinlik_talebi.kategori_id var olmayan kategoriye bağlanamaz',
    'fk_yetkinlik_talebi_kategori',
    'yetkinlik_talebi',
    'kategori_id',
    OLMAYAN_SMALLINT,
  ),
  // Karar alanları CHECK'e uygun doldurulur (reddedildi + koordinatör + tarih + gerekçe); yalnız FK ihlal edilir.
  fk(
    'TC-N04.109 [N] yetkinlik_talebi.karar_veren_koordinator_id var olmayan koordinatöre bağlanamaz',
    'fk_yetkinlik_talebi_koordinator',
    'yetkinlik_talebi',
    'karar_veren_koordinator_id',
    OLMAYAN_SMALLINT,
    { ekstra: retKarari, gecerli: (d) => d.koordinatorId },
  ),
  fk(
    'TC-N04.110 [N] yetkinlik_talebi.olusturulan_yetkinlik_id var olmayan yetkinliğe bağlanamaz',
    'fk_yetkinlik_talebi_yetkinlik',
    'yetkinlik_talebi',
    'olusturulan_yetkinlik_id',
    OLMAYAN_SMALLINT,
    {
      ekstra: (d) => ({
        durum: 'onaylandi',
        karar_veren_koordinator_id: d.koordinatorId,
        karar_tarihi: new Date(),
      }),
      gecerli: (d) => d.yetkinlikId,
    },
  ),
  fk(
    'TC-N04.111 [N] sektor_talebi.firma_id var olmayan firmaya bağlanamaz',
    'fk_sektor_talebi_firma',
    'sektor_talebi',
    'firma_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.112 [N] sektor_talebi.karar_veren_koordinator_id var olmayan koordinatöre bağlanamaz',
    'fk_sektor_talebi_koordinator',
    'sektor_talebi',
    'karar_veren_koordinator_id',
    OLMAYAN_SMALLINT,
    { ekstra: retKarari, gecerli: (d) => d.koordinatorId },
  ),
  fk(
    'TC-N04.113 [N] sektor_talebi.olusturulan_sektor_id var olmayan sektöre bağlanamaz',
    'fk_sektor_talebi_sektor',
    'sektor_talebi',
    'olusturulan_sektor_id',
    OLMAYAN_SMALLINT,
    {
      ekstra: (d) => ({
        durum: 'onaylandi',
        karar_veren_koordinator_id: d.koordinatorId,
        karar_tarihi: new Date(),
      }),
      gecerli: (d) => d.sektorId,
    },
  ),
  fk(
    "TC-N04.114 [N] pozisyon.firma_id var olmayan firmaya bağlanamaz (İK-39 trigger kaydı bulamayınca FK'ye bırakır)",
    'fk_pozisyon_firma',
    'pozisyon',
    'firma_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.115 [N] pozisyon_yetkinlik.pozisyon_id var olmayan pozisyona bağlanamaz',
    'fk_pozisyon_yetkinlik_pozisyon',
    'pozisyon_yetkinlik',
    'pozisyon_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.116 [N] pozisyon_yetkinlik.yetkinlik_id var olmayan yetkinliğe bağlanamaz',
    'fk_pozisyon_yetkinlik_yetkinlik',
    'pozisyon_yetkinlik',
    'yetkinlik_id',
    OLMAYAN_SMALLINT,
  ),
  fk(
    'TC-N04.117 [N] pozisyon_yetkinlik.min_seviye_id 4 (sabit ölçek dışı) olamaz (İK-01)',
    'fk_pozisyon_yetkinlik_seviye',
    'pozisyon_yetkinlik',
    'min_seviye_id',
    4,
  ),
  fk(
    'TC-N04.118 [N] pozisyon_yetkinlik.min_onay_duzeyi_id 4 (sabit ölçek dışı) olamaz',
    'fk_pozisyon_yetkinlik_onay_duzeyi',
    'pozisyon_yetkinlik',
    'min_onay_duzeyi_id',
    4,
    { ekstra: () => ({ min_onay_duzeyi_id: 1 }) },
  ),
  fk(
    'TC-N04.119 [N] ogrenci_yetkinlik.ogrenci_id var olmayan öğrenciye bağlanamaz',
    'fk_ogrenci_yetkinlik_ogrenci',
    'ogrenci_yetkinlik',
    'ogrenci_id',
    OLMAYAN_INT,
  ),
  fk(
    'TC-N04.120 [N] ogrenci_yetkinlik.yetkinlik_id var olmayan yetkinliğe bağlanamaz (İK-02: serbest metin yok)',
    'fk_ogrenci_yetkinlik_yetkinlik',
    'ogrenci_yetkinlik',
    'yetkinlik_id',
    OLMAYAN_SMALLINT,
  ),
  fk(
    'TC-N04.121 [N] ogrenci_yetkinlik.seviye_id 4 (sabit ölçek dışı) olamaz (İK-01)',
    'fk_ogrenci_yetkinlik_seviye',
    'ogrenci_yetkinlik',
    'seviye_id',
    4,
  ),
  // TC-N04.122 (fk_ogrenci_yetkinlik_firma) İK-11 tarafından gölgelendiği için aşağıda ayrı, izole test edilir.
  fk(
    'TC-N04.123 [N] basvuru.ogrenci_id var olmayan öğrenciye bağlanamaz',
    'fk_basvuru_ogrenci',
    'basvuru',
    'ogrenci_id',
    OLMAYAN_INT,
  ),
  fk(
    "TC-N04.124 [N] basvuru.pozisyon_id var olmayan pozisyona bağlanamaz (İK-18 trigger kaydı bulamayınca FK'ye bırakır)",
    'fk_basvuru_pozisyon',
    'basvuru',
    'pozisyon_id',
    OLMAYAN_INT,
  ),
  fk(
    "TC-N04.125 [N] staj.basvuru_id var olmayan başvuruya bağlanamaz (İK-23 trigger kaydı bulamayınca FK'ye bırakır)",
    'fk_staj_basvuru',
    'staj',
    'basvuru_id',
    OLMAYAN_INT,
  ),
];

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

describe('FK: geçersiz referans reddedilir (23503 + kısıt adı)', () => {
  for (const { baslik, kisit, ekle } of FK_SATIRLARI) {
    it(baslik, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        await expectKisitIhlali(ekle(c, d, true), { sqlstate: '23503', kisit });
      });
    });
  }
});

// Başlıktaki tür işareti [N] → [P]: katalogdaki "pozitif eş" aynı TC kimliğiyle raporlanır.
const POZITIF_SATIRLAR = FK_SATIRLARI.map((satir) => ({
  ...satir,
  baslik: satir.baslik.replace(
    /^(TC-N04\.\d+) \[N\] (\S+).*$/s,
    '$1 [P] $2 geçerli referansla eklenir',
  ),
}));

describe('FK: geçerli referans kabul edilir (pozitif eş)', () => {
  for (const { baslik, ekle } of POZITIF_SATIRLAR) {
    it(baslik, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        await expect(ekle(c, d, false)).resolves.toBeUndefined();
      });
    });
  }
});

describe('TC-N04.105 / TC-N04.122: FK ek senaryoları', () => {
  it('TC-N04.105 [N] firma.sektor_id UPDATE ile var olmayan sektöre çekilemez (PATCH karşılığı)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expectKisitIhlali(
        query(c, 'UPDATE firma SET sektor_id = $2 WHERE firma_id = $1', [
          d.firma.firmaId,
          OLMAYAN_SMALLINT,
        ]),
        { sqlstate: '23503', kisit: 'fk_firma_sektor' },
      );
    });
  });

  // GÖLGELENME: ogrenci_yetkinlik üzerindeki BEFORE trigger (İK-11), FK (AFTER) kontrolünden önce
  // çalışır. Var olmayan firma için firma kararı → önce İK-11 (23514) gelir, FK'ye hiç ulaşılmaz.
  // Bu davranış bilinçli olarak belgelenir.
  it('TC-N04.122 [N] var olmayan firma için firma kararı, trigger AÇIKKEN İK-11 ile durdurulur (FK gölgelenir)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const satir: Kolonlar = {
        ...(await gecerliSatir(c, 'ogrenci_yetkinlik', d)),
        firma_durum: 'onaylandi',
        onaylayan_firma_id: OLMAYAN_INT,
        firma_karar_tarihi: new Date(),
      };
      await expectIkIhlali(satirEkle(c, 'ogrenci_yetkinlik', satir), { ik: 'İK-11' });
    });
  });

  // İZOLE: FK'yi tek başına sınamak için aynı işlemde İK-11 trigger'ı devre dışı bırakılır
  // (PostgreSQL'de DDL işlemseldir; ROLLBACK ile trigger geri gelir, diğer testler etkilenmez).
  it('TC-N04.122 [N] trigger kapalıyken var olmayan firma kararı fk_ogrenci_yetkinlik_firma ile reddedilir', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const d = await dunyaKur(c);
      // DİKKAT (K2): DISABLE TRIGGER, tablo üzerinde ACCESS EXCLUSIVE kilidi alır ve işlem sonuna (ROLLBACK) kadar tutar;
      // bu sürede başka oturumlar o tabloya erişemez. Bu yüzden vitest dosyaları SIRALI koşar (fileParallelism:false);
      // paralel çalıştırılırsa diğer dosyalardaki ogrenci_yetkinlik sorguları kilitte (lock_timeout) bekler/düşer.
      await query(
        c,
        'ALTER TABLE ogrenci_yetkinlik DISABLE TRIGGER trg_ogrenci_yetkinlik_ik11_firma_karar',
      );
      const satir: Kolonlar = {
        ...(await gecerliSatir(c, 'ogrenci_yetkinlik', d)),
        firma_durum: 'onaylandi',
        onaylayan_firma_id: OLMAYAN_INT,
        firma_karar_tarihi: new Date(),
      };
      await expectKisitIhlali(satirEkle(c, 'ogrenci_yetkinlik', satir), {
        sqlstate: '23503',
        kisit: 'fk_ogrenci_yetkinlik_firma',
      });
    });
  });

  it('TC-N04.122 [P] trigger kapalıyken var olan firma kararı kabul edilir (FK yalnızca geçersiz firmayı keser)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const d = await dunyaKur(c);
      // DİKKAT (K2): DISABLE TRIGGER, tablo üzerinde ACCESS EXCLUSIVE kilidi alır ve işlem sonuna (ROLLBACK) kadar tutar;
      // bu sürede başka oturumlar o tabloya erişemez. Bu yüzden vitest dosyaları SIRALI koşar (fileParallelism:false);
      // paralel çalıştırılırsa diğer dosyalardaki ogrenci_yetkinlik sorguları kilitte (lock_timeout) bekler/düşer.
      await query(
        c,
        'ALTER TABLE ogrenci_yetkinlik DISABLE TRIGGER trg_ogrenci_yetkinlik_ik11_firma_karar',
      );
      const satir: Kolonlar = {
        ...(await gecerliSatir(c, 'ogrenci_yetkinlik', d)),
        firma_durum: 'onaylandi',
        onaylayan_firma_id: d.firma.firmaId,
        firma_karar_tarihi: new Date(),
      };
      await expect(satirEkle(c, 'ogrenci_yetkinlik', satir)).resolves.toBeUndefined();
    });
  });
});
