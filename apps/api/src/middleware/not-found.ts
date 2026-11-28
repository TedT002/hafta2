import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../errors/app-error.js';
import { MESAJ } from '../errors/messages.js';

// Tanımsız yol → 404 YOL_BULUNAMADI (sözleşme 4.0.3).
export function notFound(_istek: Request, _yanit: Response, sonraki: NextFunction): void {
  sonraki(
    new AppError({
      httpDurum: 404,
      kod: 'YOL_BULUNAMADI',
      mesaj: MESAJ.genel.yolBulunamadi,
    }),
  );
}

// Kaynakta tanımsız yöntem → 405 + Allow başlığı (sözleşme 4.0.3, 4.3.5).
export function yontemDesteklenmez(
  izinliYontemler: readonly string[],
  mesaj: string = MESAJ.genel.yontemDesteklenmez,
): RequestHandler {
  return (_istek: Request, yanit: Response, sonraki: NextFunction): void => {
    yanit.setHeader('Allow', izinliYontemler.join(', '));
    sonraki(
      new AppError({
        httpDurum: 405,
        kod: 'YONTEM_DESTEKLENMIYOR',
        mesaj,
      }),
    );
  };
}
