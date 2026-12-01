// SQL güvenliği için statik analizör (TypeScript Compiler API, ts.createSourceFile).
//
// Amaç: veri tabanına giden her SQL metninin SABİT olduğunu (kullanıcı girdisiyle birleştirilmediğini)
// kaynak koddan kanıtlamak. Kullanıcı verisi yalnızca $1..$n parametreleriyle gider.
//
// Güvenli ifade (özyinelemeli):
//   - dize sabiti ve yer tutucusuz şablon,
//   - aynı dosyada `const` ile tanımlı ve başlatıcısı güvenli olan tanımlayıcı,
//   - iki tarafı güvenli `+`,
//   - `<id>.clause` (id, buildSetClause(...) çağrısıyla başlatılmış const),
//   - `raporSql('<ad>')`: ad, src/db/sql-dosyasi.ts içindeki RAPOR_SORGULARI izin listesinden bir dize
//     SABİTİ olmalıdır (SQL db/queries/*.sql dosyasından okunur; kullanıcı girdisi ada ulaşamaz).
// Güvensiz: ${...} içeren şablon, `let`/parametre/yapı bozma ile gelen tanımlayıcı, bilinmeyen ifade.
//
// SQL "sink"leri (SQL metninin alındığı yerler) ve tanınan biçimleri:
//   - query(db, sql) / queryOne(db, sql)            : src/db/query içe aktarması (yeniden adlandırma dahil: `query as q`)
//   - <x>.query(sql), <x>['query'](sql)             : pg Pool/Client yöntemi; yapı bozmayla alınan ad (`const { query: s } = pool`)
//   - <sink>.call(...) / .apply(...) / .bind(...)   : çağrı biçimi değişimleri (bind SQL'i gizler: ihlal)
//   - new Query(sql) / new Cursor(sql) / new QueryStream(sql), copyFrom(sql) / copyTo(sql)   : pg, pg-cursor, pg-query-stream, pg-copy-streams
//   - { text: sql, values } yapılandırma nesnesi    : `text` alanı denetlenir
// FAIL-CLOSED ilkesi: `src/db/query` ve `pg` ailesinden içe aktarılan bir bağlama tanınmayan biçimde
// (değer olarak atama, dizi içinde, dışa aktarma, bilinmeyen üye) dokunulursa bu başlı başına İHLALDİR;
// çünkü SQL'in nereye aktığı artık statik olarak izlenemez.
//
// Kapsam (scope) sınırlaması: ad haritası dosya geneli ve düzdür. Güvenlik tarafında kalmak için:
//   - bir ad için herhangi bir bildirim güvensizse ad güvensizdir (parametre, let, yapı bozma, import ...);
//   - SQL sink adı olan bir tanımlayıcı dosyada birden çok bağlamda bildirilmişse (örn. hem içe aktarma
//     hem yerel değişken/parametre) çağrıları çözümlenemez sayılır ve İHLAL olur.
//
// Tek sabit istisna (gerekçeli): src/db/query.ts içindeki `query` / `queryOne` sarmalayıcılarının kendi
// `text` parametresini alt çağrıya iletmesi. Sarmalayıcıdır; asıl SQL'i veren çağıran yer ayrıca denetlenir.
//
// Öneri (bu dosyanın dışında): aynı garantiyi derleme zamanında vermek için ESLint `no-restricted-imports`
// ile `pg` yalnızca src/db/** içine ve `src/db/query` yalnızca repository dosyalarına izinli kılınabilir.
import ts from 'typescript';
import { RAPOR_SORGULARI } from '../../src/db/sql-dosyasi.js';

export interface Ihlal {
  dosya: string;
  satir: number;
  neden: string;
  metin: string;
}

export interface BeyazListeSonucu {
  dosya: string;
  satir: number;
  gecerli: boolean;
  neden?: string;
}

export interface AnalizSonucu {
  cagriSayisi: number;
  istisnaSayisi: number;
  ihlaller: Ihlal[];
  beyazListe: BeyazListeSonucu[];
}

interface Bildirim {
  // diger: import, fonksiyon/sınıf adı, yapı bozma öğesi; başlatıcısı izlenemez, güvenli sayılmaz.
  tur: 'const' | 'degisken' | 'parametre' | 'diger';
  baslatici: ts.Expression | undefined;
}

type BildirimHaritasi = Map<string, Bildirim[]>;

const SUTUN_KALIBI = /^[a-z_]+$/;

