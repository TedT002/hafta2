import { Router, type Request, type Response } from 'express';
import { MESAJ } from '../../errors/messages.js';
import { authorize } from '../../middleware/authorize.js';
import { yontemDesteklenmez } from '../../middleware/not-found.js';
import {
  sorguAl,
  validateBody,
  validateIdParam,
  validateQuery,
} from '../../middleware/validate.js';
import { aktorZorunlu } from '../oturum/aktor.js';
import type { OgrenciYetkinlikServisi } from './ogrenci-yetkinlik.service.js';
import {
  bekleyenListeSorgusu,
  bosGovdeSemasi,
  kayitEkleSemasi,
  kayitListeSorgusu,
  retSemasi,
  type BekleyenListeSorgusu,
  type KayitEkleGovde,
  type KayitListeSorgusu,
  type RetGovde,
} from './ogrenci-yetkinlik.schemas.js';

const SEVIYELER_YOLU = '/seviyeler';
const OGRENCI_KAYITLARI_YOLU = '/ogrenciler/:ogrenciId/yetkinlikler';
const ONAYA_GONDER_YOLU = `${OGRENCI_KAYITLARI_YOLU}/onaya-gonder`;
const TUMUNU_ONAYLA_YOLU = `${OGRENCI_KAYITLARI_YOLU}/tumunu-onayla`;
const TEK_KAYIT_YOLU = `${OGRENCI_KAYITLARI_YOLU}/:id`;
const BEKLEYEN_YOLU = '/koordinatorler/:koordinatorId/bekleyen-onaylar';
const KARAR_TABANI = '/ogrenci-yetkinlikleri/:id';

const ogrenciKimligiDogrula = validateIdParam('ogrenciId', 'INTEGER', MESAJ.ogrenci.bulunamadi);
const kayitKimligi = validateIdParam('id', 'INTEGER', MESAJ.ogrenciYetkinlik.bulunamadi);

