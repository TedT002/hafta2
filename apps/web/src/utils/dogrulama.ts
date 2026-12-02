import type { AlanHatalari, StajDurum } from '../api/types';

const EPOSTA_DESENI = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TARIH_DESENI = /^\d{4}-\d{2}-\d{2}$/;

export interface FirmaKayitFormDegerleri {
  kullanici_adi: string;
  eposta: string;
  sifre: string;
  ad: string;
  sehir: string;
  web_sitesi: string;
  aciklama: string;
}

export interface OgrenciKayitFormDegerleri {
  kullanici_adi: string;
  eposta: string;
  sifre: string;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  /** Seçimden gelen metin: '' | '1'..'4'. */
  sinif: string;
}

export interface FirmaGuncelleFormDegerleri {
  ad: string;
  sehir: string;
  web_sitesi: string;
  aciklama: string;
  sektor_id: string;
}

export interface YetkinlikFormDegerleri {
  ad: string;
  kategori_id: string;
  aciklama: string;
}

export interface StajOlusturFormDegerleri {
  basvuru_id: string;
  baslangic_tarihi: string;
  bitis_tarihi: string;
  karar_aciklama: string;
}

export interface StajGuncelleFormDegerleri {
  baslangic_tarihi: string;
  bitis_tarihi: string;
  durum: StajDurum;
}

// ---------------------------------------------------------------------------
// Sunucu şemalarıyla eşit kurallar (apps/api/src/validation/ortak.ts ve modules/*/**.schemas.ts).
// İstemci doğrulaması yalnızca kullanıcıya hızlı geri bildirim içindir; asıl denetim sunucudadır.
// Sunucu kuralları değişirse BURASI da güncellenmeli (testler sınırları sabitler).
// ---------------------------------------------------------------------------

/** Sunucudaki KULLANICI_ADI_KALIBI ile aynı: 3-50 karakter, ilk/son harf-rakam, ardışık nokta yok. */
export const KULLANICI_ADI_KALIBI = /^[a-z0-9](?:[a-z0-9_-]|\.(?!\.)){1,48}[a-z0-9]$/;

// Görünen metinde kontrol (Cc), biçim (Cf: sıfır genişlikli/yön değiştirici), yalnız surrogate (Cs),
// satır/paragraf ayırıcı (Zl/Zp) ve özel kullanım (Co) karakterleri reddedilir; çok satırlı
// alanlarda yalnızca \n, \r, \t serbesttir.
const YASAKLI_TEK_SATIR = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Co}]/u;
const YASAKLI_COK_SATIR = /(?![\t\n\r])\p{Cc}|[\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Co}]/u;

export function gorunenMetinTemizMi(deger: string, cokSatirli = false): boolean {
  return (
    !deger.includes('\u0000') && !(cokSatirli ? YASAKLI_COK_SATIR : YASAKLI_TEK_SATIR).test(deger)
  );
}

/** bcrypt 72 bayt sınırı karakter değil UTF-8 bayt sayar; "ğ", emoji vb. 2-4 bayttır. */
export function utf8BaytSayisi(metin: string): number {
  return new TextEncoder().encode(metin).length;
}

