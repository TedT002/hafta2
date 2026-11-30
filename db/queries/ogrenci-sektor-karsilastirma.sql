-- =============================================================================
-- Öğrenci–sektör karşılaştırması
-- Gereksinim : FR-30, İK-43 (veri sözlüğü Bölüm 3.5 – 3.6)
-- Parametre  : $1  ogrenci_id (INTEGER), $2  sektor_id (SMALLINT)
-- Çıktı      : yetkinlik_id (smallint), yetkinlik (text),
--              pozisyon_orani (float8), beklenen_seviye (text),
--              ogrenci_seviyesi (text), onay_duzeyi (text), sonuc (text)
--              pozisyon_orani yüzde, en fazla bir ondalık basamak; ::float8 döner (JSON'da 70.0 → 70;
--              bir ondalık gösterim istemcinin işi: toFixed(1))
--              (node-postgres numeric'i string verdiği için).
--              sonuc ∈ { 'Karşılanıyor', 'Seviye yetersiz', 'Eksik' }
--              Eksik satırlarda ogrenci_seviyesi ve onay_duzeyi NULL'dır.
-- Kurallar   :
--   Sektör beklentisi sektor-beklentisi.sql ile aynı biçimde hesaplanır
--   (İK-41, İK-42). Kural değişirse iki dosya birlikte güncellenmelidir.
--   İK-43  Onay düzeyi şartı aranmaz; öğrencinin yalnızca SAYILAN kayıtları
--          kullanılır (Bölüm 3.5). Sayılmayanlar: firmanın reddettiği kayıt
--          (koordinatör onaylı olsa bile, İK-47) ve firma onayı olmayan,
--          koordinatörün reddettiği kayıt. Yetkinlikteki en yüksek sayılan
--          kaydın seviyesi karşılaştırılır; onay düzeyi bilgi olarak verilir.
--   İK-44  Sektörde aktif pozisyon yoksa sonuç boştur. Boş sonuç, aktif
--          pozisyon olup %30 eşiğini geçen yetkinlik olmaması durumunda da
--          oluşur; boş sonuçta uygulama sektor-aktif-pozisyon-sayisi.sql ile
--          ayrım yapar; 0 → AC-27.4 mesajı.
-- Sıralama   : pozisyon oranı azalan, eşitlikte yetkinlik adı.
-- Örnek      : await pool.query(sql, [ogrenciId, sektorId]);
-- =============================================================================

WITH aktif_pozisyon AS (
    SELECT p.pozisyon_id
      FROM pozisyon  AS p
      JOIN firma     AS f ON f.firma_id     = p.firma_id
      JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
     WHERE p.aktif_mi
       AND k.aktif_mi
       AND f.sektor_id = $2::smallint
),
toplam AS (
    SELECT count(*) AS pozisyon_sayisi
      FROM aktif_pozisyon
),
talep AS (
    SELECT py.yetkinlik_id, py.min_seviye_id
      FROM aktif_pozisyon     AS ap
      JOIN pozisyon_yetkinlik AS py ON py.pozisyon_id = ap.pozisyon_id
),
yetkinlik_sayim AS (
    SELECT tl.yetkinlik_id,
           count(*) AS pozisyon_sayisi
      FROM talep AS tl
     GROUP BY tl.yetkinlik_id
    HAVING 10 * count(*) >= 3 * (SELECT pozisyon_sayisi FROM toplam)
),
seviye_sira AS (
    SELECT tl.yetkinlik_id,
           tl.min_seviye_id,
           ROW_NUMBER() OVER (PARTITION BY tl.yetkinlik_id
                              ORDER BY count(*) DESC, tl.min_seviye_id ASC) AS sira
      FROM talep AS tl
     GROUP BY tl.yetkinlik_id, tl.min_seviye_id
),
beklenti AS (
    SELECT ys.yetkinlik_id,
           ys.pozisyon_sayisi,
           ss.min_seviye_id AS beklenen_seviye_id
      FROM yetkinlik_sayim AS ys
      JOIN seviye_sira     AS ss ON ss.yetkinlik_id = ys.yetkinlik_id AND ss.sira = 1
),
-- Bölüm 3.5: kaydın onay düzeyi; sayılmayan kayıtlar WHERE ile elenir.
-- DISTINCT ON: her yetkinlikte en yüksek seviyeli sayılan kayıt. Aynı
-- seviye iki kez eklenemediği için (İK-03) seçim tektir.
ogrenci_en_yuksek AS (
    SELECT DISTINCT ON (oy.yetkinlik_id)
           oy.yetkinlik_id,
           oy.seviye_id,
           CASE
               WHEN oy.firma_durum       = 'onaylandi' THEN 3   -- Firma onaylı
               WHEN oy.koordinator_durum = 'onaylandi' THEN 2   -- Koordinatör onaylı
               ELSE 1                                           -- Beyan
           END AS onay_duzeyi_id
      FROM ogrenci_yetkinlik AS oy
     WHERE oy.ogrenci_id = $1::integer
       AND (    oy.firma_durum = 'onaylandi'
            OR (oy.firma_durum <> 'reddedildi' AND oy.koordinator_durum <> 'reddedildi'))
     ORDER BY oy.yetkinlik_id, oy.seviye_id DESC
)
SELECT y.yetkinlik_id,
       y.ad                                                          AS yetkinlik,
       round(100.0 * b.pozisyon_sayisi / t.pozisyon_sayisi, 1)::float8 AS pozisyon_orani,
       bs.ad                                                         AS beklenen_seviye,
       os.ad                                                         AS ogrenci_seviyesi,
       od.ad                                                         AS onay_duzeyi,
       CASE
           WHEN oe.yetkinlik_id IS NULL               THEN 'Eksik'
           WHEN oe.seviye_id >= b.beklenen_seviye_id  THEN 'Karşılanıyor'
           ELSE                                            'Seviye yetersiz'
       END                                                           AS sonuc
  FROM beklenti               AS b
  JOIN yetkinlik              AS y  ON y.yetkinlik_id    = b.yetkinlik_id
  JOIN seviye                 AS bs ON bs.seviye_id      = b.beklenen_seviye_id
  LEFT JOIN ogrenci_en_yuksek AS oe ON oe.yetkinlik_id   = b.yetkinlik_id
  LEFT JOIN seviye            AS os ON os.seviye_id      = oe.seviye_id
  LEFT JOIN onay_duzeyi       AS od ON od.onay_duzeyi_id = oe.onay_duzeyi_id
 CROSS JOIN toplam            AS t
 ORDER BY b.pozisyon_sayisi DESC, y.ad;
