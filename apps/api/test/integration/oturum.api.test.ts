// #22 PR-1 — Oturum uçları (docs/api/kimlik-ve-yetki-api.md 5): giriş, çıkış, ben, şifre değiştirme;
// süre politikası, oturum sınırı, İK-32 ve İK-45 akışları. Gerçek Express uygulaması + gerçek veri tabanı.
import { createHash } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { query } from '../../src/db/query.js';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import {
  kullaniciAdiOku,
  oturumAc,
  oturumlu,
  rastgeleSifre,
  setCookieDegeri,
  sifreAta,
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

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await havuz.end();
});

const GIRIS = '/api/v1/oturum/giris';
const CIKIS = '/api/v1/oturum/cikis';
const BEN = '/api/v1/oturum/ben';
const SIFRE = '/api/v1/oturum/sifre-degistir';

interface GirisHesabi {
  kullaniciId: number;
  kullaniciAdi: string;
  sifre: string;
  firmaId: number;
}

// Gerçek bcrypt özetli firma hesabı (fixture hesapları sahte özet taşır, giriş yapamaz).
async function girisHesabi(): Promise<GirisHesabi> {
  const firma = await firmaEkle(havuz);
  const sifre = await sifreAta(havuz, firma.kullaniciId);
  return {
    kullaniciId: firma.kullaniciId,
    kullaniciAdi: await kullaniciAdiOku(havuz, firma.kullaniciId),
    sifre,
    firmaId: firma.firmaId,
  };
}

function girisYap(hesap: { kullaniciAdi: string; sifre: string }, uygulama: Express = app) {
  return request(uygulama)
    .post(GIRIS)
    .send({ kullanici_adi: hesap.kullaniciAdi, sifre: hesap.sifre });
}

async function oturumSayisi(kullaniciId: number): Promise<number> {
  const satirlar = await query<{ n: number }>(
    havuz,
    'SELECT count(*)::int AS n FROM oturum WHERE kullanici_id = $1',
    [kullaniciId],
  );
  return satirlar[0]?.n ?? 0;
}

