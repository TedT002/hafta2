// Oturum başına test veri tabanı kurulumu (sözleşme 8.4).
//
// Akış: _test + yerel sunucu + DATABASE_URL'den farklı olma güvenlik kapıları → yönetici bağlantısıyla (postgres veri tabanı) DROP/CREATE
// → test veri tabanına db/schema.sql uygulanır. Test dosyaları kendi verisini
// beforeEach içinde TRUNCATE ile temizler; seed.sql'e bağımlı değildir.
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { KonfigurasyonHatasi, loadTestConfig } from '../../src/config/env.js';
import { kurulumEngeli, veritabaniAdi as veritabaniAdiAl } from './guvenlik.js';

// apps/api/test/setup → kök: dört üst dizin.
const SEMA_YOLU = fileURLToPath(new URL('../../../../db/schema.sql', import.meta.url));

// Veri tabanı adı yalnızca küçük harf, rakam ve alt çizgiden oluşabilir. Bu kalıp, aşağıda
// SQL tanımlayıcısı olarak birleştirilen adın enjeksiyon içermediğini de garanti eder.
const GUVENLI_AD_KALIBI = /^[a-z0-9_]+_test$/;

function testAyarlariniAl(): { testDatabaseUrl: string } {
  try {
    return loadTestConfig();
  } catch (hata) {
    // Bağlantı dizesi (parola dahil) hata mesajına YAZILMAZ; yalnızca anahtar adı bildirilir.
    const anahtarlar =
      hata instanceof KonfigurasyonHatasi ? hata.anahtarlar.join(', ') : 'bilinmiyor';
    throw new Error(
      `Test veri tabanı ayarı geçersiz (anahtar: ${anahtarlar}). ` +
        'TEST_DATABASE_URL postgresql:// ile başlamalı ve veri tabanı adı _test ile bitmelidir. ' +
        'Test süreci hiçbir tabloya dokunmadan durduruldu.',
      { cause: hata },
    );
  }
}

export default async function globalSetup(): Promise<void> {
  const { testDatabaseUrl } = testAyarlariniAl();

  const hedef = new URL(testDatabaseUrl);
  // Hatalı yüzde kodlaması AdCozumlemeHatasi (Türkçe, kapı hatası) olarak yükselir.
  const veritabaniAdi = veritabaniAdiAl(hedef);
  if (!GUVENLI_AD_KALIBI.test(veritabaniAdi)) {
    throw new Error(
      'Test veri tabanı adı güvenli biçimde değil (yalnızca a-z, 0-9, _ ve _test ile bitmeli). ' +
        'Hiçbir veri tabanı değiştirilmedi.',
    );
  }

  // Sunucu yerel mi ve DATABASE_URL ile aynı veri tabanı değil mi? İhlalde bağlantı bile kurulmaz.
  const engel = kurulumEngeli(hedef, process.env.DATABASE_URL);
  if (engel !== null) {
    throw new Error(`${engel} Hiçbir veri tabanı değiştirilmedi.`);
  }

  // Yönetici bağlantısı: DROP/CREATE DATABASE, hedef veri tabanına bağlanılarak yapılamaz.
  const yonetici = new URL(testDatabaseUrl);
  yonetici.pathname = '/postgres';
  const yoneticiIstemci = new pg.Client({ connectionString: yonetici.toString() });
  await yoneticiIstemci.connect();
  try {
    // FORCE: önceki bir çalıştırmadan kalan açık bağlantıları da kapatır (PostgreSQL 13+).
    await yoneticiIstemci.query(`DROP DATABASE IF EXISTS "${veritabaniAdi}" WITH (FORCE)`);
    // template0: varsayılan şablondaki yerel ayarlardan bağımsız temiz veri tabanı.
    // ICU tr-TR: şema, lower(... COLLATE "und-x-icu") ifadeleri ve Türkçe sıralama için gerekir.
    await yoneticiIstemci.query(
      `CREATE DATABASE "${veritabaniAdi}" TEMPLATE template0 ENCODING 'UTF8' ` +
        "LOCALE_PROVIDER icu ICU_LOCALE 'tr-TR' LOCALE 'C.UTF-8'",
    );
  } finally {
    await yoneticiIstemci.end();
  }

  // Şema tek dosyada BEGIN/COMMIT içinde; simple query protokolü çok ifadeyi tek seferde çalıştırır.
  // ON_ERROR_STOP eşdeğeri: ilk hata fırlatılır ve kurulum başarısız sayılır.
  const { readFile } = await import('node:fs/promises');
  const sema = await readFile(SEMA_YOLU, 'utf8');
  const istemci = new pg.Client({ connectionString: testDatabaseUrl });
  await istemci.connect();
  try {
    await istemci.query(sema);
  } catch (hata) {
    const kod = hata instanceof Error && 'code' in hata ? String(hata.code) : 'bilinmiyor';
    throw new Error(`db/schema.sql test veri tabanına uygulanamadı (SQLSTATE: ${kod}).`, {
      cause: hata,
    });
  } finally {
    await istemci.end();
  }
}
