-- =============================================================================
-- Staj ve Sektör Yetkinlik Haritası — İlişkisel şema
-- Hedef     : PostgreSQL 16
-- Kaynak    : docs/06-veri-sozlugu.md (v0.8) — tablo/alan adları, tipler, kısıtlar
-- Çalıştırma: Boş bir veri tabanında tek seferde:
--               psql -v ON_ERROR_STOP=1 -d <db> -f db/schema.sql
-- =============================================================================
-- Adlandırma kuralları (hata mesajlarında hangi kuralın ihlal edildiği
-- doğrudan okunabilsin diye tüm kısıtlar adlandırılmıştır):
--   pk_<tablo>              birincil anahtar
--   fk_<tablo>_<hedef>      yabancı anahtar
--   uq_<tablo>_<alan>       benzersizlik (kısıt veya indeks)
--   ck_<tablo>_<alan|kural> CHECK kısıtı
--   ix_<tablo>_<alan>       performans indeksi
--   trg_<tablo>_<kural>     trigger,  fn_<kural>_...  trigger fonksiyonu
-- =============================================================================

SET client_encoding = 'UTF8';

-- Tüm şema tek transaction: herhangi bir adım hata verirse hiçbir nesne
-- oluşmaz, yarım kalmış bir şema ile karşılaşılmaz.
BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Hesaplar ve roller
-- -----------------------------------------------------------------------------

CREATE TABLE kullanici (
    kullanici_id          INTEGER       GENERATED ALWAYS AS IDENTITY,
    kullanici_adi         VARCHAR(50)   NOT NULL,
    eposta                VARCHAR(255)  NOT NULL,
    sifre_hash            VARCHAR(255)  NOT NULL,
    rol                   VARCHAR(12)   NOT NULL,
    aktif_mi              BOOLEAN       NOT NULL DEFAULT TRUE,
    sifre_degistirilmeli  BOOLEAN       NOT NULL DEFAULT FALSE,
    olusturma_tarihi      TIMESTAMPTZ   NOT NULL DEFAULT now(),

    CONSTRAINT pk_kullanici      PRIMARY KEY (kullanici_id),
    CONSTRAINT ck_kullanici_rol  CHECK (rol IN ('ogrenci', 'koordinator', 'firma'))
);

-- Büyük/küçük harf duyarsız benzersizlik: düz UNIQUE 'Ali@x.com' ile
-- 'ali@x.com' kayıtlarını farklı sayardı. İfade indeksi lower() sonucunu
-- benzersiz tutar.
-- COLLATE "und-x-icu" (ICU kök yerel ayarı): lower() sonucu veri tabanının
-- varsayılan collation'ına bağlıdır. Varsayılan Türkçe (tr-TR) iken
-- lower('I') = 'ı' olur ve 'ALI@x.com' ile 'ali@x.com' çakışmaz. ICU kökü
-- Unicode duyarlıdır ama Türkçe I/ı kuralını uygulamaz; sonuç kurulumun
-- varsayılan dilinden bağımsız olur.
-- Bilinen sınır: ICU kökünde lower('İ') = 'i̇' (i + birleşik nokta) olduğundan
-- 'İrem' ile 'irem' farklı sayılır. E-postalar pratikte ASCII'dir; kullanıcı
-- adında Türkçe harfe izin verilip verilmeyeceği uygulama/sözlük kararıdır.
-- ÖNEMLİ: Uygulama giriş/arama sorgusunda AYNI ifadeyi kullanmalıdır, ör.
--   WHERE lower(kullanici_adi COLLATE "und-x-icu") = lower($1 COLLATE "und-x-icu")
-- Aksi halde indeks kullanılmaz ve eşleşme sonucu farklı olabilir.
CREATE UNIQUE INDEX uq_kullanici_kullanici_adi ON kullanici (lower(kullanici_adi COLLATE "und-x-icu"));
CREATE UNIQUE INDEX uq_kullanici_eposta        ON kullanici (lower(eposta        COLLATE "und-x-icu"));

COMMENT ON TABLE  kullanici                      IS 'Sisteme giriş yapan tüm hesaplar; profil bilgileri rol tablolarındadır (ayrık özelleşme).';
COMMENT ON COLUMN kullanici.kullanici_adi        IS 'Giriş adı; büyük/küçük harf duyarsız benzersiz (uq_kullanici_kullanici_adi).';
COMMENT ON COLUMN kullanici.eposta               IS 'İletişim e-postası; büyük/küçük harf duyarsız benzersiz (uq_kullanici_eposta).';
COMMENT ON COLUMN kullanici.sifre_hash           IS 'bcrypt/argon2 hash; düz şifre asla saklanmaz (İK-29, NFR-01).';
COMMENT ON COLUMN kullanici.rol                  IS 'ogrenci | koordinator | firma. Profili olan hesabın rolü değiştirilemez (İK-28).';
COMMENT ON COLUMN kullanici.aktif_mi             IS 'Silme yerine pasifleştirme; pasif hesap giriş yapamaz (İK-45).';
COMMENT ON COLUMN kullanici.sifre_degistirilmeli IS 'Koordinatörün geçici şifreyle açtığı hesapta TRUE; ilk girişte şifre değişimi zorunlu (İK-32).';

CREATE TABLE koordinator (
    koordinator_id  SMALLINT      GENERATED ALWAYS AS IDENTITY,
    kullanici_id    INTEGER       NOT NULL,
    ad              VARCHAR(50)   NOT NULL,
    soyad           VARCHAR(50)   NOT NULL,
    unvan           VARCHAR(50),
    bolum           VARCHAR(100)  NOT NULL,

    CONSTRAINT pk_koordinator            PRIMARY KEY (koordinator_id),
    CONSTRAINT uq_koordinator_kullanici  UNIQUE (kullanici_id),
    CONSTRAINT fk_koordinator_kullanici  FOREIGN KEY (kullanici_id)
        REFERENCES kullanici (kullanici_id) ON DELETE RESTRICT
);

COMMENT ON TABLE  koordinator              IS 'Staj koordinatörü / danışman profili. Koordinatörler sistemin yöneticisidir (İK-31 – İK-35).';
COMMENT ON COLUMN koordinator.kullanici_id IS '1:1 hesap bağlantısı; yalnızca rolü koordinator olan kullanıcı (İK-28).';

CREATE TABLE ogrenci (
    ogrenci_id      INTEGER       GENERATED ALWAYS AS IDENTITY,
    kullanici_id    INTEGER       NOT NULL,
    koordinator_id  SMALLINT      NOT NULL,
    ogrenci_no      VARCHAR(20)   NOT NULL,
    ad              VARCHAR(50)   NOT NULL,
    soyad           VARCHAR(50)   NOT NULL,
    bolum           VARCHAR(100)  NOT NULL,
    sinif           SMALLINT      NOT NULL,
    hakkimda        TEXT,
    cv_dosya_yolu   VARCHAR(255),

    CONSTRAINT pk_ogrenci              PRIMARY KEY (ogrenci_id),
    CONSTRAINT uq_ogrenci_kullanici    UNIQUE (kullanici_id),
    CONSTRAINT uq_ogrenci_ogrenci_no   UNIQUE (ogrenci_no),
    CONSTRAINT ck_ogrenci_sinif        CHECK (sinif BETWEEN 1 AND 4),
    CONSTRAINT ck_ogrenci_hakkimda     CHECK (char_length(hakkimda) <= 2000),
    CONSTRAINT fk_ogrenci_kullanici    FOREIGN KEY (kullanici_id)
        REFERENCES kullanici (kullanici_id) ON DELETE RESTRICT,
    -- RESTRICT: koordinatör silinmeden önce öğrencileri başka koordinatöre aktarılmalı
    CONSTRAINT fk_ogrenci_koordinator  FOREIGN KEY (koordinator_id)
        REFERENCES koordinator (koordinator_id) ON DELETE RESTRICT
);

-- FK sütunlarına PostgreSQL otomatik indeks açmaz (sözlük 6.3).
-- Koordinatörün öğrenci listesi ve İK-33 otomatik atama sayımı bu indeksi kullanır.
CREATE INDEX ix_ogrenci_koordinator ON ogrenci (koordinator_id);

COMMENT ON TABLE  ogrenci                IS 'Öğrenci profili.';
COMMENT ON COLUMN ogrenci.kullanici_id   IS '1:1 hesap bağlantısı; yalnızca rolü ogrenci olan kullanıcı (İK-28).';
COMMENT ON COLUMN ogrenci.koordinator_id IS 'Kayıtta otomatik atanır (İK-33); yalnızca koordinatör aktarabilir (İK-34).';
COMMENT ON COLUMN ogrenci.ogrenci_no     IS 'Sentetik öğrenci numarası.';
COMMENT ON COLUMN ogrenci.hakkimda       IS 'En fazla 2000 karakter.';
COMMENT ON COLUMN ogrenci.cv_dosya_yolu  IS 'PDF dosyasının sunucudaki yolu; dosyanın kendisi veri tabanında tutulmaz.';

