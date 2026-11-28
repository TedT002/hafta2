-- =============================================================================
-- En çok talep edilen yetkinlikler raporu
-- Gereksinim : FR-27 (koordinatör raporu), İK-41 (yalnızca aktif pozisyonlar)
-- Parametre  : $1  sektor_id (SMALLINT). NULL ise tüm sektörler.
-- Çıktı      : yetkinlik_id, yetkinlik, kategori, pozisyon_sayisi, oran
--              oran = pozisyon_sayisi / kapsamdaki aktif pozisyon sayısı,
--              yüzde olarak, bir ondalık basamak (ör. 70.0).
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
)
SELECT y.yetkinlik_id,
       y.ad                                                      AS yetkinlik,
       yk.ad                                                     AS kategori,
       count(*)                                                  AS pozisyon_sayisi,
       round(100.0 * count(*) / max(t.pozisyon_sayisi), 1)       AS oran
  FROM aktif_pozisyon     AS ap
  JOIN pozisyon_yetkinlik AS py ON py.pozisyon_id  = ap.pozisyon_id
  JOIN yetkinlik          AS y  ON y.yetkinlik_id  = py.yetkinlik_id
  JOIN yetkinlik_kategori AS yk ON yk.kategori_id  = y.kategori_id
 CROSS JOIN toplam        AS t
 GROUP BY y.yetkinlik_id, y.ad, yk.ad
 ORDER BY pozisyon_sayisi DESC, y.ad;