describe('POST /oturum/giris', () => {
  it('TC-22.1 [P] doğru bilgilerle 200 ve OturumDTO döner; çerez httpOnly + SameSite=Lax, Secure değil (geliştirme)', async () => {
    const hesap = await girisHesabi();

    const yanit = await girisYap(hesap).expect(200);

    expect(Object.keys(yanit.body as object).sort()).toEqual([
      'csrf_token',
      'firma_id',
      'gorunen_ad',
      'koordinator_id',
      'kullanici_id',
      'ogrenci_id',
      'rol',
      'sifre_degistirilmeli',
      'son_kullanma',
    ]);
    expect(yanit.body).toMatchObject({
      kullanici_id: hesap.kullaniciId,
      rol: 'firma',
      firma_id: hesap.firmaId,
      ogrenci_id: null,
      koordinator_id: null,
      sifre_degistirilmeli: false,
    });
    expect((yanit.body as { csrf_token: string }).csrf_token).toHaveLength(43);
    expect(yanit.headers['cache-control']).toBe('no-store');

    const cerez = (yanit.headers['set-cookie'] as unknown as string[])[0] ?? '';
    expect(cerez).toMatch(/^oturum=[A-Za-z0-9_-]{43};/);
    expect(cerez).toContain('HttpOnly');
    expect(cerez).toContain('SameSite=Lax');
    expect(cerez).toContain('Path=/');
    expect(cerez).not.toContain('Secure');
    expect(cerez).toMatch(/Max-Age=28800/);
  });

  it('TC-22.2 [P] yanıt kullanıcı adı, e-posta, parola özeti ve token içermez (NFR-09)', async () => {
    const hesap = await girisHesabi();

    const yanit = await girisYap(hesap).expect(200);

    const metin = JSON.stringify(yanit.body);
    expect(metin).not.toContain(hesap.kullaniciAdi);
    expect(metin).not.toMatch(/ornek\.example/);
    expect(metin).not.toMatch(/\$2[aby]\$/);
    const token = setCookieDegeri(yanit.headers['set-cookie']);
    expect(token).toBeDefined();
    expect(metin).not.toContain(token);
  });

  it('TC-22.3 [P] veri tabanında düz token yoktur; token_hash 32 baytlık SHA-256 özetidir (AK-03)', async () => {
    const hesap = await girisHesabi();

    const yanit = await girisYap(hesap).expect(200);

    const token = setCookieDegeri(yanit.headers['set-cookie']) ?? '';
    const satirlar = await query<{ token_hash: Buffer }>(
      havuz,
      'SELECT token_hash FROM oturum WHERE kullanici_id = $1',
      [hesap.kullaniciId],
    );
    expect(satirlar).toHaveLength(1);
    const ozet = satirlar[0]?.token_hash ?? Buffer.alloc(0);
    expect(ozet).toHaveLength(32);
    expect(ozet.equals(createHash('sha256').update(token).digest())).toBe(true);
    expect(ozet.toString('base64url')).not.toBe(token);
  });

  it('TC-22.4 [P] kullanıcı adı büyük/küçük harf duyarsızdır', async () => {
    const hesap = await girisHesabi();

    await girisYap({ ...hesap, kullaniciAdi: hesap.kullaniciAdi.toUpperCase() }).expect(200);
  });

  it('TC-22.5 [N] kullanıcı yok, şifre yanlış ve hesap pasif: durum ve gövde birebir aynıdır (AC-01.2, AC-01.3, İK-45)', async () => {
    const hesap = await girisHesabi();
    const pasif = await girisHesabi();
    await query(havuz, 'UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [
      pasif.kullaniciId,
    ]);

    const yok = await girisYap({ kullaniciAdi: 'olmayan.kullanici', sifre: rastgeleSifre() });
    const yanlis = await girisYap({ ...hesap, sifre: rastgeleSifre() });
    const pasifYanit = await girisYap(pasif);

    for (const yanit of [yok, yanlis, pasifYanit]) {
      expect(yanit.status).toBe(401);
      expect(yanit.headers['set-cookie']).toBeUndefined();
    }
    expect(yanlis.body).toEqual(yok.body);
    expect(pasifYanit.body).toEqual(yok.body);
    expect(hataGovdesi(yok).hata).toEqual({
      kod: 'GIRIS_BASARISIZ',
      mesaj: 'Kullanıcı adı veya şifre hatalı',
      alanlar: {},
    });
    expect(await oturumSayisi(pasif.kullaniciId)).toBe(0);
  });

  it('TC-22.6 [N] kullanıcı yokken de bcrypt karşılaştırması yapılır (sabit süreli yol)', async () => {
    const karsilastir = vi.spyOn(bcrypt, 'compare');

    await girisYap({ kullaniciAdi: 'olmayan.kullanici', sifre: rastgeleSifre() }).expect(401);

    expect(karsilastir).toHaveBeenCalledTimes(1);
  });

  it('TC-22.7 [N] biçim hataları 422: eksik alan, bilinmeyen alan, 72 bayttan uzun parola', async () => {
    const eksik = await request(app).post(GIRIS).send({}).expect(422);
    expect(hataGovdesi(eksik).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(Object.keys(hataGovdesi(eksik).hata.alanlar).sort()).toEqual(['kullanici_adi', 'sifre']);

    const fazla = await request(app)
      .post(GIRIS)
      .send({ kullanici_adi: 'ali', sifre: 'x', rol: 'koordinator' })
      .expect(422);
    expect(hataGovdesi(fazla).hata.alanlar).toEqual({ rol: 'Bu alan kabul edilmez' });

    const uzun = await request(app)
      .post(GIRIS)
      .send({ kullanici_adi: 'ali', sifre: 'ş'.repeat(37) })
      .expect(422);
    expect(Object.keys(hataGovdesi(uzun).hata.alanlar)).toEqual(['sifre']);
  });

  it('TC-22.8 [P] her girişte yeni token üretilir; istekteki eski oturum silinir (oturum sabitleme engeli)', async () => {
    const hesap = await girisHesabi();
    const ilk = await girisYap(hesap).expect(200);
    const ilkToken = setCookieDegeri(ilk.headers['set-cookie']) ?? '';

    const ikinci = await request(app)
      .post(GIRIS)
      .set('Cookie', `oturum=${ilkToken}`)
      .send({ kullanici_adi: hesap.kullaniciAdi, sifre: hesap.sifre })
      .expect(200);

    const ikinciToken = setCookieDegeri(ikinci.headers['set-cookie']) ?? '';
    expect(ikinciToken).not.toBe(ilkToken);
    expect(await oturumSayisi(hesap.kullaniciId)).toBe(1);
    await request(app).get(BEN).set('Cookie', `oturum=${ilkToken}`).expect(401);
    await request(app).get(BEN).set('Cookie', `oturum=${ikinciToken}`).expect(200);
  });

  it('TC-22.9 [P] kullanıcı başına en fazla 10 oturum tutulur; 11. girişte en eski silinir', async () => {
    const hesap = await girisHesabi();
    const tokenlar: string[] = [];
    for (let i = 0; i < 11; i++) {
      const yanit = await girisYap(hesap).expect(200);
      tokenlar.push(setCookieDegeri(yanit.headers['set-cookie']) ?? '');
    }

    expect(await oturumSayisi(hesap.kullaniciId)).toBe(10);
    await request(app)
      .get(BEN)
      .set('Cookie', `oturum=${tokenlar[0] ?? ''}`)
      .expect(401);
    await request(app)
      .get(BEN)
      .set('Cookie', `oturum=${tokenlar[1] ?? ''}`)
      .expect(200);
    await request(app)
      .get(BEN)
      .set('Cookie', `oturum=${tokenlar[10] ?? ''}`)
      .expect(200);
  });

  it('TC-22.10 [P] başarılı girişte süresi dolmuş oturumlar temizlenir', async () => {
    const hesap = await girisHesabi();
    const baska = await girisHesabi();
    const eski = await oturumAc(havuz, baska.kullaniciId);
    await query(
      havuz,
      `UPDATE oturum SET olusturma_tarihi = now() - interval '9 hours',
                         son_kullanma = now() - interval '1 hour'
        WHERE kullanici_id = $1`,
      [eski.kullaniciId],
    );
    expect(await oturumSayisi(baska.kullaniciId)).toBe(1);

    await girisYap(hesap).expect(200);

    expect(await oturumSayisi(baska.kullaniciId)).toBe(0);
  });

  it('TC-22.11 [P] sifre_degistirilmeli hesap giriş yapabilir; bayrak true döner (İK-32)', async () => {
    const hesap = await girisHesabi();
    await query(havuz, 'UPDATE kullanici SET sifre_degistirilmeli = TRUE WHERE kullanici_id = $1', [
      hesap.kullaniciId,
    ]);

    const yanit = await girisYap(hesap).expect(200);

    expect((yanit.body as { sifre_degistirilmeli: boolean }).sifre_degistirilmeli).toBe(true);
  });

  it('TC-22.12 [N] giriş hata yanıtı kullanıcı adını veya parolayı geri yansıtmaz', async () => {
    const yanit = await girisYap({
      kullaniciAdi: 'gizli.ad',
      sifre: 'gizli-parola-degeri',
    }).expect(401);

    const metin = JSON.stringify(yanit.body);
    expect(metin).not.toContain('gizli.ad');
    expect(metin).not.toContain('gizli-parola-degeri');
  });
});

