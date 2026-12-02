import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { logger } from './config/logger.js';
import { createHealthRouter } from './health.routes.js';
import { errorHandler } from './middleware/error-handler.js';
import { hostIzinListesi } from './middleware/host-izin-listesi.js';
import { notFound } from './middleware/not-found.js';
import { requestId } from './middleware/request-id.js';
import { createFirmaService } from './modules/firma/firma.service.js';
import { createFirmaRouter } from './modules/firma/firma.routes.js';
import { createSektorRouter } from './modules/firma/sektor.routes.js';
import {
  createKategoriRouter,
  createYetkinlikRouter,
} from './modules/yetkinlik/yetkinlik.routes.js';
import { createYetkinlikService } from './modules/yetkinlik/yetkinlik.service.js';
import { createOgrenciRouter } from './modules/ogrenci/ogrenci.routes.js';
import { createOgrenciService } from './modules/ogrenci/ogrenci.service.js';
import { createOgrenciKayitService } from './modules/ogrenci/ogrenci-kayit.service.js';
import { createBasvuruRouter } from './modules/basvuru/basvuru.routes.js';
import { createBasvuruService } from './modules/basvuru/basvuru.service.js';
import { createOgrenciYetkinlikRouter } from './modules/ogrenci-yetkinlik/ogrenci-yetkinlik.routes.js';
import { createOgrenciYetkinlikService } from './modules/ogrenci-yetkinlik/ogrenci-yetkinlik.service.js';
import { createPozisyonRouter } from './modules/pozisyon/pozisyon.routes.js';
import { createPozisyonService } from './modules/pozisyon/pozisyon.service.js';
import { createRaporRouter } from './modules/rapor/rapor.routes.js';
import { createRaporService } from './modules/rapor/rapor.service.js';
import { createStajRouter } from './modules/staj/staj.routes.js';
import { createStajService } from './modules/staj/staj.service.js';

export interface AppBagimliliklari {
  pool: Pool;
  corsOrigins: readonly string[];
  bcryptRounds: number;
  /** Kabul edilen Host başlığı adları; verilmezse yalnızca loopback. */
  izinliHostlar?: readonly string[];
}

// Yalnızca yöntemler sözleşme 6.5'teki listeyle sınırlıdır.
const CORS_YONTEMLERI = ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'];

// Erişim log'u (sözleşme 6.7). Sorgu dizgisi (ara metni dahil) log'a yazılmaz; yalnızca yol.
function erisimLoglayici(istek: Request, yanit: Response, sonraki: NextFunction): void {
  const baslangic = process.hrtime.bigint();
  // Yol, router'lar geri dönmeden ÖNCE alınır: Express bitişte req.path'i sıfırlar.
  const yol = istek.path;
  yanit.on('finish', () => {
    const sureMs = Number(process.hrtime.bigint() - baslangic) / 1_000_000;
    logger.info(
      {
        istekId: yanit.locals.istekId,
        istemciIstekId: yanit.locals.istemciIstekId,
        metot: istek.method,
        yol,
        durum: yanit.statusCode,
        sureMs: Math.round(sureMs),
        hataKodu: yanit.locals.hataKodu,
        sqlstate: yanit.locals.sqlstate,
        constraint: yanit.locals.constraint,
      },
      'istek',
    );
  });
  sonraki();
}

// Uygulama fabrikası: dinleme yapmaz (test için Supertest bu nesneyi kullanır).
export function createApp({
  pool,
  corsOrigins,
  bcryptRounds,
  izinliHostlar,
}: AppBagimliliklari): express.Express {
  const app = express();

  // trust proxy kapalıdır (sözleşme 6.5): istemci IP başlıkları güvenilmez.
  app.set('trust proxy', false);
  app.disable('x-powered-by');

  app.use(requestId);
  // requestId'den hemen sonra: reddedilen istek de istek kimliğiyle yanıtlanır ve loglanır.
  app.use(hostIzinListesi(izinliHostlar));
  app.use(helmet());
  // Yalnızca açıkça listelenen origin'ler için CORS başlığı üretilir; kimlik bilgisi kapalıdır.
  app.use(
    cors({
      origin: (origin, geriCagri) => {
        geriCagri(null, origin !== undefined && corsOrigins.includes(origin));
      },
      methods: CORS_YONTEMLERI,
      credentials: false,
    }),
  );
  app.use(erisimLoglayici);
  // Gövde boyutu sınırı (sözleşme 6.3): 100 KB üstü 413.
  app.use(express.json({ limit: '100kb' }));

  const firmaServisi = createFirmaService({ pool, bcryptTurSayisi: bcryptRounds });
  const yetkinlikServisi = createYetkinlikService(pool);
  const stajServisi = createStajService(pool);
  const pozisyonServisi = createPozisyonService(pool);
  const ogrenciServisi = createOgrenciService(pool);
  const ogrenciKayitServisi = createOgrenciKayitService({ pool, bcryptTurSayisi: bcryptRounds });
  const basvuruServisi = createBasvuruService(pool);
  const ogrenciYetkinlikServisi = createOgrenciYetkinlikService(pool);
  const raporServisi = createRaporService(pool);

  const api = express.Router();
  api.use(createHealthRouter(pool));
  api.use('/sektorler', createSektorRouter(firmaServisi));
  api.use('/firmalar', createFirmaRouter(firmaServisi));
  api.use('/yetkinlik-kategorileri', createKategoriRouter(yetkinlikServisi));
  api.use('/yetkinlikler', createYetkinlikRouter(yetkinlikServisi));
  api.use('/stajlar', createStajRouter(stajServisi));
  api.use('/pozisyonlar', createPozisyonRouter(pozisyonServisi));
  api.use('/ogrenciler', createOgrenciRouter(ogrenciServisi, ogrenciKayitServisi));
  api.use('/basvurular', createBasvuruRouter(basvuruServisi));
  // Öğrenci yetkinlik ve koordinatör onay router'ı da kökte TAM YOLLARLA çalışır
  // (/ogrenciler/:id/yetkinlikler..., /koordinatorler/:id/bekleyen-onaylar, /ogrenci-yetkinlikleri/:id/...).
  // /ogrenciler router'ından sonra bağlanır; o yalnızca '/' tanımladığı için alt yollar buraya düşer.
  api.use(createOgrenciYetkinlikRouter(ogrenciYetkinlikServisi));
  // Rapor router'ı kök altında tam yollarla çalışır; /sektorler ve /ogrenciler router'ları
  // yalnızca '/' tanımladığı için alt yollar buraya düşer. Sıra bilerek en sondadır.
  api.use(createRaporRouter(raporServisi));

  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
