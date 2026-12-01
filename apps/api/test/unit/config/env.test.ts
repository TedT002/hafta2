// Ortam değişkeni doğrulaması (sözleşme 7.1, AK-22). Fonksiyonlar saf olduğu için
// process.env'e dokunulmaz; her test kendi ortam nesnesini verir.
import { describe, expect, it } from 'vitest';
import {
  EN_FAZLA_KILIT_ZAMAN_ASIMI_MS,
  STATEMENT_TIMEOUT_MS,
} from '../../../src/config/zaman-asimlari.js';
import { KonfigurasyonHatasi, loadConfig, loadTestConfig } from '../../../src/config/env.js';

const GECERLI_URL = 'postgresql://staj_admin:gizli-parola@localhost:5432/staj_yetkinlik';

describe('loadConfig (uygulama ortam değişkenleri)', () => {
  it('yalnızca DATABASE_URL verildiğinde varsayılanları uygular', () => {
    const ayar = loadConfig({ DATABASE_URL: GECERLI_URL });

    expect(ayar.databaseUrl).toBe(GECERLI_URL);
    expect(ayar.port).toBe(3000);
    expect(ayar.nodeEnv).toBe('development');
    expect(ayar.corsOrigins).toEqual([]);
    expect(ayar.bcryptRounds).toBe(12);
    expect(ayar.logLevel).toBe('info');
    expect(ayar.lockTimeoutMs).toBe(5000);
    expect(ayar.izinliHostlar).toEqual(['localhost', '127.0.0.1', '[::1]']);
  });

  it('IZINLI_HOSTLAR listeyi değiştirir; port içeren veya boş değer reddedilir', () => {
    const ayar = loadConfig({ DATABASE_URL: GECERLI_URL, IZINLI_HOSTLAR: 'Localhost, api.yerel' });
    expect(ayar.izinliHostlar).toEqual(['localhost', 'api.yerel']);
    for (const kotu of ['localhost:3000', '', 'a/b']) {
      expect(() => loadConfig({ DATABASE_URL: GECERLI_URL, IZINLI_HOSTLAR: kotu })).toThrow(
        KonfigurasyonHatasi,
      );
    }
  });

  it("LOCK_TIMEOUT_MS üst sınırı statement_timeout'tan küçüktür: 9999 kabul, 10000 reddedilir", () => {
    expect(EN_FAZLA_KILIT_ZAMAN_ASIMI_MS).toBeLessThan(STATEMENT_TIMEOUT_MS);
    expect(loadConfig({ DATABASE_URL: GECERLI_URL, LOCK_TIMEOUT_MS: '9999' }).lockTimeoutMs).toBe(
      9999,
    );
  });

  it('LOCK_TIMEOUT_MS verilirse sayıya çevrilir', () => {
    expect(loadConfig({ DATABASE_URL: GECERLI_URL, LOCK_TIMEOUT_MS: '2500' }).lockTimeoutMs).toBe(
      2500,
    );
  });

  it.each(['0', '99', '10000', '60000', 'abc', '-5', '1.5'])(
    'geçersiz LOCK_TIMEOUT_MS (%s) reddedilir',
    (deger) => {
      const hata = konfigHatasi(() =>
        loadConfig({ DATABASE_URL: GECERLI_URL, LOCK_TIMEOUT_MS: deger }),
      );

      expect(hata.anahtarlar).toContain('LOCK_TIMEOUT_MS');
    },
  );

  it('DATABASE_URL eksikken KonfigurasyonHatasi fırlatır ve anahtarı listeler', () => {
    const hata = konfigHatasi(() => loadConfig({}));

    expect(hata).toBeInstanceOf(KonfigurasyonHatasi);
    expect(hata.anahtarlar).toContain('DATABASE_URL');
  });

  it('postgresql:// dışında bir DATABASE_URL reddedilir', () => {
    const hata = konfigHatasi(() => loadConfig({ DATABASE_URL: 'mysql://localhost/x' }));

    expect(hata.anahtarlar).toContain('DATABASE_URL');
  });

  it.each([
    ['0', 'alt sınır dışı'],
    ['65536', 'üst sınır dışı'],
    ['abc', 'sayı değil'],
  ])('geçersiz PORT (%s, %s) reddedilir', (port) => {
    const hata = konfigHatasi(() => loadConfig({ DATABASE_URL: GECERLI_URL, PORT: port }));

    expect(hata.anahtarlar).toContain('PORT');
  });

  it('hata mesajı değer yazmaz: parola ve geçersiz değer mesajda bulunmaz', () => {
    const gizliUrl = 'http://kullanici:COK-GIZLI-PAROLA@sunucu/veritabani';
    const hata = konfigHatasi(() => loadConfig({ DATABASE_URL: gizliUrl, PORT: 'COK-GIZLI-PORT' }));

    expect(hata).toBeInstanceOf(KonfigurasyonHatasi);
    expect(hata.message).toContain('DATABASE_URL');
    expect(hata.message).not.toContain('COK-GIZLI-PAROLA');
    expect(hata.message).not.toContain('COK-GIZLI-PORT');
  });

  it('BCRYPT_ROUNDS 10..14 aralığının dışındaysa reddedilir', () => {
    const dusuk = konfigHatasi(() => loadConfig({ DATABASE_URL: GECERLI_URL, BCRYPT_ROUNDS: '9' }));
    const yuksek = konfigHatasi(() =>
      loadConfig({ DATABASE_URL: GECERLI_URL, BCRYPT_ROUNDS: '15' }),
    );

    expect(dusuk.anahtarlar).toContain('BCRYPT_ROUNDS');
    expect(yuksek.anahtarlar).toContain('BCRYPT_ROUNDS');
  });

  it('CORS_ORIGIN virgülle ayrılmış tam origin listesini kabul eder', () => {
    const ayar = loadConfig({
      DATABASE_URL: GECERLI_URL,
      CORS_ORIGIN: 'http://localhost:5173, https://ornek.example',
    });

    expect(ayar.corsOrigins).toEqual(['http://localhost:5173', 'https://ornek.example']);
  });

  it('CORS_ORIGIN yol içeren veya sondaki eğik çizgili değeri reddeder', () => {
    const hata = konfigHatasi(() =>
      loadConfig({ DATABASE_URL: GECERLI_URL, CORS_ORIGIN: 'https://ornek.example/' }),
    );

    expect(hata.anahtarlar).toContain('CORS_ORIGIN');
  });
});

