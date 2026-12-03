import { z } from 'zod';
import '../config/zod.js';
import { MESAJ, aralikMesaji, enAzKarakter, enFazlaKarakter } from '../errors/messages.js';

// Modüller arasında ortak kullanılan girdi şema yardımcıları (sözleşme 4.0.1, 4.0.2).
// Kural: bu dosya iş kuralı içermez; yalnızca biçim ve sınır denetimi yapar.

const NUL_KARAKTERI = '\u0000';

// NUL karakteri metin alanlarında veri tabanına ve log'a sorun çıkarabilir; reddedilir.
export function nulIcermez(deger: string): boolean {
  return !deger.includes(NUL_KARAKTERI);
}

// Görünen metinlerde (ad, açıklama, başlık vb.) kontrol (Cc) ve biçim (Cf) karakterleri
// reddedilir. Neden? Cf sınıfı yön değiştirme (U+202E "RLO"), sıfır genişlikli (U+200B)
// ve BOM gibi GÖRÜNMEZ karakterleri içerir: bunlarla "Ali" adlı iki ayrı kayıt ya da
// ekranda sahte görünen bir metin üretilebilir (spoofing / Trojan Source benzeri).
// Cc sınıfı satır sonu, sekme, ESC gibi kontrol karakterlerini içerir; log enjeksiyonuna
// ve bozuk çıktıya yol açar. Çok satırlı alanlarda (açıklama) yalnızca \n, \r ve \t serbesttir.
// Ek sınıflar: Zl/Zp (U+2028/2029) satır/paragraf ayırıcıdır (log ve JSON tüketicilerinde satır
// bölme); Cs eşlenmemiş (yalnız) surrogate'tır, geçersiz Unicode'dur; Co özel kullanım alanıdır.
// Cn (atanmamış) bilerek EKLENMEZ: motorun Unicode sürümüne bağlıdır, yeni emojileri yanlışlıkla reddederdi.
// Default_Ignorable_Code_Point: Cf dışında kalan GÖRÜNMEZ karakterleri de kapsar (U+034F birleştirici
// grafem birleştirici, U+115F/U+1160/U+3164/U+FFA0 Hangul dolgu, U+FE00-FE0F varyasyon seçicileri vb.).
// U+2800 (Braille boş desen, kategori So) boşluk gibi görünür ama boşluk sınıfında DEĞİLDİR; ayrıca eklenir.
const GORUNMEZ = '\\p{Default_Ignorable_Code_Point}\\u2800';
const YASAKLI_TEK_SATIR = new RegExp(
  `[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}\\p{Co}${GORUNMEZ}]`,
  'u',
);
const YASAKLI_COK_SATIR = new RegExp(
  `(?![\\t\\n\\r])\\p{Cc}|[\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}\\p{Co}${GORUNMEZ}]`,
  'u',
);

export function gorunenMetinTemizMi(deger: string, cokSatirli = false): boolean {
  return !(cokSatirli ? YASAKLI_COK_SATIR : YASAKLI_TEK_SATIR).test(deger);
}

