import type { KarsilastirmaSonucu } from '../api/types';

/** Sonuç etiketi + rozet sınıfı. Metin her zaman görünür: anlam renge dayanmaz. */
export interface SonucRozetiBilgisi {
  etiket: string;
  sinif: 'rozet-basari' | 'rozet-uyari' | 'rozet-hata' | 'rozet-pasif';
}

const SONUC_ROZETLERI: Readonly<Record<KarsilastirmaSonucu, SonucRozetiBilgisi>> = {
  Karşılanıyor: { etiket: 'Karşılanıyor', sinif: 'rozet-basari' },
  'Seviye yetersiz': { etiket: 'Seviye yetersiz', sinif: 'rozet-uyari' },
  Eksik: { etiket: 'Eksik', sinif: 'rozet-hata' },
};

/** Bilinmeyen bir değer gelirse (sözleşme genişlerse) ham metin nötr rozetle gösterilir. */
export function sonucRozetiBilgisi(sonuc: string): SonucRozetiBilgisi {
  return Object.hasOwn(SONUC_ROZETLERI, sonuc)
    ? SONUC_ROZETLERI[sonuc as KarsilastirmaSonucu]
    : { etiket: sonuc, sinif: 'rozet-pasif' };
}
