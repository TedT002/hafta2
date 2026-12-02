// Başvuru veri erişimi: yalnızca sabit SQL + parametre (sözleşme 3.3). İş kuralı ve
// transaction sınırı servis katmanındadır; buradaki fonksiyonlar verilen `db` ile çalışır.
import { query, queryOne, type Queryable } from '../../db/query.js';
import type { OkumaKapsami } from '../yetki/kapsam.js';

export type BasvuruDurum = 'beklemede' | 'kabul' | 'ret' | 'geri_cekildi' | 'kapandi';
export type StajDurum = 'planlandi' | 'devam_ediyor' | 'tamamlandi' | 'iptal';

export interface BasvuruKilitRow {
  basvuru_id: number;
  durum: BasvuruDurum;
  // Sahiplik karşılaştırması için (kilit sonrası): başvuran öğrenci ve pozisyonun firması.
  ogrenci_id: number;
  firma_id: number;
}

// Rol bazlı okuma kapsamı: yetki/kapsam.ts (docs/api/kimlik-ve-yetki-api.md 6.5).
export type BasvuruKapsami = OkumaKapsami;

export interface PozisyonKilitRow {
  pozisyon_id: number;
  pozisyon_aktif_mi: boolean;
  firma_aktif_mi: boolean;
}

/** Düz satır; BasvuruDTO'daki iç içe nesneleri servis oluşturur. TIMESTAMPTZ pool tarafından ISO metne çevrilir. */
export interface BasvuruRow {
  basvuru_id: number;
  durum: BasvuruDurum;
  basvuru_tarihi: string;
  karar_tarihi: string | null;
  karar_aciklama: string | null;
  ogrenci_id: number;
  ogrenci_ad: string;
  ogrenci_soyad: string;
  ogrenci_no: string;
  pozisyon_id: number;
  pozisyon_baslik: string;
  firma_id: number;
  firma_ad: string;
  staj_id: number | null;
  staj_durum: StajDurum | null;
}

export interface ListBasvurularParams {
  kapsam: BasvuruKapsami;
  limit: number;
  offset: number;
  ogrenci_id?: number;
  pozisyon_id?: number;
  firma_id?: number;
  durum?: BasvuruDurum;
}

// Öğrenci, pozisyon ve firma başvuruda tekrar tutulmaz (3NF); zincir üzerinden okunur.
// Tüm FK'lar NOT NULL olduğundan INNER JOIN satır kaybettirmez; staj 0..1 olduğu için
// LEFT JOIN (uq_staj_basvuru) satırı çoğaltmaz. Tek sorgu: N+1 yoktur.
const BASVURU_SELECT = `
  SELECT b.basvuru_id,
         b.durum,
         b.basvuru_tarihi,
         b.karar_tarihi,
         b.karar_aciklama,
         o.ogrenci_id,
         o.ad         AS ogrenci_ad,
         o.soyad      AS ogrenci_soyad,
         o.ogrenci_no,
         p.pozisyon_id,
         p.baslik     AS pozisyon_baslik,
         f.firma_id,
         f.ad         AS firma_ad,
         s.staj_id,
         s.durum      AS staj_durum
    FROM basvuru  AS b
    JOIN ogrenci  AS o ON o.ogrenci_id  = b.ogrenci_id
    JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id
    JOIN firma    AS f ON f.firma_id    = p.firma_id
    LEFT JOIN staj AS s ON s.basvuru_id = b.basvuru_id`;

// Kapsam koşulu varlık sorgusunun AYNI ifadesindedir: "yok" ile "kapsam dışı" aynı boş sonucu verir
// (tek tip 404, varlık sızdırmama). $2 öğrenci, $3 firma, $4 koordinatör.
const FIND_BASVURU_SQL =
  BASVURU_SELECT +
  `
   WHERE b.basvuru_id = $1
     AND (o.ogrenci_id = $2 OR p.firma_id = $3 OR o.koordinator_id = $4)`;

// Filtreler $1..$4, kapsam $5..$7; liste sorgusunda limit/offset sondadır ($8/$9). Metin sabittir:
// verilmeyen filtre NULL gönderilir ve "IS NULL OR" dalı ile devre dışı kalır. Kapsam AND ile
// kesiştirilir: kapsam dışı kimlikle filtrelenen liste boş döner.
const BASVURU_FILTRE = `
   WHERE ($1::int     IS NULL OR b.ogrenci_id  = $1)
     AND ($2::int     IS NULL OR b.pozisyon_id = $2)
     AND ($3::int     IS NULL OR p.firma_id    = $3)
     AND ($4::varchar IS NULL OR b.durum       = $4)
     AND (o.ogrenci_id = $5 OR p.firma_id = $6 OR o.koordinator_id = $7)`;
// basvuru_id DESC: en yeni önce; birincil anahtar olduğu için sıralama belirlenimcidir.
const LIST_BASVURULAR_SQL =
  BASVURU_SELECT +
  BASVURU_FILTRE +
  `
   ORDER BY b.basvuru_id DESC
   LIMIT $8 OFFSET $9`;

