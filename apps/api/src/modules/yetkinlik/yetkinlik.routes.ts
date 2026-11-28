import { Router, type Request, type Response } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import {
  sorguAl,
  validateBody,
  validateIdParam,
  validateQuery,
} from '../../middleware/validate.js';
import { MESAJ } from '../../errors/messages.js';
import type { YetkinlikServisi } from './yetkinlik.service.js';
import {
  yetkinlikGuncellemeSemasi,
  yetkinlikListeSorgusu,
  yetkinlikOlusturSemasi,
  type YetkinlikGuncellemeGovde,
  type YetkinlikListeSorgusu,
  type YetkinlikOlusturGovde,
} from './yetkinlik.schemas.js';

// /api/v1/yetkinlikler altına bağlanır.
export function createYetkinlikRouter(servis: YetkinlikServisi): Router {
  const router = Router();

  router.get(
    '/',
    authorize('OTURUM_GEREKLI'),
    validateQuery(yetkinlikListeSorgusu),
    async (_istek: Request, yanit: Response) => {
      const sonuc = await servis.listele(sorguAl<YetkinlikListeSorgusu>(yanit));
      yanit.status(200).json(sonuc);
    },
  );

  router.post(
    '/',
    authorize('KOORDINATOR'),
    validateBody(yetkinlikOlusturSemasi),
    async (istek: Request<unknown, unknown, YetkinlikOlusturGovde>, yanit: Response) => {
      const yetkinlik = await servis.olustur(istek.body);
      yanit
        .status(201)
        .location(`${istek.baseUrl}/${String(yetkinlik.yetkinlik_id)}`)
        .json(yetkinlik);
    },
  );

  router.all('/', yontemDesteklenmez(['GET', 'POST']));

  router.get(
    '/:id',
    authorize('OTURUM_GEREKLI'),
    validateIdParam('id', 'SMALLINT', MESAJ.yetkinlik.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.getir(Number(istek.params.id)));
    },
  );

  router.patch(
    '/:id',
    authorize('KOORDINATOR'),
    validateIdParam('id', 'SMALLINT', MESAJ.yetkinlik.bulunamadi),
    validateBody(yetkinlikGuncellemeSemasi),
    async (istek: Request<{ id: string }, unknown, YetkinlikGuncellemeGovde>, yanit: Response) => {
      yanit.status(200).json(await servis.guncelle(Number(istek.params.id), istek.body));
    },
  );

  router.delete(
    '/:id',
    authorize('KOORDINATOR'),
    validateIdParam('id', 'SMALLINT', MESAJ.yetkinlik.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      await servis.sil(Number(istek.params.id));
      yanit.status(204).end();
    },
  );

  router.all('/:id', yontemDesteklenmez(['GET', 'PATCH', 'DELETE']));

  return router;
}

// /api/v1/yetkinlik-kategorileri altına bağlanır. Yalnızca okuma (sözleşme 4.2.1).
export function createKategoriRouter(servis: YetkinlikServisi): Router {
  const router = Router();

  router.get('/', authorize('OTURUM_GEREKLI'), async (_istek, yanit: Response) => {
    yanit.status(200).json(await servis.kategorileriListele());
  });

  router.all('/', yontemDesteklenmez(['GET']));

  return router;
}
