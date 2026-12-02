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
import type { BasvuruServisi } from './basvuru.service.js';
import {
  basvuruGeriCekSemasi,
  basvuruListeSorgusu,
  basvuruOlusturSemasi,
  basvuruReddetSemasi,
  type BasvuruListeSorgusu,
  type BasvuruOlusturGovde,
  type BasvuruReddetGovde,
} from './basvuru.schemas.js';

// /api/v1/basvurular altına bağlanır. Sıra: yetkilendirme → doğrulama → handler.
// Sahiplik/rol denetimi #22'de: öğrenci yalnızca kendi başvurusunu oluşturur/geri çeker (İK-21),
// firma yalnızca kendi pozisyonuna gelen başvuruyu reddeder (İK-20). Şimdilik yalnızca kural adı loglanır.
export function createBasvuruRouter(servis: BasvuruServisi): Router {
  const router = Router();
  const idDogrula = validateIdParam('id', 'INTEGER', MESAJ.basvuru.bulunamadi);

  router.get(
    '/',
    authorize('OTURUM_GEREKLI'),
    validateQuery(basvuruListeSorgusu),
    async (_istek: Request, yanit: Response) => {
      yanit.status(200).json(await servis.listele(sorguAl<BasvuruListeSorgusu>(yanit)));
    },
  );

  router.post(
    '/',
    authorize('OGRENCI_KENDISI'),
    validateBody(basvuruOlusturSemasi),
    async (istek: Request<unknown, unknown, BasvuruOlusturGovde>, yanit: Response) => {
      const basvuru = await servis.olustur(istek.body);
      yanit
        .status(201)
        .location(`${istek.baseUrl}/${String(basvuru.basvuru_id)}`)
        .json(basvuru);
    },
  );

  router.all('/', yontemDesteklenmez(['GET', 'POST']));

  // Eylem yolları '/:id'den ÖNCE tanımlanır; böylece '/:id' 405 yakalayıcısı onları yutmaz.
  router.post(
    '/:id/geri-cek',
    authorize('OGRENCI_KENDISI'),
    idDogrula,
    validateBody(basvuruGeriCekSemasi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.geriCek(Number(istek.params.id)));
    },
  );
  router.all('/:id/geri-cek', yontemDesteklenmez(['POST']));

  router.post(
    '/:id/reddet',
    authorize('FIRMA_SAHIBI'),
    idDogrula,
    validateBody(basvuruReddetSemasi),
    async (istek: Request<{ id: string }, unknown, BasvuruReddetGovde>, yanit: Response) => {
      yanit.status(200).json(await servis.reddet(Number(istek.params.id), istek.body));
    },
  );
  router.all('/:id/reddet', yontemDesteklenmez(['POST']));

  router.get(
    '/:id',
    authorize('OTURUM_GEREKLI'),
    idDogrula,
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.getir(Number(istek.params.id)));
    },
  );

  router.all('/:id', yontemDesteklenmez(['GET']));

  return router;
}
