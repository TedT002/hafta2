import { z } from 'zod';
import '../../config/zod.js';
import { MESAJ, aralikMesaji } from '../../errors/messages.js';
import {
  opsiyonelMetin,
  sayfalamaSorgusu,
  tamSayiSorgu,
  zorunluMetin,
} from '../../validation/ortak.js';

const DURUMLAR = ['beyan', 'bekliyor', 'onaylandi', 'reddedildi'] as const;

// Eksik alan "zorunlu", null "boş olamaz", diğer tipler (serbest metin dahil) "tam sayı olmalıdır".
// AC-04.3: yetkinlik yalnızca havuzdan kimlikle seçilir; metin gönderilirse reddedilir.
function kimlikAlani(min: number, max: number) {
  return z
    .number({
      error: (sorun) => {
        if (sorun.input === undefined) return MESAJ.alan.zorunlu;
        if (sorun.input === null) return MESAJ.alan.bosOlamaz;
        return MESAJ.alan.tamSayi;
      },
    })
    .int({ error: MESAJ.alan.tamSayi })
    .min(min, { error: aralikMesaji(min, max) })
    .max(max, { error: aralikMesaji(min, max) });
}

// Sözleşme 3.2: sayfalama + isteğe bağlı koordinatör durumu filtresi.
export const kayitListeSorgusu = sayfalamaSorgusu.extend({
  koordinator_durum: z.enum(DURUMLAR, { error: MESAJ.alan.gecersizDeger }).optional(),
});

export type KayitListeSorgusu = z.infer<typeof kayitListeSorgusu>;

// Sözleşme 3.7.
export const bekleyenListeSorgusu = sayfalamaSorgusu.extend({
  ogrenci_id: tamSayiSorgu(1, 2147483647).optional(),
});

export type BekleyenListeSorgusu = z.infer<typeof bekleyenListeSorgusu>;

// Sözleşme 3.3. Durum ve onay alanları şemada YOKTUR: strict olduğu için gönderilirse 422 alır
// (toplu atama koruması); kayıt her zaman 'beyan' olarak başlar.
export const kayitEkleSemasi = z.strictObject({
  yetkinlik_id: kimlikAlani(1, 32767),
  seviye_id: kimlikAlani(1, 3),
  kanit: opsiyonelMetin(1000, { cokSatirli: true }),
});

export type KayitEkleGovde = z.infer<typeof kayitEkleSemasi>;

// Gövdesiz işlemler (onaya gönder, onayla, geri al, tümünü onayla). Boş nesne kabul edilir;
// seviye_id dahil herhangi bir alan "Bu alan kabul edilmez" ile 422 olur (İK-10, AC-09.5).
export const bosGovdeSemasi = z.strictObject({});

// Sözleşme 3.9: gerekçe zorunludur; trim sonrası boş olamaz (İK-14).
export const retSemasi = z.strictObject({
  aciklama: zorunluMetin(2000, { cokSatirli: true }),
});

export type RetGovde = z.infer<typeof retSemasi>;