describe('production çerezi (guvenliCerez)', () => {
  it('TC-22.13 [P] __Host- öneki + Secure + HttpOnly + SameSite=Lax + Path=/; Domain yazılmaz (AK-01)', async () => {
    const guvenli = createTestApp(havuz, { guvenliCerez: true });
    const hesap = await girisHesabi();

    const yanit = await girisYap(hesap, guvenli).expect(200);

    const cerez = (yanit.headers['set-cookie'] as unknown as string[])[0] ?? '';
    expect(cerez).toMatch(/^__Host-oturum=/);
    expect(cerez).toContain('Secure');
    expect(cerez).toContain('HttpOnly');
    expect(cerez).toContain('SameSite=Lax');
    expect(cerez).toContain('Path=/');
    expect(cerez).not.toMatch(/Domain=/i);
  });

  it('TC-22.14 [N] production uygulaması düz "oturum" çerezini kabul etmez', async () => {
    const guvenli = createTestApp(havuz, { guvenliCerez: true });
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    await request(guvenli).get(BEN).set('Cookie', oturum.cerez).expect(401);
    await request(guvenli).get(BEN).set('Cookie', `__Host-${oturum.cerez}`).expect(200);
  });
});

describe('demo hesap koruması (sözleşme 4.9)', () => {
  it('TC-22.15 [N] demoHesapKorumasi açıkken ortak özetli hesap, doğru parolayla bile giriş yapamaz; benzersiz özetli hesap yapar', async () => {
    const koruma = createTestApp(havuz, { demoHesapKorumasi: true });
    const a = await girisHesabi();
    const b = await girisHesabi();
    const benzersiz = await girisHesabi();
    // b hesabı a ile AYNI parola özetini taşır (seed'in ortak özeti gibi).
    await query(
      havuz,
      `UPDATE kullanici SET sifre_hash = (SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1)
        WHERE kullanici_id = $2`,
      [a.kullaniciId, b.kullaniciId],
    );

    const reddedilen = await girisYap(a, koruma).expect(401);
    await girisYap({ kullaniciAdi: b.kullaniciAdi, sifre: a.sifre }, koruma).expect(401);
    await girisYap(benzersiz, koruma).expect(200);

    expect(hataGovdesi(reddedilen).hata.kod).toBe('GIRIS_BASARISIZ');
    expect(await oturumSayisi(a.kullaniciId)).toBe(0);
  });

  it('TC-22.16 [P] koruma kapalıyken (geliştirme/test) ortak özetli hesaplar giriş yapar', async () => {
    const a = await girisHesabi();
    const b = await girisHesabi();
    await query(
      havuz,
      `UPDATE kullanici SET sifre_hash = (SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1)
        WHERE kullanici_id = $2`,
      [a.kullaniciId, b.kullaniciId],
    );

    await girisYap(a).expect(200);
  });
});

