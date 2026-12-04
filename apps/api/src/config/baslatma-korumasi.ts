import type { UygulamaAyarlari } from './env.js';

// Fail-closed başlatma koruması (docs/api/kimlik-ve-yetki-api.md 8.3). Kimlik doğrulama ve yetkilendirme
// uygulanıyor; üretim önkoşulları artık sabit bir bayrakla "tamamlandı" ilan edilmez, her başlatmada
// DENETLENİR. Eksik önkoşul varsa API ağa açılmaz:
//   (a) DATABASE_SSL=verify-full ve DATABASE_SSL_CA (veri tabanı trafiği şifreli, sunucu kimliği doğrulanmış),
//   (b) veri tabanı oturumu en az yetkili (rol bayrakları, üyelikler, nesne sahipliği, CREATE yetkisi),
//   (c) ters vekil arkasında güvenli HTTP ayarları: Secure çerez, açık IZINLI_HOSTLAR, https CORS_ORIGIN,
//   (d) demo hesap yok (aşağıda).
// Neden bayrak değil denetim? Bayrak unutulur veya yanlışlıkla true bırakılır; denetim gerçek durumu ölçer.
//
// Neden NODE_ENV'e bakmıyoruz (yalnızca)? NODE_ENV yazılmazsa varsayılan 'development' olur;
// "HOST=0.0.0.0" ile API ağa açılabilirdi. Karar: development/test'te loopback dışı HOST HİÇBİR koşulda
// kabul edilmez; yalnızca production (önkoşullar denetlenerek) ağa açılabilir.

const LOOPBACK_ADRESLERI = new Set(['127.0.0.1', '::1', 'localhost']);

export function loopbackMu(host: string): boolean {
  return LOOPBACK_ADRESLERI.has(host.trim().toLowerCase());
}

export const TLS_ENGEL_MESAJI =
  'Production modunda DATABASE_SSL=verify-full zorunludur; veri tabanı bağlantısı sertifika ve sunucu adı ' +
  'doğrulanarak şifrelenmeli. Başlatma reddedildi. DATABASE_SSL ve DATABASE_SSL_CA değişkenlerini ayarlayın.';

export const CA_ENGEL_MESAJI =
  'Production modunda DATABASE_SSL_CA zorunludur (veri tabanı sunucusunun CA sertifikası, PEM dosya yolu); ' +
  'sistem CA deposuna güvenilmez. Başlatma reddedildi.';

export const COOKIE_ENGEL_MESAJI =
  'Production modunda COOKIE_SECURE=false kabul edilmez; oturum çerezi Secure olmalı. Başlatma reddedildi.';

export const HOST_LISTESI_ENGEL_MESAJI =
  'Production modunda IZINLI_HOSTLAR açıkça verilmeli ve loopback dışı en az bir alan adı içermeli ' +
  '(DNS rebinding savunması). Başlatma reddedildi.';

export const CORS_ENGEL_MESAJI =
  "Production modunda CORS_ORIGIN içindeki her origin 'https://' ile başlamalı. Başlatma reddedildi.";

export function loopbackDisiHostMesaji(host: string): string {
  return (
    `HOST=${host} loopback (127.0.0.1, ::1, localhost) değil; yalnızca NODE_ENV=production ağa açılabilir ` +
    '(üretim önkoşulları denetlenerek). Geliştirme ve test ortamında başlatma reddedildi. ' +
    'HOST değerini 127.0.0.1 yapın.'
  );
}

// IZINLI_HOSTLAR girdileri IPv6 için köşeli parantezli gelir ("[::1]"); loopback karşılaştırması için soyulur.
function hostLoopbackMu(host: string): boolean {
  return loopbackMu(host.replace(/^\[|\]$/g, ''));
}

type EngelAyarlari = Pick<
  UygulamaAyarlari,
  | 'host'
  | 'nodeEnv'
  | 'databaseSsl'
  | 'databaseSslCa'
  | 'guvenliCerez'
  | 'izinliHostlar'
  | 'corsOrigins'
>;

// Veri tabanı gerektirmeyen başlatma engeli: varsa Türkçe gerekçe(ler), yoksa null. Saf fonksiyon.
// Production'da TÜM eksikler birlikte raporlanır (operatör tek denemede hepsini görsün).
export function baslatmaEngeli(ayarlar: EngelAyarlari): string | null {
  if (ayarlar.nodeEnv !== 'production') {
    return loopbackMu(ayarlar.host) ? null : loopbackDisiHostMesaji(ayarlar.host);
  }
  const engeller: string[] = [];
  if (ayarlar.databaseSsl !== 'verify-full') engeller.push(TLS_ENGEL_MESAJI);
  // CA zorunluluğu: verify-full tek başına sistem CA deposuna düşer; sertifikayı veren CA'yı sabitlemek
  // (pinning) kurumsal/özel CA ortamında ortadaki adam riskini azaltır.
  if (ayarlar.databaseSslCa === undefined) engeller.push(CA_ENGEL_MESAJI);
  if (!ayarlar.guvenliCerez) engeller.push(COOKIE_ENGEL_MESAJI);
  // Varsayılan liste (verilmemiş) yalnızca loopback olduğundan "verilmemiş" durumu da bu denetimle yakalanır.
  if (ayarlar.izinliHostlar.every(hostLoopbackMu)) engeller.push(HOST_LISTESI_ENGEL_MESAJI);
  if (!ayarlar.corsOrigins.every((origin) => origin.startsWith('https://'))) {
    engeller.push(CORS_ENGEL_MESAJI);
  }
  return engeller.length === 0 ? null : engeller.join('\n');
}

