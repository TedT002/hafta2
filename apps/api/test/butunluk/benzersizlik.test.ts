// P2-13 / NFR-04 — Tekrar veri: UNIQUE, benzersiz indeks ve birincil anahtar (TC-N04.301 – TC-N04.346).
//
// Her satır: ikinci (tekrar) kayıt → 23505 + kısıt/indeks adı ([N]); farklı değerle ikinci kayıt başarılı ([P]).
// Benzersiz İNDEKS ihlalinde (uq_kullanici_*) err.constraint indeks adıdır.
//
// Not: TC-N04.318 (uq_basvuru_etkin) katalog düzeltmesiyle ayrı yazılmaz; TC-20.1 / TC-20.2'de sınanır.
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { firmaEkle, pozisyonEkle, sektorEkle, yetkinlikEkle } from '../setup/fixtures.js';
import {
  dunyaIleIslem,
  kullaniciEkle,
  stajliBasvuruIslemde,
  yetkinlikKaydiEkle,
  type Dunya,
} from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { tanimlayici } from '../helpers/tanimlayici.js';
import { geriAlinanIslem, savepointIcinde } from '../helpers/islem.js';
import { expectKisitIhlali } from '../helpers/pg-hata.js';
import { gecerliSatir, satirEkle, type Kolonlar, type TabloAdi } from '../helpers/satir-kurucu.js';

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

async function sayim(c: PoolClient, tablo: TabloAdi): Promise<number> {
  const satirlar = await query<{ n: number }>(
    c,
    `SELECT count(*)::int AS n FROM ${tanimlayici(tablo)}`,
  );
  return satirlar[0]?.n ?? -1;
}

// ---------------------------------------------------------------------------
// TC-N04.301 / 302: büyük/küçük harf duyarsız benzersizlik (benzersiz indeks)
// ---------------------------------------------------------------------------
describe('TC-N04.301 / 302: kullanıcı adı ve e-posta büyük/küçük harf duyarsız benzersizdir', () => {
  // Kurulum ICU tr-TR'dir; indeks lower(... COLLATE "und-x-icu") kullandığı için ALI → ali (I/ı tuzağı yok).
  it('TC-N04.301 [N] "ali" varken "ALI" ve "Ali" kullanıcı adı eklenemez (İK-30, AC-25.3)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      await kullaniciEkle(c, 'ogrenci', { kullaniciAdi: 'ali' });
      for (const tekrar of ['ALI', 'Ali']) {
        await savepointIcinde(c, async () => {
          await expectKisitIhlali(kullaniciEkle(c, 'ogrenci', { kullaniciAdi: tekrar }), {
            sqlstate: '23505',
            kisit: 'uq_kullanici_kullanici_adi',
          });
        });
      }
    });
  });

  it('TC-N04.301 [P] "ali" varken farklı bir kullanıcı adı ("veli") eklenir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      await kullaniciEkle(c, 'ogrenci', { kullaniciAdi: 'ali' });
      await expect(kullaniciEkle(c, 'ogrenci', { kullaniciAdi: 'veli' })).resolves.toBeTypeOf(
        'number',
      );
    });
  });

  it('TC-N04.302 [N] "a@ornek.example" varken "A@ORNEK.EXAMPLE" e-postası eklenemez (AC-25.3)', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      await kullaniciEkle(c, 'ogrenci', { eposta: 'a@ornek.example' });
      await expectKisitIhlali(kullaniciEkle(c, 'ogrenci', { eposta: 'A@ORNEK.EXAMPLE' }), {
        sqlstate: '23505',
        kisit: 'uq_kullanici_eposta',
      });
    });
  });

  it('TC-N04.302 [P] farklı bir e-posta eklenir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      await kullaniciEkle(c, 'ogrenci', { eposta: 'a@ornek.example' });
      await expect(kullaniciEkle(c, 'ogrenci', { eposta: 'b@ornek.example' })).resolves.toBeTypeOf(
        'number',
      );
    });
  });
});

// ---------------------------------------------------------------------------
// TC-N04.303 – 310, 315: tek veya çok sütunlu UNIQUE kısıtları
// ---------------------------------------------------------------------------
interface Cakisma {
  baslik: string;
  kisit: string;
  tablo: TabloAdi;
  // İkinci satırda ilkinden AYNEN kopyalanan sütunlar (çakışmayı üreten).
  sutunlar: string[];
}

