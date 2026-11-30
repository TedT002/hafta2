-- =============================================================================
-- En çok talep edilen yetkinlikler raporu
-- Gereksinim : FR-27 (koordinatör raporu), İK-41 (yalnızca aktif pozisyonlar)
-- Parametre  : $1  sektor_id (SMALLINT). NULL ise tüm sektörler.
-- Gereksinim : AC-23.3 (en sık istenen minimum seviye de gösterilir)
-- Çıktı      : yetkinlik_id (smallint), yetkinlik (text), kategori (text),
--              pozisyon_sayisi (int), oran (float8),
--              en_sik_min_seviye_id (smallint), en_sik_min_seviye (text)
--              oran = pozisyon_sayisi / kapsamdaki aktif pozisyon sayısı,
--              yüzde olarak, en fazla bir ondalık basamak (float8; 70.0 JSON'da 70 gelir,
--              bir ondalık gösterim istemcinin işidir: toFixed(1)).
--              Sayımlar ::int, oran ::float8 döner; node-postgres bigint ve
--              numeric'i string verdiği için JS'te sayı olarak okunsun diye.
--              en_sik_min_seviye: o yetkinliği isteyen pozisyonlardaki minimum
--              seviyelerin en sık görülenidir; eşitlikte DÜŞÜK seviye (İK-42
--              ile aynı kural, mode() kullanılmaz).
-- Sıralama   : pozisyon_sayisi azalan, eşitlikte yetkinlik adı.
-- Kapsam     : Pozisyon aktif VE firmanın hesabı aktif olmalıdır. Firma
--              pasifleşince pozisyonları da kapanır (İK-49); hesap kontrolü
--              bu kurala uymayan veriye karşı ikinci güvencedir.
--              Zorunlu ve tercih edilen yetkinlikler birlikte sayılır.
--              Kapsamda aktif pozisyon yoksa sonuç boştur.
-- Örnek      : node-postgres
--                await pool.query(sql, [null]);  // tüm sektörler
--                await pool.query(sql, [3]);     // tek sektör
-- =============================================================================

WITH aktif_pozisyon AS (
    SELECT p.pozisyon_id
      FROM pozisyon  AS p
      JOIN firma     AS f ON f.firma_id     = p.firma_id
      JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
     WHERE p.aktif_mi
       AND k.aktif_mi
       AND ($1::smallint IS NULL OR f.sektor_id = $1::smallint)
),
toplam AS (
    SELECT count(*) AS pozisyon_sayisi
      FROM aktif_pozisyon
),
-- İK-42 kuralı: seviye bazında sayım; en sık olan 1. sırada, eşitlikte düşük
-- seviye. Sayım ve sıralama kapsam (aktif_pozisyon) üzerinden yapılır.
seviye_sira AS (
    SELECT py.yetkinlik_id,
           py.min_seviye_id,
           ROW_NUMBER() OVER (PARTITION BY py.yetkinlik_id
                              ORDER BY count(*) DESC, py.min_seviye_id ASC) AS sira
      FROM aktif_pozisyon     AS ap
      JOIN pozisyon_yetkinlik AS py ON py.pozisyon_id = ap.pozisyon_id
     GROUP BY py.yetkinlik_id, py.min_seviye_id
)
SELECT y.yetkinlik_id,
       y.ad                                                      AS yetkinlik,
       yk.ad                                                     AS kategori,
       count(*)::int                                             AS pozisyon_sayisi,
       round(100.0 * count(*) / max(t.pozisyon_sayisi), 1)::float8 AS oran,
       max(ss.min_seviye_id)                                     AS en_sik_min_seviye_id,
       max(s.ad)                                                 AS en_sik_min_seviye
  FROM aktif_pozisyon     AS ap
  JOIN pozisyon_yetkinlik AS py ON py.pozisyon_id  = ap.pozisyon_id
  JOIN yetkinlik          AS y  ON y.yetkinlik_id  = py.yetkinlik_id
  JOIN yetkinlik_kategori AS yk ON yk.kategori_id  = y.kategori_id
  -- sira = 1 yetkinlik başına tek satır; max() yalnızca GROUP BY'ı sağlar
  JOIN seviye_sira        AS ss ON ss.yetkinlik_id = y.yetkinlik_id AND ss.sira = 1
  JOIN seviye             AS s  ON s.seviye_id     = ss.min_seviye_id
 CROSS JOIN toplam        AS t
 GROUP BY y.yetkinlik_id, y.ad, yk.ad
 ORDER BY pozisyon_sayisi DESC, y.ad;
