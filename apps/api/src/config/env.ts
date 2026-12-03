import { isIP } from 'node:net';
import { z } from 'zod';
import { VARSAYILAN_IZINLI_HOSTLAR } from '../middleware/host-izin-listesi.js';
import { loopbackMu } from './baslatma-korumasi.js';
import { VARSAYILAN_HIZ_SINIRLARI } from '../middleware/hiz-siniri.js';
import {
  EN_AZ_KILIT_ZAMAN_ASIMI_MS,
  EN_FAZLA_KILIT_ZAMAN_ASIMI_MS,
  VARSAYILAN_KILIT_ZAMAN_ASIMI_MS,
} from './zaman-asimlari.js';

// Ortam değişkenlerinin tek kaynağı (sözleşme 7.1). Doğrulama hatasında
// yalnızca EKSİK veya GEÇERSİZ anahtar adları raporlanır; değerler asla
// mesaja veya log'a yazılmaz (bağlantı dizesinde parola bulunabilir).

export type LogSeviyesi = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

// Express 'trust proxy' değeri: false (kapalı) | güvenilen hop sayısı | IP/CIDR listesi.
export type GuvenilenVekil = false | number | string[];

export type VeritabaniSslModu = 'disable' | 'require' | 'verify-full';

export interface UygulamaAyarlari {
  databaseUrl: string;
  /** Veri tabanı TLS modu (varsayılan disable). Production için verify-full zorunludur. */
  databaseSsl: VeritabaniSslModu;
  /** verify-full için CA sertifikası dosya yolu (PEM). */
  databaseSslCa?: string;
  port: number;
  host: string;
  nodeEnv: 'development' | 'test' | 'production';
  corsOrigins: string[];
  bcryptRounds: number;
  logLevel: LogSeviyesi;
  lockTimeoutMs: number;
  izinliHostlar: string[];
  /** Ters vekil güvenini belirler; kapalıyken (varsayılan) X-Forwarded-For yok sayılır. */
  trustProxy: GuvenilenVekil;
  girisHizSiniri: number;
  kayitHizSiniri: number;
  raporHizSiniri: number;
  guvenliCerez: boolean;
}

export interface TestAyarlari {
  testDatabaseUrl: string;
}

export class KonfigurasyonHatasi extends Error {
  readonly anahtarlar: string[];

  constructor(anahtarlar: string[]) {
    super(`Ortam değişkenleri eksik veya geçersiz: ${anahtarlar.join(', ')}`);
    this.name = 'KonfigurasyonHatasi';
    this.anahtarlar = anahtarlar;
  }
}

type Ortam = Readonly<Record<string, string | undefined>>;

function postgresUrlMi(deger: string): boolean {
  try {
    const url = new URL(deger);
    return url.protocol === 'postgresql:';
  } catch {
    return false;
  }
}

// Test veri tabanı adının _test ile bitmesi, geliştirme veri tabanının
// yanlışlıkla sıfırlanmasını önleyen güvenlik kapısıdır (sözleşme 8.4).
function testVeritabaniMi(deger: string): boolean {
  if (!postgresUrlMi(deger)) return false;
  const veritabaniAdi = new URL(deger).pathname.replace(/^\//, '');
  return veritabaniAdi.endsWith('_test');
}

function origindenGecerliMi(deger: string): boolean {
  try {
    const url = new URL(deger);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === deger;
  } catch {
    return false;
  }
}

const postgresUrlSemasi = z.string().min(1).refine(postgresUrlMi);

// DATABASE_URL'de TLS/bağlantı davranışını değiştiren sorgu parametreleri YASAKTIR (tüm ortamlarda).
// Neden? pg-connection-string bu parametrelerden `ssl` ayarını türetir ve createPool'un açık `ssl`
// ayarını (DATABASE_SSL / DATABASE_SSL_CA) sessizce EZEBİLİR; örn. sslmode=disable ile production'da
// doğrulanmamış bağlantı. TLS yalnızca DATABASE_SSL değişkenleriyle yapılandırılır.
const YASAK_URL_PARAMETRELERI = new Set([
  'ssl',
  'sslmode',
  'sslrootcert',
  'sslcert',
  'sslkey',
  'sslnegotiation',
  'uselibpqcompat',
  'options',
]);

function yasakParametresizUrlMi(deger: string): boolean {
  try {
    for (const ad of new URL(deger).searchParams.keys()) {
      if (YASAK_URL_PARAMETRELERI.has(ad.toLowerCase())) return false;
    }
    return true;
  } catch {
    return false;
  }
}

const uygulamaUrlSemasi = postgresUrlSemasi.refine(yasakParametresizUrlMi);

// TRUST_PROXY: kapalı (verilmezse) | hop sayısı (1..10) | virgülle ayrılmış IP/CIDR listesi.
// 'true' bilerek kabul EDİLMEZ: Express'te her adresi güvenilir sayar, X-Forwarded-For sahteciliğiyle
// hız sınırı (istemci IP anahtarı) atlatılabilirdi. Önceden tanımlı adlar (loopback...) da kabul edilmez.
function ipVeyaCidrMi(deger: string): boolean {
  const [adres, onek, fazla] = deger.split('/');
  if (adres === undefined || fazla !== undefined) return false;
  const surum = isIP(adres);
  if (surum === 0) return false;
  if (onek === undefined) return true;
  if (!/^\d{1,3}$/.test(onek)) return false;
  return Number(onek) <= (surum === 4 ? 32 : 128);
}

const trustProxySemasi = z
  .string()
  .trim()
  .transform((metin): number | string[] | null => {
    if (/^\d+$/.test(metin)) return Number(metin);
    const liste = metin
      .split(',')
      .map((parca) => parca.trim())
      .filter((parca) => parca.length > 0);
    return liste.length > 0 && liste.every(ipVeyaCidrMi) ? liste : null;
  })
  .refine((deger) => deger !== null && (typeof deger !== 'number' || (deger >= 0 && deger <= 10)), {
    error: 'TRUST_PROXY hop sayısı (0..10) veya IP/CIDR listesi olmalıdır',
  });

const tamSayiDizgisi = (min: number, max: number) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max));

