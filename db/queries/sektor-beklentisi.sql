-- =============================================================================
-- Sektör beklentisi
-- Gereksinim : İK-41, İK-42, İK-44 (veri sözlüğü Bölüm 3.6)
-- Parametre  : $1  sektor_id (SMALLINT, zorunlu)
-- Çıktı      : yetkinlik_id (smallint), yetkinlik (text), pozisyon_sayisi (int),
--              pozisyon_orani (float8), beklenen_seviye_id (smallint),
--              beklenen_seviye (text)
--              pozisyon_orani yüzde olarak, en fazla bir ondalık basamaktır (float8; 30.0 JSON'da 30 gelir,
--              bir ondalık gösterim istemcinin işidir: toFixed(1)).
--              Sayım ::int, oran ::float8 döner (node-postgres bigint/numeric
--              değerleri string verir; JS'te sayı olarak okunsun diye).
-- Kurallar   :
--   İK-41  Yetkinlik, sektördeki aktif pozisyonların en az %30'unda geçiyorsa
--          beklenen yetkinliktir (zorunlu/tercih fark etmez). Karşılaştırma
--          tam sayılarla yapılır (10 × sayı ≥ 3 × toplam); ondalık yuvarlama
--          eşikteki yetkinliği yanlışlıkla dışarıda bırakamaz.
--   İK-42  Beklenen seviye, o yetkinliği isteyen pozisyonlardaki minimum
--          seviyelerin en sık görülenidir; eşitlikte düşük olan seçilir.
--          mode() eşitlikte hangi değeri seçeceğini garanti etmediği için
--          kullanılmaz; sayım + ROW_NUMBER sıralamasıyla açıkça uygulanır.
--   İK-44  Sektörde aktif pozisyon yoksa sonuç boştur; bilgi mesajını
--          uygulama katmanı gösterir. Boş sonuç iki durumdan birini ifade
--          eder: (a) aktif pozisyon yok, (b) aktif pozisyon var ama %30
--          eşiğini geçen yetkinlik yok. Boş sonuçta uygulama
--          sektor-aktif-pozisyon-sayisi.sql ile ayrım yapar; 0 → AC-27.4
--          mesajı.
--   Pozisyon aktif VE firmanın hesabı aktif olmalıdır (İK-41, İK-49).
-- Sıralama   : pozisyon_sayisi azalan, eşitlikte yetkinlik adı.
-- Örnek      : await pool.query(sql, [sektorId]);
-- =============================================================================

WITH aktif_pozisyon AS (
    SELECT p.pozisyon_id
      FROM pozisyon  AS p
      JOIN firma     AS f ON f.firma_id     = p.firma_id
      JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
     WHERE p.aktif_mi
       AND k.aktif_mi
       AND f.sektor_id = $1::smallint
),
toplam AS (
    SELECT count(*) AS pozisyon_sayisi
      FROM aktif_pozisyon
),
-- Sektördeki her (pozisyon, yetkinlik) talebi ve istenen minimum seviye
talep AS (
    SELECT py.yetkinlik_id, py.min_seviye_id
      FROM aktif_pozisyon     AS ap
      JOIN pozisyon_yetkinlik AS py ON py.pozisyon_id = ap.pozisyon_id
),
-- İK-41: yetkinliğin geçtiği pozisyon sayısı ve %30 eşiği
yetkinlik_sayim AS (
    SELECT tl.yetkinlik_id,
           count(*) AS pozisyon_sayisi
      FROM talep AS tl
     GROUP BY tl.yetkinlik_id
    HAVING 10 * count(*) >= 3 * (SELECT pozisyon_sayisi FROM toplam)
),
-- İK-42: seviye bazında sayım; en sık olan 1. sırada, eşitlikte düşük seviye
seviye_sira AS (
    SELECT tl.yetkinlik_id,
           tl.min_seviye_id,
           ROW_NUMBER() OVER (PARTITION BY tl.yetkinlik_id
                              ORDER BY count(*) DESC, tl.min_seviye_id ASC) AS sira
      FROM talep AS tl
     GROUP BY tl.yetkinlik_id, tl.min_seviye_id
)
SELECT y.yetkinlik_id,
       y.ad                                                          AS yetkinlik,
       ys.pozisyon_sayisi::int                                       AS pozisyon_sayisi,
       round(100.0 * ys.pozisyon_sayisi / t.pozisyon_sayisi, 1)::float8 AS pozisyon_orani,
       ss.min_seviye_id                                              AS beklenen_seviye_id,
       s.ad                                                          AS beklenen_seviye
  FROM yetkinlik_sayim AS ys
  JOIN seviye_sira     AS ss ON ss.yetkinlik_id = ys.yetkinlik_id AND ss.sira = 1
  JOIN yetkinlik       AS y  ON y.yetkinlik_id  = ys.yetkinlik_id
  JOIN seviye          AS s  ON s.seviye_id     = ss.min_seviye_id
 CROSS JOIN toplam     AS t
 ORDER BY ys.pozisyon_sayisi DESC, y.ad;
