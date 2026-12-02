// #22 PR-1 — Giriş TOCTOU kapatma: bcrypt karşılaştırması ile oturum yazımı arasında şifre değişirse
// veya hesap pasifleşirse giriş reddedilir. Zamanlama yarışına dayanılmaz: karşılaştırma adımı enjekte edilir.
import bcrypt from 'bcrypt';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { createOturumService } from '../../src/modules/oturum/oturum.service.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { kullaniciAdiOku, rastgeleSifre, sifreAta } from '../helpers/oturum.js';
import { firmaEkle } from '../setup/fixtures.js';

let havuz: Pool;
beforeAll(() => {
  havuz = createTestPool();
});
beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});
afterAll(async () => {
  await havuz.end();
});

async function oturumSayisi(kullaniciId: number): Promise<number> {
  const s = await query<{ n: number }>(
    havuz,
    'SELECT count(*)::int AS n FROM oturum WHERE kullanici_id = $1',
    [kullaniciId],
  );
  return s[0]?.n ?? 0;
}

async function hazirla() {
  const firma = await firmaEkle(havuz);
  const sifre = await sifreAta(havuz, firma.kullaniciId);
  return { id: firma.kullaniciId, ad: await kullaniciAdiOku(havuz, firma.kullaniciId), sifre };
}

describe('giriş: karşılaştırma ile oturum yazımı arası değişiklik', () => {
  it('TC-22.70 [N] arada şifre değişirse eski parolayla giriş 401 GIRIS_BASARISIZ; oturum açılmaz', async () => {
    const h = await hazirla();
    const servis = createOturumService({
      pool: havuz,
      bcryptTurSayisi: 10,
      // bcrypt doğru sonucu verir, ama dönmeden hemen önce başka bir istek şifreyi değiştirir.
      karsilastir: async (sifre, ozet) => {
        const sonuc = await bcrypt.compare(sifre, ozet);
        await sifreAta(havuz, h.id, rastgeleSifre());
        return sonuc;
      },
    });

    await expect(
      servis.giris({ kullanici_adi: h.ad, sifre: h.sifre }, undefined),
    ).rejects.toMatchObject({
      httpDurum: 401,
      kod: 'GIRIS_BASARISIZ',
    });
    expect(await oturumSayisi(h.id)).toBe(0);
  });

  it('TC-22.71 [N] arada hesap pasifleşirse giriş reddedilir; oturum sayısı değişmez', async () => {
    const h = await hazirla();
    const servis = createOturumService({
      pool: havuz,
      bcryptTurSayisi: 10,
      karsilastir: async (sifre, ozet) => {
        const sonuc = await bcrypt.compare(sifre, ozet);
        await query(havuz, 'UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [h.id]);
        return sonuc;
      },
    });

    await expect(
      servis.giris({ kullanici_adi: h.ad, sifre: h.sifre }, undefined),
    ).rejects.toMatchObject({
      kod: 'GIRIS_BASARISIZ',
    });
    expect(await oturumSayisi(h.id)).toBe(0);
  });

  it('TC-22.72 [P] arada değişiklik yoksa giriş başarılıdır (kilit normal akışı bozmaz)', async () => {
    const h = await hazirla();
    const servis = createOturumService({ pool: havuz, bcryptTurSayisi: 10 });

    const sonuc = await servis.giris({ kullanici_adi: h.ad, sifre: h.sifre }, undefined);

    expect(sonuc.dto.kullanici_id).toBe(h.id);
    expect(await oturumSayisi(h.id)).toBe(1);
  });
});
