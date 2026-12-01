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
  YETKISIZ: 'Bu işlem için yetkiniz yok',
};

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
      mesaj: 'İstek zaman aşımına uğradı veya iptal edildi. Lütfen tekrar deneyin.',
      agHatasiMi: true,
    });
  }
  if (hata instanceof TypeError) {
    return new ApiIstemciHatasi({
      httpDurum: 0,
      kod: 'AG_HATASI',
      mesaj:
        'API sunucusuna ulaşılamadı. Arka uç servisinin (http://127.0.0.1:3000) çalıştığından emin olun.',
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
