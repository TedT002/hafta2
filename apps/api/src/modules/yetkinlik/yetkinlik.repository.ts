// Yetkinlik ve yetkinlik kategorisi veri erişimi: yalnızca SQL.
import { query, queryOne, type Queryable } from '../../db/query.js';
import { buildSetClause, escapeLike } from '../../db/sql-helpers.js';

export interface KategoriRow {
  kategori_id: number;
  ad: string;
}

export interface YetkinlikRow {
  yetkinlik_id: number;
  kategori_id: number;
  kategori_ad: string;
  ad: string;
  aciklama: string | null;
}

export interface YetkinlikPatch {
  ad?: string;
  kategori_id?: number;
  aciklama?: string | null;
}

export interface ListYetkinliklerParams {
  limit: number;
  offset: number;
  kategori_id?: number;
  /** Ham arama metni; LIKE kaçışı burada yapılır, servis kaçırmadan geçirir. */
  ara?: string;
}

export interface InsertYetkinlikParams {
  ad: string;
  kategori_id: number;
  aciklama: string | null;
}

export interface YetkinlikKullanim {
  pozisyon: number;
  ogrenci_kaydi: number;
  talep: number;
}

const YETKINLIK_SUTUNLARI = {
  ad: 'ad',
  kategori_id: 'kategori_id',
  aciklama: 'aciklama',
} as const;

const LIST_KATEGORILER_SQL = `
  SELECT kategori_id,
         ad
    FROM yetkinlik_kategori
   ORDER BY ad ASC, kategori_id ASC`;

const YETKINLIK_SELECT = `
  SELECT y.yetkinlik_id,
         y.kategori_id,
         yk.ad AS kategori_ad,
         y.ad,
         y.aciklama
    FROM yetkinlik AS y
    JOIN yetkinlik_kategori AS yk ON yk.kategori_id = y.kategori_id`;

// Arama koşulu iki collation ile denenir. Veri tabanı varsayılanı tr-TR'dir:
// 'İletişim' için 'iletişim' eşleşir ama 'CI/CD' için 'ci' eşleşmez (I → ı).
// ICU kökü ("und-x-icu") bunun tersini yapar. Yetkinlik adları Türkçe ve
// İngilizce karışık olduğundan ikisinden biri eşleşirse kayıt döner. Tablo
// küçük bir sözlüktür ve '%...%' araması indeks kullanamaz; ek maliyet önemsiz.
// ESCAPE '\': escapeLike %, _ ve \ karakterlerini \ ile kaçırır.
// Filtre parametreleri $1/$2'dir; liste sorgusunda limit/offset sona ($3/$4)
// konur. Böylece aynı sabit filtre metni sayım sorgusunda da aynen kullanılır.
const YETKINLIK_FILTRE = `
   WHERE ($1::smallint IS NULL OR y.kategori_id = $1)
     AND ($2::text IS NULL
          OR y.ad ILIKE '%' || $2 || '%' ESCAPE '\\'
          OR y.ad COLLATE "und-x-icu" ILIKE '%' || $2 || '%' ESCAPE '\\')`;

const LIST_YETKINLIKLER_SQL =
  YETKINLIK_SELECT +
  YETKINLIK_FILTRE +
  `
   ORDER BY y.ad ASC, y.yetkinlik_id ASC
   LIMIT $3 OFFSET $4`;

const COUNT_YETKINLIKLER_SQL =
  `
  SELECT count(*)::int AS toplam
    FROM yetkinlik AS y` + YETKINLIK_FILTRE;

const FIND_YETKINLIK_BY_ID_SQL =
  YETKINLIK_SELECT +
  `
   WHERE y.yetkinlik_id = $1`;

const INSERT_YETKINLIK_SQL = `
  INSERT INTO yetkinlik (ad, kategori_id, aciklama)
  VALUES ($1, $2, $3)
  RETURNING yetkinlik_id`;

