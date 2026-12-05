import type { NextFunction, Request, Response } from 'express';
import { csrfGecersiz } from '../errors/app-error.js';
import { csrfTokenTuret, sabitSureliEsitMi } from '../modules/oturum/token.js';

// CSRF koruması (docs/api/kimlik-ve-yetki-api.md 4.7): oturuma bağlı başlık token'ı + Origin denetimi.
const DURUM_DEGISTIREN_YONTEMLER = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

const GIRIS_YOLU = '/api/v1/oturum/giris';

// Express yol eşleştirmesi büyük/küçük harfe ve sondaki '/' işaretine duyarsızdır (strict routing kapalı):
// '/api/v1/Oturum/giris/' da giriş ucuna gider. Tam eşleşme bu varyantlarla atlatılabildiği için
// karşılaştırma normalleştirilmiş yolla yapılır. Global strict routing açılmaz: başka istekleri kırar.
export function girisYoluMu(yol: string): boolean {
  return yol.toLowerCase().replace(/\/+$/, '') === GIRIS_YOLU;
}

export const CSRF_BASLIGI = 'x-csrf-token';

// Origin başlığı varsa CORS_ORIGIN listesinde ya da isteğin kendi kökeniyle (Host) aynı olmalıdır.
// Neden Host karşılaştırması? Web aynı kökenden (Vite proxy / aynı alan) çağırır; bu durumda CORS listesi
// boş olsa bile meşru istek geçer. Şema (http/https) karşılaştırılmaz: trust proxy kapalıyken TLS sonlandıran
// ters proxy arkasında istek şeması güvenilir biçimde bilinemez.
function originIzinliMi(
  origin: string,
  host: string | undefined,
  corsOrigins: readonly string[],
): boolean {
  if (corsOrigins.includes(origin)) return true;
  if (host === undefined) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    // "null" (sandbox iframe, data: URL) ve bozuk değerler reddedilir.
    return false;
  }
}

export function csrfDenetimi(corsOrigins: readonly string[]) {
  return (istek: Request, yanit: Response, sonraki: NextFunction): void => {
    if (!DURUM_DEGISTIREN_YONTEMLER.has(istek.method)) {
      sonraki();
      return;
    }

    // 1) Origin: oturumsuz uçlar (giriş, kayıt) dahil. Giriş CSRF'ine karşı koruma budur.
    const origin = istek.headers.origin;
    if (origin !== undefined && !originIzinliMi(origin, istek.headers.host, corsOrigins)) {
      sonraki(csrfGecersiz());
      return;
    }

    // Giriş ucunda Origin yoksa tarayıcı çapraz-site göstergesi (Sec-Fetch-Site) reddedilir: Origin'siz çapraz-site
    // giriş CSRF'i. Başlığı göndermeyen istemciler (betik, eski tarayıcı) etkilenmez.
    if (
      origin === undefined &&
      girisYoluMu(istek.path) &&
      istek.headers['sec-fetch-site'] === 'cross-site'
    ) {
      sonraki(csrfGecersiz());
      return;
    }

    // 2) Token: yalnızca geçerli oturum (aktör) varken zorunludur. Oturumsuz istek zaten
    // kimlik denetiminde (authorize) reddedilir; çerezsiz istemciler (betikler) etkilenmez.
    // İstisna: giriş ucu. Eski/bayat bir çerezle gelen kullanıcı yeniden giriş yapabilmelidir (istemcide
    // token kaybolmuş olabilir); giriş CSRF'ine karşı koruma yukarıdaki Origin denetimidir.
    const oturum = yanit.locals.oturum;
    if (oturum !== undefined && !girisYoluMu(istek.path)) {
      const gelen = istek.headers[CSRF_BASLIGI];
      if (typeof gelen !== 'string' || !sabitSureliEsitMi(gelen, oturum.csrfToken)) {
        sonraki(csrfGecersiz());
        return;
      }
    }
    sonraki();
  };
}

// csrfTokenTuret dışa aktarımı: testler ve oturum çözümleme aynı türetmeyi kullanır.
export { csrfTokenTuret };
