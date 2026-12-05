// Express 5 router, çözülemeyen yüzde kodlamalı yol parametresinde (ör. %E0) status 400'lü bir URIError
// fırlatır ('expose' işareti yok). Bu istemci hatasıdır: 500 SUNUCU_HATASI ve error log OLMAMALI.
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../src/config/logger.js';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import { koordinatorOturumu, oturumlu } from '../helpers/oturum.js';
import { koordinatorEkle } from '../setup/fixtures.js';

let havuz: pg.Pool;
let app: Express;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
});
beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await havuz.end();
});

// Bozuk kodlamalı :id taşıyan, farklı modüllerden uçlar.
const UCLAR = [
  '/api/v1/basvurular/%E0',
  '/api/v1/pozisyonlar/%E0',
  '/api/v1/ogrenciler/%E0/yetkinlikler',
  '/api/v1/firmalar/%E0',
];

describe('Bozuk yüzde kodlamalı yol parametresi', () => {
  it('oturumlu istekte 400 GECERSIZ_ISTEK döner ve error log yazılmaz', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const istemci = oturumlu(app, await koordinatorOturumu(havuz, koordinatorId));
    const hata = vi.spyOn(logger, 'error');
    for (const yol of UCLAR) {
      const yanit = await istemci.get(yol).expect(400);
      expect(hataGovdesi(yanit).hata.kod, yol).toBe('GECERSIZ_ISTEK');
    }
    expect(hata).not.toHaveBeenCalled();
  });

  it('oturumsuz istekte 500 dönmez ve error log yazılmaz', async () => {
    const hata = vi.spyOn(logger, 'error');
    for (const yol of UCLAR) {
      const yanit = await request(app).get(yol);
      // Hata, rota çözümlemesinde (kimlik denetiminden ÖNCE) oluşur; bu yüzden 401 değil 400 beklenir.
      expect(yanit.status, yol).toBeLessThan(500);
      expect(hataGovdesi(yanit).hata.kod, yol).not.toBe('SUNUCU_HATASI');
    }
    expect(hata).not.toHaveBeenCalled();
  });
});
