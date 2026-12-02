import { MESAJ } from './messages.js';

// Sözleşme 5.2'deki uygulama hata kodları. Yeni kod eklemek sözleşme değişikliğidir.
export type HataKodu =
  | 'GECERSIZ_ISTEK'
  | 'KAYIT_BULUNAMADI'
  | 'YOL_BULUNAMADI'
  | 'YONTEM_DESTEKLENMIYOR'
  | 'BENZERSIZ_CAKISMA'
  | 'KULLANIMDA'
  | 'DURUM_CAKISMASI'
  | 'ESZAMANLI_ISLEM'
  | 'ICERIK_COK_BUYUK'
  | 'DOGRULAMA_HATASI'
  | 'IS_KURALI_IHLALI'
  | 'SUNUCU_HATASI'
  | 'VERITABANI_ERISILEMIYOR'
  | 'KIMLIK_DOGRULANMADI'
  | 'YETKISIZ'
  | 'GIRIS_BASARISIZ'
  | 'SIFRE_DEGISTIRILMELI'
  | 'CSRF_GECERSIZ'
  | 'COK_FAZLA_ISTEK';

// Alan anahtarı → Türkçe mesaj. Alan dışı hatalarda boş nesne.
export type Alanlar = Record<string, string>;

export interface AppErrorParametreleri {
  httpDurum: number;
  kod: HataKodu;
  mesaj: string;
  alanlar?: Alanlar;
  // Özgün (ham) hata. İstemciye ASLA gönderilmez; yalnızca log ve teşhis için zincirde tutulur.
  cause?: unknown;
}

// İstemciye güvenli, bilinen bir hatayı temsil eder. Ham veri tabanı hatası
// bu sınıfa mesaj olarak taşınmaz; PostgreSQL hataları pg-error-map.ts ile çevrilir
// ve özgün hata yalnızca cause alanında kalır.
export class AppError extends Error {
  readonly httpDurum: number;
  readonly kod: HataKodu;
  readonly alanlar: Alanlar;

  constructor({ httpDurum, kod, mesaj, alanlar = {}, cause }: AppErrorParametreleri) {
    super(mesaj, { cause });
    this.name = 'AppError';
    this.httpDurum = httpDurum;
    this.kod = kod;
    this.alanlar = alanlar;
  }
}

export function gecersizIstek(mesaj: string = MESAJ.genel.gecersizIstek): AppError {
  return new AppError({ httpDurum: 400, kod: 'GECERSIZ_ISTEK', mesaj });
}

export function kayitBulunamadi(mesaj: string): AppError {
  return new AppError({ httpDurum: 404, kod: 'KAYIT_BULUNAMADI', mesaj });
}

export function dogrulamaHatasi(alanlar: Alanlar = {}): AppError {
  return new AppError({
    httpDurum: 422,
    kod: 'DOGRULAMA_HATASI',
    mesaj: MESAJ.genel.dogrulama,
    alanlar,
  });
}

export function dogrulamaHatasiMesajli(mesaj: string, alanlar: Alanlar = {}): AppError {
  return new AppError({ httpDurum: 422, kod: 'DOGRULAMA_HATASI', mesaj, alanlar });
}

export function isKuraliIhlali(mesaj: string, alanlar: Alanlar = {}): AppError {
  return new AppError({ httpDurum: 422, kod: 'IS_KURALI_IHLALI', mesaj, alanlar });
}

export function benzersizCakisma(mesaj: string, alanlar: Alanlar = {}): AppError {
  return new AppError({ httpDurum: 409, kod: 'BENZERSIZ_CAKISMA', mesaj, alanlar });
}

export function kullanimda(mesaj: string): AppError {
  return new AppError({ httpDurum: 409, kod: 'KULLANIMDA', mesaj });
}

export function durumCakismasi(mesaj: string): AppError {
  return new AppError({ httpDurum: 409, kod: 'DURUM_CAKISMASI', mesaj });
}

export function eszamanliIslem(): AppError {
  return new AppError({
    httpDurum: 409,
    kod: 'ESZAMANLI_ISLEM',
    mesaj: MESAJ.genel.eszamanliIslem,
  });
}

// 55P03: kilit beklemesi lock_timeout'u aştı. Kodu ESZAMANLI_ISLEM (409) ile paylaşır
// (yeni hata kodu eklemek sözleşme değişikliğidir); mesaj kilit durumunu ayrıca belirtir.
export function kilitZamanAsimi(): AppError {
  return new AppError({
    httpDurum: 409,
    kod: 'ESZAMANLI_ISLEM',
    mesaj: MESAJ.genel.kilitZamanAsimi,
  });
}

export function icerikCokBuyuk(): AppError {
  return new AppError({
    httpDurum: 413,
    kod: 'ICERIK_COK_BUYUK',
    mesaj: MESAJ.genel.icerikCokBuyuk,
  });
}

export function veritabaniErisilemiyor(): AppError {
  return new AppError({
    httpDurum: 503,
    kod: 'VERITABANI_ERISILEMIYOR',
    mesaj: MESAJ.genel.veritabaniErisilemiyor,
  });
}

export function sunucuHatasi(): AppError {
  return new AppError({
    httpDurum: 500,
    kod: 'SUNUCU_HATASI',
    mesaj: MESAJ.genel.sunucuHatasi,
  });
}

// --- Kimlik doğrulama ve yetkilendirme hataları (docs/api/kimlik-ve-yetki-api.md 7) ---
// 401 yanıtlarında `alanlar` her zaman boştur: hangi alanın hatalı olduğu ima edilmez.

export function kimlikDogrulanmadi(): AppError {
  return new AppError({
    httpDurum: 401,
    kod: 'KIMLIK_DOGRULANMADI',
    mesaj: MESAJ.oturum.kimlikDogrulanmadi,
  });
}

// Kullanıcı yok, şifre yanlış, hesap pasif ve demo koruması AYNI yanıtı verir (hesap varlığı sızmaz).
export function girisBasarisiz(): AppError {
  return new AppError({
    httpDurum: 401,
    kod: 'GIRIS_BASARISIZ',
    mesaj: MESAJ.oturum.girisBasarisiz,
  });
}

export function yetkisiz(): AppError {
  return new AppError({ httpDurum: 403, kod: 'YETKISIZ', mesaj: MESAJ.oturum.yetkisiz });
}

export function sifreDegistirilmeli(): AppError {
  return new AppError({
    httpDurum: 403,
    kod: 'SIFRE_DEGISTIRILMELI',
    mesaj: MESAJ.oturum.sifreDegistirilmeli,
  });
}

export function csrfGecersiz(): AppError {
  return new AppError({ httpDurum: 403, kod: 'CSRF_GECERSIZ', mesaj: MESAJ.oturum.csrfGecersiz });
}

export function cokFazlaIstek(): AppError {
  return new AppError({
    httpDurum: 429,
    kod: 'COK_FAZLA_ISTEK',
    mesaj: MESAJ.oturum.cokFazlaIstek,
  });
}
