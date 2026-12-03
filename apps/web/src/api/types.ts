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
  | 'GIRIS_BASARISIZ'
  | 'YETKISIZ'
  | 'SIFRE_DEGISTIRILMELI'
  | 'CSRF_GECERSIZ'
  | 'COK_FAZLA_ISTEK';

export type KullaniciRolu = 'ogrenci' | 'firma' | 'koordinator';

/** Oturum DTO'su (kimlik-ve-yetki-api 5.1). `csrf_token` yalnızca bellekte tutulur. */
export interface OturumDTO {
  kullanici_id: number;
  rol: KullaniciRolu;
  gorunen_ad: string;
  ogrenci_id: number | null;
  firma_id: number | null;
  koordinator_id: number | null;
  sifre_degistirilmeli: boolean;
  son_kullanma: string;
  csrf_token: string;
}

export interface GirisGovdesi {
  kullanici_adi: string;
  sifre: string;
}

export interface SifreDegistirGovdesi {
  mevcut_sifre: string;
  yeni_sifre: string;
  yeni_sifre_tekrar: string;
}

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

/** `POST /firmalar` yanıtı: kayıt olanın kendi hesabı için `kullanici_id` de döner (diğer firma yanıtlarında yok). */
export interface FirmaKayitDTO extends FirmaDTO {
  kullanici_id: number;
}

