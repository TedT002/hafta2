// Kullanıcıya gösterilen tüm Türkçe mesajlar tek sözlükte toplanır.
// Veri tabanı trigger metinleri veya zod'un İngilizce varsayılanları asla
// doğrudan istemciye gönderilmez; her zaman bu sözlükten bir karşılık seçilir.
// Metinler sözleşme (docs/api/crud-api.md) ile birebir aynıdır.

export const MESAJ = {
  genel: {
    sunucuHatasi: 'Beklenmeyen bir hata oluştu. Lütfen daha sonra tekrar deneyin.',
    veritabaniErisilemiyor: 'Veri tabanına şu anda erişilemiyor.',
    gecersizIstek: 'Geçersiz istek.',
    gecersizHost: 'Geçersiz istek: Host başlığına izin verilmiyor.',
    gecersizKimlik: 'Geçersiz kimlik değeri.',
    bozukJson: 'İstek gövdesi geçerli bir JSON nesnesi değil.',
    icerikCokBuyuk: 'İstek gövdesi en fazla 100 KB olabilir.',
    yolBulunamadi: 'İstenen adres bulunamadı.',
    yontemDesteklenmez: 'Bu kaynakta istenen yöntem desteklenmiyor.',
    dogrulama: 'Girilen bilgilerde hata var.',
    eszamanliIslem:
      'İşlem eşzamanlı bir değişiklik nedeniyle tamamlanamadı. Lütfen tekrar deneyin.',
    // 55P03 (lock_timeout): başka bir işlem aynı kaydı kilitli tuttuğu için beklenen süre aşıldı.
    kilitZamanAsimi:
      'Kayıt şu anda başka bir işlem tarafından kullanılıyor. Lütfen kısa süre sonra tekrar deneyin.',
    kayitZatenVar: 'Kayıt zaten mevcut',
    kullanimdaGenel: 'Bu kayıt kullanımda olduğu için silinemez.',
    iliskiliKayitYok: 'İlişkili kayıt bulunamadı.',
    bicimGecersiz: 'Girilen değer biçimi geçersiz.',
    kuralaUymuyor: 'Girilen değer kurallara uymuyor.',
    isKuraliGenel: 'İş kuralı ihlal edildi; işlem tamamlanamadı.',
  },
  alan: {
    zorunlu: 'Bu alan zorunludur',
    bosOlamaz: 'Bu alan boş olamaz',
    kabulEdilmez: 'Bu alan kabul edilmez',
    tamSayi: 'Bu alan bir tam sayı olmalıdır',
    metin: 'Bu alan metin olmalıdır',
    gecersizDeger: 'Geçersiz değer',
    gecersizKarakter: 'Geçersiz karakter içeriyor',
    kullaniciAdiKarakter:
      'Kullanıcı adı küçük harf veya rakamla başlayıp bitmeli; yalnızca küçük harf (a-z), rakam, nokta, alt çizgi ve tire içerebilir; ardışık nokta kullanılamaz',
    eposta: 'Geçerli bir e-posta adresi girin',
    webAdresi: 'Geçerli bir web adresi girin (http:// veya https:// ile başlamalı)',
    webAdresiKimlikBilgisi: 'Web adresi kullanıcı adı veya parola içeremez',
    tarih: 'Tarih YYYY-MM-DD biçiminde ve takvimde geçerli olmalıdır',
    boolean: 'Yalnızca true veya false girilebilir',
    sifreKisa: 'Parola en az 8 karakter olmalıdır',
    sifreUzun: 'Parola UTF-8 olarak en fazla 72 bayt olabilir',
    bitisBaslangictanOnce: 'Bitiş tarihi başlangıç tarihinden önce olamaz',
    tamamlananBitisZorunlu: 'Tamamlanan staj için bitiş tarihi zorunludur',
    sektorKaldirilamaz: 'Sektör kaldırılamaz; listeden bir sektör seçin',
    enAzBirAlan: 'En az bir alan gönderilmelidir',
    sinif: 'Sınıf 1 ile 4 arasında bir tam sayı olmalıdır',
  },
  firma: {
    bulunamadi: 'Firma bulunamadı',
    kullaniciAdiVar: 'Bu kullanıcı adı zaten kullanılıyor',
    epostaVar: 'Bu e-posta adresi zaten kayıtlı',
    firmaAdiVar: 'Bu firma adı zaten kayıtlı',
    sektorBulunamadi: 'Seçilen sektör bulunamadı',
  },
  yetkinlik: {
    bulunamadi: 'Yetkinlik bulunamadı',
    zatenMevcut: 'Bu yetkinlik zaten mevcut',
    kategoriBulunamadi: 'Seçilen kategori bulunamadı',
    kullanimda: 'Bu yetkinlik kullanımda olduğu için silinemez.',
  },
  pozisyon: {
    bulunamadi: 'Pozisyon bulunamadı',
    seviyeIcinYetkinlikGerekli: 'Seviye filtresi için önce bir yetkinlik seçilmelidir',
    firmaBulunamadi: 'Seçilen firma bulunamadı',
    firmaPasif: 'Hesabı pasif olan firma pozisyon açamaz',
    baslikVar: 'Bu firmada aynı başlıkla bir pozisyon zaten var',
    pasifDegistirilemez: 'Pasif pozisyon değiştirilemez',
    beklentiBulunamadi: 'Pozisyon beklentisi bulunamadı',
    beklentiVar: 'Bu yetkinlik pozisyona zaten eklenmiş',
    yetkinlikBulunamadi: 'Seçilen yetkinlik bulunamadı',
    seviyeBulunamadi: 'Seçilen seviye bulunamadı',
    onayDuzeyiBulunamadi: 'Seçilen onay düzeyi bulunamadı',
  },
  ogrenci: {
    bulunamadi: 'Öğrenci bulunamadı',
    ogrenciNoVar: 'Bu öğrenci numarası zaten kayıtlı',
    // AC-25.4: aktif koordinatör yokken öğrenci kaydı yapılamaz (İK-33).
    kayitAlinamiyor: 'Şu anda öğrenci kaydı alınamıyor',
    filtreIcinYetkinlikGerekli:
      'Seviye ve onay düzeyi filtresi için önce bir yetkinlik seçilmelidir',
  },
  sektor: {
    bulunamadi: 'Sektör bulunamadı',
  },
  basvuru: {
    bulunamadi: 'Başvuru bulunamadı',
    etkinVar: 'Bu pozisyona etkin bir başvurunuz var',
    pozisyonBulunamadi: 'Seçilen pozisyon bulunamadı',
    ogrenciBulunamadi: 'Seçilen öğrenci bulunamadı',
    firmaPasif: 'Pasif firmanın pozisyonuna başvuru yapılamaz.',
  },
  koordinator: {
    bulunamadi: 'Koordinatör bulunamadı',
  },
  // Öğrenci yetkinlik kayıtları ve koordinatör onayı (docs/api/ogrenci-yetkinlik-api.md).
  ogrenciYetkinlik: {
    bulunamadi: 'Yetkinlik kaydı bulunamadı',
    yetkinlikBulunamadi: 'Seçilen yetkinlik bulunamadı',
    seviyeBulunamadi: 'Seçilen seviye bulunamadı',
    zatenVar:
      'Bu yetkinlik bu seviyede zaten kayıtlı; reddedilen kaydı silip yeniden ekleyebilirsiniz',
    reddiGeriAlmaCakismasi:
      'Bu yetkinlik için sayılan başka bir kayıt olduğundan karar geri alınamaz.',
  },
  // 200 yanıtındaki bilgi.mesaj alanına gider; hata değildir.
  ogrenciYetkinlikBilgi: {
    gonderilecekKayitYok: 'Onaya gönderilecek yeni kayıt yok',
    onaylanacakKayitYok: 'Onaylanacak bekleyen kayıt yok',
  },
  // Rapor uçlarında boş sonuç hata değildir; bu metinler 200 yanıtındaki bilgi.mesaj alanına gider.
  rapor: {
    aktifPozisyonYokSektor: 'Bu sektörde aktif pozisyon bulunmuyor.',
    aktifPozisyonYokGenel: 'Sistemde aktif pozisyon bulunmuyor.',
    esikGecenYetkinlikYok:
      'Bu sektördeki aktif pozisyonlarda %30 eşiğini geçen yetkinlik bulunmuyor.',
    yetkinlikBeklentisiYok:
      'Kapsamdaki aktif pozisyonlarda tanımlı yetkinlik beklentisi bulunmuyor.',
  },
  staj: {
    bulunamadi: 'Staj bulunamadı',
    basvuruBulunamadi: 'Seçilen başvuru bulunamadı',
    basvuruZatenStajVar: 'Bu başvuru için zaten bir staj kaydı var',
    sonlanmis: 'Sonlanmış staj güncellenemez.',
    silinemez: 'Staj kayıtları silinemez; sonlandırmak için durumu iptal olarak güncelleyin.',
  },
  // Kimlik doğrulama ve oturum (docs/api/kimlik-ve-yetki-api.md 7).
  oturum: {
    kimlikDogrulanmadi: 'Bu işlem için giriş yapmalısınız',
    girisBasarisiz: 'Kullanıcı adı veya şifre hatalı',
    yetkisiz: 'Bu işlem için yetkiniz yok',
    sifreDegistirilmeli: 'Devam etmek için şifrenizi değiştirmelisiniz',
    csrfGecersiz: 'İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin',
    cokFazlaIstek: 'Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin',
    mevcutSifreHatali: 'Mevcut şifre hatalı',
    sifrelerEslesmiyor: 'Şifreler eşleşmiyor',
    yeniSifreAyni: 'Yeni şifre mevcut şifreden farklı olmalıdır',
  },
  ik: {
    IK04: 'Yeni seviye, mevcut en yüksek seviyeden yüksek olmalıdır.',
    IK06: 'Onaylanmış yetkinlik kaydı silinemez.',
    IK11: 'Firma yalnızca stajı devam eden veya tamamlanan öğrenciye karar verebilir.',
    IK18: 'Pasif pozisyona başvuru yapılamaz.',
    IK22: 'Kabul edilen başvuru için staj kaydı zorunludur.',
    IK23Staj: 'Yalnızca kabul edilmiş başvurudan staj oluşturulabilir.',
    IK23Geri: 'Stajı oluşturulmuş başvurunun kabul durumu değiştirilemez.',
    IK51Kapanma:
      'Başvuru yalnızca stajı sonlanmış (tamamlanan veya iptal edilen) kabul başvurusundan kapanabilir.',
    IK51Geri: 'Kapanmış başvurunun durumu değiştirilemez.',
    IK52: 'Sonlanmış (tamamlanan veya iptal edilen) staj başka bir duruma geçirilemez.',
    IK28: 'Hesap rolü ile profil türü uyuşmuyor.',
    IK39Pozisyon: 'Sektörü seçilmemiş firma pozisyon açamaz.',
    IK39Kaldirma: 'Aktif pozisyonu olan firmanın sektörü kaldırılamaz.',
  },
} as const;

