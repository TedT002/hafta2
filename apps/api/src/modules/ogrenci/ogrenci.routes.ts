import { Router, type Request, type Response } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import { sorguAl, validateQuery } from '../../middleware/validate.js';
import type { OgrenciServisi } from './ogrenci.service.js';
import { ogrenciFiltreSorgusu, type OgrenciFiltreSorgusu } from './ogrenci.schemas.js';

// /api/v1/ogrenciler altına bağlanır; yalnızca kök yolu tanımlar (sözleşme 4).
// Yetkilendirme (#22'de ele alınacak): gerçek kuralda koordinator_id oturumdan zorlanır ve
// istemcinin gönderdiği değer yok sayılır; şimdilik yalnızca kural adı loglanır.
// Neden yalnızca '/'? Sonraki görevlerde /ogrenciler/:id/... yolları başka router'dan
// bağlanabilir; bu router onlara düşen istekleri yutmaz.
export function createOgrenciRouter(servis: OgrenciServisi): Router {
  const router = Router();

  router.get(
    '/',
    authorize('KOORDINATOR'),
    validateQuery(ogrenciFiltreSorgusu),
    async (_istek: Request, yanit: Response) => {
      yanit.status(200).json(await servis.filtrele(sorguAl<OgrenciFiltreSorgusu>(yanit)));
    },
  );

  router.all('/', yontemDesteklenmez(['GET']));

  return router;
}
