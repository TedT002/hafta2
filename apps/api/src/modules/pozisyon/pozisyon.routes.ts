import { Router, type Request, type Response } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import { sorguAl, validateIdParam, validateQuery } from '../../middleware/validate.js';
import { MESAJ } from '../../errors/messages.js';
import type { PozisyonServisi } from './pozisyon.service.js';
import { pozisyonAramaSorgusu, type PozisyonAramaSorgusu } from './pozisyon.schemas.js';

// /api/v1/pozisyonlar altına bağlanır. Yalnızca okuma (sözleşme 3).
// Yetkilendirme (#22'de ele alınacak): şimdilik yalnızca kural adı loglanır.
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

  router.all('/', yontemDesteklenmez(['GET']));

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

  router.all('/:id', yontemDesteklenmez(['GET']));

  return router;
}
