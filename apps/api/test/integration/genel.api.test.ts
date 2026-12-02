// Uygulama geneli sözleşme davranışları (sözleşme 4.0, 5, 6.3; AK-15, AK-16, AK-18, AK-19, AK-21).
// Bu dosya tek bir kaynağa ait olmayan ortak kuralları denetler: biçim, gövde sınırı, sayfalama,
// yöntem/yol hataları ve hata yanıtlarının gizliliği.
import type { Express } from 'express';
import request from 'supertest';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import {
  koordinatorOturumu,
  oturumlu,
  type OturumluIstemci,
  type TestOturumu,
} from '../helpers/oturum.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { expectTemizHataYaniti, govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  firmaEkle,
  koordinatorEkle,
  ogrenciEkle,
  pozisyonEkle,
  sektorEkle,
  stajliBasvuruEkle,
} from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';

interface StajListesi {
  veri: { baslangic_tarihi: string; bitis_tarihi: string | null }[];
}

interface ListeGovdesi {
  veri: unknown[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

let havuz: pg.Pool;
let app: Express;
let koordinatorOturum: TestOturumu;
let koordinator: OturumluIstemci;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
  koordinator = oturumlu(app, () => koordinatorOturum);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  koordinatorOturum = await koordinatorOturumu(havuz, await koordinatorEkle(havuz));
});

afterAll(async () => {
  await havuz.end();
});

describe('bozuk ve desteklenmeyen gövde (AK-18)', () => {
  it('bozuk JSON gövdesi 400 GECERSIZ_ISTEK döner ve Türkçe mesaj içerir', async () => {
    const yanit = await request(app)
      .post('/api/v1/firmalar')
      .set('Content-Type', 'application/json')
      .send('{"kullanici_adi": ');

    expect(yanit.status).toBe(400);
    expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.genel.bozukJson);
    expectTemizHataYaniti(yanit);
  });

  it('JSON olmayan gövde (text/plain) 400 GECERSIZ_ISTEK döner', async () => {
    const yanit = await request(app)
      .post('/api/v1/firmalar')
      .set('Content-Type', 'text/plain')
      .send('kullanici_adi=ornek');

    expect(yanit.status).toBe(400);
    expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
  });

  it('JSON nesnesi olmayan gövde (düz metin JSON değeri) 400 döner', async () => {
    const yanit = await koordinator
      .patch('/api/v1/yetkinlikler/1')
      .set('Content-Type', 'application/json')
      .send('"merhaba"');

    expect(yanit.status).toBe(400);
  });

  it('100 KB üstü gövde 413 ICERIK_COK_BUYUK döner (PATCH dahil)', async () => {
    const buyukGovde = { ad: 'x'.repeat(110_000) };

    const kayit = await request(app).post('/api/v1/firmalar').send(buyukGovde);
    const guncelleme = await koordinator.patch('/api/v1/firmalar/1').send(buyukGovde);

    expect(kayit.status).toBe(413);
    expect(hataGovdesi(kayit).hata.kod).toBe('ICERIK_COK_BUYUK');
    expect(hataGovdesi(kayit).hata.mesaj).toBe(MESAJ.genel.icerikCokBuyuk);
    expect(guncelleme.status).toBe(413);
    expectTemizHataYaniti(kayit);
  });

  it('100 KB altındaki büyük gövde 413 almaz; yalnızca alan doğrulaması (422) uygulanır', async () => {
    const yanit = await request(app)
      .post('/api/v1/firmalar')
      .send({ ad: 'x'.repeat(50_000) });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('ad');
  });

  it('bilinmeyen gövde alanı 422 "Bu alan kabul edilmez" ile reddedilir', async () => {
    const yanit = await koordinator
      .post('/api/v1/yetkinlikler')
      .send({ ad: 'Redis', kategori_id: 1, bilinmeyen_alan: 'x' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ bilinmeyen_alan: MESAJ.alan.kabulEdilmez });
  });
});

describe('yol ve yöntem hataları (AK-19)', () => {
  it('tanımsız yol 404 YOL_BULUNAMADI döner ve Türkçe mesaj içerir', async () => {
    const yanit = await request(app).get('/api/v1/olmayan-kaynak');

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.kod).toBe('YOL_BULUNAMADI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.genel.yolBulunamadi);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({});
  });

  it('kök yol da tanımsızdır (404)', async () => {
    const yanit = await request(app).get('/');

    expect(yanit.status).toBe(404);
  });

  it.each([
    ['PUT', '/api/v1/firmalar', 'GET, POST'],
    ['DELETE', '/api/v1/firmalar', 'GET, POST'],
    ['PUT', '/api/v1/yetkinlikler/1', 'GET, PATCH, DELETE'],
    ['DELETE', '/api/v1/stajlar', 'GET, POST'],
    ['PUT', '/api/v1/stajlar/1', 'GET, PATCH'],
    ['DELETE', '/api/v1/sektorler', 'GET'],
    ['POST', '/api/v1/yetkinlik-kategorileri', 'GET'],
  ])('%s %s desteklenmez: 405 ve Allow: %s', async (metot, yol, izinli) => {
    const yanit = await request(app)[metot.toLowerCase() as 'put'](yol);

    expect(yanit.status).toBe(405);
    expect(yanit.headers.allow).toBe(izinli);
    expect(hataGovdesi(yanit).hata.kod).toBe('YONTEM_DESTEKLENMIYOR');
  });
});

