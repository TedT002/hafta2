// Oturum test yardımcıları (docs/api/kimlik-ve-yetki-api.md 9.1).
//
// Oturum, uygulamanın KENDİ repository fonksiyonuyla doğrudan yazılır (bcrypt ve HTTP yok): testler hızlı
// kalır ve üretim koduyla aynı yol kullanılır. Parolalar çalışma anında rastgele üretilir; kaynakta sabit
// parola bulunmaz.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { queryOne } from '../../src/db/query.js';
import { SURE_MUTLAK_SANIYE } from '../../src/modules/oturum/cerez.js';
import { oturumOlustur } from '../../src/modules/oturum/oturum.repository.js';
import { csrfTokenTuret, tokenOzeti, tokenUret } from '../../src/modules/oturum/token.js';
import { TEST_BCRYPT_TURU } from './app.js';

export interface TestOturumu {
  kullaniciId: number;
  token: string;
  cerez: string;
  csrf: string;
}

export async function oturumAc(havuz: Pool, kullaniciId: number): Promise<TestOturumu> {
  const token = tokenUret();
  await oturumOlustur(havuz, tokenOzeti(token), kullaniciId, SURE_MUTLAK_SANIYE);
  return { kullaniciId, token, cerez: `oturum=${token}`, csrf: csrfTokenTuret(token) };
}

async function kullaniciIdCoz(
  havuz: Pool,
  tablo: 'ogrenci' | 'firma' | 'koordinator',
  profilId: number,
): Promise<number> {
  // Tablo adı yalnızca sabit üç değerden gelir; sorgu sabit metinlerden seçilir (birleştirme yok).
  const sorgular = {
    ogrenci: 'SELECT kullanici_id FROM ogrenci WHERE ogrenci_id = $1',
    firma: 'SELECT kullanici_id FROM firma WHERE firma_id = $1',
    koordinator: 'SELECT kullanici_id FROM koordinator WHERE koordinator_id = $1',
  } as const;
  const satir = await queryOne<{ kullanici_id: number }>(havuz, sorgular[tablo], [profilId]);
  if (satir === null) throw new Error(`${tablo} ${String(profilId)} bulunamadı`);
  return satir.kullanici_id;
}

export async function ogrenciOturumu(havuz: Pool, ogrenciId: number): Promise<TestOturumu> {
  return oturumAc(havuz, await kullaniciIdCoz(havuz, 'ogrenci', ogrenciId));
}

export async function firmaOturumu(havuz: Pool, firmaId: number): Promise<TestOturumu> {
  return oturumAc(havuz, await kullaniciIdCoz(havuz, 'firma', firmaId));
}

export async function koordinatorOturumu(havuz: Pool, koordinatorId: number): Promise<TestOturumu> {
  return oturumAc(havuz, await kullaniciIdCoz(havuz, 'koordinator', koordinatorId));
}

export interface OturumluIstemci {
  get(yol: string): request.Test;
  post(yol: string): request.Test;
  patch(yol: string): request.Test;
  put(yol: string): request.Test;
  delete(yol: string): request.Test;
}

// Her istek Cookie ve X-CSRF-Token taşır. Zincir Supertest ile aynıdır (.send(), .query(), .expect()).
// Oturum doğrudan değer ya da YÜKLEYİCİ işlev olabilir: test dosyası başında bir kez istemci kurulur,
// her testin beforeEach'i oturumu (veri tabanı temizlendiği için yeniden) üretir; istemci isteğin
// atıldığı anda güncel oturumu okur. Böylece testler tek tek yeniden yazılmaz.
export function oturumlu(app: Express, oturum: TestOturumu | (() => TestOturumu)): OturumluIstemci {
  const hazirla = (test: request.Test): request.Test => {
    const guncel = typeof oturum === 'function' ? oturum() : oturum;
    return test.set('Cookie', guncel.cerez).set('X-CSRF-Token', guncel.csrf);
  };
  const istek = request(app);
  return {
    get: (yol) => hazirla(istek.get(yol)),
    post: (yol) => hazirla(istek.post(yol)),
    patch: (yol) => hazirla(istek.patch(yol)),
    put: (yol) => hazirla(istek.put(yol)),
    delete: (yol) => hazirla(istek.delete(yol)),
  };
}

// Tek çağrıda profil kimliğinden oturumlu istemci: fixture'ı kuran testte rolün aktörünü seçmek için.
export async function firmaIstemcisi(app: Express, havuz: Pool, firmaId: number) {
  return oturumlu(app, await firmaOturumu(havuz, firmaId));
}
export async function ogrenciIstemcisi(app: Express, havuz: Pool, ogrenciId: number) {
  return oturumlu(app, await ogrenciOturumu(havuz, ogrenciId));
}
export async function koordinatorIstemcisi(app: Express, havuz: Pool, koordinatorId: number) {
  return oturumlu(app, await koordinatorOturumu(havuz, koordinatorId));
}

// Giriş testleri için gerçek bcrypt özeti yazar. Parolayı çağırana döndürür (çalışma anında rastgele).
export async function sifreAta(
  havuz: Pool,
  kullaniciId: number,
  sifre: string = rastgeleSifre(),
): Promise<string> {
  const ozet = await bcrypt.hash(sifre, TEST_BCRYPT_TURU);
  await havuz.query('UPDATE kullanici SET sifre_hash = $2 WHERE kullanici_id = $1', [
    kullaniciId,
    ozet,
  ]);
  return sifre;
}

export function rastgeleSifre(): string {
  return `Pw-${randomBytes(9).toString('base64url')}`;
}

export async function kullaniciAdiOku(havuz: Pool, kullaniciId: number): Promise<string> {
  const satir = await queryOne<{ kullanici_adi: string }>(
    havuz,
    'SELECT kullanici_adi FROM kullanici WHERE kullanici_id = $1',
    [kullaniciId],
  );
  if (satir === null) throw new Error('kullanıcı bulunamadı');
  return satir.kullanici_adi;
}

// Çerez değerini Set-Cookie başlıklarından okur (ad: oturum veya __Host-oturum).
export function setCookieDegeri(
  baslik: string | string[] | undefined,
  ad = 'oturum',
): string | undefined {
  const liste = baslik === undefined ? [] : Array.isArray(baslik) ? baslik : [baslik];
  for (const satir of liste) {
    const ilk = satir.split(';')[0] ?? '';
    if (ilk.startsWith(`${ad}=`)) return ilk.slice(ad.length + 1);
  }
  return undefined;
}
