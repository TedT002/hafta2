import { z } from 'zod';
import '../../config/zod.js';
import { MESAJ, enFazlaKarakter } from '../../errors/messages.js';
import { metinHatasi, nulIcermez } from '../../validation/ortak.js';
import { sifreAlani } from '../firma/firma.schemas.js';

// Giriş gövdesi: biçim denetimi bilerek GEVŞEKTİR (yalnızca zorunlu/uzunluk). Kullanıcı adı kalıbı
// (KULLANICI_ADI_KALIBI) burada uygulanmaz: hangi kalıbın geçerli olduğu bilgisi sızmasın ve
// kalıp ileride değişse bile eski hesaplar giriş yapabilsin.
// Parola trim EDİLMEZ; en fazla 72 bayt (bcrypt sınırı, kayıt kuralıyla aynı).
const girisSifresi = z
  .string({ error: metinHatasi })
  .min(1, { error: MESAJ.alan.bosOlamaz })
  .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
  .refine((deger) => Buffer.byteLength(deger, 'utf8') <= 72, { error: MESAJ.alan.sifreUzun });

export const girisSemasi = z.strictObject({
  kullanici_adi: z
    .string({ error: metinHatasi })
    .trim()
    .min(1, { error: MESAJ.alan.bosOlamaz })
    .max(50, { error: enFazlaKarakter(50) })
    .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter }),
  sifre: girisSifresi,
});

export type GirisGovde = z.infer<typeof girisSemasi>;

export const sifreDegistirSemasi = z
  .strictObject({
    mevcut_sifre: girisSifresi,
    yeni_sifre: sifreAlani,
    yeni_sifre_tekrar: z.string({ error: metinHatasi }),
  })
  .superRefine((govde, ctx) => {
    // Tekrar yalnızca yeni şifre geçerliyse karşılaştırılır; aksi halde iki hata birden görünürdü.
    if (govde.yeni_sifre_tekrar !== govde.yeni_sifre) {
      ctx.addIssue({
        code: 'custom',
        path: ['yeni_sifre_tekrar'],
        message: MESAJ.oturum.sifrelerEslesmiyor,
      });
    }
  });

export type SifreDegistirGovde = z.infer<typeof sifreDegistirSemasi>;
