// NFR-10 / NFR-05 / NFR-04 — Temiz kurulum: boş veri tabanına schema.sql + seed.sql (TC-N10.1 – TC-N10.5).
// Bu dosya kendi geçici veri tabanlarını (*_kurulum_ilk_test, *_kurulum_ikinci_test, *_kurulum_atomik_test) açar ve
// kapanışta siler; ortak _test veri tabanına dokunulmaz. Kurulum psql gerektirmez (pg simple query).
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import {
  SEED_YOLU,
  SEMA_YOLU,
  bosVeritabaniKur,
  dosyaOku,
  seedliVeritabaniKur,
  sqlDosyasiUygula,
  type GeciciVeritabani,
} from '../helpers/seedli-veritabani.js';
import { pgHatasiYakala } from '../helpers/pg-hata.js';
import { islemSiniriIhlalleri } from '../helpers/sql-metin.js';
import { tanimlayici } from '../helpers/tanimlayici.js';

let kurulumDb: GeciciVeritabani | undefined;
let seedDb: GeciciVeritabani | undefined;

// beforeAll yarıda kalırsa değişken tanımsız olabilir; testler yalnızca hook başarılıysa koşar.
function kurulumAl(): GeciciVeritabani {
  if (kurulumDb === undefined) throw new Error('kurulum veri tabanı hazır değil');
  return kurulumDb;
}
function seedAl(): GeciciVeritabani {
  if (seedDb === undefined) throw new Error('seed veri tabanı hazır değil');
  return seedDb;
}

beforeAll(async () => {
  kurulumDb = await seedliVeritabaniKur('kurulum_ilk');
  seedDb = await seedliVeritabaniKur('kurulum_ikinci');
}, 180_000);

// Hook yarıda kalmışsa tanımsız olanı atlar (?.); aksi halde TypeError asıl hatayı maskelerdi.
afterAll(async () => {
  await kurulumDb?.kaldir();
  await seedDb?.kaldir();
}, 60_000);

async function sayi(havuz: Pool, sql: string): Promise<number> {
  const satirlar = await query<{ n: number }>(havuz, sql);
  return satirlar[0]?.n ?? -1;
}

describe('TC-N10.1 / N10.2: kurulum sonucu', () => {
  it('TC-N10.1 [P] boş veri tabanına schema + seed hatasız kurulur: 16 tablo, 14 fn_ fonksiyonu, 16 trigger', async () => {
    // Kurulum beforeAll'da hatasız tamamlandı (hata olsaydı hook ve bu test başarısız olurdu).
    expect(
      await sayi(
        kurulumAl().havuz,
        "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'",
      ),
    ).toBe(16);
    // Düzeltme eki: şemada 14 fn_ fonksiyonu vardır (SPEC v1.0'daki 13 hatalıydı).
    expect(
      await sayi(
        kurulumAl().havuz,
        `SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
          WHERE s.nspname = 'public' AND p.proname LIKE 'fn\\_%'`,
      ),
    ).toBe(14);
    expect(
      await sayi(
        kurulumAl().havuz,
        'SELECT count(*)::int AS n FROM pg_trigger WHERE NOT tgisinternal',
      ),
    ).toBe(16);
  });

  it('TC-N10.2 [P] seed hacmi başlık iddialarını karşılar: ≥200 öğrenci, ≥50 pozisyon, ≥2000 öğrenci yetkinliği, 5 koordinatör, 7 sektör', async () => {
    const [ogr, poz, oy, koor, sek] = await Promise.all(
      ['ogrenci', 'pozisyon', 'ogrenci_yetkinlik', 'koordinator', 'sektor'].map((t) =>
        sayi(kurulumAl().havuz, `SELECT count(*)::int AS n FROM ${tanimlayici(t)}`),
      ),
    );

    expect(ogr).toBeGreaterThanOrEqual(200);
    expect(poz).toBeGreaterThanOrEqual(50);
    expect(oy).toBeGreaterThanOrEqual(2000);
    expect(koor).toBe(5);
    expect(sek).toBe(7);
  });

  it('TC-N10.2 [P] seed örnekleri: "tarlatarim" sektörsüz ve pozisyonsuz; "maviufuk" hesabı pasif ve tüm pozisyonları pasif', async () => {
    const tarla = await query<{ sektor_id: number | null; pozisyon: number }>(
      kurulumAl().havuz,
      `SELECT f.sektor_id, (SELECT count(*)::int FROM pozisyon p WHERE p.firma_id = f.firma_id) AS pozisyon
         FROM firma f JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE k.kullanici_adi = 'tarlatarim'`,
    );
    expect(tarla).toEqual([{ sektor_id: null, pozisyon: 0 }]);

    const mavi = await query<{ aktif_mi: boolean; toplam: number; aktif: number }>(
      kurulumAl().havuz,
      `SELECT k.aktif_mi,
              (SELECT count(*)::int FROM pozisyon p WHERE p.firma_id = f.firma_id) AS toplam,
              (SELECT count(*)::int FROM pozisyon p WHERE p.firma_id = f.firma_id AND p.aktif_mi) AS aktif
         FROM firma f JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE k.kullanici_adi = 'maviufuk'`,
    );
    expect(mavi).toHaveLength(1);
    expect(mavi[0]?.aktif_mi).toBe(false);
    expect(mavi[0]?.toplam).toBeGreaterThan(0);
    expect(mavi[0]?.aktif).toBe(0);
  });
});

