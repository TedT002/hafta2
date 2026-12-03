-- =============================================================================
-- Staj ve Sektör Yetkinlik Haritası — Uygulama veri tabanı rolü (en az yetki)
-- Hedef     : PostgreSQL 16, db/schema.sql'den (ve geliştirmede seed.sql'den) SONRA çalıştırılır,
--             SÜPER KULLANICI (şema/seed sahibi) ile:
--               psql -v ON_ERROR_STOP=1 -d <db> \
--                    -c '\getenv app_sifre APP_DB_PASSWORD' -f db/roller.sql
--             (APP_DB_PASSWORD ortam değişkeninde olmalı; parola komut satırında/ps çıktısında görünmez.)
--             İsteğe bağlı rol adı: -v app_rol=<ad> (varsayılan staj_app; testler benzersiz ad kullanır).
-- =============================================================================
-- Neden ayrı rol? API şema/seed'i kuran süper kullanıcıyla bağlanırsa tek bir SQL enjeksiyonu
-- veya mantık hatası DROP/TRUNCATE/CREATE ROLE yapabilir. Bu rol yalnızca uygulamanın GERÇEKTEN
-- yazdığı tablolarda gereken satır işlemlerini yapabilir; DDL, TRUNCATE ve rol yönetimi YOKTUR.
--
-- Parola bu dosyada YOKTUR: psql değişkeninden (:'app_sifre') gelir; psql değeri güvenle tırnaklar.
-- Değişken verilmezse betik GERÇEK bir hata ile durur (psql çıkış kodu != 0, parolasız rol oluşmaz).
-- İdempotenttir: rol varsa ALTER ile aynı duruma getirilir (parola döndürme için de kullanılır).
--
-- Yetki matrisi (apps/api/src ve schema.sql trigger fonksiyonlarındaki gerçek yazma hedeflerinden):
--   tablo                 verilen yetki                  neden
--   kullanici             INSERT; UPDATE(aktif_mi,       kayıt; firma pasifleştirme/aktifleştirme (İK-45
--                         sifre_hash,                    trigger'ı oturumları siler); şifre değişimi.
--                         sifre_degistirilmeli); SELECT  Diğer sütunlar (rol, kullanici_adi...) DEĞİŞTİRİLEMEZ.
--   firma                 INSERT, UPDATE                 kayıt, profil güncelleme
--   ogrenci               INSERT; UPDATE(ogrenci_id)*    kayıt (*bkz. kilit notu)
--   koordinator           UPDATE(koordinator_id)*        yalnızca okunur; (*bkz. kilit notu)
--   pozisyon              INSERT, UPDATE                 oluşturma, güncelleme, kapatma
--   pozisyon_yetkinlik    INSERT, UPDATE, DELETE         pozisyon yetkinlik listesi
--   basvuru               INSERT, UPDATE                 başvuru, geri çekme, kabul/ret (silme yok)
--   staj                  INSERT, UPDATE                 kabulden staj oluşturma, durum değişimi
--   yetkinlik             INSERT, UPDATE, DELETE         yetkinlik yönetimi
--   ogrenci_yetkinlik     INSERT, UPDATE, DELETE         öğrenci yetkinlik ekleme/silme, onay kararları
--   oturum                INSERT, UPDATE, DELETE         oturum açma, son erişim, çıkış, süresi dolanları temizleme
--   sektor, yetkinlik_kategori, seviye, onay_duzeyi,
--   yetkinlik_talebi, sektor_talebi                      yalnızca SELECT (uygulama bu tablolara yazmaz)
--   (*) Kilit notu: SELECT ... FOR UPDATE / FOR SHARE, PostgreSQL'de tabloda en az bir sütunda UPDATE yetkisi ister.
--   ogrenci/koordinator satırları kilitlenir ama güncellenmez; bu yüzden yalnızca GENERATED ALWAYS kimlik
--   sütununda UPDATE verilir: o sütun zaten elle değiştirilemez, yani pratikte yazma yetkisi doğmaz.
--   Tüm tablolarda SELECT vardır. TRUNCATE, REFERENCES ve TRIGGER hiçbirinde verilmez.
--   Yeni tablo/sütun yazma ihtiyacı doğarsa bu dosyaya AÇIKÇA eklenir (ALTER DEFAULT PRIVILEGES bilerek yok:
--   ileride eklenen tablolara otomatik yazma yetkisi sızmasın).
-- =============================================================================

\set ON_ERROR_STOP on

\if :{?app_rol}
\else
  \set app_rol staj_app
\endif

\if :{?app_sifre}
\else
  -- \quit çıkış kodunu 0 bırakır; bu yüzden gerçek bir SQL hatası üretilir (ON_ERROR_STOP → çıkış kodu 3).
  DO $$ BEGIN RAISE EXCEPTION 'app_sifre verilmedi: -c ''\getenv app_sifre APP_DB_PASSWORD'' ile verin'; END $$;
\endif

BEGIN;

-- Parola ifadesi sunucu günlüğüne (log_statement / hata günlüğü) düşmesin diye bu işlem için kapatılır.
-- (Bu iki ayar süper kullanıcı gerektirir; betik zaten süper kullanıcıyla çalışır.)
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';

-- Rol var mı? CREATE/ALTER ayrımı psql değişkeniyle yapılır: DO bloğu $$ içinde psql
-- değişkenleri genişlemez, bu yüzden parola için DO kullanılamaz.
SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_rol')
            THEN 'ALTER' ELSE 'CREATE' END AS rol_islemi \gset

-- NOINHERIT: rol ileride yanlışlıkla başka bir role üye yapılsa bile onun yetkilerini otomatik kullanamaz.
-- CONNECTION LIMIT 20: havuz (max=10) + yeniden başlatma/rolling deploy payı; kaçak istemci tüm
-- sunucu bağlantılarını tüketemez.
:rol_islemi ROLE :"app_rol"
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT
  CONNECTION LIMIT 20
  PASSWORD :'app_sifre';

-- PUBLIC'ten gelen varsayılan yetkileri kapat: şemada nesne yaratma (PG15 öncesi varsayılandı) ve geçici tablo.
-- Veri tabanı adı sabit olmadığından (staj_yetkinlik, *_test...) dinamik üretilir.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SELECT format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'app_rol') \gexec

