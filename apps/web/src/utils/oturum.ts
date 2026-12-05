import type { KullaniciRolu, OturumDTO } from '../api/types';
import { SEKMELER, sekmeMi, type Sekme } from './urlDurumu';

// Oturum durumunun saf modeli. React'ten bağımsızdır; böylece geçişler birim testle doğrulanır.
// Tek doğruluk kaynağı sunucudur: durum yalnızca `GET /oturum/ben` ve oturum uçlarının
// yanıtlarından türetilir; rol URL'den veya depodan okunmaz.

/** Oturumun kendiliğinden kapanma nedeni; yoksa genel "oturum sona erdi" mesajı gösterilir. */
export type OturumSonlanmaNedeni = 'firmaPasiflestirildi';

export type OturumDurumu =
  /** Sayfa yüklendi, `GET /oturum/ben` yanıtı bekleniyor. */
  | { tur: 'yukleniyor' }
  /** 401: giriş ekranı. `sonlandi` true ise oturum çalışırken düştü (kullanıcıya bilgi verilir). */
  | { tur: 'oturumsuz'; sonlandi: boolean; neden?: OturumSonlanmaNedeni }
  /**
   * Geriye uyum: oturum uçları henüz yok (404). Uygulama bugünkü gibi çalışır:
   * rol bilgisi yoktur, tüm sekmeler görünür, giriş/çıkış arayüzü çizilmez.
   */
  | { tur: 'oturumsuzMod' }
  /** İK-32: yalnızca şifre değiştirme ekranı. */
  | { tur: 'sifreDegisimi'; oturum: OturumDTO }
  | { tur: 'oturumlu'; oturum: OturumDTO }
  /** Oturum durumu belirlenemedi (ağ/5xx); "Tekrar dene" sunulur. */
  | { tur: 'hata'; mesaj: string };

export type OturumOlayi =
  | { tur: 'benYaniti'; sonuc: BenSonucu }
  | { tur: 'girisBasarili'; oturum: OturumDTO }
  | { tur: 'cikis' }
  /** Herhangi bir istekte 401 alındı. */
  | { tur: 'oturumDustu'; neden?: OturumSonlanmaNedeni }
  /** Herhangi bir istekte 403 SIFRE_DEGISTIRILMELI alındı. */
  | { tur: 'sifreDegisimiGerekli' }
  | { tur: 'sifreDegisti'; oturum: OturumDTO }
  | { tur: 'yenidenDene' };

/** `GET /oturum/ben` sonucunun HTTP'den bağımsız özeti. */
export type BenSonucu =
  | { tur: 'oturum'; oturum: OturumDTO }
  | { tur: 'oturumYok' }
  | { tur: 'uclarYok' }
  | { tur: 'hata'; mesaj: string };

export const OTURUM_BASLANGIC: OturumDurumu = { tur: 'yukleniyor' };

export const OTURUM_BELIRLENEMEDI_MESAJI =
  'Oturum durumu doğrulanamadı. Bağlantınızı kontrol edip tekrar deneyin.';

/**
 * `GET /oturum/ben` HTTP durumunu sonuca eşler:
 * 200 → oturum, 401 → oturumsuz (giriş ekranı), 404 → oturum uçları yok (geriye uyum modu).
 * Diğer her şey belirsizliktir; sessizce "oturumsuz" varsaymak yerine hata gösterilir.
 */
export function benDurumunuSonucaEsle(httpDurum: number, oturum?: OturumDTO): BenSonucu {
  if (httpDurum === 200 && oturum !== undefined) {
    return { tur: 'oturum', oturum };
  }
  if (httpDurum === 401) {
    return { tur: 'oturumYok' };
  }
  if (httpDurum === 404) {
    return { tur: 'uclarYok' };
  }
  return { tur: 'hata', mesaj: OTURUM_BELIRLENEMEDI_MESAJI };
}