// CORS_ORIGIN: virgülle ayrılmış tam origin listesi. Path, sorgu veya sondaki
// eğik çizgi içeren değerler reddedilir; böylece eşleşme tam origin üzerinden olur.
const corsOriginSemasi = z
  .string()
  .transform((metin) =>
    metin
      .split(',')
      .map((parca) => parca.trim())
      .filter((parca) => parca.length > 0),
  )
  .refine((liste) => liste.every(origindenGecerliMi), {
    error: 'CORS_ORIGIN tam origin listesi olmalıdır',
  });

// IZINLI_HOSTLAR: virgülle ayrılmış, port'suz host adları (Host başlığı izin listesi, DNS rebinding).
const hostAdiSemasi = /^(\[[0-9a-f:]+\]|[a-z0-9.-]+)$/;
const izinliHostSemasi = z
  .string()
  .transform((metin) =>
    metin
      .split(',')
      .map((parca) => parca.trim().toLowerCase())
      .filter((parca) => parca.length > 0),
  )
  .refine((liste) => liste.length > 0 && liste.every((h) => hostAdiSemasi.test(h)), {
    error: 'IZINLI_HOSTLAR port içermeyen host adı listesi olmalıdır',
  });

const uygulamaSemasi = z.object({
  // TLS ile ilgili URL sorgu parametreleri reddedilir (bkz. YASAK_URL_PARAMETRELERI); TLS yalnızca DATABASE_SSL ile.
  DATABASE_URL: uygulamaUrlSemasi,
  DATABASE_SSL: z.enum(['disable', 'require', 'verify-full']).optional(),
  DATABASE_SSL_CA: z.string().trim().min(1).max(1024).optional(),
  PORT: tamSayiDizgisi(1, 65535).optional(),
  // Varsayılan yalnızca yerel makine. Loopback dışı HOST yalnızca production'da ve önkoşullar
  // denetlenerek kabul edilir; development/test'te başlatmada reddedilir (bkz. config/baslatma-korumasi.ts).
  HOST: z.string().trim().min(1).max(255).optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).optional(),
  CORS_ORIGIN: corsOriginSemasi.optional(),
  BCRYPT_ROUNDS: tamSayiDizgisi(10, 14).optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  IZINLI_HOSTLAR: izinliHostSemasi.optional(),
  // Satır kilidi bekleme sınırı (ms). Alt sınır: çok kısa değer sağlıklı işlemleri de düşürür.
  // Üst sınır statement_timeout'tan küçüktür (bkz. zaman-asimlari.ts).
  LOCK_TIMEOUT_MS: tamSayiDizgisi(
    EN_AZ_KILIT_ZAMAN_ASIMI_MS,
    EN_FAZLA_KILIT_ZAMAN_ASIMI_MS,
  ).optional(),
  // Hız sınırı adetleri (pencere süreleri sabittir; docs/api/kimlik-ve-yetki-api.md 4.8).
  GIRIS_HIZ_SINIRI: tamSayiDizgisi(1, 100000).optional(),
  KAYIT_HIZ_SINIRI: tamSayiDizgisi(1, 100000).optional(),
  RAPOR_HIZ_SINIRI: tamSayiDizgisi(1, 100000).optional(),
  // Secure çerez + __Host- öneki. Verilmezse: production VEYA loopback dışı HOST ise true.
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  TRUST_PROXY: trustProxySemasi.optional(),
});