const CAKISMALAR: Cakisma[] = [
  {
    baslik: 'TC-N04.303 [N] aynı kullanıcıya ikinci koordinatör profili (1:0..1)',
    kisit: 'uq_koordinator_kullanici',
    tablo: 'koordinator',
    sutunlar: ['kullanici_id'],
  },
  {
    baslik: 'TC-N04.304 [N] aynı kullanıcıya ikinci öğrenci profili',
    kisit: 'uq_ogrenci_kullanici',
    tablo: 'ogrenci',
    sutunlar: ['kullanici_id'],
  },
  {
    baslik: 'TC-N04.305 [N] aynı öğrenci numarası ikinci kez kullanılamaz (AC-25.3)',
    kisit: 'uq_ogrenci_ogrenci_no',
    tablo: 'ogrenci',
    sutunlar: ['ogrenci_no'],
  },
  {
    baslik: 'TC-N04.306 [N] aynı kullanıcıya ikinci firma profili',
    kisit: 'uq_firma_kullanici',
    tablo: 'firma',
    sutunlar: ['kullanici_id'],
  },
  {
    baslik: 'TC-N04.307 [N] aynı firma adı ikinci kez kullanılamaz (AC-14.3)',
    kisit: 'uq_firma_ad',
    tablo: 'firma',
    sutunlar: ['ad'],
  },
  {
    baslik: 'TC-N04.308 [N] aynı sektör adı ikinci kez eklenemez (AC-11.2)',
    kisit: 'uq_sektor_ad',
    tablo: 'sektor',
    sutunlar: ['ad'],
  },
  {
    baslik: 'TC-N04.309 [N] aynı yetkinlik kategorisi adı ikinci kez eklenemez',
    kisit: 'uq_yetkinlik_kategori_ad',
    tablo: 'yetkinlik_kategori',
    sutunlar: ['ad'],
  },
  {
    baslik: 'TC-N04.310 [N] aynı yetkinlik adı ikinci kez eklenemez (AC-11.2)',
    kisit: 'uq_yetkinlik_ad',
    tablo: 'yetkinlik',
    sutunlar: ['ad'],
  },
];

describe('UNIQUE: tekrar kayıt reddedilir (23505 + kısıt adı)', () => {
  for (const { baslik, kisit, tablo, sutunlar } of CAKISMALAR) {
    it(baslik, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        const ilk = await gecerliSatir(c, tablo, d);
        await satirEkle(c, tablo, ilk);
        const ikinci: Kolonlar = { ...(await gecerliSatir(c, tablo, d)) };
        for (const sutun of sutunlar) ikinci[sutun] = ilk[sutun];
        await expectKisitIhlali(satirEkle(c, tablo, ikinci), { sqlstate: '23505', kisit });
      });
    });
  }
});

describe('UNIQUE: farklı değerle ikinci kayıt eklenir (pozitif eş)', () => {
  for (const { baslik, tablo } of CAKISMALAR) {
    const kisaBaslik = baslik.replace(/^(TC-N04\.\d+) \[N\] .*$/s, '$1 [P]');
    it(`${kisaBaslik} ${tablo} tablosunda farklı değerle ikinci kayıt eklenir`, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        await satirEkle(c, tablo, await gecerliSatir(c, tablo, d));
        const onceki = await sayim(c, tablo);
        await satirEkle(c, tablo, await gecerliSatir(c, tablo, d));
        expect(await sayim(c, tablo)).toBe(onceki + 1);
      });
    });
  }
});