function oturumdanDurum(oturum: OturumDTO): OturumDurumu {
  return oturum.sifre_degistirilmeli
    ? { tur: 'sifreDegisimi', oturum }
    : { tur: 'oturumlu', oturum };
}

/** Durum makinesi geçişi (saf). Tanımsız geçişlerde durum aynen korunur. */
export function oturumGecisi(durum: OturumDurumu, olay: OturumOlayi): OturumDurumu {
  switch (olay.tur) {
    case 'benYaniti': {
      const s = olay.sonuc;
      if (s.tur === 'oturum') return oturumdanDurum(s.oturum);
      if (s.tur === 'oturumYok') return { tur: 'oturumsuz', sonlandi: false };
      if (s.tur === 'uclarYok') return { tur: 'oturumsuzMod' };
      return { tur: 'hata', mesaj: s.mesaj };
    }
    case 'girisBasarili':
    case 'sifreDegisti':
      return oturumdanDurum(olay.oturum);
    case 'cikis':
      return { tur: 'oturumsuz', sonlandi: false };
    case 'oturumDustu':
      // Geriye uyum modunda ya da zaten oturumsuzken 401 gelirse: zorlama açılmış demektir.
      // Yüklenirken gelen 401'i `benYaniti` karara bağlar; burada durum korunur.
      if (durum.tur === 'yukleniyor') return durum;
      if (durum.tur === 'oturumsuz') return durum;
      return {
        tur: 'oturumsuz',
        sonlandi: durum.tur === 'oturumlu' || durum.tur === 'sifreDegisimi',
        // Neden yalnızca verildiğinde yazılır: mevcut "oturum sona erdi" akışının biçimi değişmez.
        ...(olay.neden !== undefined ? { neden: olay.neden } : {}),
      };
    case 'sifreDegisimiGerekli':
      // Bayrak sunucuda sonradan açıldıysa ekranı değiştirmek için yeni DTO gerekir;
      // mevcut oturum DTO'su bayrağı true yapılarak korunur.
      if (durum.tur === 'oturumlu') {
        return { tur: 'sifreDegisimi', oturum: { ...durum.oturum, sifre_degistirilmeli: true } };
      }
      return durum;
    case 'yenidenDene':
      return durum.tur === 'hata' ? OTURUM_BASLANGIC : durum;
  }
}

// ---------------------------------------------------------------------------
// Rol -> sekme tablosu (arayüz yalnızca gizler; asıl zorlama sunucudadır, NFR-03)
// ---------------------------------------------------------------------------

export const ROL_SEKMELERI: Readonly<Record<KullaniciRolu, readonly Sekme[]>> = {
  ogrenci: ['akis', 'yetkinlikler', 'stajlar', 'pozisyonlar', 'karsilastirma', 'raporlar'],
  firma: ['yetkinlikler', 'firmalar', 'stajlar', 'pozisyonlar', 'raporlar'],
  koordinator: [
    'akis',
    'yetkinlikler',
    'firmalar',
    'stajlar',
    'pozisyonlar',
    'ogrenci-filtre',
    'karsilastirma',
    'raporlar',
  ],
};

export const ROL_VARSAYILAN_SEKME: Readonly<Record<KullaniciRolu, Sekme>> = {
  ogrenci: 'akis',
  firma: 'stajlar',
  koordinator: 'ogrenci-filtre',
};

export const ROL_ETIKETLERI: Readonly<Record<KullaniciRolu, string>> = {
  ogrenci: 'Öğrenci',
  firma: 'Firma',
  koordinator: 'Koordinatör',
};

/** Rol yoksa (geriye uyum modu) tüm sekmeler görünür. */
export function izinliSekmeler(rol: KullaniciRolu | null): readonly Sekme[] {
  return rol === null ? SEKMELER : ROL_SEKMELERI[rol];
}

export function sekmeIzinliMi(sekme: Sekme, rol: KullaniciRolu | null): boolean {
  return izinliSekmeler(rol).includes(sekme);
}