// Üç sayım da FK sütunlarındaki indekslerle yapılır:
// ix_pozisyon_yetkinlik_yetkinlik, ix_ogrenci_yetkinlik_yetkinlik,
// uq_yetkinlik_talebi_olusturulan_yetkinlik. Talep sayısı, yetkinliği
// RESTRICT ile tutan tek talep sütunu olan olusturulan_yetkinlik_id üzerindendir.
const COUNT_YETKINLIK_KULLANIM_SQL = `
  SELECT (SELECT count(*)::int FROM pozisyon_yetkinlik WHERE yetkinlik_id = $1)             AS pozisyon,
         (SELECT count(*)::int FROM ogrenci_yetkinlik  WHERE yetkinlik_id = $1)             AS ogrenci_kaydi,
         (SELECT count(*)::int FROM yetkinlik_talebi   WHERE olusturulan_yetkinlik_id = $1) AS talep`;

const DELETE_YETKINLIK_SQL = `
  DELETE FROM yetkinlik
   WHERE yetkinlik_id = $1
  RETURNING yetkinlik_id`;

export function listKategoriler(db: Queryable): Promise<KategoriRow[]> {
  return query<KategoriRow>(db, LIST_KATEGORILER_SQL);
}

export async function listYetkinlikler(
  db: Queryable,
  params: ListYetkinliklerParams,
): Promise<{ rows: YetkinlikRow[]; toplam: number }> {
  const kategoriId = params.kategori_id ?? null;
  const ara = params.ara === undefined ? null : escapeLike(params.ara);
  const rows = await query<YetkinlikRow>(db, LIST_YETKINLIKLER_SQL, [
    kategoriId,
    ara,
    params.limit,
    params.offset,
  ]);
  const sayim = await queryOne<{ toplam: number }>(db, COUNT_YETKINLIKLER_SQL, [kategoriId, ara]);
  return { rows, toplam: sayim?.toplam ?? 0 };
}

export function findYetkinlikById(db: Queryable, id: number): Promise<YetkinlikRow | null> {
  return queryOne<YetkinlikRow>(db, FIND_YETKINLIK_BY_ID_SQL, [id]);
}

export async function insertYetkinlik(
  db: Queryable,
  params: InsertYetkinlikParams,
): Promise<{ yetkinlik_id: number }> {
  const row = await queryOne<{ yetkinlik_id: number }>(db, INSERT_YETKINLIK_SQL, [
    params.ad,
    params.kategori_id,
    params.aciklama,
  ]);
  // RETURNING'li INSERT ya satır döner ya hata fırlatır.
  if (row === null) {
    throw new Error('insertYetkinlik: INSERT satır döndürmedi');
  }
  return row;
}

export async function updateYetkinlik(
  db: Queryable,
  id: number,
  patch: YetkinlikPatch,
): Promise<boolean> {
  const set = buildSetClause(patch, YETKINLIK_SUTUNLARI, 2);
  const sql =
    'UPDATE yetkinlik SET ' + set.clause + ' WHERE yetkinlik_id = $1 RETURNING yetkinlik_id';
  const rows = await query<{ yetkinlik_id: number }>(db, sql, [id, ...set.values]);
  return rows.length > 0;
}

export async function countYetkinlikKullanim(
  db: Queryable,
  id: number,
): Promise<YetkinlikKullanim> {
  const row = await queryOne<YetkinlikKullanim>(db, COUNT_YETKINLIK_KULLANIM_SQL, [id]);
  // FROM'suz SELECT her zaman tek satır döner; yine de boşsa iç hata olarak bildirilir.
  if (row === null) {
    throw new Error('countYetkinlikKullanim: sayım satırı dönmedi');
  }
  return row;
}

export async function deleteYetkinlik(db: Queryable, id: number): Promise<boolean> {
  const rows = await query<{ yetkinlik_id: number }>(db, DELETE_YETKINLIK_SQL, [id]);
  return rows.length > 0;
}
