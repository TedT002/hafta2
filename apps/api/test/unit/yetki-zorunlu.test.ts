// Varsayılan red: authorize() karar tablosu ve kuralsız rotanın çalışma anı yakalaması (sözleşme 6.3).
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { logger } from '../../src/config/logger.js';
import { authorize, yetkiKarari, type YetkiKurali } from '../../src/middleware/authorize.js';
import { yetkiZorunlu } from '../../src/middleware/yetki-zorunlu.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import type { Aktor, Rol } from '../../src/modules/oturum/aktor.js';

function aktor(rol: Rol, sifreDegistirilmeli = false): Aktor {
  return {
    kullanici_id: 1,
    rol,
    ogrenci_id: rol === 'ogrenci' ? 1 : null,
    firma_id: rol === 'firma' ? 1 : null,
    koordinator_id: rol === 'koordinator' ? 1 : null,
    sifre_degistirilmeli: sifreDegistirilmeli,
  };
}

describe('yetkiKarari', () => {
  const tablo: [YetkiKurali, Rol[]][] = [
    ['OTURUM_GEREKLI', ['ogrenci', 'firma', 'koordinator']],
    ['KAPSAMLI_OKUMA', ['ogrenci', 'firma', 'koordinator']],
    ['KOORDINATOR', ['koordinator']],
    ['KOORDINATOR_KENDISI', ['koordinator']],
    ['KOORDINATOR_BAGLI_OGRENCI', ['koordinator']],
    ['OGRENCI_KENDISI', ['ogrenci']],
    ['OGRENCI_KENDISI_VEYA_KOORDINATORU', ['ogrenci', 'koordinator']],
    ['FIRMA_SAHIBI', ['firma']],
    ['FIRMA_SAHIBI_VEYA_KOORDINATOR', ['firma', 'koordinator']],
  ];

  it.each(tablo)('%s: izinli roller geçer, diğerleri 403, aktör yoksa 401', (kural, izinli) => {
    expect(yetkiKarari(kural, undefined, {})?.kod).toBe('KIMLIK_DOGRULANMADI');
    for (const rol of ['ogrenci', 'firma', 'koordinator'] as const) {
      const sonuc = yetkiKarari(kural, aktor(rol), {});
      if (izinli.includes(rol)) expect(sonuc).toBeNull();
      else expect(sonuc?.kod).toBe('YETKISIZ');
    }
  });

  it('HERKESE_ACIK kimliksiz geçer, İK-32 bayrağından da etkilenmez', () => {
    expect(yetkiKarari('HERKESE_ACIK', undefined, {})).toBeNull();
    expect(yetkiKarari('HERKESE_ACIK', aktor('firma', true), {})).toBeNull();
  });

  it('İK-32: bayraklı aktör yalnızca sifreDegisimindeIzinli uçlara girer; sıra kimlik → İK-32 → rol', () => {
    expect(yetkiKarari('OTURUM_GEREKLI', aktor('firma', true), {})?.kod).toBe(
      'SIFRE_DEGISTIRILMELI',
    );
    expect(
      yetkiKarari('OTURUM_GEREKLI', aktor('firma', true), { sifreDegisimindeIzinli: true }),
    ).toBeNull();
    // Rol uyuşmasa bile İK-32 önce gelir.
    expect(yetkiKarari('KOORDINATOR', aktor('firma', true), {})?.kod).toBe('SIFRE_DEGISTIRILMELI');
  });
});

describe('yetkiZorunlu (çalışma anı koruması)', () => {
  function uygulama() {
    const app = express();
    app.use(yetkiZorunlu);
    app.get('/kuralsiz', (_i, y) => {
      y.status(200).json({ gizli: 'veri' });
    });
    app.get('/kuralsiz-yonlendirme', (_i, y) => {
      y.redirect('/baska');
    });
    app.get('/kurali', authorize('HERKESE_ACIK'), (_i, y) => {
      y.status(200).json({ tamam: true });
    });
    app.get('/korumali', authorize('OTURUM_GEREKLI'), (_i, y) => {
      y.status(200).json({ tamam: true });
    });
    app.use(errorHandler);
    return app;
  }

  it('authorize() çalışmadan 2xx/3xx yanıt 500 SUNUCU_HATASI olur, gövde sızmaz ve yetkiKuraliEksik loglanır', async () => {
    const hata = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const yanit = await request(uygulama()).get('/kuralsiz').expect(500);
    await request(uygulama()).get('/kuralsiz-yonlendirme').expect(500);

    expect(yanit.body).toMatchObject({ hata: { kod: 'SUNUCU_HATASI' } });
    expect(JSON.stringify(yanit.body)).not.toContain('gizli');
    expect(hata).toHaveBeenCalledWith(
      expect.objectContaining({ yetkiKuraliEksik: true }),
      expect.any(String),
    );
    hata.mockRestore();
  });

  it('kurallı rota normal çalışır; reddedilen (401) yanıt koruma tarafından değiştirilmez', async () => {
    await request(uygulama()).get('/kurali').expect(200);
    const yanit = await request(uygulama()).get('/korumali').expect(401);
    expect(yanit.body).toMatchObject({ hata: { kod: 'KIMLIK_DOGRULANMADI' } });
  });

  it('authorize() reddi her zaman uygulanır (kapatma anahtarı yoktur): handler hiç çalışmaz', async () => {
    const app = express();
    const handler = vi.fn();
    app.use(yetkiZorunlu);
    app.get('/x', authorize('KOORDINATOR'), (_i, y) => {
      handler();
      y.status(200).json({ tamam: true });
    });
    app.use(errorHandler);
    await request(app).get('/x').expect(401);
    expect(handler).not.toHaveBeenCalled();
  });
});
