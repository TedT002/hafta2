import type { CookieOptions, Request, Response } from 'express';

// Oturum çerezi (docs/api/kimlik-ve-yetki-api.md 4.2).
// Production'da "__Host-" öneki: tarayıcı Secure + Path=/ + Domain'siz olmasını zorunlu kılar,
// alt alan adlarından çerez ezmeyi (cookie tossing) engeller.
export const SURE_MUTLAK_SANIYE = 8 * 60 * 60;

export function cerezAdi(guvenliCerez: boolean): string {
  return guvenliCerez ? '__Host-oturum' : 'oturum';
}

function temelSecenekler(guvenliCerez: boolean): CookieOptions {
  return { httpOnly: true, secure: guvenliCerez, sameSite: 'lax', path: '/' };
}

export function cerezYaz(
  yanit: Response,
  guvenliCerez: boolean,
  token: string,
  kalanSaniye: number,
): void {
  yanit.cookie(cerezAdi(guvenliCerez), token, {
    ...temelSecenekler(guvenliCerez),
    maxAge: Math.max(0, kalanSaniye) * 1000,
  });
}

// Silme, yazmadakiyle AYNI öznitelikleri taşımalıdır; aksi halde tarayıcı çerezi eşleştirmez.
export function cerezSil(yanit: Response, guvenliCerez: boolean): void {
  yanit.clearCookie(cerezAdi(guvenliCerez), temelSecenekler(guvenliCerez));
}

// Cookie başlığından YALNIZCA oturum çerezini okur (yeni bağımlılık yok). Aynı ad birden fazla
// gelirse belirsizlik saldırı yüzeyidir: hiçbiri kabul edilmez.
export function cerezOku(
  istek: Pick<Request, 'headers'>,
  guvenliCerez: boolean,
): string | undefined {
  const baslik = istek.headers.cookie;
  if (baslik === undefined) return undefined;
  const ad = cerezAdi(guvenliCerez);
  let bulunan: string | undefined;
  for (const parca of baslik.split(';')) {
    const ayrac = parca.indexOf('=');
    if (ayrac === -1) continue;
    if (parca.slice(0, ayrac).trim() !== ad) continue;
    if (bulunan !== undefined) return undefined;
    bulunan = parca.slice(ayrac + 1).trim();
  }
  return bulunan === '' ? undefined : bulunan;
}