export function webAdresiGecerliMi(deger: string): boolean {
  try {
    const url = new URL(deger);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * URL içinde kullanıcı adı/parola ("https://kullanici:parola@site.com") reddedilir: parola
 * herkese açık profilde görünürdü ve "banka.com@kotu.example" klasik bir oltalama hilesidir.
 * Ham metindeki yetki bölümü de taranır; çünkü ayrıştırıcı "https://@site.com" biçimini gizler.
 */
export function urlKimlikBilgisiVarMi(deger: string): boolean {
  try {
    const url = new URL(deger);
    if (url.username !== '' || url.password !== '') {
      return true;
    }
  } catch {
    return false;
  }
  return /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*@/i.test(deger);
}

/** Boş değer geçerlidir (web sitesi isteğe bağlıdır). Sunucudaki sıra: karakter, uzunluk, biçim, kimlik bilgisi. */
export function webSitesiHatasi(ham: string): string | undefined {
  const deger = ham.trim();
  if (deger.length === 0) {
    return undefined;
  }
  if (!gorunenMetinTemizMi(deger)) {
    return 'Web sitesi geçersiz karakter içeriyor.';
  }
  if (deger.length > 255) {
    return 'Web sitesi en fazla 255 karakter olabilir.';
  }
  if (!webAdresiGecerliMi(deger)) {
    return 'Web sitesi http:// veya https:// ile başlamalıdır.';
  }
  if (urlKimlikBilgisiVarMi(deger)) {
    return 'Web sitesi kullanıcı adı veya parola içeremez.';
  }
  return undefined;
}

/** Zorunlu olmayan metin alanı için ortak sınır denetimi (trim sonrası uzunluk + karakter kümesi). */
function metinHatasi(
  ham: string,
  etiket: string,
  enFazla: number,
  cokSatirli = false,
): string | undefined {
  const deger = ham.trim();
  if (!gorunenMetinTemizMi(deger, cokSatirli)) {
    return `${etiket} geçersiz karakter içeriyor.`;
  }
  if (deger.length > enFazla) {
    return `${etiket} en fazla ${String(enFazla)} karakter olabilir.`;
  }
  return undefined;
}

function kullaniciAdiHatasi(ham: string): string | undefined {
  const deger = ham.trim();
  if (deger.length === 0) {
    return 'Kullanıcı adı zorunludur.';
  }
  if (deger.length < 3) {
    return 'Kullanıcı adı en az 3 karakter olmalıdır.';
  }
  if (deger.length > 50) {
    return 'Kullanıcı adı en fazla 50 karakter olabilir.';
  }
  if (!KULLANICI_ADI_KALIBI.test(deger)) {
    return 'Kullanıcı adı küçük harf veya rakamla başlayıp bitmeli; yalnızca küçük harf (a-z), rakam, nokta, alt çizgi ve tire içerebilir; ardışık nokta kullanılamaz.';
  }
  return undefined;
}

function sifreHatasi(sifre: string): string | undefined {
  // Şifre trim EDİLMEZ: baştaki/sondaki boşluk parolanın parçasıdır (sunucuyla aynı).
  if (sifre.includes('\u0000')) {
    return 'Şifre geçersiz karakter içeriyor.';
  }
  if (Array.from(sifre).length < 8) {
    return 'Şifre en az 8 karakter olmalıdır.';
  }
  if (utf8BaytSayisi(sifre) > 72) {
    return 'Şifre en fazla 72 bayt (UTF-8) olabilir; Türkçe harf ve emoji birden çok bayt sayılır.';
  }
  return undefined;
}

export function takvimTarihiGecerliMi(deger: string): boolean {
  if (!TARIH_DESENI.test(deger)) {
    return false;
  }
  const parcalar = deger.split('-').map(Number);
  const yil = parcalar[0];
  const ay = parcalar[1];
  const gun = parcalar[2];
  if (yil === undefined || ay === undefined || gun === undefined) {
    return false;
  }
  const tarih = new Date(Date.UTC(yil, ay - 1, gun));
  return (
    tarih.getUTCFullYear() === yil && tarih.getUTCMonth() === ay - 1 && tarih.getUTCDate() === gun
  );
}

export function pozitifTamSayiMi(deger: string, ustSinir = 2147483647): number | null {
  const temiz = deger.trim();
  if (!/^\d+$/.test(temiz)) {
    return null;
  }
  const sayi = Number(temiz);
  if (!Number.isSafeInteger(sayi) || sayi < 1 || sayi > ustSinir) {
    return null;
  }
  return sayi;
}

/** Boş olmayan hata varsa alanı kaydeder (undefined değerler sonuca girmez). */
function hataYaz(hatalar: AlanHatalari, alan: string, mesaj: string | undefined): void {
  if (mesaj !== undefined) {
    hatalar[alan] = mesaj;
  }
}

function adHatasi(
  ham: string,
  etiket: string,
  enFazla: number,
  bosMesaji: string,
): string | undefined {
  if (ham.trim().length === 0) {
    return bosMesaji;
  }
  return metinHatasi(ham, etiket, enFazla);
}

export function firmaKayitDogrula(form: FirmaKayitFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};
  const eposta = form.eposta.trim();

  hataYaz(hatalar, 'kullanici_adi', kullaniciAdiHatasi(form.kullanici_adi));

  if (eposta.length === 0) {
    hatalar.eposta = 'E-posta adresi zorunludur.';
  } else if (!EPOSTA_DESENI.test(eposta) || eposta.length > 255) {
    hatalar.eposta = 'Geçerli bir e-posta adresi girin.';
  }

  hataYaz(hatalar, 'sifre', sifreHatasi(form.sifre));
  hataYaz(hatalar, 'ad', adHatasi(form.ad, 'Firma adı', 150, 'Firma adı zorunludur.'));
  hataYaz(hatalar, 'sehir', metinHatasi(form.sehir, 'Şehir adı', 50));
  hataYaz(hatalar, 'web_sitesi', webSitesiHatasi(form.web_sitesi));
  hataYaz(hatalar, 'aciklama', metinHatasi(form.aciklama, 'Açıklama', 5000, true));

  return hatalar;
}

/**
 * Öğrenci kaydı (basvuru-ve-kayit-api 7): kullanıcı adı/e-posta/şifre kuralları firma kaydıyla
 * aynıdır; ogrenci_no 1-20, ad/soyad 1-50, bölüm 1-100 (trim sonrası), sınıf 1..4.
 */
export function ogrenciKayitDogrula(form: OgrenciKayitFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};
  const eposta = form.eposta.trim();

  hataYaz(hatalar, 'kullanici_adi', kullaniciAdiHatasi(form.kullanici_adi));

  if (eposta.length === 0) {
    hatalar.eposta = 'E-posta adresi zorunludur.';
  } else if (!EPOSTA_DESENI.test(eposta) || eposta.length > 255) {
    hatalar.eposta = 'Geçerli bir e-posta adresi girin.';
  }

  hataYaz(hatalar, 'sifre', sifreHatasi(form.sifre));
  hataYaz(
    hatalar,
    'ogrenci_no',
    adHatasi(form.ogrenci_no, 'Öğrenci numarası', 20, 'Öğrenci numarası zorunludur.'),
  );
  hataYaz(hatalar, 'ad', adHatasi(form.ad, 'Ad', 50, 'Ad zorunludur.'));
  hataYaz(hatalar, 'soyad', adHatasi(form.soyad, 'Soyad', 50, 'Soyad zorunludur.'));
  hataYaz(hatalar, 'bolum', adHatasi(form.bolum, 'Bölüm', 100, 'Bölüm zorunludur.'));

  const sinif = pozitifTamSayiMi(form.sinif, 4);
  if (form.sinif.trim() === '') {
    hatalar.sinif = 'Sınıf seçimi zorunludur.';
  } else if (sinif === null) {
    hatalar.sinif = 'Sınıf 1 ile 4 arasında olmalıdır.';
  }

  return hatalar;
}

