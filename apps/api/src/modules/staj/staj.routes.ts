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
import type { StajServisi } from './staj.service.js';
import {
  stajGuncellemeSemasi,
  stajListeSorgusu,
  stajOlusturSemasi,
  type StajGuncellemeGovde,
  type StajListeSorgusu,
  type StajOlusturGovde,
} from './staj.schemas.js';

// /api/v1/stajlar altına bağlanır. Staj silinmez (FR-22): DELETE bilinçli olarak 405 döner.
export function createStajRouter(servis: StajServisi): Router {
  const router = Router();

  router.get(
    '/',
    authorize('OTURUM_GEREKLI'),
    validateQuery(stajListeSorgusu),
    async (_istek: Request, yanit: Response) => {
      const sonuc = await servis.listele(sorguAl<StajListeSorgusu>(yanit));
      yanit.status(200).json(sonuc);
    },
  );

  router.post(
    '/',
    authorize('FIRMA_SAHIBI'),
    validateBody(stajOlusturSemasi),
    async (istek: Request<unknown, unknown, StajOlusturGovde>, yanit: Response) => {
      const staj = await servis.kabulEt(istek.body);
      yanit
        .status(201)
        .location(`${istek.baseUrl}/${String(staj.staj_id)}`)
        .json(staj);
    },
  );

  router.all('/', yontemDesteklenmez(['GET', 'POST']));

  router.get(
    '/:id',
    authorize('OTURUM_GEREKLI'),
    validateIdParam('id', 'INTEGER', MESAJ.staj.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.getir(Number(istek.params.id)));
    },
  );

  router.patch(
    '/:id',
    authorize('FIRMA_SAHIBI'),
    validateIdParam('id', 'INTEGER', MESAJ.staj.bulunamadi),
    validateBody(stajGuncellemeSemasi),
    async (istek: Request<{ id: string }, unknown, StajGuncellemeGovde>, yanit: Response) => {
      yanit.status(200).json(await servis.guncelle(Number(istek.params.id), istek.body));
    },
  );

  // Sözleşme 4.3.5: silme yok; mesaj ve Allow başlığı özeldir.
  router.delete('/:id', yontemDesteklenmez(['GET', 'PATCH'], MESAJ.staj.silinemez));

  router.all('/:id', yontemDesteklenmez(['GET', 'PATCH']));

  return router;
}
