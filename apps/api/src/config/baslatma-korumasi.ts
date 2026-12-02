import type { UygulamaAyarlari } from './env.js';

// Fail-closed başlatma koruması. Kimlik doğrulama ve yetkilendirme (middleware/authorize.ts)
// şu an yalnızca bir YER TUTUCUDUR: tüm uç noktalar kimliksiz çalışır. Bu yüzden API
// ağa açılamaz. Yer tutucu kaldırılınca YETKILENDIRME_UYGULANDI true yapılır ve koruma devre dışı kalır.
//
// Neden NODE_ENV'e bakmıyoruz (yalnızca)? NODE_ENV yazılmazsa varsayılan 'development' olur;
// "HOST=0.0.0.0" ile kimliksiz API ağa açılabilirdi. Koruma ortamdan bağımsız, doğrudan
// dinlenen adrese bakar.
export const YETKILENDIRME_UYGULANDI = false;

const LOOPBACK_ADRESLERI = new Set(['127.0.0.1', '::1', 'localhost']);

export function loopbackMu(host: string): boolean {
  return LOOPBACK_ADRESLERI.has(host.trim().toLowerCase());
}

export const PRODUCTION_ENGEL_MESAJI = 'Yetkilendirme uygulanmadan production modunda başlatılamaz';

export function loopbackDisiHostMesaji(host: string): string {
  return (
    `HOST=${host} loopback (127.0.0.1, ::1, localhost) değil; yetkilendirme uygulanmadığı için ` +
    'API ağa açılamaz, başlatma reddedildi. HOST değerini 127.0.0.1 yapın. ' +
    'Konteyner içinde 0.0.0.0 gerekse bile bu kısıt, yetkilendirme eklenene kadar geçerlidir.'
  );
}

// Başlatma engeli varsa Türkçe gerekçeyi, yoksa null döner. Saf fonksiyon: birim test edilebilir.
export function baslatmaEngeli(
  ayarlar: Pick<UygulamaAyarlari, 'host' | 'nodeEnv'>,
  yetkilendirmeUygulandi: boolean = YETKILENDIRME_UYGULANDI,
): string | null {
  if (yetkilendirmeUygulandi) return null;
  if (ayarlar.nodeEnv === 'production') return PRODUCTION_ENGEL_MESAJI;
  if (!loopbackMu(ayarlar.host)) return loopbackDisiHostMesaji(ayarlar.host);
  return null;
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
