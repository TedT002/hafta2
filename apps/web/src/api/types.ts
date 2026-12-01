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
  | 'YETKISIZ';

export type AlanHatalari = Record<string, string>;

export interface ApiHataYaniti {
  hata: {
    kod: string;
    mesaj: string;
    alanlar?: AlanHatalari;
  };
}

export interface SayfaBilgisi {
  limit: number;
  offset: number;
  toplam: number;
}

export interface SayfaliYanit<T> {
  veri: T[];
  sayfalama: SayfaBilgisi;
}

// Sözlük uçları (/sektorler, /yetkinlik-kategorileri) sayfalamasız `{ veri: [...] }` zarfı döndürür.
export interface SozlukYaniti<T> {
  veri: T[];
}

export interface SaglikYaniti {
  durum: 'ok' | 'hata';
  veritabani: 'ok' | 'erisilemiyor';
}

export interface SektorDTO {
  sektor_id: number;
  ad: string;
  aciklama: string | null;
}

export interface FirmaDTO {
  firma_id: number;
  kullanici_id: number;
  ad: string;
  sehir: string | null;
  web_sitesi: string | null;
  aciklama: string | null;
  sektor_id: number | null;
  sektor_ad: string | null;
  aktif_mi: boolean;
}

export interface FirmaKayitGovde {
  kullanici_adi: string;
  eposta: string;
  sifre: string;
  ad: string;
  sehir?: string | null;
  web_sitesi?: string | null;
  aciklama?: string | null;
}

export interface FirmaGuncellemeGovde {
  ad?: string;
  sehir?: string | null;
  web_sitesi?: string | null;
  aciklama?: string | null;
  sektor_id?: number;
}

export interface FirmaPasiflestirSonucu {
  firma: FirmaDTO;
  etkilenen: {
    pozisyon_pasiflesen: number;
    basvuru_reddedilen: number;
  };
}

export interface KategoriDTO {
  kategori_id: number;
  ad: string;
}

export interface YetkinlikDTO {
  yetkinlik_id: number;
  kategori_id: number;
  kategori_ad: string;
  ad: string;
  aciklama: string | null;
}

export interface YetkinlikOlusturGovde {
  ad: string;
  kategori_id: number;
  aciklama?: string | null;
}

export interface YetkinlikGuncellemeGovde {
  ad?: string;
  kategori_id?: number;
  aciklama?: string | null;
}

export type StajDurum = 'planlandi' | 'devam_ediyor' | 'tamamlandi' | 'iptal';

export interface StajDTO {
  staj_id: number;
  durum: StajDurum;
  baslangic_tarihi: string;
  bitis_tarihi: string | null;
  basvuru: {
    basvuru_id: number;
    karar_tarihi: string;
  };
  ogrenci: {
    ogrenci_id: number;
    ad: string;
    soyad: string;
    ogrenci_no: string;
  };
  pozisyon: {
    pozisyon_id: number;
    baslik: string;
  };
  firma: {
    firma_id: number;
    ad: string;
  };
}

export interface StajOlusturGovde {
  basvuru_id: number;
  baslangic_tarihi: string;
  bitis_tarihi?: string | null;
  karar_aciklama?: string | null;
}

export interface StajGuncellemeGovde {
  baslangic_tarihi?: string;
  bitis_tarihi?: string | null;
  durum?: StajDurum;
}
