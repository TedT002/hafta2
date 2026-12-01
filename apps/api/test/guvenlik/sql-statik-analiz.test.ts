// P2-14 / NFR-02 — SQL metninin sabit olduğunun statik kanıtı (TC-N02.1 – TC-N02.4).
//
// Yöntem: apps/api/src altındaki her TypeScript dosyası TypeScript Compiler API ile ayrıştırılır
// (çalıştırılmaz); veri tabanına giden her SQL ifadesinin "güvenli ifade" olduğu doğrulanır
// (bkz. helpers/sql-analizor.ts). Çalışma zamanı enjeksiyon testleri (sql-enjeksiyon.api.test.ts)
// bunu tamamlar: biri "kod yapısı", öteki "gerçek davranış" kanıtıdır.
//
// Mevcut test/unit/sql-guard.test.ts ($\{ taraması) TC-N02.1'in ek kanıtı olarak korunur.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sqlAnalizEt, type AnalizSonucu } from '../helpers/sql-analizor.js';
import { sorguDosyasiIhlalleri, sqlYorumlariniAyikla } from '../helpers/sql-metin.js';

const KAYNAK_KOKU = fileURLToPath(new URL('../../src', import.meta.url));
const SORGU_DIZINI = fileURLToPath(new URL('../../../../db/queries', import.meta.url));

function tsDosyalari(dizin: string): string[] {
  return readdirSync(dizin, { withFileTypes: true }).flatMap((giris) => {
    const yol = join(dizin, giris.name);
    if (giris.isDirectory()) return tsDosyalari(yol);
    return giris.name.endsWith('.ts') ? [yol] : [];
  });
}

function tumKaynaklariAnalizEt(): AnalizSonucu {
  const toplam: AnalizSonucu = { cagriSayisi: 0, istisnaSayisi: 0, ihlaller: [], beyazListe: [] };
  for (const yol of tsDosyalari(KAYNAK_KOKU)) {
    const goreli = relative(join(KAYNAK_KOKU, '..'), yol).replaceAll('\\', '/');
    const sonuc = sqlAnalizEt(readFileSync(yol, 'utf8'), goreli);
    toplam.cagriSayisi += sonuc.cagriSayisi;
    toplam.istisnaSayisi += sonuc.istisnaSayisi;
    toplam.ihlaller.push(...sonuc.ihlaller);
    toplam.beyazListe.push(...sonuc.beyazListe);
  }
  return toplam;
}

describe('TC-N02.1: uygulama kodundaki SQL ifadeleri sabittir', () => {
  it('TC-N02.1 [P] query/queryOne/<x>.query çağrılarının SQL ifadesi güvenli ifadedir; ihlal yoktur ve analiz boş geçmez', () => {
    const sonuc = tumKaynaklariAnalizEt();

    // Boş geçiş koruması: tarama hiçbir çağrı bulamazsa "ihlal yok" anlamsız olurdu.
    expect(sonuc.cagriSayisi).toBeGreaterThanOrEqual(20);
    expect(sonuc.ihlaller).toEqual([]);
  });

  it('TC-N02.1 [P] istisna yalnızca src/db/query.ts sarmalayıcılarıdır (query ve queryOne text parametresini iletir)', () => {
    const sonuc = tumKaynaklariAnalizEt();

    // query() içinde db.query(text, params) ve queryOne() içinde query(db, text, params): tam 2 istisna.
    expect(sonuc.istisnaSayisi).toBe(2);
  });
});

