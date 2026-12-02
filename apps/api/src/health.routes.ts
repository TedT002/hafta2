import { Router, type Response } from 'express';
import type { Pool } from 'pg';
import { logger } from './config/logger.js';
import { query } from './db/query.js';
import { authorize } from './middleware/authorize.js';
import { yontemDesteklenmez } from './middleware/not-found.js';

// GET /api/v1/health: Docker healthcheck ve izleme için. Hata ayrıntısı yanıta yazılmaz.
export function createHealthRouter(pool: Pool): Router {
  const router = Router();

  router.get('/health', authorize('HERKESE_ACIK'), async (_istek, yanit: Response) => {
    try {
      await query(pool, 'SELECT 1');
      yanit.status(200).json({ durum: 'ok', veritabani: 'ok' });
    } catch (hata) {
      logger.error(
        { hataAdi: hata instanceof Error ? hata.name : 'BILINMEYEN' },
        'Sağlık kontrolü başarısız',
      );
      yanit.status(503).json({ durum: 'hata', veritabani: 'erisilemiyor' });
    }
  });

  router.all('/health', yontemDesteklenmez(['GET']));

  return router;
}
