// Geçici, şema + seed kurulu veri tabanı (temiz kurulum, seed ve performans testleri için).
//
// Neden ayrı veri tabanı? Ortak _test veri tabanı seed YÜKLEMEZ ve her test dosyası onu
// TRUNCATE eder. Seed'e dayalı bir iddia (hacim, parola hash'i, örnek veri) ancak seed'in
// bozulmadan durduğu ayrı bir veri tabanında doğrulanabilir.
//
// Güvenlik: setup/guvenlik.ts kapıları (yerel sunucu, DATABASE_URL'den farklı, izinli parametre)
// ve ad kalıbı (^[a-z0-9_]+_test$) uygulanmadan hiçbir veri tabanına DROP/CREATE yapılmaz.
// Hata mesajlarına bağlantı dizesi (parola) yazılmaz.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadTestConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { kurulumEngeli, veritabaniAdi } from '../setup/guvenlik.js';
import { tanimlayici } from './tanimlayici.js';

// apps/api/test/helpers → kök: dört üst dizin.
export const SEMA_YOLU = fileURLToPath(new URL('../../../../db/schema.sql', import.meta.url));
export const SEED_YOLU = fileURLToPath(new URL('../../../../db/seed.sql', import.meta.url));
export const SORGU_DIZINI = fileURLToPath(new URL('../../../../db/queries/', import.meta.url));

const GUVENLI_AD_KALIBI = /^[a-z0-9_]+_test$/;

// Geçici veri tabanı sonekleri DOSYAYA ÖZGÜDÜR (K5): iki test dosyası aynı adı paylaşmaz; böylece biri
// çökerse artığı yalnızca kendi adını taşır ve başka bir dosyanın veri tabanını "DROP ... FORCE" ile
// düşüremez. Birleşik literal tip: yeni bir sonek eklemek bilinçli bir kod değişikliğidir.
export type GeciciSonek =
  | 'kurulum_ilk'
  | 'kurulum_ikinci'
  | 'kurulum_atomik'
  | 'performans'
  | 'parola'
  | 'hesapfirma'
  | 'verimin';

export interface GeciciVeritabani {
  havuz: pg.Pool;
  adi: string;
  // Bu veri tabanına doğrudan (havuz dışı) bağlanmak için; parola içerir, loglanmamalıdır.
  baglantiDizesi: string;
  kaldir(): Promise<void>;
}

export async function dosyaOku(yol: string): Promise<string> {
  return readFile(yol, 'utf8');
}

// Hedef ad: TEST_DATABASE_URL adından "_test" atılır, "_<sonek>_test" eklenir.
function hedefUrlHesapla(sonek: GeciciSonek): { url: URL; ad: string; yonetici: string } {
  const { testDatabaseUrl } = loadTestConfig();
  const kok = new URL(testDatabaseUrl);
  const kokAd = veritabaniAdi(kok);
  const ad = `${kokAd.replace(/_test$/, '')}_${sonek}_test`;
  const url = new URL(testDatabaseUrl);
  url.pathname = `/${ad}`;

  if (!GUVENLI_AD_KALIBI.test(ad)) {
    throw new Error('Geçici veri tabanı adı güvenli biçimde değil; hiçbir şeye dokunulmadı.');
  }
  const engel = kurulumEngeli(url, process.env.DATABASE_URL);
  if (engel !== null) {
    throw new Error(`${engel} Hiçbir veri tabanı değiştirilmedi.`);
  }
  const yonetici = new URL(testDatabaseUrl);
  yonetici.pathname = '/postgres';
  return { url, ad, yonetici: yonetici.toString() };
}