// /api/v1 köküne TAM YOLLARLA bağlanır (app.ts'de /ogrenciler router'ından sonra). Neden çakışma
// olmaz? /ogrenciler router'ı yalnızca '/' tanımlar; alt yollar ona takılmadan buraya düşer.
// Sabit yollar (onaya-gonder, tumunu-onayla) ':id' yolundan ÖNCE tanımlanır; yoksa 'onaya-gonder'
// bir kayıt kimliği sanılıp 400 / yanlış 405 üretirdi.
// Yetkilendirme: rol authorize() ile; sahiplik/kapsam serviste (öğrenci kendisi, koordinatör bağlı
// öğrencisi) ve kapsam dışı 404'tür (docs/api/kimlik-ve-yetki-api.md 6.6).
export function createOgrenciYetkinlikRouter(servis: OgrenciYetkinlikServisi): Router {
  const router = Router();

  // --- Seviye sözlüğü (AC-04.2) ---
  router.get(
    SEVIYELER_YOLU,
    authorize('OTURUM_GEREKLI'),
    async (_istek: Request, yanit: Response) => {
      yanit.status(200).json({ veri: await servis.seviyeleriListele() });
    },
  );
  router.all(SEVIYELER_YOLU, yontemDesteklenmez(['GET']));

  // --- Öğrenci kayıt listesi / ekleme ---
  router.get(
    OGRENCI_KAYITLARI_YOLU,
    authorize('OGRENCI_KENDISI_VEYA_KOORDINATORU'),
    ogrenciKimligiDogrula,
    validateQuery(kayitListeSorgusu),
    async (istek: Request<{ ogrenciId: string }>, yanit: Response) => {
      yanit
        .status(200)
        .json(
          await servis.listele(
            aktorZorunlu(yanit),
            Number(istek.params.ogrenciId),
            sorguAl<KayitListeSorgusu>(yanit),
          ),
        );
    },
  );

  router.post(
    OGRENCI_KAYITLARI_YOLU,
    authorize('OGRENCI_KENDISI'),
    ogrenciKimligiDogrula,
    validateBody(kayitEkleSemasi),
    async (istek: Request<{ ogrenciId: string }, unknown, KayitEkleGovde>, yanit: Response) => {
      const ogrenciId = Number(istek.params.ogrenciId);
      const kayit = await servis.ekle(aktorZorunlu(yanit), ogrenciId, istek.body);
      yanit
        .status(201)
        .location(
          `${istek.baseUrl}/ogrenciler/${String(ogrenciId)}/yetkinlikler/${String(kayit.ogrenci_yetkinlik_id)}`,
        )
        .json(kayit);
    },
  );
  router.all(OGRENCI_KAYITLARI_YOLU, yontemDesteklenmez(['GET', 'POST']));

  // --- Sabit alt yollar (':id' yolundan önce) ---
  router.post(
    ONAYA_GONDER_YOLU,
    authorize('OGRENCI_KENDISI'),
    ogrenciKimligiDogrula,
    validateBody(bosGovdeSemasi),
    async (istek: Request<{ ogrenciId: string }>, yanit: Response) => {
      yanit
        .status(200)
        .json(await servis.onayaGonder(aktorZorunlu(yanit), Number(istek.params.ogrenciId)));
    },
  );
  router.all(ONAYA_GONDER_YOLU, yontemDesteklenmez(['POST']));

  router.post(
    TUMUNU_ONAYLA_YOLU,
    authorize('KOORDINATOR_BAGLI_OGRENCI'),
    ogrenciKimligiDogrula,
    validateBody(bosGovdeSemasi),
    async (istek: Request<{ ogrenciId: string }>, yanit: Response) => {
      yanit
        .status(200)
        .json(await servis.tumunuOnayla(aktorZorunlu(yanit), Number(istek.params.ogrenciId)));
    },
  );
  router.all(TUMUNU_ONAYLA_YOLU, yontemDesteklenmez(['POST']));

  // --- Tek kayıt ---
  router.get(
    TEK_KAYIT_YOLU,
    authorize('OGRENCI_KENDISI_VEYA_KOORDINATORU'),
    ogrenciKimligiDogrula,
    kayitKimligi,
    async (istek: Request<{ ogrenciId: string; id: string }>, yanit: Response) => {
      yanit
        .status(200)
        .json(
          await servis.getir(
            aktorZorunlu(yanit),
            Number(istek.params.ogrenciId),
            Number(istek.params.id),
          ),
        );
    },
  );

  router.delete(
    TEK_KAYIT_YOLU,
    authorize('OGRENCI_KENDISI'),
    ogrenciKimligiDogrula,
    kayitKimligi,
    async (istek: Request<{ ogrenciId: string; id: string }>, yanit: Response) => {
      await servis.sil(
        aktorZorunlu(yanit),
        Number(istek.params.ogrenciId),
        Number(istek.params.id),
      );
      yanit.status(204).end();
    },
  );
  router.all(TEK_KAYIT_YOLU, yontemDesteklenmez(['GET', 'DELETE']));

  // --- Koordinatörün bekleyen onayları (AC-07.4) ---
  router.get(
    BEKLEYEN_YOLU,
    authorize('KOORDINATOR_KENDISI'),
    validateIdParam('koordinatorId', 'SMALLINT', MESAJ.koordinator.bulunamadi),
    validateQuery(bekleyenListeSorgusu),
    async (istek: Request<{ koordinatorId: string }>, yanit: Response) => {
      yanit
        .status(200)
        .json(
          await servis.bekleyenleriListele(
            aktorZorunlu(yanit),
            Number(istek.params.koordinatorId),
            sorguAl<BekleyenListeSorgusu>(yanit),
          ),
        );
    },
  );
  router.all(BEKLEYEN_YOLU, yontemDesteklenmez(['GET']));

  // --- Koordinatör kararları ---
  const ONAYLA_YOLU = `${KARAR_TABANI}/onayla`;
  router.post(
    ONAYLA_YOLU,
    authorize('KOORDINATOR_BAGLI_OGRENCI'),
    kayitKimligi,
    validateBody(bosGovdeSemasi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.onayla(aktorZorunlu(yanit), Number(istek.params.id)));
    },
  );
  router.all(ONAYLA_YOLU, yontemDesteklenmez(['POST']));

  const REDDET_YOLU = `${KARAR_TABANI}/reddet`;
  router.post(
    REDDET_YOLU,
    authorize('KOORDINATOR_BAGLI_OGRENCI'),
    kayitKimligi,
    validateBody(retSemasi),
    async (istek: Request<{ id: string }, unknown, RetGovde>, yanit: Response) => {
      yanit
        .status(200)
        .json(
          await servis.reddet(aktorZorunlu(yanit), Number(istek.params.id), istek.body.aciklama),
        );
    },
  );
  router.all(REDDET_YOLU, yontemDesteklenmez(['POST']));

  const GERI_AL_YOLU = `${KARAR_TABANI}/geri-al`;
  router.post(
    GERI_AL_YOLU,
    authorize('KOORDINATOR_BAGLI_OGRENCI'),
    kayitKimligi,
    validateBody(bosGovdeSemasi),
    async (istek: Request<{ id: string }>, yanit: Response) => {
      yanit.status(200).json(await servis.geriAl(aktorZorunlu(yanit), Number(istek.params.id)));
    },
  );
  router.all(GERI_AL_YOLU, yontemDesteklenmez(['POST']));

  return router;
}