// verify-full CA dosyası olmadan sistem CA deposuna düşebilir; yine de CA verilmişse yalnızca verify-full
// ile anlamlıdır. Tutarsız kombinasyon (CA var ama mod verify-full değil) sessizce yok sayılmasın diye reddedilir.
const uygulamaSemasiDogrulamali = uygulamaSemasi.refine(
  (v) => v.DATABASE_SSL_CA === undefined || v.DATABASE_SSL === 'verify-full',
  {
    error: 'DATABASE_SSL_CA yalnızca DATABASE_SSL=verify-full ile kullanılır',
    path: ['DATABASE_SSL_CA'],
  },
);

const testSemasi = z.object({
  TEST_DATABASE_URL: postgresUrlSemasi.refine(testVeritabaniMi),
});

// Zod hata yollarından yalnızca anahtar adlarını çıkarır; değer okunmaz.
function anahtarlariTopla(hata: z.ZodError): string[] {
  const anahtarlar = hata.issues.map((sorun) => String(sorun.path[0] ?? 'BILINMEYEN'));
  return [...new Set(anahtarlar)];
}

// 0 hop = kapalı. Zod dönüşümü null üretirse refine zaten reddetmiştir; burada yalnızca tip daraltılır.
function guvenilenVekil(deger: number | string[] | null | undefined): GuvenilenVekil {
  if (deger === undefined || deger === null || deger === 0) return false;
  return deger;
}

// Uygulama ayarları. TEST_DATABASE_URL bu fonksiyonda doğrulanmaz.
export function loadConfig(ortam: Ortam = process.env): UygulamaAyarlari {
  const sonuc = uygulamaSemasiDogrulamali.safeParse(ortam);
  if (!sonuc.success) {
    throw new KonfigurasyonHatasi(anahtarlariTopla(sonuc.error));
  }
  const veri = sonuc.data;
  const nodeEnv = veri.NODE_ENV ?? 'development';
  const host = veri.HOST ?? '127.0.0.1';
  // Varsayılan güvenli yöndedir: ağa açık (loopback dışı) veya production dağıtımda çerez Secure olur.
  const guvenliCerez =
    veri.COOKIE_SECURE !== undefined
      ? veri.COOKIE_SECURE === 'true'
      : nodeEnv === 'production' || !loopbackMu(host);
  return {
    databaseUrl: veri.DATABASE_URL,
    databaseSsl: veri.DATABASE_SSL ?? 'disable',
    ...(veri.DATABASE_SSL_CA !== undefined && { databaseSslCa: veri.DATABASE_SSL_CA }),
    port: veri.PORT ?? 3000,
    host: veri.HOST ?? '127.0.0.1',
    nodeEnv: veri.NODE_ENV ?? 'development',
    corsOrigins: veri.CORS_ORIGIN ?? [],
    bcryptRounds: veri.BCRYPT_ROUNDS ?? 12,
    logLevel: veri.LOG_LEVEL ?? 'info',
    trustProxy: guvenilenVekil(veri.TRUST_PROXY),
    izinliHostlar: veri.IZINLI_HOSTLAR ?? [...VARSAYILAN_IZINLI_HOSTLAR],
    lockTimeoutMs: veri.LOCK_TIMEOUT_MS ?? VARSAYILAN_KILIT_ZAMAN_ASIMI_MS,
    girisHizSiniri: veri.GIRIS_HIZ_SINIRI ?? VARSAYILAN_HIZ_SINIRLARI.giris.adet,
    kayitHizSiniri: veri.KAYIT_HIZ_SINIRI ?? VARSAYILAN_HIZ_SINIRLARI.kayit.adet,
    raporHizSiniri: veri.RAPOR_HIZ_SINIRI ?? VARSAYILAN_HIZ_SINIRLARI.rapor.adet,
    guvenliCerez,
  };
}

// Test ayarları: npm test için TEST_DATABASE_URL zorunludur ve _test ile bitmelidir.
export function loadTestConfig(ortam: Ortam = process.env): TestAyarlari {
  const sonuc = testSemasi.safeParse(ortam);
  if (!sonuc.success) {
    throw new KonfigurasyonHatasi(anahtarlariTopla(sonuc.error));
  }
  return { testDatabaseUrl: sonuc.data.TEST_DATABASE_URL };
}