// Tek bir tanımlayıcı ekleyici: değişken, parametre, yapı bozma, import, fonksiyon ve sınıf adları dahil.
function bildirimleriTopla(kaynak: ts.SourceFile): BildirimHaritasi {
  const harita: BildirimHaritasi = new Map();
  const ekle = (ad: string, bildirim: Bildirim): void => {
    const liste = harita.get(ad) ?? [];
    liste.push(bildirim);
    harita.set(ad, liste);
  };
  const gez = (dugum: ts.Node): void => {
    if (ts.isVariableDeclarationList(dugum)) {
      const sabit = (dugum.flags & ts.NodeFlags.Const) !== 0;
      for (const bildirim of dugum.declarations) {
        if (ts.isIdentifier(bildirim.name)) {
          ekle(
            bildirim.name.text,
            sabit
              ? { tur: 'const', baslatici: bildirim.initializer }
              : { tur: 'degisken', baslatici: undefined },
          );
        }
      }
    }
    if (ts.isParameter(dugum) && ts.isIdentifier(dugum.name)) {
      ekle(dugum.name.text, { tur: 'parametre', baslatici: undefined });
    }
    // Yapı bozma öğeleri (const { a } = x, function f({ a }) {}, catch ({ a })): değerleri izlenemez.
    if (ts.isBindingElement(dugum) && ts.isIdentifier(dugum.name)) {
      ekle(dugum.name.text, { tur: 'diger', baslatici: undefined });
    }
    if (
      (ts.isFunctionDeclaration(dugum) ||
        ts.isClassDeclaration(dugum) ||
        ts.isEnumDeclaration(dugum)) &&
      dugum.name !== undefined
    ) {
      ekle(dugum.name.text, { tur: 'diger', baslatici: undefined });
    }
    if (ts.isImportClause(dugum) && dugum.name !== undefined) {
      ekle(dugum.name.text, { tur: 'diger', baslatici: undefined });
    }
    if (ts.isImportSpecifier(dugum) || ts.isNamespaceImport(dugum)) {
      ekle(dugum.name.text, { tur: 'diger', baslatici: undefined });
    }
    ts.forEachChild(dugum, gez);
  };
  gez(kaynak);
  return harita;
}

// Tür dönüşümlerini ve parantezi soyar: `(x as const)`, `x!`, `x satisfies T` → x
function soy(ifade: ts.Expression): ts.Expression {
  let simdiki = ifade;
  for (;;) {
    if (
      ts.isParenthesizedExpression(simdiki) ||
      ts.isAsExpression(simdiki) ||
      ts.isNonNullExpression(simdiki) ||
      ts.isSatisfiesExpression(simdiki) ||
      ts.isTypeAssertionExpression(simdiki)
    ) {
      simdiki = simdiki.expression;
      continue;
    }
    return simdiki;
  }
}

function buildSetClauseCagrisiMi(ifade: ts.Expression | undefined): boolean {
  if (ifade === undefined) return false;
  const soyulmus = soy(ifade);
  return (
    ts.isCallExpression(soyulmus) &&
    ts.isIdentifier(soyulmus.expression) &&
    soyulmus.expression.text === 'buildSetClause'
  );
}

function guvenliMi(ifade: ts.Expression, harita: BildirimHaritasi, ziyaret: Set<string>): boolean {
  const e = soy(ifade);
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return true;
  // ${...} içeren şablon: kullanıcı girdisi SQL'e gömülebilir.
  if (ts.isTemplateExpression(e)) return false;
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return guvenliMi(e.left, harita, ziyaret) && guvenliMi(e.right, harita, ziyaret);
  }
  // Rapor SQL'i: raporSql('<izin listesindeki sabit ad>'). İçe aktarılan ad güvenlidir çünkü
  // dosya adı yalnızca RAPOR_SORGULARI birleşiminden gelir; değişken/ifade argümanı güvensizdir.
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'raporSql') {
    const ilk = e.arguments[0];
    return (
      e.arguments.length === 1 &&
      ilk !== undefined &&
      ts.isStringLiteral(soy(ilk)) &&
      (RAPOR_SORGULARI as readonly string[]).includes((soy(ilk) as ts.StringLiteral).text)
    );
  }
  if (ts.isIdentifier(e)) {
    const bildirimler = harita.get(e.text);
    // Bilinmeyen, let/var, parametre veya yapı bozma ile gelen ad güvenli sayılmaz (değeri çalışma
    // zamanında değişebilir). Aynı adın HERHANGİ bir bildirimi güvensizse ad güvensizdir: harita
    // kapsam bilmediği için "hangi bildirimin geçerli olduğu" bilinemez, en kötüsü varsayılır.
    if (bildirimler === undefined || bildirimler.length === 0) return false;
    if (ziyaret.has(e.text)) return false; // döngüsel başvuru
    const yeniZiyaret = new Set(ziyaret).add(e.text);
    return bildirimler.every(
      (b) =>
        b.tur === 'const' &&
        b.baslatici !== undefined &&
        guvenliMi(b.baslatici, harita, yeniZiyaret),
    );
  }
  if (
    ts.isPropertyAccessExpression(e) &&
    e.name.text === 'clause' &&
    ts.isIdentifier(e.expression)
  ) {
    const bildirimler = harita.get(e.expression.text);
    return (
      bildirimler !== undefined &&
      bildirimler.length > 0 &&
      bildirimler.every((b) => b.tur === 'const' && buildSetClauseCagrisiMi(b.baslatici))
    );
  }
  return false;
}