-- Sunucu taraflı oturum (teknik tablo; veri sözlüğü varlığı değildir).
-- İptal = satırın silinmesi; ayrı bir "iptal" sütunu yoktur. Pasifleşen hesabın oturumlarını
-- silen trigger bölüm 7'dedir (trg_kullanici_ik45_oturum_iptal).
CREATE TABLE oturum (
    token_hash        BYTEA         NOT NULL,
    kullanici_id      INTEGER       NOT NULL,
    olusturma_tarihi  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    son_erisim        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    son_kullanma      TIMESTAMPTZ   NOT NULL,

    CONSTRAINT pk_oturum               PRIMARY KEY (token_hash),
    -- SHA-256 özeti her zaman 32 bayttır; başka uzunluk, düz token'ın yazıldığı bir hatayı gösterir.
    CONSTRAINT ck_oturum_token_hash    CHECK (octet_length(token_hash) = 32),
    CONSTRAINT ck_oturum_son_kullanma  CHECK (son_kullanma > olusturma_tarihi),
    -- CASCADE: oturum hesaba bağlı geçici veridir; hesap silinirse oturumu da gider.
    CONSTRAINT fk_oturum_kullanici     FOREIGN KEY (kullanici_id)
        REFERENCES kullanici (kullanici_id) ON DELETE CASCADE
);

-- Kullanıcının tüm oturumlarını silme ve sayma (şifre değişimi, 10 oturum sınırı).
CREATE INDEX ix_oturum_kullanici ON oturum (kullanici_id);

COMMENT ON TABLE  oturum              IS 'Sunucu taraflı oturumlar. Düz token saklanmaz; yalnızca SHA-256 özeti tutulur.';
COMMENT ON COLUMN oturum.token_hash   IS 'Oturum token''ının SHA-256 özeti (32 bayt).';
COMMENT ON COLUMN oturum.son_erisim   IS 'Boşta kalma süresinin (30 dk) hesaplandığı an.';
COMMENT ON COLUMN oturum.son_kullanma IS 'Mutlak bitiş anı (girişten 8 saat); uzatılmaz.';

-- -----------------------------------------------------------------------------
-- 2. Sektör ve firma
-- -----------------------------------------------------------------------------

CREATE TABLE sektor (
    sektor_id  SMALLINT      GENERATED ALWAYS AS IDENTITY,
    ad         VARCHAR(100)  NOT NULL,
    aciklama   TEXT,

    CONSTRAINT pk_sektor     PRIMARY KEY (sektor_id),
    CONSTRAINT uq_sektor_ad  UNIQUE (ad)
);

COMMENT ON TABLE sektor IS 'Sektör/alan sözlüğü; koordinatör yönetir, firma talebiyle de eklenebilir (İK-40).';

CREATE TABLE firma (
    firma_id      INTEGER       GENERATED ALWAYS AS IDENTITY,
    kullanici_id  INTEGER       NOT NULL,
    sektor_id     SMALLINT,
    ad            VARCHAR(150)  NOT NULL,
    sehir         VARCHAR(50),
    web_sitesi    VARCHAR(255),
    aciklama      TEXT,

    CONSTRAINT pk_firma            PRIMARY KEY (firma_id),
    CONSTRAINT uq_firma_kullanici  UNIQUE (kullanici_id),
    CONSTRAINT uq_firma_ad         UNIQUE (ad),
    CONSTRAINT fk_firma_kullanici  FOREIGN KEY (kullanici_id)
        REFERENCES kullanici (kullanici_id) ON DELETE RESTRICT,
    CONSTRAINT fk_firma_sektor     FOREIGN KEY (sektor_id)
        REFERENCES sektor (sektor_id) ON DELETE RESTRICT
);

CREATE INDEX ix_firma_sektor ON firma (sektor_id);

COMMENT ON TABLE  firma              IS 'Firma profili; tek temsilci hesabıyla temsil edilir.';
COMMENT ON COLUMN firma.kullanici_id IS 'Tek temsilci hesabı (1:1); yalnızca rolü firma olan kullanıcı (İK-28).';
COMMENT ON COLUMN firma.sektor_id    IS 'Kayıtta seçilmez, profilden sonradan seçilir. NULL iken pozisyon açılamaz (İK-39).';

-- -----------------------------------------------------------------------------
-- 3. Yetkinlik sözlüğü
-- -----------------------------------------------------------------------------

CREATE TABLE yetkinlik_kategori (
    kategori_id  SMALLINT     GENERATED ALWAYS AS IDENTITY,
    ad           VARCHAR(50)  NOT NULL,

    CONSTRAINT pk_yetkinlik_kategori     PRIMARY KEY (kategori_id),
    CONSTRAINT uq_yetkinlik_kategori_ad  UNIQUE (ad)
);

COMMENT ON TABLE yetkinlik_kategori IS 'Yetkinlik kategorileri (Programlama Dili, Veri Tabanı, Framework, ...).';

CREATE TABLE yetkinlik (
    yetkinlik_id  SMALLINT      GENERATED ALWAYS AS IDENTITY,
    kategori_id   SMALLINT      NOT NULL,
    ad            VARCHAR(100)  NOT NULL,
    aciklama      TEXT,

    CONSTRAINT pk_yetkinlik           PRIMARY KEY (yetkinlik_id),
    CONSTRAINT uq_yetkinlik_ad        UNIQUE (ad),
    CONSTRAINT fk_yetkinlik_kategori  FOREIGN KEY (kategori_id)
        REFERENCES yetkinlik_kategori (kategori_id) ON DELETE RESTRICT
);

COMMENT ON TABLE yetkinlik IS 'Ortak yetkinlik/teknoloji havuzu; yalnızca koordinatör doğrudan değiştirir (İK-15).';

-- Seviye ve onay düzeyi sabit sözlüklerdir: kimlikler elle verilir (IDENTITY
-- yok) çünkü sayısal değerleri anlam taşır ve '>=' ile sıralama
-- karşılaştırmasında kullanılır (seviye_id >= min_seviye_id).
CREATE TABLE seviye (
    seviye_id  SMALLINT     NOT NULL,
    ad         VARCHAR(20)  NOT NULL,
    tanim      TEXT         NOT NULL,

    CONSTRAINT pk_seviye     PRIMARY KEY (seviye_id),
    CONSTRAINT uq_seviye_ad  UNIQUE (ad),
    CONSTRAINT ck_seviye_id  CHECK (seviye_id BETWEEN 1 AND 3)
);

COMMENT ON TABLE  seviye       IS 'Sabit seviye ölçeği: 1 Başlangıç < 2 Orta < 3 İleri (İK-01).';
COMMENT ON COLUMN seviye.tanim IS 'Öğrenciye seçim sırasında gösterilen seviye tanımı.';

CREATE TABLE onay_duzeyi (
    onay_duzeyi_id  SMALLINT     NOT NULL,
    ad              VARCHAR(20)  NOT NULL,

    CONSTRAINT pk_onay_duzeyi     PRIMARY KEY (onay_duzeyi_id),
    CONSTRAINT uq_onay_duzeyi_ad  UNIQUE (ad),
    CONSTRAINT ck_onay_duzeyi_id  CHECK (onay_duzeyi_id BETWEEN 1 AND 3)
);

COMMENT ON TABLE onay_duzeyi IS 'Sabit onay düzeyi ölçeği: 1 Beyan < 2 Koordinatör onaylı < 3 Firma onaylı (sözlük 3.5).';

-- Sabit sözlük verisi uygulamanın çalışması için şarttır; bu yüzden seed'de
-- değil şemadadır.
INSERT INTO seviye (seviye_id, ad, tanim) VALUES
    (1, 'Başlangıç', 'Temel kavramları biliyor; yardımla küçük görevleri yapabiliyor'),
    (2, 'Orta',      'Bağımsız olarak küçük–orta ölçekli bir proje geliştirebiliyor'),
    (3, 'İleri',     'Gerçek bir projede/stajda kullandı; başkalarına yardım edebiliyor');

INSERT INTO onay_duzeyi (onay_duzeyi_id, ad) VALUES
    (1, 'Beyan'),
    (2, 'Koordinatör onaylı'),
    (3, 'Firma onaylı');

-- -----------------------------------------------------------------------------
-- 4. Sözlük talepleri (firma → koordinatör)
-- -----------------------------------------------------------------------------

