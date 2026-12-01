// P2-13 / NFR-04 — Zorunlu alan (NOT NULL) bütünlüğü (TC-N04.201 – TC-N04.248).
//
// Her satır: ilgili sütun açıkça NULL, diğer tüm sütunlar geçerli → 23502 + tablo + sütun ([N]).
// Pozitif eş ([P]): aynı satır değerle eklenir (hatanın yalnızca NULL'dan geldiğini kanıtlar).
//
// Neden "açık NULL"? Varsayılanı olan sütunlarda (aktif_mi, durum ...) sütunu hiç yazmamak
// varsayılanı devreye sokar ve hata üretmez; kısıtı ancak açıkça NULL yazmak sınar.
//
// PostgreSQL 23502 hatasında err.constraint BOŞTUR; kimlik err.table + err.column'dır.
// Trigger'lar (BEFORE ROW) NOT NULL denetiminden önce çalışır; ilgili trigger'lar NULL girdide
// kayıt bulamayıp erken döndüğü için NOT NULL hatası görünür (gölgelenme yok).
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { dunyaIleIslem } from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { expectNotNullIhlali } from '../helpers/pg-hata.js';
import { gecerliSatir, satirEkle, type TabloAdi } from '../helpers/satir-kurucu.js';
import { NOT_NULL_SATIRLARI } from './not-null-kaydi.js';

// Satır listesi not-null-kaydi.ts içindedir (kapsam meta-testi aynı listeyi katalogla karşılaştırır).

function ayristir(baslik: string): { tablo: TabloAdi; sutun: string } {
  const eslesme = /\[N\] ([a-z_]+)\.([a-z_]+)$/.exec(baslik);
  if (eslesme?.[1] === undefined || eslesme[2] === undefined) {
    throw new Error(`Başlık çözümlenemedi: ${baslik}`);
  }
  return { tablo: eslesme[1] as TabloAdi, sutun: eslesme[2] };
}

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

describe('NOT NULL: zorunlu sütun NULL olunca reddedilir (23502 + tablo + sütun)', () => {
  for (const baslik of NOT_NULL_SATIRLARI) {
    const { tablo, sutun } = ayristir(baslik);
    it(`${baslik} boş (NULL) bırakılamaz`, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        const satir = { ...(await gecerliSatir(c, tablo, d)), [sutun]: null };
        await expectNotNullIhlali(satirEkle(c, tablo, satir), { tablo, sutun });
      });
    });
  }
});

describe('NOT NULL: değer verilince satır eklenir (pozitif eş)', () => {
  for (const baslik of NOT_NULL_SATIRLARI) {
    const { tablo, sutun } = ayristir(baslik);
    it(baslik.replace('[N]', '[P]') + ' değer verilince satır eklenir', async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        const satir = await gecerliSatir(c, tablo, d);
        expect(satir[sutun]).not.toBeNull();
        await expect(satirEkle(c, tablo, satir)).resolves.toBeUndefined();
      });
    });
  }
});

// TC-N04.224: sabit sözlük tablolarında NOT NULL (iki adım). Geçerli satır, 3. kaydın işlem
// içinde silinip yeniden yazılmasıyla kurulur (gecerliSatir bunu yapar); işlem geri alınır.
describe('TC-N04.224: sözlük tablolarında zorunlu sütunlar', () => {
  it('TC-N04.224 [N] seviye.tanim boş (NULL) bırakılamaz', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const satir = { ...(await gecerliSatir(c, 'seviye', d)), tanim: null };
      await expectNotNullIhlali(satirEkle(c, 'seviye', satir), { tablo: 'seviye', sutun: 'tanim' });
    });
  });

  it('TC-N04.224 [N] onay_duzeyi.ad boş (NULL) bırakılamaz', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const satir = { ...(await gecerliSatir(c, 'onay_duzeyi', d)), ad: null };
      await expectNotNullIhlali(satirEkle(c, 'onay_duzeyi', satir), {
        tablo: 'onay_duzeyi',
        sutun: 'ad',
      });
    });
  });

  it('TC-N04.224 [P] seviye.tanim ve onay_duzeyi.ad değer verilince satırlar eklenir', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      await satirEkle(c, 'seviye', await gecerliSatir(c, 'seviye', d));
      await satirEkle(c, 'onay_duzeyi', await gecerliSatir(c, 'onay_duzeyi', d));
      const sayim = await query<{ n: number }>(
        c,
        `SELECT (SELECT count(*)::int FROM seviye) + (SELECT count(*)::int FROM onay_duzeyi) AS n`,
      );
      expect(sayim[0]?.n).toBe(6);
    });
  });
});
