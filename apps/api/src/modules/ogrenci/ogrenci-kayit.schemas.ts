import { z } from 'zod';
import '../../config/zod.js';
import { MESAJ } from '../../errors/messages.js';
import { kullaniciAdiAlani, zorunluMetin } from '../../validation/ortak.js';
import { epostaAlani, sifreAlani } from '../firma/firma.schemas.js';

// Sınıf: 1..4 tam sayı (ck_ogrenci_sinif). Eksik/null/yanlış tip ayrı mesaj alır.
const sinifAlani = z
  .number({
    error: (sorun) => {
      if (sorun.input === undefined) return MESAJ.alan.zorunlu;
      if (sorun.input === null) return MESAJ.alan.bosOlamaz;
      return MESAJ.alan.sinif;
    },
  })
  .int({ error: MESAJ.alan.sinif })
  .min(1, { error: MESAJ.alan.sinif })
  .max(4, { error: MESAJ.alan.sinif });

// Sözleşme 7: öğrenci kaydı. Kullanıcı adı, e-posta ve parola kuralları firma kaydıyla BİREBİR
// aynı bileşenlerden gelir. .strict(): rol, koordinator_id, aktif_mi gibi alanlar 422 olur;
// koordinatör yalnızca otomatik atanır (İK-33).
export const ogrenciKayitSemasi = z.strictObject({
  kullanici_adi: kullaniciAdiAlani(),
  eposta: epostaAlani,
  sifre: sifreAlani,
  ogrenci_no: zorunluMetin(20),
  ad: zorunluMetin(50),
  soyad: zorunluMetin(50),
  bolum: zorunluMetin(100),
  sinif: sinifAlani,
});

export type OgrenciKayitGovde = z.infer<typeof ogrenciKayitSemasi>;
