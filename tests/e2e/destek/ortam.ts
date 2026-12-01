// E2E ortam ayarları ve veri tabanı kapısı (SPEC §3.6). Saf fonksiyonlar: bağlantı kurmaz,
// dosya okumaz; böylece birim test edilebilir ve ihlalde HİÇBİR şeye dokunulmaz.
//
// Neden ayrı bir kapı? `scripts/veritabani-hazirla.ts` her koşuda `DROP DATABASE` yapar.
// Yanlış yapılandırılmış bir `E2E_DATABASE_URL` geliştirme veya `_test` veri tabanını silebilirdi.
// Kapı "varsayılan RED" ilkesiyle çalışır: yalnızca açıkça güvenli olduğu kanıtlanan hedef geçer.
//
// Gerekçe metinleri bağlantı dizesini, parolayı veya veri tabanı adını YAZMAZ: ad,
// saldırgan denetimli olabilir ve günlüklere sızmamalıdır.

// URL.hostname IPv6 için köşeli parantezli döner ("[::1]"); karşılaştırma için soyulur.
const YEREL_SUNUCULAR = new Set(['localhost', '127.0.0.1', '::1']);

// Yalnızca bağlantı hedefini değiştirmeyen sorgu parametreleri. `host`, `hostaddr`, `dbname`,
// `options`, `user` gibi diğerleri pg-connection-string'te URL'deki hedefi ezebilir.
const IZINLI_PARAMETRELER = new Set(['sslmode', 'application_name']);

// Ad, aşağıda SQL tanımlayıcısı olarak çift tırnakla birleştirilir; bu kalıp aynı zamanda
// enjeksiyon kapısıdır (tırnak, noktalı virgül, boşluk, büyük harf içeremez).
const E2E_AD_KALIBI = /^[a-z0-9_]+_e2e$/;

export interface DigerBaglantilar {
  databaseUrl?: string | undefined;
  testDatabaseUrl?: string | undefined;
}

export interface E2eAyarlari {
  /** _e2e veri tabanının tam bağlantı dizesi (günlüğe yazılmaz). */
  e2eDatabaseUrl: string;
  /** _e2e veri tabanının adı (kapıdan geçmiş, güvenli). */
  veritabaniAdi: string;
  /** API'nin dinleyeceği port. */
  port: number;
}