// Dosya yolu ayırıcıları normalleştirilir; istisna yalnızca src/db/query.ts için geçerlidir.
function sarmalayiciIstisnasiMi(
  dosyaAdi: string,
  arguman: ts.Expression,
  cagri: ts.CallExpression,
): boolean {
  if (!dosyaAdi.replaceAll('\\', '/').endsWith('src/db/query.ts')) return false;
  if (!ts.isIdentifier(arguman) || arguman.text !== 'text') return false;
  let ust: ts.Node = cagri.parent;
  while (!ts.isFunctionDeclaration(ust) && !ts.isSourceFile(ust)) ust = ust.parent;
  if (!ts.isFunctionDeclaration(ust) || !ust.name) return false;
  const ad = ust.name.text;
  if (ad !== 'query' && ad !== 'queryOne') return false;
  const ilk = ust.parameters[1];
  return ilk !== undefined && ts.isIdentifier(ilk.name) && ilk.name.text === 'text';
}

function satirNo(kaynak: ts.SourceFile, dugum: ts.Node): number {
  return kaynak.getLineAndCharacterOfPosition(dugum.getStart(kaynak)).line + 1;
}

function beyazListeDenetle(
  arguman: ts.Expression | undefined,
  harita: BildirimHaritasi,
): { gecerli: boolean; neden?: string } {
  if (arguman === undefined) return { gecerli: false, neden: '2. argüman yok' };
  const e = soy(arguman);
  if (!ts.isIdentifier(e)) return { gecerli: false, neden: 'beyaz liste tanımlayıcı değil' };
  const bildirimler = harita.get(e.text);
  const bildirim = bildirimler?.[0];
  if (bildirimler?.length !== 1 || bildirim?.tur !== 'const' || bildirim.baslatici === undefined) {
    return { gecerli: false, neden: `${e.text} tek bir const bildirimi değil` };
  }
  const nesne = soy(bildirim.baslatici);
  if (!ts.isObjectLiteralExpression(nesne)) {
    return { gecerli: false, neden: `${e.text} nesne sabiti değil` };
  }
  for (const ozellik of nesne.properties) {
    if (!ts.isPropertyAssignment(ozellik)) {
      return { gecerli: false, neden: `${e.text} içinde sabit olmayan özellik` };
    }
    const deger = soy(ozellik.initializer);
    if (!ts.isStringLiteral(deger) || !SUTUN_KALIBI.test(deger.text)) {
      return { gecerli: false, neden: `${e.text} değeri ^[a-z_]+$ dize sabiti değil` };
    }
  }
  return { gecerli: true };
}

// ---------------------------------------------------------------------------------------------
// Sink adları ve içe aktarma izleme
// ---------------------------------------------------------------------------------------------

interface SinkAdlari {
  // f(db, sql, ...): SQL 2. argüman.
  sarmalayici: Set<string>;
  // f(sql, ...): SQL 1. argüman (yapı bozmayla alınan pool.query, copyFrom ...).
  yontem: Set<string>;
  // new X(sql, ...)
  sinif: Set<string>;
  // import * as q from '.../db/query': q.query(db, sql)
  adAlani: Set<string>;
  // pg'nin varsayılan/ad alanı içe aktarması: pg.Pool, pg.types ... dışı üye ihlaldir.
  pg: Set<string>;
  // Değer olarak kullanımı yasak (yalnızca çağrılabilir) içe aktarılmış/alınmış adlar.
  izlenen: Set<string>;
}

const DB_QUERY_MODULU = /(^|\/)(db\/)?query(\.[jt]s)?$/;
const PG_MODULU = 'pg';
const PG_AILESI = /^pg-[a-z-]+$/;
const SARMALAYICI_ADLARI = ['query', 'queryOne'];
const YONTEM_ADLARI = ['copyFrom', 'copyTo'];
const SINIF_ADLARI = ['Query', 'Cursor', 'QueryStream'];
const CAGRI_BICIMLERI = ['call', 'apply', 'bind'];
// db/query'den içe aktarılmasına izin verilen DİĞER adlar (SQL sink'i değildir).
const DB_QUERY_DIGER_IZINLI = new Set(['withTransaction', 'Queryable']);
// pg'den izin verilen adlar (Query sink'tir, ayrıca işlenir).
const PG_IZINLI_UYELER = new Set([
  'Pool',
  'PoolClient',
  'Client',
  'QueryResultRow',
  'QueryResult',
  'PoolConfig',
  'ClientConfig',
  'DatabaseError',
  'types',
]);
// `req.query` / `istek.query` Express sorgu nesnesidir, veri tabanı yöntemi değildir.
const ISTEK_ALICILARI = /^(req|request|istek)$/i;
// Hesaplanmış üye çağrısında (x[ad](...)) alıcı veri tabanı bağlantısı gibi adlandırılmışsa ihlaldir.
// Neden ad kalıbı? Tür bilgisi olmadan `logger[seviye](...)` ile `pool[ad](...)` ayırt edilemez;
// derleyici tür denetimi (ts.Program) bu test için fazla ağırdır. Kalıp bilinçli olarak geniştir.
const VERITABANI_ALICILARI = /(pool|db|client|havuz|istemci|baglanti|connection|conn|tx|trx)/i;

