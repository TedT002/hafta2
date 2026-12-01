import type { NextFunction, Request, Response } from 'express';
import { gecersizIstek } from '../errors/app-error.js';
import { MESAJ } from '../errors/messages.js';

// Varsayılan izin listesi: yalnızca loopback adları (IPv6 köşeli parantezle yazılır).
export const VARSAYILAN_IZINLI_HOSTLAR: readonly string[] = ['localhost', '127.0.0.1', '[::1]'];

// "ad", "ad:port", "[ipv6]" veya "[ipv6]:port" biçimi. Başka her şey (boşluk, '@', '/', çoklu
// ':' ...) geçersizdir; böylece ayrıştırma belirsizliği saldırı yüzeyi olmaz.
const HOST_BICIMI = /^(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/;

// Host başlığından port'u atıp küçük harfe çevrilmiş adı döndürür; biçim bozuksa null.
export function hostAdiCikar(baslik: string | undefined): string | null {
  if (baslik === undefined) return null;
  const eslesme = HOST_BICIMI.exec(baslik.trim().toLowerCase());
  return eslesme?.[1] ?? null;
}

// DNS rebinding savunması: saldırgan alan adı (evil.example) kurbanın 127.0.0.1'indeki API'ye
// çözümlenirse tarayıcı isteği "same-origin" sayar ve CORS devreye girmez; ama Host başlığı yine
// saldırganın alan adını taşır. Burada yalnızca bilinen adlar kabul edilir.
// Vite proxy (changeOrigin: true) Host'u hedefe göre yeniden yazar (127.0.0.1:3000) → geçer.
export function hostIzinListesi(
  izinli: readonly string[] = VARSAYILAN_IZINLI_HOSTLAR,
): (istek: Request, yanit: Response, sonraki: NextFunction) => void {
  const kume = new Set(izinli.map((h) => h.toLowerCase()));
  return (istek, _yanit, sonraki) => {
    const ad = hostAdiCikar(istek.headers.host);
    if (ad === null || !kume.has(ad)) {
      sonraki(gecersizIstek(MESAJ.genel.gecersizHost));
      return;
    }
    sonraki();
  };
}