export interface MetinSecenekleri {
  // true: açıklama gibi çok satırlı alanlar; \n, \r, \t serbest kalır.
  cokSatirli?: boolean;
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

// Tüm metin alanlarının ortak doğrulaması: NUL yok, görünmez/kontrol karakteri yok.
// Sıra önemlidir: aynı alanda ilk başarısız kontrolün mesajı istemciye gider.
function temizMetin(secenek: MetinSecenekleri | undefined) {
  const cokSatirli = secenek?.cokSatirli === true;
  return z
    .string({ error: metinHatasi })
    .trim()
    .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
    .refine((deger) => gorunenMetinTemizMi(deger, cokSatirli), {
      error: MESAJ.alan.gecersizKarakter,
    });
}

// Trim edilmiş, zorunlu metin alanı.
export function zorunluMetin(maksimum: number, secenek?: MetinSecenekleri) {
  return temizMetin(secenek)
    .min(1, { error: MESAJ.alan.bosOlamaz })
    .max(maksimum, { error: enFazlaKarakter(maksimum) });
}

// Ad normalleştirme (firma adı, yetkinlik adı gibi BENZERSİZ olması gereken adlar).
// Neden? uq_*_ad kısıtları bayt eşitliğine bakar: "Acme  A.Ş." (çift boşluk), "Acme\u00a0A.Ş." (bölünmez
// boşluk) ve tam genişlikli "Ａcme" görsel olarak aynı ama veri tabanı için ayrı değerlerdir; sahte
// "ikiz" kayıt açılabilir. Çözüm: kaydetmeden ÖNCE tek kanonik biçime indirmek. Saklanan değer
// normalleştirilmiş olduğundan mevcut UNIQUE kısıtı çakışmayı normalleştirilmiş değer üzerinden yakalar.
//  1) NFKC: uyumluluk eşdeğerlerini (tam genişlik, ligatür, üst simge) ve bileşik/ayrık aksanları birleştirir.
//  2) Tüm boşluk türleri (NBSP, ince boşluk, ideografik boşluk vb.) tek U+0020 olur, uçlar kırpılır.
// Görünmez/biçim (Cf) karakterleri BURADA temizlenmez, doğrulama katmanında reddedilir (sessizce silmek
// girilen değerin kaydedilenden farklı olması demektir).
// Bilinen sınır: homoglif (Kiril "а" ≈ Latin "a") tespiti yapılmaz; NFKC bunları birleştirmez.
export function adNormallestir(deger: string): string {
  return deger.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

// Benzersiz ad alanı: ham değer önce kontrol/biçim karakterleri için denetlenir, sonra normalleştirilir;
// uzunluk sınırı NORMALLEŞTİRİLMİŞ değere uygulanır (NFKC bazı karakterleri uzatabilir, DB sınırı sonuca bakar).
export function adMetni(maksimum: number) {
  return z
    .string({ error: metinHatasi })
    .trim()
    .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
    .refine((deger) => gorunenMetinTemizMi(deger), { error: MESAJ.alan.gecersizKarakter })
    .transform(adNormallestir)
    .pipe(
      z
        .string()
        .min(1, { error: MESAJ.alan.bosOlamaz })
        .max(maksimum, { error: enFazlaKarakter(maksimum) }),
    );
}

// Trim edilmiş, opsiyonel ve null kabul eden metin alanı. Boş → null.
export function opsiyonelMetin(maksimum: number, secenek?: MetinSecenekleri) {
  return temizMetin(secenek)
    .max(maksimum, { error: enFazlaKarakter(maksimum) })
    .transform(bosIseNull)
    .nullable()
    .optional();
}

// Trim edilmiş arama metni (sorgu parametresi). Boş değer 422 döner.
export function aramaMetni(maksimum: number) {
  return temizMetin(undefined)
    .min(1, { error: MESAJ.alan.bosOlamaz })
    .max(maksimum, { error: enFazlaKarakter(maksimum) });
}

// Kullanıcı adı: izin listesi (küçük harf, rakam, . _ -; bkz. KULLANICI_ADI_KALIBI) (docs/06-veri-sozlugu.md yalnızca
// VARCHAR(50) ve büyük/küçük harf duyarsız benzersizlik der; karakter kümesi sözlükte yoktur).
// Neden dar ASCII? (1) lower() ICU kökünde 'İ' ≠ 'i' olduğundan Türkçe harflerle
// "İrem"/"irem" ayrı hesap sayılırdı; (2) homoglif (Kiril 'а' ≈ Latin 'a') taklidi kapanır;
// (3) kullanıcı adı log ve URL'lerde güvenle kullanılır. Karakter ve uzunluk için ayrı
// mesaj verilir ki kullanıcı neyi düzelteceğini bilsin. Büyük harf SESSİZCE küçültülmez:
// girilen değerin kaydedilenle aynı olması şaşırtıcı davranışı önler.
// İlk ve son karakter harf/rakam; noktalar yalnızca tek ve ortada (ardışık nokta yok). Uzunluk 3-50.
// Neden? ".ali", "ali." veya "a..b" biçimleri e-posta/URL benzeri bağlamlarda belirsizlik ve
// taklit (görsel benzerlik) üretir.
export const KULLANICI_ADI_KALIBI = /^[a-z0-9](?:[a-z0-9_-]|\.(?!\.)){1,48}[a-z0-9]$/;

export function kullaniciAdiAlani() {
  return z
    .string({ error: metinHatasi })
    .trim()
    .refine(nulIcermez, { error: MESAJ.alan.gecersizKarakter })
    .min(1, { error: MESAJ.alan.bosOlamaz })
    .min(3, { error: enAzKarakter(3) })
    .max(50, { error: enFazlaKarakter(50) })
    .regex(KULLANICI_ADI_KALIBI, { error: MESAJ.alan.kullaniciAdiKarakter });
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
