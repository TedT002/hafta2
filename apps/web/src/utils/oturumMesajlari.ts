// Giriş ekranında gösterilen metinler (saf; test edilebilir).

export const GIRIS_GENEL_HATA = 'Kullanıcı adı veya şifre hatalı.';
export const GIRIS_COK_DENEME =
  'Çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.';
export const GIRIS_BEKLENMEYEN = 'Giriş yapılamadı. Lütfen daha sonra tekrar deneyin.';

/**
 * Giriş hatasını kullanıcı metnine çevirir. 401 ve 422 aynı genel mesajı alır; böylece hangi
 * bilginin hatalı olduğu (veya hesabın pasif olduğu) ayırt edilemez. Ağ hatası (httpDurum 0)
 * kendi mesajını korur.
 */
export function girisHataMesaji(httpDurum: number, sunucuMesaji: string): string {
  if (httpDurum === 401 || httpDurum === 422) return GIRIS_GENEL_HATA;
  if (httpDurum === 429) return GIRIS_COK_DENEME;
  if (httpDurum === 0) return sunucuMesaji;
  if (httpDurum === 403) return 'İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin.';
  return GIRIS_BEKLENMEYEN;
}

/** Oturum kendiliğinden kapandığında giriş ekranında gösterilen bilgi metinleri. */
export const OTURUM_SONA_ERDI_MESAJI = 'Oturumunuz sona erdi. Lütfen yeniden giriş yapın.';
export const FIRMA_PASIFLESTIRILDI_MESAJI = 'Firma hesabınız pasifleştirildi.';
