import type { CalismaSekli, KarsilastirmaOzeti, PozisyonTuru } from '../api/types';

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

// "3'ü", "6'sı" gibi iyelik ekleri sayının SON OKUNAN hecesine göre değişir (üç -> üçü, altı -> altısı).
const BIRLER_EKI = ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'] as const;
const ONLAR_EKI = ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'] as const;

/**
 * 3 -> "3'ü", 10 -> "10'u", 6 -> "6'sı". Yüzler (100, 200…) "ü" alır.
 * YALNIZCA 0 < n < 1000 için tasarlandı (+ tek istisna: 1000 -> "bini" -> "1000'i").
 * 0 için çağıran taraf ek kullanmaz ("hiçbiri", bkz. karsilamaOzetMetni); 0 -> "0'ü" üretmesi
 * yalnızca "sıfırı" okunuşuyla uyuşmadığı için güvenilir bir çıktı sayılmamalıdır.
 */
export function sayiyaIyelikEki(n: number): string {
  const birler = n % 10;
  const onlar = Math.floor(n / 10) % 10;
  let ek: string;
  if (n === 1000) {
    ek = 'i';
  } else if (birler !== 0) {
    ek = BIRLER_EKI[birler] ?? '';
  } else if (onlar !== 0) {
    ek = ONLAR_EKI[onlar] ?? '';
  } else {
    ek = 'ü';
  }
  return `${String(n)}'${ek}`;
}

/** "4 beklenen yetkinlikten 3'ü karşılanıyor"; hiçbiri karşılanmıyorsa "hiçbiri karşılanmıyor". */
export function karsilamaOzetMetni(
  ozet: Pick<KarsilastirmaOzeti, 'toplam' | 'karsilanan'>,
): string {
  const bas = `${String(ozet.toplam)} beklenen yetkinlikten`;
  return ozet.karsilanan === 0
    ? `${bas} hiçbiri karşılanmıyor`
    : `${bas} ${sayiyaIyelikEki(ozet.karsilanan)} karşılanıyor`;
}

/** "Yazılım · 20 aktif pozisyon"; sektör yoksa "Tüm sektörler · …". */
export function kapsamBasligi(sektorAd: string | null, aktifPozisyonSayisi: number): string {
  return `${sektorAd ?? 'Tüm sektörler'} · ${String(aktifPozisyonSayisi)} aktif pozisyon`;
}

/** Eşik notu; oran gösterimi uygulamanın geri kalanıyla aynı (%30,0). */
export function esikNotuMetni(
  sektorAd: string,
  aktifPozisyonSayisi: number,
  esikYuzde: number,
): string {
  return `${sektorAd} sektöründeki ${String(aktifPozisyonSayisi)} aktif pozisyona göre; en az ${yuzdeBicimle(esikYuzde)} pozisyonda geçen yetkinlikler listelenir.`;
}

/** Oran çubuğu genişliği: API dışı/taşan değer çubuğu bozmasın diye 0–100 arasına sıkıştırılır. */
export function oranGenisligi(oran: number): number {
  return Number.isFinite(oran) ? Math.min(100, Math.max(0, oran)) : 0;
}
