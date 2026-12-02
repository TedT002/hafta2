import { Router, type NextFunction, type Request, type Response } from 'express';
import { authorize } from '../../middleware/authorize.js';
import type { HizSiniriAraKatmanlari } from '../../middleware/hiz-siniri.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import { validateBody } from '../../middleware/validate.js';
import { kimlikDogrulanmadi } from '../../errors/app-error.js';
import { cerezOku, cerezSil, cerezYaz } from './cerez.js';
import type { OturumServisi } from './oturum.service.js';
import {
  girisSemasi,
  sifreDegistirSemasi,
  type GirisGovde,
  type SifreDegistirGovde,
} from './oturum.schemas.js';
import { tokenBicimiGecerliMi, tokenOzeti } from './token.js';

// /api/v1/oturum altına bağlanır. Sıra: hız sınırı → yetkilendirme → doğrulama → handler
// (docs/api/kimlik-ve-yetki-api.md 6.1). Kimlik bilgisi taşıyan yanıtlar önbelleğe alınmaz.
// Zorlama bayrağından bağımsız kimlik kapısı: aktör yoksa 401 (biçim doğrulamasından ÖNCE).
function aktorZorunlu(_istek: Request, yanit: Response, sonraki: NextFunction): void {
  sonraki(yanit.locals.aktor === undefined ? kimlikDogrulanmadi() : undefined);
}

export function createOturumRouter(
  servis: OturumServisi,
  hizSinirlari: Pick<HizSiniriAraKatmanlari, 'giris' | 'girisKullanici' | 'sifre'>,
  guvenliCerez: boolean,
): Router {
  const router = Router();

  router.use((_istek, yanit, sonraki) => {
    yanit.setHeader('Cache-Control', 'no-store');
    sonraki();
  });

  router.post(
    '/giris',
    hizSinirlari.giris,
    hizSinirlari.girisKullanici,
    authorize('HERKESE_ACIK'),
    validateBody(girisSemasi),
    async (istek: Request<unknown, unknown, GirisGovde>, yanit: Response) => {
      // İstekte geçerli biçimli bir eski çerez varsa o oturum bu girişle sonlandırılır.
      const eskiToken = cerezOku(istek, guvenliCerez);
      const eskiHash =
        eskiToken !== undefined && tokenBicimiGecerliMi(eskiToken)
          ? tokenOzeti(eskiToken)
          : undefined;

      const sonuc = await servis.giris(istek.body, eskiHash);
      cerezYaz(yanit, guvenliCerez, sonuc.token, sonuc.kalanSaniye);
      yanit.status(200).json(sonuc.dto);
    },
  );
  router.all('/giris', yontemDesteklenmez(['POST']));

  // Çıkış idempotenttir: oturumsuz çağrı da 204. Geçerli oturum varsa CSRF denetimini genel
  // csrfDenetimi ara katmanı zaten yapmıştır.
  router.post('/cikis', authorize('HERKESE_ACIK'), async (_istek: Request, yanit: Response) => {
    const oturum = yanit.locals.oturum;
    if (oturum !== undefined) await servis.cikis(oturum.tokenHash);
    cerezSil(yanit, guvenliCerez);
    yanit.status(204).end();
  });
  router.all('/cikis', yontemDesteklenmez(['POST']));

  // Aktör yoksa aktorZorunlu + handler 401 döner (savunma derinliği): authorize() zorlaması kapalı olsa da
  // oturum uçları kimliksiz çalışmaz.
  router.get(
    '/ben',
    authorize('OTURUM_GEREKLI', { sifreDegisimindeIzinli: true }),
    aktorZorunlu,
    (_istek: Request, yanit: Response) => {
      const { aktor, oturum } = yanit.locals;
      if (aktor === undefined || oturum === undefined) throw kimlikDogrulanmadi();
      yanit.status(200).json(servis.ben(aktor, oturum));
    },
  );
  router.all('/ben', yontemDesteklenmez(['GET']));

  router.post(
    '/sifre-degistir',
    hizSinirlari.sifre,
    authorize('OTURUM_GEREKLI', { sifreDegisimindeIzinli: true }),
    aktorZorunlu,
    validateBody(sifreDegistirSemasi),
    async (istek: Request<unknown, unknown, SifreDegistirGovde>, yanit: Response) => {
      const aktor = yanit.locals.aktor;
      if (aktor === undefined) throw kimlikDogrulanmadi();
      const sonuc = await servis.sifreDegistir(aktor, istek.body);
      cerezYaz(yanit, guvenliCerez, sonuc.token, sonuc.kalanSaniye);
      yanit.status(200).json(sonuc.dto);
    },
  );
  router.all('/sifre-degistir', yontemDesteklenmez(['POST']));

  return router;
}
