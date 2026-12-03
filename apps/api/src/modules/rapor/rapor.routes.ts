import { Router, type NextFunction, type Request, type Response } from 'express';
import { gecersizIstek } from '../../errors/app-error.js';
import { MESAJ } from '../../errors/messages.js';
import { authorize } from '../../middleware/authorize.js';
import type { HizSiniriAraKatmanlari } from '../../middleware/hiz-siniri.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import { sorguAl, validateIdParam, validateQuery } from '../../middleware/validate.js';
import { aktorZorunlu } from '../oturum/aktor.js';
import type { RaporServisi } from './rapor.service.js';
import { talepRaporuSorgusu, type TalepRaporuSorgusu } from './rapor.schemas.js';

const BEKLENTI_YOLU = '/sektorler/:id/beklenti';
const KARSILASTIRMA_YOLU = '/ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma';
const TALEP_YOLU = '/raporlar/en-cok-talep-edilen-yetkinlikler';

// :sektorId için yalnızca BİÇİM denetimi (400). Aralık denetimi bilerek serviste yapılır:
// sözleşme 5.2 "ikisi de yoksa öğrenci mesajı" der; aralık dışı sektör burada 404 verseydi
// var olmayan öğrenci ile birlikte sektör mesajı öne geçerdi.
function sektorKimligiBicimi(istek: Request, _yanit: Response, sonraki: NextFunction): void {
  const ham: unknown = istek.params.sektorId;
  if (typeof ham !== 'string' || !/^\d{1,10}$/.test(ham) || Number(ham) < 1) {
    sonraki(gecersizIstek(MESAJ.genel.gecersizKimlik));
    return;
  }
  sonraki();
}

// /api/v1 köküne TAM YOLLARLA bağlanır (app.ts'de /sektorler ve /ogrenciler router'larından sonra).
// Neden çakışma olmaz? O router'lar yalnızca '/' yolunu tanımlar; /sektorler/1/beklenti isteği
// onlarda eşleşmeden geçer ve buraya düşer. Yalnızca okuma: diğer metotlar 405 (Allow: GET).
// Hız sınırı: her uçta authorize'DAN SONRA (kova anahtarı aktör kimliğidir; yetkisiz istek kovayı tüketmez).
// Yetkilendirme: karşılaştırmada kapsam (öğrenci kendisi / koordinatör bağlı öğrencisi) serviste SQL ile.
export function createRaporRouter(
  servis: RaporServisi,
  hizSinirlari: Pick<HizSiniriAraKatmanlari, 'rapor'>,
): Router {
  const router = Router();

  router.get(
    BEKLENTI_YOLU,
    authorize('OTURUM_GEREKLI'),
    hizSinirlari.rapor,
    validateIdParam('id', 'SMALLINT', MESAJ.sektor.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.sektorBeklentisi(Number(istek.params.id)));
    },
  );
  router.all(BEKLENTI_YOLU, yontemDesteklenmez(['GET']));

  router.get(
    KARSILASTIRMA_YOLU,
    authorize('OGRENCI_KENDISI_VEYA_KOORDINATORU'),
    hizSinirlari.rapor,
    validateIdParam('ogrenciId', 'INTEGER', MESAJ.ogrenci.bulunamadi),
    sektorKimligiBicimi,
    async (istek: Request<{ ogrenciId: string; sektorId: string }>, yanit: Response) => {
      yanit
        .status(200)
        .json(
          await servis.karsilastirma(
            aktorZorunlu(yanit),
            Number(istek.params.ogrenciId),
            Number(istek.params.sektorId),
          ),
        );
    },
  );
  router.all(KARSILASTIRMA_YOLU, yontemDesteklenmez(['GET']));

  router.get(
    TALEP_YOLU,
    authorize('OTURUM_GEREKLI'),
    hizSinirlari.rapor,
    validateQuery(talepRaporuSorgusu),
    async (_istek: Request, yanit: Response) => {
      yanit.status(200).json(await servis.talepRaporu(sorguAl<TalepRaporuSorgusu>(yanit)));
    },
  );
  router.all(TALEP_YOLU, yontemDesteklenmez(['GET']));

  return router;
}
