// E2E veri tabanı kapısı (SPEC §3.6) saf fonksiyon testleri: TC-N10.51 – TC-N10.53.
// Sunucu veya veri tabanı gerektirmez; kapının DROP öncesi doğru reddettiğini kanıtlar.
// Bağlantı dizelerindeki parola yer tutucudur (sahte, hiçbir yerde geçerli değildir).
import { expect, test } from '@playwright/test';
import {
  e2eAyarlariniAl,
  e2eKapiEngeli,
  yerelSunucuMu,
  type DigerBaglantilar,
} from '../destek/ortam.js';

const SAHTE_PAROLA = 'sahte-parola-xyz';
const gecerli = `postgresql://kullanici:${SAHTE_PAROLA}@localhost:5433/staj_yetkinlik_e2e`;
const digerleri = {
  databaseUrl: `postgresql://kullanici:${SAHTE_PAROLA}@localhost:5433/staj_yetkinlik`,
  testDatabaseUrl: `postgresql://kullanici:${SAHTE_PAROLA}@localhost:5433/staj_yetkinlik_test`,
};

function engel(url: string, diger: DigerBaglantilar = digerleri): string | null {
  return e2eKapiEngeli(new URL(url), diger, { PGPORT: '5432' });
}

test.describe('Kapı: e2eKapiEngeli hedef denetimi (güvenli değilse DROP yapılmaz)', () => {
  test('TC-N10.51 [P] geçerli _e2e hedefi kapıdan geçer (null)', () => {
    expect(engel(gecerli)).toBeNull();
  });

  test('TC-N10.51 [P] 127.0.0.1 ve ::1 yerel sayılır', () => {
    expect(yerelSunucuMu(new URL('postgresql://u@127.0.0.1/x_e2e'))).toBe(true);
    expect(yerelSunucuMu(new URL('postgresql://u@[::1]/x_e2e'))).toBe(true);
    expect(yerelSunucuMu(new URL('postgresql://u@db.example.com/x_e2e'))).toBe(false);
  });

  test('TC-N10.51 [N] ad _e2e ile bitmiyorsa reddedilir', () => {
    const sonuc = engel(`postgresql://u:${SAHTE_PAROLA}@localhost:5433/staj_yetkinlik`);
    expect(sonuc).toContain('_e2e ile bitmelidir');
  });

  test('TC-N10.51 [N] uzak sunucu reddedilir', () => {
    const sonuc = engel(`postgresql://u:${SAHTE_PAROLA}@veritabani.example.com:5433/x_e2e`);
    expect(sonuc).toContain('yerel olmalıdır');
  });

  test('TC-N10.51 [N] ?host= sorgu parametresi hedefi ezebileceği için reddedilir', () => {
    const sonuc = engel(`${gecerli}?host=uzak.example.com`);
    expect(sonuc).toContain("'host' sorgu parametresine izin verilmez");
  });

  test('TC-N10.51 [P] sslmode ve application_name parametresine izin verilir', () => {
    expect(engel(`${gecerli}?sslmode=disable&application_name=e2e`)).toBeNull();
  });

  test('TC-N10.51 [N] DATABASE_URL ile aynı veri tabanı reddedilir (_e2e olsa bile)', () => {
    // Geliştirme veri tabanı yanlışlıkla _e2e adıyla anılmış gibi: sunucu+port+ad aynı.
    const ayni = `postgresql://u:${SAHTE_PAROLA}@127.0.0.1:5433/staj_yetkinlik_e2e`;
    const sonuc = engel(gecerli, { databaseUrl: ayni });
    expect(sonuc).toContain('DATABASE_URL ile aynı');
  });

  test('TC-N10.51 [N] TEST_DATABASE_URL ile aynı veri tabanı reddedilir', () => {
    const sonuc = engel(gecerli, { testDatabaseUrl: gecerli });
    expect(sonuc).toContain('TEST_DATABASE_URL ile aynı');
  });

  test('TC-N10.51 [P] farklı port aynı adı farklı sunucu yapar (çakışma yok)', () => {
    const baska = `postgresql://u:${SAHTE_PAROLA}@localhost:5434/staj_yetkinlik_e2e`;
    expect(engel(gecerli, { databaseUrl: baska })).toBeNull();
  });

  test('TC-N10.51 [N] protokol postgresql: değilse reddedilir', () => {
    const sonuc = engel(`mysql://u:${SAHTE_PAROLA}@localhost/x_e2e`);
    expect(sonuc).toContain('postgresql://');
  });

  test('TC-N10.51 [N] e2eAyarlariniAl kapı ihlalinde hata fırlatır, geçerlide ayarları döner', () => {
    expect(() =>
      e2eAyarlariniAl({
        E2E_DATABASE_URL: `postgresql://u:${SAHTE_PAROLA}@localhost/staj_yetkinlik`,
      }),
    ).toThrow(/_e2e ile bitmelidir/);
    expect(() => e2eAyarlariniAl({})).toThrow(/E2E_DATABASE_URL tanımlı değil/);

    const ayarlar = e2eAyarlariniAl({ E2E_DATABASE_URL: gecerli, E2E_PORT: '3100' });
    expect(ayarlar.veritabaniAdi).toBe('staj_yetkinlik_e2e');
    expect(ayarlar.port).toBe(3100);
  });
});

