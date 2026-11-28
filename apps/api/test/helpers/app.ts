// Supertest için uygulama fabrikası. Gerçek Express uygulaması, gerçek havuz (sözleşme 8.1).
import type { Pool } from 'pg';
import { createApp } from '../../src/app.js';

// Test için bcrypt maliyeti en düşük sınırdadır (10..14 aralığı, sözleşme 7.1); süreyi kısaltır.
export const TEST_BCRYPT_TURU = 10;
export const IZINLI_ORIGIN = 'http://localhost:5173';

export function createTestApp(havuz: Pool): ReturnType<typeof createApp> {
  return createApp({
    pool: havuz,
    corsOrigins: [IZINLI_ORIGIN],
    bcryptRounds: TEST_BCRYPT_TURU,
  });
}