CREATE TABLE yetkinlik_talebi (
    talep_id                    INTEGER       GENERATED ALWAYS AS IDENTITY,
    firma_id                    INTEGER       NOT NULL,
    onerilen_ad                 VARCHAR(100)  NOT NULL,
    kategori_id                 SMALLINT      NOT NULL,
    aciklama                    TEXT,
    talep_tarihi                TIMESTAMPTZ   NOT NULL DEFAULT now(),
    durum                       VARCHAR(10)   NOT NULL DEFAULT 'beklemede',
    karar_veren_koordinator_id  SMALLINT,
    karar_tarihi                TIMESTAMPTZ,
    karar_aciklama              TEXT,
    olusturulan_yetkinlik_id    SMALLINT,

    CONSTRAINT pk_yetkinlik_talebi                      PRIMARY KEY (talep_id),
    -- UNIQUE NULL'ları birbirinden farklı sayar: onaylanmamış (NULL) talepler
    -- çakışmaz, ama bir yetkinlik en fazla bir talebe bağlanır (0..1 : 0..1).
    CONSTRAINT uq_yetkinlik_talebi_olusturulan_yetkinlik UNIQUE (olusturulan_yetkinlik_id),
    CONSTRAINT ck_yetkinlik_talebi_durum                CHECK (durum IN ('beklemede', 'onaylandi', 'reddedildi')),
    -- Beklemedeyken karar alanları boş; karar verildiyse koordinatör ve tarih dolu
    CONSTRAINT ck_yetkinlik_talebi_karar_alanlari       CHECK (
        (durum =  'beklemede' AND karar_veren_koordinator_id IS NULL     AND karar_tarihi IS NULL) OR
        (durum <> 'beklemede' AND karar_veren_koordinator_id IS NOT NULL AND karar_tarihi IS NOT NULL)
    ),
    -- Onaylanan talep bir yetkinliğe bağlı olmalı; diğerleri bağlanamaz (İK-17)
    CONSTRAINT ck_yetkinlik_talebi_olusturulan          CHECK ((durum = 'onaylandi') = (olusturulan_yetkinlik_id IS NOT NULL)),
    -- Ret gerekçesi zorunlu (İK-17). COALESCE(btrim(...)) boş ve yalnızca
    -- boşluktan oluşan metni de reddeder. "OR btrim(x) <> ''" yazılsaydı
    -- gerekçe NULL iken ifade NULL döner ve CHECK geçerdi.
    CONSTRAINT ck_yetkinlik_talebi_ret_gerekcesi        CHECK (durum <> 'reddedildi' OR COALESCE(btrim(karar_aciklama), '') <> ''),
    CONSTRAINT fk_yetkinlik_talebi_firma                FOREIGN KEY (firma_id)
        REFERENCES firma (firma_id) ON DELETE RESTRICT,
    CONSTRAINT fk_yetkinlik_talebi_kategori             FOREIGN KEY (kategori_id)
        REFERENCES yetkinlik_kategori (kategori_id) ON DELETE RESTRICT,
    CONSTRAINT fk_yetkinlik_talebi_koordinator          FOREIGN KEY (karar_veren_koordinator_id)
        REFERENCES koordinator (koordinator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_yetkinlik_talebi_yetkinlik            FOREIGN KEY (olusturulan_yetkinlik_id)
        REFERENCES yetkinlik (yetkinlik_id) ON DELETE RESTRICT
);

COMMENT ON TABLE  yetkinlik_talebi                          IS 'Firmanın havuzda olmayan bir yetkinlik için gönderdiği talep (İK-16, İK-17).';
COMMENT ON COLUMN yetkinlik_talebi.kategori_id              IS 'Önerilen kategori.';
COMMENT ON COLUMN yetkinlik_talebi.karar_aciklama           IS 'Ret gerekçesi; ret durumunda zorunlu.';
COMMENT ON COLUMN yetkinlik_talebi.olusturulan_yetkinlik_id IS 'Onay sonucu havuza eklenen yetkinlik; yalnızca onaylandi iken dolu.';

CREATE TABLE sektor_talebi (
    talep_id                    INTEGER       GENERATED ALWAYS AS IDENTITY,
    firma_id                    INTEGER       NOT NULL,
    onerilen_ad                 VARCHAR(100)  NOT NULL,
    aciklama                    TEXT,
    talep_tarihi                TIMESTAMPTZ   NOT NULL DEFAULT now(),
    durum                       VARCHAR(10)   NOT NULL DEFAULT 'beklemede',
    karar_veren_koordinator_id  SMALLINT,
    karar_tarihi                TIMESTAMPTZ,
    karar_aciklama              TEXT,
    olusturulan_sektor_id       SMALLINT,

    CONSTRAINT pk_sektor_talebi                    PRIMARY KEY (talep_id),
    CONSTRAINT uq_sektor_talebi_olusturulan_sektor UNIQUE (olusturulan_sektor_id),
    CONSTRAINT ck_sektor_talebi_durum              CHECK (durum IN ('beklemede', 'onaylandi', 'reddedildi')),
    CONSTRAINT ck_sektor_talebi_karar_alanlari     CHECK (
        (durum =  'beklemede' AND karar_veren_koordinator_id IS NULL     AND karar_tarihi IS NULL) OR
        (durum <> 'beklemede' AND karar_veren_koordinator_id IS NOT NULL AND karar_tarihi IS NOT NULL)
    ),
    CONSTRAINT ck_sektor_talebi_olusturulan        CHECK ((durum = 'onaylandi') = (olusturulan_sektor_id IS NOT NULL)),
    CONSTRAINT ck_sektor_talebi_ret_gerekcesi      CHECK (durum <> 'reddedildi' OR COALESCE(btrim(karar_aciklama), '') <> ''),
    CONSTRAINT fk_sektor_talebi_firma              FOREIGN KEY (firma_id)
        REFERENCES firma (firma_id) ON DELETE RESTRICT,
    CONSTRAINT fk_sektor_talebi_koordinator        FOREIGN KEY (karar_veren_koordinator_id)
        REFERENCES koordinator (koordinator_id) ON DELETE RESTRICT,
    CONSTRAINT fk_sektor_talebi_sektor             FOREIGN KEY (olusturulan_sektor_id)
        REFERENCES sektor (sektor_id) ON DELETE RESTRICT
);

COMMENT ON TABLE  sektor_talebi                       IS 'Firmanın listede olmayan bir sektör için gönderdiği talep (İK-40).';
COMMENT ON COLUMN sektor_talebi.karar_aciklama        IS 'Ret gerekçesi; ret durumunda zorunlu.';
COMMENT ON COLUMN sektor_talebi.olusturulan_sektor_id IS 'Onay sonucu eklenen sektör; yalnızca onaylandi iken dolu.';

-- -----------------------------------------------------------------------------
-- 5. Pozisyon ve yetkinlik ilişkileri
-- -----------------------------------------------------------------------------

CREATE TABLE pozisyon (
    pozisyon_id       INTEGER       GENERATED ALWAYS AS IDENTITY,
    firma_id          INTEGER       NOT NULL,
    baslik            VARCHAR(150)  NOT NULL,
    aciklama          TEXT,
    pozisyon_turu     VARCHAR(15)   NOT NULL,
    calisma_sekli     VARCHAR(10)   NOT NULL,
    sehir             VARCHAR(50),
    aktif_mi          BOOLEAN       NOT NULL DEFAULT TRUE,
    olusturma_tarihi  TIMESTAMPTZ   NOT NULL DEFAULT now(),

    CONSTRAINT pk_pozisyon                PRIMARY KEY (pozisyon_id),
    -- (firma_id, baslik) indeksi firma_id ile başladığı için "firmanın
    -- pozisyonları" aramalarını da karşılar; ayrı firma_id indeksi gerekmez.
    CONSTRAINT uq_pozisyon_firma_baslik   UNIQUE (firma_id, baslik),
    CONSTRAINT ck_pozisyon_pozisyon_turu  CHECK (pozisyon_turu IN ('staj', 'giris_seviyesi')),
    CONSTRAINT ck_pozisyon_calisma_sekli  CHECK (calisma_sekli IN ('yerinde', 'uzaktan', 'hibrit')),
    CONSTRAINT fk_pozisyon_firma          FOREIGN KEY (firma_id)
        REFERENCES firma (firma_id) ON DELETE RESTRICT
);

COMMENT ON TABLE  pozisyon          IS 'Staj / giriş seviyesi pozisyonu. Sektör firma üzerinden türetilir (3NF).';
COMMENT ON COLUMN pozisyon.aktif_mi IS 'Pasif pozisyona başvuru yapılamaz (İK-18); pasifleştirmede bekleyen başvurular reddedilir (İK-48).';

CREATE TABLE pozisyon_yetkinlik (
    pozisyon_id         INTEGER     NOT NULL,
    yetkinlik_id        SMALLINT    NOT NULL,
    min_seviye_id       SMALLINT    NOT NULL,
    min_onay_duzeyi_id  SMALLINT    NOT NULL DEFAULT 1,
    onem                VARCHAR(8)  NOT NULL DEFAULT 'zorunlu',

    CONSTRAINT pk_pozisyon_yetkinlik              PRIMARY KEY (pozisyon_id, yetkinlik_id),
    CONSTRAINT ck_pozisyon_yetkinlik_onem         CHECK (onem IN ('zorunlu', 'tercih')),
    -- CASCADE: pozisyon olmadan beklenti satırının anlamı yoktur (bağlantı kaydı)
    CONSTRAINT fk_pozisyon_yetkinlik_pozisyon     FOREIGN KEY (pozisyon_id)
        REFERENCES pozisyon (pozisyon_id) ON DELETE CASCADE,
    CONSTRAINT fk_pozisyon_yetkinlik_yetkinlik    FOREIGN KEY (yetkinlik_id)
        REFERENCES yetkinlik (yetkinlik_id) ON DELETE RESTRICT,
    CONSTRAINT fk_pozisyon_yetkinlik_seviye       FOREIGN KEY (min_seviye_id)
        REFERENCES seviye (seviye_id) ON DELETE RESTRICT,
    CONSTRAINT fk_pozisyon_yetkinlik_onay_duzeyi  FOREIGN KEY (min_onay_duzeyi_id)
        REFERENCES onay_duzeyi (onay_duzeyi_id) ON DELETE RESTRICT
);

-- PK (pozisyon_id, yetkinlik_id) pozisyona göre aramayı karşılar; ters yön
-- (yetkinliğe göre pozisyon, en çok talep edilen yetkinlikler) için ayrı indeks.
CREATE INDEX ix_pozisyon_yetkinlik_yetkinlik ON pozisyon_yetkinlik (yetkinlik_id);

COMMENT ON TABLE  pozisyon_yetkinlik                    IS 'Pozisyonun beklediği yetkinlikler (M:N).';
COMMENT ON COLUMN pozisyon_yetkinlik.min_seviye_id      IS 'Beklenen minimum seviye.';
COMMENT ON COLUMN pozisyon_yetkinlik.min_onay_duzeyi_id IS 'Beklenen minimum doğrulama düzeyi (1 beyan, 2 koordinatör, 3 firma).';
COMMENT ON COLUMN pozisyon_yetkinlik.onem               IS 'zorunlu | tercih; tercih beklentileri eksik sayılmaz, ayrıca gösterilir.';

CREATE TABLE ogrenci_yetkinlik (
    ogrenci_yetkinlik_id      INTEGER      GENERATED ALWAYS AS IDENTITY,
    ogrenci_id                INTEGER      NOT NULL,
    yetkinlik_id              SMALLINT     NOT NULL,
    seviye_id                 SMALLINT     NOT NULL,
    kanit                     TEXT,
    eklenme_tarihi            TIMESTAMPTZ  NOT NULL DEFAULT now(),
    koordinator_durum         VARCHAR(10)  NOT NULL DEFAULT 'beyan',
    koordinator_karar_tarihi  TIMESTAMPTZ,
    koordinator_aciklama      TEXT,
    firma_durum               VARCHAR(10)  NOT NULL DEFAULT 'yok',
    onaylayan_firma_id        INTEGER,
    firma_karar_tarihi        TIMESTAMPTZ,
    firma_aciklama            TEXT,

    CONSTRAINT pk_ogrenci_yetkinlik                    PRIMARY KEY (ogrenci_yetkinlik_id),
    -- İK-03. Sütun sırası (ogrenci_id, ...) öğrencinin tüm kayıtlarını getiren
    -- sorguları ve İK-04 trigger'ındaki (ogrenci_id, yetkinlik_id) aramasını da karşılar.
    CONSTRAINT uq_ogrenci_yetkinlik_seviye             UNIQUE (ogrenci_id, yetkinlik_id, seviye_id),
    CONSTRAINT ck_ogrenci_yetkinlik_koordinator_durum  CHECK (koordinator_durum IN ('beyan', 'bekliyor', 'onaylandi', 'reddedildi')),
    CONSTRAINT ck_ogrenci_yetkinlik_firma_durum        CHECK (firma_durum IN ('yok', 'onaylandi', 'reddedildi')),
    -- İK-13: koordinatör kararı ile karar tarihi tutarlı olmalı
    CONSTRAINT ck_ogrenci_yetkinlik_koordinator_karar  CHECK ((koordinator_durum IN ('onaylandi', 'reddedildi')) = (koordinator_karar_tarihi IS NOT NULL)),
    -- İK-13: firma kararı varsa firma ve tarih dolu, yoksa boş olmalı
    CONSTRAINT ck_ogrenci_yetkinlik_firma_karar        CHECK (
        (firma_durum =  'yok' AND onaylayan_firma_id IS NULL     AND firma_karar_tarihi IS NULL) OR
        (firma_durum <> 'yok' AND onaylayan_firma_id IS NOT NULL AND firma_karar_tarihi IS NOT NULL)
    ),
    -- İK-14: ret gerekçeleri zorunlu; boş veya yalnızca boşluk kabul edilmez
    CONSTRAINT ck_ogrenci_yetkinlik_koordinator_ret    CHECK (koordinator_durum <> 'reddedildi' OR COALESCE(btrim(koordinator_aciklama), '') <> ''),
    CONSTRAINT ck_ogrenci_yetkinlik_firma_ret          CHECK (firma_durum       <> 'reddedildi' OR COALESCE(btrim(firma_aciklama), '')       <> ''),
    -- CASCADE: öğrenci silinirse yetkinlik beyanlarının tek başına anlamı kalmaz
    CONSTRAINT fk_ogrenci_yetkinlik_ogrenci            FOREIGN KEY (ogrenci_id)
        REFERENCES ogrenci (ogrenci_id) ON DELETE CASCADE,
    CONSTRAINT fk_ogrenci_yetkinlik_yetkinlik          FOREIGN KEY (yetkinlik_id)
        REFERENCES yetkinlik (yetkinlik_id) ON DELETE RESTRICT,
    CONSTRAINT fk_ogrenci_yetkinlik_seviye             FOREIGN KEY (seviye_id)
        REFERENCES seviye (seviye_id) ON DELETE RESTRICT,
    CONSTRAINT fk_ogrenci_yetkinlik_firma              FOREIGN KEY (onaylayan_firma_id)
        REFERENCES firma (firma_id) ON DELETE RESTRICT
);

CREATE INDEX ix_ogrenci_yetkinlik_yetkinlik ON ogrenci_yetkinlik (yetkinlik_id);

COMMENT ON TABLE  ogrenci_yetkinlik                    IS 'Öğrencinin yetkinlik beyanları (M:N). Her (öğrenci, yetkinlik, seviye) ayrı kayıttır; seviye yükseltme yeni kayıt ekler (İK-04, İK-05).';
COMMENT ON COLUMN ogrenci_yetkinlik.kanit              IS 'İsteğe bağlı kanıt: GitHub linki, sertifika, ders bilgisi (İK-07).';
COMMENT ON COLUMN ogrenci_yetkinlik.koordinator_durum  IS 'beyan → bekliyor (onaya gönderildi, İK-08) → onaylandi | reddedildi.';
COMMENT ON COLUMN ogrenci_yetkinlik.firma_durum        IS 'yok | onaylandi | reddedildi; koordinatör kararından bağımsızdır (İK-12). Firma reddi koordinatör onayından ağır basar (İK-47).';
COMMENT ON COLUMN ogrenci_yetkinlik.onaylayan_firma_id IS 'Kararı veren firma; yalnızca stajı devam eden/tamamlanan firma karar verebilir (İK-11).';

-- -----------------------------------------------------------------------------
-- 6. Başvuru ve staj
-- -----------------------------------------------------------------------------

CREATE TABLE basvuru (
    basvuru_id      INTEGER      GENERATED ALWAYS AS IDENTITY,
    ogrenci_id      INTEGER      NOT NULL,
    pozisyon_id     INTEGER      NOT NULL,
    basvuru_tarihi  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    durum           VARCHAR(12)  NOT NULL DEFAULT 'beklemede',
    karar_tarihi    TIMESTAMPTZ,
    karar_aciklama  TEXT,

    CONSTRAINT pk_basvuru               PRIMARY KEY (basvuru_id),
    CONSTRAINT ck_basvuru_durum         CHECK (durum IN ('beklemede', 'kabul', 'ret', 'geri_cekildi', 'kapandi')),
    -- Firma kararı (kabul/ret) varsa karar tarihi dolu; beklemede/geri_cekildi iken boş.
    -- 'kapandi' kabulden geldiği için kabul kararının tarihi korunur (İK-51).
    CONSTRAINT ck_basvuru_karar_tarihi  CHECK ((durum IN ('kabul', 'ret', 'kapandi')) = (karar_tarihi IS NOT NULL)),
    -- RESTRICT: başvuru geçmişi olan öğrenci/pozisyon silinmez, pasifleştirilir
    CONSTRAINT fk_basvuru_ogrenci       FOREIGN KEY (ogrenci_id)
        REFERENCES ogrenci (ogrenci_id) ON DELETE RESTRICT,
    CONSTRAINT fk_basvuru_pozisyon      FOREIGN KEY (pozisyon_id)
        REFERENCES pozisyon (pozisyon_id) ON DELETE RESTRICT
);

-- İK-19: Aynı öğrenci–pozisyon çifti için aynı anda en fazla bir ETKİN
-- (beklemede/kabul) başvuru. Düz UNIQUE (ogrenci_id, pozisyon_id) ret veya
-- geri çekme sonrası yeniden başvuruyu da engellerdi; kısmi indeks yalnızca
-- etkin satırları kapsar, kapanmış başvurular geçmiş olarak kalabilir.
-- Stajı sonlanan (tamamlandi/iptal) başvuru 'kapandi' olur ve etkin
-- sayılmaz (İK-51); öğrenci aynı pozisyona yeniden başvurabilir.
CREATE UNIQUE INDEX uq_basvuru_etkin ON basvuru (ogrenci_id, pozisyon_id)
    WHERE durum IN ('beklemede', 'kabul');

-- Kısmi indeks yalnızca etkin satırları içerdiği için "tüm başvurularım"
-- (geçmiş dahil) ve "firmanın gelen başvuruları" sorguları ayrı indeks ister.
CREATE INDEX ix_basvuru_ogrenci  ON basvuru (ogrenci_id);
CREATE INDEX ix_basvuru_pozisyon ON basvuru (pozisyon_id);

COMMENT ON TABLE  basvuru                IS 'Öğrencinin pozisyona başvurusu (M:N). Aynı çift için birden fazla satır olabilir; aynı anda en fazla bir etkin (İK-19).';
COMMENT ON COLUMN basvuru.durum          IS 'beklemede | kabul | ret | geri_cekildi | kapandi. kapandi: stajı sonlanmış kabul başvurusu (İK-51).';
COMMENT ON COLUMN basvuru.karar_tarihi   IS 'Yalnızca firma kararı (kabul/ret) verildiğinde dolu; kapandi durumunda kabul tarihi korunur.';
COMMENT ON COLUMN basvuru.karar_aciklama IS 'Firmanın notu / ret gerekçesi; pozisyon kapatılınca "Pozisyon kapatıldı" (İK-48).';

CREATE TABLE staj (
    staj_id           INTEGER      GENERATED ALWAYS AS IDENTITY,
    basvuru_id        INTEGER      NOT NULL,
    baslangic_tarihi  DATE         NOT NULL,
    bitis_tarihi      DATE,
    durum             VARCHAR(12)  NOT NULL DEFAULT 'planlandi',

    CONSTRAINT pk_staj               PRIMARY KEY (staj_id),
    CONSTRAINT uq_staj_basvuru       UNIQUE (basvuru_id),
    CONSTRAINT ck_staj_bitis_tarihi  CHECK (bitis_tarihi IS NULL OR bitis_tarihi >= baslangic_tarihi),
    CONSTRAINT ck_staj_durum         CHECK (durum IN ('planlandi', 'devam_ediyor', 'tamamlandi', 'iptal')),
    CONSTRAINT fk_staj_basvuru       FOREIGN KEY (basvuru_id)
        REFERENCES basvuru (basvuru_id) ON DELETE RESTRICT
);

COMMENT ON TABLE  staj            IS 'Kabul edilen başvurudan oluşan staj (İK-23, İK-24). Öğrenci/pozisyon/firma başvuru üzerinden türetilir (3NF).';
COMMENT ON COLUMN staj.basvuru_id IS 'Bir başvurudan en fazla bir staj (1:0..1); başvuru durumu kabul olmalı.';
COMMENT ON COLUMN staj.durum      IS 'planlandi → devam_ediyor → tamamlandi | iptal. Stajlar silinmez, iptal edilir. tamamlandi/iptal sonlanmıştır, değiştirilemez (İK-52).';

-- =============================================================================
-- 7. İş kuralı trigger'ları
-- =============================================================================
-- Birden fazla tabloya veya aynı tablonun diğer satırlarına bakan kurallar
-- CHECK ile ifade edilemez; sözlükte "TRG" / "TRG / APP" olarak işaretli
-- kurallardan aktör bilgisi (işlemi KİMİN yaptığı) gerektirmeyenler burada
-- zorlanır. Uygulama katmanı aynı kuralları kullanıcı dostu mesajla önceden
-- kontrol etmelidir; trigger'lar son savunma hattıdır (NFR-04).
--
-- Eşzamanlılık: Kontrol edilen üst satır (pozisyon, firma, başvuru ...)
-- FOR SHARE ile kilitlenir. Böylece kontrol ile commit arasında başka bir
-- transaction o satırı değiştiremez (ör. pozisyon tam başvuru anında
-- pasifleştirilemez). FK kontrolünün aldığı FOR KEY SHARE kilidi anahtar
-- dışı UPDATE'leri engellemediği için bu ek kilit gereklidir.
--
-- Hata kodları: kural ihlali 'check_violation' (23514), onaylı kaydın
-- silinmesi 'restrict_violation' (23001). Uygulama SQLSTATE'e göre ayırt
-- edip kullanıcıya kendi mesajını gösterebilir (NFR-08).
--
-- No-op UPDATE: "BEFORE UPDATE OF kolon" trigger'ı, kolon SET listesinde
-- geçtiği anda (değer değişmese bile) tetiklenir. ORM'ler tüm kolonları
-- SET ettiği için her fonksiyon önce gerçekten değişiklik olup olmadığına
-- bakar; aksi halde zararsız güncellemeler (ör. kapanmış pozisyonun
-- başvurusuna not eklemek) reddedilirdi.
--
-- search_path: Fonksiyonlar "public, pg_temp" ile sabitlenir. pg_temp
-- sonda olmazsa, oturum kendi geçici tablosunu (ör. sahte bir "staj")
-- oluşturup kural sorgularını ona yönlendirebilirdi.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- İK-28: Rol profili yalnızca ilgili roldeki kullanıcıya bağlanabilir.
-- Beklenen rol trigger argümanıyla verilir (koordinator/ogrenci/firma).
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik28_profil_rol_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_rol  kullanici.rol%TYPE;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.kullanici_id IS NOT DISTINCT FROM OLD.kullanici_id THEN
        RETURN NEW;
    END IF;

    SELECT k.rol
      INTO v_rol
      FROM kullanici AS k
     WHERE k.kullanici_id = NEW.kullanici_id
       FOR SHARE;

    -- Kullanıcı yoksa kararı FK kısıtına bırak (daha doğru hata mesajı verir)
    IF FOUND AND v_rol <> TG_ARGV[0] THEN
        RAISE EXCEPTION 'İK-28: % profili yalnızca rolü "%" olan kullanıcıya bağlanabilir (kullanici_id=%, rol=%)',
                        TG_TABLE_NAME, TG_ARGV[0], NEW.kullanici_id, v_rol
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik28_profil_rol_kontrol() IS 'İK-28: rol profili (koordinator/ogrenci/firma) yalnızca aynı roldeki kullanıcıya bağlanır.';

CREATE TRIGGER trg_koordinator_ik28_rol
    BEFORE INSERT OR UPDATE OF kullanici_id ON koordinator
    FOR EACH ROW EXECUTE FUNCTION fn_ik28_profil_rol_kontrol('koordinator');

CREATE TRIGGER trg_ogrenci_ik28_rol
    BEFORE INSERT OR UPDATE OF kullanici_id ON ogrenci
    FOR EACH ROW EXECUTE FUNCTION fn_ik28_profil_rol_kontrol('ogrenci');

CREATE TRIGGER trg_firma_ik28_rol
    BEFORE INSERT OR UPDATE OF kullanici_id ON firma
    FOR EACH ROW EXECUTE FUNCTION fn_ik28_profil_rol_kontrol('firma');

-- Kuralın diğer yönü: profili olan bir hesabın rolü sonradan değiştirilirse
-- profil yanlış role bağlı kalırdı. Bu yüzden rol değişikliği de denetlenir.
CREATE FUNCTION fn_ik28_rol_degisikligi_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM koordinator WHERE kullanici_id = OLD.kullanici_id)
       OR EXISTS (SELECT 1 FROM ogrenci WHERE kullanici_id = OLD.kullanici_id)
       OR EXISTS (SELECT 1 FROM firma   WHERE kullanici_id = OLD.kullanici_id)
    THEN
        RAISE EXCEPTION 'İK-28: Rol profili bulunan hesabın rolü değiştirilemez (kullanici_id=%, % → %)',
                        OLD.kullanici_id, OLD.rol, NEW.rol
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik28_rol_degisikligi_kontrol() IS 'İK-28: profili olan hesabın rolü değiştirilemez.';