function yaziOlarakAl(ifade: ts.Node | undefined): string | undefined {
  if (ifade === undefined) return undefined;
  if (ts.isStringLiteral(ifade) || ts.isNoSubstitutionTemplateLiteral(ifade)) return ifade.text;
  return undefined;
}

export function sqlAnalizEt(metin: string, dosyaAdi: string): AnalizSonucu {
  const kaynak = ts.createSourceFile(
    dosyaAdi,
    metin,
    ts.ScriptTarget.ES2023,
    true,
    ts.ScriptKind.TS,
  );
  const harita = bildirimleriTopla(kaynak);
  const sonuc: AnalizSonucu = { cagriSayisi: 0, istisnaSayisi: 0, ihlaller: [], beyazListe: [] };

  const ihlalEkle = (dugum: ts.Node, neden: string, metinOverride?: string): void => {
    sonuc.ihlaller.push({
      dosya: dosyaAdi,
      satir: satirNo(kaynak, dugum),
      neden,
      metin: metinOverride ?? dugum.getText(kaynak),
    });
  };

  const adlar: SinkAdlari = {
    sarmalayici: new Set(SARMALAYICI_ADLARI),
    yontem: new Set(YONTEM_ADLARI),
    sinif: new Set(SINIF_ADLARI),
    adAlani: new Set(),
    pg: new Set(),
    izlenen: new Set(),
  };

  // --- Geçiş 1: içe aktarmalar (ve require/dinamik import) ----------------------------------
  const dbQueryImportu = (dugum: ts.ImportDeclaration, kisim: ts.ImportClause): void => {
    if (kisim.name !== undefined) {
      ihlalEkle(dugum, 'src/db/query varsayılan içe aktarması tanınmıyor');
    }
    const baglama = kisim.namedBindings;
    if (baglama === undefined) return;
    if (ts.isNamespaceImport(baglama)) {
      adlar.adAlani.add(baglama.name.text);
      adlar.izlenen.add(baglama.name.text);
      return;
    }
    for (const oge of baglama.elements) {
      if (oge.isTypeOnly) continue;
      const orijinal = (oge.propertyName ?? oge.name).text;
      if (SARMALAYICI_ADLARI.includes(orijinal)) {
        // `query as q` yeniden adlandırması: yeni ad da sarmalayıcıdır.
        adlar.sarmalayici.add(oge.name.text);
        adlar.izlenen.add(oge.name.text);
      } else if (!DB_QUERY_DIGER_IZINLI.has(orijinal)) {
        ihlalEkle(oge, `src/db/query'den tanınmayan içe aktarma: ${orijinal}`);
      }
    }
  };

  const pgImportu = (dugum: ts.ImportDeclaration, modul: string, kisim: ts.ImportClause): void => {
    const baglama = kisim.namedBindings;
    if (modul === PG_MODULU) {
      if (kisim.name !== undefined) adlar.pg.add(kisim.name.text);
      if (baglama !== undefined && ts.isNamespaceImport(baglama)) adlar.pg.add(baglama.name.text);
      if (baglama !== undefined && ts.isNamedImports(baglama)) {
        for (const oge of baglama.elements) {
          if (oge.isTypeOnly) continue;
          const orijinal = (oge.propertyName ?? oge.name).text;
          if (orijinal === 'Query') {
            adlar.sinif.add(oge.name.text);
            adlar.izlenen.add(oge.name.text);
          } else if (!PG_IZINLI_UYELER.has(orijinal)) {
            ihlalEkle(oge, `pg'den tanınmayan içe aktarma: ${orijinal}`);
          }
        }
      }
      return;
    }
    if (modul === 'pg-cursor' || modul === 'pg-query-stream') {
      // Varsayılan içe aktarma sınıfın kendisidir: new Cursor(sql) / new QueryStream(sql).
      if (kisim.name !== undefined) {
        adlar.sinif.add(kisim.name.text);
        adlar.izlenen.add(kisim.name.text);
      } else {
        ihlalEkle(dugum, `${modul} içe aktarma biçimi tanınmıyor`);
      }
      return;
    }
    if (modul === 'pg-copy-streams') {
      if (baglama !== undefined && ts.isNamedImports(baglama) && kisim.name === undefined) {
        for (const oge of baglama.elements) {
          const orijinal = (oge.propertyName ?? oge.name).text;
          if (orijinal === 'from' || orijinal === 'to') {
            adlar.yontem.add(oge.name.text);
            adlar.izlenen.add(oge.name.text);
          } else {
            ihlalEkle(oge, `pg-copy-streams'den tanınmayan içe aktarma: ${orijinal}`);
          }
        }
        return;
      }
      ihlalEkle(dugum, 'pg-copy-streams içe aktarma biçimi tanınmıyor');
      return;
    }
    ihlalEkle(dugum, `tanınmayan veri tabanı modülü: ${modul}`);
  };

  const importlariIsle = (dugum: ts.Node): void => {
    if (ts.isImportDeclaration(dugum) && ts.isStringLiteral(dugum.moduleSpecifier)) {
      const modul = dugum.moduleSpecifier.text;
      const kisim = dugum.importClause;
      const dbQuery = DB_QUERY_MODULU.test(modul);
      const pgAilesi = modul === PG_MODULU || PG_AILESI.test(modul);
      // Yalnızca tür içe aktarmaları (import type) çalışma zamanı değeri taşımaz.
      if (
        (dbQuery || pgAilesi) &&
        kisim !== undefined &&
        kisim.phaseModifier !== ts.SyntaxKind.TypeKeyword
      ) {
        if (dbQuery) dbQueryImportu(dugum, kisim);
        else pgImportu(dugum, modul, kisim);
      }
    }
    // require('pg') ve import('pg'): dönen nesnenin kullanımı izlenemez.
    if (ts.isCallExpression(dugum)) {
      const ilk = yaziOlarakAl(dugum.arguments[0]);
      const requireMi = ts.isIdentifier(dugum.expression) && dugum.expression.text === 'require';
      const dinamikImport = dugum.expression.kind === ts.SyntaxKind.ImportKeyword;
      if (
        (requireMi || dinamikImport) &&
        ilk !== undefined &&
        (DB_QUERY_MODULU.test(ilk) || ilk === PG_MODULU || PG_AILESI.test(ilk))
      ) {
        ihlalEkle(dugum, 'require/dinamik import ile alınan veri tabanı modülü izlenemez');
      }
    }
    ts.forEachChild(dugum, importlariIsle);
  };
  importlariIsle(kaynak);

  // --- Geçiş 2: yapı bozma ile yeni sink adları ----------------------------------------------
  const yapiBozmaIsle = (dugum: ts.Node): void => {
    if (ts.isBindingElement(dugum) && ts.isObjectBindingPattern(dugum.parent)) {
      const kaynakDeger = ts.isVariableDeclaration(dugum.parent.parent)
        ? dugum.parent.parent.initializer
        : undefined;
      const alici = kaynakDeger === undefined ? undefined : soy(kaynakDeger);
      const aliciAdi = alici !== undefined && ts.isIdentifier(alici) ? alici.text : undefined;
      const anahtar = dugum.propertyName ?? dugum.name;
      let yazi: string | undefined;
      if (ts.isComputedPropertyName(anahtar)) yazi = yaziOlarakAl(anahtar.expression);
      else if (ts.isIdentifier(anahtar) || ts.isStringLiteral(anahtar)) yazi = anahtar.text;
      const istekAlicisi = aliciAdi !== undefined && ISTEK_ALICILARI.test(aliciAdi);
      if (ts.isComputedPropertyName(anahtar) && yazi === undefined && !istekAlicisi) {
        ihlalEkle(dugum, 'hesaplanmış anahtarla yapı bozma: alınan üye izlenemez');
      }
      if (ts.isIdentifier(dugum.name) && !istekAlicisi) {
        if (yazi === 'query' || yazi === 'queryOne') {
          // `const { query: s } = pool`: s artık pool.query'dir (SQL 1. argüman).
          adlar.yontem.add(dugum.name.text);
          adlar.izlenen.add(dugum.name.text);
        } else if (yazi !== undefined && SINIF_ADLARI.includes(yazi) && aliciAdi !== undefined) {
          adlar.sinif.add(dugum.name.text);
          adlar.izlenen.add(dugum.name.text);
        }
      }
      // pg'den yapı bozma: yalnızca bilinen üyeler.
      if (aliciAdi !== undefined && adlar.pg.has(aliciAdi) && yazi !== undefined) {
        if (!PG_IZINLI_UYELER.has(yazi) && yazi !== 'Query') {
          ihlalEkle(dugum, `pg'den tanınmayan üye alındı: ${yazi}`);
        }
      }
    }
    // ({ query: s } = pool) atama biçimi.
    if (
      ts.isBinaryExpression(dugum) &&
      dugum.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isObjectLiteralExpression(dugum.left)
    ) {
      ihlalEkle(dugum, 'atamayla yapı bozma izlenemez');
    }
    ts.forEachChild(dugum, yapiBozmaIsle);
  };
  yapiBozmaIsle(kaynak);

  // Çakışan adlar: bir sink adı birden çok sink türündeyse ya da dosyada birden çok bildirimi varsa
  // çağrıları hangi bağlama gittiği bilinemez.
  const cakisanAdlar = new Set<string>();
  const siniflar = [adlar.sarmalayici, adlar.yontem, adlar.sinif, adlar.adAlani];
  for (const ad of new Set(siniflar.flatMap((k) => [...k]))) {
    const turSayisi = siniflar.filter((k) => k.has(ad)).length;
    if (turSayisi > 1 || (harita.get(ad)?.length ?? 0) > 1) cakisanAdlar.add(ad);
  }

  // --- Geçiş 3: çağrılar ve değer olarak kullanımlar -----------------------------------------
  // Bir ifadeyi "çağrılabilir sink" olarak çözer: SQL'in kaçıncı argüman olduğunu döner.
  const sinkCoz = (ifade: ts.Expression): { indeks: number } | null => {
    const e = soy(ifade);
    if (ts.isIdentifier(e)) {
      if (adlar.sarmalayici.has(e.text)) return { indeks: 1 };
      if (adlar.yontem.has(e.text)) return { indeks: 0 };
      return null;
    }
    let uye: string | undefined;
    let alici: ts.Expression | undefined;
    if (ts.isPropertyAccessExpression(e)) {
      uye = e.name.text;
      alici = e.expression;
    } else if (ts.isElementAccessExpression(e)) {
      uye = yaziOlarakAl(e.argumentExpression);
      alici = e.expression;
    }
    if (uye === undefined || alici === undefined) return null;
    const aliciS = soy(alici);
    if (
      ts.isIdentifier(aliciS) &&
      adlar.adAlani.has(aliciS.text) &&
      SARMALAYICI_ADLARI.includes(uye)
    ) {
      return { indeks: 1 };
    }
    if (uye === 'query' || YONTEM_ADLARI.includes(uye)) return { indeks: 0 };
    return null;
  };

  const sqlArgumaniniDenetle = (
    arguman: ts.Expression | undefined,
    dugum: ts.Node,
    cagri: ts.CallExpression | undefined,
  ): void => {
    if (arguman === undefined) {
      ihlalEkle(dugum, 'SQL argümanı bulunamadı');
      return;
    }
    if (ts.isSpreadElement(arguman)) {
      ihlalEkle(dugum, 'SQL argümanı yayılım (spread) ile veriliyor', arguman.getText(kaynak));
      return;
    }
    // { text: '...', values: [...] } yapılandırma nesnesi: `text` alanı denetlenir.
    const soyulmus = soy(arguman);
    if (ts.isObjectLiteralExpression(soyulmus)) {
      let textBulundu = false;
      for (const ozellik of soyulmus.properties) {
        if (ts.isSpreadAssignment(ozellik)) {
          ihlalEkle(
            dugum,
            'yapılandırma nesnesinde yayılım: text izlenemez',
            soyulmus.getText(kaynak),
          );
          return;
        }
        if (ozellik.name.getText(kaynak) !== 'text') continue;
        textBulundu = true;
        let deger: ts.Expression | undefined;
        if (ts.isPropertyAssignment(ozellik)) deger = ozellik.initializer;
        else if (ts.isShorthandPropertyAssignment(ozellik)) deger = ozellik.name;
        if (deger === undefined || !guvenliMi(deger, harita, new Set())) {
          ihlalEkle(dugum, 'SQL ifadesi sabit değil (text alanı)', ozellik.getText(kaynak));
        }
      }
      if (!textBulundu) {
        ihlalEkle(dugum, 'yapılandırma nesnesinde text yok', soyulmus.getText(kaynak));
      }
      return;
    }
    if (cagri !== undefined && sarmalayiciIstisnasiMi(dosyaAdi, arguman, cagri)) {
      sonuc.istisnaSayisi += 1;
      return;
    }
    if (!guvenliMi(arguman, harita, new Set())) {
      ihlalEkle(dugum, 'SQL ifadesi sabit değil', arguman.getText(kaynak));
    }
  };

  // Spread, SQL konumundan önce geliyorsa argüman hizası bilinemez.
  const hizaBozukMu = (argumanlar: readonly ts.Expression[], indeks: number): boolean =>
    argumanlar.slice(0, indeks + 1).some((a) => ts.isSpreadElement(a));

  const cagriyiIncele = (cagri: ts.CallExpression): void => {
    const callee = soy(cagri.expression);

    // 1) Doğrudan sink çağrısı.
    const dogrudan = sinkCoz(callee);
    if (dogrudan !== null) {
      sonuc.cagriSayisi += 1;
      if (ts.isIdentifier(callee) && cakisanAdlar.has(callee.text)) {
        ihlalEkle(
          cagri,
          `ad birden çok bağlamda bildirilmiş (kapsam çözümlenemiyor): ${callee.text}`,
        );
      } else if (hizaBozukMu(cagri.arguments, dogrudan.indeks)) {
        ihlalEkle(cagri, 'spread nedeniyle SQL argümanının konumu bilinemiyor');
      } else {
        sqlArgumaniniDenetle(cagri.arguments[dogrudan.indeks], cagri, cagri);
      }
      return;
    }

    // 2) sink.call(...), sink.apply(...), sink.bind(...) ve hesaplanmış üye çağrısı.
    let uye: string | undefined;
    let ic: ts.Expression | undefined;
    if (ts.isPropertyAccessExpression(callee)) {
      uye = callee.name.text;
      ic = callee.expression;
    } else if (ts.isElementAccessExpression(callee)) {
      uye = yaziOlarakAl(callee.argumentExpression);
      ic = callee.expression;
      const aliciS = soy(ic);
      const veritabaniAlicisi =
        (ts.isIdentifier(aliciS) &&
          (VERITABANI_ALICILARI.test(aliciS.text) || adlar.pg.has(aliciS.text))) ||
        (ts.isPropertyAccessExpression(aliciS) && VERITABANI_ALICILARI.test(aliciS.name.text));
      if (uye === undefined && veritabaniAlicisi) {
        // db[ad](...): çağrılan yöntem çalışma zamanında belirleniyor.
        sonuc.cagriSayisi += 1;
        ihlalEkle(cagri, 'hesaplanmış üye çağrısı: çağrılan yöntem izlenemez');
        return;
      }
    }
    if (uye === undefined || ic === undefined || !CAGRI_BICIMLERI.includes(uye)) return;
    const hedef = sinkCoz(ic);
    if (hedef === null) return;
    sonuc.cagriSayisi += 1;
    if (uye === 'bind') {
      ihlalEkle(cagri, 'bind: SQL argümanı bağlanıyor, izlenemez');
    } else if (uye === 'call') {
      const konum = hedef.indeks + 1; // 0. argüman `this`
      if (hizaBozukMu(cagri.arguments, konum)) {
        ihlalEkle(cagri, 'spread nedeniyle SQL argümanının konumu bilinemiyor');
      } else {
        sqlArgumaniniDenetle(cagri.arguments[konum], cagri, cagri);
      }
    } else {
      const ikinci = cagri.arguments[1];
      const dizi = ikinci === undefined ? undefined : soy(ikinci);
      if (dizi === undefined || !ts.isArrayLiteralExpression(dizi)) {
        ihlalEkle(cagri, 'apply: argüman listesi dizi sabiti değil, izlenemez');
      } else if (hizaBozukMu(dizi.elements, hedef.indeks)) {
        ihlalEkle(cagri, 'spread nedeniyle SQL argümanının konumu bilinemiyor');
      } else {
        sqlArgumaniniDenetle(dizi.elements[hedef.indeks], cagri, undefined);
      }
    }
  };

  const yeniyiIncele = (yeni: ts.NewExpression): void => {
    const hedef = soy(yeni.expression);
    let sinifMi = false;
    if (ts.isIdentifier(hedef)) {
      sinifMi = adlar.sinif.has(hedef.text);
      if (sinifMi && cakisanAdlar.has(hedef.text)) {
        sonuc.cagriSayisi += 1;
        ihlalEkle(
          yeni,
          `ad birden çok bağlamda bildirilmiş (kapsam çözümlenemiyor): ${hedef.text}`,
        );
        return;
      }
    } else if (ts.isPropertyAccessExpression(hedef)) {
      // new pg.Query(sql)
      const alici = soy(hedef.expression);
      sinifMi =
        ts.isIdentifier(alici) &&
        adlar.pg.has(alici.text) &&
        SINIF_ADLARI.includes(hedef.name.text);
    }
    if (!sinifMi) return;
    sonuc.cagriSayisi += 1;
    const argumanlar = yeni.arguments ?? [];
    if (hizaBozukMu(argumanlar, 0)) {
      ihlalEkle(yeni, 'spread nedeniyle SQL argümanının konumu bilinemiyor');
      return;
    }
    // Sınıf kurucuları (Query, Cursor) SQL'i ilk argüman olarak alır.
    sqlArgumaniniDenetle(argumanlar[0], yeni, undefined);
  };

  // Parantez / tür dönüşümlerini atlayıp gerçek ebeveyni bulur.
  const gercekEbeveyn = (dugum: ts.Node): { ust: ts.Node; ebeveyn: ts.Node } => {
    let ust = dugum;
    let ebeveyn = dugum.parent;
    while (
      ts.isParenthesizedExpression(ebeveyn) ||
      ts.isAsExpression(ebeveyn) ||
      ts.isNonNullExpression(ebeveyn) ||
      ts.isSatisfiesExpression(ebeveyn)
    ) {
      ust = ebeveyn;
      ebeveyn = ebeveyn.parent;
    }
    return { ust, ebeveyn };
  };

  // f(...), new f(...), f.call/apply/bind(...) dışındaki her kullanım "değer olarak kullanım"dır.
  const cagriKonumundaMi = (dugum: ts.Node): boolean => {
    const { ust, ebeveyn } = gercekEbeveyn(dugum);
    if (ts.isCallExpression(ebeveyn) && ebeveyn.expression === ust) return true;
    if (ts.isNewExpression(ebeveyn) && ebeveyn.expression === ust) return true;
    // Çağrı biçimlerini (call/apply/bind) çağrı incelemesi ayrıca denetler.
    return (
      ts.isPropertyAccessExpression(ebeveyn) &&
      ebeveyn.expression === ust &&
      CAGRI_BICIMLERI.includes(ebeveyn.name.text) &&
      ts.isCallExpression(ebeveyn.parent) &&
      ebeveyn.parent.expression === ebeveyn
    );
  };

  // Bildirim konumundaki (veya üye adı olan) tanımlayıcılar başvuru değildir.
  const bildirimKonumuMu = (dugum: ts.Identifier): boolean => {
    const ust = dugum.parent;
    if (ts.isShorthandPropertyAssignment(ust)) return false; // { query }: değer olarak kullanım
    if (ts.isExportSpecifier(ust)) return false; // export { query }
    if (ts.isBindingElement(ust) && ust.propertyName === dugum) return true;
    if (ts.isImportSpecifier(ust) && ust.propertyName === dugum) return true;
    return (ust as ts.Node & { name?: ts.Node }).name === dugum;
  };

  const tipKonumundaMi = (dugum: ts.Node): boolean => {
    for (let ust: ts.Node = dugum.parent; !ts.isSourceFile(ust); ust = ust.parent) {
      if (ts.isExpressionWithTypeArguments(ust)) {
        // `class X extends Query` değerdir; `implements I` ve arayüz genişletmesi tiptir.
        const kalip = ust.parent;
        return !(
          ts.isHeritageClause(kalip) &&
          kalip.token === ts.SyntaxKind.ExtendsKeyword &&
          ts.isClassLike(kalip.parent)
        );
      }
      if (ts.isTypeNode(ust)) return true;
      if (ts.isStatement(ust) || ts.isExpression(ust)) return false;
    }
    return false;
  };

  const baslariKontrolEt = (dugum: ts.Identifier): void => {
    const ad = dugum.text;
    if (bildirimKonumuMu(dugum) || tipKonumundaMi(dugum)) return;
    const ust = dugum.parent;
    if (adlar.pg.has(ad)) {
      const izinli =
        ts.isPropertyAccessExpression(ust) &&
        ust.expression === dugum &&
        (PG_IZINLI_UYELER.has(ust.name.text) || ust.name.text === 'Query');
      // `const { Pool } = pg` biçimi yapı bozma geçişinde üye bazında denetlenir.
      const yapiBozmaKaynagi =
        ts.isVariableDeclaration(ust) &&
        ust.initializer === dugum &&
        ts.isObjectBindingPattern(ust.name);
      if (!izinli && !yapiBozmaKaynagi) {
        ihlalEkle(dugum, `pg bağlamı tanınmayan biçimde kullanıldı: ${ad}`);
      }
      return;
    }
    if (!adlar.izlenen.has(ad)) return;
    if (adlar.adAlani.has(ad)) {
      const izinli =
        ts.isPropertyAccessExpression(ust) &&
        ust.expression === dugum &&
        (SARMALAYICI_ADLARI.includes(ust.name.text) || DB_QUERY_DIGER_IZINLI.has(ust.name.text));
      if (!izinli) ihlalEkle(dugum, `src/db/query ad alanı tanınmayan biçimde kullanıldı: ${ad}`);
      return;
    }
    if (!cagriKonumundaMi(dugum)) {
      ihlalEkle(dugum, `${ad} yalnızca çağrılabilir; değer olarak kullanımı izlenemez`);
    }
  };

  // `x.query` / `x['query']` çağrı dışında değer olarak (atama, argüman, dönüş) kullanılırsa SQL'in
  // nereye gittiği izlenemez. req.query (Express) hariçtir.
  const queryDegerKullanimi = (dugum: ts.PropertyAccessExpression | ts.ElementAccessExpression) => {
    const uye = ts.isPropertyAccessExpression(dugum)
      ? dugum.name.text
      : yaziOlarakAl(dugum.argumentExpression);
    if (uye !== 'query' && uye !== 'queryOne') return;
    const alici = soy(dugum.expression);
    if (ts.isIdentifier(alici) && ISTEK_ALICILARI.test(alici.text)) return;
    // Ad alanı üyesi (q.query) başvurusu ayrıca denetlenir.
    if (ts.isIdentifier(alici) && adlar.adAlani.has(alici.text)) return;
    if (cagriKonumundaMi(dugum)) return;
    // Başka bir üyeye geçiş (ör. x.query.length) değer aktarımı değildir.
    const { ust, ebeveyn } = gercekEbeveyn(dugum);
    if (
      (ts.isPropertyAccessExpression(ebeveyn) || ts.isElementAccessExpression(ebeveyn)) &&
      ebeveyn.expression === ust
    ) {
      return;
    }
    if (tipKonumundaMi(dugum)) return;
    ihlalEkle(dugum, `${uye} yöntemi çağrılmadan değer olarak kullanıldı; SQL izlenemez`);
  };

  const gez = (dugum: ts.Node): void => {
    if (ts.isCallExpression(dugum)) {
      const callee = dugum.expression;
      if (ts.isIdentifier(callee) && callee.text === 'buildSetClause') {
        const denetim = beyazListeDenetle(dugum.arguments[1], harita);
        sonuc.beyazListe.push({
          dosya: dosyaAdi,
          satir: satirNo(kaynak, dugum),
          ...denetim,
        });
      }
      cagriyiIncele(dugum);
    }
    if (ts.isNewExpression(dugum)) yeniyiIncele(dugum);
    if (ts.isIdentifier(dugum)) baslariKontrolEt(dugum);
    if (ts.isPropertyAccessExpression(dugum) || ts.isElementAccessExpression(dugum)) {
      queryDegerKullanimi(dugum);
    }
    ts.forEachChild(dugum, gez);
  };
  gez(kaynak);
  return sonuc;
}
