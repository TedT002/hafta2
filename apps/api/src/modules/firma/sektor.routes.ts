import { Router, type Response } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import type { FirmaServisi } from './firma.service.js';

// Sektör yalnızca okunur (sözleşme 4.1.5). Bu router /api/v1/sektorler altına bağlanır.
export function createSektorRouter(servis: FirmaServisi): Router {
  const router = Router();

  router.get('/', authorize('OTURUM_GEREKLI'), async (_istek, yanit: Response) => {
    const sonuc = await servis.sektorleriListele();
    yanit.status(200).json(sonuc);
  });

  router.all('/', yontemDesteklenmez(['GET']));

  return router;
}
