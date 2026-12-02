// Öğrenci filtreleme ve özet veri erişimi: yalnızca sabit, parametreli SQL.
import { query, queryOne, type Queryable } from '../../db/query.js';
import { escapeLike } from '../../db/sql-helpers.js';

export interface OgrenciOzetRow {
  ogrenci_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  aktif_mi: boolean;
}

export interface OgrenciListeRow {
  ogrenci_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  koordinator_id: number;
  koordinator_ad: string;
  koordinator_soyad: string;
  // LEFT JOIN LATERAL: yetkinlik filtresi yoksa veya eşleşme yoksa hepsi null.
  yetkinlik_id: number | null;
  yetkinlik: string | null;
  seviye_id: number | null;
  seviye: string | null;
  onay_duzeyi_id: number | null;
  onay_duzeyi: string | null;
}

export interface OgrenciFiltreParams {
  limit: number;
  offset: number;
  koordinator_id?: number;
  yetkinlik_id?: number;
  min_seviye_id?: number;
  min_onay_duzeyi_id?: number;
  /** Ham arama metni; LIKE kaçışı burada yapılır. */
  ara?: string;
}

// Sayılan kayıt kuralı (sözlük 3.5, İK-47): firma onaylıysa sayılır (onay düzeyi 3); aksi halde
// firma reddetmemiş VE koordinatör reddetmemişse sayılır (koordinatör onaylı 2, beyan/bekliyor 1).
// Firma reddi, koordinatör onayını geçersiz kılar. CTE yalnızca istenen yetkinlikle sınırlıdır:
// yetkinlik verilmemişse ($3 NULL) hiç satır üretmez ve maliyeti sıfırdır.
const SAYILAN_CTE = `
  WITH sayilan AS (
      SELECT oy.ogrenci_id, oy.yetkinlik_id, oy.seviye_id,
             CASE WHEN oy.firma_durum       = 'onaylandi' THEN 3
                  WHEN oy.koordinator_durum = 'onaylandi' THEN 2
                  ELSE 1
             END AS onay_duzeyi_id
        FROM ogrenci_yetkinlik AS oy
       WHERE oy.yetkinlik_id = $3::smallint
         AND (    oy.firma_durum = 'onaylandi'
              OR (oy.firma_durum <> 'reddedildi' AND oy.koordinator_durum <> 'reddedildi'))
  )`;

// Liste ve sayım aynı FROM/WHERE bloğunu kullanır; "toplam" listeyle ayrışmaz.
// Parametreler: $1 koordinatör, $2 arama, $3 yetkinlik, $4 min seviye, $5 min onay düzeyi.
// LATERAL ... LIMIT 1: öğrencinin koşulu sağlayan en iyi kaydı (seviye, eşitlikte onay düzeyi
// en yüksek) öğrenci başına tek satırla gelir; böylece satır çoğalmaz ve sayfalama bozulmaz.
// Pasif hesaplı öğrenci listelenmez (k.aktif_mi).
// Ad/soyad araması iki collation ile denenir (pozisyon.repository.ts ile aynı gerekçe): varsayılan
// tr-TR 'İ/ı' eşlemesini, ICU kökü 'I/i' eşlemesini yapar; "Ismail" ile "İsmail" birbirini bulur.
// Öğrenci numarası rakamsaldır; collation farkı anlamsızdır.
// CASE'teki firma='onaylandi' + koordinatör='reddedildi' dalı geçerli bir kombinasyondur (şema
// engellemez, firma kararı bağımsızdır); firma onayı ağır bastığı için düzey 3 sayılır.
const OGRENCI_FROM_WHERE = `
    FROM ogrenci     AS o
    JOIN kullanici   AS k  ON k.kullanici_id    = o.kullanici_id
    JOIN koordinator AS ko ON ko.koordinator_id = o.koordinator_id
    LEFT JOIN LATERAL (
          SELECT sy.yetkinlik_id, y.ad AS yetkinlik,
                 sy.seviye_id, sv.ad AS seviye,
                 sy.onay_duzeyi_id, od.ad AS onay_duzeyi
            FROM sayilan     AS sy
            JOIN yetkinlik   AS y  ON y.yetkinlik_id    = sy.yetkinlik_id
            JOIN seviye      AS sv ON sv.seviye_id      = sy.seviye_id
            JOIN onay_duzeyi AS od ON od.onay_duzeyi_id = sy.onay_duzeyi_id
           WHERE sy.ogrenci_id     = o.ogrenci_id
             AND sy.seviye_id      >= COALESCE($4::smallint, 1)
             AND sy.onay_duzeyi_id >= COALESCE($5::smallint, 1)
           ORDER BY sy.seviye_id DESC, sy.onay_duzeyi_id DESC
           LIMIT 1
         ) AS e ON TRUE
   WHERE k.aktif_mi
     -- Kapsam koşulu zorunludur: NULL "hepsi" anlamına gelmez (koordinatör kimliği oturumdan).
     AND o.koordinator_id = $1::smallint
     AND ($3::smallint IS NULL OR e.yetkinlik_id IS NOT NULL)
     AND ($2::text IS NULL
          OR o.ad         ILIKE '%' || $2 || '%' ESCAPE '\\'
          OR o.ad         COLLATE "und-x-icu" ILIKE '%' || $2 || '%' ESCAPE '\\'
          OR o.soyad      ILIKE '%' || $2 || '%' ESCAPE '\\'
          OR o.soyad      COLLATE "und-x-icu" ILIKE '%' || $2 || '%' ESCAPE '\\'
          OR o.ogrenci_no ILIKE '%' || $2 || '%' ESCAPE '\\')`;