// Veri tabanı rolünün yetki durumu (src/db/rol-denetimi.ts). Alanlar tek sorguda hesaplanır.
export interface RolYetkileri {
  // current_user bayrakları (pg_roles)
  rolsuper: boolean;
  rolcreaterole: boolean;
  rolcreatedb: boolean;
  rolreplication: boolean;
  rolbypassrls: boolean;
  // SET ROLE / SECURITY DEFINER ile kimlik değiştirilmiş mi (session_user <> current_user)?
  oturumRoluFarkli: boolean;
  // session_user, yetkili bir rolün (süper/createrole/createdb/replication/bypassrls veya
  // pg_execute_server_program / pg_write_server_files / pg_read_server_files) üyesi mi?
  yetkiliUyelik: boolean;
  // session_user'ın üye olduğu bir rol public şemada nesne (tablo, fonksiyon, şemanın kendisi) sahibi mi?
  semaNesnesiSahibi: boolean;
  // session_user public şemada veya veri tabanında CREATE yetkisine sahip mi?
  olusturmaYetkisi: boolean;
}

export const ROL_ENGEL_MESAJI_ONEKI =
  'Production modunda veri tabanı rolü en az yetkili olmalı; başlatma reddedildi. Aşırı yetkiler: ';

// Aşırı yetkili rol (ör. şema sahibi/süper kullanıcı) ile bağlanmak, tek bir SQL enjeksiyonunu tüm
// veri tabanının ele geçirilmesine çevirir. Doğrudan bayraklar yetmez: yetkili bir role ÜYELİK (INHERIT ile
// yetki devralınır), SET ROLE ile kimlik değiştirme, nesne sahipliği ve CREATE yetkisi de aynı riski taşır.
// Fail-closed: rol bilgisi alınamazsa (null) da ret.
export function rolEngeli(
  nodeEnv: UygulamaAyarlari['nodeEnv'],
  rol: RolYetkileri | null,
): string | null {
  if (nodeEnv !== 'production') return null;
  if (rol === null) {
    return 'Production modunda veri tabanı rolünün yetkileri doğrulanamadı; başlatma reddedildi.';
  }
  const fazlalar = [
    rol.rolsuper && 'SUPERUSER',
    rol.rolcreaterole && 'CREATEROLE',
    rol.rolcreatedb && 'CREATEDB',
    rol.rolreplication && 'REPLICATION',
    rol.rolbypassrls && 'BYPASSRLS',
    rol.oturumRoluFarkli && 'session_user<>current_user (SET ROLE)',
    rol.yetkiliUyelik && 'yetkili rol üyeliği',
    rol.semaNesnesiSahibi && 'public şema nesne sahipliği',
    rol.olusturmaYetkisi && 'CREATE yetkisi (şema/veri tabanı)',
  ].filter((ad): ad is string => ad !== false);
  if (fazlalar.length === 0) return null;
  return `${ROL_ENGEL_MESAJI_ONEKI}${fazlalar.join(', ')}. db/roller.sql ile oluşturulan staj_app rolünü kullanın.`;
}

export const DEMO_HESAP_ENGEL_MESAJI =
  'Production modunda demo hesapları (ortak parola özeti) bulundu; başlatma reddedildi. ' +
  'db/seed.sql yalnızca geliştirme içindir: demo hesapları silin veya parolalarını değiştirin.';

// Demo hesap koruması (docs/api/kimlik-ve-yetki-api.md 4.9). db/seed.sql tüm demo hesaplarda TEK bir
// bcrypt özeti kullanır. bcrypt her özet için ayrı tuz ürettiğinden gerçek hesaplarda iki kullanıcının
// aynı sifre_hash değerini taşıması pratikte imkânsızdır; kaynakta demo parolası bulunmadan
// seed hesapları bu imzayla tanınır. Saf fonksiyon: veri tabanı sorgusunu server.ts yapar.
export function demoHesapEngeli(
  nodeEnv: UygulamaAyarlari['nodeEnv'],
  ortakOzetVar: boolean,
): string | null {
  return nodeEnv === 'production' && ortakOzetVar ? DEMO_HESAP_ENGEL_MESAJI : null;
}