export interface FirmaDTO {
  firma_id: number;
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

/** `POST /ogrenciler` gövdesi (basvuru-ve-kayit-api 7). `rol`/`koordinator_id` gönderilmez (422). */
export interface OgrenciKayitGovde {
  kullanici_adi: string;
  eposta: string;
  sifre: string;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
}

/** `POST /ogrenciler` yanıtı; kullanıcı adı/e-posta/şifre içermez (NFR-09). */
export interface OgrenciKayitDTO {
  ogrenci_id: number;
  kullanici_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  koordinator: { koordinator_id: number; ad: string; soyad: string };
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

// ---------------------------------------------------------------------------
// P2-11: Pozisyon araması ve öğrenci filtreleme (docs/api/sorgu-ve-rapor-api.md Bölüm 3, 4)
// ---------------------------------------------------------------------------

export type CalismaSekli = 'yerinde' | 'uzaktan' | 'hibrit';
export type PozisyonTuru = 'staj' | 'giris_seviyesi';
export type BeklentiOnemi = 'zorunlu' | 'tercih';

export interface SektorOzet {
  sektor_id: number;
  ad: string;
}

export interface OgrenciOzet {
  ogrenci_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
}

/** Sunucuya gönderilen pozisyon filtreleri; tanımsız alan istekte yer almaz. */
export interface PozisyonFiltresi {
  sektor_id?: number;
  firma_id?: number;
  yetkinlik_id?: number;
  seviye_id?: number;
  calisma_sekli?: CalismaSekli;
  pozisyon_turu?: PozisyonTuru;
  sehir?: string;
  ara?: string;
}

export interface SayfaParametreleri {
  limit?: number;
  offset?: number;
}

export interface PozisyonOzetDTO {
  pozisyon_id: number;
  baslik: string;
  pozisyon_turu: PozisyonTuru;
  calisma_sekli: CalismaSekli;
  sehir: string | null;
  olusturma_tarihi: string;
  firma: { firma_id: number; ad: string };
  sektor: SektorOzet;
  yetkinlikler: { yetkinlik_id: number; ad: string; onem: BeklentiOnemi }[];
}

export interface PozisyonBeklentisiDTO {
  yetkinlik_id: number;
  yetkinlik: string;
  kategori: string;
  min_seviye_id: number;
  min_seviye: string;
  min_onay_duzeyi_id: number;
  min_onay_duzeyi: string;
  onem: BeklentiOnemi;
}

export interface PozisyonDetayDTO {
  pozisyon_id: number;
  baslik: string;
  aciklama: string | null;
  pozisyon_turu: PozisyonTuru;
  calisma_sekli: CalismaSekli;
  sehir: string | null;
  olusturma_tarihi: string;
  firma: {
    firma_id: number;
    ad: string;
    sehir: string | null;
    web_sitesi: string | null;
    aciklama: string | null;
  };
  sektor: SektorOzet;
  beklentiler: PozisyonBeklentisiDTO[];
}

/**
 * Öğrenci listesi filtresi. `koordinator_id` YOKTUR: koordinatör kapsamı oturumdan gelir
 * (API sorgudaki değeri yok sayar; #22 kimlik-ve-yetki-api 6.7).
 */
export interface OgrenciFiltresi {
  yetkinlik_id?: number;
  min_seviye_id?: number;
  min_onay_duzeyi_id?: number;
  ara?: string;
}

export interface EslesenKayitDTO {
  yetkinlik_id: number;
  yetkinlik: string;
  seviye_id: number;
  seviye: string;
  onay_duzeyi_id: number;
  onay_duzeyi: string;
}

export interface OgrenciListeDTO extends OgrenciOzet {
  koordinator: { koordinator_id: number; ad: string; soyad: string };
  eslesen_kayit: EslesenKayitDTO | null;
}

// ---------------------------------------------------------------------------
// P2-12: sektör beklentisi, karşılaştırma ve talep raporu (docs/api/sorgu-ve-rapor-api.md Bölüm 2.5, 5)
// ---------------------------------------------------------------------------

/** Boş rapor sonucu hata değildir; nedeni `bilgi` taşır (Bölüm 2.5). */
export type RaporBilgiKodu =
  'AKTIF_POZISYON_YOK' | 'ESIK_GECEN_YETKINLIK_YOK' | 'YETKINLIK_BEKLENTISI_YOK';

export interface RaporBilgisi {
  kod: RaporBilgiKodu;
  mesaj: string;
}

export interface SektorBeklentiSatiri {
  yetkinlik_id: number;
  yetkinlik: string;
  pozisyon_sayisi: number;
  /** Yüzde cinsinden, en fazla bir ondalık (70 -> %70,0 gösterimi istemcinin işi). */
  pozisyon_orani: number;
  beklenen_seviye_id: number;
  beklenen_seviye: string;
}

export interface SektorBeklentiDTO {
  sektor: SektorOzet;
  aktif_pozisyon_sayisi: number;
  esik_yuzde: number;
  veri: SektorBeklentiSatiri[];
  bilgi: RaporBilgisi | null;
}

export type KarsilastirmaSonucu = 'Karşılanıyor' | 'Seviye yetersiz' | 'Eksik';

export interface KarsilastirmaSatiri {
  yetkinlik_id: number;
  yetkinlik: string;
  pozisyon_orani: number;
  beklenen_seviye: string;
  /** `Eksik` satırında null. */
  ogrenci_seviyesi: string | null;
  /** `Eksik` satırında null. */
  onay_duzeyi: string | null;
  sonuc: KarsilastirmaSonucu;
}

export interface KarsilastirmaOzeti {
  toplam: number;
  karsilanan: number;
  seviye_yetersiz: number;
  eksik: number;
}

export interface SektorKarsilastirmaDTO {
  ogrenci: OgrenciOzet & { aktif_mi: boolean };
  sektor: SektorOzet;
  aktif_pozisyon_sayisi: number;
  esik_yuzde: number;
  ozet: KarsilastirmaOzeti;
  veri: KarsilastirmaSatiri[];
  bilgi: RaporBilgisi | null;
}

export interface TalepRaporuSatiri {
  yetkinlik_id: number;
  yetkinlik: string;
  kategori: string;
  pozisyon_sayisi: number;
  oran: number;
  en_sik_min_seviye_id: number;
  en_sik_min_seviye: string;
}

export interface TalepRaporuDTO {
  /** Sektör seçili değilse `sektor` null. */
  kapsam: { sektor: SektorOzet | null; aktif_pozisyon_sayisi: number };
  veri: TalepRaporuSatiri[];
  bilgi: RaporBilgisi | null;
}
