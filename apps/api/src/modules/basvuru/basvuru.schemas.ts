import { z } from 'zod';
import '../../config/zod.js';
import { MESAJ, aralikMesaji } from '../../errors/messages.js';
import { sayfalamaSorgusu, tamSayiSorgu, zorunluMetin } from '../../validation/ortak.js';

const DURUMLAR = ['beklemede', 'kabul', 'ret', 'geri_cekildi', 'kapandi'] as const;

// Gövdedeki kimlik: INTEGER aralığında pozitif tam sayı (sözleşme 4.0.1).
function kimlikAlani() {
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

// Sözleşme 3: başvuru oluşturma. durum/karar alanları gövdeden alınmaz (mass assignment kapalı).
// ogrenci_id bilerek yok: başvuran öğrenci oturumdan gelir; gönderilirse strict şema 422 döner.
export const basvuruOlusturSemasi = z.strictObject({
  pozisyon_id: kimlikAlani(),
});

export type BasvuruOlusturGovde = z.infer<typeof basvuruOlusturSemasi>;

// Sözleşme 5: geri çekme gövdesizdir; gelen herhangi bir alan 422 olur.
export const basvuruGeriCekSemasi = z.strictObject({});

// Sözleşme 6: ret gerekçesi zorunlu; trim sonrası boş olamaz (İK-14).
export const basvuruReddetSemasi = z.strictObject({
  karar_aciklama: zorunluMetin(2000, { cokSatirli: true }),
});

export type BasvuruReddetGovde = z.infer<typeof basvuruReddetSemasi>;

// Sözleşme 4: filtreler birlikte uygulanır (AND).
export const basvuruListeSorgusu = sayfalamaSorgusu.extend({
  ogrenci_id: tamSayiSorgu(1, 2147483647).optional(),
  pozisyon_id: tamSayiSorgu(1, 2147483647).optional(),
  firma_id: tamSayiSorgu(1, 2147483647).optional(),
  durum: z.enum(DURUMLAR, { error: MESAJ.alan.gecersizDeger }).optional(),
});

export type BasvuruListeSorgusu = z.infer<typeof basvuruListeSorgusu>;