CREATE TRIGGER trg_kullanici_ik28_rol_degisikligi
    BEFORE UPDATE OF rol ON kullanici
    FOR EACH ROW
    WHEN (NEW.rol IS DISTINCT FROM OLD.rol)
    EXECUTE FUNCTION fn_ik28_rol_degisikligi_kontrol();

-- -----------------------------------------------------------------------------
-- İK-39: Sektörü seçilmemiş (NULL) firma pozisyon açamaz.
-- Yeni pozisyonda, pozisyon başka firmaya taşınırken ve pasif pozisyon
-- yeniden açılırken (aktif_mi FALSE → TRUE) kontrol edilir.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik39_firma_sektor_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sektor_id  firma.sektor_id%TYPE;
BEGIN
    IF TG_OP = 'UPDATE'
       AND NEW.firma_id = OLD.firma_id
       AND NOT (NEW.aktif_mi AND NOT OLD.aktif_mi)
    THEN
        RETURN NEW;
    END IF;

    SELECT f.sektor_id
      INTO v_sektor_id
      FROM firma AS f
     WHERE f.firma_id = NEW.firma_id
       FOR SHARE;

    IF FOUND AND v_sektor_id IS NULL THEN
        RAISE EXCEPTION 'İK-39: Sektörü seçilmemiş firma pozisyon açamaz (firma_id=%)', NEW.firma_id
              USING ERRCODE = 'check_violation',
                    HINT    = 'Önce firma profilinden sektör seçilmelidir.';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik39_firma_sektor_kontrol() IS 'İK-39: sektörü NULL olan firma pozisyon açamaz / yeniden açamaz.';

