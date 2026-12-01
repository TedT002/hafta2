import type { OgrenciFiltresi, PozisyonFiltresi } from '../api/types';

// Bağımlılık kuralı (API 3.1 / 4.1): seviye ve onay düzeyi yalnızca yetkinlikle birlikte anlamlıdır.
// Kural tek yerde durur; form, URL okuma ve istek üretimi aynı fonksiyonları kullanır.

export function pozisyonFiltresiniDuzelt(filtre: PozisyonFiltresi): PozisyonFiltresi {
  if (filtre.yetkinlik_id === undefined && filtre.seviye_id !== undefined) {
    const kalan = { ...filtre };
    delete kalan.seviye_id;
    return kalan;
  }
  return filtre;
}

/**
 * Yetkinlik temizlenince YA DA başka bir yetkinliğe geçilince bağımlı seviye temizlenir (W-3).
 * Neden: seviye seçimi o yetkinliğe aittir; başka yetkinliğe taşınırsa kullanıcının görmediği,
 * farklı anlamlı bir koşulla arama yapılır. Aynı yetkinlik yeniden seçilirse seviye korunur.
 */
export function pozisyonYetkinligiSec(
  filtre: PozisyonFiltresi,
  yetkinlikId: number | undefined,
): PozisyonFiltresi {
  const yeni: PozisyonFiltresi = { ...filtre, yetkinlik_id: yetkinlikId };
  if (yetkinlikId !== filtre.yetkinlik_id) {
    delete yeni.seviye_id;
  }
  return pozisyonFiltresiniDuzelt(yeni);
}

export function ogrenciFiltresiniDuzelt(filtre: OgrenciFiltresi): OgrenciFiltresi {
  if (filtre.yetkinlik_id !== undefined) {
    return filtre;
  }
  const kalan = { ...filtre };
  delete kalan.min_seviye_id;
  delete kalan.min_onay_duzeyi_id;
  return kalan;
}

/** Pozisyon kuralıyla aynı: yetkinlik değişince min_* bağımlıları da temizlenir. */
export function ogrenciYetkinligiSec(
  filtre: OgrenciFiltresi,
  yetkinlikId: number | undefined,
): OgrenciFiltresi {
  const yeni: OgrenciFiltresi = { ...filtre, yetkinlik_id: yetkinlikId };
  if (yetkinlikId !== filtre.yetkinlik_id) {
    delete yeni.min_seviye_id;
    delete yeni.min_onay_duzeyi_id;
  }
  return ogrenciFiltresiniDuzelt(yeni);
}

/** Tanımsız ya da boş metin değerlerini ayıklar; "uygulanmış filtre var mı" sorusu için. */
export function doluAlanlar<T extends object>(filtre: T): Partial<T> {
  const sonuc: Partial<T> = {};
  for (const anahtar of Object.keys(filtre) as (keyof T)[]) {
    const deger = filtre[anahtar];
    if (deger !== undefined && deger !== '') {
      sonuc[anahtar] = deger;
    }
  }
  return sonuc;
}

/** Tipli, değiştirmeyen anahtar çıkarma: orijinal nesneye dokunmaz, yeni kopya döner. */
export function alaniCikar<T extends object>(nesne: T, anahtar: keyof T): T {
  return Object.fromEntries(Object.entries(nesne).filter(([ad]) => ad !== anahtar)) as T;
}