export function firmaGuncelleDogrula(form: FirmaGuncelleFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};
  const sektorId = form.sektor_id.trim();

  hataYaz(hatalar, 'ad', adHatasi(form.ad, 'Firma adı', 150, 'Firma adı boş bırakılamaz.'));
  hataYaz(hatalar, 'sehir', metinHatasi(form.sehir, 'Şehir adı', 50));
  hataYaz(hatalar, 'web_sitesi', webSitesiHatasi(form.web_sitesi));
  hataYaz(hatalar, 'aciklama', metinHatasi(form.aciklama, 'Açıklama', 5000, true));

  if (sektorId.length > 0 && pozitifTamSayiMi(sektorId, 32767) === null) {
    hatalar.sektor_id = 'Geçerli bir sektör seçin.';
  }

  return hatalar;
}

export function yetkinlikFormDogrula(form: YetkinlikFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};

  hataYaz(hatalar, 'ad', adHatasi(form.ad, 'Yetkinlik adı', 100, 'Yetkinlik adı zorunludur.'));

  if (pozitifTamSayiMi(form.kategori_id, 32767) === null) {
    hatalar.kategori_id = 'Kategori seçimi zorunludur.';
  }

  hataYaz(hatalar, 'aciklama', metinHatasi(form.aciklama, 'Açıklama', 5000, true));

  return hatalar;
}

export function stajOlusturDogrula(form: StajOlusturFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};

  if (pozitifTamSayiMi(form.basvuru_id) === null) {
    hatalar.basvuru_id = 'Başvuru ID pozitif bir tam sayı olmalıdır.';
  }

  if (!takvimTarihiGecerliMi(form.baslangic_tarihi)) {
    hatalar.baslangic_tarihi = 'Başlangıç tarihi YYYY-AA-GG biçiminde olmalıdır.';
  }

  if (form.bitis_tarihi.trim().length > 0) {
    if (!takvimTarihiGecerliMi(form.bitis_tarihi)) {
      hatalar.bitis_tarihi = 'Bitiş tarihi YYYY-AA-GG biçiminde olmalıdır.';
    } else if (
      takvimTarihiGecerliMi(form.baslangic_tarihi) &&
      form.bitis_tarihi < form.baslangic_tarihi
    ) {
      hatalar.bitis_tarihi = 'Bitiş tarihi başlangıç tarihinden önce olamaz.';
    }
  }

  hataYaz(
    hatalar,
    'karar_aciklama',
    metinHatasi(form.karar_aciklama, 'Karar açıklaması', 2000, true),
  );

  return hatalar;
}