CREATE TRIGGER trg_pozisyon_ik39_firma_sektor
    BEFORE INSERT OR UPDATE OF firma_id, aktif_mi ON pozisyon
    FOR EACH ROW EXECUTE FUNCTION fn_ik39_firma_sektor_kontrol();

-- Kuralın diğer yönü: aktif pozisyonu olan firmanın sektörü sonradan
-- NULL yapılırsa, "sektörsüz firmanın açık pozisyonu" oluşurdu ve sektör
-- analizleri (İK-41) bu pozisyonları kaybederdi.
CREATE FUNCTION fn_ik39_sektor_kaldirma_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM pozisyon WHERE firma_id = OLD.firma_id AND aktif_mi) THEN
        RAISE EXCEPTION 'İK-39: Aktif pozisyonu olan firmanın sektörü kaldırılamaz (firma_id=%)', OLD.firma_id
              USING ERRCODE = 'check_violation',
                    HINT    = 'Önce pozisyonlar pasifleştirilmeli veya başka bir sektör seçilmelidir.';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik39_sektor_kaldirma_kontrol() IS 'İK-39 (ters yön): aktif pozisyonu olan firmanın sektörü NULL yapılamaz.';

CREATE TRIGGER trg_firma_ik39_sektor_kaldirma
    BEFORE UPDATE OF sektor_id ON firma
    FOR EACH ROW
    WHEN (OLD.sektor_id IS NOT NULL AND NEW.sektor_id IS NULL)
    EXECUTE FUNCTION fn_ik39_sektor_kaldirma_kontrol();

