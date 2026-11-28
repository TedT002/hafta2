import { z } from 'zod';
import '../../config/zod.js';
import { guncellemeGovdesi } from '../../validation/ortak.js';
import { MESAJ, aralikMesaji, enFazlaKarakter } from '../../errors/messages.js';
import {
  bosIseNull,
  metinHatasi,
  nulIcermez,
  opsiyonelMetin,
  sayfalamaSorgusu,
  zorunluMetin,
} from '../../validation/ortak.js';

// Parola: düz metin olarak alınır, trim EDİLMEZ (baştaki/sondaki boşluk parolanın parçasıdır).
// Uzunluk kod noktası (karakter) sayısıyla, sınır ise bcrypt'in 72 bayt sınırıyla denetlenir.
const sifreAlani = z
  .string({ error: metinHatasi })
  .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
  .refine((deger) => Array.from(deger).length >= 8, { error: MESAJ.alan.sifreKisa })
  .refine((deger) => Buffer.byteLength(deger, 'utf8') <= 72, { error: MESAJ.alan.sifreUzun });

function webAdresiGecerliMi(deger: string): boolean {
  try {
    const url = new URL(deger);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const webSitesiAlani = z
  .string({ error: metinHatasi })
  .trim()
  .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
  .max(255, { error: enFazlaKarakter(255) })
  .refine((deger) => deger === '' || webAdresiGecerliMi(deger), {
    error: MESAJ.alan.webAdresi,
  })
  .transform(bosIseNull)
  .nullable()
  .optional();

const epostaAlani = z
  .string({ error: metinHatasi })
  .trim()
  .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
  .max(255, { error: enFazlaKarakter(255) })
  .pipe(z.email({ error: MESAJ.alan.eposta }));

// Sözleşme 4.1.3: firma kaydı (kullanıcı + firma tek transaction). .strict() → bilinmeyen alan 422.
export const firmaKayitSemasi = z.strictObject({
  kullanici_adi: zorunluMetin(50),
  eposta: epostaAlani,
  sifre: sifreAlani,
  ad: zorunluMetin(150),
  sehir: opsiyonelMetin(50),
  web_sitesi: webSitesiAlani,
  aciklama: opsiyonelMetin(5000),
});

export type FirmaKayitGovde = z.infer<typeof firmaKayitSemasi>;

// Sözleşme 4.1.4: profil güncelleme. Gövdede en az bir alan olmalıdır.
// sektor_id null kabul edilmez; kaldırma API'de bir senaryo değildir (İK-39 ters yön).
export const firmaGuncellemeSemasi = guncellemeGovdesi(
  z.strictObject({
    ad: zorunluMetin(150).optional(),
    sehir: opsiyonelMetin(50),
    web_sitesi: webSitesiAlani,
    aciklama: opsiyonelMetin(5000),
    sektor_id: z
      .number({
        error: (sorun) =>
          sorun.input === null ? MESAJ.alan.sektorKaldirilamaz : MESAJ.alan.tamSayi,
      })
      .int({ error: MESAJ.alan.tamSayi })
      .min(1, { error: aralikMesaji(1, 32767) })
      .max(32767, { error: aralikMesaji(1, 32767) })
      .optional(),
  }),
);

export type FirmaGuncellemeGovde = z.infer<typeof firmaGuncellemeSemasi>;

// Sözleşme 4.1.1: aktif filtresi yalnızca true | false.
export const firmaListeSorgusu = sayfalamaSorgusu.extend({
  aktif: z
    .enum(['true', 'false'], { error: MESAJ.alan.boolean })
    .transform((deger) => deger === 'true')
    .optional(),
});

export type FirmaListeSorgusu = z.infer<typeof firmaListeSorgusu>;

// Geriye dönük uyumluluk: ortak şema yardımcıları artık src/validation/ortak.ts'dedir.
// Mevcut içe aktarımlar bozulmasın diye bu adlar burada yeniden dışa aktarılır.
export { sayfalamaSorgusu, takvimTarihiMi, tarihAlani } from '../../validation/ortak.js';
