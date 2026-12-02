import type { AlanHatalari, HataKodu } from '../api/types';

export const HATA_BASLIKLARI: Readonly<Record<HataKodu, string>> = {
  GECERSIZ_ISTEK: 'Geçersiz istek',
  KAYIT_BULUNAMADI: 'Kayıt bulunamadı',
  YOL_BULUNAMADI: 'Adres bulunamadı',
  YONTEM_DESTEKLENMIYOR: 'İşlem desteklenmiyor',
  BENZERSIZ_CAKISMA: 'Kayıt çakışması',
  KULLANIMDA: 'Kayıt kullanımda olduğu için silinemez',
  DURUM_CAKISMASI: 'Durum geçişi geçersiz',
  ESZAMANLI_ISLEM: 'Eşzamanlı işlem çakışması',
  ICERIK_COK_BUYUK: 'Gönderilen veri çok büyük',
  DOGRULAMA_HATASI: 'Form doğrulama hatası',
  IS_KURALI_IHLALI: 'İş kuralı ihlali',
  SUNUCU_HATASI: 'Sunucu hatası',
  VERITABANI_ERISILEMIYOR: 'Veri tabanına erişilemiyor',
  KIMLIK_DOGRULANMADI: 'Oturum gerekli',
  GIRIS_BASARISIZ: 'Giriş yapılamadı',
  YETKISIZ: 'Bu işlem için yetkiniz yok',
  SIFRE_DEGISTIRILMELI: 'Şifre değişikliği gerekli',
  CSRF_GECERSIZ: 'İstek doğrulanamadı',
  COK_FAZLA_ISTEK: 'Çok fazla deneme',
};

export const AG_HATASI_MESAJI = 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.';
export const FORM_HATASI_MESAJI = 'Formdaki hatalı alanları düzeltin.';

export interface ApiIstemciHatasiParametreleri {
  httpDurum: number;
  kod: string;
  mesaj: string;
  alanlar?: AlanHatalari;
  agHatasiMi?: boolean;
}

export class ApiIstemciHatasi extends Error {
  readonly httpDurum: number;
  readonly kod: string;
  readonly alanlar: AlanHatalari;
  readonly agHatasiMi: boolean;

  constructor({
    httpDurum,
    kod,
    mesaj,
    alanlar = {},
    agHatasiMi = false,
  }: ApiIstemciHatasiParametreleri) {
    super(mesaj);
    this.name = 'ApiIstemciHatasi';
    this.httpDurum = httpDurum;
    this.kod = kod;
    this.alanlar = alanlar;
    this.agHatasiMi = agHatasiMi;
  }
}

export function hataBasligiGetir(kod: string): string {
  if (Object.hasOwn(HATA_BASLIKLARI, kod)) {
    return HATA_BASLIKLARI[kod as HataKodu];
  }
  if (kod === 'AG_HATASI') {
    return 'Sunucuya bağlanılamadı';
  }
  return 'Beklenmeyen bir hata oluştu';
}

export function hatayiNormalizeEt(hata: unknown): ApiIstemciHatasi {
  if (hata instanceof ApiIstemciHatasi) {
    return hata;
  }
  if (hata instanceof DOMException && hata.name === 'AbortError') {
    return new ApiIstemciHatasi({
      httpDurum: 0,
      kod: 'AG_HATASI',
      mesaj: 'İstek tamamlanamadı. Lütfen tekrar deneyin.',
      agHatasiMi: true,
    });
  }
  if (hata instanceof TypeError) {
    return new ApiIstemciHatasi({
      httpDurum: 0,
      kod: 'AG_HATASI',
      // Son kullanıcı metni: adres/port gibi geliştirici ayrıntısı içermez.
      mesaj: AG_HATASI_MESAJI,
      agHatasiMi: true,
    });
  }
  if (hata instanceof Error) {
    return new ApiIstemciHatasi({
      httpDurum: 0,
      kod: 'BILINMEYEN_HATA',
      mesaj: hata.message || 'Beklenmeyen bir hata oluştu.',
    });
  }
  return new ApiIstemciHatasi({
    httpDurum: 0,
    kod: 'BILINMEYEN_HATA',
    mesaj: 'Beklenmeyen bir hata oluştu.',
  });
}

/**
 * Hata kutusunda görünen kullanıcı mesajı.
 * - Alan hatası varsa kutuda yalnızca genel yönlendirme gösterilir; ayrıntı alanın altındadır
 *   (aynı bilgiyi iki yerde göstermek ekran okuyucuda da tekrar eder).
 * - `_genel` gibi alana bağlanamayan (alt çizgiyle başlayan) anahtarlar alan sayılmaz;
 *   mesajları kutuda kalır, yoksa kullanıcı sebebi hiç göremezdi.
 */
export function kullaniciMesaji(hata: ApiIstemciHatasi): string {
  const anahtarlar = Object.keys(hata.alanlar);
  if (anahtarlar.some((a) => !a.startsWith('_'))) {
    return FORM_HATASI_MESAJI;
  }
  const genel = anahtarlar.map((a) => hata.alanlar[a]).find((m) => m !== undefined && m !== '');
  return genel ?? hata.message;
}

/** Alan altında gösterilecek hatalar: yalnızca bir form alanına bağlanabilenler. */
export function alanaBagliHatalar(alanlar: AlanHatalari): AlanHatalari {
  return Object.fromEntries(
    Object.entries(alanlar).filter(([anahtar]) => !anahtar.startsWith('_')),
  );
}

/** `<details>` içinde gösterilen teknik ayrıntı (destek talebinde işe yarar). */
export function teknikAyrinti(hata: ApiIstemciHatasi): string {
  return hata.httpDurum > 0 ? `${hata.kod} · HTTP ${String(hata.httpDurum)}` : hata.kod;
}