-- -----------------------------------------------------------------------------
-- İK-04: Yeni yetkinlik kaydının seviyesi, o yetkinlikteki mevcut en yüksek
-- SAYILAN kaydın seviyesinden yüksek olmalıdır.
-- Sayılan kayıt (sözlük 3.5 ve İK-47):
--   firma_durum = 'onaylandi'                                  → sayılır
--   firma_durum = 'reddedildi'                                 → sayılmaz
--   firma_durum = 'yok' ve koordinator_durum <> 'reddedildi'   → sayılır
-- Anahtar alanlar (öğrenci, yetkinlik, seviye) UPDATE ile değiştirilirse de
-- kural atlatılamasın diye aynı kontrol çalışır. Aynı şekilde kaydı SAYILMAYAN
-- durumdan SAYILAN duruma geçiren durum değişiklikleri de denetlenir
-- (koordinator_durum reddedildi → bekliyor, firma_durum reddedildi → yok ...):
-- aksi halde reddedilmiş düşük seviyeli kayıt, yüksek seviye varken "geri
-- alınarak" kuralı atlatırdı. Sayılan → sayılan (örn. bekliyor → onaylandi)
-- veya sayılmayan → sayılmayan geçişler yeni bir çakışma doğurmaz; atlanır.
-- Uygulama bu geçişi zaten önceden denetleyip 409 verir (reddi geri alma);
-- trigger yalnızca doğrudan SQL / mantık hatasına karşı savunmadır.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik04_seviye_artisi_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_en_yuksek  seviye.seviye_id%TYPE;
BEGIN
    -- Kayıt sayılıyor mu? (sözlük 3.5 / İK-47): firma onaylı veya firma karar vermemiş ve koordinatör reddetmemiş.
    -- Yalnızca UPDATE'te "eskiden sayılmıyordu, şimdi sayılıyor" geçişi önemlidir.
    IF TG_OP = 'UPDATE'
       AND (NEW.ogrenci_id, NEW.yetkinlik_id, NEW.seviye_id)
           IS NOT DISTINCT FROM (OLD.ogrenci_id, OLD.yetkinlik_id, OLD.seviye_id)
       AND NOT (    NOT (OLD.firma_durum = 'onaylandi'
                         OR (OLD.firma_durum = 'yok' AND OLD.koordinator_durum <> 'reddedildi'))
                AND     (NEW.firma_durum = 'onaylandi'
                         OR (NEW.firma_durum = 'yok' AND NEW.koordinator_durum <> 'reddedildi')))
    THEN
        RETURN NEW;
    END IF;

    -- Aynı öğrenci için eşzamanlı iki ekleme ikisi de "en yüksek benim"
    -- sonucunu görüp geçebilirdi. Öğrenci satırını kilitleyerek bu
    -- eklemeleri sıraya sokuyoruz. FOR NO KEY UPDATE, FK kontrollerinin
    -- aldığı FOR KEY SHARE ile çakışmaz; başka tablolara yazmayı engellemez.
    -- READ COMMITTED (PostgreSQL varsayılanı) varsayılır: kilit beklendikten
    -- sonraki SELECT, öteki transaction'ın commit ettiği kaydı görür.
    -- REPEATABLE READ/SERIALIZABLE'da eşzamanlı ekleme serileştirme hatası
    -- (40001) ile sonuçlanır; uygulama yeniden denemelidir.
    PERFORM 1
       FROM ogrenci
      WHERE ogrenci_id = NEW.ogrenci_id
        FOR NO KEY UPDATE;

    SELECT max(oy.seviye_id)
      INTO v_en_yuksek
      FROM ogrenci_yetkinlik AS oy
     WHERE oy.ogrenci_id   = NEW.ogrenci_id
       AND oy.yetkinlik_id = NEW.yetkinlik_id
       AND oy.ogrenci_yetkinlik_id <> NEW.ogrenci_yetkinlik_id
       AND (    oy.firma_durum = 'onaylandi'
            OR (oy.firma_durum = 'yok' AND oy.koordinator_durum <> 'reddedildi'));

    IF v_en_yuksek IS NOT NULL AND NEW.seviye_id <= v_en_yuksek THEN
        RAISE EXCEPTION 'İK-04: Yeni seviye (%) bu yetkinlikteki mevcut en yüksek sayılan seviyeden (%) yüksek olmalıdır (ogrenci_id=%, yetkinlik_id=%)',
                        NEW.seviye_id, v_en_yuksek, NEW.ogrenci_id, NEW.yetkinlik_id
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik04_seviye_artisi_kontrol() IS 'İK-04: yeni seviye, sayılan (reddedilmemiş) en yüksek seviyeden büyük olmalı.';

CREATE TRIGGER trg_ogrenci_yetkinlik_ik04_seviye
    BEFORE INSERT OR UPDATE OF ogrenci_id, yetkinlik_id, seviye_id, koordinator_durum, firma_durum ON ogrenci_yetkinlik
    FOR EACH ROW EXECUTE FUNCTION fn_ik04_seviye_artisi_kontrol();

