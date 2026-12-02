import { Router, type Request, type Response } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import {
  sorguAl,
  validateBody,
  validateIdParam,
  validateQuery,
} from '../../middleware/validate.js';
import { aktorZorunlu } from '../oturum/aktor.js';
import { MESAJ } from '../../errors/messages.js';
import type { PozisyonServisi } from './pozisyon.service.js';
import {
  beklentiEkleSemasi,
  beklentiGuncellemeSemasi,
  pozisyonAramaSorgusu,
  pozisyonGuncellemeSemasi,
  pozisyonOlusturSemasi,
  type BeklentiEkleGovde,
  type BeklentiGuncellemeGovde,
  type PozisyonAramaSorgusu,
  type PozisyonGuncellemeGovde,
  type PozisyonOlusturGovde,
} from './pozisyon.schemas.js';

// /api/v1/pozisyonlar altına bağlanır. Okuma uçları P2-11, yazma uçları EKS-03/04
// (docs/api/pozisyon-yonetimi-api.md). Rol authorize() ile, firma sahipliği servis içinde ve kilit
// sonrası denetlenir (docs/api/kimlik-ve-yetki-api.md 6.6).
export function createPozisyonRouter(servis: PozisyonServisi): Router {
  const router = Router();

  router.get(
    '/',
    authorize('OTURUM_GEREKLI'),
    validateQuery(pozisyonAramaSorgusu),
    async (_istek: Request, yanit: Response) => {
      yanit.status(200).json(await servis.ara(sorguAl<PozisyonAramaSorgusu>(yanit)));
    },
  );

  router.post(
    '/',
    authorize('FIRMA_SAHIBI'),
    validateBody(pozisyonOlusturSemasi),
    async (istek: Request<unknown, unknown, PozisyonOlusturGovde>, yanit: Response) => {
      const pozisyon = await servis.olustur(aktorZorunlu(yanit), istek.body);
      yanit
        .status(201)
        .location(`${istek.baseUrl}/${String(pozisyon.pozisyon_id)}`)
        .json(pozisyon);
    },
  );

  router.all('/', yontemDesteklenmez(['GET', 'POST']));

  // Neden /:id'den ÖNCE? Aksi halde "sehirler" bir kimlik sanılır ve 400 döner.
  router.get('/sehirler', authorize('OTURUM_GEREKLI'), async (_istek, yanit: Response) => {
    yanit.status(200).json(await servis.sehirleriListele());
  });

  router.all('/sehirler', yontemDesteklenmez(['GET']));

  router.get(
    '/:id',
    authorize('OTURUM_GEREKLI'),
    validateIdParam('id', 'INTEGER', MESAJ.pozisyon.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.getir(Number(istek.params.id)));
    },
  );

  router.patch(
    '/:id',
    authorize('FIRMA_SAHIBI'),
    validateIdParam('id', 'INTEGER', MESAJ.pozisyon.bulunamadi),
    validateBody(pozisyonGuncellemeSemasi),
    async (istek: Request<{ id: string }, unknown, PozisyonGuncellemeGovde>, yanit: Response) => {
      yanit
        .status(200)
        .json(await servis.guncelle(aktorZorunlu(yanit), Number(istek.params.id), istek.body));
    },
  );

  // "Silme" pasifleştirmedir (firma ucuyla aynı desen); pozisyon ve başvuru geçmişi korunur.
  router.delete(
    '/:id',
    authorize('FIRMA_SAHIBI'),
    validateIdParam('id', 'INTEGER', MESAJ.pozisyon.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit
        .status(200)
        .json(await servis.pasiflestir(aktorZorunlu(yanit), Number(istek.params.id)));
    },
  );

  router.all('/:id', yontemDesteklenmez(['GET', 'PATCH', 'DELETE']));

  router.post(
    '/:id/yetkinlikler',
    authorize('FIRMA_SAHIBI'),
    validateIdParam('id', 'INTEGER', MESAJ.pozisyon.bulunamadi),
    validateBody(beklentiEkleSemasi),
    async (istek: Request<{ id: string }, unknown, BeklentiEkleGovde>, yanit: Response) => {
      const beklenti = await servis.beklentiEkle(
        aktorZorunlu(yanit),
        Number(istek.params.id),
        istek.body,
      );
      yanit
        .status(201)
        .location(
          `${istek.baseUrl}/${istek.params.id}/yetkinlikler/${String(beklenti.yetkinlik_id)}`,
        )
        .json(beklenti);
    },
  );

  router.all('/:id/yetkinlikler', yontemDesteklenmez(['POST']));

  router.patch(
    '/:id/yetkinlikler/:yetkinlikId',
    authorize('FIRMA_SAHIBI'),
    validateIdParam('id', 'INTEGER', MESAJ.pozisyon.bulunamadi),
    validateIdParam('yetkinlikId', 'SMALLINT', MESAJ.pozisyon.beklentiBulunamadi),
    validateBody(beklentiGuncellemeSemasi),
    async (
      istek: Request<{ id: string; yetkinlikId: string }, unknown, BeklentiGuncellemeGovde>,
      yanit: Response,
    ) => {
      const beklenti = await servis.beklentiGuncelle(
        aktorZorunlu(yanit),
        Number(istek.params.id),
        Number(istek.params.yetkinlikId),
        istek.body,
      );
      yanit.status(200).json(beklenti);
    },
  );

  router.delete(
    '/:id/yetkinlikler/:yetkinlikId',
    authorize('FIRMA_SAHIBI'),
    validateIdParam('id', 'INTEGER', MESAJ.pozisyon.bulunamadi),
    validateIdParam('yetkinlikId', 'SMALLINT', MESAJ.pozisyon.beklentiBulunamadi),
    async (istek: Request<{ id: string; yetkinlikId: string }>, yanit: Response) => {
      await servis.beklentiSil(
        aktorZorunlu(yanit),
        Number(istek.params.id),
        Number(istek.params.yetkinlikId),
      );
      yanit.status(204).end();
    },
  );

  router.all('/:id/yetkinlikler/:yetkinlikId', yontemDesteklenmez(['PATCH', 'DELETE']));

  return router;
}
