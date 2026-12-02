import { Router, type Request, type RequestHandler, type Response } from 'express';
import { authorize } from '../../middleware/authorize.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import { sorguAl, validateBody, validateQuery } from '../../middleware/validate.js';
import { aktorZorunlu } from '../oturum/aktor.js';
import type { OgrenciServisi } from './ogrenci.service.js';
import type { OgrenciKayitServisi } from './ogrenci-kayit.service.js';
import { ogrenciKayitSemasi, type OgrenciKayitGovde } from './ogrenci-kayit.schemas.js';
import { ogrenciFiltreSorgusu, type OgrenciFiltreSorgusu } from './ogrenci.schemas.js';

// /api/v1/ogrenciler altına bağlanır; yalnızca kök yolu tanımlar (sözleşme 4).
// Yetkilendirme: yalnızca koordinatör; koordinator_id oturumdan zorlanır, istemcinin gönderdiği değer
// yok sayılır (docs/api/kimlik-ve-yetki-api.md 6.7).
// Neden yalnızca '/'? Sonraki görevlerde /ogrenciler/:id/... yolları başka router'dan
// bağlanabilir; bu router onlara düşen istekleri yutmaz.
export function createOgrenciRouter(
  servis: OgrenciServisi,
  kayitServisi: OgrenciKayitServisi,
  // POST /firmalar ile ORTAK kayıt kovası (verilmezse sınır yok).
  kayitHizSiniri: RequestHandler = (_istek, _yanit, sonraki) => {
    sonraki();
  },
): Router {
  const router = Router();

  router.get(
    '/',
    authorize('KOORDINATOR'),
    validateQuery(ogrenciFiltreSorgusu),
    async (_istek: Request, yanit: Response) => {
      yanit
        .status(200)
        .json(await servis.filtrele(aktorZorunlu(yanit), sorguAl<OgrenciFiltreSorgusu>(yanit)));
    },
  );

  // Öğrenci kaydı (FR-04): kimlik gerektirmez; rol sunucuda 'ogrenci' sabitlenir. Location başlığı
  // yoktur: tekil öğrenci okuma ucu tanımlı olmadığından var olmayan yola işaret edilmez (sözleşme 1.1).
  router.post(
    '/',
    kayitHizSiniri,
    authorize('HERKESE_ACIK'),
    validateBody(ogrenciKayitSemasi),
    async (istek: Request<unknown, unknown, OgrenciKayitGovde>, yanit: Response) => {
      yanit.status(201).json(await kayitServisi.kaydet(istek.body));
    },
  );

  router.all('/', yontemDesteklenmez(['GET', 'POST']));

  return router;
}
