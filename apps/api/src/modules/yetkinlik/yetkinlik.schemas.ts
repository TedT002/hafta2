import { z } from 'zod';
import '../../config/zod.js';
import { guncellemeGovdesi } from '../../validation/ortak.js';
import { MESAJ, aralikMesaji } from '../../errors/messages.js';
import {
  aramaMetni,
  opsiyonelMetin,
  sayfalamaSorgusu,
  tamSayiSorgu,
  zorunluMetin,
} from '../../validation/ortak.js';

// Sözleşme 4.2.2: liste sorgusu. kategori_id 1..32767; ara trim sonrası 1..100 karakter.
export const yetkinlikListeSorgusu = sayfalamaSorgusu.extend({
  kategori_id: tamSayiSorgu(1, 32767).optional(),
  ara: aramaMetni(100).optional(),
});

export type YetkinlikListeSorgusu = z.infer<typeof yetkinlikListeSorgusu>;

// kategori_id gövdede SMALLINT aralığında tam sayıdır; null kabul edilmez.
function kategoriIdAlani() {
  return z
    .number({
      error: (sorun) => {
        if (sorun.input === undefined) return MESAJ.alan.zorunlu;
        if (sorun.input === null) return MESAJ.alan.bosOlamaz;
        return MESAJ.alan.tamSayi;
      },
    })
    .int({ error: MESAJ.alan.tamSayi })
    .min(1, { error: aralikMesaji(1, 32767) })
    .max(32767, { error: aralikMesaji(1, 32767) });
}

// Sözleşme 4.2.4: yetkinlik oluşturma. Bilinmeyen alan 422.
export const yetkinlikOlusturSemasi = z.strictObject({
  ad: zorunluMetin(100),
  kategori_id: kategoriIdAlani(),
  aciklama: opsiyonelMetin(5000, { cokSatirli: true }),
});

export type YetkinlikOlusturGovde = z.infer<typeof yetkinlikOlusturSemasi>;

// Sözleşme 4.2.5: tüm alanlar opsiyonel, en az biri gerekli. null yalnızca aciklama'da.
export const yetkinlikGuncellemeSemasi = guncellemeGovdesi(
  z.strictObject({
    ad: zorunluMetin(100).optional(),
    kategori_id: kategoriIdAlani().optional(),
    aciklama: opsiyonelMetin(5000, { cokSatirli: true }),
  }),
);

export type YetkinlikGuncellemeGovde = z.infer<typeof yetkinlikGuncellemeSemasi>;