-- -----------------------------------------------------------------------------
-- İK-06: Sayılan onaylı yetkinlik kaydı silinemez: firma onaylı kayıt veya
-- firmanın reddetmediği koordinatör onaylı kayıt. Firmanın reddettiği kayıt
-- koordinatör onaylı olsa bile hiçbir hesapta sayılmaz (İK-47); öğrenci onu
-- silip yeniden ekleyebilir (İK-46).
-- İstisna: Öğrencinin kendisi silindiğinde ON DELETE CASCADE ile gelen
-- silme (sözlük Bölüm 4). Bu durumda üst öğrenci satırı aynı transaction'da
-- zaten silinmiş olduğundan sorguda görünmez; bu sayede cascade ile doğrudan
-- silme birbirinden ayırt edilir.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik06_onayli_kayit_silme_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF (   OLD.firma_durum = 'onaylandi'
        OR (OLD.koordinator_durum = 'onaylandi' AND OLD.firma_durum <> 'reddedildi'))
       AND EXISTS (SELECT 1 FROM ogrenci WHERE ogrenci_id = OLD.ogrenci_id)
    THEN
        RAISE EXCEPTION 'İK-06: Koordinatör veya firma onayı olan yetkinlik kaydı silinemez (ogrenci_yetkinlik_id=%)',
                        OLD.ogrenci_yetkinlik_id
              USING ERRCODE = 'restrict_violation',
                    HINT    = 'Önce onay kararı geri alınmalıdır (İK-36, İK-37, İK-38).';
    END IF;

    RETURN OLD;
END;
$$;

COMMENT ON FUNCTION fn_ik06_onayli_kayit_silme_kontrol() IS 'İK-06: firma onaylı veya firma reddi olmayan koordinatör onaylı kayıt silinemez (öğrenci silinmesinden gelen CASCADE hariç).';

CREATE TRIGGER trg_ogrenci_yetkinlik_ik06_silme
    BEFORE DELETE ON ogrenci_yetkinlik
    FOR EACH ROW EXECUTE FUNCTION fn_ik06_onayli_kayit_silme_kontrol();

-- -----------------------------------------------------------------------------
-- İK-11: Firma yalnızca kendi pozisyonlarından birinde durumu
-- 'devam_ediyor' veya 'tamamlandi' olan stajı bulunan öğrencinin
-- kayıtlarına karar verebilir.
-- Yalnızca firma kararı yeni verildiğinde veya değiştiğinde kontrol edilir;
-- karar geri alma ('yok') her zaman serbesttir (İK-37). Böylece staj sonradan
-- iptal edilse bile geçmiş karar, kayıttaki diğer güncellemeleri kilitlemez.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik11_firma_karar_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.firma_durum = 'yok' OR NEW.onaylayan_firma_id IS NULL THEN
        -- Karar yok / geri alındı; alan tutarlılığını CHECK kısıtı denetler
        RETURN NEW;
    END IF;

    -- Bir firma başka firmanın kararını doğrudan ezemez: önce karar sahibi
    -- firma kararını geri almalı (İK-37), sonra yeni karar verilebilir.
    IF TG_OP = 'UPDATE'
       AND OLD.firma_durum <> 'yok'
       AND NEW.onaylayan_firma_id IS DISTINCT FROM OLD.onaylayan_firma_id
    THEN
        RAISE EXCEPTION 'İK-37: Başka bir firmanın verdiği karar değiştirilemez; önce karar geri alınmalıdır (ogrenci_yetkinlik_id=%, karar veren firma_id=%)',
                        OLD.ogrenci_yetkinlik_id, OLD.onaylayan_firma_id
              USING ERRCODE = 'check_violation';
    END IF;

    IF TG_OP = 'UPDATE'
       AND NEW.firma_durum        = OLD.firma_durum
       AND NEW.onaylayan_firma_id IS NOT DISTINCT FROM OLD.onaylayan_firma_id
       AND NEW.ogrenci_id         = OLD.ogrenci_id
    THEN
        RETURN NEW;
    END IF;

    PERFORM 1
       FROM staj     AS s
       JOIN basvuru  AS b ON b.basvuru_id  = s.basvuru_id
       JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id
      WHERE b.ogrenci_id = NEW.ogrenci_id
        AND p.firma_id   = NEW.onaylayan_firma_id
        AND s.durum IN ('devam_ediyor', 'tamamlandi')
      LIMIT 1
        FOR SHARE OF s;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'İK-11: Firma yalnızca kendisinde stajı devam eden veya tamamlanan öğrencinin yetkinliğine karar verebilir (firma_id=%, ogrenci_id=%)',
                        NEW.onaylayan_firma_id, NEW.ogrenci_id
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik11_firma_karar_kontrol() IS 'İK-11: firma kararı yalnızca firmada devam eden/tamamlanan stajı olan öğrenciye verilebilir.';

CREATE TRIGGER trg_ogrenci_yetkinlik_ik11_firma_karar
    BEFORE INSERT OR UPDATE OF firma_durum, onaylayan_firma_id, ogrenci_id ON ogrenci_yetkinlik
    FOR EACH ROW EXECUTE FUNCTION fn_ik11_firma_karar_kontrol();

-- -----------------------------------------------------------------------------
-- İK-18: Öğrenci yalnızca aktif pozisyona başvurabilir.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik18_aktif_pozisyon_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_aktif_mi  pozisyon.aktif_mi%TYPE;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.pozisyon_id IS NOT DISTINCT FROM OLD.pozisyon_id THEN
        RETURN NEW;
    END IF;

    -- FOR SHARE: başvuru commit edilene kadar pozisyon pasifleştirilemez;
    -- aksi halde İK-48'deki toplu ret bu başvuruyu kaçırabilirdi.
    SELECT p.aktif_mi
      INTO v_aktif_mi
      FROM pozisyon AS p
     WHERE p.pozisyon_id = NEW.pozisyon_id
       FOR SHARE;

    IF FOUND AND NOT v_aktif_mi THEN
        RAISE EXCEPTION 'İK-18: Pasif pozisyona başvuru yapılamaz (pozisyon_id=%)', NEW.pozisyon_id
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik18_aktif_pozisyon_kontrol() IS 'İK-18: başvuru yalnızca aktif pozisyona yapılır.';

CREATE TRIGGER trg_basvuru_ik18_aktif_pozisyon
    BEFORE INSERT OR UPDATE OF pozisyon_id ON basvuru
    FOR EACH ROW EXECUTE FUNCTION fn_ik18_aktif_pozisyon_kontrol();

-- -----------------------------------------------------------------------------
-- İK-23: Staj yalnızca durumu 'kabul' olan başvurudan oluşturulabilir.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik23_staj_basvuru_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_durum  basvuru.durum%TYPE;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.basvuru_id IS NOT DISTINCT FROM OLD.basvuru_id THEN
        RETURN NEW;
    END IF;

    -- Staj oluştuktan sonra başka başvuruya TAŞINAMAZ: taşıma, eski başvurunun İK-22/İK-23 durumunu ve
    -- yeni başvurunun İK-51 kapanışını tutarsız bırakırdı. (Mesaj, uygulamanın pg-error-map eşlemesindeki
    -- /yalnızca kabul edilmiş başvurudan/ kalıbını taşır: 500'e düşmez, 422 verir.) Yetki katmanından (roller.sql sütun düzeyi
    -- UPDATE) bağımsız ikinci savunma hattıdır; yanlış başvuruya açılan staj silinip yeniden oluşturulmalıdır.
    IF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'İK-23: Staj yalnızca kabul edilmiş başvurudan oluşturulabilir; oluşmuş stajın başvurusu değiştirilemez (staj_id=%, basvuru_id % → %)',
                        OLD.staj_id, OLD.basvuru_id, NEW.basvuru_id
              USING ERRCODE = 'check_violation';
    END IF;

    SELECT b.durum
      INTO v_durum
      FROM basvuru AS b
     WHERE b.basvuru_id = NEW.basvuru_id
       FOR SHARE;

    IF FOUND AND v_durum <> 'kabul' THEN
        RAISE EXCEPTION 'İK-23: Staj yalnızca kabul edilmiş başvurudan oluşturulabilir (basvuru_id=%, durum=%)',
                        NEW.basvuru_id, v_durum
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik23_staj_basvuru_kontrol() IS 'İK-23: staj yalnızca kabul edilmiş başvurudan oluşur; staj.basvuru_id sonradan değiştirilemez.';

CREATE TRIGGER trg_staj_ik23_kabul_basvuru
    BEFORE INSERT OR UPDATE OF basvuru_id ON staj
    FOR EACH ROW EXECUTE FUNCTION fn_ik23_staj_basvuru_kontrol();

