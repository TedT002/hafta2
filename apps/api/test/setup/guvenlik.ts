// Test veri tabanı kurulumunun güvenlik kapıları (sözleşme 8.4). Saf fonksiyonlar:
// bağlantı kurmadan karar verir, böylece birim test edilebilir ve ihlalde HİÇBİR şeye dokunulmaz.

// URL.hostname IPv6 için köşeli parantezli döner ("[::1]"); karşılaştırma için soyulur.
const YEREL_SUNUCULAR = new Set(['localhost', '127.0.0.1', '::1']);

function sunucuAdi(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

export function yerelSunucuMu(url: URL): boolean {
  return YEREL_SUNUCULAR.has(sunucuAdi(url));
}

// Hatalı yüzde kodlaması (ör. "%E0%A4%A") decodeURIComponent'te URIError fırlatır. Bu, kapı
// hatası olarak raporlanmalı (fail-closed); ham istisna olarak sızıp belirsiz kalmamalı.
export class AdCozumlemeHatasi extends Error {
  constructor() {
    super(
      'TEST_DATABASE_URL içindeki veri tabanı adı geçersiz yüzde kodlaması içeriyor. ' +
        'Hiçbir veri tabanı değiştirilmedi.',
    );
    this.name = 'AdCozumlemeHatasi';
  }
}

export function veritabaniAdi(url: URL): string {
  try {
    return decodeURIComponent(url.pathname.replace(/^\//, ''));
  } catch {
    throw new AdCozumlemeHatasi();
  }
}

// Port boşsa pg, PGPORT ortam değişkenine, o da yoksa 5432'ye düşer; karşılaştırma aynı kuralı izler.
function port(url: URL): string {
  return url.port === '' ? (process.env.PGPORT ?? '5432') : url.port;
}

// Yalnızca bu sorgu parametreleri güvenlidir (bağlantı hedefini değiştirmezler). Diğerleri
// (host, hostaddr, port, dbname, user, options, service ...) hedefi veya davranışı gizlice değiştirebilir.
const IZINLI_PARAMETRELER = new Set(['sslmode', 'application_name']);

function urlAyristir(deger: string): URL | null {
  try {
    return new URL(deger);
  } catch {
    return null;
  }
}

// Hata varsa Türkçe gerekçe, güvenliyse null döner. Bağlantı dizesi (parola) mesaja YAZILMAZ.
export function kurulumEngeli(testUrl: URL, databaseUrl: string | undefined): string | null {
  // Protokol: yalnızca PostgreSQL. Başka bir şema (ör. "file:", "http:", "mysql:") ya hatalı bir
  // yapılandırmadır ya da ayrıştırıcı farklarıyla (sunucu/ad çözümlemesi) kapıları atlatma girişimidir.
  if (testUrl.protocol !== 'postgres:' && testUrl.protocol !== 'postgresql:') {
    return (
      `TEST_DATABASE_URL protokolü '${testUrl.protocol}' kabul edilmez ` +
      "(yalnızca 'postgres:' veya 'postgresql:')."
    );
  }

  // pg-connection-string sorgu parametreleriyle URL'deki sunucuyu/veri tabanını EZEBİLİR:
  // "postgresql://u@localhost/x_test?host=uzak.example" aslında uzak sunucuya bağlanır.
  // Bu yüzden varsayılan RED: yalnızca sslmode ve application_name izinlidir.
  for (const anahtar of testUrl.searchParams.keys()) {
    if (!IZINLI_PARAMETRELER.has(anahtar)) {
      return (
        `TEST_DATABASE_URL içinde '${anahtar}' sorgu parametresine izin verilmez ` +
        "(yalnızca 'sslmode' ve 'application_name' kabul edilir)."
      );
    }
  }

  // Neden yerel sunucu şartı? DROP DATABASE ... WITH (FORCE) bağlantıları zorla keser ve
  // veriyi siler. Ad soneki (_test) yanlış bir uzak sunucuda da tutabilir; yerellik ek bir güvencedir.
  // CI'da PostgreSQL servis konteyneri de localhost üzerinden erişildiği için bu kural CI'yı bozmaz.
  if (!yerelSunucuMu(testUrl)) {
    return (
      'TEST_DATABASE_URL yerel bir sunucuyu göstermiyor (yalnızca localhost, 127.0.0.1 veya ::1 ' +
      'kabul edilir). Uzak sunucuda test veri tabanı sıfırlanmaz.'
    );
  }

  try {
    veritabaniAdi(testUrl);
  } catch (hata) {
    if (hata instanceof AdCozumlemeHatasi) return hata.message;
    throw hata;
  }

  // Geliştirme veri tabanıyla aynı veri tabanını göstermesi, testin gerçek veriyi silmesi demektir.
  const gelistirme =
    databaseUrl === undefined || databaseUrl === '' ? null : urlAyristir(databaseUrl);
  let ayniVeritabani: boolean;
  try {
    ayniVeritabani =
      gelistirme !== null &&
      yerelSunucuMu(gelistirme) &&
      port(gelistirme) === port(testUrl) &&
      veritabaniAdi(gelistirme) === veritabaniAdi(testUrl);
  } catch {
    // DATABASE_URL'in adı çözülemiyorsa karşılaştırma yapılamaz; güvenli tarafta kalınır (reddet).
    return 'DATABASE_URL içindeki veri tabanı adı geçersiz yüzde kodlaması içeriyor; karşılaştırma yapılamadı.';
  }
  if (ayniVeritabani) {
    return (
      'TEST_DATABASE_URL, DATABASE_URL ile aynı veri tabanını gösteriyor. ' +
      'Test veri tabanı geliştirme veri tabanından farklı olmalıdır.'
    );
  }

  return null;
}
