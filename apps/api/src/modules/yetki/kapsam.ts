import { yetkisiz } from '../../errors/app-error.js';
import type { Aktor } from '../oturum/aktor.js';

// Nesne düzeyi kapsam yardımcıları (docs/api/kimlik-ve-yetki-api.md 6.1, 6.6).
//
// Bu dosya YALNIZCA kimliği oturumdaki aktörle karşılaştıran saf kararları taşır; SQL içermez.
// Sahiplik, varlık sorgusunun aynı SQL ifadesine parametre olarak verilir (kapsam dışı = "yok" ile
// aynı boş sonuç = tek tip 404). Buradaki karşılaştırmalar yalnızca kaynağın kimliğinin KENDİSİ sahiplik
// anahtarı olduğu durumlarda (ör. firma :id = aktor.firma_id) ayrı sorgusuz yapılır.

// FIRMA_SAHIBI_VEYA_KOORDINATOR: firma yalnızca kendi kaydını, koordinatör tüm firmaları yönetir.
export function firmaKaydinaErisebilir(aktor: Aktor, firmaId: number): boolean {
  if (aktor.rol === 'koordinator') return true;
  return aktor.rol === 'firma' && aktor.firma_id === firmaId;
}

// OGRENCI_KENDISI_VEYA_KOORDINATORU için öğrencinin kimliğinden bağımsız kısım: öğrenci rolü yalnızca
// kendi kimliğiyle eşleşirse devam eder. Koordinatörün bağlı-öğrenci denetimi SQL'dedir (ogrenci.koordinator_id).
export function ogrenciKendisiMi(aktor: Aktor, ogrenciId: number): boolean {
  return aktor.rol === 'ogrenci' && aktor.ogrenci_id === ogrenciId;
}

// Rol zorunlu kimlikleri: authorize() rolü zaten doğrular; bu fonksiyonlar savunma derinliğidir (yanlış
// kural bağlanırsa NULL kimlikle SQL'e gitmek yerine 403 ile durur).
export function firmaKimligi(aktor: Aktor): number {
  if (aktor.rol !== 'firma' || aktor.firma_id === null) throw yetkisiz();
  return aktor.firma_id;
}

export function ogrenciKimligi(aktor: Aktor): number {
  if (aktor.rol !== 'ogrenci' || aktor.ogrenci_id === null) throw yetkisiz();
  return aktor.ogrenci_id;
}

export function koordinatorKimligi(aktor: Aktor): number {
  if (aktor.rol !== 'koordinator' || aktor.koordinator_id === null) throw yetkisiz();
  return aktor.koordinator_id;
}

// Okuma kapsamı kimlikleri (başvuru/staj): yalnızca aktörün rolüne ait alan dolu, diğerleri NULL.
// SQL tarafı "o.ogrenci_id = $a OR p.firma_id = $b OR o.koordinator_id = $c" biçiminde sabittir;
// NULL karşılaştırması satır eşleştirmediğinden rol dışı alanlar kapsamı genişletemez.
export interface OkumaKapsami {
  ogrenci_id: number | null;
  firma_id: number | null;
  koordinator_id: number | null;
}

export function okumaKapsami(aktor: Aktor): OkumaKapsami {
  return {
    ogrenci_id: aktor.rol === 'ogrenci' ? aktor.ogrenci_id : null,
    firma_id: aktor.rol === 'firma' ? aktor.firma_id : null,
    koordinator_id: aktor.rol === 'koordinator' ? aktor.koordinator_id : null,
  };
}