-- Kuralın diğer yönü: stajı oluşmuş başvurunun durumu 'kabul' dışına
-- çekilirse İK-23 ihlal edilmiş olurdu. Staj sonlandırılacaksa staj
-- durumu 'iptal' yapılır (FR-22: stajlar silinmez, iptal edilir).
-- Tek istisna kabul → kapandi geçişidir; onu İK-51 trigger'ı denetler.
CREATE FUNCTION fn_ik23_kabul_geri_alma_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM staj WHERE basvuru_id = OLD.basvuru_id) THEN
        RAISE EXCEPTION 'İK-23: Stajı oluşturulmuş başvurunun kabul durumu değiştirilemez (basvuru_id=%, kabul → %)',
                        OLD.basvuru_id, NEW.durum
              USING ERRCODE = 'check_violation',
                    HINT    = 'Staj sonlandırılacaksa staj durumu iptal yapılmalıdır.';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik23_kabul_geri_alma_kontrol() IS 'İK-23: stajı olan başvurunun kabul durumu geri alınamaz.';

CREATE TRIGGER trg_basvuru_ik23_kabul_geri_alma
    BEFORE UPDATE OF durum ON basvuru
    FOR EACH ROW
    WHEN (OLD.durum = 'kabul' AND NEW.durum NOT IN ('kabul', 'kapandi'))
    EXECUTE FUNCTION fn_ik23_kabul_geri_alma_kontrol();

-- -----------------------------------------------------------------------------
-- İK-51: Staj sonlandığında (tamamlandi veya iptal) başvurusu aynı işlemde
-- 'kapandi' olur. Kapanan başvuru etkin sayılmaz (uq_basvuru_etkin); öğrenci
-- aynı pozisyona yeniden başvurabilir. Kabul kararının tarihi ve açıklaması
-- korunur.
-- Tasarım notu: 'kapandi' bilgisi staj.durum'dan türetilebilir; ancak kısmi
-- benzersiz indeks başka tabloya bakamadığı için başvuru satırında tutulur
-- ve yalnızca bu trigger tarafından yazılır (08-normalizasyon.md, Bölüm 7).
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik51_staj_sonu_basvuru_kapat()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    UPDATE basvuru
       SET durum = 'kapandi'
     WHERE basvuru_id = NEW.basvuru_id
       AND durum      = 'kabul';

    RETURN NULL;   -- AFTER trigger: dönüş değeri kullanılmaz
END;
$$;

COMMENT ON FUNCTION fn_ik51_staj_sonu_basvuru_kapat() IS 'İK-51: staj tamamlandi/iptal olunca başvurusu kapandi olur.';

CREATE TRIGGER trg_staj_ik51_basvuru_kapat
    AFTER INSERT OR UPDATE OF durum ON staj
    FOR EACH ROW
    WHEN (NEW.durum IN ('tamamlandi', 'iptal'))
    EXECUTE FUNCTION fn_ik51_staj_sonu_basvuru_kapat();

-- 'kapandi' yalnızca yukarıdaki yoldan oluşabilir: başvuru bu duruma
-- doğrudan eklenemez, kabul dışındaki bir durumdan veya stajı sonlanmamış
-- bir kabulden geçemez; kapanan başvuru başka duruma dönemez.
CREATE FUNCTION fn_ik51_basvuru_kapanma_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.durum IS NOT DISTINCT FROM OLD.durum THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.durum = 'kapandi' THEN
        RAISE EXCEPTION 'İK-51: Kapanmış başvurunun durumu değiştirilemez (basvuru_id=%, kapandi → %)',
                        OLD.basvuru_id, NEW.durum
              USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.durum = 'kapandi' AND NOT (
           TG_OP = 'UPDATE'
       AND OLD.durum = 'kabul'
       AND EXISTS (SELECT 1
                     FROM staj AS s
                    WHERE s.basvuru_id = NEW.basvuru_id
                      AND s.durum IN ('tamamlandi', 'iptal')))
    THEN
        RAISE EXCEPTION 'İK-51: Başvuru yalnızca stajı sonlanmış (tamamlandi/iptal) kabul başvurusundan kapanabilir (basvuru_id=%)',
                        NEW.basvuru_id
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION fn_ik51_basvuru_kapanma_kontrol() IS 'İK-51: kapandi durumu yalnızca stajı sonlanmış kabul başvurusundan oluşur ve geri alınamaz.';

CREATE TRIGGER trg_basvuru_ik51_kapanma
    BEFORE INSERT OR UPDATE OF durum ON basvuru
    FOR EACH ROW EXECUTE FUNCTION fn_ik51_basvuru_kapanma_kontrol();

-- -----------------------------------------------------------------------------
-- İK-52: Sonlanmış staj (tamamlandi veya iptal) başka bir duruma geçemez.
-- Aksi halde staj yeniden açılırken başvurusu 'kapandi' kalır ve öğrencinin
-- aynı pozisyondaki yeni başvurusuyla birlikte iki etkin kayıt oluşurdu.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik52_sonlanmis_staj_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'İK-52: Sonlanmış staj başka bir duruma geçemez (staj_id=%, % → %)',
                    OLD.staj_id, OLD.durum, NEW.durum
          USING ERRCODE = 'check_violation';
END;
$$;

COMMENT ON FUNCTION fn_ik52_sonlanmis_staj_kontrol() IS 'İK-52: tamamlandi/iptal staj başka duruma geçemez.';

CREATE TRIGGER trg_staj_ik52_sonlanmis
    BEFORE UPDATE OF durum ON staj
    FOR EACH ROW
    WHEN (OLD.durum IN ('tamamlandi', 'iptal') AND NEW.durum IS DISTINCT FROM OLD.durum)
    EXECUTE FUNCTION fn_ik52_sonlanmis_staj_kontrol();

-- -----------------------------------------------------------------------------
-- İK-22: Başvuru kabul edildiğinde staj kaydı aynı işlemde oluşturulur.
-- Kabul (UPDATE basvuru) ve staj (INSERT staj) iki ayrı komuttur ve İK-23
-- gereği önce kabul gelir; bu yüzden kontrol satır anında değil, COMMIT
-- anında yapılır (DEFERRABLE INITIALLY DEFERRED constraint trigger).
-- Commit anına kadar başvuru başka bir duruma geçmiş olabileceğinden
-- güncel satır yeniden okunur.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik22_kabul_staj_kontrol()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM basvuru WHERE basvuru_id = NEW.basvuru_id AND durum = 'kabul')
       AND NOT EXISTS (SELECT 1 FROM staj WHERE basvuru_id = NEW.basvuru_id)
    THEN
        RAISE EXCEPTION 'İK-22: Kabul edilen başvurunun staj kaydı aynı işlemde oluşturulmalıdır (basvuru_id=%)',
                        NEW.basvuru_id
              USING ERRCODE = 'check_violation';
    END IF;

    RETURN NULL;   -- AFTER trigger: dönüş değeri kullanılmaz
END;
$$;

COMMENT ON FUNCTION fn_ik22_kabul_staj_kontrol() IS 'İK-22: kabul edilen başvurunun stajı aynı transaction içinde oluşmalı (COMMIT anında kontrol).';

CREATE CONSTRAINT TRIGGER trg_basvuru_ik22_kabul_staj
    AFTER INSERT OR UPDATE OF durum ON basvuru
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    WHEN (NEW.durum = 'kabul')
    EXECUTE FUNCTION fn_ik22_kabul_staj_kontrol();

-- -----------------------------------------------------------------------------
-- İK-45: Pasifleşen hesabın açık oturumları düşer.
-- Pasifleştirmenin birden fazla yolu vardır (firma pasifleştirme, ileride öğrenci/koordinatör
-- pasifleştirme, doğrudan SQL); trigger hepsini tek noktada kapsar. Yeniden aktifleştirilen hesap
-- eski oturumlarıyla geri dönmez, çünkü satırlar silinmiştir.
-- -----------------------------------------------------------------------------
CREATE FUNCTION fn_ik45_oturum_iptal()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    DELETE FROM oturum WHERE kullanici_id = NEW.kullanici_id;
    RETURN NULL;   -- AFTER trigger: dönüş değeri kullanılmaz
END;
$$;

COMMENT ON FUNCTION fn_ik45_oturum_iptal() IS 'İK-45: hesap pasifleşince (TRUE→FALSE) kullanıcının tüm oturumlarını siler.';

CREATE TRIGGER trg_kullanici_ik45_oturum_iptal
    AFTER UPDATE OF aktif_mi ON kullanici
    FOR EACH ROW
    WHEN (OLD.aktif_mi AND NOT NEW.aktif_mi)
    EXECUTE FUNCTION fn_ik45_oturum_iptal();

COMMIT;
