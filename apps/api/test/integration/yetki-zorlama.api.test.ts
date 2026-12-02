// #22 PR-1 — Bayrak AÇIKKEN (yetkiZorlamasi: true) authorize() kimlik, İK-32 ve rol davranışı.
// Sahiplik (nesne düzeyi) bu PR'da yoktur; yalnızca rol kuralları sınanır.
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import {
  firmaOturumu,
  koordinatorOturumu,
  ogrenciOturumu,
  oturumlu,
  type TestOturumu,
} from '../helpers/oturum.js';
import { firmaEkle, koordinatorEkle, ogrenciEkle } from '../setup/fixtures.js';

let havuz: Pool;
let zorlamali: Express;
let zorlamasiz: Express;

beforeAll(() => {
  havuz = createTestPool();
  zorlamali = createTestApp(havuz, { yetkiZorlamasi: true });
  zorlamasiz = createTestApp(havuz);
});
beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});
afterAll(async () => {
  await havuz.end();
});

interface Roller {
  ogrenci: TestOturumu;
  firma: TestOturumu;
  koordinator: TestOturumu;
}

async function roller(): Promise<Roller> {
  const koordinatorId = await koordinatorEkle(havuz);
  const ogrenciId = await ogrenciEkle(havuz, { koordinatorId });
  const { firmaId } = await firmaEkle(havuz);
  return {
    ogrenci: await ogrenciOturumu(havuz, ogrenciId),
    firma: await firmaOturumu(havuz, firmaId),
    koordinator: await koordinatorOturumu(havuz, koordinatorId),
  };
}

describe('kimlik (401) ve varsayılan red', () => {
  it('TC-22.60 [N] oturumsuz istek korumalı uçta, biçim hatalı olsa da önce 401 alır', async () => {
    const liste = await request(zorlamali).get('/api/v1/firmalar').expect(401);
    const yazma = await request(zorlamali).post('/api/v1/yetkinlikler').send({}).expect(401);

    for (const yanit of [liste, yazma]) {
      expect(hataGovdesi(yanit).hata).toEqual({
        kod: 'KIMLIK_DOGRULANMADI',
        mesaj: 'Bu işlem için giriş yapmalısınız',
        alanlar: {},
      });
    }
  });

  it('TC-22.61 [P] HERKESE_ACIK uçlar oturumsuz çalışır: health, giriş, firma ve öğrenci kaydı', async () => {
    await request(zorlamali).get('/api/v1/health').expect(200);
    await request(zorlamali).post('/api/v1/oturum/giris').send({}).expect(422);
    await request(zorlamali).post('/api/v1/firmalar').send({}).expect(422);
    await request(zorlamali).post('/api/v1/ogrenciler').send({}).expect(422);
    await request(zorlamali).post('/api/v1/oturum/cikis').expect(204);
  });

  it('TC-22.62 [P] bayrak kapalıyken (varsayılan) çerezsiz istekler eskisi gibi çalışır', async () => {
    await request(zorlamasiz).get('/api/v1/firmalar').expect(200);
    await request(zorlamasiz).get('/api/v1/ogrenciler').expect(200);
  });
});

