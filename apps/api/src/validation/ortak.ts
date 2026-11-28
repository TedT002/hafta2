import { z } from 'zod';
import '../config/zod.js';
import { MESAJ, aralikMesaji, enFazlaKarakter } from '../errors/messages.js';

// Modüller arasında ortak kullanılan girdi şema yardımcıları (sözleşme 4.0.1, 4.0.2).
// Kural: bu dosya iş kuralı içermez; yalnızca biçim ve sınır denetimi yapar.

const NUL_KARAKTERI = '\u0000';

// NUL karakteri metin alanlarında veri tabanına ve log'a sorun çıkarabilir; reddedilir.
export function nulIcermez(deger: string): boolean {
  return !deger.includes(NUL_KARAKTERI);
}

// Eksik alan "zorunlu", null "boş olamaz", diğer tipler "metin olmalıdır" olur.
export function metinHatasi(sorun: { input?: unknown }): string {
  if (sorun.input === undefined) return MESAJ.alan.zorunlu;
  if (sorun.input === null) return MESAJ.alan.bosOlamaz;
  return MESAJ.alan.metin;
}

// Boş (trim sonrası) metin null olarak kaydedilir (sözleşme 4.0.1).
export function bosIseNull(deger: string): string | null {
  return deger === '' ? null : deger;
}

// Trim edilmiş, zorunlu metin alanı.
export function zorunluMetin(maksimum: number) {
  return z
    .string({ error: metinHatasi })
    .trim()
    .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
    .min(1, { error: MESAJ.alan.bosOlamaz })
    .max(maksimum, { error: enFazlaKarakter(maksimum) });
}

// Trim edilmiş, opsiyonel ve null kabul eden metin alanı. Boş → null.
export function opsiyonelMetin(maksimum: number) {
  return z
    .string({ error: metinHatasi })
    .trim()
    .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
    .max(maksimum, { error: enFazlaKarakter(maksimum) })
    .transform(bosIseNull)
    .nullable()
    .optional();
}

// Trim edilmiş arama metni (sorgu parametresi). Boş değer 422 döner.
export function aramaMetni(maksimum: number) {
  return z
    .string({ error: MESAJ.alan.metin })
    .trim()
    .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
    .min(1, { error: MESAJ.alan.bosOlamaz })
    .max(maksimum, { error: enFazlaKarakter(maksimum) });
}

// Tam sayı (sorgu dizgisi için). Sorgu değerleri metin gelir; yalnızca
// ondalıksız, işaretsiz sayılar kabul edilir (ör. "1.5", "-1", "" reddedilir).
export function tamSayiSorgu(min: number, max: number) {
  return z
    .string({ error: MESAJ.alan.tamSayi })
    .regex(/^\d+$/, { error: MESAJ.alan.tamSayi })
    .transform(Number)
    .pipe(
      z
        .number()
        .int({ error: MESAJ.alan.tamSayi })
        .min(min, { error: aralikMesaji(min, max) })
        .max(max, { error: aralikMesaji(min, max) }),
    );
}

// Sözleşme 4.0.2 sayfalama: limit 1..100 (varsayılan 20), offset 0..INTEGER max (varsayılan 0).
export const sayfalamaSorgusu = z.object({
  limit: tamSayiSorgu(1, 100).default(20),
  offset: tamSayiSorgu(0, 2147483647).default(0),
});

function artikYilMi(yil: number): boolean {
  return (yil % 4 === 0 && yil % 100 !== 0) || yil % 400 === 0;
}

// Takvimde geçerli YYYY-MM-DD kontrolü ("2026-02-30" reddedilir). Yıl 1'den başlar;
// PostgreSQL'de yıl sıfır geçerli değildir.
export function takvimTarihiMi(deger: string): boolean {
  const eslesme = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deger);
  if (!eslesme) return false;
  const yil = Number(eslesme[1]);
  const ay = Number(eslesme[2]);
  const gun = Number(eslesme[3]);
  if (yil < 1 || ay < 1 || ay > 12 || gun < 1) return false;
  const aylikGunler = [31, artikYilMi(yil) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return gun <= (aylikGunler[ay - 1] ?? 0);
}

// PATCH gövdeleri için. Gövde tamamen boşsa ({}) "En az bir alan gönderilmelidir" döner.
// Kontrol şemadan ÖNCE ham gövde üzerinde yapılır. Neden? Şemanın sonuna eklenen refine,
// strict şemanın bilinmeyen-alan hatasından sonra çalışır ve boşalmış nesneyi görüp
// yanlış _genel hatası üretir. Bu yardımcı yalnızca gerçekten boş gövdeyi işaretler.
export function guncellemeGovdesi<T extends z.ZodType>(sema: T) {
  return z
    .unknown()
    .superRefine((ham: unknown, ctx) => {
      if (
        typeof ham === 'object' &&
        ham !== null &&
        !Array.isArray(ham) &&
        Object.keys(ham).length === 0
      ) {
        ctx.addIssue({ code: 'custom', path: [], message: MESAJ.alan.enAzBirAlan });
      }
    })
    .pipe(sema);
}

export function tarihAlani() {
  return z
    .string({ error: MESAJ.alan.tarih })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: MESAJ.alan.tarih })
    .refine(takvimTarihiMi, { error: MESAJ.alan.tarih });
}