const LIST_OGRENCILER_SQL =
  SAYILAN_CTE +
  `
  SELECT o.ogrenci_id, o.ogrenci_no, o.ad, o.soyad, o.bolum, o.sinif,
         ko.koordinator_id, ko.ad AS koordinator_ad, ko.soyad AS koordinator_soyad,
         e.yetkinlik_id, e.yetkinlik, e.seviye_id, e.seviye, e.onay_duzeyi_id, e.onay_duzeyi` +
  OGRENCI_FROM_WHERE +
  `
   ORDER BY o.soyad, o.ad, o.ogrenci_id
   LIMIT $6 OFFSET $7`;

const COUNT_OGRENCILER_SQL =
  SAYILAN_CTE +
  `
  SELECT count(*)::int AS toplam` +
  OGRENCI_FROM_WHERE;

// Rapor/karşılaştırma ucu için öğrenci özeti. Kapsam aynı sorgudadır (varlık sızdırmama): öğrenci yalnızca
// kendini ($2), koordinatör yalnızca bağlı öğrencisini ($3) görür; NULL hiçbir satırla eşleşmez. Pasif hesap da döner (aktif_mi ile birlikte):
// pasif öğrenci için karşılaştırma yapılabilir, kararı servis verir. Kişisel alanlar
// (e-posta, kullanıcı adı, hakkımda, CV) bilerek seçilmez (NFR-09).
const FIND_OGRENCI_OZET_SQL = `
  SELECT o.ogrenci_id, o.ogrenci_no, o.ad, o.soyad, o.bolum, o.sinif, k.aktif_mi
    FROM ogrenci   AS o
    JOIN kullanici AS k ON k.kullanici_id = o.kullanici_id
   WHERE o.ogrenci_id = $1
     AND (o.ogrenci_id = $2 OR o.koordinator_id = $3)`;

export async function filtreleOgrenciler(
  db: Queryable,
  params: OgrenciFiltreParams,
): Promise<{ rows: OgrenciListeRow[]; toplam: number }> {
  const filtreler: unknown[] = [
    params.koordinator_id ?? null,
    params.ara === undefined ? null : escapeLike(params.ara),
    params.yetkinlik_id ?? null,
    params.min_seviye_id ?? null,
    params.min_onay_duzeyi_id ?? null,
  ];
  const rows = await query<OgrenciListeRow>(db, LIST_OGRENCILER_SQL, [
    ...filtreler,
    params.limit,
    params.offset,
  ]);
  const sayim = await queryOne<{ toplam: number }>(db, COUNT_OGRENCILER_SQL, filtreler);
  return { rows, toplam: sayim?.toplam ?? 0 };
}

export interface OgrenciOzetKapsami {
  ogrenci_id: number | null;
  koordinator_id: number | null;
}

export function findOgrenciOzetById(
  db: Queryable,
  id: number,
  kapsam: OgrenciOzetKapsami,
): Promise<OgrenciOzetRow | null> {
  return queryOne<OgrenciOzetRow>(db, FIND_OGRENCI_OZET_SQL, [
    id,
    kapsam.ogrenci_id,
    kapsam.koordinator_id,
  ]);
}
