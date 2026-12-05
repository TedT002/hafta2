// #22 PR-1 — CSRF koruması (sözleşme 4.7): oturuma bağlı başlık token'ı + Origin denetimi.
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, IZINLI_ORIGIN } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import { oturumAc, oturumlu } from '../helpers/oturum.js';
import { firmaEkle } from '../setup/fixtures.js';

let havuz: Pool;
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

async function firmaVeOturum() {
  const firma = await firmaEkle(havuz);
  return { firma, oturum: await oturumAc(havuz, firma.kullaniciId) };
}

describe('CSRF token denetimi', () => {
  it('TC-22.40 [N] oturumlu yazma isteği token olmadan 403 CSRF_GECERSIZ alır (AK-07)', async () => {
    const { firma, oturum } = await firmaVeOturum();

    const yanit = await request(app)
      .post(`/api/v1/firmalar/${String(firma.firmaId)}/aktiflestir`)
      .set('Cookie', oturum.cerez)
      .expect(403);

    expect(hataGovdesi(yanit).hata).toEqual({
      kod: 'CSRF_GECERSIZ',
      mesaj: 'İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin',
      alanlar: {},
    });
  });

  it("TC-22.41 [N] yanlış token ve başka oturumun token'ı 403 alır; doğru token geçer", async () => {
    const { firma, oturum } = await firmaVeOturum();
    const baska = await oturumAc(havuz, firma.kullaniciId);
    const yol = `/api/v1/firmalar/${String(firma.firmaId)}/aktiflestir`;

    await request(app)
      .post(yol)
      .set('Cookie', oturum.cerez)
      .set('X-CSRF-Token', 'yanlis')
      .expect(403);
    await request(app)
      .post(yol)
      .set('Cookie', oturum.cerez)
      .set('X-CSRF-Token', baska.csrf)
      .expect(403);
    await oturumlu(app, oturum).post(yol).expect(200);
  });

  it.each([
    ['POST', '/api/v1/firmalar/1/aktiflestir'],
    ['DELETE', '/api/v1/firmalar/1'],
    ['PATCH', '/api/v1/firmalar/1'],
    ['POST', '/api/v1/basvurular/1/geri-cek'],
    ['POST', '/api/v1/oturum/cikis'],
    ['POST', '/api/v1/ogrenciler/1/yetkinlikler/onaya-gonder'],
  ])('TC-22.42 [N] gövdesiz/uç dahil %s %s token olmadan 403 alır', async (metot, yol) => {
    const { oturum } = await firmaVeOturum();
    const istek = request(app)[metot.toLowerCase() as 'post' | 'delete' | 'patch'](yol);

    const yanit = await istek.set('Cookie', oturum.cerez);

    expect(yanit.status).toBe(403);
    expect(hataGovdesi(yanit).hata.kod).toBe('CSRF_GECERSIZ');
  });

  it('TC-22.43 [P] GET isteği token gerektirmez; çerezsiz istek (betik) token olmadan çalışır', async () => {
    const { oturum } = await firmaVeOturum();

    await request(app).get('/api/v1/oturum/ben').set('Cookie', oturum.cerez).expect(200);
    // Çerezli ama token'sız GET: güvenli yöntem CSRF token'ı istemez.
    await request(app).get('/api/v1/sektorler').set('Cookie', oturum.cerez).expect(200);
    await request(app).post('/api/v1/firmalar').send({}).expect(422);
  });

  it('TC-22.44 [P] oturumsuz giriş token olmadan çalışır; bayat çerezle gelen giriş de token istemez', async () => {
    const { oturum } = await firmaVeOturum();

    await request(app)
      .post('/api/v1/oturum/giris')
      .send({ kullanici_adi: 'x', sifre: 'y' })
      .expect(401);
    await request(app)
      .post('/api/v1/oturum/giris')
      .set('Cookie', oturum.cerez)
      .send({ kullanici_adi: 'x', sifre: 'y' })
      .expect(401);
  });
});

