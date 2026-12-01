// P2-13 — Hesap/rol (FR-02, İK-28), firma sektörü (FR-17, İK-39), talepler (FR-15, FR-16) ve
// koordinatör hesabı varsayılanları (FR-37). Seviye: veri tabanı (gerçek trigger ve kısıtlar).
//
// Trigger hatası beklentisi: 23514 + mesaj öneki "İK-xx:" (err.constraint trigger'larda boştur).
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import {
  dunyaIleIslem,
  kullaniciEkle,
  sektorTalebiEkle,
  yetkinlikTalebiEkle,
} from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { savepointIcinde } from '../helpers/islem.js';
import { expectIkIhlali, expectKisitIhlali } from '../helpers/pg-hata.js';
import { gecerliSatir, satirEkle } from '../helpers/satir-kurucu.js';
import { seedliVeritabaniKur, type GeciciVeritabani } from '../helpers/seedli-veritabani.js';
import { tanimlayici } from '../helpers/tanimlayici.js';
import { firmaEkle, pozisyonEkle, yetkinlikEkle } from '../setup/fixtures.js';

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

describe('TC-02.x: profil yalnızca aynı roldeki hesaba bağlanır (FR-02, İK-28)', () => {
  it('TC-02.1 [N] rolü firma olan kullanıcıya öğrenci profili bağlanamaz (trg_ogrenci_ik28_rol)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const firmaKullanicisi = await kullaniciEkle(c, 'firma');
      const satir = { ...(await gecerliSatir(c, 'ogrenci', d)), kullanici_id: firmaKullanicisi };
      await expectIkIhlali(satirEkle(c, 'ogrenci', satir), { ik: 'İK-28' });
    });
  });

  it('TC-02.1 [P] rolü öğrenci olan kullanıcıya öğrenci profili bağlanır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ogrenciKullanicisi = await kullaniciEkle(c, 'ogrenci');
      const satir = { ...(await gecerliSatir(c, 'ogrenci', d)), kullanici_id: ogrenciKullanicisi };
      await expect(satirEkle(c, 'ogrenci', satir)).resolves.toBeUndefined();
    });
  });

  it('TC-02.2 [N] rolü öğrenci olan kullanıcıya koordinatör profili bağlanamaz (trg_koordinator_ik28_rol)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const ogrenciKullanicisi = await kullaniciEkle(c, 'ogrenci');
      const satir = {
        ...(await gecerliSatir(c, 'koordinator', d)),
        kullanici_id: ogrenciKullanicisi,
      };
      await expectIkIhlali(satirEkle(c, 'koordinator', satir), { ik: 'İK-28' });
    });
  });

  it('TC-02.2 [P] rolü koordinatör olan kullanıcıya koordinatör profili bağlanır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expect(
        satirEkle(c, 'koordinator', await gecerliSatir(c, 'koordinator', d)),
      ).resolves.toBeUndefined();
    });
  });

  it('TC-02.3 [N] rolü koordinatör olan kullanıcıya firma profili bağlanamaz; mevcut firma da başka role taşınamaz (trg_firma_ik28_rol)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const koordinatorKullanicisi = await kullaniciEkle(c, 'koordinator');
      await savepointIcinde(c, async () => {
        const satir = {
          ...(await gecerliSatir(c, 'firma', d)),
          kullanici_id: koordinatorKullanicisi,
        };
        await expectIkIhlali(satirEkle(c, 'firma', satir), { ik: 'İK-28' });
      });
      // UPDATE yolu: kullanici_id değişimi de aynı denetimden geçer (trigger "UPDATE OF kullanici_id").
      await savepointIcinde(c, async () => {
        await expectIkIhlali(
          query(c, 'UPDATE firma SET kullanici_id = $2 WHERE firma_id = $1', [
            d.firma.firmaId,
            koordinatorKullanicisi,
          ]),
          { ik: 'İK-28' },
        );
      });
    });
  });

  it('TC-02.3 [P] rolü firma olan kullanıcıya firma profili bağlanır; firma başka bir firma hesabına taşınabilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const baskaFirmaKullanicisi = await kullaniciEkle(c, 'firma');
      await expect(
        query(c, 'UPDATE firma SET kullanici_id = $2 WHERE firma_id = $1', [
          d.firma.firmaId,
          baskaFirmaKullanicisi,
        ]),
      ).resolves.toEqual([]);
      await expect(
        satirEkle(c, 'firma', await gecerliSatir(c, 'firma', d)),
      ).resolves.toBeUndefined();
    });
  });

  it('TC-02.4 [N] profili olan kullanıcının rolü değiştirilemez (trg_kullanici_ik28_rol_degisikligi)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expectIkIhlali(
        query(c, "UPDATE kullanici SET rol = 'koordinator' WHERE kullanici_id = $1", [
          d.firma.kullaniciId,
        ]),
        { ik: 'İK-28' },
      );
    });
  });

  it('TC-02.4 [P] profili olmayan kullanıcının rolü değiştirilebilir', async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const profilsiz = await kullaniciEkle(c, 'ogrenci');
      await query(c, "UPDATE kullanici SET rol = 'koordinator' WHERE kullanici_id = $1", [
        profilsiz,
      ]);
      const satirlar = await query<{ rol: string }>(
        c,
        'SELECT rol FROM kullanici WHERE kullanici_id = $1',
        [profilsiz],
      );
      expect(satirlar[0]?.rol).toBe('koordinator');
    });
  });
});