// Yetkinlik silme kullanım yanıtında sayıların gösterildiği biçim.
export function yetkinlikKullanimMesaji(sayilar: {
  pozisyon: number;
  ogrenciKaydi: number;
  talep: number;
}): string {
  const parcalar: string[] = [];
  if (sayilar.pozisyon > 0) parcalar.push(`pozisyon: ${String(sayilar.pozisyon)}`);
  if (sayilar.ogrenciKaydi > 0) parcalar.push(`öğrenci kaydı: ${String(sayilar.ogrenciKaydi)}`);
  if (sayilar.talep > 0) parcalar.push(`talep: ${String(sayilar.talep)}`);
  return `Bu yetkinlik kullanımda olduğu için silinemez (${parcalar.join(', ')}).`;
}

export function enAzKarakter(min: number): string {
  return `En az ${String(min)} karakter olmalıdır`;
}

export function enFazlaKarakter(max: number): string {
  return `En fazla ${String(max)} karakter olabilir`;
}

export function aralikMesaji(min: number, max: number): string {
  return `Değer ${String(min)} ile ${String(max)} arasında olmalıdır`;
}

export function gecisMesaji(eski: string, yeni: string): string {
  return `Geçersiz durum geçişi: ${eski} → ${yeni}.`;
}

export function basvuruDurumMesaji(durum: string): string {
  return `Yalnızca beklemedeki başvuru kabul edilebilir (başvurunun durumu: ${durum}).`;
}

export function basvuruGeriCekDurumMesaji(durum: string): string {
  return `Yalnızca beklemedeki başvuru geri çekilebilir (başvurunun durumu: ${durum}).`;
}

export function basvuruRetDurumMesaji(durum: string): string {
  return `Yalnızca beklemedeki başvuru reddedilebilir (başvurunun durumu: ${durum}).`;
}

export function onaylanamazMesaji(durum: string): string {
  return `Yalnızca bekleyen kayıt onaylanabilir (kaydın durumu: ${durum}).`;
}

export function reddedilemezMesaji(durum: string): string {
  return `Yalnızca bekleyen kayıt reddedilebilir (kaydın durumu: ${durum}).`;
}

export function geriAlinamazMesaji(durum: string): string {
  return `Yalnızca karar verilmiş kayıtta karar geri alınabilir (kaydın durumu: ${durum}).`;
}
