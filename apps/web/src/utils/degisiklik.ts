import type {
  FirmaDTO,
  FirmaGuncellemeGovde,
  StajDTO,
  StajGuncellemeGovde,
  YetkinlikDTO,
  YetkinlikGuncellemeGovde,
} from '../api/types';
import type {
  FirmaGuncelleFormDegerleri,
  StajGuncelleFormDegerleri,
  YetkinlikFormDegerleri,
} from './dogrulama';

// PATCH yalnızca değişen alanları göndermelidir: dokunulmayan alanı yeniden yazmak hem
// gereksiz hem de eşzamanlı düzenlemede başkasının değişikliğini ezme riskidir.
// Bu fonksiyonlar SAFTIR (state/ağ yok); boş nesne "değişiklik yok" demektir.

/** Boş (trim sonrası) metin sunucuda null kaydedilir; karşılaştırma da aynı kurala göre yapılır. */
function temizVeyaNull(deger: string): string | null {
  const temiz = deger.trim();
  return temiz === '' ? null : temiz;
}

export function degisiklikVarMi(fark: object): boolean {
  return Object.keys(fark).length > 0;
}

export function firmaFarki(
  ilk: Pick<FirmaDTO, 'ad' | 'sehir' | 'web_sitesi' | 'aciklama' | 'sektor_id'>,
  form: FirmaGuncelleFormDegerleri,
): FirmaGuncellemeGovde {
  const fark: FirmaGuncellemeGovde = {};
  const ad = form.ad.trim();
  if (ad !== ilk.ad) fark.ad = ad;

  const sehir = temizVeyaNull(form.sehir);
  if (sehir !== (ilk.sehir ?? null)) fark.sehir = sehir;

  const web = temizVeyaNull(form.web_sitesi);
  if (web !== (ilk.web_sitesi ?? null)) fark.web_sitesi = web;

  const aciklama = temizVeyaNull(form.aciklama);
  if (aciklama !== (ilk.aciklama ?? null)) fark.aciklama = aciklama;

  // API sektor_id için null kabul etmez: boş seçim "değiştirme" demektir, gönderilmez.
  const sektor = form.sektor_id.trim();
  if (sektor !== '' && Number(sektor) !== ilk.sektor_id) fark.sektor_id = Number(sektor);

  return fark;
}

export function yetkinlikFarki(
  ilk: Pick<YetkinlikDTO, 'ad' | 'kategori_id' | 'aciklama'>,
  form: YetkinlikFormDegerleri,
): YetkinlikGuncellemeGovde {
  const fark: YetkinlikGuncellemeGovde = {};
  const ad = form.ad.trim();
  if (ad !== ilk.ad) fark.ad = ad;

  const kategori = Number(form.kategori_id);
  if (kategori !== ilk.kategori_id) fark.kategori_id = kategori;

  const aciklama = temizVeyaNull(form.aciklama);
  if (aciklama !== (ilk.aciklama ?? null)) fark.aciklama = aciklama;

  return fark;
}

export function stajFarki(
  ilk: Pick<StajDTO, 'baslangic_tarihi' | 'bitis_tarihi' | 'durum'>,
  form: StajGuncelleFormDegerleri,
): StajGuncellemeGovde {
  const fark: StajGuncellemeGovde = {};
  if (form.baslangic_tarihi !== ilk.baslangic_tarihi) fark.baslangic_tarihi = form.baslangic_tarihi;

  const bitis = temizVeyaNull(form.bitis_tarihi);
  if (bitis !== (ilk.bitis_tarihi ?? null)) fark.bitis_tarihi = bitis;

  if (form.durum !== ilk.durum) fark.durum = form.durum;
  return fark;
}