describe('TC-17.x: sektörsüz firma pozisyon açamaz (FR-17, AC-14.5, İK-39)', () => {
  it('TC-17.1 [N] sektörü NULL firma pozisyon ekleyemez; pasif pozisyonu aktifleştiremez; pozisyonu sektörsüz firmaya taşıyamaz (trg_pozisyon_ik39_firma_sektor)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const sektorsuz = await firmaEkle(c, { sektorId: null });

      // (a) INSERT
      await savepointIcinde(c, async () => {
        await expectIkIhlali(pozisyonEkle(c, { firmaId: sektorsuz.firmaId }), { ik: 'İK-39' });
      });

      // (b) Pasif pozisyonu aktifleştirme: önce sektör kaldırılır (aktif pozisyon yok → serbest),
      //     sonra aktifleştirme İK-39 ile durdurulur.
      await savepointIcinde(c, async () => {
        const baskaFirma = await firmaEkle(c);
        const pasif = await pozisyonEkle(c, { firmaId: baskaFirma.firmaId, aktif: false });
        await query(c, 'UPDATE firma SET sektor_id = NULL WHERE firma_id = $1', [
          baskaFirma.firmaId,
        ]);
        await expectIkIhlali(
          query(c, 'UPDATE pozisyon SET aktif_mi = TRUE WHERE pozisyon_id = $1', [pasif]),
          { ik: 'İK-39' },
        );
      });

      // (c) Pozisyonu sektörsüz firmaya taşıma
      await savepointIcinde(c, async () => {
        await expectIkIhlali(
          query(c, 'UPDATE pozisyon SET firma_id = $2 WHERE pozisyon_id = $1', [
            d.pozisyonId,
            sektorsuz.firmaId,
          ]),
          { ik: 'İK-39' },
        );
      });
    });
  });

  it('TC-17.1 [P] sektörlü firma pozisyon ekler; pasif pozisyonunu aktifleştirebilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expect(pozisyonEkle(c, { firmaId: d.firma.firmaId })).resolves.toBeTypeOf('number');
      const pasif = await pozisyonEkle(c, { firmaId: d.firma.firmaId, aktif: false });
      await query(c, 'UPDATE pozisyon SET aktif_mi = TRUE WHERE pozisyon_id = $1', [pasif]);
      const satirlar = await query<{ aktif_mi: boolean }>(
        c,
        'SELECT aktif_mi FROM pozisyon WHERE pozisyon_id = $1',
        [pasif],
      );
      expect(satirlar[0]?.aktif_mi).toBe(true);
    });
  });

  it('TC-17.2 [N] aktif pozisyonu olan firmanın sektörü NULL yapılamaz (trg_firma_ik39_sektor_kaldirma)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await expectIkIhlali(
        query(c, 'UPDATE firma SET sektor_id = NULL WHERE firma_id = $1', [d.firma.firmaId]),
        { ik: 'İK-39' },
      );
    });
  });

  it('TC-17.2 [P] tüm pozisyonları pasifken firmanın sektörü NULL yapılabilir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await query(c, 'UPDATE pozisyon SET aktif_mi = FALSE WHERE firma_id = $1', [d.firma.firmaId]);
      await query(c, 'UPDATE firma SET sektor_id = NULL WHERE firma_id = $1', [d.firma.firmaId]);
      const satirlar = await query<{ sektor_id: number | null }>(
        c,
        'SELECT sektor_id FROM firma WHERE firma_id = $1',
        [d.firma.firmaId],
      );
      expect(satirlar[0]?.sektor_id).toBeNull();
    });
  });
});