// Boş (yalnızca CREATE DATABASE ile açılmış) veri tabanı: global-setup ile aynı parametreler.
export async function bosVeritabaniKur(sonek: GeciciSonek): Promise<GeciciVeritabani> {
  const { url, ad, yonetici } = hedefUrlHesapla(sonek);
  const yoneticiIstemci = new pg.Client({ connectionString: yonetici });
  await yoneticiIstemci.connect();
  try {
    // Fail-closed: yönetici bağlantısı gerçekten "postgres" veri tabanına gitmiş olmalı. URL
    // ayrıştırması ile gerçek bağlantı hedefi ayrışırsa (ortam değişkeni, ?dbname vb.) HİÇBİR şey düşürülmez.
    await veritabaniAdiniDogrula(yoneticiIstemci, 'postgres');
    // Ad kalıbı yukarıda doğrulandığı için tanımlayıcı olarak birleştirmek güvenlidir.
    await yoneticiIstemci.query(`DROP DATABASE IF EXISTS ${tanimlayici(ad)} WITH (FORCE)`);
    await yoneticiIstemci.query(
      `CREATE DATABASE ${tanimlayici(ad)} TEMPLATE template0 ENCODING 'UTF8' ` +
        "LOCALE_PROVIDER icu ICU_LOCALE 'tr-TR' LOCALE 'C.UTF-8'",
    );
  } finally {
    await yoneticiIstemci.end();
  }

  const havuz = createPool(url.toString());
  let kaldirildi = false;
  try {
    // Havuzun bağlandığı veri tabanı beklenen geçici veri tabanı mı? Değilse şema/seed uygulanmaz.
    const istemci = await havuz.connect();
    try {
      await veritabaniAdiniDogrula(istemci, ad);
    } finally {
      istemci.release();
    }
  } catch (hata) {
    await havuz.end();
    await geciciVeritabaniDusur(yonetici, ad);
    throw hata;
  }
  return {
    havuz,
    adi: ad,
    baglantiDizesi: url.toString(),
    async kaldir() {
      if (kaldirildi) return;
      kaldirildi = true;
      await havuz.end();
      await geciciVeritabaniDusur(yonetici, ad);
    },
  };
}

// Bağlantının gerçekten beklenen veri tabanına gittiğini SUNUCUYA sorarak doğrular (fail-closed).
// Hata mesajına bağlantı dizesi (parola) yazılmaz.
async function veritabaniAdiniDogrula(
  istemci: Pick<pg.ClientBase, 'query'>,
  beklenen: string,
): Promise<void> {
  const sonuc = await istemci.query<{ ad: string }>('SELECT current_database() AS ad');
  const gercek = sonuc.rows[0]?.ad;
  if (gercek !== beklenen) {
    throw new Error(
      `Bağlantı beklenen veri tabanına gitmedi (beklenen: ${beklenen}, gerçek: ${String(gercek)}); ` +
        'hiçbir işlem uygulanmadı.',
    );
  }
}

// Yalnızca bu dosyada doğrulanmış (GUVENLI_AD_KALIBI) geçici adlar düşürülür.
async function geciciVeritabaniDusur(yonetici: string, ad: string): Promise<void> {
  if (!GUVENLI_AD_KALIBI.test(ad)) {
    throw new Error('Geçici veri tabanı adı güvenli biçimde değil; düşürülmedi.');
  }
  const istemci = new pg.Client({ connectionString: yonetici });
  await istemci.connect();
  try {
    await istemci.query(`DROP DATABASE IF EXISTS ${tanimlayici(ad)} WITH (FORCE)`);
  } finally {
    await istemci.end();
  }
}

// Bir SQL dosyasını pg simple query ile tek seferde uygular (dosya kendi BEGIN/COMMIT'ini taşır).
// beklenenAd: bağlantı kurulduktan sonra current_database() bununla eşleşmezse SQL HİÇ çalıştırılmaz.
export async function sqlDosyasiUygula(
  baglantiDizesi: string,
  yol: string,
  beklenenAd: string,
): Promise<void> {
  const metin = await readFile(yol, 'utf8');
  const istemci = new pg.Client({ connectionString: baglantiDizesi });
  await istemci.connect();
  try {
    await veritabaniAdiniDogrula(istemci, beklenenAd);
    await istemci.query(metin);
  } finally {
    await istemci.end();
  }
}

export async function seedliVeritabaniKur(sonek: GeciciSonek): Promise<GeciciVeritabani> {
  const db = await bosVeritabaniKur(sonek);
  try {
    await sqlDosyasiUygula(db.baglantiDizesi, SEMA_YOLU, db.adi);
    await sqlDosyasiUygula(db.baglantiDizesi, SEED_YOLU, db.adi);
  } catch (hata) {
    // Yarım kurulum bırakılmaz; özgün hata (SQLSTATE) korunur.
    await db.kaldir();
    throw hata;
  }
  return db;
}