-- Önceki sürümlerden kalmış geniş yetkileri temizle (betik idempotent ve yeniden daraltıcıdır).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM :"app_rol";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM :"app_rol";
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM :"app_rol";
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM :"app_rol";

GRANT USAGE ON SCHEMA public TO :"app_rol";

-- Okuma: tüm tablolar.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO :"app_rol";

-- Yazma: yalnızca gerekenler (matris yukarıda).
GRANT INSERT ON kullanici, ogrenci TO :"app_rol";
GRANT UPDATE (aktif_mi, sifre_hash, sifre_degistirilmeli) ON kullanici TO :"app_rol";
GRANT UPDATE (ogrenci_id) ON ogrenci TO :"app_rol";
GRANT UPDATE (koordinator_id) ON koordinator TO :"app_rol";
GRANT INSERT, UPDATE ON firma, pozisyon, basvuru, staj TO :"app_rol";
GRANT INSERT, UPDATE, DELETE ON pozisyon_yetkinlik, yetkinlik, ogrenci_yetkinlik, oturum TO :"app_rol";

-- IDENTITY sequence'leri: yalnızca INSERT yapılan tabloların sequence'lerinde USAGE (nextval/currval).
SELECT format('GRANT USAGE ON SEQUENCE %s TO %I', pg_get_serial_sequence(t.tablo, t.sutun), :'app_rol')
  FROM (VALUES ('kullanici', 'kullanici_id'), ('ogrenci', 'ogrenci_id'), ('firma', 'firma_id'),
               ('pozisyon', 'pozisyon_id'), ('basvuru', 'basvuru_id'), ('staj', 'staj_id'),
               ('yetkinlik', 'yetkinlik_id'), ('ogrenci_yetkinlik', 'ogrenci_yetkinlik_id'))
       AS t (tablo, sutun) \gexec

-- Tetikleyici fonksiyonları SECURITY INVOKER çalışır (şemada SECURITY DEFINER yok): kendi UPDATE/DELETE
-- hedefleri (basvuru, oturum) yukarıda verilmiştir. Fonksiyonlar için PUBLIC'in EXECUTE hakkı yeterlidir.

COMMIT;
