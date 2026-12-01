// P2-13 — Kapsam meta-testi (TC-N04.701 – TC-N04.703).
//
// "Hangi kısıt hiç sınanmadı?" sorusunu otomatik cevaplar. Şema katalogları (pg_constraint, pg_indexes,
// pg_trigger) okunur ve kapsam-kaydi.ts ile iki yönlü karşılaştırılır:
//   701: şemadaki her nesne kayıtta en az bir TC ile eşlenmiş mi?
//   702: kayıttaki her nesne şemada var mı (bayat kayıt) ve sayılar beklenenle uyumlu mu?
//   703: kayıttaki her TC, o nesneyi (kısıt/trigger adı veya İK öneki) anan bir dosyada "<TC> [" biçiminde
//        başlık olarak geçiyor mu ve atlanmış/bekleyen/beklenen-hata (.skip/.todo/.fails) işaretli değil mi?
//   704: şemadaki NOT NULL sütunlar (information_schema) ile not-null kaydı İKİ YÖNLÜ karşılaştırılır.
//   705: EXCLUDE kısıtı yoktur (varsa kapsam kaydına girmesi zorunludur: 701 contype 'x' de tarar).
// Coverage yüzdesi değil, kritik kısıtların gerçekten sınandığının kanıtı budur.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { createTestPool } from '../helpers/db.js';
import { KAPSAM } from './kapsam-kaydi.js';
import {
  NOT_NULL_EK_SUTUNLAR,
  NOT_NULL_ISTISNALARI,
  NOT_NULL_SATIRLARI,
} from './not-null-kaydi.js';

let havuz: Pool;

beforeAll(() => {
  havuz = createTestPool();
});

afterAll(async () => {
  await havuz.end();
});

interface Katalog {
  kisitlar: { ad: string; tur: string }[];
  indeksler: string[];
  triggerlar: string[];
}

async function katalogOku(): Promise<Katalog> {
  const kisitlar = await query<{ ad: string; tur: string }>(
    havuz,
    `SELECT c.conname AS ad, c.contype::text AS tur
       FROM pg_constraint AS c
       JOIN pg_namespace  AS n ON n.oid = c.connamespace
      WHERE n.nspname = 'public' AND c.contype IN ('p', 'f', 'u', 'c', 'x')
      ORDER BY c.conname`,
  );
  // Kısıta bağlı olmayan benzersiz indeksler: AD KALIBINA BAKILMAZ. pg_index.indisunique olan her indeks
  // alınır; bir pg_constraint satırının conindid'i olanlar (PK/UNIQUE/EXCLUDE'ın indeksi) zaten kısıt
  // olarak sayıldığı için dışlanır. Kalıba bağlı sorgu, "uq_" öneki taşımayan bir benzersiz indeksi gözden kaçırırdı.
  const indeksler = await query<{ ad: string }>(
    havuz,
    `SELECT ic.relname AS ad
       FROM pg_index AS i
       JOIN pg_class AS ic ON ic.oid = i.indexrelid
       JOIN pg_class AS tc ON tc.oid = i.indrelid
       JOIN pg_namespace AS n ON n.oid = tc.relnamespace
      WHERE n.nspname = 'public'
        AND i.indisunique
        AND NOT EXISTS (SELECT 1 FROM pg_constraint AS c WHERE c.conindid = i.indexrelid)
      ORDER BY ic.relname`,
  );
  const triggerlar = await query<{ ad: string }>(
    havuz,
    `SELECT t.tgname AS ad
       FROM pg_trigger AS t
       JOIN pg_class   AS k ON k.oid = t.tgrelid
       JOIN pg_namespace AS n ON n.oid = k.relnamespace
      WHERE NOT t.tgisinternal AND n.nspname = 'public'
      ORDER BY t.tgname`,
  );
  return {
    kisitlar,
    indeksler: indeksler.map((s) => s.ad),
    triggerlar: triggerlar.map((s) => s.ad),
  };
}

