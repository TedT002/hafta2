import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { logger } from '../config/logger.js';
import {
  kimlikDogrulanmadi,
  sifreDegistirilmeli,
  yetkisiz,
  type AppError,
} from '../errors/app-error.js';
import type { Rol } from '../modules/oturum/aktor.js';

// Yetkilendirme kuralı adları (docs/api/kimlik-ve-yetki-api.md 6.2).
// HERKESE_ACIK: kimlik gerektirmeyen uç; varsayılan red olduğundan AÇIKÇA yazılmak zorundadır.
export type YetkiKurali =
  | 'FIRMA_SAHIBI_VEYA_KOORDINATOR'
  | 'OTURUM_GEREKLI'
  | 'KAPSAMLI_OKUMA'
  | 'KOORDINATOR'
  | 'OGRENCI_KENDISI_VEYA_KOORDINATORU'
  | 'OGRENCI_KENDISI'
  | 'KOORDINATOR_KENDISI'
  | 'KOORDINATOR_BAGLI_OGRENCI'
  | 'FIRMA_SAHIBI'
  | 'HERKESE_ACIK';

export interface YetkiSecenekleri {
  // İK-32: şifre değişimi beklerken de çalışacak uçlar (ben, çıkış, şifre değiştir) bunu işaretler.
  sifreDegisimindeIzinli?: boolean;
}

const TUM_ROLLER: readonly Rol[] = ['ogrenci', 'firma', 'koordinator'];

// Rol kümesi katmanı. Sahiplik/kapsam (nesne düzeyi) BU katmanda değildir: servis SQL'inde uygulanır
// (kaynağın aynı sorgusunda; kapsam dışı = 404). Böylece "yok" ile "yetkin değil" ayırt edilemez.
const KURAL_ROLLERI: Readonly<Record<YetkiKurali, readonly Rol[]>> = {
  HERKESE_ACIK: TUM_ROLLER,
  OTURUM_GEREKLI: TUM_ROLLER,
  KAPSAMLI_OKUMA: TUM_ROLLER,
  KOORDINATOR: ['koordinator'],
  KOORDINATOR_KENDISI: ['koordinator'],
  KOORDINATOR_BAGLI_OGRENCI: ['koordinator'],
  OGRENCI_KENDISI: ['ogrenci'],
  OGRENCI_KENDISI_VEYA_KOORDINATORU: ['ogrenci', 'koordinator'],
  FIRMA_SAHIBI: ['firma'],
  FIRMA_SAHIBI_VEYA_KOORDINATOR: ['firma', 'koordinator'],
};

// Karar saf fonksiyondur (Express'ten bağımsız, birim test edilebilir). Sıra: kimlik → İK-32 → rol.
export function yetkiKarari(
  kural: YetkiKurali,
  aktor: Response['locals']['aktor'],
  secenek: YetkiSecenekleri,
): AppError | null {
  if (kural === 'HERKESE_ACIK') return null;
  if (aktor === undefined) return kimlikDogrulanmadi();
  if (aktor.sifre_degistirilmeli && secenek.sifreDegisimindeIzinli !== true) {
    return sifreDegistirilmeli();
  }
  if (!KURAL_ROLLERI[kural].includes(aktor.rol)) return yetkisiz();
  return null;
}

// Zorlama bayrağı createApp({ yetkiZorlamasi }) ile app ayarı olarak taşınır. Kapalıyken (geçiş dönemi)
// karar yalnızca "reddedilirdi" olarak loglanır ve istek geçer; mevcut rotalar oturumsuz çalışmaya devam eder.
// Bayrak, tüm rotalar oturumlu hale geldiğinde kaldırılacaktır.
export function authorize(kural: YetkiKurali, secenek: YetkiSecenekleri = {}): RequestHandler {
  return (istek: Request, yanit: Response, sonraki: NextFunction): void => {
    // yetki-zorunlu.ts bu işarete bakar: authorize() çalışmadan 2xx üretilemez.
    yanit.locals.yetkiKurali = kural;

    const ret = yetkiKarari(kural, yanit.locals.aktor, secenek);
    if (ret === null) {
      sonraki();
      return;
    }

    if (istek.app.get('yetkiZorlamasi') === true) {
      sonraki(ret);
      return;
    }
    logger.debug(
      { yetkiKurali: kural, hataKodu: ret.kod },
      'Yetkilendirme reddedilirdi (zorlama kapalı)',
    );
    sonraki();
  };
}
