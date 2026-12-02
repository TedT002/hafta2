import type { NextFunction, Request, Response } from 'express';
import { logger } from '../config/logger.js';
import { sunucuHatasi } from '../errors/app-error.js';

// Varsayılan red çalışma zamanı koruması (docs/api/kimlik-ve-yetki-api.md 6.3).
// authorize() çalışınca res.locals.yetkiKurali atanır. Bir handler bu değer atanmadan 2xx/3xx yanıt
// bitirmeye çalışırsa yanıt 500'e çevrilir (fail-closed): authorize() eklemeyi unutan bir rota
// sessizce herkese açık kalamaz.
//
// 404/405 ve hata yanıtları 4xx/5xx olduğundan bu korumanın kapsamı dışındadır. CORS ön kontrolü
// (OPTIONS) cors ara katmanında biter; bu ara katman ondan SONRA bağlanır.
export function yetkiZorunlu(istek: Request, yanit: Response, sonraki: NextFunction): void {
  const orijinalEnd = yanit.end.bind(yanit) as (...argumanlar: unknown[]) => Response;

  yanit.end = ((...argumanlar: unknown[]): Response => {
    const basarili = yanit.statusCode >= 200 && yanit.statusCode < 400;
    if (!basarili || yanit.locals.yetkiKurali !== undefined || yanit.headersSent) {
      return orijinalEnd(...argumanlar);
    }

    logger.error(
      {
        yetkiKuraliEksik: true,
        istekId: yanit.locals.istekId,
        metot: istek.method,
        yol: istek.baseUrl + istek.path,
      },
      'Rota authorize() kuralı olmadan başarılı yanıt üretmeye çalıştı; yanıt 500 ile değiştirildi',
    );

    // Orijinal yanıtın başlıkları (uzunluk, ETag, konum, çerez) yeni gövdeyle uyuşmaz: temizlenir.
    for (const baslik of ['Content-Length', 'ETag', 'Location', 'Set-Cookie', 'Content-Type']) {
      yanit.removeHeader(baslik);
    }
    const hata = sunucuHatasi();
    yanit.locals.hataKodu = hata.kod;
    yanit.statusCode = hata.httpDurum;
    yanit.setHeader('Content-Type', 'application/json; charset=utf-8');
    return orijinalEnd(
      JSON.stringify({ hata: { kod: hata.kod, mesaj: hata.message, alanlar: hata.alanlar } }),
    );
  }) as typeof yanit.end;

  sonraki();
}
