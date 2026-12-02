// lock_timeout ve 55P03 → 409 eşlemesi (uçtan uca, gerçek PostgreSQL).
import type { Express } from 'express';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadTestConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { MESAJ } from '../../src/errors/messages.js';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import { koordinatorOturumu, oturumlu } from '../helpers/oturum.js';
import { firmaEkle, koordinatorEkle } from '../setup/fixtures.js';

let havuz: pg.Pool;
// Kısa lock_timeout'lu ayrı havuz: testi hızlı tutar (varsayılan 5 sn beklenmez).
let kisaHavuz: pg.Pool;
let app: Express;

beforeAll(() => {
  havuz = createTestPool();
  kisaHavuz = createPool(loadTestConfig().testDatabaseUrl, 300);
  app = createTestApp(kisaHavuz);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await kisaHavuz.end();
  await havuz.end();
});

describe('lock_timeout', () => {
  it('havuz bağlantıları varsayılan olarak 5 sn, verilen değerle ise o değerle açılır', async () => {
    const varsayilan = await havuz.query<{ lock_timeout: string }>('SHOW lock_timeout');
    const kisa = await kisaHavuz.query<{ lock_timeout: string }>('SHOW lock_timeout');

    expect(varsayilan.rows[0]?.lock_timeout).toBe('5s');
    expect(kisa.rows[0]?.lock_timeout).toBe('300ms');
  });

  // Açık zaman aşımı: kilit beklemesi yolunda vitest'in 5 sn'lik varsayılanı yanıltıcı mesaj üretmesin.
  it('başka oturumun tuttuğu satır kilidi aşılırsa PATCH 409 ESZAMANLI_ISLEM döner (500 değil)', async () => {
    const firma = await firmaEkle(havuz);
    const koordinator = oturumlu(
      app,
      await koordinatorOturumu(havuz, await koordinatorEkle(havuz)),
    );
    const kilitci = new pg.Client({ connectionString: loadTestConfig().testDatabaseUrl });
    await kilitci.connect();
    try {
      await kilitci.query('BEGIN');
      await kilitci.query('SELECT 1 FROM firma WHERE firma_id = $1 FOR UPDATE', [firma.firmaId]);

      const yanit = await koordinator
        .patch(`/api/v1/firmalar/${String(firma.firmaId)}`)
        .send({ sehir: 'İzmir' });

      expect(yanit.status).toBe(409);
      expect(hataGovdesi(yanit).hata.kod).toBe('ESZAMANLI_ISLEM');
      expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.genel.kilitZamanAsimi);
    } finally {
      await kilitci.query('ROLLBACK');
      await kilitci.end();
    }

    // Kilit bırakıldıktan sonra aynı istek başarılı olur: havuz bozulmadı.
    const tekrar = await koordinator
      .patch(`/api/v1/firmalar/${String(firma.firmaId)}`)
      .send({ sehir: 'İzmir' });
    expect(tekrar.status).toBe(200);
  }, 15_000);
});
