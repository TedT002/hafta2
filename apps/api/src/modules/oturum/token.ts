import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

// Oturum token'ı: 256 bit rastgele, çerezde base64url (43 karakter).
// Veri tabanında yalnızca SHA-256 özeti saklanır; tablo sızsa bile çerez üretilemez.
const TOKEN_BAYT = 32;
const TOKEN_BICIMI = /^[A-Za-z0-9_-]{43}$/;

export function tokenUret(): string {
  return randomBytes(TOKEN_BAYT).toString('base64url');
}

// Biçim denetimi, veri tabanına gitmeden bozuk çerezleri eler (ve 32 baytlık özet garantisi verir).
export function tokenBicimiGecerliMi(token: string): boolean {
  return TOKEN_BICIMI.test(token);
}

export function tokenOzeti(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

// CSRF token'ı oturum token'ından türetilir: ayrı sütun ve sır gerekmez. httpOnly çerezi okuyamayan
// bir saldırgan hesaplayamaz; veri tabanındaki özetten de türetilemez ("csrf:" öneki alan ayrımı sağlar).
export function csrfTokenTuret(token: string): string {
  return createHash('sha256').update(`csrf:${token}`, 'utf8').digest('base64url');
}

// Sabit süreli karşılaştırma: eşleşme süresi, ortak önek uzunluğunu sızdırmaz.
export function sabitSureliEsitMi(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
