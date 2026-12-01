// Pozisyon arama/detay veri erişimi: yalnızca sabit, parametreli SQL.
import { query, queryOne, type Queryable } from '../../db/query.js';
import { escapeLike } from '../../db/sql-helpers.js';

export interface PozisyonYetkinlikOzetRow {
  yetkinlik_id: number;
  ad: string;
  onem: 'zorunlu' | 'tercih';
}

// olusturma_tarihi: pool.ts TIMESTAMPTZ'yi zaten UTC ISO 8601 metnine çevirir.
export interface PozisyonListeRow {
  pozisyon_id: number;
  baslik: string;
  pozisyon_turu: 'staj' | 'giris_seviyesi';
  calisma_sekli: 'yerinde' | 'uzaktan' | 'hibrit';
  sehir: string | null;
  olusturma_tarihi: string;
  firma_id: number;
  firma_ad: string;
  sektor_id: number;
  sektor_ad: string;
  yetkinlikler: PozisyonYetkinlikOzetRow[];
}

export interface PozisyonBaslikRow {
  pozisyon_id: number;
  baslik: string;
  aciklama: string | null;
  pozisyon_turu: 'staj' | 'giris_seviyesi';
  calisma_sekli: 'yerinde' | 'uzaktan' | 'hibrit';
  sehir: string | null;
  olusturma_tarihi: string;
  firma_id: number;
  firma_ad: string;
  firma_sehir: string | null;
  web_sitesi: string | null;
  firma_aciklama: string | null;
  sektor_id: number;
  sektor_ad: string;
}

export interface PozisyonBeklentiRow {
  yetkinlik_id: number;
  yetkinlik: string;
  kategori: string;
  min_seviye_id: number;
  min_seviye: string;
  min_onay_duzeyi_id: number;
  min_onay_duzeyi: string;
  onem: 'zorunlu' | 'tercih';
}

export interface PozisyonAramaParams {
  limit: number;
  offset: number;
  sektor_id?: number;
  firma_id?: number;
  calisma_sekli?: string;
  pozisyon_turu?: string;
  sehir?: string;
  yetkinlik_id?: number;
  seviye_id?: number;
  /** Ham arama metni; LIKE kaçışı burada yapılır, servis kaçırmadan geçirir. */
  ara?: string;
}

// Aktif pozisyon tanımı (sözleşme 2.1): pozisyon aktif VE firmanın hesabı aktif.
// Aynı FROM bloğu liste ve sayım sorgusunda ortaktır; böylece "toplam" ile liste hiç ayrışmaz.
// firma ⋈ kullanici ⋈ sektor birer-bire/çoktan-bire bağlantıdır: satır çoğalması olmaz.
const POZISYON_FROM = `
    FROM pozisyon  AS p
    JOIN firma     AS f ON f.firma_id     = p.firma_id
    JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
    JOIN sektor    AS s ON s.sektor_id    = f.sektor_id`;

// Opsiyonel filtreler ($n::tip IS NULL OR koşul) desenindedir: SQL metni sabit kalır,
// verilmeyen filtre NULL gönderilir (NFR-02). Parametreler: $1 sektör, $2 firma,
// $3 çalışma şekli, $4 tür, $5 şehir, $6 yetkinlik, $7 seviye, $8 arama.
// Arama iki collation ile denenir (yetkinlik.repository.ts ile aynı gerekçe): varsayılan tr-TR
// 'İ/ı' eşlemesini, ICU kökü 'I/i' eşlemesini yapar; ilanlar Türkçe/İngilizce karışıktır.
// Seviye anlamı (AC-21.2): seçilen seviye ÖĞRENCİNİN seviyesidir; pozisyon yetkinliği en fazla
// bu seviyede bekliyorsa (min_seviye_id <= seviye) uygundur.
const POZISYON_FILTRE = `
   WHERE p.aktif_mi
     AND k.aktif_mi
     AND ($1::smallint IS NULL OR f.sektor_id     = $1)
     AND ($2::int      IS NULL OR p.firma_id      = $2)
     AND ($3::varchar  IS NULL OR p.calisma_sekli = $3)
     AND ($4::varchar  IS NULL OR p.pozisyon_turu = $4)
     AND ($5::varchar  IS NULL OR p.sehir         = $5)
     AND ($6::smallint IS NULL OR EXISTS (
              SELECT 1
                FROM pozisyon_yetkinlik AS fy
               WHERE fy.pozisyon_id  = p.pozisyon_id
                 AND fy.yetkinlik_id = $6
                 AND ($7::smallint IS NULL OR fy.min_seviye_id <= $7)))
     AND ($8::text IS NULL
          OR p.baslik ILIKE '%' || $8 || '%' ESCAPE '\\'
          OR p.baslik COLLATE "und-x-icu" ILIKE '%' || $8 || '%' ESCAPE '\\')`;

