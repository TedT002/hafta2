// Staj ve staj oluşturmayı tetikleyen başvuru kabulü veri erişimi: yalnızca SQL.
// Kabul akışının tek transaction'ını servis açar (İK-22 ertelenmiş kontrolü
// COMMIT anında çalışır); buradaki fonksiyonlar verilen `db` ile çalışır.
import { query, queryOne, type Queryable } from '../../db/query.js';
import { buildSetClause } from '../../db/sql-helpers.js';
import type { OkumaKapsami } from '../yetki/kapsam.js';

export type StajDurum = 'planlandi' | 'devam_ediyor' | 'tamamlandi' | 'iptal';
export type BasvuruDurum = 'beklemede' | 'kabul' | 'ret' | 'geri_cekildi' | 'kapandi';

export interface BasvuruKilitRow {
  basvuru_id: number;
  durum: BasvuruDurum;
  // Sahiplik karşılaştırması (kilit sonrası): başvurunun pozisyonunun firması.
  firma_id: number;
}

/** DATE sütunları pool tip ayarıyla 'YYYY-MM-DD' metni olarak gelir (sözleşme 3.1). */
export interface StajTemel {
  staj_id: number;
  basvuru_id: number;
  baslangic_tarihi: string;
  bitis_tarihi: string | null;
  durum: StajDurum;
}

/** Kilitli staj + sahiplik için zincirdeki firma (staj → başvuru → pozisyon). */
export interface StajKilitRow extends StajTemel {
  firma_id: number;
}

/** Düz satır; StajDTO'daki iç içe nesneleri servis oluşturur. */
export interface StajDetayRow {
  staj_id: number;
  durum: StajDurum;
  baslangic_tarihi: string;
  bitis_tarihi: string | null;
  basvuru_id: number;
  karar_tarihi: string;
  ogrenci_id: number;
  ogrenci_ad: string;
  ogrenci_soyad: string;
  ogrenci_no: string;
  pozisyon_id: number;
  pozisyon_baslik: string;
  firma_id: number;
  firma_ad: string;
}

export interface StajPatch {
  baslangic_tarihi?: string;
  bitis_tarihi?: string | null;
  durum?: StajDurum;
}

export interface InsertStajParams {
  basvuru_id: number;
  baslangic_tarihi: string;
  bitis_tarihi: string | null;
}

export interface ListStajlarParams {
  kapsam: OkumaKapsami;
  limit: number;
  offset: number;
  durum?: StajDurum;
  firma_id?: number;
  ogrenci_id?: number;
}

const STAJ_SUTUNLARI = {
  baslangic_tarihi: 'baslangic_tarihi',
  bitis_tarihi: 'bitis_tarihi',
  durum: 'durum',
} as const;

// FOR UPDATE: kontrol (durum = 'beklemede') ile kabul arasında başka bir
// transaction başvuruyu geri çekemesin veya ikinci kez kabul edemesin.
// FOR UPDATE OF b: pozisyon yalnızca firma_id okumak için birleştirilir, kilitlenmez.
const LOCK_BASVURU_SQL = `
  SELECT b.basvuru_id,
         b.durum,
         p.firma_id
    FROM basvuru  AS b
    JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id
   WHERE b.basvuru_id = $1
     FOR UPDATE OF b`;

// Bu UPDATE, İK-22 ertelenmiş constraint trigger'ını kuyruğa alır; kontrol
// COMMIT anındadır. Aynı transaction'da insertStaj çağrılmazsa COMMIT hata verir.
const KABUL_ET_BASVURU_SQL = `
  UPDATE basvuru
     SET durum          = 'kabul',
         karar_tarihi   = now(),
         karar_aciklama = $2
   WHERE basvuru_id = $1`;

// durum yazılmaz: veri tabanı varsayılanı 'planlandi'. İK-23 trigger'ı
// başvurunun 'kabul' olmasını ister; bu yüzden kabulEtBasvuru'dan sonra çağrılır.
const INSERT_STAJ_SQL = `
  INSERT INTO staj (basvuru_id, baslangic_tarihi, bitis_tarihi)
  VALUES ($1, $2, $3)
  RETURNING staj_id`;

// FOR UPDATE: geçiş kontrolü mevcut duruma göre yapılır; eşzamanlı iki PATCH
// aynı eski durumu görüp birbirini ezmesin.
const LOCK_STAJ_SQL = `
  SELECT s.staj_id,
         s.basvuru_id,
         s.baslangic_tarihi,
         s.bitis_tarihi,
         s.durum,
         p.firma_id
    FROM staj     AS s
    JOIN basvuru  AS b ON b.basvuru_id  = s.basvuru_id
    JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id
   WHERE s.staj_id = $1
     FOR UPDATE OF s`;

