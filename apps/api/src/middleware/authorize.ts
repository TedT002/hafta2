import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { logger } from '../config/logger.js';

// Yetkilendirme kuralı adları (sözleşme 6.4). Bu görevde yalnızca isimlendirilir;
// gerçek denetim yetkilendirme görevinde bu fonksiyon gövdesinde uygulanacaktır.
// HERKESE_ACIK: kimlik gerektirmeyen uç nokta (firma kaydı) için açık işarettir.
export type YetkiKurali =
  | 'FIRMA_SAHIBI_VEYA_KOORDINATOR'
  | 'OTURUM_GEREKLI'
  | 'KOORDINATOR'
  | 'OGRENCI_KENDISI_VEYA_KOORDINATORU'
  | 'OGRENCI_KENDISI'
  | 'KOORDINATOR_KENDISI'
  | 'KOORDINATOR_BAGLI_OGRENCI'
  | 'FIRMA_SAHIBI'
  | 'HERKESE_ACIK';
// OGRENCI_KENDISI: öğrenci kaynağı uca göre değişir — yol parametresi (ogrenciId), gövdedeki
// ogrenci_id (POST /basvurular) veya kaynağın sahibi (başvuru geri çekme). #22'de kural, kaynak
// çözücüyle birlikte uygulanacaktır.

// Yer tutucu: bu görevde kimlik doğrulama yoktur (açık risk, sözleşme 10.3).
// Kural adı denetim izi için loglanır; istek olduğu gibi geçer.
// Not: server.ts, yetkilendirme uygulanana kadar production modunu engeller (fail-closed).
export function authorize(kural: YetkiKurali): RequestHandler {
  return (_istek: Request, _yanit: Response, sonraki: NextFunction): void => {
    logger.debug({ yetkiKurali: kural }, 'Yetkilendirme kancası geçildi (yer tutucu)');
    sonraki();
  };
}