/**
 * URL'deki `?sekme=` değerini role göre çözer. Rolsüz modda eski davranış (varsayılan: akış).
 * Rollü modda parametre yok/geçersiz/izinsiz ise rolün varsayılan sekmesi döner (AC-01.1).
 */
export function efektifSekme(arama: string, rol: KullaniciRolu | null): Sekme {
  const ham = new URLSearchParams(arama).get('sekme');
  if (rol === null) {
    return sekmeMi(ham) ? ham : 'akis';
  }
  return sekmeMi(ham) && sekmeIzinliMi(ham, rol) ? ham : ROL_VARSAYILAN_SEKME[rol];
}

/**
 * Sekme sorgusu. Rolsüz modda eski kanonik biçim (akış → parametresiz). Rollü modda parametre
 * HER ZAMAN yazılır: aksi halde "akış" sekmesi, varsayılanı farklı olan rolde başka sekmeye çözülürdü.
 */
export function rolluSekmeSorgusu(sekme: Sekme, rol: KullaniciRolu | null): string {
  if (rol === null) {
    return sekme === 'akis' ? '' : `?sekme=${sekme}`;
  }
  return `?sekme=${sekme}`;
}

/**
 * Girişten sonra URL'nin yeniden yazılması gerekiyorsa kanonik sorguyu, gerekmiyorsa null döner
 * (`history.replaceState` için). Örn. öğrenci `?sekme=ogrenci-filtre` yazarsa varsayılana yönlenir.
 * Sekme parametresi hiç yoksa dokunulmaz: efektifSekme zaten rol varsayılanına çözer.
 */
export function izinsizSekmeDuzeltmesi(arama: string, rol: KullaniciRolu | null): string | null {
  if (rol === null) return null;
  const ham = new URLSearchParams(arama).get('sekme');
  if (ham === null) return null;
  const hedef = efektifSekme(arama, rol);
  return ham === hedef ? null : `?sekme=${hedef}`;
}

/** Üst çubuk için kullanıcı özeti. */
export function kullaniciOzeti(oturum: OturumDTO): string {
  return `${oturum.gorunen_ad} (${ROL_ETIKETLERI[oturum.rol]})`;
}

// ---------------------------------------------------------------------------
// Yanıt sınıflandırma (istemci 401/403/404 eşlemesi)
// ---------------------------------------------------------------------------

export type YanitSinifi =
  | 'oturumDustu'
  | 'sifreDegisimiGerekli'
  | 'csrfGecersiz'
  | 'yetkisiz'
  | 'oturumUclariYok'
  | 'digeri';

/**
 * HTTP durumu + hata koduna göre istemcinin vereceği tepki.
 * 401 → oturum temizlenir, giriş ekranı; 403 koda göre ayrışır (şifre değişimi / CSRF / yetki).
 * 404 oturum uçlarında "uç yok" anlamına gelir; diğer yollarda sıradan bulunamadı olduğundan
 * çağıran `oturumUcuMu` ile ayırır.
 */
export function yanitiSiniflandir(
  httpDurum: number,
  kod: string,
  oturumUcuMu: boolean,
): YanitSinifi {
  if (httpDurum === 401) return 'oturumDustu';
  if (httpDurum === 403) {
    if (kod === 'SIFRE_DEGISTIRILMELI') return 'sifreDegisimiGerekli';
    if (kod === 'CSRF_GECERSIZ') return 'csrfGecersiz';
    return 'yetkisiz';
  }
  if (httpDurum === 404 && oturumUcuMu) return 'oturumUclariYok';
  return 'digeri';
}

/** Durum değiştiren metotlar: yalnızca bunlarda `X-CSRF-Token` başlığı eklenir. */
export function csrfGerektirenMetotMu(metot: string): boolean {
  return ['POST', 'PATCH', 'PUT', 'DELETE'].includes(metot.toUpperCase());
}

/** Yetki hatası için kullanıcıya gösterilecek anlamlı mesaj (sunucu mesajı yoksa). */
export const YETKISIZ_MESAJI = 'Bu işlem için yetkiniz yok.';
