import { z } from 'zod';
import '../../config/zod.js';
import { guncellemeGovdesi } from '../../validation/ortak.js';
import { MESAJ, aralikMesaji } from '../../errors/messages.js';
import {
  opsiyonelMetin,
  sayfalamaSorgusu,
  tamSayiSorgu,
  tarihAlani,
} from '../../validation/ortak.js';

const DURUMLAR = ['planlandi', 'devam_ediyor', 'tamamlandi', 'iptal'] as const;

const durumAlani = () => z.enum(DURUMLAR, { error: MESAJ.alan.gecersizDeger });

// Sözleşme 4.3.1: filtreler birlikte uygulanır (AND). Sıralama sabittir.
export const stajListeSorgusu = sayfalamaSorgusu.extend({
  durum: durumAlani().optional(),
  firma_id: tamSayiSorgu(1, 2147483647).optional(),
  ogrenci_id: tamSayiSorgu(1, 2147483647).optional(),
});

export type StajListeSorgusu = z.infer<typeof stajListeSorgusu>;

// basvuru_id INTEGER aralığında pozitif tam sayıdır (sözleşme 4.0.1).
function basvuruIdAlani() {
  return z
    .number({
      error: (sorun) => {
        if (sorun.input === undefined) return MESAJ.alan.zorunlu;
        if (sorun.input === null) return MESAJ.alan.bosOlamaz;
        return MESAJ.alan.tamSayi;
      },
    })
    .int({ error: MESAJ.alan.tamSayi })
    .min(1, { error: aralikMesaji(1, 2147483647) })
    .max(2147483647, { error: aralikMesaji(1, 2147483647) });
}

// Sözleşme 4.3.3: başvuru kabulü ve staj oluşturma. Bitiş tarihi, başlangıçtan
// önce olamaz; bu, tek başına bu gövdeden denetlenebildiği için şemada kontrol edilir.
export const stajOlusturSemasi = z
  .strictObject({
    basvuru_id: basvuruIdAlani(),
    baslangic_tarihi: tarihAlani(),
    bitis_tarihi: tarihAlani().nullable().optional(),
    karar_aciklama: opsiyonelMetin(2000, { cokSatirli: true }),
  })
  .superRefine((govde, ctx) => {
    const bitis = govde.bitis_tarihi;
    if (bitis !== null && bitis !== undefined && bitis < govde.baslangic_tarihi) {
      ctx.addIssue({
        code: 'custom',
        path: ['bitis_tarihi'],
        message: MESAJ.alan.bitisBaslangictanOnce,
        input: bitis,
      });
    }
  });

export type StajOlusturGovde = z.infer<typeof stajOlusturSemasi>;

// Sözleşme 4.3.4: basvuru_id değiştirilemez. Çapraz alan kuralları (geçiş, bitiş
// zorunluluğu) mevcut kayıt bilindiği için serviste denetlenir.
export const stajGuncellemeSemasi = guncellemeGovdesi(
  z.strictObject({
    baslangic_tarihi: tarihAlani().optional(),
    bitis_tarihi: tarihAlani().nullable().optional(),
    durum: durumAlani().optional(),
  }),
);

export type StajGuncellemeGovde = z.infer<typeof stajGuncellemeSemasi>;
