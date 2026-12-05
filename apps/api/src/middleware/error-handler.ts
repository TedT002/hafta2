import type { NextFunction, Request, Response } from 'express';
import { logger } from '../config/logger.js';
import { AppError, gecersizIstek, icerikCokBuyuk, sunucuHatasi } from '../errors/app-error.js';
import { MESAJ } from '../errors/messages.js';
import { isPgHatasi, pgHatasiniEsle } from '../errors/pg-error-map.js';

const EN_DERIN_NEDEN_ZINCIRI = 10;

// Hata zincirinin kökü (cause zinciri). Veri tabanı ayrıntısı en dipte bulunur.
function kokHatayiBul(hata: unknown): unknown {
  let simdiki: unknown = hata;
  for (let adim = 0; adim < EN_DERIN_NEDEN_ZINCIRI; adim++) {
    if (!(simdiki instanceof Error) || simdiki.cause === undefined) break;
    simdiki = simdiki.cause;
  }
  return simdiki;
}

// Gövde ayrıştırıcının (body-parser) hataları http-errors yapısındadır:
// durum kodu ve 'expose' işareti taşır. Bunlar istemci hatasıdır.
function govdeHatasiMi(hata: unknown): hata is { status: number; expose: true } {
  return (
    typeof hata === 'object' &&
    hata !== null &&
    'status' in hata &&
    typeof hata.status === 'number' &&
    'expose' in hata &&
    hata.expose === true
  );
}

// Express 5 router, çözülemeyen yüzde kodlamalı yol parametresinde (ör. /basvurular/%E0) URIError
// fırlatır ve ona status 400 ekler; ancak 'expose' işareti YOKTUR. Bu bir istemci hatasıdır, sunucu
// hatası değil: 500 + error log yerine 400 dönmeli. Yalnızca URIError ve 4xx status'u birlikte
// aranır; böylece rastgele bir kodun status alanı taşıması 4xx'e çevrilmez.
function yolKodlamaHatasiMi(hata: unknown): boolean {
  return (
    hata instanceof URIError &&
    'status' in hata &&
    typeof hata.status === 'number' &&
    hata.status >= 400 &&
    hata.status < 500
  );
}

// Her hatayı istemciye güvenli AppError'a indirger. Ham pg hatası burada da
// kalmaz: eşlenemeyen her şey 500 SUNUCU_HATASI olur (sözleşme 5.1, NFR-08).
function normallestir(hata: unknown): AppError {
  if (hata instanceof AppError) return hata;
  if (govdeHatasiMi(hata)) {
    return hata.status === 413 ? icerikCokBuyuk() : gecersizIstek(MESAJ.genel.bozukJson);
  }
  if (yolKodlamaHatasiMi(hata)) return gecersizIstek(MESAJ.genel.gecersizKimlik);
  return pgHatasiniEsle(hata) ?? sunucuHatasi();
}

// Ayrıntı log'a yazılır, istemciye yazılmaz. Kök hatadan (veri tabanı) SQLSTATE,
// kısıt ve tablo adı okunur. pg 'detail' alanı değer içerebileceği için alınmaz.
function hataOzeti(kok: unknown): Record<string, unknown> {
  if (isPgHatasi(kok)) {
    return {
      ad: 'DatabaseError',
      sqlstate: kok.code,
      kisit: kok.constraint,
      tablo: kok.table,
      yigin: kok instanceof Error ? kok.stack : undefined,
    };
  }
  if (kok instanceof Error) {
    return { ad: kok.name, mesaj: kok.message, yigin: kok.stack };
  }
  return { ad: 'BILINMEYEN' };
}

export function errorHandler(
  hata: unknown,
  _istek: Request,
  yanit: Response,
  sonraki: NextFunction,
): void {
  // Yanıt yarım gönderilmişse Express'in varsayılan kapatmasına bırakılır.
  if (yanit.headersSent) {
    sonraki(hata);
    return;
  }

  const kok = kokHatayiBul(hata);
  const uygulamaHatasi = normallestir(hata);
  const sqlstate = isPgHatasi(kok) ? kok.code : undefined;

  yanit.locals.hataKodu = uygulamaHatasi.kod;
  yanit.locals.sqlstate = sqlstate;
  if (isPgHatasi(kok)) {
    yanit.locals.constraint = kok.constraint;
  }

  const baglam = {
    istekId: yanit.locals.istekId,
    hataKodu: uygulamaHatasi.kod,
    sqlstate,
  };
  if (uygulamaHatasi.httpDurum >= 500) {
    // Seviye kök SQLSTATE'e göre seçilir: 23502 (zod'un kaçırdığı boş alan) uyarıdır, diğerleri hatadır.
    const seviye = sqlstate === '23502' ? 'warn' : 'error';
    logger[seviye]({ ...baglam, hata: hataOzeti(kok) }, 'İstek sunucu hatasıyla sonuçlandı');
  } else {
    logger.info(
      { ...baglam, durum: uygulamaHatasi.httpDurum },
      'İstek istemci hatasıyla sonuçlandı',
    );
  }

  yanit.status(uygulamaHatasi.httpDurum).json({
    hata: {
      kod: uygulamaHatasi.kod,
      mesaj: uygulamaHatasi.message,
      alanlar: uygulamaHatasi.alanlar,
    },
  });
}