// ---------------------------------------------------------------------------
// TC-N04.311 / 312: sabit sözlük adları
// ---------------------------------------------------------------------------
describe('TC-N04.311 / 312: sabit sözlük adları benzersizdir', () => {
  // seviye_id CHECK'ini geçmek ve yeni satır gerektirmemek için mevcut satırın adı değiştirilir.
  it('TC-N04.311 [N] seviye adı "Orta" başka bir seviyeye verilemez (İK-01)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      await expectKisitIhlali(query(c, "UPDATE seviye SET ad = 'Orta' WHERE seviye_id = 1"), {
        sqlstate: '23505',
        kisit: 'uq_seviye_ad',
      });
    });
  });

  it('TC-N04.311 [P] seviye adı benzersiz yeni bir değere değiştirilebilir', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      await query(c, "UPDATE seviye SET ad = 'Temel' WHERE seviye_id = 1");
      const satirlar = await query<{ ad: string }>(c, 'SELECT ad FROM seviye WHERE seviye_id = 1');
      expect(satirlar[0]?.ad).toBe('Temel');
    });
  });

  it('TC-N04.312 [N] onay düzeyi adı "Beyan" başka bir düzeye verilemez', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      await expectKisitIhlali(
        query(c, "UPDATE onay_duzeyi SET ad = 'Beyan' WHERE onay_duzeyi_id = 2"),
        { sqlstate: '23505', kisit: 'uq_onay_duzeyi_ad' },
      );
    });
  });

  it('TC-N04.312 [P] onay düzeyi adı benzersiz yeni bir değere değiştirilebilir', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      await query(c, "UPDATE onay_duzeyi SET ad = 'Koordinatör kabul' WHERE onay_duzeyi_id = 2");
      const satirlar = await query<{ ad: string }>(
        c,
        'SELECT ad FROM onay_duzeyi WHERE onay_duzeyi_id = 2',
      );
      expect(satirlar[0]?.ad).toBe('Koordinatör kabul');
    });
  });
});

// ---------------------------------------------------------------------------
// TC-N04.313 / 314: bir talep sonucu yalnızca bir kayda bağlanır (İK-17, İK-40)
// ---------------------------------------------------------------------------
describe('TC-N04.313 / 314: bir yetkinlik/sektör yalnızca tek talepten doğar', () => {
  const onayli = (d: Dunya, ek: Kolonlar): Kolonlar => ({
    firma_id: d.firma.firmaId,
    durum: 'onaylandi',
    karar_veren_koordinator_id: d.koordinatorId,
    karar_tarihi: new Date(),
    ...ek,
  });

  it('TC-N04.313 [N] iki onaylı yetkinlik talebi aynı yetkinliğe bağlanamaz (İK-17)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const talep = (yetkinlikId: number): Kolonlar =>
        onayli(d, {
          onerilen_ad: `Talep ${String(yetkinlikId)}`,
          kategori_id: d.kategoriId,
          olusturulan_yetkinlik_id: yetkinlikId,
        });
      await satirEkle(c, 'yetkinlik_talebi', talep(d.yetkinlikId));
      await expectKisitIhlali(satirEkle(c, 'yetkinlik_talebi', talep(d.yetkinlikId)), {
        sqlstate: '23505',
        kisit: 'uq_yetkinlik_talebi_olusturulan_yetkinlik',
      });
    });
  });

  it('TC-N04.313 [P] iki onaylı yetkinlik talebi farklı yetkinliklere bağlanır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ikinciYetkinlik = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
      for (const yetkinlikId of [d.yetkinlikId, ikinciYetkinlik]) {
        await satirEkle(
          c,
          'yetkinlik_talebi',
          onayli(d, {
            onerilen_ad: `Talep ${String(yetkinlikId)}`,
            kategori_id: d.kategoriId,
            olusturulan_yetkinlik_id: yetkinlikId,
          }),
        );
      }
      expect(await sayim(c, 'yetkinlik_talebi')).toBe(2);
    });
  });

  it('TC-N04.314 [N] iki onaylı sektör talebi aynı sektöre bağlanamaz (İK-40)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const talep = (n: number): Kolonlar =>
        onayli(d, { onerilen_ad: `Sektör talebi ${String(n)}`, olusturulan_sektor_id: d.sektorId });
      await satirEkle(c, 'sektor_talebi', talep(1));
      await expectKisitIhlali(satirEkle(c, 'sektor_talebi', talep(2)), {
        sqlstate: '23505',
        kisit: 'uq_sektor_talebi_olusturulan_sektor',
      });
    });
  });

  it('TC-N04.314 [P] iki onaylı sektör talebi farklı sektörlere bağlanır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ikinciSektor = await sektorEkle(c, 'İkinci test sektörü');
      for (const sektorId of [d.sektorId, ikinciSektor]) {
        await satirEkle(
          c,
          'sektor_talebi',
          onayli(d, {
            onerilen_ad: `Sektör talebi ${String(sektorId)}`,
            olusturulan_sektor_id: sektorId,
          }),
        );
      }
      expect(await sayim(c, 'sektor_talebi')).toBe(2);
    });
  });
});