describe('rol kuralları (403 YETKISIZ)', () => {
  // Her satır: kural, uç, izinli roller. Gövde bilerek boş: rol denetimi doğrulamadan ÖNCE çalışır;
  // izinli rol 403 dışında bir sonuç (422/404/200) alır.
  const satirlar: [
    string,
    'get' | 'post' | 'delete',
    string,
    ('ogrenci' | 'firma' | 'koordinator')[],
  ][] = [
    ['OTURUM_GEREKLI', 'get', '/api/v1/sektorler', ['ogrenci', 'firma', 'koordinator']],
    ['KOORDINATOR', 'get', '/api/v1/ogrenciler', ['koordinator']],
    ['KOORDINATOR', 'post', '/api/v1/yetkinlikler', ['koordinator']],
    ['FIRMA_SAHIBI', 'post', '/api/v1/pozisyonlar', ['firma']],
    ['OGRENCI_KENDISI', 'post', '/api/v1/basvurular', ['ogrenci']],
    [
      'FIRMA_SAHIBI_VEYA_KOORDINATOR',
      'delete',
      '/api/v1/firmalar/999999',
      ['firma', 'koordinator'],
    ],
    [
      'OGRENCI_KENDISI_VEYA_KOORDINATORU',
      'get',
      '/api/v1/ogrenciler/999999/yetkinlikler',
      ['ogrenci', 'koordinator'],
    ],
    [
      'KOORDINATOR_KENDISI',
      'get',
      '/api/v1/koordinatorler/999999/bekleyen-onaylar',
      ['koordinator'],
    ],
    [
      'KOORDINATOR_BAGLI_OGRENCI',
      'post',
      '/api/v1/ogrenci-yetkinlikleri/999999/onayla',
      ['koordinator'],
    ],
  ];

  it.each(satirlar)(
    'TC-22.63 [N] %s: %s %s yalnızca izinli rollere açık',
    async (_kural, metot, yol, izinli) => {
      const r = await roller();
      for (const rol of ['ogrenci', 'firma', 'koordinator'] as const) {
        const yanit = await oturumlu(zorlamali, r[rol])[metot](yol).send({});
        if (izinli.includes(rol)) {
          expect(yanit.status, `${rol} izinli olmalı`).not.toBe(403);
        } else {
          expect(yanit.status, `${rol} reddedilmeli`).toBe(403);
          expect(hataGovdesi(yanit).hata).toEqual({
            kod: 'YETKISIZ',
            mesaj: 'Bu işlem için yetkiniz yok',
            alanlar: {},
          });
        }
      }
    },
  );
});

describe('İK-32: şifre değişimi zorunlu hesap', () => {
  async function bayrakliOturum(): Promise<TestOturumu> {
    const r = await roller();
    await query(havuz, 'UPDATE kullanici SET sifre_degistirilmeli = TRUE WHERE kullanici_id = $1', [
      r.koordinator.kullaniciId,
    ]);
    return r.koordinator;
  }

  it('TC-32.1 [N] ben, çıkış, şifre değiştir ve HERKESE_ACIK dışındaki her uç 403 SIFRE_DEGISTIRILMELI verir (AK-06)', async () => {
    const o = await bayrakliOturum();
    const istemci = oturumlu(zorlamali, o);

    for (const [metot, yol] of [
      ['get', '/api/v1/firmalar'],
      ['get', '/api/v1/sektorler'],
      ['get', '/api/v1/ogrenciler'],
      ['post', '/api/v1/yetkinlikler'],
      ['delete', '/api/v1/firmalar/1'],
    ] as const) {
      const yanit = await istemci[metot](yol).send({});
      expect(yanit.status, yol).toBe(403);
      expect(hataGovdesi(yanit).hata.kod).toBe('SIFRE_DEGISTIRILMELI');
    }

    await istemci.get('/api/v1/oturum/ben').expect(200);
    await request(zorlamali).get('/api/v1/health').expect(200);
    await istemci.post('/api/v1/oturum/cikis').expect(204);
  });

  it('TC-32.2 [P] şifre değiştirilince erişim açılır', async () => {
    const o = await bayrakliOturum();
    await query(havuz, 'UPDATE kullanici SET sifre_hash = $2 WHERE kullanici_id = $1', [
      o.kullaniciId,
      (await import('bcrypt')).default.hashSync('eski-sifre-12', 4),
    ]);

    const yanit = await oturumlu(zorlamali, o)
      .post('/api/v1/oturum/sifre-degistir')
      .send({
        mevcut_sifre: 'eski-sifre-12',
        yeni_sifre: 'yeni-sifre-34',
        yeni_sifre_tekrar: 'yeni-sifre-34',
      })
      .expect(200);

    const yeni: TestOturumu = {
      ...o,
      cerez: `oturum=${/oturum=([^;]+)/.exec((yanit.headers['set-cookie'] as unknown as string[])[0] ?? '')?.[1] ?? ''}`,
      csrf: (yanit.body as { csrf_token: string }).csrf_token,
    };
    await oturumlu(zorlamali, yeni).get('/api/v1/firmalar').expect(200);
  });
});