describe('Origin denetimi', () => {
  it('TC-22.45 [N] yabancı Origin ile her yazma isteği 403 alır (giriş ve kayıt dahil, oturumsuz da)', async () => {
    for (const yol of ['/api/v1/oturum/giris', '/api/v1/firmalar', '/api/v1/ogrenciler']) {
      const yanit = await request(app).post(yol).set('Origin', 'http://kotu.example').send({});
      expect(yanit.status).toBe(403);
      expect(hataGovdesi(yanit).hata.kod).toBe('CSRF_GECERSIZ');
    }
  });

  it('TC-22.46 [N] "null" ve bozuk Origin reddedilir', async () => {
    await request(app).post('/api/v1/firmalar').set('Origin', 'null').send({}).expect(403);
    await request(app).post('/api/v1/firmalar').set('Origin', 'bozuk deger').send({}).expect(403);
  });

  it('TC-22.47 [P] CORS_ORIGIN listesindeki Origin ve Host ile aynı kökenli Origin geçer', async () => {
    await request(app).post('/api/v1/firmalar').set('Origin', IZINLI_ORIGIN).send({}).expect(422);
    await request(app)
      .post('/api/v1/firmalar')
      .set('Host', 'localhost:3000')
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(422);
    await request(app)
      .post('/api/v1/firmalar')
      .set('Host', 'localhost:3000')
      .set('Origin', 'http://localhost:9999')
      .send({})
      .expect(403);
  });

  it('TC-22.48 [P] güvenli yöntemler (GET) yabancı Origin ile engellenmez; Origin yoksa denetim atlanır', async () => {
    const { oturum } = await firmaVeOturum();
    await request(app)
      .get('/api/v1/sektorler')
      .set('Cookie', oturum.cerez)
      .set('Origin', 'http://kotu.example')
      .expect(200);
    await request(app).post('/api/v1/firmalar').send({}).expect(422);
  });
});

describe('Sec-Fetch-Site (giriş ucu)', () => {
  const giris = { kullanici_adi: 'x', sifre: 'y' };

  it('TC-22.49 [N] Origin yokken Sec-Fetch-Site: cross-site giriş 403 CSRF_GECERSIZ alır', async () => {
    const yanit = await request(app)
      .post('/api/v1/oturum/giris')
      .set('Sec-Fetch-Site', 'cross-site')
      .send(giris)
      .expect(403);
    expect(hataGovdesi(yanit).hata.kod).toBe('CSRF_GECERSIZ');
  });

  it('TC-22.49 [P] same-origin, same-site, none veya başlıksız giriş denemesi engellenmez', async () => {
    for (const deger of ['same-origin', 'same-site', 'none']) {
      await request(app)
        .post('/api/v1/oturum/giris')
        .set('Sec-Fetch-Site', deger)
        .send(giris)
        .expect(401);
    }
    await request(app).post('/api/v1/oturum/giris').send(giris).expect(401);
  });

  it('TC-22.49 [P] bu denetim yalnızca giriş ucuna uygulanır (kayıt ucu etkilenmez)', async () => {
    await request(app)
      .post('/api/v1/firmalar')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({})
      .expect(422);
  });

  // Express yol eşleştirmesi büyük/küçük harf ve sondaki '/' için duyarsızdır; tam eşleşmeli denetim
  // bu varyantlarla atlatılabiliyordu.
  it('TC-22.49 [N] giriş yolunun büyük/küçük harf ve sondaki "/" varyantları da cross-site reddini atlayamaz', async () => {
    for (const yol of [
      '/api/v1/Oturum/giris',
      '/api/v1/OTURUM/GIRIS',
      '/api/v1/oturum/giris/',
      '/api/v1/Oturum/giris/',
    ]) {
      const yanit = await request(app)
        .post(yol)
        .set('Sec-Fetch-Site', 'cross-site')
        .send(giris)
        .expect(403);
      expect(hataGovdesi(yanit).hata.kod).toBe('CSRF_GECERSIZ');
    }
  });

  it('TC-22.49 [P] varyant yollarda same-origin giriş denemesi normal akışa girer (401)', async () => {
    await request(app)
      .post('/api/v1/Oturum/giris/')
      .set('Sec-Fetch-Site', 'same-origin')
      .send(giris)
      .expect(401);
  });
});