// ---------------------------------------------------------------------------
// TC-N04.315: aynı firmada aynı başlıklı pozisyon
// ---------------------------------------------------------------------------
describe('TC-N04.315: pozisyon başlığı firma içinde benzersizdir', () => {
  it('TC-N04.315 [N] aynı firmada aynı başlıkla ikinci pozisyon açılamaz', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await pozisyonEkle(c, { firmaId: d.firma.firmaId, baslik: 'Backend Stajyeri' });
      await expectKisitIhlali(
        pozisyonEkle(c, { firmaId: d.firma.firmaId, baslik: 'Backend Stajyeri' }),
        { sqlstate: '23505', kisit: 'uq_pozisyon_firma_baslik' },
      );
    });
  });

  it('TC-N04.315 [P] başka bir firmada aynı başlık kullanılabilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const baskaFirma = await firmaEkle(c);
      await pozisyonEkle(c, { firmaId: d.firma.firmaId, baslik: 'Backend Stajyeri' });
      await expect(
        pozisyonEkle(c, { firmaId: baskaFirma.firmaId, baslik: 'Backend Stajyeri' }),
      ).resolves.toBeTypeOf('number');
    });
  });
});

// ---------------------------------------------------------------------------
// TC-N04.316: (öğrenci, yetkinlik, seviye) üçlüsü
// ---------------------------------------------------------------------------
describe('TC-N04.316: aynı (öğrenci, yetkinlik, seviye) ikinci kez kaydedilemez (İK-03, İK-46)', () => {
  // İZOLE: İK-04 trigger'ı sayılan kayıtta tekrarı zaten 23514 ile keser (TC-07.3). UNIQUE'e
  // ulaşmak için ilk kayıt koordinatörce REDDEDİLMİŞ olmalıdır (sayılmaz): trigger geçer, UNIQUE keser.
  it('TC-N04.316 [N] reddedilmiş kaydın aynı seviyesi tekrar eklenemez (trigger geçer, UNIQUE keser)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await yetkinlikKaydiEkle(c, {
        ogrenciId: d.ogrenciId,
        yetkinlikId: d.yetkinlikId,
        seviyeId: 2,
        koordinatorDurum: 'reddedildi',
      });
      await expectKisitIhlali(
        yetkinlikKaydiEkle(c, { ogrenciId: d.ogrenciId, yetkinlikId: d.yetkinlikId, seviyeId: 2 }),
        { sqlstate: '23505', kisit: 'uq_ogrenci_yetkinlik_seviye' },
      );
    });
  });

  it('TC-N04.316 [P] reddedilmiş Orta varken farklı seviye (İleri) eklenir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await yetkinlikKaydiEkle(c, {
        ogrenciId: d.ogrenciId,
        yetkinlikId: d.yetkinlikId,
        seviyeId: 2,
        koordinatorDurum: 'reddedildi',
      });
      await expect(
        yetkinlikKaydiEkle(c, { ogrenciId: d.ogrenciId, yetkinlikId: d.yetkinlikId, seviyeId: 3 }),
      ).resolves.toBeTypeOf('number');
    });
  });
});

// ---------------------------------------------------------------------------
// TC-N04.317: bir başvurudan en fazla bir staj
// ---------------------------------------------------------------------------
describe('TC-N04.317: bir başvurudan en fazla bir staj doğar (İK-24)', () => {
  it('TC-N04.317 [N] aynı başvuruya ikinci staj eklenemez', async () => {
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

  it('TC-N04.317 [P] farklı başvurular için birer staj eklenir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await stajliBasvuruIslemde(c, { ogrenciId: d.ogrenciId, pozisyonId: d.pozisyonId });
      const ikinciPozisyon = await pozisyonEkle(c, { firmaId: d.firma.firmaId });
      await stajliBasvuruIslemde(c, { ogrenciId: d.ogrenciId, pozisyonId: ikinciPozisyon });
      expect(await sayim(c, 'staj')).toBe(2);
    });
  });
});