function sunucuAdi(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

export function yerelSunucuMu(url: URL): boolean {
  return YEREL_SUNUCULAR.has(sunucuAdi(url));
}

/** Hatalı yüzde kodlaması (ör. "%E0%A4%A") için null döner; çağıran bunu kapı ihlali sayar. */
function adCoz(url: URL): string | null {
  try {
    return decodeURIComponent(url.pathname.replace(/^\//, ''));
  } catch {
    return null;
  }
}

// Port boşsa pg, PGPORT'a, o da yoksa 5432'ye düşer; karşılaştırma aynı kuralı izler.
function portAl(url: URL, ortam: NodeJS.ProcessEnv): string {
  return url.port === '' ? (ortam.PGPORT ?? '5432') : url.port;
}

function urlAyristir(deger: string): URL | null {
  try {
    return new URL(deger);
  } catch {
    return null;
  }
}

// localhost / 127.0.0.1 / ::1 aynı makineyi gösterir; aynı veri tabanını farklı yazımla
// göstermek kapıyı atlatmasın diye yerel adlar tek biçime indirgenir.
function sunucuAnahtari(url: URL): string {
  return yerelSunucuMu(url) ? 'yerel' : sunucuAdi(url);
}

function ayniVeritabaniMi(a: URL, b: URL, ortam: NodeJS.ProcessEnv): boolean {
  const adA = adCoz(a);
  const adB = adCoz(b);
  return (
    adA !== null &&
    adA === adB &&
    sunucuAnahtari(a) === sunucuAnahtari(b) &&
    portAl(a, ortam) === portAl(b, ortam)
  );
}

/**
 * E2E veri tabanı hedefi güvenli mi? Güvenliyse `null`, değilse Türkçe gerekçe döner.
 * Sırayla: protokol, ad kalıbı, sorgu parametresi, yerel sunucu, diğer veri tabanlarıyla çakışma.
 */
export function e2eKapiEngeli(
  e2eUrl: URL,
  digerleri: DigerBaglantilar,
  ortam: NodeJS.ProcessEnv = process.env,
): string | null {
  if (e2eUrl.protocol !== 'postgresql:') {
    return 'E2E_DATABASE_URL postgresql:// ile başlamalıdır.';
  }

  // `%` tamamen yasak: pg-connection-string ile WHATWG URL yüzde kodunu farklı çözebilir; kapının
  // gördüğü ad ile pg'nin bağlandığı ad ayrışabilir. Kalıp zaten yalnızca [a-z0-9_] kabul ettiği
  // için meşru bir ad `%` içermez; kodlamayı hiç kabul etmeyerek decode farkı sınıfı kapatılır.
  if (e2eUrl.pathname.includes('%')) {
    return (
      'E2E veri tabanı adı yalnızca küçük harf, rakam ve alt çizgi içerebilir ve _e2e ile bitmelidir; ' +
      'yüzde kodlaması (%) kabul edilmez.'
    );
  }

  const ad = adCoz(e2eUrl);
  if (ad === null) {
    return 'E2E_DATABASE_URL içindeki veri tabanı adı geçersiz yüzde kodlaması içeriyor.';
  }
  if (!E2E_AD_KALIBI.test(ad)) {
    return 'E2E veri tabanı adı yalnızca küçük harf, rakam ve alt çizgi içerebilir ve _e2e ile bitmelidir.';
  }

  for (const anahtar of e2eUrl.searchParams.keys()) {
    if (!IZINLI_PARAMETRELER.has(anahtar)) {
      return (
        `E2E_DATABASE_URL içinde '${anahtar}' sorgu parametresine izin verilmez ` +
        '(yalnızca sslmode ve application_name); hedefi gizlice değiştirebilir.'
      );
    }
  }

  if (!yerelSunucuMu(e2eUrl)) {
    return 'E2E veri tabanı sunucusu yerel olmalıdır (localhost, 127.0.0.1 veya ::1); uzak sunucuda DROP yapılmaz.';
  }

  // Ayrıştırılamayan diğer URL'ler için de RED: "çakışmıyor" diye varsaymak güvenli değil.
  const karsilastirmalar: [string, string | undefined][] = [
    ['DATABASE_URL', digerleri.databaseUrl],
    ['TEST_DATABASE_URL', digerleri.testDatabaseUrl],
  ];
  for (const [etiket, deger] of karsilastirmalar) {
    if (deger === undefined || deger === '') continue;
    const diger = urlAyristir(deger);
    if (diger === null) {
      return `${etiket} ayrıştırılamadı; çakışma denetlenemediği için işlem durduruldu.`;
    }
    if (ayniVeritabaniMi(e2eUrl, diger, ortam)) {
      return `E2E veri tabanı ${etiket} ile aynı veri tabanını gösteriyor; silinemez.`;
    }
  }

  return null;
}

const VARSAYILAN_PORT = 3100;

/**
 * Ortam değişkenlerinden E2E ayarlarını okur ve kapıdan geçirir.
 * Kapı ihlalinde hata fırlatır; hata metni bağlantı dizesi içermez.
 */
export function e2eAyarlariniAl(ortam: NodeJS.ProcessEnv = process.env): E2eAyarlari {
  const ham = ortam.E2E_DATABASE_URL;
  if (ham === undefined || ham === '') {
    throw new Error(
      'E2E_DATABASE_URL tanımlı değil. .env.example dosyasındaki uçtan uca bölümüne bakın. ' +
        'Hiçbir veri tabanı değiştirilmedi.',
    );
  }
  const url = urlAyristir(ham);
  if (url === null) {
    throw new Error('E2E_DATABASE_URL ayrıştırılamadı. Hiçbir veri tabanı değiştirilmedi.');
  }

  const engel = e2eKapiEngeli(
    url,
    { databaseUrl: ortam.DATABASE_URL, testDatabaseUrl: ortam.TEST_DATABASE_URL },
    ortam,
  );
  if (engel !== null) {
    throw new Error(`${engel} Hiçbir veri tabanı değiştirilmedi.`);
  }

  const portMetni = ortam.E2E_PORT ?? String(VARSAYILAN_PORT);
  const port = Number(portMetni);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('E2E_PORT 1 ile 65535 arasında bir tam sayı olmalıdır.');
  }

  // Kapıdan geçtiği için ad kalıbı güvenlidir; adCoz null dönmez.
  const veritabaniAdi = adCoz(url) ?? '';
  return { e2eDatabaseUrl: ham, veritabaniAdi, port };
}

/** Yönetici bağlantısı: DROP/CREATE DATABASE hedef veri tabanına bağlıyken yapılamaz. */
export function yoneticiBaglantisi(e2eDatabaseUrl: string): string {
  const url = new URL(e2eDatabaseUrl);
  url.pathname = '/postgres';
  return url.toString();
}