describe('GET /oturum/ben', () => {
  it('TC-22.17 [P] geçerli oturumda 200 ve OturumDTO; csrf_token girişte verilenle aynıdır', async () => {
    const hesap = await girisHesabi();
    const giris = await girisYap(hesap).expect(200);
    const token = setCookieDegeri(giris.headers['set-cookie']) ?? '';

    const ben = await request(app).get(BEN).set('Cookie', `oturum=${token}`).expect(200);

    expect(ben.body).toMatchObject({
      kullanici_id: hesap.kullaniciId,
      rol: 'firma',
      firma_id: hesap.firmaId,
    });
    expect((ben.body as { csrf_token: string }).csrf_token).toBe(
      (giris.body as { csrf_token: string }).csrf_token,
    );
    expect((ben.body as { son_kullanma: string }).son_kullanma).toBe(
      (giris.body as { son_kullanma: string }).son_kullanma,
    );
    expect(ben.headers['cache-control']).toBe('no-store');
  });

  it('TC-22.18 [P] rol bilgisi doğru profil kimliğiyle döner: öğrenci ve koordinatör, gorunen_ad ad + soyad', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenciId = await ogrenciEkle(havuz, { koordinatorId, ad: 'Elif', soyad: 'Yılmaz' });
    const { ogrenciOturumu, koordinatorOturumu } = await import('../helpers/oturum.js');

    const ogr = await ogrenciOturumu(havuz, ogrenciId);
    const koor = await koordinatorOturumu(havuz, koordinatorId);

    const ogrYanit = await oturumlu(app, ogr).get(BEN).expect(200);
    expect(ogrYanit.body).toMatchObject({
      rol: 'ogrenci',
      ogrenci_id: ogrenciId,
      firma_id: null,
      koordinator_id: null,
      gorunen_ad: 'Elif Yılmaz',
    });
    const koorYanit = await oturumlu(app, koor).get(BEN).expect(200);
    expect(koorYanit.body).toMatchObject({
      rol: 'koordinator',
      koordinator_id: koordinatorId,
      ogrenci_id: null,
      gorunen_ad: 'Test Koordinatör',
    });
  });

  it('TC-22.19 [N] çerez yok: 401 KIMLIK_DOGRULANMADI, alanlar boş', async () => {
    const yanit = await request(app).get(BEN).expect(401);

    expect(hataGovdesi(yanit).hata).toEqual({
      kod: 'KIMLIK_DOGRULANMADI',
      mesaj: 'Bu işlem için giriş yapmalısınız',
      alanlar: {},
    });
  });

  it('TC-22.20 [N] bozuk veya bilinmeyen çerez: 401 ve çerez temizlenir', async () => {
    const bozuk = await request(app).get(BEN).set('Cookie', 'oturum=kisa').expect(401);
    const bilinmeyen = await request(app)
      .get(BEN)
      .set('Cookie', `oturum=${'A'.repeat(43)}`)
      .expect(401);

    for (const yanit of [bozuk, bilinmeyen]) {
      const cerez = (yanit.headers['set-cookie'] as unknown as string[])[0] ?? '';
      expect(cerez).toMatch(/^oturum=;/);
      expect(cerez).toMatch(/Expires=Thu, 01 Jan 1970/);
    }
  });

  it('TC-22.21 [N] aynı adlı çerez iki kez gelirse hiçbiri kabul edilmez', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    await request(app)
      .get(BEN)
      .set('Cookie', `${oturum.cerez}; oturum=${'B'.repeat(43)}`)
      .expect(401);
  });
});