// N+1 yok: her pozisyonun beklentileri LATERAL + json_agg ile aynı sorguda gelir.
// Sıralama: önce zorunlu, sonra tercih; her grupta yetkinlik adı.
const LIST_POZISYONLAR_SQL =
  `
  SELECT p.pozisyon_id, p.baslik, p.pozisyon_turu, p.calisma_sekli, p.sehir, p.olusturma_tarihi,
         f.firma_id, f.ad AS firma_ad,
         s.sektor_id, s.ad AS sektor_ad,
         COALESCE(e.yetkinlikler, '[]'::json) AS yetkinlikler` +
  POZISYON_FROM +
  `
    LEFT JOIN LATERAL (
          SELECT json_agg(json_build_object('yetkinlik_id', y.yetkinlik_id, 'ad', y.ad, 'onem', py.onem)
                          ORDER BY CASE py.onem WHEN 'zorunlu' THEN 0 ELSE 1 END, y.ad) AS yetkinlikler
            FROM pozisyon_yetkinlik AS py
            JOIN yetkinlik          AS y ON y.yetkinlik_id = py.yetkinlik_id
           WHERE py.pozisyon_id = p.pozisyon_id
         ) AS e ON TRUE` +
  POZISYON_FILTRE +
  `
   ORDER BY p.olusturma_tarihi DESC, p.pozisyon_id DESC
   LIMIT $9 OFFSET $10`;

const COUNT_POZISYONLAR_SQL =
  `
  SELECT count(*)::int AS toplam` +
  POZISYON_FROM +
  POZISYON_FILTRE;

// Şehir listesi: yalnızca aktif pozisyonlarda geçen, boş olmayan şehirler.
const LIST_SEHIRLER_SQL = `
  SELECT DISTINCT p.sehir
    FROM pozisyon  AS p
    JOIN firma     AS f ON f.firma_id     = p.firma_id
    JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
   WHERE p.aktif_mi
     AND k.aktif_mi
     AND p.sehir IS NOT NULL
     AND btrim(p.sehir) <> ''
   ORDER BY p.sehir ASC`;

// Pasif pozisyon veya pasif firma hesabı hiç satır döndürmez: servis bunu 404'e çevirir (AC-30.2).
const FIND_POZISYON_BASLIK_SQL =
  `
  SELECT p.pozisyon_id, p.baslik, p.aciklama, p.pozisyon_turu, p.calisma_sekli, p.sehir, p.olusturma_tarihi,
         f.firma_id, f.ad AS firma_ad, f.sehir AS firma_sehir, f.web_sitesi, f.aciklama AS firma_aciklama,
         s.sektor_id, s.ad AS sektor_ad` +
  POZISYON_FROM +
  `
   WHERE p.pozisyon_id = $1
     AND p.aktif_mi
     AND k.aktif_mi`;

const LIST_BEKLENTILER_SQL = `
  SELECT y.yetkinlik_id, y.ad AS yetkinlik, yk.ad AS kategori,
         sv.seviye_id AS min_seviye_id, sv.ad AS min_seviye,
         od.onay_duzeyi_id AS min_onay_duzeyi_id, od.ad AS min_onay_duzeyi,
         py.onem
    FROM pozisyon_yetkinlik AS py
    JOIN yetkinlik          AS y  ON y.yetkinlik_id    = py.yetkinlik_id
    JOIN yetkinlik_kategori AS yk ON yk.kategori_id    = y.kategori_id
    JOIN seviye             AS sv ON sv.seviye_id      = py.min_seviye_id
    JOIN onay_duzeyi        AS od ON od.onay_duzeyi_id = py.min_onay_duzeyi_id
   WHERE py.pozisyon_id = $1
   ORDER BY CASE py.onem WHEN 'zorunlu' THEN 0 ELSE 1 END, y.ad`;

export async function aramaPozisyonlar(
  db: Queryable,
  params: PozisyonAramaParams,
): Promise<{ rows: PozisyonListeRow[]; toplam: number }> {
  // Filtre parametreleri liste ve sayımda aynı sırada; limit/offset yalnızca listeye eklenir.
  const filtreler: unknown[] = [
    params.sektor_id ?? null,
    params.firma_id ?? null,
    params.calisma_sekli ?? null,
    params.pozisyon_turu ?? null,
    params.sehir ?? null,
    params.yetkinlik_id ?? null,
    params.seviye_id ?? null,
    params.ara === undefined ? null : escapeLike(params.ara),
  ];
  const rows = await query<PozisyonListeRow>(db, LIST_POZISYONLAR_SQL, [
    ...filtreler,
    params.limit,
    params.offset,
  ]);
  const sayim = await queryOne<{ toplam: number }>(db, COUNT_POZISYONLAR_SQL, filtreler);
  return { rows, toplam: sayim?.toplam ?? 0 };
}

export async function listSehirler(db: Queryable): Promise<string[]> {
  const satirlar = await query<{ sehir: string }>(db, LIST_SEHIRLER_SQL);
  return satirlar.map((satir) => satir.sehir);
}

export function findPozisyonBaslik(db: Queryable, id: number): Promise<PozisyonBaslikRow | null> {
  return queryOne<PozisyonBaslikRow>(db, FIND_POZISYON_BASLIK_SQL, [id]);
}

export function listPozisyonBeklentileri(
  db: Queryable,
  pozisyonId: number,
): Promise<PozisyonBeklentiRow[]> {
  return query<PozisyonBeklentiRow>(db, LIST_BEKLENTILER_SQL, [pozisyonId]);
}
