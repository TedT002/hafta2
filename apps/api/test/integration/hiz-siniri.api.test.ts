// #22 PR-1 — Hız sınırı (sözleşme 4.8): giriş/IP, kayıt/IP (iki uç ortak kova), şifre/kullanıcı.
import bcrypt from 'bcrypt';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import { ogrenciOturumu, oturumAc, oturumlu } from '../helpers/oturum.js';
import { firmaEkle, koordinatorEkle, ogrenciEkle, sektorEkle } from '../setup/fixtures.js';

let havuz: Pool;
beforeAll(() => {
  havuz = createTestPool();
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

const PENCERE = 15 * 60 * 1000;

function saatliUygulama(adet: {
  giris?: number;
  girisKullanici?: number;
  kayit?: number;
  sifre?: number;
  rapor?: number;
}) {
  const durum = { t: Date.UTC(2026, 11, 2, 12, 0, 0) };
  const app = createTestApp(havuz, {
    hizSinirlari: {
      giris: { adet: adet.giris ?? 1000, pencereMs: PENCERE },
      girisKullanici: { adet: adet.girisKullanici ?? 1000, pencereMs: PENCERE },
      kayit: { adet: adet.kayit ?? 1000, pencereMs: 60 * 60 * 1000 },
      sifre: { adet: adet.sifre ?? 1000, pencereMs: PENCERE },
      rapor: { adet: adet.rapor ?? 1000, pencereMs: 60 * 1000 },
    },
    saat: () => new Date(durum.t),
  });
  return { app, durum };
}

describe('giriş kovası', () => {
  it('TC-22.50 [N] sınır aşılınca 429 COK_FAZLA_ISTEK + Retry-After; bcrypt çalışmaz; pencere dolunca açılır (AK-08)', async () => {
    const { app, durum } = saatliUygulama({ giris: 3 });
    const gonder = () =>
      request(app).post('/api/v1/oturum/giris').send({ kullanici_adi: 'x', sifre: 'y' });
    for (let i = 0; i < 3; i++) await gonder().expect(401);
    const karsilastir = vi.spyOn(bcrypt, 'compare');

    const yanit = await gonder().expect(429);

    expect(hataGovdesi(yanit).hata).toEqual({
      kod: 'COK_FAZLA_ISTEK',
      mesaj: 'Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin',
      alanlar: {},
    });
    expect(yanit.headers['retry-after']).toBe('900');
    expect(karsilastir).not.toHaveBeenCalled();

    durum.t += 5 * 60 * 1000;
    const ara = await gonder().expect(429);
    expect(ara.headers['retry-after']).toBe('600');

    durum.t += PENCERE;
    await gonder().expect(401);
  });

  it('TC-22.51 [N] biçim hatalı (422) istekler de sayılır; sınır doğrulamadan önce çalışır', async () => {
    const { app } = saatliUygulama({ giris: 2 });
    await request(app).post('/api/v1/oturum/giris').send({}).expect(422);
    await request(app).post('/api/v1/oturum/giris').send({}).expect(422);
    await request(app).post('/api/v1/oturum/giris').send({}).expect(429);
  });
});

describe('giriş kullanıcı adı kovası', () => {
  it('TC-22.56 [N] aynı kullanıcı adına 5 deneme sonrası 429 (büyük/küçük harf aynı); bcrypt çalışmaz; başka ad etkilenmez', async () => {
    const { app, durum } = saatliUygulama({ girisKullanici: 5 });
    const gonder = (ad: string) =>
      request(app).post('/api/v1/oturum/giris').send({ kullanici_adi: ad, sifre: 'y' });
    for (let i = 0; i < 5; i++) await gonder(i % 2 === 0 ? 'Hedef' : 'hedef').expect(401);
    const karsilastir = vi.spyOn(bcrypt, 'compare');

    const yanit = await gonder('HEDEF').expect(429);

    expect(hataGovdesi(yanit).hata.kod).toBe('COK_FAZLA_ISTEK');
    expect(yanit.headers['retry-after']).toBe('900');
    expect(karsilastir).not.toHaveBeenCalled();
    await gonder('baska').expect(401);

    durum.t += PENCERE;
    await gonder('hedef').expect(401);
  });

  it('TC-22.57 [P] kullanıcı adı yok veya metin değilse bu kova uygulanmaz (422 verir)', async () => {
    const { app } = saatliUygulama({ girisKullanici: 1 });
    await request(app).post('/api/v1/oturum/giris').send({}).expect(422);
    await request(app)
      .post('/api/v1/oturum/giris')
      .send({ kullanici_adi: 5, sifre: 'y' })
      .expect(422);
    await request(app).post('/api/v1/oturum/giris').send({}).expect(422);
  });
});

describe('kayıt kovası', () => {
  it('TC-22.52 [N] POST /firmalar ve POST /ogrenciler ORTAK kovayı paylaşır', async () => {
    const { app, durum } = saatliUygulama({ kayit: 2 });
    await request(app).post('/api/v1/firmalar').send({}).expect(422);
    await request(app).post('/api/v1/ogrenciler').send({}).expect(422);

    const f = await request(app).post('/api/v1/firmalar').send({}).expect(429);
    await request(app).post('/api/v1/ogrenciler').send({}).expect(429);
    expect(f.headers['retry-after']).toBe('3600');

    durum.t += 60 * 60 * 1000;
    await request(app).post('/api/v1/firmalar').send({}).expect(422);
  });

  it('TC-22.53 [P] kayıt kovası okuma uçlarını ve giriş kovasını etkilemez', async () => {
    const { app } = saatliUygulama({ kayit: 1 });
    await request(app).post('/api/v1/firmalar').send({}).expect(422);
    await request(app).post('/api/v1/firmalar').send({}).expect(429);

    const okuyucu = await oturumAc(havuz, (await firmaEkle(havuz)).kullaniciId);
    await request(app).get('/api/v1/firmalar').set('Cookie', okuyucu.cerez).expect(200);
    await request(app)
      .post('/api/v1/oturum/giris')
      .send({ kullanici_adi: 'x', sifre: 'y' })
      .expect(401);
  });
});

describe('şifre değiştirme kovası', () => {
  it('TC-22.54 [N] kullanıcı başına sayılır: A sınıra takılır, B etkilenmez', async () => {
    const { app } = saatliUygulama({ sifre: 2 });
    const a = await oturumAc(havuz, (await firmaEkle(havuz)).kullaniciId);
    const b = await oturumAc(havuz, (await firmaEkle(havuz)).kullaniciId);
    const govde = {
      mevcut_sifre: 'yanlis-sifre',
      yeni_sifre: 'yeni-sifre-1',
      yeni_sifre_tekrar: 'yeni-sifre-1',
    };

    await oturumlu(app, a).post('/api/v1/oturum/sifre-degistir').send(govde).expect(422);
    await oturumlu(app, a).post('/api/v1/oturum/sifre-degistir').send(govde).expect(422);
    const yanit = await oturumlu(app, a)
      .post('/api/v1/oturum/sifre-degistir')
      .send(govde)
      .expect(429);

    expect(yanit.headers['retry-after']).toBe('900');
    await oturumlu(app, b).post('/api/v1/oturum/sifre-degistir').send(govde).expect(422);
  });

  it('TC-22.55 [N] oturumsuz istek şifre kovasına girmez; 401 alır', async () => {
    const { app } = saatliUygulama({ sifre: 1 });
    await request(app).post('/api/v1/oturum/sifre-degistir').send({}).expect(401);
    await request(app).post('/api/v1/oturum/sifre-degistir').send({}).expect(401);
  });
});

describe('rapor kovası (kullanıcı başına, authorize sonrası)', () => {
  const RAPOR = '/api/v1/raporlar/en-cok-talep-edilen-yetkinlikler';

  it('TC-22.56 [N] sınır aşılınca 429 + Retry-After; diğer kullanıcı etkilenmez; pencere dolunca açılır', async () => {
    const { app, durum } = saatliUygulama({ rapor: 2 });
    const a = await oturumAc(havuz, (await firmaEkle(havuz)).kullaniciId);
    const b = await oturumAc(havuz, (await firmaEkle(havuz)).kullaniciId);

    await oturumlu(app, a).get(RAPOR).expect(200);
    await oturumlu(app, a).get(RAPOR).expect(200);
    const yanit = await oturumlu(app, a).get(RAPOR).expect(429);

    expect(hataGovdesi(yanit).hata.kod).toBe('COK_FAZLA_ISTEK');
    expect(yanit.headers['retry-after']).toBe('60');
    await oturumlu(app, b).get(RAPOR).expect(200);

    durum.t += 61 * 1000;
    await oturumlu(app, a).get(RAPOR).expect(200);
  });

  it('TC-22.57 [N] kova rapor + karşılaştırma + beklenti uçları arasında ortaktır', async () => {
    const { app } = saatliUygulama({ rapor: 2 });
    const sektorId = await sektorEkle(havuz);
    const ogrenciId = await ogrenciEkle(havuz, { koordinatorId: await koordinatorEkle(havuz) });
    const oturum = await ogrenciOturumu(havuz, ogrenciId);
    // İlk iki istek sınıra TAKILMAZ (429 değil); asıl iddia üçüncünün 429 olması.
    const kotaDisi = (yanit: { status: number }): void => {
      expect(yanit.status).not.toBe(429);
    };

    await oturumlu(app, oturum)
      .get(`/api/v1/sektorler/${String(sektorId)}/beklenti`)
      .expect(kotaDisi);
    await oturumlu(app, oturum)
      .get(`/api/v1/ogrenciler/${String(ogrenciId)}/sektorler/${String(sektorId)}/karsilastirma`)
      .expect(kotaDisi);
    await oturumlu(app, oturum).get(RAPOR).expect(429);
  });

  it('TC-22.58 [N] oturumsuz istek rapor kovasına girmez; 401 alır', async () => {
    const { app } = saatliUygulama({ rapor: 1 });
    await request(app).get(RAPOR).expect(401);
    await request(app).get(RAPOR).expect(401);
  });
});
