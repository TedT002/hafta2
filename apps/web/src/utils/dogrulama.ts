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

export function webAdresiGecerliMi(deger: string): boolean {
  try {
    const url = new URL(deger);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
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

export function firmaKayitDogrula(form: FirmaKayitFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};
  const kullaniciAdi = form.kullanici_adi.trim();
  const eposta = form.eposta.trim();
  const ad = form.ad.trim();
  const webSitesi = form.web_sitesi.trim();

  if (kullaniciAdi.length === 0) {
    hatalar.kullanici_adi = 'Kullanıcı adı zorunludur.';
  } else if (kullaniciAdi.length > 50) {
    hatalar.kullanici_adi = 'Kullanıcı adı en fazla 50 karakter olabilir.';
  }

  if (eposta.length === 0) {
    hatalar.eposta = 'E-posta adresi zorunludur.';
  } else if (!EPOSTA_DESENI.test(eposta) || eposta.length > 255) {
    hatalar.eposta = 'Geçerli bir e-posta adresi girin.';
  }

  if (Array.from(form.sifre).length < 8) {
    hatalar.sifre = 'Şifre en az 8 karakter olmalıdır.';
  }

  if (ad.length === 0) {
    hatalar.ad = 'Firma adı zorunludur.';
  } else if (ad.length > 150) {
    hatalar.ad = 'Firma adı en fazla 150 karakter olabilir.';
  }

  if (form.sehir.trim().length > 50) {
    hatalar.sehir = 'Şehir adı en fazla 50 karakter olabilir.';
  }

  if (webSitesi.length > 0 && !webAdresiGecerliMi(webSitesi)) {
    hatalar.web_sitesi = 'Web sitesi http:// veya https:// ile başlamalıdır.';
  }

  return hatalar;
}

export function firmaGuncelleDogrula(form: FirmaGuncelleFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};
  const ad = form.ad.trim();
  const webSitesi = form.web_sitesi.trim();
  const sektorId = form.sektor_id.trim();

  if (ad.length === 0) {
    hatalar.ad = 'Firma adı boş bırakılamaz.';
  } else if (ad.length > 150) {
    hatalar.ad = 'Firma adı en fazla 150 karakter olabilir.';
  }

  if (form.sehir.trim().length > 50) {
    hatalar.sehir = 'Şehir adı en fazla 50 karakter olabilir.';
  }

  if (webSitesi.length > 0 && !webAdresiGecerliMi(webSitesi)) {
    hatalar.web_sitesi = 'Web sitesi http:// veya https:// ile başlamalıdır.';
  }

  if (sektorId.length > 0 && pozitifTamSayiMi(sektorId, 32767) === null) {
    hatalar.sektor_id = 'Geçerli bir sektör seçin.';
  }

  return hatalar;
}

export function yetkinlikFormDogrula(form: YetkinlikFormDegerleri): AlanHatalari {
  const hatalar: AlanHatalari = {};
  const ad = form.ad.trim();

  if (ad.length === 0) {
    hatalar.ad = 'Yetkinlik adı zorunludur.';
  } else if (ad.length > 100) {
    hatalar.ad = 'Yetkinlik adı en fazla 100 karakter olabilir.';
  }

  if (pozitifTamSayiMi(form.kategori_id, 32767) === null) {
    hatalar.kategori_id = 'Kategori seçimi zorunludur.';
  }

  if (form.aciklama.trim().length > 5000) {
    hatalar.aciklama = 'Açıklama en fazla 5000 karakter olabilir.';
  }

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