describe('POST /oturum/cikis', () => {
  it('TC-22.22 [P] çıkış 204: oturum satırı silinir, çerez temizlenir, eski çerez 401 alır (AK-04)', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    const yanit = await oturumlu(app, oturum).post(CIKIS).expect(204);

    expect((yanit.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^oturum=;/);
    expect(await oturumSayisi(hesap.kullaniciId)).toBe(0);
    await request(app).get(BEN).set('Cookie', oturum.cerez).expect(401);
  });

  it('TC-22.23 [P] çıkış yalnızca o oturumu kapatır; aynı kullanıcının diğer oturumu açık kalır', async () => {
    const hesap = await girisHesabi();
    const a = await oturumAc(havuz, hesap.kullaniciId);
    const b = await oturumAc(havuz, hesap.kullaniciId);

    await oturumlu(app, a).post(CIKIS).expect(204);

    await request(app).get(BEN).set('Cookie', b.cerez).expect(200);
  });

  it('TC-22.24 [P] oturumsuz çıkış da 204 döner (idempotent)', async () => {
    await request(app).post(CIKIS).expect(204);
    await request(app).post(CIKIS).send({}).expect(204);
  });
});

describe('süre politikası (AK-05)', () => {
  it('TC-22.25 [N] 30 dakikadan uzun boşta kalan oturum 401 alır ve çerezi temizlenir', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);
    await query(
      havuz,
      "UPDATE oturum SET son_erisim = now() - interval '31 minutes' WHERE kullanici_id = $1",
      [hesap.kullaniciId],
    );

    const yanit = await request(app).get(BEN).set('Cookie', oturum.cerez).expect(401);

    expect((yanit.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^oturum=;/);
  });

  it('TC-22.26 [P] 29 dakika boşta kalan oturum geçerlidir ve son_erisim yenilenir (kayan süre)', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);
    await query(
      havuz,
      "UPDATE oturum SET son_erisim = now() - interval '29 minutes' WHERE kullanici_id = $1",
      [hesap.kullaniciId],
    );

    await request(app).get(BEN).set('Cookie', oturum.cerez).expect(200);

    const satirlar = await query<{ yeni: boolean }>(
      havuz,
      "SELECT son_erisim > now() - interval '1 minute' AS yeni FROM oturum WHERE kullanici_id = $1",
      [hesap.kullaniciId],
    );
    expect(satirlar[0]?.yeni).toBe(true);
  });

  it('TC-22.27 [P] son_erisim her istekte yazılmaz: 60 saniyeden yeni değer değişmez (kısma)', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);
    await query(
      havuz,
      "UPDATE oturum SET son_erisim = now() - interval '20 seconds' WHERE kullanici_id = $1",
      [hesap.kullaniciId],
    );
    const once = await query<{ son_erisim: Date }>(
      havuz,
      'SELECT son_erisim FROM oturum WHERE kullanici_id = $1',
      [hesap.kullaniciId],
    );

    await request(app).get(BEN).set('Cookie', oturum.cerez).expect(200);

    const sonra = await query<{ son_erisim: Date }>(
      havuz,
      'SELECT son_erisim FROM oturum WHERE kullanici_id = $1',
      [hesap.kullaniciId],
    );
    expect(new Date(sonra[0]?.son_erisim ?? 0).getTime()).toBe(
      new Date(once[0]?.son_erisim ?? 1).getTime(),
    );
  });

  it('TC-22.28 [N] mutlak süre (8 saat) dolan oturum, sürekli kullanılsa bile 401 alır', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);
    await query(
      havuz,
      `UPDATE oturum SET olusturma_tarihi = now() - interval '9 hours',
                         son_kullanma = now() - interval '1 hour',
                         son_erisim = now()
        WHERE kullanici_id = $1`,
      [hesap.kullaniciId],
    );

    await request(app).get(BEN).set('Cookie', oturum.cerez).expect(401);
  });
});

