// P2-14 / NFR-02 — Trigger fonksiyonlarının search_path sabitlemesi (TC-N02.30).
//
// Neden önemli? search_path sabitlenmemiş bir fonksiyon, çağıranın oturumundaki şemaya bağlı çalışır;
// saldırgan pg_temp'te aynı adlı bir tablo açıp fonksiyonun yanlış tabloya bakmasını sağlayabilir.
// Düzeltme eki: şemada 15 fn_ fonksiyonu vardır (#22 ile fn_ik45_oturum_iptal eklendi).
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { dunyaIleIslem, stajliBasvuruIslemde } from '../helpers/butunluk-fixtures.js';
import { createTestPool } from '../helpers/db.js';
import { expectIkIhlali } from '../helpers/pg-hata.js';

let havuz: Pool;

beforeAll(() => {
  havuz = createTestPool();
});

afterAll(async () => {
  await havuz.end();
});

describe('TC-N02.30: trigger fonksiyonları search_path = public, pg_temp ile sabitlenmiştir', () => {
  // Kapsam yalnızca `fn_%` adına bağlı DEĞİL: (a) public şemadaki tüm plpgsql/sql fonksiyonları (uzantıya ait
  // olmayanlar) ve (b) pg_trigger.tgfoid ile herhangi bir trigger'ın başvurduğu fonksiyonlar. Yeni eklenen,
  // adı farklı bir trigger fonksiyonu veya yardımcı SQL fonksiyonu da sabitleme kuralına tabidir.
  it("TC-N02.30 [P] pg_proc: public plpgsql/sql fonksiyonları ve trigger'ların başvurduğu tüm fonksiyonlar search_path=public, pg_temp ile sabit", async () => {
    const satirlar = await query<{ proname: string; proconfig: string[] | null; kaynak: string }>(
      havuz,
      `SELECT p.proname, p.proconfig, 'public-dil' AS kaynak
         FROM pg_proc AS p
         JOIN pg_namespace AS n ON n.oid = p.pronamespace
         JOIN pg_language  AS l ON l.oid = p.prolang
        WHERE n.nspname = 'public' AND p.prokind = 'f' AND l.lanname IN ('plpgsql', 'sql')
          AND NOT EXISTS (SELECT 1 FROM pg_depend AS d
                           WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
       UNION
       SELECT p.proname, p.proconfig, 'trigger' AS kaynak
         FROM pg_trigger AS t
         JOIN pg_proc    AS p ON p.oid = t.tgfoid
        WHERE NOT t.tgisinternal
        ORDER BY 1, 3`,
    );

    const adlar = new Set(satirlar.map((s) => s.proname));
    const triggerAdlari = new Set(
      satirlar.filter((s) => s.kaynak === 'trigger').map((s) => s.proname),
    );
    // Düzeltme eki: 15 fn_ fonksiyonu vardır ve hepsi bir trigger'a bağlıdır (17 trigger, 15 fonksiyon).
    expect(triggerAdlari.size).toBe(15);
    expect([...adlar].filter((ad) => ad.startsWith('fn_'))).toHaveLength(15);
    for (const satir of satirlar) {
      expect(satir.proconfig, `${satir.proname} (${satir.kaynak})`).toEqual([
        'search_path=public, pg_temp',
      ]);
    }
  });

  // Oturumda "staj" adlı BOŞ geçici tablo açılır (pg_temp normalde aramada önce gelir). Sabitlenmemiş
  // fonksiyon geçici tabloya bakıp "staj yok" derdi ve ret'e çevirmeye izin verirdi; sabitlenmiş
  // fonksiyon gerçek tabloya bakar ve İK-23 ile reddeder.
  it('TC-N02.30 [P] geçici "staj" tablosu fonksiyonun baktığı tabloyu değiştiremez: İK-23 gerçek tabloya göre çalışır', async () => {
    await dunyaIleIslem(havuz, async (c, d) => {
      const { basvuruId } = await stajliBasvuruIslemde(c, {
        ogrenciId: d.ogrenciId,
        pozisyonId: d.pozisyonId,
      });
      await query(c, 'CREATE TEMP TABLE staj (basvuru_id integer)');

      await expectIkIhlali(
        query(c, "UPDATE public.basvuru SET durum = 'ret' WHERE basvuru_id = $1", [basvuruId]),
        { ik: 'İK-23' },
      );
    });
  });
});
