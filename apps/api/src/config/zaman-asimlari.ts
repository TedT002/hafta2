// Veri tabanı zaman aşımı sabitleri tek yerde durur; env.ts (doğrulama) ve db/pool.ts (uygulama)
// aynı değerlerden türer, böylece biri değişince diğeri sessizce tutarsız kalmaz.

// Takılan sorgu bağlantıyı kilitleyip havuzu tüketmesin diye sorgu başına üst sınır.
export const STATEMENT_TIMEOUT_MS = 10_000;

// lock_timeout varsayılanı.
export const VARSAYILAN_KILIT_ZAMAN_ASIMI_MS = 5_000;

// lock_timeout üst sınırı statement_timeout'tan KÜÇÜK olmalıdır. Neden? İkisi de sorguyu iptal
// eder; kilit beklemesi statement_timeout'a (57014 → 500) önce ulaşırsa 55P03 → 409 eşlemesi
// hiç devreye girmez ve kullanıcı yanlış biçimde 500 görür.
export const EN_FAZLA_KILIT_ZAMAN_ASIMI_MS = STATEMENT_TIMEOUT_MS - 1;
export const EN_AZ_KILIT_ZAMAN_ASIMI_MS = 100;