describe('POST /oturum/sifre-degistir', () => {
  function govde(hesap: { sifre: string }, yeni: string = rastgeleSifre()) {
    return { mevcut_sifre: hesap.sifre, yeni_sifre: yeni, yeni_sifre_tekrar: yeni };
  }

  it('TC-22.29 [P] başarıda 200: tüm oturumlar silinir, yeni oturum/çerez/CSRF verilir, eski şifre geçersiz olur (AC-02.1, AC-02.4)', async () => {
    const hesap = await girisHesabi();
    const a = await oturumAc(havuz, hesap.kullaniciId);
    const b = await oturumAc(havuz, hesap.kullaniciId);
    const yeniSifre = rastgeleSifre();

    const yanit = await oturumlu(app, a).post(SIFRE).send(govde(hesap, yeniSifre)).expect(200);

    // Hem istek yapılan hem diğer oturum düşer (AK-04); yalnızca yeni oturum kalır.
    await request(app).get(BEN).set('Cookie', a.cerez).expect(401);
    await request(app).get(BEN).set('Cookie', b.cerez).expect(401);
    expect(await oturumSayisi(hesap.kullaniciId)).toBe(1);

    const yeniToken = setCookieDegeri(yanit.headers['set-cookie']) ?? '';
    expect(yeniToken).toHaveLength(43);
    expect(yeniToken).not.toBe(a.token);
    const dto = yanit.body as { csrf_token: string; sifre_degistirilmeli: boolean };
    expect(dto.csrf_token).not.toBe(a.csrf);
    expect(dto.sifre_degistirilmeli).toBe(false);
    await request(app).get(BEN).set('Cookie', `oturum=${yeniToken}`).expect(200);

    await girisYap(hesap).expect(401);
    await girisYap({ kullaniciAdi: hesap.kullaniciAdi, sifre: yeniSifre }).expect(200);
  });

  it('TC-22.30 [P] sifre_degistirilmeli hesapta başarı bayrağı FALSE yapar (İK-32)', async () => {
    const hesap = await girisHesabi();
    await query(havuz, 'UPDATE kullanici SET sifre_degistirilmeli = TRUE WHERE kullanici_id = $1', [
      hesap.kullaniciId,
    ]);
    const oturum = await oturumAc(havuz, hesap.kullaniciId);
    const once = await oturumlu(app, oturum).get(BEN).expect(200);
    expect((once.body as { sifre_degistirilmeli: boolean }).sifre_degistirilmeli).toBe(true);

    const yanit = await oturumlu(app, oturum).post(SIFRE).send(govde(hesap)).expect(200);

    expect((yanit.body as { sifre_degistirilmeli: boolean }).sifre_degistirilmeli).toBe(false);
    const satirlar = await query<{ sifre_degistirilmeli: boolean }>(
      havuz,
      'SELECT sifre_degistirilmeli FROM kullanici WHERE kullanici_id = $1',
      [hesap.kullaniciId],
    );
    expect(satirlar[0]?.sifre_degistirilmeli).toBe(false);
  });

  it('TC-22.31 [N] mevcut şifre yanlış: 422, alanlar.mevcut_sifre; oturumlar ve şifre değişmez (AC-02.2)', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    const yanit = await oturumlu(app, oturum)
      .post(SIFRE)
      .send(govde({ sifre: rastgeleSifre() }))
      .expect(422);

    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ mevcut_sifre: 'Mevcut şifre hatalı' });
    await request(app).get(BEN).set('Cookie', oturum.cerez).expect(200);
    await girisYap(hesap).expect(200);
  });

  it('TC-22.32 [N] yeni şifre 8 karakterden kısa: 422 alanlar.yeni_sifre (AC-02.3)', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    const yanit = await oturumlu(app, oturum)
      .post(SIFRE)
      .send({ mevcut_sifre: hesap.sifre, yeni_sifre: 'kisa', yeni_sifre_tekrar: 'kisa' })
      .expect(422);

    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      yeni_sifre: 'Parola en az 8 karakter olmalıdır',
    });
  });

  it('TC-22.33 [N] tekrar eşleşmiyor: 422 alanlar.yeni_sifre_tekrar (AC-02.3)', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    const yanit = await oturumlu(app, oturum)
      .post(SIFRE)
      .send({
        mevcut_sifre: hesap.sifre,
        yeni_sifre: rastgeleSifre(),
        yeni_sifre_tekrar: rastgeleSifre(),
      })
      .expect(422);

    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      yeni_sifre_tekrar: 'Şifreler eşleşmiyor',
    });
  });

  it('TC-22.34 [N] yeni şifre mevcutla aynı: 422 alanlar.yeni_sifre', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    const yanit = await oturumlu(app, oturum)
      .post(SIFRE)
      .send(govde(hesap, hesap.sifre))
      .expect(422);

    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      yeni_sifre: 'Yeni şifre mevcut şifreden farklı olmalıdır',
    });
  });

  it('TC-22.35 [N] oturumsuz: 401 (biçim doğrulamasından önce); CSRF token yoksa 403', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);

    const bos = await request(app).post(SIFRE).send({}).expect(401);
    expect(hataGovdesi(bos).hata.kod).toBe('KIMLIK_DOGRULANMADI');

    const tokensiz = await request(app)
      .post(SIFRE)
      .set('Cookie', oturum.cerez)
      .send(govde(hesap))
      .expect(403);
    expect(hataGovdesi(tokensiz).hata.kod).toBe('CSRF_GECERSIZ');
    await girisYap(hesap).expect(200);
  });

  it('TC-22.36 [N] parola alanları log ve yanıtta geri yansıtılmaz', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);
    const yeni = rastgeleSifre();

    const yanit = await oturumlu(app, oturum).post(SIFRE).send(govde(hesap, yeni)).expect(200);

    const metin = JSON.stringify(yanit.body);
    expect(metin).not.toContain(yeni);
    expect(metin).not.toContain(hesap.sifre);
  });
});

