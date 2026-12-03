import { Router, type Request, type RequestHandler, type Response } from 'express';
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
import type { FirmaServisi } from './firma.service.js';
import {
  firmaGuncellemeSemasi,
  firmaKayitSemasi,
  firmaListeSorgusu,
  type FirmaGuncellemeGovde,
  type FirmaKayitGovde,
  type FirmaListeSorgusu,
} from './firma.schemas.js';

// Bu router /api/v1/firmalar altına bağlanır. Sıra: yetkilendirme → doğrulama → handler.
// Yanıtlarda Location başlığı req.baseUrl ile kurulur; böylece yol burada sabitlenmez.
// kayitHizSiniri: POST /firmalar ile POST /ogrenciler ORTAK kovayı paylaşır (verilmezse sınır yok).
export function createFirmaRouter(
  servis: FirmaServisi,
  kayitHizSiniri: RequestHandler = (_istek, _yanit, sonraki) => {
    sonraki();
  },
): Router {
  const router = Router();

  router.get(
    '/',
    authorize('OTURUM_GEREKLI'),
    validateQuery(firmaListeSorgusu),
    async (_istek: Request, yanit: Response) => {
      const sonuc = await servis.listele(sorguAl<FirmaListeSorgusu>(yanit));
      yanit.status(200).json(sonuc);
    },
  );

  router.post(
    '/',
    kayitHizSiniri,
    authorize('HERKESE_ACIK'),
    validateBody(firmaKayitSemasi),
    async (istek: Request<unknown, unknown, FirmaKayitGovde>, yanit: Response) => {
      const firma = await servis.kaydet(istek.body);
      yanit
        .status(201)
        .location(`${istek.baseUrl}/${String(firma.firma_id)}`)
        .json(firma);
    },
  );

  router.all('/', yontemDesteklenmez(['GET', 'POST']));

  router.get(
    '/:id',
    authorize('OTURUM_GEREKLI'),
    validateIdParam('id', 'INTEGER', MESAJ.firma.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      const firma = await servis.getir(aktorZorunlu(yanit), Number(istek.params.id));
      yanit.status(200).json(firma);
    },
  );

  router.patch(
    '/:id',
    authorize('FIRMA_SAHIBI_VEYA_KOORDINATOR'),
    validateIdParam('id', 'INTEGER', MESAJ.firma.bulunamadi),
    validateBody(firmaGuncellemeSemasi),
    async (istek: Request<{ id: string }, unknown, FirmaGuncellemeGovde>, yanit: Response) => {
      const firma = await servis.guncelle(aktorZorunlu(yanit), Number(istek.params.id), istek.body);
      yanit.status(200).json(firma);
    },
  );

  router.delete(
    '/:id',
    authorize('FIRMA_SAHIBI_VEYA_KOORDINATOR'),
    validateIdParam('id', 'INTEGER', MESAJ.firma.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      const sonuc = await servis.pasiflestir(aktorZorunlu(yanit), Number(istek.params.id));
      yanit.status(200).json(sonuc);
    },
  );

  router.all('/:id', yontemDesteklenmez(['GET', 'PATCH', 'DELETE']));

  router.post(
    '/:id/aktiflestir',
    authorize('FIRMA_SAHIBI_VEYA_KOORDINATOR'),
    validateIdParam('id', 'INTEGER', MESAJ.firma.bulunamadi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      const firma = await servis.aktiflestir(aktorZorunlu(yanit), Number(istek.params.id));
      yanit.status(200).json(firma);
    },
  );

  router.all('/:id/aktiflestir', yontemDesteklenmez(['POST']));

  return router;
}
