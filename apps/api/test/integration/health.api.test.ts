// Sağlık ucu ve uygulama başlıkları (sözleşme 4.4, 6.5, 6.7, AK-20). Gerçek PostgreSQL kullanır.
import type { Express } from 'express';
import request from 'supertest';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, IZINLI_ORIGIN } from '../helpers/app.js';
import { hataGovdesi } from '../helpers/http.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';

let havuz: pg.Pool;
let app: Express;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

describe('GET /api/v1/health', () => {
  it('veri tabanı erişilebilirken 200 ve ok durumu döner', async () => {
    const yanit = await request(app).get('/api/v1/health');

    expect(yanit.status).toBe(200);
    expect(yanit.body).toEqual({ durum: 'ok', veritabani: 'ok' });
  });

  it('veri tabanına erişilemediğinde 503 döner ve hata ayrıntısı yazmaz', async () => {
    // Kapalı bir bağlantı noktası: SELECT 1 bağlantı hatasıyla başarısız olur.
    const kapaliHavuz = new pg.Pool({
      connectionString: 'postgresql://kullanici@127.0.0.1:1/yok_test',
      connectionTimeoutMillis: 1000,
    });
    try {
      const yanit = await request(createTestApp(kapaliHavuz)).get('/api/v1/health');

      expect(yanit.status).toBe(503);
      expect(yanit.body).toEqual({ durum: 'hata', veritabani: 'erisilemiyor' });
      expect(JSON.stringify(yanit.body)).not.toMatch(/ECONNREFUSED|127\.0\.0\.1|yok_test/);
    } finally {
      await kapaliHavuz.end();
    }
  });

  it('desteklenmeyen yöntem (POST) 405 ve Allow: GET döner', async () => {
    const yanit = await request(app).post('/api/v1/health');

    expect(yanit.status).toBe(405);
    expect(yanit.headers.allow).toBe('GET');
    expect(hataGovdesi(yanit).hata.kod).toBe('YONTEM_DESTEKLENMIYOR');
  });
});

describe('uygulama başlıkları (sözleşme 6.5, 6.7)', () => {
  it('sunucu her istek için kendi UUID kimliğini üretir; istemcinin gönderdiği değer yansıtılmaz', async () => {
    const yanit = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'istemci-kimligi-001');

    expect(yanit.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(yanit.headers['x-request-id']).not.toBe('istemci-kimligi-001');
  });

  it('X-Powered-By başlığı yoktur ve helmet güvenlik başlıkları uygulanır', async () => {
    const yanit = await request(app).get('/api/v1/health');

    expect(yanit.headers['x-powered-by']).toBeUndefined();
    expect(yanit.headers['x-content-type-options']).toBe('nosniff');
  });

  it('izinli origin için CORS başlığı üretilir; kimlik bilgisi kapalıdır', async () => {
    const yanit = await request(app).get('/api/v1/health').set('Origin', IZINLI_ORIGIN);

    expect(yanit.headers['access-control-allow-origin']).toBe(IZINLI_ORIGIN);
    expect(yanit.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('izinsiz origin için CORS başlığı üretilmez', async () => {
    const yanit = await request(app).get('/api/v1/health').set('Origin', 'https://kotu.example');

    expect(yanit.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('CORS ön uçuş isteği PATCH metodunu izinli listede gösterir', async () => {
    const yanit = await request(app)
      .options('/api/v1/firmalar/1')
      .set('Origin', IZINLI_ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH');

    expect(yanit.headers['access-control-allow-methods']).toContain('PATCH');
  });
});
