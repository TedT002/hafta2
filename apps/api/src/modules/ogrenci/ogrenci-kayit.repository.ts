// Öğrenci kaydı veri erişimi: yalnızca sabit SQL + parametre (sözleşme 3.3).
// Transaction sınırı ve kilit sırası servis katmanındadır; buradaki fonksiyonlar verilen `db` ile çalışır.
import { query, queryOne, type Queryable } from '../../db/query.js';

export interface InsertOgrenciKullaniciParams {
  kullanici_adi: string;
  eposta: string;
  sifre_hash: string;
}

export interface InsertOgrenciParams {
  kullanici_id: number;
  koordinator_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
}

export interface OgrenciKayitRow {
  ogrenci_id: number;
  kullanici_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  koordinator_id: number;
  koordinator_ad: string;
  koordinator_soyad: string;
}

// rol sabittir ('ogrenci'): kayıt formunda rol seçimi yoktur (FR-04). Değer istekten alınmaz.
const INSERT_KULLANICI_SQL = `
  INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol, aktif_mi, sifre_degistirilmeli)
  VALUES ($1, $2, $3, 'ogrenci', TRUE, FALSE)
  RETURNING kullanici_id`;

// İK-33 kilidi: aktif koordinatör satırları ARTAN koordinator_id sırasıyla FOR UPDATE.
// Sıra sabit olduğu için eşzamanlı kayıtlar birbirini aynı sırada bekler (deadlock yok); kilidi
// alan işlem sayımı yeni bir ifadeyle yapar ve önceki kaydın eklediği öğrenciyi görür.
// FOR NO KEY UPDATE OF c: yalnızca koordinatör satırı kilitlenir; kullanici satırlarına dokunulmaz.
const KILITLE_AKTIF_KOORDINATORLER_SQL = `
  SELECT c.koordinator_id
    FROM koordinator AS c
    JOIN kullanici   AS k ON k.kullanici_id = c.kullanici_id
   WHERE k.aktif_mi
   ORDER BY c.koordinator_id ASC
     FOR NO KEY UPDATE OF c`;

// En az AKTİF öğrencisi olan aktif koordinatör; eşitlikte en küçük koordinator_id (en önce oluşturulan,
// veri sözlüğü İK-33). Pasif öğrenci sayılmaz; öğrencisi olmayan koordinatör 0 ile öne geçer (AC-34.3).
// İç içe JOIN: yalnızca hesabı aktif öğrenciler LEFT JOIN'e girer, böylece pasif öğrenci sayıyı şişirmez
// ve öğrencisiz koordinatör satırı da kaybolmaz.
const EN_AZ_OGRENCILI_KOORDINATOR_SQL = `
  SELECT c.koordinator_id,
         count(o.ogrenci_id)::int AS aktif_ogrenci
    FROM koordinator AS c
    JOIN kullanici   AS ck ON ck.kullanici_id = c.kullanici_id AND ck.aktif_mi
    LEFT JOIN (ogrenci AS o
               JOIN kullanici AS ok ON ok.kullanici_id = o.kullanici_id AND ok.aktif_mi)
           ON o.koordinator_id = c.koordinator_id
   GROUP BY c.koordinator_id
   ORDER BY aktif_ogrenci ASC, c.koordinator_id ASC
   LIMIT 1`;

const INSERT_OGRENCI_SQL = `
  INSERT INTO ogrenci (kullanici_id, koordinator_id, ogrenci_no, ad, soyad, bolum, sinif)
  VALUES ($1, $2, $3, $4, $5, $6, $7)
  RETURNING ogrenci_id`;

// sifre_hash, kullanici_adi ve eposta bilinçli olarak seçilmez (NFR-09).
const FIND_OGRENCI_KAYIT_SQL = `
  SELECT o.ogrenci_id,
         o.kullanici_id,
         o.ogrenci_no,
         o.ad,
         o.soyad,
         o.bolum,
         o.sinif,
         c.koordinator_id,
         c.ad    AS koordinator_ad,
         c.soyad AS koordinator_soyad
    FROM ogrenci     AS o
    JOIN koordinator AS c ON c.koordinator_id = o.koordinator_id
   WHERE o.ogrenci_id = $1`;

export async function insertOgrenciKullanici(
  db: Queryable,
  params: InsertOgrenciKullaniciParams,
): Promise<number> {
  const satir = await queryOne<{ kullanici_id: number }>(db, INSERT_KULLANICI_SQL, [
    params.kullanici_adi,
    params.eposta,
    params.sifre_hash,
  ]);
  if (satir === null) {
    throw new Error('insertOgrenciKullanici: INSERT satır döndürmedi');
  }
  return satir.kullanici_id;
}

/** Aktif koordinatör satırlarını kilitler; dönen sayı 0 ise aktif koordinatör yoktur. */
export async function kilitleAktifKoordinatorler(db: Queryable): Promise<number> {
  const satirlar = await query<{ koordinator_id: number }>(db, KILITLE_AKTIF_KOORDINATORLER_SQL);
  return satirlar.length;
}

export async function enAzOgrencililKoordinator(db: Queryable): Promise<number | null> {
  const satir = await queryOne<{ koordinator_id: number }>(db, EN_AZ_OGRENCILI_KOORDINATOR_SQL);
  return satir === null ? null : satir.koordinator_id;
}

export async function insertOgrenci(db: Queryable, params: InsertOgrenciParams): Promise<number> {
  const satir = await queryOne<{ ogrenci_id: number }>(db, INSERT_OGRENCI_SQL, [
    params.kullanici_id,
    params.koordinator_id,
    params.ogrenci_no,
    params.ad,
    params.soyad,
    params.bolum,
    params.sinif,
  ]);
  if (satir === null) {
    throw new Error('insertOgrenci: INSERT satır döndürmedi');
  }
  return satir.ogrenci_id;
}

export function findOgrenciKayit(
  db: Queryable,
  ogrenci_id: number,
): Promise<OgrenciKayitRow | null> {
  return queryOne<OgrenciKayitRow>(db, FIND_OGRENCI_KAYIT_SQL, [ogrenci_id]);
}