describe('TC-N02.2: analizörün kendisi doğru sınıflandırır', () => {
  const analiz = (kaynak: string, dosya = 'ornek.ts') => sqlAnalizEt(kaynak, dosya);

  it('TC-N02.2 [P] raporSql izin listesindeki sabit adla güvenlidir; bilinmeyen ad, değişken ve ifade ihlaldir', () => {
    const guvenli = analiz(`await query(db, raporSql('sektor-beklentisi'), [1]);`);
    expect(guvenli.ihlaller).toEqual([]);
    expect(guvenli.cagriSayisi).toBe(1);

    // Negatif: izin listesinde olmayan ad, değişken ve birleştirme güvenli sayılmaz.
    for (const kaynak of [
      `await query(db, raporSql('olmayan-sorgu'), []);`,
      `await query(db, raporSql(ad), []);`,
      `await query(db, raporSql('sektor-' + ek), []);`,
      `await query(db, raporSql(), []);`,
    ]) {
      expect(analiz(kaynak).ihlaller, kaynak).toHaveLength(1);
    }
  });

  it('TC-N02.2 [P] güvenli örnekler ihlal üretmez: sabit, yer tutucusuz şablon, const zinciri, buildSetClause.clause', () => {
    const guvenliKaynak = `
      const A = 'SELECT 1';
      const B = A + ' WHERE x = $1';
      const SUTUNLAR = { ad: 'ad', sehir: 'sehir' } as const;
      export async function f(db: Queryable, patch: object) {
        await query(db, 'SELECT 1');
        await query(db, \`SELECT 2\`);
        await queryOne(db, B, [1]);
        const set = buildSetClause(patch, SUTUNLAR, 2);
        const sql = 'UPDATE t SET ' + set.clause + ' WHERE id = $1';
        await query(db, sql, [1, ...set.values]);
        await pool.query('BEGIN');
      }
    `;

    const sonuc = analiz(guvenliKaynak);

    expect(sonuc.ihlaller).toEqual([]);
    expect(sonuc.cagriSayisi).toBe(5);
    expect(sonuc.beyazListe).toEqual([expect.objectContaining({ gecerli: true })]);
  });

  it('TC-N02.2 [N] tehlikeli örnekler işaretlenir: ${girdi}, + req.query.x, let ile yeniden atanan SQL, parametre SQL', () => {
    const tehlikeliKaynak = `
      export async function a(db: Queryable, girdi: string) {
        await query(db, \`SELECT * FROM t WHERE ad = '\${girdi}'\`);
      }
      export async function b(db: Queryable, req: Request) {
        await query(db, 'SELECT * FROM t WHERE ad = ' + req.query.x);
      }
      export async function c(db: Queryable, x: string) {
        let sql = 'SELECT 1';
        sql = sql + x;
        await query(db, sql);
      }
      export async function d(db: Queryable, sql: string) {
        await queryOne(db, sql);
      }
      export async function e(pool: Pool, girdi: string) {
        await pool.query(girdi);
      }
    `;

    const sonuc = analiz(tehlikeliKaynak);

    expect(sonuc.cagriSayisi).toBe(5);
    expect(sonuc.ihlaller).toHaveLength(5);
  });

  // İhlal SATIR listesi doğrulanır (yalnızca sayı değil): hem hangi satırın işaretlendiği hem de
  // güvenli eşlerinin işaretlenmediği (kesinlik) birlikte kanıtlanır. Kaynak, satırları sabit
  // tutmak için dizi olarak yazılır; ilk eleman 1. satırdır.
  const ihlalSatirlari = (satirlar: string[]) =>
    analiz(satirlar.join('\n'))
      .ihlaller.map((i) => i.satir)
      .sort((a, b) => a - b);

  it('TC-N02.2 [N] import yeniden adlandırma: `query as q` ve `queryOne as q1` ile sabit olmayan SQL işaretlenir, sabit olanı işaretlenmez', () => {
    const satirlar = [
      "import { query as q, queryOne as q1 } from '../db/query.js';",
      'export async function a(db: Queryable, girdi: string) {',
      "  await q(db, 'SELECT 1');",
      '  await q(db, girdi);',
      '  await q1(db, `SELECT ${girdi}`);',
      '}',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([4, 5]);
  });

  it('TC-N02.2 [N] yapı bozma: `const { query: s } = pool` ile alınan ad da sink sayılır', () => {
    const satirlar = [
      'export async function a(pool: Pool, girdi: string) {',
      '  const { query: s } = pool;',
      "  await s('SELECT 1');",
      '  await s(girdi);',
      '}',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([4]);
  });

  it("TC-N02.2 [N] eleman erişimi: db['query'](girdi) ve hesaplanmış db[ad](girdi) işaretlenir", () => {
    const satirlar = [
      'export async function a(db: Pool, girdi: string, ad: string) {',
      "  await db['query']('SELECT 1');",
      "  await db['query'](girdi);",
      '  await db[ad](girdi);',
      '}',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([3, 4]);
  });

  it("TC-N02.2 [N] .call / .apply / .bind: sabit olmayan SQL ve SQL'i gizleyen bind işaretlenir; sabit .call işaretlenmez", () => {
    const satirlar = [
      "import { query } from '../db/query.js';",
      'export async function a(pool: Pool, db: Queryable, girdi: string, args: unknown[]) {',
      "  await pool.query.call(pool, 'SELECT 1');",
      '  await pool.query.call(pool, girdi);',
      '  await pool.query.apply(pool, [girdi]);',
      '  await pool.query.apply(pool, args);',
      '  await query.call(null, db, girdi);',
      '  await query.apply(null, [db, girdi]);',
      '  const f = pool.query.bind(pool);',
      '}',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([4, 5, 6, 7, 8, 9]);
  });

  it('TC-N02.2 [N] yapılandırma nesnesi: { text: girdi } ve yayılım işaretlenir; { text: sabit } işaretlenmez', () => {
    const satirlar = [
      'export async function a(pool: Pool, girdi: string) {',
      "  await pool.query({ text: 'SELECT 1', values: [] });",
      '  await pool.query({ text: girdi });',
      '  await pool.query({ ...girdi });',
      '}',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([3, 4]);
  });

  it("TC-N02.2 [N] new Query / new pg.Query / pg-cursor / copyFrom sink'leri tanınır", () => {
    const satirlar = [
      "import pg, { Query } from 'pg';",
      "import Cursor from 'pg-cursor';",
      "import { from as copyFrom } from 'pg-copy-streams';",
      'export function a(girdi: string) {',
      "  new Query('SELECT 1');",
      '  new Query(girdi);',
      '  new pg.Query({ text: girdi, values: [] });',
      '  new Cursor(girdi);',
      '  copyFrom(girdi);',
      "  copyFrom('COPY t FROM STDIN');",
      "  new Query({ text: 'SELECT 1', values: [1] });",
      '}',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([6, 7, 8, 9]);
  });

  it('TC-N02.2 [N] fail-closed: db/query ve pg bağlamlarının tanınmayan kullanımı (değer atama, dizi, dışa aktarma, bilinmeyen üye/ad) ihlaldir', () => {
    const satirlar = [
      "import { query, bilinmeyen } from '../db/query.js';",
      "import * as q from '../db/query.js';",
      "import pg from 'pg';",
      'const f = query;',
      '[1].map(query);',
      'q.sil();',
      "pg['Query'];",
      'const { native } = pg;',
      'export { query };',
      'const g = pg;',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([1, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('TC-N02.2 [N] require/dinamik import ile alınan pg ve db/query izlenemez → ihlal', () => {
    const satirlar = [
      "const pg = require('pg');",
      "const m = await import('pg');",
      "const d = await import('../db/query.js');",
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([1, 2, 3]);
  });

  it('TC-N02.2 [N] `.query` çağrılmadan değer olarak kullanılırsa ihlal; Express req.query değildir', () => {
    const satirlar = [
      'export function a(pool: Pool, req: Request) {',
      '  const f = pool.query;',
      '  const x = req.query.ara;',
      '  const y = req.query;',
      '  return f;',
      '}',
    ];

    expect(ihlalSatirlari(satirlar)).toEqual([2]);
  });

  it('TC-N02.2 [N] çoklu bağlam: sink adı aynı dosyada başka bildirimle çakışırsa çağrı ihlal; adın herhangi bir bildirimi güvensizse tüm kullanımları güvensiz', () => {
    const cakisma = [
      "import { query } from '../db/query.js';",
      'export async function a(db: Queryable, query: string) {',
      "  await query(db, 'SELECT 1');",
      '}',
    ];
    // sql: üst düzeyde güvenli const, b() içinde yapı bozma ile gelen güvensiz değer. Harita kapsam
    // bilmediği için hangisinin geçerli olduğu bilinemez; ad güvensiz sayılır (hem 2. hem 3. satır).
    const golgeleme = [
      "const sql = 'SELECT 1';",
      'export async function a(db: Queryable) { await query(db, sql); }',
      'export async function b(db: Queryable, { sql }: { sql: string }) { await query(db, sql); }',
    ];

    expect(ihlalSatirlari(cakisma)).toEqual([3]);
    expect(ihlalSatirlari(golgeleme)).toEqual([2, 3]);
  });

  it('TC-N02.2 [P] kesinlik: tanınan ama güvenli tüm biçimler (yeniden adlandırma, yapı bozma, eleman erişimi, .call, new Query, req.query) ihlal üretmez', () => {
    const satirlar = [
      "import { query as q } from '../db/query.js';",
      "import { Query } from 'pg';",
      'export async function a(pool: Pool, db: Queryable, req: Request) {',
      "  await q(db, 'SELECT 1');",
      '  const { query: s } = pool;',
      "  await s('SELECT 2');",
      "  await pool['query']('SELECT 3');",
      "  await pool.query.call(pool, 'SELECT 4');",
      "  new Query('SELECT 5');",
      '  return req.query.ara;',
      '}',
    ];

    const sonuc = analiz(satirlar.join('\n'));

    expect(sonuc.ihlaller).toEqual([]);
    expect(sonuc.cagriSayisi).toBe(5);
  });

  it('TC-N02.2 [N] sarmalayıcı istisnası yalnızca src/db/query.ts için geçerlidir; başka dosyada aynı kod işaretlenir', () => {
    const sarmalayici = `
      export async function query<T>(db: Queryable, text: string, params: unknown[] = []) {
        const sonuc = await db.query(text, params);
        return sonuc.rows as T[];
      }
    `;

    expect(analiz(sarmalayici, 'apps/api/src/db/query.ts').ihlaller).toEqual([]);
    expect(analiz(sarmalayici, 'apps/api/src/baska/query.ts').ihlaller).toHaveLength(1);
  });

  it('TC-N02.2 [N] sütun beyaz listesinde ^[a-z_]+$ dışı değer veya sabit olmayan özellik geçersiz sayılır', () => {
    const kaynak = `
      const GECERSIZ = { ad: 'ad; DROP TABLE x' } as const;
      const DINAMIK = { ad: kullaniciGirdisi };
      const GECERLI = { ad: 'ad' } as const;
      buildSetClause(p, GECERSIZ, 2);
      buildSetClause(p, DINAMIK, 2);
      buildSetClause(p, GECERLI, 2);
    `;

    const sonuc = analiz(kaynak);

    expect(sonuc.beyazListe.map((s) => s.gecerli)).toEqual([false, false, true]);
  });
});

describe('TC-N02.3: dinamik SET listesi yalnızca sabit beyaz listeden üretilir', () => {
  it('TC-N02.3 [P] buildSetClause çağrılarının 2. argümanı, değerleri ^[a-z_]+$ dize sabiti olan const nesne sabitidir', () => {
    const sonuc = tumKaynaklariAnalizEt();

    // firma, yetkinlik ve staj PATCH'leri: en az 3 çağrı.
    expect(sonuc.beyazListe.length).toBeGreaterThanOrEqual(3);
    expect(sonuc.beyazListe.filter((s) => !s.gecerli)).toEqual([]);
  });
});

// psql değişkeni (:ad, :'ad'), format() ve EXECUTE dinamik SQL kapısıdır; rapor sorgularında olmamalı.
// Yorum ayıklama ve dize ayırımı helpers/sql-metin.ts çözümleyicisiyle yapılır (satır satır regex ile değil).
describe('TC-N02.4: db/queries/*.sql yalnızca $n yer tutucusu kullanır', () => {
  const dosyalar = readdirSync(SORGU_DIZINI).filter((ad) => ad.endsWith('.sql'));

  it('TC-N02.4 [P] sorgu dosyaları bulunur (tarama boş kalmaz) ve her biri en az bir $n yer tutucusu içerir', () => {
    expect(dosyalar.length).toBeGreaterThanOrEqual(4);
    for (const ad of dosyalar) {
      const metin = sqlYorumlariniAyikla(readFileSync(join(SORGU_DIZINI, ad), 'utf8'));
      expect(metin, ad).toMatch(/\$[0-9]+/);
    }
  });

  it('TC-N02.4 [P] psql değişkeni (:x, :\'x\', :"x"), format( ve EXECUTE yoktur (yorumlar ve dize içerikleri hariç)', () => {
    for (const ad of dosyalar) {
      expect(sorguDosyasiIhlalleri(readFileSync(join(SORGU_DIZINI, ad), 'utf8')), ad).toEqual([]);
    }
  });

  it('TC-N02.4 [N] çözümleyici gerçek ihlalleri yakalar: :x, :\'x\', :"x", format(, EXECUTE (dolar gövdesi dahil)', () => {
    expect(sorguDosyasiIhlalleri('SELECT * FROM t WHERE a = :sektor')).toContain('psql değişkeni');
    expect(sorguDosyasiIhlalleri("SELECT * FROM t WHERE a = :'sektor'")).toContain(
      "psql değişkeni (:'x')",
    );
    expect(sorguDosyasiIhlalleri('SELECT * FROM :"tablo"')).toContain('psql değişkeni');
    expect(sorguDosyasiIhlalleri("SELECT format('%I', $1)")).toContain('format(');
    expect(sorguDosyasiIhlalleri('DO $$ BEGIN EXECUTE $1; END $$')).toContain('EXECUTE');
  });

  it("TC-N02.4 [N] yorum ve dize içindekiler yanlış alarm vermez: satır yorumu, blok yorumu, 'HH24:MI', '--' içeren dize, :: dönüşümü", () => {
    const metin = [
      '-- :x format( EXECUTE satır yorumu',
      '/* :y format( EXECUTE',
      '   /* iç içe :z */ blok yorumu */',
      "SELECT to_char(now(), 'HH24:MI') AS saat,",
      "       '--' AS tire, ':etiket' AS iki_nokta,",
      '       $1::smallint AS sayi',
    ].join('\n');

    expect(sorguDosyasiIhlalleri(metin)).toEqual([]);
  });

  it("TC-N02.4 [N] dize içindeki '--' yorum sanılmaz: satırın geri kalanındaki yasak ifade (gizlenemez) yakalanır", () => {
    // Eski satır-satır `replace(/--.*$/)` yaklaşımı "'--'" sonrasını silerdi ve EXECUTE'i kaçırırdı.
    const metin = "SELECT '--' AS a, format('%s', $1) AS b";

    expect(sorguDosyasiIhlalleri(metin)).toContain('format(');
    expect(sqlYorumlariniAyikla(metin)).toContain("'--'");
  });

  it('TC-N02.4 [N] yorum ayıklama: -- ve iç içe blok yorumu temizlenir, dize/ad içindeki -- ve /* korunur', () => {
    const temiz = sqlYorumlariniAyikla(
      ['SELECT 1 -- yorum', '/* a /* b */ c */ , \'x--y\' , "a/*b"'].join('\n'),
    );

    expect(temiz).not.toContain('yorum');
    expect(temiz).not.toContain('iç');
    expect(temiz).toContain("'x--y'");
    expect(temiz).toContain('"a/*b"');
  });
});