describe('TC-N10.3: şema kurulumu atomiktir (NFR-05)', () => {
  // STATİK kanıt: dosyanın kendi işlem sınırı. Çalışma zamanı testi (aşağıdaki) tek başına bunu kanıtlayamaz,
  // çünkü pg simple query çok ifadeli metni örtük tek işlem yapar; dosyadan BEGIN/COMMIT silinse de geçerdi.
  // Gerçekte: iki dosyada da ilk ifade işlemsel olmayan `SET client_encoding = 'UTF8';`, onu `BEGIN;` izler;
  // son ifade `COMMIT;`tir (seed.sql: SET LOCAL TIME ZONE, BEGIN'den sonradır; DO $$ içindeki BEGIN ... END
  // plpgsql bloğudur). Bu yüzden kural "SET client_encoding dışındaki ilk ifade BEGIN;" biçimindedir.
  it('TC-N10.3 [P] statik: schema.sql ve seed.sql yorumlar ayıklandıktan sonra BEGIN; ile başlar (SET client_encoding hariç), COMMIT; ile biter, başka işlem kontrolü içermez', async () => {
    for (const yol of [SEMA_YOLU, SEED_YOLU]) {
      const metin = await dosyaOku(yol);

      expect(islemSiniriIhlalleri(metin), yol).toEqual([]);
    }
  });

  it('TC-N10.3 [N] statik denetimin kendisi: BEGIN/COMMIT eksik, yorum veya dize içinde, ortada fazladan COMMIT ya da sondan sonra ifade varsa ihlal bildirir', () => {
    const tam = "SET client_encoding = 'UTF8';\nBEGIN;\nCREATE TABLE a (x int);\nCOMMIT;\n";

    expect(islemSiniriIhlalleri(tam)).toEqual([]);
    // BEGIN/COMMIT silinmiş: çalışma zamanı atomiklik testi bunu GÖRMEZDİ.
    expect(islemSiniriIhlalleri('CREATE TABLE a (x int);')).toHaveLength(3);
    // Yalnızca yorum veya dize içinde geçen BEGIN/COMMIT sayılmaz.
    const yorumda = "-- BEGIN;\n/* COMMIT; */\nSELECT 'BEGIN;', 'COMMIT;';";
    expect(islemSiniriIhlalleri(yorumda).length).toBeGreaterThan(0);
    // Ortada fazladan COMMIT (kısmi kalıcılık).
    expect(
      islemSiniriIhlalleri(
        'BEGIN;\nCREATE TABLE a (x int);\nCOMMIT;\nCREATE TABLE b (y int);\nCOMMIT;',
      ),
    ).not.toEqual([]);
    // COMMIT'ten sonra ifade: son ifade COMMIT değil.
    expect(islemSiniriIhlalleri('BEGIN;\nSELECT 1;\nCOMMIT;\nSELECT 2;')).not.toEqual([]);
    // BEGIN başka bir ifadeden sonra gelirse ilk işlem ifadesi BEGIN değildir.
    expect(islemSiniriIhlalleri('CREATE TABLE a (x int);\nBEGIN;\nCOMMIT;')).not.toEqual([]);
    // DO gövdesindeki BEGIN ... END üst düzey işlem kontrolü sayılmaz.
    expect(islemSiniriIhlalleri('BEGIN;\nDO $$ BEGIN PERFORM 1; END $$;\nCOMMIT;')).toEqual([]);
  });

  // Çalışma zamanı kanıtı NE KANITLAR: şema dosyası TEK simple query olarak uygulandığında hata sonrası
  // yarım şema kalmaz. pg simple query çok ifadeli metni örtük tek işlem yaptığı için bu, dosyadaki
  // BEGIN/COMMIT'in varlığını KANITLAMAZ (onu yukarıdaki statik test kanıtlar). psql -f altında
  // (ifade ifade, örtük işlem yok) atomiklik CI'daki psql negatif adımıyla kanıtlanır.
  it('TC-N10.3 [N] çalışma zamanı: önceden "staj" tablosu olan veri tabanında schema.sql tek sorgu olarak 42P07 ile durur ve yarım şema bırakmaz', async () => {
    const bos = await bosVeritabaniKur('kurulum_atomik');
    try {
      await query(bos.havuz, 'CREATE TABLE staj (x integer)');

      const hata = await pgHatasiYakala(sqlDosyasiUygula(bos.baglantiDizesi, SEMA_YOLU, bos.adi));

      expect(hata.code).toBe('42P07');
      // Şema tek işlemde: hata öncesi oluşturulan kullanici tablosu da geri alınmış olmalı.
      const kalan = await query<{ var: string | null }>(
        bos.havuz,
        "SELECT to_regclass('public.kullanici')::text AS var",
      );
      expect(kalan[0]?.var).toBeNull();
    } finally {
      await bos.kaldir();
    }
  }, 60_000);
});

