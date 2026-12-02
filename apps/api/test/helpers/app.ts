// Supertest için uygulama fabrikası. Gerçek Express uygulaması, gerçek havuz (sözleşme 8.1).
import type { Pool } from 'pg';
import type { Express } from 'express';
import { createApp, type AppBagimliliklari } from '../../src/app.js';
import { kayitKatmaniylaSar } from './otomatik-hata-denetimi.js';

// Test için bcrypt maliyeti en düşük sınırdadır (10..14 aralığı, sözleşme 7.1); süreyi kısaltır.
export const TEST_BCRYPT_TURU = 10;
export const IZINLI_ORIGIN = 'http://localhost:5173';

// Dönen uygulama, hata yanıtlarını otomatik denetleyen bir katmanla sarılıdır
// (bkz. otomatik-hata-denetimi.ts): testler expectTemizHataYaniti'yi elle çağırmak zorunda değildir.
// Hız sınırı testlerin dışında pratikte devre dışıdır: bir test dosyası aynı IP'den yüzlerce kayıt/giriş yapar.
const YUKSEK_KOVA = { adet: 1_000_000, pencereMs: 60 * 60 * 1000 };

// seçenek: oturum, CSRF, hız sınırı ve yetki zorlaması testleri varsayılanları ezer.
export type TestAppSecenekleri = Partial<
  Pick<
    AppBagimliliklari,
    | 'hizSinirlari'
    | 'demoHesapKorumasi'
    | 'guvenliCerez'
    | 'saat'
    | 'yetkiZorlamasi'
    | 'corsOrigins'
  >
>;

export function createTestApp(havuz: Pool, secenek: TestAppSecenekleri = {}): Express {
  return kayitKatmaniylaSar(
    createApp({
      pool: havuz,
      corsOrigins: [IZINLI_ORIGIN],
      bcryptRounds: TEST_BCRYPT_TURU,
      hizSinirlari: {
        giris: YUKSEK_KOVA,
        girisKullanici: YUKSEK_KOVA,
        kayit: YUKSEK_KOVA,
        sifre: YUKSEK_KOVA,
      },
      ...secenek,
    }),
  );
}