test.describe('Kapı: ad kalıbı (SQL tanımlayıcısı olarak birleştirildiği için enjeksiyon kapısı)', () => {
  const kotuAdlar = [
    ['tire içeren', 'staj-e2e'],
    ['büyük harf içeren', 'Staj_E2E'],
    ['DROP enjeksiyonu', encodeURIComponent('x"; DROP DATABASE y; --_e2e')],
    ['boşluklu', encodeURIComponent('staj e2e_e2e')],
    ['çift tırnaklı', encodeURIComponent('a"b_e2e')],
  ] as const;

  for (const [etiket, ad] of kotuAdlar) {
    test(`TC-N10.52 [N] ${etiket} ad reddedilir`, () => {
      const sonuc = engel(`postgresql://u:${SAHTE_PAROLA}@localhost:5433/${ad}`);
      expect(sonuc).toContain('küçük harf, rakam ve alt çizgi');
    });
  }

  test('TC-N10.52 [N] ad içinde herhangi bir % (geçerli kodlama dahil) reddedilir: decode farkı kapalı', () => {
    // %5Fe2e = "_e2e": çözülünce kalıba uyardı, ama pg ile WHATWG URL çözümü ayrışabileceği için
    // kapı kodlamayı hiç kabul etmez. Negatif örnekler: kodlanmış alt çizgi, çift kodlama, düz %.
    const hedefler = [
      'staj_yetkinlik%5Fe2e',
      'staj_yetkinlik_%65%32%65',
      'staj_yetkinlik%255Fe2e',
      'staj%_e2e',
    ];
    for (const ad of hedefler) {
      const sonuc = engel(`postgresql://u:${SAHTE_PAROLA}@localhost:5433/${ad}`);
      expect(sonuc, `kapı '${ad}' adını reddetmeli`).toContain('yüzde kodlaması');
    }
  });

  test('TC-N10.52 [N] geçersiz yüzde kodlaması (ham URIError değil) kapı hatası olur', () => {
    const sonuc = engel(`postgresql://u:${SAHTE_PAROLA}@localhost:5433/x%E0%A4%A_e2e`);
    expect(sonuc).toContain('yüzde kodlaması');
  });

  test('TC-N10.52 [P] küçük harf, rakam ve alt çizgili ad geçer', () => {
    expect(engel(`postgresql://u:${SAHTE_PAROLA}@localhost:5433/proje_2_e2e`)).toBeNull();
  });
});

test('TC-N10.53 [P] gerekçe metinleri bağlantı dizesi, parola veya ad içermez', () => {
  const kotuHedefler = [
    `postgresql://u:${SAHTE_PAROLA}@localhost:5433/staj_yetkinlik`,
    `postgresql://u:${SAHTE_PAROLA}@uzak.example.com:5433/x_e2e`,
    `${gecerli}?host=uzak.example.com`,
    `postgresql://u:${SAHTE_PAROLA}@localhost:5433/${encodeURIComponent('x"; DROP DATABASE y; --_e2e')}`,
  ];
  for (const hedef of kotuHedefler) {
    const sonuc = engel(hedef);
    expect(sonuc, 'kapı bu hedefi reddetmeli').not.toBeNull();
    expect(sonuc).not.toContain(SAHTE_PAROLA);
    expect(sonuc).not.toContain('postgresql://');
    expect(sonuc).not.toContain('DROP DATABASE');
  }
  // Çakışma gerekçesi de ad/parola içermez.
  const cakisma = engel(gecerli, { testDatabaseUrl: gecerli });
  expect(cakisma).not.toContain(SAHTE_PAROLA);
  expect(cakisma).not.toContain('staj_yetkinlik_e2e');
});