const COUNT_BASVURULAR_SQL =
  `
  SELECT count(*)::int AS toplam
    FROM basvuru  AS b
    JOIN ogrenci  AS o ON o.ogrenci_id  = b.ogrenci_id
    JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id` + BASVURU_FILTRE;

// FOR SHARE OF p: başvuru commit edilene kadar pozisyon pasifleştirilemez; firma/pozisyon
// pasifleştirmenin UPDATE'i bu kilidi bekler ve sonrasında toplu ret (İK-48) bu başvuruyu da
// görür. Firma hesabının aktifliği kilitsiz okunur: pasifleştirme önce kullanıcıyı sonra
// pozisyonu günceller, bu yüzden ikinci kilit (kullanıcı) alınsaydı ters sıra → deadlock riski olurdu.
const LOCK_POZISYON_SQL = `
  SELECT p.pozisyon_id,
         p.aktif_mi AS pozisyon_aktif_mi,
         k.aktif_mi AS firma_aktif_mi
    FROM pozisyon  AS p
    JOIN firma     AS f ON f.firma_id     = p.firma_id
    JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
   WHERE p.pozisyon_id = $1
     FOR SHARE OF p`;

const INSERT_BASVURU_SQL = `
  INSERT INTO basvuru (ogrenci_id, pozisyon_id)
  VALUES ($1, $2)
  RETURNING basvuru_id`;

// FOR UPDATE: firma kabulü (POST /stajlar) aynı satırı kilitler; geri çekme/ret ile kabul
// eşzamanlı gelirse ikincisi birincinin sonucunu görür.
// FOR UPDATE OF b: yalnızca başvuru satırı kilitlenir; pozisyon (firma_id için) yalnızca okunur.
const LOCK_BASVURU_SQL = `
  SELECT b.basvuru_id,
         b.durum,
         b.ogrenci_id,
         p.firma_id
    FROM basvuru  AS b
    JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id
   WHERE b.basvuru_id = $1
     FOR UPDATE OF b`;

// karar_tarihi/karar_aciklama dokunulmaz: ck_basvuru_karar_tarihi geri_cekildi iken karar_tarihi NULL ister.
const GERI_CEK_SQL = `
  UPDATE basvuru
     SET durum = 'geri_cekildi'
   WHERE basvuru_id = $1`;

const REDDET_SQL = `
  UPDATE basvuru
     SET durum          = 'ret',
         karar_tarihi   = now(),
         karar_aciklama = $2
   WHERE basvuru_id = $1`;

export function findBasvuru(
  db: Queryable,
  id: number,
  kapsam: BasvuruKapsami,
): Promise<BasvuruRow | null> {
  return queryOne<BasvuruRow>(db, FIND_BASVURU_SQL, [
    id,
    kapsam.ogrenci_id,
    kapsam.firma_id,
    kapsam.koordinator_id,
  ]);
}

export async function listBasvurular(
  db: Queryable,
  params: ListBasvurularParams,
): Promise<{ rows: BasvuruRow[]; toplam: number }> {
  const filtre = [
    params.ogrenci_id ?? null,
    params.pozisyon_id ?? null,
    params.firma_id ?? null,
    params.durum ?? null,
    params.kapsam.ogrenci_id,
    params.kapsam.firma_id,
    params.kapsam.koordinator_id,
  ];
  const rows = await query<BasvuruRow>(db, LIST_BASVURULAR_SQL, [
    ...filtre,
    params.limit,
    params.offset,
  ]);
  const sayim = await queryOne<{ toplam: number }>(db, COUNT_BASVURULAR_SQL, filtre);
  return { rows, toplam: sayim?.toplam ?? 0 };
}

export function lockPozisyon(db: Queryable, pozisyon_id: number): Promise<PozisyonKilitRow | null> {
  return queryOne<PozisyonKilitRow>(db, LOCK_POZISYON_SQL, [pozisyon_id]);
}

export async function insertBasvuru(
  db: Queryable,
  ogrenci_id: number,
  pozisyon_id: number,
): Promise<number> {
  const satir = await queryOne<{ basvuru_id: number }>(db, INSERT_BASVURU_SQL, [
    ogrenci_id,
    pozisyon_id,
  ]);
  // RETURNING'li INSERT ya satır döner ya hata fırlatır.
  if (satir === null) {
    throw new Error('insertBasvuru: INSERT satır döndürmedi');
  }
  return satir.basvuru_id;
}

export function lockBasvuru(db: Queryable, basvuru_id: number): Promise<BasvuruKilitRow | null> {
  return queryOne<BasvuruKilitRow>(db, LOCK_BASVURU_SQL, [basvuru_id]);
}

export async function geriCekBasvuru(db: Queryable, basvuru_id: number): Promise<void> {
  await query(db, GERI_CEK_SQL, [basvuru_id]);
}

export async function reddetBasvuru(
  db: Queryable,
  basvuru_id: number,
  karar_aciklama: string,
): Promise<void> {
  await query(db, REDDET_SQL, [basvuru_id, karar_aciklama]);
}