describe('TC-N10.4 / N10.5: determinizm ve seed bütünlüğü', () => {
  const OZETLER: [string, string][] = [
    ['ogrenci_yetkinlik', 'ogrenci_yetkinlik_id'],
    ['basvuru', 'basvuru_id'],
    ['staj', 'staj_id'],
  ];

  it('TC-N10.4 [P] iki ayrı kurulumda ogrenci_yetkinlik, basvuru ve staj içeriği birebir aynıdır (md5)', async () => {
    for (const [tablo, kimlik] of OZETLER) {
      const sql = `SELECT md5(string_agg(t::text, '|' ORDER BY t.${tanimlayici(kimlik)})) AS ozet,
                          count(*)::int AS adet FROM ${tanimlayici(tablo)} AS t`;
      const a = await query<{ ozet: string; adet: number }>(kurulumAl().havuz, sql);
      const b = await query<{ ozet: string; adet: number }>(seedAl().havuz, sql);

      expect(a[0]?.adet, tablo).toBeGreaterThan(0);
      expect(a[0], tablo).toEqual(b[0]);
    }
  });

  it('TC-N10.5 [P] seed sonrası tüm kısıtlar doğrulanmıştır; her kabul başvurunun stajı vardır; kapanan başvuruların stajı sonlanmıştır', async () => {
    const dogrulanmamis = await query<{ conname: string }>(
      kurulumAl().havuz,
      `SELECT c.conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
        WHERE n.nspname = 'public' AND NOT c.convalidated`,
    );
    expect(dogrulanmamis).toEqual([]);

    const stajsizKabul = await sayi(
      kurulumAl().havuz,
      `SELECT count(*)::int AS n FROM basvuru b
        WHERE b.durum = 'kabul' AND NOT EXISTS (SELECT 1 FROM staj s WHERE s.basvuru_id = b.basvuru_id)`,
    );
    expect(stajsizKabul).toBe(0);

    const hataliKapanan = await sayi(
      kurulumAl().havuz,
      `SELECT count(*)::int AS n FROM basvuru b
        WHERE b.durum = 'kapandi'
          AND NOT EXISTS (SELECT 1 FROM staj s WHERE s.basvuru_id = b.basvuru_id
                             AND s.durum IN ('tamamlandi', 'iptal'))`,
    );
    expect(hataliKapanan).toBe(0);
    expect(
      await sayi(
        kurulumAl().havuz,
        "SELECT count(*)::int AS n FROM basvuru WHERE durum = 'kapandi'",
      ),
    ).toBeGreaterThan(0);
  });
});