describe('TC-15.1 / TC-16.1: yetkinlik ve sektör talepleri (FR-15, FR-16, İK-16/17/40)', () => {
  it('TC-15.1 [P] talep varsayılanları: durum beklemede, talep tarihi dolu, karar alanları NULL (yetkinlik ve sektör talebi)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await query(
        c,
        `INSERT INTO yetkinlik_talebi (firma_id, onerilen_ad, kategori_id) VALUES ($1, 'Varsayılan test', $2)`,
        [d.firma.firmaId, d.kategoriId],
      );
      await query(
        c,
        `INSERT INTO sektor_talebi (firma_id, onerilen_ad) VALUES ($1, 'Varsayılan test')`,
        [d.firma.firmaId],
      );
      for (const tablo of ['yetkinlik_talebi', 'sektor_talebi']) {
        const satirlar = await query<Record<string, unknown>>(
          c,
          `SELECT * FROM ${tanimlayici(tablo)}`,
        );
        expect(satirlar).toHaveLength(1);
        expect(satirlar[0]).toMatchObject({
          durum: 'beklemede',
          karar_veren_koordinator_id: null,
          karar_tarihi: null,
          karar_aciklama: null,
        });
        expect(satirlar[0]?.talep_tarihi).toBeTruthy();
      }
    });
  });

  it('TC-16.1 [P] onaylı talep, oluşturduğu yetkinliğe bağlanır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const yeniYetkinlik = await yetkinlikEkle(c, { kategoriId: d.kategoriId });
      const talepId = await yetkinlikTalebiEkle(c, {
        firmaId: d.firma.firmaId,
        kategoriId: d.kategoriId,
        durum: 'onaylandi',
        koordinatorId: d.koordinatorId,
        yetkinlikId: yeniYetkinlik,
      });
      const satirlar = await query<{ olusturulan_yetkinlik_id: number }>(
        c,
        'SELECT olusturulan_yetkinlik_id FROM yetkinlik_talebi WHERE talep_id = $1',
        [talepId],
      );
      expect(satirlar[0]?.olusturulan_yetkinlik_id).toBe(yeniYetkinlik);
    });
  });

  it('TC-16.1 [N] reddedilen yetkinlik talebi bir yetkinliğe bağlanamaz (ck_yetkinlik_talebi_olusturulan)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const talepId = await yetkinlikTalebiEkle(c, {
        firmaId: d.firma.firmaId,
        kategoriId: d.kategoriId,
        durum: 'reddedildi',
        koordinatorId: d.koordinatorId,
      });
      // Bağlantı yalnızca onaylı taleplerde olabilir; reddedilen talepte dolu olması ihlaldir.
      await expectKisitIhlali(
        query(c, 'UPDATE yetkinlik_talebi SET olusturulan_yetkinlik_id = $2 WHERE talep_id = $1', [
          talepId,
          d.yetkinlikId,
        ]),
        { sqlstate: '23514', kisit: 'ck_yetkinlik_talebi_olusturulan' },
      );
    });
  });

  it('TC-16.1 [N] reddedilen sektör talebi bir sektöre bağlanamaz (ck_sektor_talebi_olusturulan)', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const talepId = await sektorTalebiEkle(c, {
        firmaId: d.firma.firmaId,
        durum: 'reddedildi',
        koordinatorId: d.koordinatorId,
      });
      await expectKisitIhlali(
        query(c, 'UPDATE sektor_talebi SET olusturulan_sektor_id = $2 WHERE talep_id = $1', [
          talepId,
          d.sektorId,
        ]),
        { sqlstate: '23514', kisit: 'ck_sektor_talebi_olusturulan' },
      );
    });
  });
});

describe('TC-37.1: koordinatör hesabı varsayılanları (FR-37 kısmi, İK-31/32)', () => {
  it("TC-37.1 [P] kullanici.sifre_degistirilmeli varsayılanı FALSE'tur", async () => {
    await dunyaIleIslem(havuz, async (c) => {
      const kimlik = await kullaniciEkle(c, 'koordinator');
      const satirlar = await query<{ sifre_degistirilmeli: boolean }>(
        c,
        'SELECT sifre_degistirilmeli FROM kullanici WHERE kullanici_id = $1',
        [kimlik],
      );
      expect(satirlar[0]?.sifre_degistirilmeli).toBe(false);
    });
  });

  describe('seed verisi', () => {
    let seedDb: GeciciVeritabani;

    beforeAll(async () => {
      seedDb = await seedliVeritabaniKur('hesapfirma');
    }, 120_000);

    afterAll(async () => {
      await seedDb.kaldir();
    }, 60_000);

    // İK-32: geçici şifreyle yeni açılmış koordinatör (gakinci) ilk girişte şifre değiştirmek zorundadır;
    // diğer koordinatörler değiştirmiştir.
    it('TC-37.1 [P] seed: yalnızca "gakinci" koordinatörü sifre_degistirilmeli = TRUE, diğer 4 koordinatör FALSE', async () => {
      const satirlar = await query<{ kullanici_adi: string; sifre_degistirilmeli: boolean }>(
        seedDb.havuz,
        `SELECT k.kullanici_adi, k.sifre_degistirilmeli
           FROM koordinator AS c
           JOIN kullanici AS k ON k.kullanici_id = c.kullanici_id
          ORDER BY k.kullanici_adi COLLATE "C"`,
      );
      expect(satirlar).toHaveLength(5);
      const gecici = satirlar.filter((s) => s.sifre_degistirilmeli).map((s) => s.kullanici_adi);
      expect(gecici).toEqual(['gakinci']);
    });
  });
});
