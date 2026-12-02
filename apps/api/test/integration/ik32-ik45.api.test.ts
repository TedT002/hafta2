// #22 PR-3 — İK-32 ve İK-45 uçtan uca: gerçek giriş (HTTP), çerez ve CSRF token'ıyla iş uçlarında doğrulanır.
// Oturum satırı elle yazılmaz; her kullanıcı POST /oturum/giris ile oturum açar.
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import {
  kullaniciAdiOku,
  rastgeleSifre,
  setCookieDegeri,
  sifreAta,
  oturumlu,
} from '../helpers/oturum.js';
import { firmaEkle, koordinatorEkle, ogrenciEkle } from '../setup/fixtures.js';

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

interface Hesap {
  kullaniciId: number;
  kullaniciAdi: string;
  sifre: string;
}

async function hesapKur(kullaniciId: number): Promise<Hesap> {
  return {
    kullaniciId,
    kullaniciAdi: await kullaniciAdiOku(havuz, kullaniciId),
    sifre: await sifreAta(havuz, kullaniciId),
  };
}

// Gerçek giriş: çerezi Set-Cookie'den, CSRF token'ını gövdeden alır ve istemci döner.
async function girisYap(hesap: Hesap, sifre = hesap.sifre) {
  const yanit = await request(app)
    .post('/api/v1/oturum/giris')
    .send({ kullanici_adi: hesap.kullaniciAdi, sifre });
  if (yanit.status !== 200) return { yanit, istemci: null, cerez: '' };
  const token = setCookieDegeri(yanit.headers['set-cookie']);
  const csrf = (yanit.body as { csrf_token: string }).csrf_token;
  const oturum = {
    kullaniciId: hesap.kullaniciId,
    token: token ?? '',
    cerez: `oturum=${token ?? ''}`,
    csrf,
  };
  return { yanit, istemci: oturumlu(app, oturum), cerez: oturum.cerez };
}

describe('İK-32: şifre değişimi zorunlu hesap (uçtan uca)', () => {
  it('giriş → iş uçları 403 SIFRE_DEGISTIRILMELI → şifre değiştir → iş uçları açılır; eski çerez geçersiz', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenciId = await ogrenciEkle(havuz, { koordinatorId });
    const ogrenciKullanici = await havuz.query<{ kullanici_id: number }>(
      'SELECT kullanici_id FROM ogrenci WHERE ogrenci_id = $1',
      [ogrenciId],
    );
    const hesap = await hesapKur(ogrenciKullanici.rows[0]?.kullanici_id ?? 0);
    await query(havuz, 'UPDATE kullanici SET sifre_degistirilmeli = TRUE WHERE kullanici_id = $1', [
      hesap.kullaniciId,
    ]);

    const { yanit, istemci, cerez } = await girisYap(hesap);
    expect(yanit.status).toBe(200);
    expect((yanit.body as { sifre_degistirilmeli: boolean }).sifre_degistirilmeli).toBe(true);
    if (istemci === null) throw new Error('giriş başarısız');

    for (const yol of ['/api/v1/basvurular', '/api/v1/firmalar', '/api/v1/sektorler']) {
      const ret = await istemci.get(yol).expect(403);
      expect(hataGovdesi(ret).hata.kod).toBe('SIFRE_DEGISTIRILMELI');
    }
    await istemci.get('/api/v1/oturum/ben').expect(200);

    const yeniSifre = rastgeleSifre();
    const degisim = await istemci
      .post('/api/v1/oturum/sifre-degistir')
      .send({ mevcut_sifre: hesap.sifre, yeni_sifre: yeniSifre, yeni_sifre_tekrar: yeniSifre })
      .expect(200);
    const yeniToken = setCookieDegeri(degisim.headers['set-cookie']) ?? '';
    const yeni = oturumlu(app, {
      kullaniciId: hesap.kullaniciId,
      token: yeniToken,
      cerez: `oturum=${yeniToken}`,
      csrf: (degisim.body as { csrf_token: string }).csrf_token,
    });

    await yeni.get('/api/v1/basvurular').expect(200);
    await yeni.get('/api/v1/sektorler').expect(200);
    // Şifre değişimi tüm eski oturumları düşürür.
    await request(app).get('/api/v1/oturum/ben').set('Cookie', cerez).expect(401);
  });
});

describe('İK-45: pasifleşen hesap (uçtan uca)', () => {
  it('koordinatör firmayı pasifleştirir → firmanın açık oturumu bir sonraki iş isteğinde 401; giriş reddedilir; aktifleştirme eski çerezi geri getirmez; yeni giriş çalışır', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const koordinatorKullanici = await havuz.query<{ kullanici_id: number }>(
      'SELECT kullanici_id FROM koordinator WHERE koordinator_id = $1',
      [koordinatorId],
    );
    const koordinatorHesap = await hesapKur(koordinatorKullanici.rows[0]?.kullanici_id ?? 0);
    const firma = await firmaEkle(havuz);
    const firmaHesap = await hesapKur(firma.kullaniciId);

    const koordinator = (await girisYap(koordinatorHesap)).istemci;
    const ilkGiris = await girisYap(firmaHesap);
    if (koordinator === null || ilkGiris.istemci === null) throw new Error('giriş başarısız');
    const govde = { baslik: 'Backend', pozisyon_turu: 'staj', calisma_sekli: 'uzaktan' };
    await ilkGiris.istemci.post('/api/v1/pozisyonlar').send(govde).expect(201);

    const pasif = await koordinator.delete(`/api/v1/firmalar/${String(firma.firmaId)}`).expect(200);
    expect((pasif.body as { firma: { aktif_mi: boolean } }).firma.aktif_mi).toBe(false);

    // Açık oturum bir sonraki istekte düşer; iş yapılamaz.
    const ret = await ilkGiris.istemci
      .post('/api/v1/pozisyonlar')
      .send({ ...govde, baslik: 'Yeni' })
      .expect(401);
    expect(hataGovdesi(ret).hata.kod).toBe('KIMLIK_DOGRULANMADI');
    // Pasif hesapla giriş: genel hata (hesap durumu sızmaz).
    const reddedilen = await girisYap(firmaHesap);
    expect(reddedilen.yanit.status).toBe(401);
    expect(hataGovdesi(reddedilen.yanit).hata.kod).toBe('GIRIS_BASARISIZ');

    await koordinator.post(`/api/v1/firmalar/${String(firma.firmaId)}/aktiflestir`).expect(200);
    await request(app).get('/api/v1/oturum/ben').set('Cookie', ilkGiris.cerez).expect(401);

    const yeniGiris = await girisYap(firmaHesap);
    expect(yeniGiris.yanit.status).toBe(200);
    await yeniGiris.istemci
      ?.post('/api/v1/pozisyonlar')
      .send({ ...govde, baslik: 'Aktif sonrası' })
      .expect(201);
  });
});