// ---------------------------------------------------------------------------
// TC-N04.319 / 320: BİLİNEN SINIRLAR (tasarım kararı, hata değil)
// ---------------------------------------------------------------------------
describe('TC-N04.319 / 320: bilinen sınırlar (davranış kaydı)', () => {
  // Sözleşme 10.1 madde 2: firma/yetkinlik/sektör adları harf DUYARLI benzersizdir; yalnızca
  // kullanıcı adı ve e-posta lower() indeksiyle duyarsızdır. Bu test mevcut davranışı kaydeder;
  // ileride duyarsız indeks eklenirse bilerek güncellenmelidir. Risk: AC-11.2 ("Python" / "python").
  it('TC-N04.319 [P] bilinen sınır: uq_firma_ad, uq_yetkinlik_ad, uq_sektor_ad harf duyarlıdır ("Python" varken "python" eklenebilir)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await satirEkle(c, 'yetkinlik', { kategori_id: d.kategoriId, ad: 'Python' });
      await satirEkle(c, 'yetkinlik', { kategori_id: d.kategoriId, ad: 'python' });
      await satirEkle(c, 'sektor', { ad: 'Bilişim' });
      await satirEkle(c, 'sektor', { ad: 'bilişim' });
      await firmaEkle(c, { ad: 'Python Yazılım' });
      await firmaEkle(c, { ad: 'python yazılım' });

      const adlar = await query<{ ad: string }>(
        c,
        "SELECT ad FROM yetkinlik WHERE lower(ad) = 'python'",
      );
      // Sıra ICU harmanına bağlıdır; karşılaştırma sıradan bağımsız yapılır (flaky olmasın).
      expect(adlar.map((s) => s.ad).sort()).toEqual(['Python', 'python']);
    });
  });

  // Şema yorumu: kullanıcı adı indeksi ICU KÖK sıralamasında lower() kullanır; Türkçe 'İ' ile 'i'
  // aynı sayılmaz. API karakter kuralı (yalnız ASCII) bu açığı uygulama katmanında kapatır
  // (TC-04.51 / ortak.ts KULLANICI_ADI_KALIBI); veri tabanı tek başına kapatmaz.
  it('TC-N04.320 [P] bilinen sınır: uq_kullanici_kullanici_adi ICU kökünde "İrem" ile "irem" ayrı sayılır', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      await kullaniciEkle(c, 'ogrenci', { kullaniciAdi: 'İrem' });
      await expect(kullaniciEkle(c, 'ogrenci', { kullaniciAdi: 'irem' })).resolves.toBeTypeOf(
        'number',
      );
    });
  });
});

// ---------------------------------------------------------------------------
// TC-N04.331 – 346: birincil anahtarlar (16 tablo)
// ---------------------------------------------------------------------------
interface PkSatiri {
  baslik: string;
  tablo: TabloAdi;
  // Kimlik sütunu; pozisyon_yetkinlik bileşik anahtarlı olduğu için ayrı ele alınır.
  pk: string | null;
}

const PK_SATIRLARI: PkSatiri[] = [
  { baslik: 'TC-N04.331 [N] pk_kullanici', tablo: 'kullanici', pk: 'kullanici_id' },
  { baslik: 'TC-N04.332 [N] pk_koordinator', tablo: 'koordinator', pk: 'koordinator_id' },
  { baslik: 'TC-N04.333 [N] pk_ogrenci', tablo: 'ogrenci', pk: 'ogrenci_id' },
  { baslik: 'TC-N04.334 [N] pk_sektor', tablo: 'sektor', pk: 'sektor_id' },
  { baslik: 'TC-N04.335 [N] pk_firma', tablo: 'firma', pk: 'firma_id' },
  {
    baslik: 'TC-N04.336 [N] pk_yetkinlik_kategori',
    tablo: 'yetkinlik_kategori',
    pk: 'kategori_id',
  },
  { baslik: 'TC-N04.337 [N] pk_yetkinlik', tablo: 'yetkinlik', pk: 'yetkinlik_id' },
  { baslik: 'TC-N04.338 [N] pk_seviye', tablo: 'seviye', pk: 'seviye_id' },
  { baslik: 'TC-N04.339 [N] pk_onay_duzeyi', tablo: 'onay_duzeyi', pk: 'onay_duzeyi_id' },
  { baslik: 'TC-N04.340 [N] pk_yetkinlik_talebi', tablo: 'yetkinlik_talebi', pk: 'talep_id' },
  { baslik: 'TC-N04.341 [N] pk_sektor_talebi', tablo: 'sektor_talebi', pk: 'talep_id' },
  { baslik: 'TC-N04.342 [N] pk_pozisyon', tablo: 'pozisyon', pk: 'pozisyon_id' },
  {
    baslik: 'TC-N04.343 [N] pk_pozisyon_yetkinlik (bileşik anahtar, AC-15.3)',
    tablo: 'pozisyon_yetkinlik',
    pk: null,
  },
  {
    baslik: 'TC-N04.344 [N] pk_ogrenci_yetkinlik',
    tablo: 'ogrenci_yetkinlik',
    pk: 'ogrenci_yetkinlik_id',
  },
  { baslik: 'TC-N04.345 [N] pk_basvuru', tablo: 'basvuru', pk: 'basvuru_id' },
  { baslik: 'TC-N04.346 [N] pk_staj', tablo: 'staj', pk: 'staj_id' },
  { baslik: 'TC-N04.347 [N] pk_oturum', tablo: 'oturum', pk: 'token_hash' },
];