describe('TC-N04.70x: şema kapsam meta-testi (NFR-04)', () => {
  it('TC-N04.701 [P] şemadaki her kısıt, benzersiz indeks ve trigger kapsam kaydında en az bir TC ile eşlenmiştir', async () => {
    const katalog = await katalogOku();
    const tumAdlar = [
      ...katalog.kisitlar.map((k) => k.ad),
      ...katalog.indeksler,
      ...katalog.triggerlar,
    ];

    const eslenmemis = tumAdlar.filter((ad) => (KAPSAM[ad]?.length ?? 0) === 0);

    expect(tumAdlar.length).toBeGreaterThan(0);
    expect(eslenmemis).toEqual([]);
  });

  it('TC-N04.702 [P] kapsam kaydındaki her ad şemada vardır (bayat kayıt yok) ve nesne sayıları beklenenle eşittir', async () => {
    const katalog = await katalogOku();
    const sema = new Set([
      ...katalog.kisitlar.map((k) => k.ad),
      ...katalog.indeksler,
      ...katalog.triggerlar,
    ]);

    const bayat = Object.keys(KAPSAM).filter((ad) => !sema.has(ad));
    expect(bayat).toEqual([]);

    const sayim = (tur: string) => katalog.kisitlar.filter((k) => k.tur === tur).length;
    expect({
      fk: sayim('f'),
      check: sayim('c'),
      pk: sayim('p'),
      uniqueKisit: sayim('u'),
      exclude: sayim('x'),
      benzersizIndeks: katalog.indeksler.length,
      trigger: katalog.triggerlar.length,
    }).toEqual({
      fk: 25,
      check: 26,
      pk: 16,
      uniqueKisit: 15,
      exclude: 0,
      benzersizIndeks: 3,
      trigger: 16,
    });
  });

  // Test dosyalarının metni (butunluk/ ve guvenlik/ altı, meta-testin kendisi hariç) + NOT NULL kaydı.
  // guvenlik/ dizini P2-14 ile eklenir; henüz yoksa atlanır (kayıttaki her TC zaten butunluk/ altında
  // aranır, eksik bir TC yine 703 tarafından yakalanır).
  function kaynaklariOku(): { ad: string; metin: string }[] {
    const kok = fileURLToPath(new URL('..', import.meta.url));
    const dosyalar = ['butunluk', 'guvenlik']
      .filter((dizin) => existsSync(join(kok, dizin)))
      .flatMap((dizin) =>
        readdirSync(join(kok, dizin))
          .filter(
            (ad) =>
              (ad.endsWith('.test.ts') && ad !== 'kapsam.test.ts') || ad === 'not-null-kaydi.ts',
          )
          .map((ad) => ({
            ad: `${dizin}/${ad}`,
            metin: readFileSync(join(kok, dizin, ad), 'utf8'),
          })),
      );
    return dosyalar;
  }

  // Nesneyi anan ifadeler: kısıt/trigger adının kendisi ya da (trigger için) İK öneki (ör. İK-28).
  function nesneIfadeleri(ad: string): string[] {
    const ifadeler = [ad];
    const ik = /_ik(\d+)_/.exec(ad);
    if (ik?.[1] !== undefined) ifadeler.push(`İK-${ik[1]}`);
    return ifadeler;
  }

  const ATLAMA_ISARETI = /\.(skip|todo|fails|skipIf|runIf)\b|\bx(it|test)\(/;

  it('TC-N04.703 [P] kapsam kaydındaki her TC, başlıkta "<TC> [" olarak geçer; aynı dosya nesneyi (kısıt/trigger adı veya İK öneki) anar; TC .skip/.todo/.fails ile işaretli değildir', () => {
    const dosyalar = kaynaklariOku();
    const sorunlar: string[] = [];
    let kontrolEdilen = 0;

    for (const [nesne, tcler] of Object.entries(KAPSAM)) {
      const ifadeler = nesneIfadeleri(nesne);
      for (const tc of tcler) {
        kontrolEdilen += 1;
        // Başlık, dize sabitinin başında (tırnaktan hemen sonra) "<TC> [" ile başlar. Düz includes, yorumda
        // veya başka bir TC'nin ortasında geçen metni de sayardı.
        const baslik = new RegExp(`(['"\`])${tc.replace(/\./g, '\\.')} \\[`);
        const adaylar = dosyalar.filter((d) => baslik.test(d.metin));
        const nesneyiAnan = adaylar.filter((d) => ifadeler.some((i) => d.metin.includes(i)));
        // Atlama işareti: aday dosyanın TC başlığının hemen öncesindeki çağrı (it.skip('TC ...'), it.fails(...)).
        const atlanmamis = nesneyiAnan.filter((d) => {
          const konum = d.metin.search(baslik);
          const oncesi = d.metin.slice(Math.max(0, konum - 40), konum + 1);
          return !ATLAMA_ISARETI.test(oncesi);
        });
        if (adaylar.length === 0) sorunlar.push(`${nesne}: ${tc} hiçbir başlıkta yok`);
        else if (nesneyiAnan.length === 0) {
          sorunlar.push(
            `${nesne}: ${tc} yalnızca nesneyi anmayan dosyalarda (${adaylar.map((d) => d.ad).join(', ')})`,
          );
        } else if (atlanmamis.length === 0)
          sorunlar.push(`${nesne}: ${tc} atlanmış/bekleyen/beklenen-hata işaretli`);
      }
    }

    expect(kontrolEdilen).toBeGreaterThan(50);
    expect(sorunlar).toEqual([]);
  });

  it('TC-N04.703 [N] denetimin kendisi: .skip/.fails ile işaretli veya nesneyi anmayan başlık yakalanır (ATLAMA_ISARETI)', () => {
    expect(ATLAMA_ISARETI.test("it.skip('TC-X [")).toBe(true);
    expect(ATLAMA_ISARETI.test("it.fails('TC-X [")).toBe(true);
    expect(ATLAMA_ISARETI.test("it.todo('TC-X [")).toBe(true);
    expect(ATLAMA_ISARETI.test("xit('TC-X [")).toBe(true);
    expect(ATLAMA_ISARETI.test("it('TC-X [")).toBe(false);
    expect(nesneIfadeleri('trg_koordinator_ik28_rol')).toEqual([
      'trg_koordinator_ik28_rol',
      'İK-28',
    ]);
    expect(nesneIfadeleri('fk_firma_sektor')).toEqual(['fk_firma_sektor']);
  });

  // 704: NOT NULL sütunların İKİ YÖNLÜ kapsamı. Katalog: information_schema.columns (is_nullable='NO').
  // Otomatik muaf: IDENTITY sütunlar ve birincil anahtar sütunları (PK bütünlüğü pk_* testlerinde).
  // Gerekçeli istisnalar: not-null-kaydi.ts NOT_NULL_ISTISNALARI (varsayılanlı sütunlar).
  it("TC-N04.704 [P] şemadaki her NOT NULL sütun not-null kaydında ya da gerekçeli istisnada vardır; kayıttaki her sütun şemada NOT NULL'dır (iki yönlü)", async () => {
    const katalog = await query<{ ad: string; muaf: boolean }>(
      havuz,
      `SELECT c.table_name || '.' || c.column_name AS ad,
              (c.is_identity = 'YES' OR EXISTS (
                SELECT 1
                  FROM pg_index AS i
                  JOIN pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
                 WHERE i.indisprimary
                   AND i.indrelid = (quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass
                   AND a.attname = c.column_name)) AS muaf
         FROM information_schema.columns AS c
         JOIN pg_tables AS t ON t.schemaname = c.table_schema AND t.tablename = c.table_name
        WHERE c.table_schema = 'public' AND c.is_nullable = 'NO'
        ORDER BY 1`,
    );
    const sema = new Set(katalog.map((k) => k.ad));
    const otomatikMuaf = new Set(katalog.filter((k) => k.muaf).map((k) => k.ad));
    const kayitli = new Set([
      ...NOT_NULL_SATIRLARI.map((baslik) => /\[N\] (\S+)$/.exec(baslik)?.[1] ?? baslik),
      ...NOT_NULL_EK_SUTUNLAR,
    ]);
    const istisna = new Set(Object.keys(NOT_NULL_ISTISNALARI));

    expect(sema.size).toBeGreaterThan(40);
    // Yön 1: şemada NOT NULL olup ne sınanmış ne de gerekçeli istisna olan sütun yok.
    expect(
      [...sema].filter((ad) => !kayitli.has(ad) && !istisna.has(ad) && !otomatikMuaf.has(ad)),
    ).toEqual([]);
    // Yön 2: kayıttaki (veya istisnadaki) her sütun şemada gerçekten NOT NULL (bayat kayıt yok).
    expect([...kayitli].filter((ad) => !sema.has(ad))).toEqual([]);
    expect([...istisna].filter((ad) => !sema.has(ad))).toEqual([]);
    // Bir sütun hem sınanmış hem istisna olamaz (istisna sessizce eskir).
    expect([...istisna].filter((ad) => kayitli.has(ad))).toEqual([]);
  });

  it('TC-N04.705 [P] şemada EXCLUDE kısıtı yoktur (sıfır); olsaydı kapsam kaydı zorunlu olurdu', async () => {
    const katalog = await katalogOku();

    expect(katalog.kisitlar.filter((k) => k.tur === 'x')).toEqual([]);
  });
});
