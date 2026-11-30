// Supertest için uygulama fabrikası. Gerçek Express uygulaması, gerçek havuz (sözleşme 8.1).
import type { Pool } from 'pg';
import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { kayitKatmaniylaSar } from './otomatik-hata-denetimi.js';

// Test için bcrypt maliyeti en düşük sınırdadır (10..14 aralığı, sözleşme 7.1); süreyi kısaltır.
export const TEST_BCRYPT_TURU = 10;
export const IZINLI_ORIGIN = 'http://localhost:5173';

// Dönen uygulama, hata yanıtlarını otomatik denetleyen bir katmanla sarılıdır
// (bkz. otomatik-hata-denetimi.ts): testler expectTemizHataYaniti'yi elle çağırmak zorunda değildir.
export function createTestApp(havuz: Pool): Express {
  return kayitKatmaniylaSar(
    createApp({
      pool: havuz,
      corsOrigins: [IZINLI_ORIGIN],
      bcryptRounds: TEST_BCRYPT_TURU,
    }),
  );
}
