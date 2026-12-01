// E2E veri tabanını sıfırdan kurar: kapı kontrolü → DROP → CREATE → db/schema.sql → db/seed.sql.
//
// `scripts/sunucu-baslat.ts` bunu API'yi başlatmadan ÖNCE çalıştırır (doğrudan da çalıştırılabilir);
// böylece sıfırlama sırasında API'nin açık bağlantısı olmaz (başlama sırası belirsizliği yok).
// Çıktıya bağlantı dizesi yazılmaz. İlk hatada çıkış kodu 1.
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { e2eAyarlariniAl, yoneticiBaglantisi } from '../destek/ortam.js';

// Komut kökten çalışsa da .env yolu bu dosyanın konumuna göre çözülür.
try {
  process.loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url)));
} catch {
  // .env yoksa değişkenler doğrudan ortamdan (CI) gelir.
}

const SEMA_YOLU = fileURLToPath(new URL('../../../db/schema.sql', import.meta.url));
const SEED_YOLU = fileURLToPath(new URL('../../../db/seed.sql', import.meta.url));

function sqlstate(hata: unknown): string {
  return hata instanceof Error && 'code' in hata ? String(hata.code) : 'bilinmiyor';
}

// Fail-closed: kurulumdan sonra gerçekten beklenen _e2e veri tabanında olduğumuz doğrulanır.
async function adiDogrula(baglanti: string, beklenen: string): Promise<void> {
  const istemci = new pg.Client({ connectionString: baglanti });
  await istemci.connect();
  try {
    const sonuc = await istemci.query<{ ad: string }>('SELECT current_database() AS ad');
    if (sonuc.rows[0]?.ad !== beklenen) {
      throw new Error('Bağlanılan veri tabanı beklenen _e2e adıyla eşleşmiyor.');
    }
  } finally {
    await istemci.end();
  }
}

async function sqlDosyasiUygula(baglanti: string, yol: string, etiket: string): Promise<void> {
  const sql = await readFile(yol, 'utf8');
  const istemci = new pg.Client({ connectionString: baglanti });
  await istemci.connect();
  try {
    // Simple query protokolü çok ifadeli dosyayı tek seferde çalıştırır (ON_ERROR_STOP eşdeğeri).
    await istemci.query(sql);
  } catch (hata) {
    // Ham hata mesajı yazılmaz: SQL parçası ve veri içerebilir. SQLSTATE yeterli ipucudur.
    throw new Error(`${etiket} uygulanamadı (SQLSTATE ${sqlstate(hata)}).`, { cause: hata });
  } finally {
    await istemci.end();
  }
}

/** Kapı → DROP/CREATE → şema → seed → kimlik doğrulama. Kapı ihlalinde hata fırlatır. */
export async function veritabaniniHazirla(): Promise<void> {
  // Kapı ihlalinde burada hata fırlar ve hiçbir bağlantı kurulmaz.
  const { e2eDatabaseUrl, veritabaniAdi } = e2eAyarlariniAl();

  const yonetici = new pg.Client({ connectionString: yoneticiBaglantisi(e2eDatabaseUrl) });
  await yonetici.connect();
  try {
    // Ad kalıbı (^[a-z0-9_]+_e2e$) kapıdan geçtiği için tanımlayıcı olarak birleştirmek güvenlidir.
    // FORCE: önceki koşudan kalan açık bağlantıları da kapatır (PostgreSQL 13+).
    await yonetici.query(`DROP DATABASE IF EXISTS "${veritabaniAdi}" WITH (FORCE)`);
    // template0 + ICU tr-TR: şema Türkçe collation'a dayanır (docker-compose.yml ile aynı).
    await yonetici.query(
      `CREATE DATABASE "${veritabaniAdi}" TEMPLATE template0 ENCODING 'UTF8' ` +
        "LOCALE_PROVIDER icu ICU_LOCALE 'tr-TR' LOCALE 'C.UTF-8'",
    );
  } finally {
    await yonetici.end();
  }

  await sqlDosyasiUygula(e2eDatabaseUrl, SEMA_YOLU, 'db/schema.sql');
  await sqlDosyasiUygula(e2eDatabaseUrl, SEED_YOLU, 'db/seed.sql');
  await adiDogrula(e2eDatabaseUrl, veritabaniAdi);
  process.stdout.write(`E2E veri tabanı kuruldu (${veritabaniAdi}): şema + seed uygulandı.\n`);
}

// Yalnızca doğrudan çalıştırılınca (içe aktarıldığında değil).
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  veritabaniniHazirla().catch((hata: unknown) => {
    const mesaj = hata instanceof Error ? hata.message : 'bilinmeyen hata';
    process.stderr.write(`E2E veri tabanı hazırlanamadı: ${mesaj}\n`);
    process.exit(1);
  });
}
