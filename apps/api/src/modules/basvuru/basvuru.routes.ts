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
// Öğrenci yalnızca kendi başvurusunu oluşturur/geri çeker (İK-21), firma yalnızca kendi pozisyonuna gelen
// başvuruyu reddeder (İK-20); okumalar rol kapsamıyla sınırlıdır (docs/api/kimlik-ve-yetki-api.md 6.5).
export function createBasvuruRouter(servis: BasvuruServisi): Router {
  const router = Router();
  const idDogrula = validateIdParam('id', 'INTEGER', MESAJ.basvuru.bulunamadi);

  router.get(
    '/',
    authorize('KAPSAMLI_OKUMA'),
    validateQuery(basvuruListeSorgusu),
    async (_istek: Request, yanit: Response) => {
      yanit
        .status(200)
        .json(await servis.listele(aktorZorunlu(yanit), sorguAl<BasvuruListeSorgusu>(yanit)));
    },
  );

  router.post(
    '/',
    authorize('OGRENCI_KENDISI'),
    validateBody(basvuruOlusturSemasi),
    async (istek: Request<unknown, unknown, BasvuruOlusturGovde>, yanit: Response) => {
      const basvuru = await servis.olustur(aktorZorunlu(yanit), istek.body);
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
      yanit.status(200).json(await servis.geriCek(aktorZorunlu(yanit), Number(istek.params.id)));
    },
  );
  router.all('/:id/geri-cek', yontemDesteklenmez(['POST']));

  router.post(
    '/:id/reddet',
    authorize('FIRMA_SAHIBI'),
    idDogrula,
    validateBody(basvuruReddetSemasi),
    async (istek: Request<{ id: string }, unknown, BasvuruReddetGovde>, yanit: Response) => {
      yanit
        .status(200)
        .json(await servis.reddet(aktorZorunlu(yanit), Number(istek.params.id), istek.body));
    },
  );
  router.all('/:id/reddet', yontemDesteklenmez(['POST']));

  router.get(
    '/:id',
    authorize('KAPSAMLI_OKUMA'),
    idDogrula,
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.getir(aktorZorunlu(yanit), Number(istek.params.id)));
    },
  );

  router.all('/:id', yontemDesteklenmez(['GET']));

  return router;
}