// Tabloda olması beklenen 17 PK'nın tamamı kapsanmış mı (satır silinirse fark edilsin).
// K7: tablo listesi sabit bir diziden değil, canlı katalogdan (pg_tables) okunur; şemaya eklenen tablo
// PK satırı olmadan eklenirse bu test kırılır.
it('TC-N04.331 [P] PK tablo listesi şemadaki (pg_tables) tablolarının tamamını kapsar', async () => {
  const tablolar = await query<{ ad: string }>(
    havuz,
    "SELECT tablename AS ad FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
  );

  expect(tablolar).toHaveLength(17);
  expect(PK_SATIRLARI.map((s) => s.tablo).sort()).toEqual(tablolar.map((t) => t.ad));
});

describe('PK: mevcut kimlik tekrar yazılamaz (23505 + pk_<tablo>)', () => {
  for (const { baslik, tablo, pk } of PK_SATIRLARI) {
    it(`${baslik} mevcut kimlik/anahtar tekrar kullanılamaz`, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        let tekrar: Kolonlar;
        if (tablo === 'seviye' || tablo === 'onay_duzeyi') {
          // Sözlük tablolarında kimlik elle verilir; 1 zaten vardır. Ad benzersiz tutulur ki yalnız PK çakışsın.
          tekrar =
            tablo === 'seviye'
              ? { seviye_id: 1, ad: 'Yeni ad', tanim: 'Test tanımı' }
              : { onay_duzeyi_id: 1, ad: 'Yeni ad' };
          await expectKisitIhlali(satirEkle(c, tablo, tekrar), {
            sqlstate: '23505',
            kisit: `pk_${tablo}`,
          });
          return;
        }
        const ilk = await gecerliSatir(c, tablo, d);
        await satirEkle(c, tablo, ilk);
        tekrar = await gecerliSatir(c, tablo, d);
        if (pk === null) {
          // pozisyon_yetkinlik: (pozisyon_id, yetkinlik_id) çifti tekrar.
          tekrar.pozisyon_id = ilk.pozisyon_id;
          tekrar.yetkinlik_id = ilk.yetkinlik_id;
          await expectKisitIhlali(satirEkle(c, tablo, tekrar), {
            sqlstate: '23505',
            kisit: 'pk_pozisyon_yetkinlik',
          });
          return;
        }
        // Kimlik GENERATED ALWAYS: tekrar yazmak için OVERRIDING SYSTEM VALUE gerekir.
        const sonuc = await query<Record<string, number>>(
          c,
          `SELECT ${tanimlayici(pk)} AS kimlik FROM ${tanimlayici(tablo)} ORDER BY ${tanimlayici(pk)} DESC LIMIT 1`,
        );
        tekrar[pk] = sonuc[0]?.kimlik;
        await expectKisitIhlali(satirEkle(c, tablo, tekrar, { sistemDegeri: true }), {
          sqlstate: '23505',
          kisit: `pk_${tablo}`,
        });
      });
    });
  }
});

describe('PK: kimlik otomatik atanınca ikinci kayıt eklenir (pozitif eş)', () => {
  for (const { baslik, tablo } of PK_SATIRLARI) {
    const kisaBaslik = baslik.replace(/^(TC-N04\.\d+) \[N\] (\S+).*$/s, '$1 [P] $2');
    it(`${kisaBaslik} farklı anahtarla ikinci kayıt eklenir`, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        if (tablo === 'seviye' || tablo === 'onay_duzeyi') {
          // 3. kayıt silinip aynı kimlikle yeniden yazılabilir: anahtar boşalınca kabul edilir.
          await satirEkle(c, tablo, await gecerliSatir(c, tablo, d));
          expect(await sayim(c, tablo)).toBe(3);
          return;
        }
        await satirEkle(c, tablo, await gecerliSatir(c, tablo, d));
        const onceki = await sayim(c, tablo);
        await satirEkle(c, tablo, await gecerliSatir(c, tablo, d));
        expect(await sayim(c, tablo)).toBe(onceki + 1);
      });
    });
  }
});
