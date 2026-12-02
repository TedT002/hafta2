// E2E oturum yardımcıları (#22 PR-3): gerçek giriş (POST /oturum/giris) ile rol bazlı API bağlamları.
//
// Korumalı uçlar oturum çerezi + X-CSRF-Token ister. Bağlam şöyle kurulur: giriş isteği → çerez bağlama
// yazılır, gövdedeki csrf_token alınır → aynı çerezle (storageState) ve token'ı varsayılan başlık yapan
// YENİ bir APIRequestContext döner. Çerez ve token dosyaya/ekran görüntüsüne yazılmaz (trace kapalıdır).
//
// Parolalar koda gömülmez: seed hesaplarına çalışma anında rastgele parola atanır; özet SQL'de
// crypt($1, gen_salt('bf', 10)) ile üretilir. seed.sql pgcrypto'yu işi bitince kaldırdığından uzantı, her atamada
// aynı transaction içinde geçici olarak açılıp kapatılır (testler sıralı koşar; kalıcı şema değişikliği olmaz). Bu yazma yalnızca _e2e veri
// tabanına yapılır: bağlantı adresi e2eAyarlariniAl kapısından geçer; salt-okunur Veri havuzu kullanılmaz.
import { randomBytes } from 'node:crypto';
import type { APIRequestContext, PlaywrightWorkerArgs } from '@playwright/test';
import pg from 'pg';
import { e2eAyarlariniAl } from './ortam.js';

export type SeedRolu = 'firma' | 'ogrenci' | 'koordinator';

// Profil tablosu ve kimlik sütunu adları yalnızca bu sabit eşlemeden gelir (kullanıcı girdisi SQL'e girmez).
const ATAMA_SORGULARI: Record<SeedRolu, string> = {
  firma: `UPDATE kullanici SET sifre_hash = crypt($1, gen_salt('bf', 10)), sifre_degistirilmeli = FALSE
           WHERE kullanici_id = (SELECT kullanici_id FROM firma WHERE firma_id = $2)
          RETURNING kullanici_adi`,
  ogrenci: `UPDATE kullanici SET sifre_hash = crypt($1, gen_salt('bf', 10)), sifre_degistirilmeli = FALSE
             WHERE kullanici_id = (SELECT kullanici_id FROM ogrenci WHERE ogrenci_id = $2)
            RETURNING kullanici_adi`,
  koordinator: `UPDATE kullanici SET sifre_hash = crypt($1, gen_salt('bf', 10)), sifre_degistirilmeli = FALSE
                 WHERE kullanici_id = (SELECT kullanici_id FROM koordinator WHERE koordinator_id = $2)
                RETURNING kullanici_adi`,
};

/** Seed hesabına rastgele parola atar ve kullanıcı adını döner (parola yalnızca bellekte kalır). */
export async function parolaAta(rol: SeedRolu, profilId: number): Promise<Giris> {
  const { e2eDatabaseUrl } = e2eAyarlariniAl();
  const sifre = randomBytes(12).toString('base64url');
  const istemci = new pg.Client({ connectionString: e2eDatabaseUrl });
  await istemci.connect();
  try {
    await istemci.query('BEGIN');
    await istemci.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
    const sonuc = await istemci.query<{ kullanici_adi: string }>(ATAMA_SORGULARI[rol], [
      sifre,
      profilId,
    ]);
    await istemci.query('DROP EXTENSION IF EXISTS pgcrypto');
    await istemci.query('COMMIT');
    const satir = sonuc.rows[0];
    if (satir === undefined)
      throw new Error(`${rol} ${String(profilId)} bulunamadı (seed değişmiş olabilir)`);
    return { kullaniciAdi: satir.kullanici_adi, sifre };
  } catch (hata) {
    await istemci.query('ROLLBACK').catch(() => undefined);
    throw hata;
  } finally {
    await istemci.end();
  }
}

export interface Giris {
  kullaniciAdi: string;
  sifre: string;
}

/** Gerçek giriş yapar; çerezi ve CSRF token'ını taşıyan yeni bir bağlam döner. Çağıran dispose eder. */
export async function girisBaglami(
  playwright: PlaywrightWorkerArgs['playwright'],
  baseURL: string,
  giris: Giris,
): Promise<APIRequestContext> {
  const gecici = await playwright.request.newContext({ baseURL });
  try {
    const yanit = await gecici.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: giris.kullaniciAdi, sifre: giris.sifre },
    });
    if (yanit.status() !== 200) {
      throw new Error(`E2E giriş başarısız (durum ${String(yanit.status())})`);
    }
    const govde = (await yanit.json()) as { csrf_token: string };
    return await playwright.request.newContext({
      baseURL,
      storageState: await gecici.storageState(),
      extraHTTPHeaders: { Accept: 'application/json', 'X-CSRF-Token': govde.csrf_token },
    });
  } finally {
    await gecici.dispose();
  }
}

/** Seed hesabına parola atar, giriş yapar ve bağlamı döner. */
export async function seedBaglami(
  playwright: PlaywrightWorkerArgs['playwright'],
  baseURL: string,
  rol: SeedRolu,
  profilId: number,
): Promise<APIRequestContext> {
  return girisBaglami(playwright, baseURL, await parolaAta(rol, profilId));
}
