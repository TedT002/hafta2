import type { CalismaSekli, PozisyonTuru } from '../api/types';

/**
 * Oranı Türkçe ondalık virgülüyle yazar: 70 -> "%70,0".
 * API oranı yüzde cinsinden number döndürür; tek ondalık basamak gösterim işi istemcidindir.
 */
export function yuzdeBicimle(oran: number): string {
  return `%${oran.toFixed(1).replace('.', ',')}`;
}

const CALISMA_SEKLI_ETIKETLERI: Readonly<Record<CalismaSekli, string>> = {
  yerinde: 'Yerinde',
  uzaktan: 'Uzaktan',
  hibrit: 'Hibrit',
};

const POZISYON_TURU_ETIKETLERI: Readonly<Record<PozisyonTuru, string>> = {
  staj: 'Staj',
  giris_seviyesi: 'Giriş seviyesi',
};

export function calismaSekliEtiketi(deger: CalismaSekli): string {
  return CALISMA_SEKLI_ETIKETLERI[deger];
}

export function pozisyonTuruEtiketi(deger: PozisyonTuru): string {
  return POZISYON_TURU_ETIKETLERI[deger];
}

export const CALISMA_SEKLI_SECENEKLERI: readonly { deger: CalismaSekli; etiket: string }[] = [
  { deger: 'yerinde', etiket: 'Yerinde' },
  { deger: 'uzaktan', etiket: 'Uzaktan' },
  { deger: 'hibrit', etiket: 'Hibrit' },
];

export const POZISYON_TURU_SECENEKLERI: readonly { deger: PozisyonTuru; etiket: string }[] = [
  { deger: 'staj', etiket: 'Staj' },
  { deger: 'giris_seviyesi', etiket: 'Giriş seviyesi' },
];

// Sözlük 3.5: seviye ve onay düzeyi sabit üçlü ölçektir.
export const SEVIYE_SECENEKLERI: readonly { deger: number; etiket: string }[] = [
  { deger: 1, etiket: 'Başlangıç' },
  { deger: 2, etiket: 'Orta' },
  { deger: 3, etiket: 'İleri' },
];

export const ONAY_DUZEYI_SECENEKLERI: readonly { deger: number; etiket: string }[] = [
  { deger: 1, etiket: 'Beyan' },
  { deger: 2, etiket: 'Koordinatör onaylı' },
  { deger: 3, etiket: 'Firma onaylı' },
];

/** ISO 8601 tarihini "26 Şubat 2026" biçimine çevirir; çözümlenemezse boş döner. */
export function tarihBicimle(iso: string): string {
  const tarih = new Date(iso);
  if (Number.isNaN(tarih.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(tarih);
}