describe('loadTestConfig (TEST_DATABASE_URL güvenlik kapısı, sözleşme 8.4)', () => {
  it('_test ile biten veri tabanı adını kabul eder', () => {
    const ayar = loadTestConfig({
      TEST_DATABASE_URL: 'postgresql://staj_admin:p@localhost:55435/staj_yetkinlik_test',
    });

    expect(ayar.testDatabaseUrl).toContain('/staj_yetkinlik_test');
  });

  it('_test ile bitmeyen veri tabanı adını reddeder (geliştirme veri tabanı korunur)', () => {
    const hata = konfigHatasi(() =>
      loadTestConfig({
        TEST_DATABASE_URL: 'postgresql://staj_admin:p@localhost:55435/staj_yetkinlik',
      }),
    );

    expect(hata).toBeInstanceOf(KonfigurasyonHatasi);
    expect(hata.anahtarlar).toContain('TEST_DATABASE_URL');
  });

  it('TEST_DATABASE_URL eksikken hata verir', () => {
    const hata = konfigHatasi(() => loadTestConfig({}));

    expect(hata.anahtarlar).toContain('TEST_DATABASE_URL');
  });

  it('reddedilen değerde parola mesajda yer almaz', () => {
    const hata = konfigHatasi(() =>
      loadTestConfig({
        TEST_DATABASE_URL: 'postgresql://staj_admin:TEST-GIZLI-PAROLA@localhost/canli',
      }),
    );

    expect(hata.message).not.toContain('TEST-GIZLI-PAROLA');
  });
});

// Hata fırlatmayan bir çağrı için test başarısız olmalı; yakalama yardımcısı bunu açıkça işaretler.
function konfigHatasi(calistir: () => unknown): KonfigurasyonHatasi {
  try {
    calistir();
  } catch (hata) {
    if (hata instanceof KonfigurasyonHatasi) return hata;
    throw hata;
  }
  throw new Error('Beklenen KonfigurasyonHatasi fırlatılmadı');
}