describe('liste sayfalama sözleşmesi (AK-16)', () => {
  it('varsayılan sayfalama limit 20 ve offset 0 döner; boş listede toplam 0', async () => {
    const yanit = await koordinator.get('/api/v1/firmalar');

    expect(yanit.status).toBe(200);
    expect(yanit.body).toEqual({ veri: [], sayfalama: { limit: 20, offset: 0, toplam: 0 } });
  });

  it.each([
    ['/api/v1/firmalar?limit=101', 'limit'],
    ['/api/v1/firmalar?limit=0', 'limit'],
    ['/api/v1/firmalar?offset=-1', 'offset'],
    ['/api/v1/yetkinlikler?limit=101', 'limit'],
    ['/api/v1/stajlar?limit=101', 'limit'],
    ['/api/v1/stajlar?limit=abc', 'limit'],
  ])('%s → 422 ve alan %s', async (yol, alan) => {
    const yanit = await koordinator.get(yol);

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty(alan);
    expectTemizHataYaniti(yanit);
  });

  it('toplam, filtrelenmiş sayıdır (sayfa boyutundan bağımsız)', async () => {
    const sektor = await sektorEkle(havuz);
    for (let i = 0; i < 3; i += 1) {
      await firmaEkle(havuz, { sektorId: sektor, ad: `Firma ${String(i)} A.Ş.` });
    }

    const yanit = await koordinator.get('/api/v1/firmalar?limit=2&offset=0');

    expect(govdeOku<ListeGovdesi>(yanit).veri).toHaveLength(2);
    expect(govdeOku<ListeGovdesi>(yanit).sayfalama).toEqual({ limit: 2, offset: 0, toplam: 3 });
  });
});

describe('veri biçimi (AK-21)', () => {
  it('DATE alanları YYYY-MM-DD metni olarak döner (saat dilimi kayması yok)', async () => {
    const sektor = await sektorEkle(havuz);
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const koordinatorId = await koordinatorEkle(havuz);
    // Staj okuması öğrencinin koordinatörüyle yapılır (İK-27).
    koordinatorOturum = await koordinatorOturumu(havuz, koordinatorId);
    const ogrenciId = await ogrenciEkle(havuz, { koordinatorId });
    await stajliBasvuruEkle(havuz, {
      ogrenciId,
      pozisyonId: poz,
      baslangicTarihi: '2027-02-01',
      bitisTarihi: '2027-07-31',
    });

    const yanit = await koordinator.get('/api/v1/stajlar');

    expect(govdeOku<StajListesi>(yanit).veri[0]).toMatchObject({
      baslangic_tarihi: '2027-02-01',
      bitis_tarihi: '2027-07-31',
    });
  });

  it('COUNT sonuçları sayı olarak döner (bigint metni değil)', async () => {
    const yanit = await koordinator.get('/api/v1/firmalar');

    expect(typeof govdeOku<ListeGovdesi>(yanit).sayfalama.toplam).toBe('number');
  });
});

describe('hata yanıtları gizliliği (AK-15, NFR-08)', () => {
  it('tekrarlanan kayıt (409) yanıtında ham SQL, stack, constraint veya table alanı yoktur', async () => {
    const kayit = {
      kullanici_adi: 'gizlilik.testi',
      eposta: 'gizlilik@ornek.example',
      sifre: 'GucluSifre1',
      ad: 'Gizlilik A.Ş.',
    };
    await request(app).post('/api/v1/firmalar').send(kayit);

    const yanit = await request(app)
      .post('/api/v1/firmalar')
      .send({ ...kayit, kullanici_adi: 'baska.kullanici', eposta: 'baska@ornek.example' });

    expect(yanit.status).toBe(409);
    expectTemizHataYaniti(yanit);
    expect(JSON.stringify(yanit.body)).not.toContain('uq_firma_ad');
  });

  it('hata yanıtı yalnızca hata zarfını içerir (kod, mesaj, alanlar)', async () => {
    const yanit = await koordinator.get('/api/v1/stajlar/abc');

    expect(Object.keys(govdeOku<object>(yanit))).toEqual(['hata']);
    expect(Object.keys(hataGovdesi(yanit).hata).sort()).toEqual(['alanlar', 'kod', 'mesaj']);
    expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
  });
});

describe('Host başlığı izin listesi (DNS rebinding savunması)', () => {
  const SAGLIK = '/api/v1/saglik';

  it('supertest varsayılan Host başlığı (127.0.0.1:<port>) kabul edilir', async () => {
    const yanit = await koordinator.get('/api/v1/sektorler');
    expect(yanit.status).toBe(200);
  });

  it.each(['127.0.0.1:3000', 'localhost', 'localhost:5173', '[::1]:3000', 'LOCALHOST:3000'])(
    'Host: %s kabul edilir',
    async (host) => {
      const yanit = await koordinator.get('/api/v1/sektorler').set('Host', host);
      expect(yanit.status).toBe(200);
    },
  );

  it.each([
    'evil.example',
    'evil.example:3000',
    'localhost.evil.example',
    '127.0.0.1.evil.example',
    'localhost@evil.example',
    '127.0.0.1:abc',
    '0.0.0.0:3000',
  ])('Host: %s → 400 GECERSIZ_ISTEK', async (host) => {
    const yanit = await request(app).get('/api/v1/sektorler').set('Host', host);

    expect(yanit.status).toBe(400);
    expectTemizHataYaniti(yanit);
    expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.genel.gecersizHost);
    // İstek kimliği başlığı reddedilen istekte de bulunur (middleware requestId'den sonra).
    expect(yanit.headers['x-request-id']).toBeTruthy();
  });

  it('sağlık ucu da korunur', async () => {
    const yanit = await request(app).get(SAGLIK).set('Host', 'evil.example');
    expect(yanit.status).toBe(400);
  });
});