// Öğrenci, pozisyon ve firma staj tablosunda tekrar tutulmaz (3NF); başvuru
// zinciri üzerinden okunur: staj → basvuru → ogrenci / pozisyon → firma.
// Tüm FK'lar NOT NULL olduğundan INNER JOIN satır kaybettirmez.
const STAJ_DETAY_SELECT = `
  SELECT s.staj_id,
         s.durum,
         s.baslangic_tarihi,
         s.bitis_tarihi,
         b.basvuru_id,
         b.karar_tarihi,
         o.ogrenci_id,
         o.ad         AS ogrenci_ad,
         o.soyad      AS ogrenci_soyad,
         o.ogrenci_no,
         p.pozisyon_id,
         p.baslik     AS pozisyon_baslik,
         f.firma_id,
         f.ad         AS firma_ad
    FROM staj AS s
    JOIN basvuru  AS b ON b.basvuru_id  = s.basvuru_id
    JOIN ogrenci  AS o ON o.ogrenci_id  = b.ogrenci_id
    JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id
    JOIN firma    AS f ON f.firma_id    = p.firma_id`;

// Kapsam koşulu varlık sorgusunun aynı ifadesindedir (kapsam dışı = yok = 404). $2 öğrenci, $3 firma,
// $4 koordinatör (docs/api/kimlik-ve-yetki-api.md 6.5).
const FIND_STAJ_DETAY_SQL =
  STAJ_DETAY_SELECT +
  `
   WHERE s.staj_id = $1
     AND (o.ogrenci_id = $2 OR p.firma_id = $3 OR o.koordinator_id = $4)`;

// Filtreler $1..$3, kapsam $4..$6; liste sorgusunda limit/offset sondadır ($7/$8). firma_id
// pozisyon üzerinden, ogrenci_id başvuru üzerinden süzülür; kapsam filtrelerle AND ile kesiştirilir.
const STAJ_FILTRE = `
   WHERE ($1::varchar IS NULL OR s.durum      = $1)
     AND ($2::int     IS NULL OR p.firma_id   = $2)
     AND ($3::int     IS NULL OR b.ogrenci_id = $3)
     AND (o.ogrenci_id = $4 OR p.firma_id = $5 OR o.koordinator_id = $6)`;

const LIST_STAJLAR_SQL =
  STAJ_DETAY_SELECT +
  STAJ_FILTRE +
  `
   ORDER BY s.staj_id DESC
   LIMIT $7 OFFSET $8`;

// Sayım yalnızca filtre ve kapsamın ihtiyaç duyduğu tabloları birleştirir; firma JOIN'i
// NOT NULL FK üzerinden olduğu için sayıyı değiştirmez.
const COUNT_STAJLAR_SQL =
  `
  SELECT count(*)::int AS toplam
    FROM staj AS s
    JOIN basvuru  AS b ON b.basvuru_id  = s.basvuru_id
    JOIN ogrenci  AS o ON o.ogrenci_id  = b.ogrenci_id
    JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id` + STAJ_FILTRE;

export function lockBasvuru(db: Queryable, basvuru_id: number): Promise<BasvuruKilitRow | null> {
  return queryOne<BasvuruKilitRow>(db, LOCK_BASVURU_SQL, [basvuru_id]);
}

export async function kabulEtBasvuru(
  db: Queryable,
  basvuru_id: number,
  karar_aciklama: string | null,
): Promise<void> {
  await query(db, KABUL_ET_BASVURU_SQL, [basvuru_id, karar_aciklama]);
}

export async function insertStaj(
  db: Queryable,
  params: InsertStajParams,
): Promise<{ staj_id: number }> {
  const row = await queryOne<{ staj_id: number }>(db, INSERT_STAJ_SQL, [
    params.basvuru_id,
    params.baslangic_tarihi,
    params.bitis_tarihi,
  ]);
  // RETURNING'li INSERT ya satır döner ya hata fırlatır.
  if (row === null) {
    throw new Error('insertStaj: INSERT satır döndürmedi');
  }
  return row;
}

export function lockStaj(db: Queryable, staj_id: number): Promise<StajKilitRow | null> {
  return queryOne<StajKilitRow>(db, LOCK_STAJ_SQL, [staj_id]);
}

export async function updateStaj(db: Queryable, staj_id: number, patch: StajPatch): Promise<void> {
  const set = buildSetClause(patch, STAJ_SUTUNLARI, 2);
  const sql = 'UPDATE staj SET ' + set.clause + ' WHERE staj_id = $1';
  await query(db, sql, [staj_id, ...set.values]);
}

export function findStajDetay(
  db: Queryable,
  staj_id: number,
  kapsam: OkumaKapsami,
): Promise<StajDetayRow | null> {
  return queryOne<StajDetayRow>(db, FIND_STAJ_DETAY_SQL, [
    staj_id,
    kapsam.ogrenci_id,
    kapsam.firma_id,
    kapsam.koordinator_id,
  ]);
}

export async function listStajlar(
  db: Queryable,
  params: ListStajlarParams,
): Promise<{ rows: StajDetayRow[]; toplam: number }> {
  const filtre = [
    params.durum ?? null,
    params.firma_id ?? null,
    params.ogrenci_id ?? null,
    params.kapsam.ogrenci_id,
    params.kapsam.firma_id,
    params.kapsam.koordinator_id,
  ];
  const rows = await query<StajDetayRow>(db, LIST_STAJLAR_SQL, [
    ...filtre,
    params.limit,
    params.offset,
  ]);
  const sayim = await queryOne<{ toplam: number }>(db, COUNT_STAJLAR_SQL, filtre);
  return { rows, toplam: sayim?.toplam ?? 0 };
}