const DURUM_GECISLERI: Readonly<Record<StajDurum, readonly StajDurum[]>> = {
  planlandi: ['devam_ediyor', 'iptal'],
  devam_ediyor: ['tamamlandi', 'iptal'],
  tamamlandi: [],
  iptal: [],
};

export function gecerliSonrakiDurumlar(mevcutDurum: StajDurum): readonly StajDurum[] {
  return DURUM_GECISLERI[mevcutDurum];
}

export function stajGuncelleDogrula(
  mevcutDurum: StajDurum,
  form: StajGuncelleFormDegerleri,
): AlanHatalari {
  const hatalar: AlanHatalari = {};

  if (!takvimTarihiGecerliMi(form.baslangic_tarihi)) {
    hatalar.baslangic_tarihi = 'Başlangıç tarihi YYYY-AA-GG biçiminde olmalıdır.';
  }

  const bitis = form.bitis_tarihi.trim();
  if (bitis.length > 0) {
    if (!takvimTarihiGecerliMi(bitis)) {
      hatalar.bitis_tarihi = 'Bitiş tarihi YYYY-AA-GG biçiminde olmalıdır.';
    } else if (takvimTarihiGecerliMi(form.baslangic_tarihi) && bitis < form.baslangic_tarihi) {
      hatalar.bitis_tarihi = 'Bitiş tarihi başlangıç tarihinden önce olamaz.';
    }
  }

  if (form.durum !== mevcutDurum) {
    const izinli = gecerliSonrakiDurumlar(mevcutDurum);
    if (!izinli.includes(form.durum)) {
      hatalar.durum = 'Seçilen durum geçişine izin verilmiyor.';
    }
  }

  if (form.durum === 'tamamlandi' && bitis.length === 0) {
    hatalar.bitis_tarihi = 'Tamamlanan staj için bitiş tarihi zorunludur.';
  }

  return hatalar;
}

export interface SifreDegistirFormDegerleri {
  mevcut_sifre: string;
  yeni_sifre: string;
  yeni_sifre_tekrar: string;
}

/**
 * Şifre değiştirme ön denetimi (kimlik-ve-yetki-api 5.5, FR-03): sunucuyla aynı kurallar.
 * Sunucu yine de son sözü söyler; buradaki amaç gereksiz isteği ve bekleme süresini önlemektir.
 * Şifreler trim EDİLMEZ.
 */
export function sifreDegistirDogrula(form: SifreDegistirFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};

  if (form.mevcut_sifre.length === 0) {
    hatalar.mevcut_sifre = 'Mevcut şifre zorunludur.';
  } else if (utf8BaytSayisi(form.mevcut_sifre) > 72) {
    hatalar.mevcut_sifre = 'Şifre en fazla 72 bayt (UTF-8) olabilir.';
  }

  hataYaz(hatalar, 'yeni_sifre', sifreHatasi(form.yeni_sifre));
  if (hatalar.yeni_sifre === undefined && form.yeni_sifre === form.mevcut_sifre) {
    hatalar.yeni_sifre = 'Yeni şifre mevcut şifreden farklı olmalıdır.';
  }

  if (form.yeni_sifre_tekrar.length === 0) {
    hatalar.yeni_sifre_tekrar = 'Yeni şifreyi tekrar girin.';
  } else if (form.yeni_sifre_tekrar !== form.yeni_sifre) {
    hatalar.yeni_sifre_tekrar = 'Şifreler eşleşmiyor.';
  }

  return hatalar;
}

/** Giriş formu ön denetimi: yalnızca "boş olmasın"; kural ayrıntısı sızdırılmaz. */
export function girisDogrula(kullaniciAdi: string, sifre: string): AlanHatalari {
  const hatalar: AlanHatalari = {};
  if (kullaniciAdi.trim().length === 0) {
    hatalar.kullanici_adi = 'Kullanıcı adı zorunludur.';
  }
  if (sifre.length === 0) {
    hatalar.sifre = 'Şifre zorunludur.';
  }
  return hatalar;
}
