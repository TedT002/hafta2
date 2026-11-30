-- =============================================================================
-- Sektördeki aktif pozisyon sayısı
-- Amaç       : sektor-beklentisi.sql ve ogrenci-sektor-karsilastirma.sql boş
--              döndüğünde nedeni ayırt etmek: "sektörde aktif pozisyon yok"
--              (sayı 0) ile "aktif pozisyon var ama %30 eşiğini geçen
--              yetkinlik yok" (sayı > 0).
-- Gereksinim : AC-27.4, İK-41, İK-44 (veri sözlüğü Bölüm 3.6)
-- Parametre  : $1  sektor_id (SMALLINT, zorunlu)
-- Çıktı      : her zaman TEK satır: aktif_pozisyon_sayisi (int)
--              Sayım ::int döner (node-postgres bigint'i string verir).
-- Kurallar   : Aktif pozisyon tanımı diğer sorgulardaki aktif_pozisyon CTE'siyle
--              birebir aynıdır: pozisyon aktif VE firma hesabı aktif (İK-49).
--              count(*) GROUP BY'sız olduğu için eşleşme olmasa da 0 döner.
-- Kullanım   : Boş sonuçta 0 → AC-27.4 mesajı ("sektörde aktif pozisyon yok").
-- Örnek      : await pool.query(sql, [sektorId]);
-- =============================================================================

SELECT count(*)::int AS aktif_pozisyon_sayisi
  FROM pozisyon  AS p
  JOIN firma     AS f ON f.firma_id     = p.firma_id
  JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
 WHERE p.aktif_mi
   AND k.aktif_mi
   AND f.sektor_id = $1::smallint;