describe('İK-45: pasif hesabın oturumları (trigger + çözümleme koşulu)', () => {
  it('TC-45.2 [P] firma pasifleştirilince oturumu bir sonraki istekte 401 alır; yeniden aktifleştirmede eski çerez geçersiz kalır', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const firma = await firmaEkle(havuz);
    const firmaOturumu = await oturumAc(havuz, firma.kullaniciId);
    const koordinator = await (
      await import('../helpers/oturum.js')
    ).koordinatorOturumu(havuz, koordinatorId);
    await oturumlu(app, firmaOturumu).get(BEN).expect(200);

    await oturumlu(app, koordinator)
      .delete(`/api/v1/firmalar/${String(firma.firmaId)}`)
      .expect(200);

    expect(await oturumSayisi(firma.kullaniciId)).toBe(0);
    await request(app).get(BEN).set('Cookie', firmaOturumu.cerez).expect(401);

    await oturumlu(app, koordinator)
      .post(`/api/v1/firmalar/${String(firma.firmaId)}/aktiflestir`)
      .expect(200);
    await request(app).get(BEN).set('Cookie', firmaOturumu.cerez).expect(401);
  });

  it('TC-45.3 [P] kendi firmasını pasifleştiren firmanın işlemi 200 döner; sonraki isteği 401 alır', async () => {
    const firma = await firmaEkle(havuz);
    const oturum = await oturumAc(havuz, firma.kullaniciId);

    await oturumlu(app, oturum)
      .delete(`/api/v1/firmalar/${String(firma.firmaId)}`)
      .expect(200);

    await request(app).get(BEN).set('Cookie', oturum.cerez).expect(401);
  });

  it('TC-45.4 [N] trigger devre dışı bırakılsa bile çözümleme sorgusu pasif hesabı reddeder (ek güvence)', async () => {
    const hesap = await girisHesabi();
    const oturum = await oturumAc(havuz, hesap.kullaniciId);
    const istemci = await havuz.connect();
    try {
      await istemci.query('ALTER TABLE kullanici DISABLE TRIGGER trg_kullanici_ik45_oturum_iptal');
      await istemci.query('UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [
        hesap.kullaniciId,
      ]);
      expect(await oturumSayisi(hesap.kullaniciId)).toBe(1);

      await request(app).get(BEN).set('Cookie', oturum.cerez).expect(401);
    } finally {
      await istemci.query('ALTER TABLE kullanici ENABLE TRIGGER trg_kullanici_ik45_oturum_iptal');
      istemci.release();
    }
  });
});
