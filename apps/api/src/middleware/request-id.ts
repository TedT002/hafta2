import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// Yanıt, log ve doğrulanmış sorgu için kullanılan yerel değişkenlerin tipleri.
declare module 'express-serve-static-core' {
  interface Locals {
    // Sunucunun ürettiği istek kimliği (yanıt başlığı ve tüm log'lar bunu kullanır).
    istekId?: string;
    // İstemcinin gönderdiği kimlik (yalnızca log'da, izleme korelasyonu için).
    istemciIstekId?: string;
    hataKodu?: string;
    sqlstate?: string;
    constraint?: string;
    // validateQuery'nin doğrulanmış sorgu değeri; handler'lar sorguAl ile okur.
    sorgu?: unknown;
  }
}

// İstemci kimliği güvenilmez girdidir. Yalnızca güvenli karakterler ve makul uzunluk
// kabul edilir; aksi halde log'a enjeksiyon yapılabilirdi.
const GECERLI_ISTEMCI_KIMLIGI = /^[A-Za-z0-9._:-]{1,128}$/;

// Her istek için sunucu kendi UUID'sini üretir ve yanıta yazar. İstemcinin değeri
// asla yanıt başlığına veya kimlik olarak kullanılmaz (kimlik sahteciliğini önler).
export function requestId(istek: Request, yanit: Response, sonraki: NextFunction): void {
  const kimlik = randomUUID();
  yanit.locals.istekId = kimlik;

  const gelen = istek.get('X-Request-Id');
  if (gelen !== undefined && GECERLI_ISTEMCI_KIMLIGI.test(gelen)) {
    yanit.locals.istemciIstekId = gelen;
  }

  yanit.setHeader('X-Request-Id', kimlik);
  sonraki();
}
