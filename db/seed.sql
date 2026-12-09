-- =============================================================================
-- Staj ve Sektör Yetkinlik Haritası — Sentetik örnek veri
-- Hedef     : PostgreSQL 16, db/schema.sql'den sonra çalıştırılır
--               psql -v ON_ERROR_STOP=1 -d <db> -f db/seed.sql
-- =============================================================================
-- UYARI: Bu dosya YALNIZCA YEREL GELİŞTİRME VE DEMO İÇİNDİR.
--   * Tüm kişi, firma ve numaralar uydurmadır; gerçek kişi verisi yoktur (NFR-09).
--     E-posta ve web alan adları RFC 2606 ile ayrılmış .example alanlarıdır
--     (ornek-universite.example, <firma>.example.com); gerçek bir sunucuya gitmez.
--   * Tüm demo hesaplar aynı şifreyi kullanır:  StajDemo2026!
--     Şifre bcrypt (pgcrypto crypt + gen_salt('bf', 10)) ile BİR KEZ hash'lenir
--     ve tüm hesaplarda aynı hash kullanılır. Gerçek sistemde her hesabın
--     kendi tuzu olur; burada yalnızca demo verisi olduğu ve kurulumu
--     hızlandırdığı (her bcrypt hesabı ~60 ms) için bilinçli tercih edilmiştir.
--     Bu dosya hiçbir paylaşılan/yayındaki ortamda çalıştırılmamalıdır.
--
-- Veri iki katmandan oluşur:
--   1. Çekirdek demo verisi (elle yazılmış): koordinatörler, sektörler,
--      yetkinlikler, tüm firmalar ve pozisyonlar, adlandırılmış 8 öğrenci
--      (ogrenci001 – ogrenci008). Boşluk analizinin dört sonucu, İK-47,
--      ret sonrası yeniden başvuru, İK-48/49/50 örnekleri bu öğrencilerdedir.
--   2. Hacim verisi (deterministik üretim): ogrenci009 – ogrenci200 ve
--      onların yetkinlik/başvuru/staj kayıtları. NFR-07 alt sınırları
--      (≥200 öğrenci, ≥50 pozisyon, ≥2000 öğrenci–yetkinlik) için üretilir.
--      random() yerine öğrenci sırası (i) üzerinden modüler aritmetik
--      kullanılır: her kurulumda birebir aynı veri oluşur, plan/sıra
--      değişikliklerinden etkilenmez.
--
-- Kimlikler hiçbir yerde elle yazılmaz; ilişkiler doğal anahtarlarla
-- (kullanici_adi, yetkinlik adı, firma + pozisyon başlığı ...) kurulur.
-- Kimlik üreten her INSERT ... SELECT doğal anahtarla tam sıralanır; metin
-- anahtarlarında COLLATE "C" kullanılır. Böylece üretilen kimlikler ve
-- deterministik veri, kurulumun varsayılan dilinden (tr-TR, en-US ...)
-- bağımsız olarak her seferinde aynıdır.
-- Ara listeler ON COMMIT DROP geçici tablolarda tutulur; transaction
-- bitince kendiliğinden silinir.
-- =============================================================================

SET client_encoding = 'UTF8';

BEGIN;

-- Tarih aritmetiği (gün ekleme, tarih + saat) oturum saat dilimine göre
-- yorumlanır. Sabit dilim, verinin her ortamda birebir aynı çıkmasını sağlar.
SET LOCAL TIME ZONE 'Europe/Istanbul';

-- pgcrypto: crypt() + gen_salt('bf') ile bcrypt uyumlu ($2a$) hash üretir.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TEMP TABLE tmp_ayar ON COMMIT DROP AS
    SELECT crypt('StajDemo2026!', gen_salt('bf', 10)) AS demo_hash;

-- =============================================================================
-- 1. Koordinatörler
-- =============================================================================
-- İlk koordinatörler seed ile açılır (İK-31). gakinci, mevcut bir koordinatör
-- tarafından geçici şifreyle yeni açılmış hesabı temsil eder (İK-32) ve
-- henüz öğrencisi yoktur: İK-33'e göre bir sonraki öğrenci ona atanır.

INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol, sifre_degistirilmeli, olusturma_tarihi)
SELECT v.kullanici_adi, v.eposta, a.demo_hash, 'koordinator',
       v.sifre_degistirilmeli, v.olusturma_tarihi
  FROM (VALUES
        ('skaraca',   'selin.karaca@ornek-universite.example',   FALSE, TIMESTAMPTZ '2025-09-01 09:00+03'),
        ('maydemir',  'murat.aydemir@ornek-universite.example',  FALSE, TIMESTAMPTZ '2025-09-01 09:30+03'),
        ('edemirtas', 'elif.demirtas@ornek-universite.example',  FALSE, TIMESTAMPTZ '2025-09-02 10:00+03'),
        ('bsoylu',    'burak.soylu@ornek-universite.example',    FALSE, TIMESTAMPTZ '2025-09-03 11:00+03'),
        ('gakinci',   'gizem.akinci@ornek-universite.example',   TRUE,  TIMESTAMPTZ '2026-11-20 14:00+03')
       ) AS v (kullanici_adi, eposta, sifre_degistirilmeli, olusturma_tarihi)
 CROSS JOIN tmp_ayar AS a
 ORDER BY v.olusturma_tarihi, v.kullanici_adi COLLATE "C";

INSERT INTO koordinator (kullanici_id, ad, soyad, unvan, bolum)
SELECT k.kullanici_id, v.ad, v.soyad, v.unvan, v.bolum
  FROM (VALUES
        ('skaraca',   'Selin', 'Karaca',   'Dr. Öğr. Üyesi', 'Bilgisayar Mühendisliği'),
        ('maydemir',  'Murat', 'Aydemir',  'Öğr. Gör.',      'Yazılım Mühendisliği'),
        ('edemirtas', 'Elif',  'Demirtaş', 'Doç. Dr.',       'Bilgisayar Mühendisliği'),
        ('bsoylu',    'Burak', 'Soylu',    'Öğr. Gör.',      'Yönetim Bilişim Sistemleri'),
        ('gakinci',   'Gizem', 'Akıncı',   'Arş. Gör. Dr.',  'Elektrik-Elektronik Mühendisliği')
       ) AS v (kullanici_adi, ad, soyad, unvan, bolum)
  JOIN kullanici AS k ON k.kullanici_adi = v.kullanici_adi
 ORDER BY k.kullanici_id;

-- =============================================================================
-- 2. Sektörler
-- =============================================================================
-- 'Enerji Teknolojileri' bir firma talebinin onayıyla eklenmiştir (bkz. bölüm 6).

INSERT INTO sektor (ad, aciklama) VALUES
    ('Yazılım',               'Ürün ve hizmet odaklı yazılım geliştirme firmaları'),
    ('Finans Teknolojileri',  'Ödeme sistemleri, bankacılık ve sigorta teknolojileri'),
    ('Savunma Sanayii',       'Gömülü sistemler, simülasyon ve savunma yazılımları'),
    ('E-Ticaret',             'Pazaryeri, lojistik ve çevrim içi perakende'),
    ('Sağlık Teknolojileri',  'Hastane bilgi sistemleri ve medikal yazılımlar'),
    ('Oyun Geliştirme',       'Mobil, PC ve konsol oyun stüdyoları'),
    ('Enerji Teknolojileri',  'Yenilenebilir enerji, akıllı şebeke ve izleme sistemleri');

-- =============================================================================
-- 3. Yetkinlik kategorileri ve yetkinlik havuzu
-- =============================================================================

INSERT INTO yetkinlik_kategori (ad) VALUES
    ('Programlama Dili'),
    ('Veri Tabanı'),
    ('Framework'),
    ('Araç'),
    ('Bulut ve DevOps'),
    ('Yumuşak Beceri');

-- Rust ve GraphQL firma talepleriyle havuza eklenmiştir (bkz. bölüm 6).
INSERT INTO yetkinlik (kategori_id, ad, aciklama)
SELECT yk.kategori_id, v.ad, v.aciklama
  FROM (VALUES
        ('Programlama Dili', 'Python',            'Genel amaçlı programlama dili'),
        ('Programlama Dili', 'Java',              'Nesne yönelimli, JVM tabanlı dil'),
        ('Programlama Dili', 'JavaScript',        'Web ve Node.js ekosisteminin dili'),
        ('Programlama Dili', 'TypeScript',        'Tip güvenli JavaScript üst kümesi'),
        ('Programlama Dili', 'C#',                '.NET platformunun ana dili'),
        ('Programlama Dili', 'C++',               'Sistem ve gömülü programlama dili'),
        ('Programlama Dili', 'Go',                'Eşzamanlılık odaklı derlenen dil'),
        ('Programlama Dili', 'Kotlin',            'Android ve JVM için modern dil'),
        ('Programlama Dili', 'Swift',             'iOS uygulama geliştirme dili'),
        ('Programlama Dili', 'PHP',               'Sunucu tarafı web dili'),
        ('Programlama Dili', 'Rust',              'Bellek güvenli sistem programlama dili'),
        ('Veri Tabanı',      'SQL',               'İlişkisel veri tabanı sorgu dili'),
        ('Veri Tabanı',      'PostgreSQL',        'Açık kaynak ilişkisel veri tabanı'),
        ('Veri Tabanı',      'MySQL',             'Açık kaynak ilişkisel veri tabanı'),
        ('Veri Tabanı',      'Oracle Database',   'Kurumsal ilişkisel veri tabanı'),
        ('Veri Tabanı',      'MongoDB',           'Doküman tabanlı NoSQL veri tabanı'),
        ('Veri Tabanı',      'Redis',             'Bellek içi anahtar-değer deposu'),
        ('Framework',        'React',             'Bileşen tabanlı arayüz kütüphanesi'),
        ('Framework',        'Angular',           'TypeScript tabanlı web çatısı'),
        ('Framework',        'Vue.js',            'Aşamalı JavaScript arayüz çatısı'),
        ('Framework',        'Node.js',           'Sunucu tarafı JavaScript çalışma ortamı'),
        ('Framework',        'Express.js',        'Node.js web çatısı'),
        ('Framework',        'Spring Boot',       'Java kurumsal uygulama çatısı'),
        ('Framework',        'Django',            'Python web çatısı'),
        ('Framework',        'Flask',             'Hafif Python web çatısı'),
        ('Framework',        '.NET Core',         'Platformlar arası .NET çatısı'),
        ('Framework',        'Flutter',           'Çapraz platform mobil arayüz çatısı'),
        ('Framework',        'Unity',             'Oyun motoru ve geliştirme ortamı'),
        ('Framework',        'Pandas',            'Python veri analizi kütüphanesi'),
        ('Framework',        'TensorFlow',        'Makine öğrenmesi kütüphanesi'),
        ('Framework',        'GraphQL',           'API sorgu dili ve çalışma ortamı'),
        ('Araç',             'Git',               'Dağıtık sürüm kontrol sistemi'),
        ('Araç',             'Linux',             'Linux işletim sistemi ve komut satırı'),
        ('Araç',             'Jira',              'Proje ve hata takip aracı'),
        ('Araç',             'Postman',           'API test ve dokümantasyon aracı'),
        ('Araç',             'Figma',             'Arayüz tasarım ve prototipleme aracı'),
        ('Bulut ve DevOps',  'Docker',            'Konteyner teknolojisi'),
        ('Bulut ve DevOps',  'Kubernetes',        'Konteyner orkestrasyonu'),
        ('Bulut ve DevOps',  'AWS',               'Amazon bulut hizmetleri'),
        ('Bulut ve DevOps',  'Microsoft Azure',   'Microsoft bulut hizmetleri'),
        ('Bulut ve DevOps',  'CI/CD',             'Sürekli entegrasyon ve dağıtım'),
        ('Bulut ve DevOps',  'Terraform',         'Kod olarak altyapı aracı'),
        ('Yumuşak Beceri',   'Takım Çalışması',   'Ekip içinde etkin çalışabilme'),
        ('Yumuşak Beceri',   'İletişim',          'Yazılı ve sözlü iletişim'),
        ('Yumuşak Beceri',   'Problem Çözme',     'Sorunu analiz edip çözüm üretebilme'),
        ('Yumuşak Beceri',   'Zaman Yönetimi',    'İşleri önceliklendirme ve planlama'),
        ('Yumuşak Beceri',   'İngilizce',         'Teknik İngilizce okuma-yazma ve iletişim'),
        ('Yumuşak Beceri',   'Analitik Düşünme',  'Veriye dayalı akıl yürütme')
       ) AS v (kategori, ad, aciklama)
  JOIN yetkinlik_kategori AS yk ON yk.ad = v.kategori
 ORDER BY yk.kategori_id, v.ad COLLATE "C";

-- =============================================================================
-- 4. Firmalar
-- =============================================================================
-- 'tarlatarim' sektör seçmemiştir (NULL): pozisyon açamaz (İK-39), sektör
-- talebi beklemededir. 'maviufuk' hesabı bölüm 11'de pasifleştirilir (İK-49).

CREATE TEMP TABLE tmp_firma (
    kullanici_adi  VARCHAR(50),
    ad             VARCHAR(150),
    sektor         VARCHAR(100),
    sehir          VARCHAR(50),
    aciklama       TEXT,
    olusturma      TIMESTAMPTZ
) ON COMMIT DROP;

INSERT INTO tmp_firma VALUES
    ('bulutyazilim',     'Bulut Yazılım A.Ş.',                       'Yazılım',              'İstanbul',  'Bulut tabanlı kurumsal yazılım çözümleri',            '2025-09-10 10:00+03'),
    ('kodatolyesi',      'Kod Atölyesi Ltd. Şti.',                   'Yazılım',              'Ankara',    'Java ve mobil uygulama geliştirme',                   '2025-09-11 10:00+03'),
    ('verikoprusu',      'Veri Köprüsü Teknoloji A.Ş.',              'Yazılım',              'İzmir',     'Veri mühendisliği ve Python tabanlı servisler',       '2025-09-12 10:00+03'),
    ('novabilisim',      'Nova Bilişim A.Ş.',                        'Yazılım',              'Ankara',    'Kamu ve özel sektöre yazılım hizmetleri',             '2025-09-13 10:00+03'),
    ('kuzeytek',         'Kuzey Teknoloji Ltd. Şti.',                'Yazılım',              'İstanbul',  'Go ve Node.js ile yüksek trafikli servisler',         '2025-09-14 10:00+03'),
    ('maviufuk',         'Mavi Ufuk Bilişim Ltd. Şti.',              'Yazılım',              'Bursa',     'Web siteleri ve kurumsal destek hizmetleri',          '2025-09-15 10:00+03'),
    ('anadolufintek',    'Anadolu Fintek A.Ş.',                      'Finans Teknolojileri', 'İstanbul',  'Dijital bankacılık altyapıları',                      '2025-09-16 10:00+03'),
    ('paraakisi',        'Para Akışı Ödeme Sistemleri A.Ş.',         'Finans Teknolojileri', 'İstanbul',  'Mobil ödeme ve cüzdan çözümleri',                     '2025-09-17 10:00+03'),
    ('guvensigorta',     'Güven Sigorta Teknolojileri A.Ş.',         'Finans Teknolojileri', 'İzmir',     'Sigortacılık için poliçe ve hasar yazılımları',       '2025-09-18 10:00+03'),
    ('kalkansavunma',    'Kalkan Savunma Sistemleri A.Ş.',           'Savunma Sanayii',      'Ankara',    'Gömülü savunma yazılımları ve simülasyon',            '2025-09-19 10:00+03'),
    ('atmacaelektronik', 'Atmaca Elektronik A.Ş.',                   'Savunma Sanayii',      'Ankara',    'Gömülü Linux ve elektronik kart yazılımları',         '2025-09-20 10:00+03'),
    ('sepetpazaryeri',   'Sepet Pazaryeri A.Ş.',                     'E-Ticaret',            'İstanbul',  'Çok satıcılı çevrim içi pazaryeri',                   '2025-09-21 10:00+03'),
    ('hizlikargo',       'Hızlı Kargo Lojistik Teknolojileri A.Ş.',  'E-Ticaret',            'Kocaeli',   'E-ticaret lojistiği ve gönderi takip sistemleri',     '2025-09-22 10:00+03'),
    ('sifasaglik',       'Şifa Sağlık Bilişim A.Ş.',                 'Sağlık Teknolojileri', 'İzmir',     'Hastane bilgi yönetim sistemleri',                    '2025-09-23 10:00+03'),
    ('nabizmedikal',     'Nabız Medikal Yazılım Ltd. Şti.',          'Sağlık Teknolojileri', 'Ankara',    'Hasta takip ve tele-sağlık uygulamaları',             '2025-09-24 10:00+03'),
    ('pikseloyun',       'Piksel Oyun Stüdyosu Ltd. Şti.',           'Oyun Geliştirme',      'Eskişehir', 'Bağımsız PC ve mobil oyun stüdyosu',                  '2025-09-25 10:00+03'),
    ('zaroyun',          'Zar Oyun Teknolojileri A.Ş.',              'Oyun Geliştirme',      'İstanbul',  'Mobil kutu ve strateji oyunları',                     '2025-09-26 10:00+03'),
    ('yesilenerji',      'Yeşil Enerji Teknolojileri A.Ş.',          'Enerji Teknolojileri', 'Konya',     'Güneş santrali izleme ve tahminleme yazılımları',     '2025-09-27 10:00+03'),
    ('tarlatarim',       'Tarla Akıllı Tarım Ltd. Şti.',             NULL,                   'Bursa',     'Sensör tabanlı akıllı tarım çözümleri',               '2026-11-18 10:00+03');

INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol, olusturma_tarihi)
SELECT t.kullanici_adi,
       'ik@' || t.kullanici_adi || '.example.com',
       a.demo_hash,
       'firma',
       t.olusturma
  FROM tmp_firma AS t
 CROSS JOIN tmp_ayar AS a
 ORDER BY t.olusturma, t.kullanici_adi COLLATE "C";

INSERT INTO firma (kullanici_id, sektor_id, ad, sehir, web_sitesi, aciklama)
SELECT k.kullanici_id, s.sektor_id, t.ad, t.sehir,
       'https://' || t.kullanici_adi || '.example.com',
       t.aciklama
  FROM tmp_firma      AS t
  JOIN kullanici      AS k ON k.kullanici_adi = t.kullanici_adi
  LEFT JOIN sektor    AS s ON s.ad = t.sektor    -- LEFT: sektörü NULL olan firma da eklenir
 ORDER BY k.kullanici_id;

-- =============================================================================
-- 5. Pozisyonlar ve pozisyon beklentileri
-- =============================================================================
-- plan:  aktif       → açık pozisyon
--        pasif       → baştan kapalı pozisyon (başvurusu yok)
--        kapatilacak → açık eklenir, başvuru aldıktan sonra bölüm 11'de
--                      kapatılır; bekleyen başvuruları reddedilir (İK-48/49)
-- iz:    üretilen öğrencilerin hangi pozisyonlara başvuracağını belirleyen
--        kariyer izi (ör. backend, veri, mobil).
--
-- Sektör analizi (İK-41) için 'Yazılım' sektörü, sözlükteki örneği büyütülmüş
-- haliyle yansıtır. 20 aktif pozisyonda:
--   Git 14 (%70), Docker 6 (%30), Python 6 (%30), PostgreSQL 6 (%30)  → beklenen
--   Kotlin 4 (%20), SQL 5 (%25)                                      → beklenen değil
--   SQL pasif pozisyonlar da sayılsaydı 7/23 = %30,4 olurdu: pasiflerin
--   hariç tutulduğunu doğrulamak için bilinçli seçilmiştir.
--   PostgreSQL min seviye dağılımı 3×Başlangıç / 3×Orta: İK-42 eşitlik
--   kuralı → Başlangıç seçilmelidir.

CREATE TEMP TABLE tmp_pozisyon (
    firma          VARCHAR(50),
    baslik         VARCHAR(150),
    pozisyon_turu  VARCHAR(15),
    calisma_sekli  VARCHAR(10),
    sehir          VARCHAR(50),
    iz             VARCHAR(20),
    plan           VARCHAR(12)
) ON COMMIT DROP;

INSERT INTO tmp_pozisyon VALUES
    -- Yazılım
    ('bulutyazilim',     'Backend Stajyeri',                     'staj',           'hibrit',  'İstanbul',  'backend',  'aktif'),
    ('bulutyazilim',     'Frontend Stajyeri',                    'staj',           'hibrit',  'İstanbul',  'frontend', 'aktif'),
    ('bulutyazilim',     'DevOps Stajyeri',                      'staj',           'yerinde', 'İstanbul',  'devops',   'aktif'),
    ('bulutyazilim',     'Junior Full Stack Geliştirici',        'giris_seviyesi', 'hibrit',  'İstanbul',  'web',      'aktif'),
    ('kodatolyesi',      'Java Stajyeri',                        'staj',           'yerinde', 'Ankara',    'java',     'aktif'),
    ('kodatolyesi',      'Mobil Uygulama Stajyeri',              'staj',           'hibrit',  'Ankara',    'mobil',    'aktif'),
    ('kodatolyesi',      'Test Otomasyon Stajyeri',              'staj',           'uzaktan', NULL,        'test',     'aktif'),
    ('kodatolyesi',      'Junior Java Geliştirici',              'giris_seviyesi', 'yerinde', 'Ankara',    'java',     'aktif'),
    ('verikoprusu',      'Veri Mühendisliği Stajyeri',           'staj',           'hibrit',  'İzmir',     'veri',     'aktif'),
    ('verikoprusu',      'Python Geliştirici Stajyeri',          'staj',           'uzaktan', NULL,        'backend',  'aktif'),
    ('verikoprusu',      'Junior Backend Geliştirici',           'giris_seviyesi', 'hibrit',  'İzmir',     'backend',  'aktif'),
    ('verikoprusu',      'Veri Analisti Stajyeri',               'staj',           'yerinde', 'İzmir',     'veri',     'kapatilacak'),
    ('novabilisim',      'Mobil Geliştirici Stajyeri',           'staj',           'yerinde', 'Ankara',    'mobil',    'aktif'),
    ('novabilisim',      '.NET Stajyeri',                        'staj',           'yerinde', 'Ankara',    'dotnet',   'aktif'),
    ('novabilisim',      'Frontend Geliştirici Stajyeri',        'staj',           'hibrit',  'Ankara',    'frontend', 'aktif'),
    ('novabilisim',      'Bulut Altyapı Stajyeri',               'staj',           'uzaktan', NULL,        'devops',   'aktif'),
    ('kuzeytek',         'Go Geliştirici Stajyeri',              'staj',           'hibrit',  'İstanbul',  'backend',  'aktif'),
    ('kuzeytek',         'Android Geliştirici',                  'giris_seviyesi', 'yerinde', 'İstanbul',  'mobil',    'aktif'),
    ('kuzeytek',         'Yazılım Test Stajyeri',                'staj',           'uzaktan', NULL,        'test',     'aktif'),
    ('kuzeytek',         'Node.js Backend Stajyeri',             'staj',           'hibrit',  'İstanbul',  'web',      'aktif'),
    ('kuzeytek',         'Veri Bilimi Stajyeri',                 'staj',           'uzaktan', NULL,        'veri',     'aktif'),
    ('maviufuk',         'Web Geliştirme Stajyeri',              'staj',           'yerinde', 'Bursa',     'web',      'kapatilacak'),
    ('maviufuk',         'Kurumsal Yazılım Destek Stajyeri',     'staj',           'yerinde', 'Bursa',     'test',     'kapatilacak'),
    -- Finans Teknolojileri
    ('anadolufintek',    'Backend Stajyeri',                     'staj',           'hibrit',  'İstanbul',  'java',     'aktif'),
    ('anadolufintek',    'Veri Analisti Stajyeri',               'staj',           'yerinde', 'İstanbul',  'veri',     'aktif'),
    ('anadolufintek',    'Junior Java Geliştirici',              'giris_seviyesi', 'yerinde', 'İstanbul',  'java',     'aktif'),
    ('paraakisi',        'Mobil Ödeme Stajyeri',                 'staj',           'hibrit',  'İstanbul',  'mobil',    'aktif'),
    ('paraakisi',        'Junior .NET Geliştirici',              'giris_seviyesi', 'yerinde', 'İstanbul',  'dotnet',   'aktif'),
    ('paraakisi',        'Siber Güvenlik Stajyeri',              'staj',           'yerinde', 'İstanbul',  'devops',   'pasif'),
    ('guvensigorta',     '.NET Stajyeri',                        'staj',           'hibrit',  'İzmir',     'dotnet',   'aktif'),
    ('guvensigorta',     'Test Stajyeri',                        'staj',           'uzaktan', NULL,        'test',     'aktif'),
    -- Savunma Sanayii
    ('kalkansavunma',    'Gömülü Yazılım Stajyeri',              'staj',           'yerinde', 'Ankara',    'gomulu',   'aktif'),
    ('kalkansavunma',    'Simülasyon Yazılımı Stajyeri',         'staj',           'yerinde', 'Ankara',    'gomulu',   'aktif'),
    ('kalkansavunma',    'Yazılım Test Stajyeri',                'staj',           'yerinde', 'Ankara',    'test',     'aktif'),
    ('atmacaelektronik', 'Gömülü Linux Stajyeri',                'staj',           'yerinde', 'Ankara',    'gomulu',   'aktif'),
    ('atmacaelektronik', 'Junior C++ Geliştirici',               'giris_seviyesi', 'yerinde', 'Ankara',    'gomulu',   'aktif'),
    -- E-Ticaret
    ('sepetpazaryeri',   'Frontend Stajyeri',                    'staj',           'hibrit',  'İstanbul',  'frontend', 'aktif'),
    ('sepetpazaryeri',   'Backend Stajyeri',                     'staj',           'hibrit',  'İstanbul',  'web',      'aktif'),
    ('sepetpazaryeri',   'Mobil Uygulama Stajyeri',              'staj',           'uzaktan', NULL,        'mobil',    'aktif'),
    ('hizlikargo',       'Backend Stajyeri',                     'staj',           'yerinde', 'Kocaeli',   'java',     'aktif'),
    ('hizlikargo',       'Veri Analisti Stajyeri',               'staj',           'hibrit',  'Kocaeli',   'veri',     'aktif'),
    -- Sağlık Teknolojileri
    ('sifasaglik',       'Full Stack Stajyeri',                  'staj',           'hibrit',  'İzmir',     'dotnet',   'aktif'),
    ('sifasaglik',       'Veri Bilimi Stajyeri',                 'staj',           'uzaktan', NULL,        'veri',     'aktif'),
    ('nabizmedikal',     'Mobil Sağlık Uygulaması Stajyeri',     'staj',           'hibrit',  'Ankara',    'mobil',    'aktif'),
    ('nabizmedikal',     'Backend Stajyeri',                     'staj',           'yerinde', 'Ankara',    'backend',  'aktif'),
    -- Oyun Geliştirme
    ('pikseloyun',       'Unity Oyun Geliştirme Stajyeri',       'staj',           'yerinde', 'Eskişehir', 'oyun',     'aktif'),
    ('pikseloyun',       'Oyun Test Stajyeri',                   'staj',           'uzaktan', NULL,        'test',     'aktif'),
    ('zaroyun',          'Mobil Oyun Geliştirici',               'giris_seviyesi', 'hibrit',  'İstanbul',  'oyun',     'aktif'),
    ('zaroyun',          'Oyun Programcısı Stajyeri',            'staj',           'yerinde', 'İstanbul',  'oyun',     'aktif'),
    -- Enerji Teknolojileri
    ('yesilenerji',      'Veri Bilimi Stajyeri',                 'staj',           'hibrit',  'Konya',     'veri',     'aktif'),
    ('yesilenerji',      'Gömülü Sistemler Stajyeri',            'staj',           'yerinde', 'Konya',     'gomulu',   'aktif');

-- Pasif pozisyon doğrudan pasif eklenebilir; İK-39 yalnızca firmanın
-- sektörüne bakar. Oluşturma tarihleri doğal anahtar sırasıyla dağıtılır.
INSERT INTO pozisyon (firma_id, baslik, aciklama, pozisyon_turu, calisma_sekli, sehir, aktif_mi, olusturma_tarihi)
SELECT f.firma_id, t.baslik,
       t.baslik || ' pozisyonunda ekibimize katılacak, öğrenmeye açık adaylar arıyoruz.',
       t.pozisyon_turu, t.calisma_sekli, t.sehir,
       t.plan <> 'pasif',
       TIMESTAMPTZ '2026-01-12 09:00+03'
           + make_interval(days => (row_number() OVER (ORDER BY t.firma COLLATE "C", t.baslik COLLATE "C"))::int)
  FROM tmp_pozisyon AS t
  JOIN kullanici    AS k ON k.kullanici_adi = t.firma
  JOIN firma        AS f ON f.kullanici_id  = k.kullanici_id
 ORDER BY t.firma COLLATE "C", t.baslik COLLATE "C";

-- Beklentiler: (firma, pozisyon başlığı, yetkinlik, min seviye, min onay düzeyi, önem)
-- min onay: 1 beyan, 2 koordinatör onaylı, 3 firma onaylı.  önem: z zorunlu, t tercih.
CREATE TEMP TABLE tmp_pozisyon_yetkinlik (
    firma      VARCHAR(50),
    baslik     VARCHAR(150),
    yetkinlik  VARCHAR(100),
    seviye     SMALLINT,
    onay       SMALLINT,
    onem       CHAR(1)
) ON COMMIT DROP;

INSERT INTO tmp_pozisyon_yetkinlik VALUES
    ('bulutyazilim',     'Backend Stajyeri',                 'Python',           2, 2, 'z'),
    ('bulutyazilim',     'Backend Stajyeri',                 'PostgreSQL',       2, 1, 'z'),
    ('bulutyazilim',     'Backend Stajyeri',                 'Git',              1, 1, 'z'),
    ('bulutyazilim',     'Backend Stajyeri',                 'Docker',           1, 1, 't'),
    ('bulutyazilim',     'Backend Stajyeri',                 'Django',           1, 1, 't'),
    ('bulutyazilim',     'Frontend Stajyeri',                'JavaScript',       2, 2, 'z'),
    ('bulutyazilim',     'Frontend Stajyeri',                'React',            2, 1, 'z'),
    ('bulutyazilim',     'Frontend Stajyeri',                'TypeScript',       1, 1, 't'),
    ('bulutyazilim',     'Frontend Stajyeri',                'Git',              1, 1, 'z'),
    ('bulutyazilim',     'Frontend Stajyeri',                'Figma',            1, 1, 't'),
    ('bulutyazilim',     'DevOps Stajyeri',                  'Linux',            2, 2, 'z'),
    ('bulutyazilim',     'DevOps Stajyeri',                  'Docker',           2, 1, 'z'),
    ('bulutyazilim',     'DevOps Stajyeri',                  'Kubernetes',       1, 1, 't'),
    ('bulutyazilim',     'DevOps Stajyeri',                  'Git',              2, 1, 'z'),
    ('bulutyazilim',     'DevOps Stajyeri',                  'CI/CD',            1, 1, 't'),
    ('bulutyazilim',     'Junior Full Stack Geliştirici',    'JavaScript',       3, 2, 'z'),
    ('bulutyazilim',     'Junior Full Stack Geliştirici',    'Node.js',          2, 2, 'z'),
    ('bulutyazilim',     'Junior Full Stack Geliştirici',    'React',            2, 2, 'z'),
    ('bulutyazilim',     'Junior Full Stack Geliştirici',    'PostgreSQL',       2, 1, 'z'),
    ('bulutyazilim',     'Junior Full Stack Geliştirici',    'Git',              2, 2, 'z'),
    ('bulutyazilim',     'Junior Full Stack Geliştirici',    'İngilizce',        2, 1, 'z'),
    ('kodatolyesi',      'Java Stajyeri',                    'Java',             2, 2, 'z'),
    ('kodatolyesi',      'Java Stajyeri',                    'Spring Boot',      1, 1, 'z'),
    ('kodatolyesi',      'Java Stajyeri',                    'SQL',              1, 1, 'z'),
    ('kodatolyesi',      'Java Stajyeri',                    'Git',              1, 1, 'z'),
    ('kodatolyesi',      'Java Stajyeri',                    'Takım Çalışması',  1, 1, 't'),
    ('kodatolyesi',      'Mobil Uygulama Stajyeri',          'Kotlin',           2, 1, 'z'),
    ('kodatolyesi',      'Mobil Uygulama Stajyeri',          'Java',             1, 1, 't'),
    ('kodatolyesi',      'Mobil Uygulama Stajyeri',          'Git',              1, 1, 'z'),
    ('kodatolyesi',      'Mobil Uygulama Stajyeri',          'Flutter',          1, 1, 't'),
    ('kodatolyesi',      'Test Otomasyon Stajyeri',          'Python',           1, 1, 'z'),
    ('kodatolyesi',      'Test Otomasyon Stajyeri',          'Postman',          1, 1, 'z'),
    ('kodatolyesi',      'Test Otomasyon Stajyeri',          'Jira',             1, 1, 't'),
    ('kodatolyesi',      'Test Otomasyon Stajyeri',          'Problem Çözme',    1, 1, 'z'),
    ('kodatolyesi',      'Test Otomasyon Stajyeri',          'Kotlin',           1, 1, 't'),
    ('kodatolyesi',      'Junior Java Geliştirici',          'Java',             3, 2, 'z'),
    ('kodatolyesi',      'Junior Java Geliştirici',          'Spring Boot',      2, 2, 'z'),
    ('kodatolyesi',      'Junior Java Geliştirici',          'PostgreSQL',       2, 1, 'z'),
    ('kodatolyesi',      'Junior Java Geliştirici',          'Git',              2, 1, 'z'),
    ('kodatolyesi',      'Junior Java Geliştirici',          'Docker',           1, 1, 't'),
    ('verikoprusu',      'Veri Mühendisliği Stajyeri',       'Python',           2, 2, 'z'),
    ('verikoprusu',      'Veri Mühendisliği Stajyeri',       'SQL',              2, 2, 'z'),
    ('verikoprusu',      'Veri Mühendisliği Stajyeri',       'Pandas',           2, 1, 'z'),
    ('verikoprusu',      'Veri Mühendisliği Stajyeri',       'Git',              1, 1, 'z'),
    ('verikoprusu',      'Veri Mühendisliği Stajyeri',       'PostgreSQL',       1, 1, 't'),
    ('verikoprusu',      'Python Geliştirici Stajyeri',      'Python',           2, 1, 'z'),
    ('verikoprusu',      'Python Geliştirici Stajyeri',      'Flask',            1, 1, 'z'),
    ('verikoprusu',      'Python Geliştirici Stajyeri',      'SQL',              1, 1, 't'),
    ('verikoprusu',      'Python Geliştirici Stajyeri',      'Linux',            1, 1, 't'),
    ('verikoprusu',      'Python Geliştirici Stajyeri',      'Analitik Düşünme', 1, 1, 't'),
    -- Boşluk analizi demo pozisyonu (ogrenci001 ile dört sonuç da görülür)
    ('verikoprusu',      'Junior Backend Geliştirici',       'Python',           3, 3, 'z'),
    ('verikoprusu',      'Junior Backend Geliştirici',       'Django',           2, 2, 'z'),
    ('verikoprusu',      'Junior Backend Geliştirici',       'PostgreSQL',       1, 2, 'z'),
    ('verikoprusu',      'Junior Backend Geliştirici',       'İngilizce',        2, 1, 'z'),
    ('verikoprusu',      'Junior Backend Geliştirici',       'Redis',            1, 1, 't'),
    ('verikoprusu',      'Veri Analisti Stajyeri',           'SQL',              1, 1, 'z'),
    ('verikoprusu',      'Veri Analisti Stajyeri',           'Python',           1, 1, 'z'),
    ('verikoprusu',      'Veri Analisti Stajyeri',           'Docker',           1, 1, 't'),
    ('novabilisim',      'Mobil Geliştirici Stajyeri',       'Kotlin',           1, 1, 'z'),
    ('novabilisim',      'Mobil Geliştirici Stajyeri',       'Swift',            1, 1, 't'),
    ('novabilisim',      'Mobil Geliştirici Stajyeri',       'Git',              1, 1, 'z'),
    ('novabilisim',      'Mobil Geliştirici Stajyeri',       'İletişim',         1, 1, 't'),
    ('novabilisim',      '.NET Stajyeri',                    'C#',               2, 1, 'z'),
    ('novabilisim',      '.NET Stajyeri',                    '.NET Core',        1, 1, 'z'),
    ('novabilisim',      '.NET Stajyeri',                    'SQL',              1, 1, 'z'),
    ('novabilisim',      '.NET Stajyeri',                    'Git',              1, 1, 'z'),
    ('novabilisim',      'Frontend Geliştirici Stajyeri',    'JavaScript',       2, 1, 'z'),
    ('novabilisim',      'Frontend Geliştirici Stajyeri',    'Angular',          1, 1, 'z'),
    ('novabilisim',      'Frontend Geliştirici Stajyeri',    'TypeScript',       2, 1, 'z'),
    ('novabilisim',      'Frontend Geliştirici Stajyeri',    'Git',              1, 1, 'z'),
    ('novabilisim',      'Bulut Altyapı Stajyeri',           'Linux',            1, 1, 'z'),
    ('novabilisim',      'Bulut Altyapı Stajyeri',           'AWS',              1, 1, 'z'),
    ('novabilisim',      'Bulut Altyapı Stajyeri',           'Docker',           1, 1, 'z'),
    ('novabilisim',      'Bulut Altyapı Stajyeri',           'Terraform',        1, 1, 't'),
    ('kuzeytek',         'Go Geliştirici Stajyeri',          'Go',               2, 1, 'z'),
    ('kuzeytek',         'Go Geliştirici Stajyeri',          'PostgreSQL',       1, 1, 'z'),
    ('kuzeytek',         'Go Geliştirici Stajyeri',          'Docker',           1, 1, 't'),
    ('kuzeytek',         'Go Geliştirici Stajyeri',          'Git',              1, 1, 'z'),
    ('kuzeytek',         'Android Geliştirici',              'Kotlin',           3, 2, 'z'),
    ('kuzeytek',         'Android Geliştirici',              'Git',              2, 1, 'z'),
    ('kuzeytek',         'Android Geliştirici',              'İngilizce',        2, 1, 't'),
    ('kuzeytek',         'Yazılım Test Stajyeri',            'Postman',          1, 1, 'z'),
    ('kuzeytek',         'Yazılım Test Stajyeri',            'SQL',              1, 1, 't'),
    ('kuzeytek',         'Yazılım Test Stajyeri',            'Jira',             1, 1, 'z'),
    ('kuzeytek',         'Yazılım Test Stajyeri',            'Git',              1, 1, 'z'),
    ('kuzeytek',         'Node.js Backend Stajyeri',         'Node.js',          2, 1, 'z'),
    ('kuzeytek',         'Node.js Backend Stajyeri',         'Express.js',       1, 1, 'z'),
    ('kuzeytek',         'Node.js Backend Stajyeri',         'MongoDB',          1, 1, 'z'),
    ('kuzeytek',         'Node.js Backend Stajyeri',         'Docker',           1, 1, 't'),
    ('kuzeytek',         'Veri Bilimi Stajyeri',             'Python',           2, 1, 'z'),
    ('kuzeytek',         'Veri Bilimi Stajyeri',             'Pandas',           1, 1, 'z'),
    ('kuzeytek',         'Veri Bilimi Stajyeri',             'TensorFlow',       1, 1, 't'),
    ('kuzeytek',         'Veri Bilimi Stajyeri',             'Analitik Düşünme', 1, 1, 'z'),
    ('maviufuk',         'Web Geliştirme Stajyeri',          'PHP',              2, 1, 'z'),
    ('maviufuk',         'Web Geliştirme Stajyeri',          'MySQL',            1, 1, 'z'),
    ('maviufuk',         'Web Geliştirme Stajyeri',          'JavaScript',       1, 1, 't'),
    ('maviufuk',         'Web Geliştirme Stajyeri',          'Docker',           1, 1, 't'),
    ('maviufuk',         'Kurumsal Yazılım Destek Stajyeri', 'SQL',              1, 1, 'z'),
    ('maviufuk',         'Kurumsal Yazılım Destek Stajyeri', 'Linux',            1, 1, 'z'),
    ('maviufuk',         'Kurumsal Yazılım Destek Stajyeri', 'İletişim',         1, 1, 't'),
    ('anadolufintek',    'Backend Stajyeri',                 'Java',             2, 2, 'z'),
    ('anadolufintek',    'Backend Stajyeri',                 'Spring Boot',      2, 1, 'z'),
    ('anadolufintek',    'Backend Stajyeri',                 'PostgreSQL',       1, 1, 'z'),
    ('anadolufintek',    'Backend Stajyeri',                 'Git',              1, 1, 'z'),
    ('anadolufintek',    'Veri Analisti Stajyeri',           'SQL',              2, 2, 'z'),
    ('anadolufintek',    'Veri Analisti Stajyeri',           'Python',           1, 1, 'z'),
    ('anadolufintek',    'Veri Analisti Stajyeri',           'Pandas',           1, 1, 't'),
    ('anadolufintek',    'Veri Analisti Stajyeri',           'Analitik Düşünme', 2, 1, 'z'),
    ('anadolufintek',    'Junior Java Geliştirici',          'Java',             3, 3, 'z'),
    ('anadolufintek',    'Junior Java Geliştirici',          'Spring Boot',      2, 2, 'z'),
    ('anadolufintek',    'Junior Java Geliştirici',          'Oracle Database',  1, 1, 't'),
    ('anadolufintek',    'Junior Java Geliştirici',          'İngilizce',        2, 1, 'z'),
    ('paraakisi',        'Mobil Ödeme Stajyeri',             'Kotlin',           2, 1, 'z'),
    ('paraakisi',        'Mobil Ödeme Stajyeri',             'Swift',            1, 1, 't'),
    ('paraakisi',        'Mobil Ödeme Stajyeri',             'Git',              1, 1, 'z'),
    ('paraakisi',        'Junior .NET Geliştirici',          'C#',               3, 2, 'z'),
    ('paraakisi',        'Junior .NET Geliştirici',          '.NET Core',        2, 2, 'z'),
    ('paraakisi',        'Junior .NET Geliştirici',          'SQL',              2, 1, 'z'),
    ('paraakisi',        'Junior .NET Geliştirici',          'İngilizce',        2, 1, 't'),
    ('paraakisi',        'Siber Güvenlik Stajyeri',          'Linux',            2, 1, 'z'),
    ('paraakisi',        'Siber Güvenlik Stajyeri',          'Python',           1, 1, 't'),
    ('guvensigorta',     '.NET Stajyeri',                    'C#',               1, 1, 'z'),
    ('guvensigorta',     '.NET Stajyeri',                    '.NET Core',        1, 1, 'z'),
    ('guvensigorta',     '.NET Stajyeri',                    'SQL',              1, 1, 'z'),
    ('guvensigorta',     '.NET Stajyeri',                    'İletişim',         1, 1, 't'),
    ('guvensigorta',     'Test Stajyeri',                    'Postman',          1, 1, 'z'),
    ('guvensigorta',     'Test Stajyeri',                    'Jira',             1, 1, 't'),
    ('guvensigorta',     'Test Stajyeri',                    'SQL',              1, 1, 'z'),
    ('kalkansavunma',    'Gömülü Yazılım Stajyeri',          'C++',              2, 2, 'z'),
    ('kalkansavunma',    'Gömülü Yazılım Stajyeri',          'Linux',            1, 1, 'z'),
    ('kalkansavunma',    'Gömülü Yazılım Stajyeri',          'Git',              1, 1, 't'),
    ('kalkansavunma',    'Gömülü Yazılım Stajyeri',          'Rust',             1, 1, 't'),
    ('kalkansavunma',    'Simülasyon Yazılımı Stajyeri',     'C++',              2, 1, 'z'),
    ('kalkansavunma',    'Simülasyon Yazılımı Stajyeri',     'Python',           1, 1, 't'),
    ('kalkansavunma',    'Simülasyon Yazılımı Stajyeri',     'Problem Çözme',    2, 1, 'z'),
    ('kalkansavunma',    'Yazılım Test Stajyeri',            'Python',           1, 1, 'z'),
    ('kalkansavunma',    'Yazılım Test Stajyeri',            'Jira',             1, 1, 't'),
    ('kalkansavunma',    'Yazılım Test Stajyeri',            'Takım Çalışması',  1, 1, 'z'),
    ('atmacaelektronik', 'Gömülü Linux Stajyeri',            'C++',              1, 1, 'z'),
    ('atmacaelektronik', 'Gömülü Linux Stajyeri',            'Linux',            2, 1, 'z'),
    ('atmacaelektronik', 'Gömülü Linux Stajyeri',            'Git',              1, 1, 'z'),
    ('atmacaelektronik', 'Junior C++ Geliştirici',           'C++',              3, 2, 'z'),
    ('atmacaelektronik', 'Junior C++ Geliştirici',           'Linux',            2, 1, 'z'),
    ('atmacaelektronik', 'Junior C++ Geliştirici',           'İngilizce',        2, 1, 'z'),
    ('sepetpazaryeri',   'Frontend Stajyeri',                'JavaScript',       2, 1, 'z'),
    ('sepetpazaryeri',   'Frontend Stajyeri',                'Vue.js',           1, 1, 'z'),
    ('sepetpazaryeri',   'Frontend Stajyeri',                'TypeScript',       1, 1, 't'),
    ('sepetpazaryeri',   'Frontend Stajyeri',                'Git',              1, 1, 'z'),
    ('sepetpazaryeri',   'Backend Stajyeri',                 'Node.js',          2, 2, 'z'),
    ('sepetpazaryeri',   'Backend Stajyeri',                 'Express.js',       1, 1, 'z'),
    ('sepetpazaryeri',   'Backend Stajyeri',                 'MongoDB',          1, 1, 'z'),
    ('sepetpazaryeri',   'Backend Stajyeri',                 'Redis',            1, 1, 't'),
    ('sepetpazaryeri',   'Backend Stajyeri',                 'GraphQL',          1, 1, 't'),
    ('sepetpazaryeri',   'Mobil Uygulama Stajyeri',          'Flutter',          2, 1, 'z'),
    ('sepetpazaryeri',   'Mobil Uygulama Stajyeri',          'Git',              1, 1, 'z'),
    ('hizlikargo',       'Backend Stajyeri',                 'Java',             2, 1, 'z'),
    ('hizlikargo',       'Backend Stajyeri',                 'Spring Boot',      1, 1, 'z'),
    ('hizlikargo',       'Backend Stajyeri',                 'PostgreSQL',       1, 1, 'z'),
    ('hizlikargo',       'Veri Analisti Stajyeri',           'SQL',              2, 1, 'z'),
    ('hizlikargo',       'Veri Analisti Stajyeri',           'Python',           1, 1, 't'),
    ('hizlikargo',       'Veri Analisti Stajyeri',           'Analitik Düşünme', 1, 1, 'z'),
    ('sifasaglik',       'Full Stack Stajyeri',              'C#',               1, 1, 'z'),
    ('sifasaglik',       'Full Stack Stajyeri',              'Angular',          1, 1, 'z'),
    ('sifasaglik',       'Full Stack Stajyeri',              'SQL',              1, 1, 'z'),
    ('sifasaglik',       'Full Stack Stajyeri',              'İletişim',         1, 1, 't'),
    ('sifasaglik',       'Veri Bilimi Stajyeri',             'Python',           2, 2, 'z'),
    ('sifasaglik',       'Veri Bilimi Stajyeri',             'Pandas',           1, 1, 'z'),
    ('sifasaglik',       'Veri Bilimi Stajyeri',             'TensorFlow',       1, 1, 't'),
    ('nabizmedikal',     'Mobil Sağlık Uygulaması Stajyeri', 'Flutter',          1, 1, 'z'),
    ('nabizmedikal',     'Mobil Sağlık Uygulaması Stajyeri', 'Kotlin',           1, 1, 't'),
    ('nabizmedikal',     'Mobil Sağlık Uygulaması Stajyeri', 'Swift',            1, 1, 't'),
    ('nabizmedikal',     'Backend Stajyeri',                 'Python',           2, 1, 'z'),
    ('nabizmedikal',     'Backend Stajyeri',                 'Django',           1, 1, 'z'),
    ('nabizmedikal',     'Backend Stajyeri',                 'PostgreSQL',       1, 1, 'z'),
    ('pikseloyun',       'Unity Oyun Geliştirme Stajyeri',   'C#',               2, 1, 'z'),
    ('pikseloyun',       'Unity Oyun Geliştirme Stajyeri',   'Unity',            2, 1, 'z'),
    ('pikseloyun',       'Unity Oyun Geliştirme Stajyeri',   'Git',              1, 1, 't'),
    ('pikseloyun',       'Oyun Test Stajyeri',               'Jira',             1, 1, 'z'),
    ('pikseloyun',       'Oyun Test Stajyeri',               'İletişim',         1, 1, 'z'),
    ('pikseloyun',       'Oyun Test Stajyeri',               'İngilizce',        1, 1, 't'),
    ('zaroyun',          'Mobil Oyun Geliştirici',           'C#',               3, 2, 'z'),
    ('zaroyun',          'Mobil Oyun Geliştirici',           'Unity',            2, 2, 'z'),
    ('zaroyun',          'Mobil Oyun Geliştirici',           'Git',              2, 1, 'z'),
    ('zaroyun',          'Oyun Programcısı Stajyeri',        'C++',              1, 1, 'z'),
    ('zaroyun',          'Oyun Programcısı Stajyeri',        'C#',               1, 1, 't'),
    ('zaroyun',          'Oyun Programcısı Stajyeri',        'Problem Çözme',    1, 1, 'z'),
    ('yesilenerji',      'Veri Bilimi Stajyeri',             'Python',           2, 2, 'z'),
    ('yesilenerji',      'Veri Bilimi Stajyeri',             'Pandas',           2, 1, 'z'),
    ('yesilenerji',      'Veri Bilimi Stajyeri',             'TensorFlow',       1, 1, 't'),
    ('yesilenerji',      'Veri Bilimi Stajyeri',             'SQL',              1, 1, 'z'),
    ('yesilenerji',      'Gömülü Sistemler Stajyeri',        'C++',              1, 1, 'z'),
    ('yesilenerji',      'Gömülü Sistemler Stajyeri',        'Python',           1, 1, 'z'),
    ('yesilenerji',      'Gömülü Sistemler Stajyeri',        'Linux',            1, 1, 't');

INSERT INTO pozisyon_yetkinlik (pozisyon_id, yetkinlik_id, min_seviye_id, min_onay_duzeyi_id, onem)
SELECT p.pozisyon_id, y.yetkinlik_id, t.seviye, t.onay,
       CASE t.onem WHEN 'z' THEN 'zorunlu' ELSE 'tercih' END
  FROM tmp_pozisyon_yetkinlik AS t
  JOIN kullanici AS k ON k.kullanici_adi = t.firma
  JOIN firma     AS f ON f.kullanici_id  = k.kullanici_id
  JOIN pozisyon  AS p ON p.firma_id = f.firma_id AND p.baslik = t.baslik
  JOIN yetkinlik AS y ON y.ad = t.yetkinlik;

-- =============================================================================
-- 6. Yetkinlik ve sektör talepleri
-- =============================================================================
-- Onaylanan talepler havuza eklenen kayda bağlıdır (İK-17, İK-40).

INSERT INTO yetkinlik_talebi (firma_id, onerilen_ad, kategori_id, aciklama, talep_tarihi, durum,
                              karar_veren_koordinator_id, karar_tarihi, karar_aciklama, olusturulan_yetkinlik_id)
SELECT f.firma_id, v.onerilen_ad, yk.kategori_id, v.aciklama, v.talep_tarihi, v.durum,
       ko.koordinator_id, v.karar_tarihi, v.karar_aciklama, y.yetkinlik_id
  FROM (VALUES
        ('kalkansavunma',  'Rust',          'Programlama Dili', 'Gömülü projelerde bellek güvenliği için kullanıyoruz.',
         TIMESTAMPTZ '2025-09-20 10:00+03', 'onaylandi',  'skaraca',  TIMESTAMPTZ '2025-09-22 15:00+03', NULL, 'Rust'),
        ('sepetpazaryeri', 'GraphQL',       'Framework',        'API katmanımızın temel teknolojisi.',
         TIMESTAMPTZ '2025-09-24 11:00+03', 'onaylandi',  'maydemir', TIMESTAMPTZ '2025-09-26 09:30+03', NULL, 'GraphQL'),
        ('sepetpazaryeri', 'Javascript',    'Programlama Dili', 'Frontend pozisyonları için gerekli.',
         TIMESTAMPTZ '2026-02-03 14:00+03', 'reddedildi', 'maydemir', TIMESTAMPTZ '2026-02-04 10:00+03',
         'Havuzda "JavaScript" adıyla zaten mevcut.', NULL),
        ('hizlikargo',     'Excel',         'Araç',             'Veri analisti stajyerleri için.',
         TIMESTAMPTZ '2026-03-11 09:00+03', 'reddedildi', 'bsoylu',   TIMESTAMPTZ '2026-03-12 16:00+03',
         'Ofis araçları havuz kapsamı dışındadır; yazılım geliştirme yetkinliklerine odaklanılır.', NULL),
        ('pikseloyun',     'Unreal Engine', 'Framework',        '3B oyun projelerimizde kullanıyoruz.',
         TIMESTAMPTZ '2026-11-10 13:00+03', 'beklemede',  NULL, NULL, NULL, NULL),
        ('anadolufintek',  'Solidity',      'Programlama Dili', 'Blokzincir tabanlı ödeme projeleri için.',
         TIMESTAMPTZ '2026-11-15 10:30+03', 'beklemede',  NULL, NULL, NULL, NULL),
        ('sifasaglik',     'HL7 FHIR',      'Araç',             'Sağlık verisi değişim standardı.',
         TIMESTAMPTZ '2026-11-21 11:00+03', 'beklemede',  NULL, NULL, NULL, NULL),
        ('zaroyun',        'Godot',         'Framework',        'Açık kaynak oyun motoruna geçiş planımız var.',
         TIMESTAMPTZ '2026-11-24 15:00+03', 'beklemede',  NULL, NULL, NULL, NULL)
       ) AS v (firma, onerilen_ad, kategori, aciklama, talep_tarihi, durum,
               koordinator, karar_tarihi, karar_aciklama, olusturulan)
  JOIN kullanici            AS kf ON kf.kullanici_adi = v.firma
  JOIN firma                AS f  ON f.kullanici_id   = kf.kullanici_id
  JOIN yetkinlik_kategori   AS yk ON yk.ad            = v.kategori
  LEFT JOIN kullanici       AS kk ON kk.kullanici_adi = v.koordinator
  LEFT JOIN koordinator     AS ko ON ko.kullanici_id  = kk.kullanici_id
  LEFT JOIN yetkinlik       AS y  ON y.ad             = v.olusturulan
 ORDER BY v.talep_tarihi, v.onerilen_ad COLLATE "C";

INSERT INTO sektor_talebi (firma_id, onerilen_ad, aciklama, talep_tarihi, durum,
                           karar_veren_koordinator_id, karar_tarihi, karar_aciklama, olusturulan_sektor_id)
SELECT f.firma_id, v.onerilen_ad, v.aciklama, v.talep_tarihi, v.durum,
       ko.koordinator_id, v.karar_tarihi, v.karar_aciklama, s.sektor_id
  FROM (VALUES
        ('yesilenerji', 'Enerji Teknolojileri',   'Listede enerji alanı bulunmuyor.',
         TIMESTAMPTZ '2025-09-27 12:00+03', 'onaylandi',  'edemirtas', TIMESTAMPTZ '2025-09-29 10:00+03', NULL, 'Enerji Teknolojileri'),
        ('kodatolyesi', 'Bilişim',                'Daha genel bir sektör adı öneriyoruz.',
         TIMESTAMPTZ '2025-10-02 09:00+03', 'reddedildi', 'skaraca',   TIMESTAMPTZ '2025-10-03 14:00+03',
         'Mevcut "Yazılım" sektörü bu alanı kapsıyor.', NULL),
        ('pikseloyun',  'Mobil Oyun',             'Mobil oyunlar ayrı bir sektör olarak izlenmeli.',
         TIMESTAMPTZ '2026-01-15 16:00+03', 'reddedildi', 'maydemir',  TIMESTAMPTZ '2026-01-16 11:00+03',
         '"Oyun Geliştirme" sektörü kapsamındadır.', NULL),
        ('tarlatarim',  'Tarım Teknolojileri',    'Akıllı tarım firmaları için sektör yok.',
         TIMESTAMPTZ '2026-11-18 11:00+03', 'beklemede',  NULL, NULL, NULL, NULL),
        ('hizlikargo',  'Lojistik Teknolojileri', 'Lojistik yazılımları E-Ticaret dışında da kullanılıyor.',
         TIMESTAMPTZ '2026-11-22 10:00+03', 'beklemede',  NULL, NULL, NULL, NULL)
       ) AS v (firma, onerilen_ad, aciklama, talep_tarihi, durum,
               koordinator, karar_tarihi, karar_aciklama, olusturulan)
  JOIN kullanici        AS kf ON kf.kullanici_adi = v.firma
  JOIN firma            AS f  ON f.kullanici_id   = kf.kullanici_id
  LEFT JOIN kullanici   AS kk ON kk.kullanici_adi = v.koordinator
  LEFT JOIN koordinator AS ko ON ko.kullanici_id  = kk.kullanici_id
  LEFT JOIN sektor      AS s  ON s.ad             = v.olusturulan
 ORDER BY v.talep_tarihi, v.onerilen_ad COLLATE "C";

-- =============================================================================
-- 7. Öğrenciler
-- =============================================================================
-- i = 1..8 çekirdek demo öğrencileri (elle), i = 9..200 üretilen öğrenciler.
-- Koordinatör ataması: ilk dört koordinatöre sırayla (her birine 50 öğrenci),
-- İK-33'ün "en az öğrencili koordinatöre ata" kuralının dengeli sonucu.
-- Pasif öğrenciler: ogrenci007 ve i % 50 = 25 olanlar (İK-50 uygulanmış halde).

CREATE TEMP TABLE tmp_iz (
    sira    SMALLINT,
    iz      VARCHAR(20),
    etiket  VARCHAR(60)
) ON COMMIT DROP;

INSERT INTO tmp_iz VALUES
    (0,  'backend',  'Backend geliştirme'),
    (1,  'frontend', 'Frontend geliştirme'),
    (2,  'web',      'Full stack web geliştirme'),
    (3,  'devops',   'DevOps ve bulut altyapısı'),
    (4,  'java',     'Java ile kurumsal yazılım'),
    (5,  'mobil',    'Mobil uygulama geliştirme'),
    (6,  'test',     'Yazılım testi ve kalite güvence'),
    (7,  'veri',     'Veri analizi ve veri bilimi'),
    (8,  'dotnet',   '.NET ile uygulama geliştirme'),
    (9,  'gomulu',   'Gömülü sistemler'),
    (10, 'oyun',     'Oyun programlama');

CREATE TEMP TABLE tmp_ogrenci (
    i              INTEGER,
    kullanici_adi  VARCHAR(50),
    ogrenci_no     VARCHAR(20),
    ad             VARCHAR(50),
    soyad          VARCHAR(50),
    bolum          VARCHAR(100),
    sinif          SMALLINT,
    iz             VARCHAR(20),
    koordinator    VARCHAR(50),
    aktif          BOOLEAN,
    hakkimda       TEXT,
    cv_dosya_yolu  VARCHAR(255),
    olusturma      TIMESTAMPTZ
) ON COMMIT DROP;

-- 7.1 Çekirdek demo öğrencileri
INSERT INTO tmp_ogrenci (i, ad, soyad, bolum, sinif, iz, aktif, hakkimda)
VALUES
    (1, 'Ece',    'Yalçınkaya',  'Bilgisayar Mühendisliği',          4, 'backend',  TRUE,
        'Python ve Django ile backend geliştirmeye odaklanıyorum. Yaz stajımı Bulut Yazılım''da tamamladım.'),
    (2, 'Kerem',  'Aksoylu',     'Yazılım Mühendisliği',             4, 'frontend', TRUE,
        'React ile arayüz geliştiriyorum; şu an Bulut Yazılım''da stajdayım.'),
    (3, 'Zeynep', 'Erdoğdu',     'Bilgisayar Mühendisliği',          3, 'backend',  TRUE,
        'Backend stajı arıyorum; önceki başvurumdan sonra Python seviyemi geliştirdim.'),
    (4, 'Arda',   'Kılıçarslan', 'Yazılım Mühendisliği',             2, 'web',      TRUE,
        'Node.js öğreniyorum, ilk stajımı arıyorum.'),
    (5, 'Defne',  'Ulusoy',      'Bilgisayar Mühendisliği',          3, 'oyun',     TRUE,
        'Unity ile oyun geliştiriyorum.'),
    (6, 'Emre',   'Taşdelen',    'Yönetim Bilişim Sistemleri',       3, 'veri',     TRUE,
        'SQL ve Python ile veri analizi yapıyorum.'),
    (7, 'Selin',  'Ormancı',     'Bilgisayar Mühendisliği',          4, 'java',     FALSE, NULL),
    (8, 'Can',    'Bozkurtlu',   'Elektrik-Elektronik Mühendisliği', 4, 'gomulu',   TRUE,
        'Gömülü C++ ve Linux üzerinde çalışıyorum.');

-- 7.2 Üretilen öğrenciler (i = 9..200). Ad/soyad, sabit listelerden asal
-- adımlarla (7, 13) seçilir; böylece ardışık öğrenciler farklı ad alır.
-- İki liste de 40 elemanlıdır: yalnızca i'ye bağlı seçim 40 öğrencide bir aynı
-- ad-soyad çiftini üretirdi (i ile i+40 aynı kişi gibi görünürdü; koordinatör
-- ataması da 4'e bölündüğü için bu "ikizler" aynı koordinatöre düşerdi).
-- Soyada her 40'lık turda 7 adım kaydırma eklenir: ad i mod 40'ı belirler,
-- soyad ise tur sayısına (i / 40 = 0..5) göre farklılaşır; böylece 192
-- öğrencinin her birinin ad-soyad çifti benzersizdir.
INSERT INTO tmp_ogrenci (i, ad, soyad, bolum, sinif, iz, aktif, hakkimda)
SELECT g.i,
       (ARRAY['Ahmet','Ayşe','Mehmet','Fatma','Mustafa','Elif','Ali','Zehra','Hüseyin','Merve',
              'Burak','Büşra','Yusuf','Esra','Emre','Seda','Oğuz','Gamze','Kaan','İrem',
              'Barış','Nazlı','Cem','Tuğba','Serkan','Dilara','Onur','Ceren','Tolga','Melis',
              'Umut','Pınar','Volkan','Gizem','Furkan','Buse','Eren','Aslı','Hakan','Derya'])[(g.i * 7) % 40 + 1],
       (ARRAY['Aksoy','Bulutçu','Çelikkaya','Doğanay','Erkoç','Gündoğdu','Hasçelik','Işıkdemir','Kaplanoğlu','Karadağlı',
              'Kocabaş','Kurtuluş','Mutlucan','Nalbantoğlu','Ozanoğlu','Önderli','Pekcan','Sarıgül','Sevindik','Soykan',
              'Şahinbaş','Taşkıran','Tekinalp','Toprakçı','Uçarlı','Uysalkan','Vuralhan','Yazıcıoğlu','Yeşilbaş','Yıldırımtaş',
              'Zorluoğlu','Akbulutlu','Bayraktaroğlu','Cevahiroğlu','Demirkol','Ekincioğlu','Fidancı','Gürsoylu','Ilgazlı','Karakuşlu'])[(g.i * 13 + (g.i / 40) * 7) % 40 + 1],
       CASE WHEN z.iz = 'gomulu' THEN 'Elektrik-Elektronik Mühendisliği'
            ELSE (ARRAY['Bilgisayar Mühendisliği','Yazılım Mühendisliği',
                        'Yönetim Bilişim Sistemleri','Bilgisayar Mühendisliği'])[(g.i * 3) % 4 + 1]
       END,
       CASE WHEN g.i % 9 = 0 THEN 1 ELSE 2 + g.i % 3 END,
       z.iz,
       g.i % 50 <> 25,
       CASE WHEN g.i % 2 = 0 THEN z.etiket || ' alanında kendini geliştiren bir öğrenciyim. Staj fırsatlarına açığım.' END
  FROM generate_series(9, 200) AS g (i)
  JOIN tmp_iz AS z ON z.sira = g.i % 11;

-- Ortak türetilen alanlar (çekirdek + üretilen)
UPDATE tmp_ogrenci
   SET kullanici_adi = 'ogrenci' || lpad(i::text, 3, '0'),
       ogrenci_no    = (2026 - sinif)::text || lpad(i::text, 4, '0'),   -- giriş yılı + sıra (sentetik)
       koordinator   = (ARRAY['skaraca','maydemir','edemirtas','bsoylu'])[(i - 1) % 4 + 1],
       cv_dosya_yolu = CASE WHEN i % 3 = 0 OR i <= 2 THEN 'uploads/cv/ogrenci' || lpad(i::text, 3, '0') || '.pdf' END,
       olusturma     = TIMESTAMPTZ '2025-09-08 10:00+03' + make_interval(days => i % 45, mins => i * 7);

INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol, aktif_mi, olusturma_tarihi)
SELECT t.kullanici_adi,
       t.kullanici_adi || '@ogr.ornek-universite.example',
       a.demo_hash,
       'ogrenci',
       t.aktif,
       t.olusturma
  FROM tmp_ogrenci AS t
 CROSS JOIN tmp_ayar AS a
 ORDER BY t.i;

INSERT INTO ogrenci (kullanici_id, koordinator_id, ogrenci_no, ad, soyad, bolum, sinif, hakkimda, cv_dosya_yolu)
SELECT k.kullanici_id, ko.koordinator_id, t.ogrenci_no, t.ad, t.soyad, t.bolum, t.sinif, t.hakkimda, t.cv_dosya_yolu
  FROM tmp_ogrenci  AS t
  JOIN kullanici    AS k  ON k.kullanici_adi  = t.kullanici_adi
  JOIN kullanici    AS kk ON kk.kullanici_adi = t.koordinator
  JOIN koordinator  AS ko ON ko.kullanici_id  = kk.kullanici_id
 ORDER BY t.i;

-- =============================================================================
-- 8. Öğrenci yetkinlikleri
-- =============================================================================
-- Tüm kayıtlar önce bir plan tablosunda toplanır, sonra 'sira' alanına göre
-- dalgalar halinde eklenir. Neden: İK-04 trigger'ı her yeni kaydın mevcut en
-- yüksek sayılan seviyeden büyük olmasını ister; önce tüm Başlangıç, sonra
-- Orta, sonra İleri kayıtları eklenince kural her zaman sağlanır. sira = 4,
-- "reddedilmiş üst seviyeden sonra alt seviye" örneği için ayrılmıştır.

CREATE TEMP TABLE tmp_oy_plan (
    kullanici_adi  VARCHAR(50),
    yetkinlik      VARCHAR(100),
    seviye         SMALLINT,
    kdurum         VARCHAR(10),
    kaciklama      TEXT,
    kanit          TEXT,
    eklenme        TIMESTAMPTZ,
    karar          TIMESTAMPTZ,
    sira           SMALLINT
) ON COMMIT DROP;

-- 8.1 Çekirdek demo öğrencileri
-- ogrenci001 × 'Junior Backend Geliştirici' (Veri Köprüsü) boşluk analizi:
--   Python 3 (firma onaylı)            → Karşılanıyor     (ister: İleri, firma onaylı)
--     Kayıt burada koordinatör durumu 'bekliyor' olarak eklenir; firma onayı
--     staj oluştuktan sonra bölüm 10'da verilir (İK-11 bunu gerektirir).
--   Django 2 (beyan)                   → Onay yetersiz    (ister: Orta, koordinatör onaylı)
--   PostgreSQL 2 (koordinatör onaylı)  → Karşılanıyor     (ister: Başlangıç, koordinatör onaylı)
--   İngilizce 1 (koordinatör onaylı)   → Seviye yetersiz  (ister: Orta)
--   Redis (kayıt yok)                  → Eksik            (tercih)
--   Docker 1: koordinatör onaylı ama firma reddetti → hiçbir hesapta sayılmaz (İK-47)
--   Linux 3 reddedildi, ardından Linux 2 eklendi → İK-04 reddedilmiş kaydı saymaz
INSERT INTO tmp_oy_plan VALUES
    ('ogrenci001', 'Python',          1, 'onaylandi',  NULL, 'Ders: Programlamaya Giriş',                       '2025-10-06 10:00+03', '2025-10-09 11:00+03', 1),
    ('ogrenci001', 'Python',          2, 'onaylandi',  NULL, 'https://git.example.com/ogrenci001/kutuphane-api', '2026-02-10 10:00+03', '2026-02-13 11:00+03', 2),
    ('ogrenci001', 'Python',          3, 'bekliyor',   NULL, 'Bulut Yazılım stajında üretim servisi geliştirdi', '2026-09-02 10:00+03', NULL,                  3),
    ('ogrenci001', 'Django',          2, 'beyan',      NULL, 'https://git.example.com/ogrenci001/blog-django',  '2026-10-15 10:00+03', NULL,                  2),
    ('ogrenci001', 'PostgreSQL',      2, 'onaylandi',  NULL, 'Ders: Veri Tabanı Yönetim Sistemleri',            '2026-02-10 10:30+03', '2026-02-13 11:00+03', 2),
    ('ogrenci001', 'İngilizce',       1, 'onaylandi',  NULL, NULL,                                              '2025-10-06 10:30+03', '2025-10-09 11:00+03', 1),
    ('ogrenci001', 'Git',             1, 'onaylandi',  NULL, NULL,                                              '2025-10-06 11:00+03', '2025-10-09 11:00+03', 1),
    ('ogrenci001', 'Git',             2, 'onaylandi',  NULL, 'https://git.example.com/ogrenci001',              '2026-02-10 11:00+03', '2026-02-13 11:00+03', 2),
    ('ogrenci001', 'Docker',          1, 'onaylandi',  NULL, 'Ders projesinde docker-compose kullandı',         '2026-02-10 11:30+03', '2026-02-13 11:00+03', 1),
    ('ogrenci001', 'Linux',           3, 'reddedildi', 'Kanıt İleri seviyeyi desteklemiyor; Orta seviye ile yeniden ekleyebilirsiniz.',
                                                             NULL,                                              '2026-03-01 10:00+03', '2026-03-04 15:00+03', 3),
    ('ogrenci001', 'Linux',           2, 'beyan',      NULL, 'Kişisel sunucu yönetimi',                         '2026-03-06 10:00+03', NULL,                  4),
    -- ogrenci002: stajı devam ediyor; firma onayı + firma reddi örnekleri
    ('ogrenci002', 'JavaScript',      1, 'onaylandi',  NULL, NULL,                                              '2025-10-07 10:00+03', '2025-10-10 10:00+03', 1),
    ('ogrenci002', 'JavaScript',      2, 'onaylandi',  NULL, 'https://git.example.com/ogrenci002/todo-app',     '2026-03-03 10:00+03', '2026-03-06 10:00+03', 2),
    ('ogrenci002', 'React',           1, 'onaylandi',  NULL, NULL,                                              '2025-12-01 10:00+03', '2025-12-04 10:00+03', 1),
    ('ogrenci002', 'React',           2, 'bekliyor',   NULL, 'https://git.example.com/ogrenci002/portfolyo',    '2026-10-01 10:00+03', NULL,                  2),
    ('ogrenci002', 'TypeScript',      1, 'beyan',      NULL, NULL,                                              '2026-11-01 10:00+03', NULL,                  1),
    ('ogrenci002', 'Git',             1, 'onaylandi',  NULL, NULL,                                              '2025-10-07 10:30+03', '2025-10-10 10:00+03', 1),
    ('ogrenci002', 'Figma',           1, 'onaylandi',  NULL, 'Ders: İnsan-Bilgisayar Etkileşimi',               '2026-03-03 11:00+03', '2026-03-06 10:00+03', 1),
    ('ogrenci002', 'İletişim',        2, 'onaylandi',  NULL, NULL,                                              '2026-03-03 11:30+03', '2026-03-06 10:00+03', 2),
    -- ogrenci003: ret sonrası yeniden başvuran öğrenci
    ('ogrenci003', 'Python',          1, 'onaylandi',  NULL, NULL,                                              '2025-10-08 10:00+03', '2025-10-11 10:00+03', 1),
    ('ogrenci003', 'Python',          2, 'bekliyor',   NULL, 'https://git.example.com/ogrenci003/hava-durumu',  '2026-10-20 10:00+03', NULL,                  2),
    ('ogrenci003', 'Django',          1, 'beyan',      NULL, NULL,                                              '2026-10-25 10:00+03', NULL,                  1),
    ('ogrenci003', 'PostgreSQL',      1, 'onaylandi',  NULL, NULL,                                              '2025-12-10 10:00+03', '2025-12-12 10:00+03', 1),
    ('ogrenci003', 'Git',             1, 'beyan',      NULL, NULL,                                              '2026-10-25 10:30+03', NULL,                  1),
    ('ogrenci003', 'SQL',             2, 'reddedildi', 'Belirtilen bağlantıya erişilemiyor; erişilebilir bir kanıt ekleyin.',
                                                             'https://git.example.com/ogrenci003/sql-odev',     '2026-04-20 10:00+03', '2026-04-23 10:00+03', 2),
    -- ogrenci004: yeni öğrenci, yalnızca beyan kayıtları
    ('ogrenci004', 'JavaScript',      1, 'beyan',      NULL, NULL,                                              '2026-10-01 10:00+03', NULL,                  1),
    ('ogrenci004', 'Node.js',         1, 'beyan',      NULL, NULL,                                              '2026-10-01 10:10+03', NULL,                  1),
    ('ogrenci004', 'React',           1, 'beyan',      NULL, NULL,                                              '2026-10-01 10:20+03', NULL,                  1),
    ('ogrenci004', 'Git',             1, 'beyan',      NULL, NULL,                                              '2026-10-01 10:30+03', NULL,                  1),
    -- ogrenci005: stajı planlandı (firma henüz karar veremez, İK-11)
    ('ogrenci005', 'C#',              1, 'onaylandi',  NULL, NULL,                                              '2025-10-09 10:00+03', '2025-10-12 10:00+03', 1),
    ('ogrenci005', 'C#',              2, 'onaylandi',  NULL, 'https://git.example.com/ogrenci005/platform-oyunu','2026-03-15 10:00+03', '2026-03-18 10:00+03', 2),
    ('ogrenci005', 'Unity',           1, 'onaylandi',  NULL, NULL,                                              '2025-11-15 10:00+03', '2025-11-18 10:00+03', 1),
    ('ogrenci005', 'Unity',           2, 'bekliyor',   NULL, 'Oyun jam projesi',                                '2026-09-20 10:00+03', NULL,                  2),
    ('ogrenci005', 'Git',             1, 'onaylandi',  NULL, NULL,                                              '2025-10-09 10:30+03', '2025-10-12 10:00+03', 1),
    ('ogrenci005', 'İngilizce',       2, 'onaylandi',  NULL, NULL,                                              '2026-03-15 10:30+03', '2026-03-18 10:00+03', 2),
    -- ogrenci006: başvurduğu pozisyon kapatıldı (İK-48)
    ('ogrenci006', 'Python',          1, 'onaylandi',  NULL, NULL,                                              '2025-10-10 10:00+03', '2025-10-13 10:00+03', 1),
    ('ogrenci006', 'SQL',             1, 'onaylandi',  NULL, NULL,                                              '2025-10-10 10:30+03', '2025-10-13 10:00+03', 1),
    ('ogrenci006', 'SQL',             2, 'onaylandi',  NULL, 'Ders: Veri Tabanı Yönetim Sistemleri',            '2026-03-20 10:00+03', '2026-03-23 10:00+03', 2),
    ('ogrenci006', 'Pandas',          1, 'bekliyor',   NULL, NULL,                                              '2026-10-10 10:00+03', NULL,                  1),
    ('ogrenci006', 'Analitik Düşünme',2, 'onaylandi',  NULL, NULL,                                              '2026-03-20 10:30+03', '2026-03-23 10:00+03', 2),
    -- ogrenci007: pasif hesap (İK-50)
    ('ogrenci007', 'Java',            1, 'onaylandi',  NULL, NULL,                                              '2025-10-11 10:00+03', '2025-10-14 10:00+03', 1),
    ('ogrenci007', 'Java',            2, 'onaylandi',  NULL, NULL,                                              '2026-03-25 10:00+03', '2026-03-28 10:00+03', 2),
    ('ogrenci007', 'Spring Boot',     1, 'onaylandi',  NULL, NULL,                                              '2026-03-25 10:30+03', '2026-03-28 10:00+03', 1),
    ('ogrenci007', 'SQL',             1, 'onaylandi',  NULL, NULL,                                              '2025-10-11 10:30+03', '2025-10-14 10:00+03', 1),
    -- ogrenci008: stajı iptal edildi
    ('ogrenci008', 'C++',             1, 'onaylandi',  NULL, NULL,                                              '2025-10-12 10:00+03', '2025-10-15 10:00+03', 1),
    ('ogrenci008', 'C++',             2, 'onaylandi',  NULL, 'Ders: Gömülü Sistemler',                          '2026-02-20 10:00+03', '2026-02-23 10:00+03', 2),
    ('ogrenci008', 'Linux',           1, 'onaylandi',  NULL, NULL,                                              '2025-10-12 10:30+03', '2025-10-15 10:00+03', 1),
    ('ogrenci008', 'Linux',           2, 'bekliyor',   NULL, NULL,                                              '2026-10-05 10:00+03', NULL,                  2),
    ('ogrenci008', 'Rust',            1, 'beyan',      NULL, NULL,                                              '2026-11-02 10:00+03', NULL,                  1);

-- 8.2 Üretilen öğrenciler için kariyer izine göre yetkinlik olasılıkları.
-- olasilik: öğrencinin bu yetkinliği eklemiş olma yüzdesi; tavan: en yüksek seviye.
-- 'ortak' satırları her izdeki öğrenciye uygulanır (iz listelerinde tekrar
-- edilmez; aksi halde aynı yetkinlik-seviye iki kez üretilip İK-03'e takılırdı).
CREATE TEMP TABLE tmp_iz_yetkinlik (
    k          INTEGER GENERATED ALWAYS AS IDENTITY,   -- üretimde karıştırma tohumu
    iz         VARCHAR(20),
    yetkinlik  VARCHAR(100),
    olasilik   SMALLINT,
    tavan      SMALLINT
) ON COMMIT DROP;

INSERT INTO tmp_iz_yetkinlik (iz, yetkinlik, olasilik, tavan) VALUES
    ('backend',  'Python', 90, 3), ('backend',  'Django', 60, 3), ('backend',  'Flask', 45, 2),
    ('backend',  'PostgreSQL', 75, 3), ('backend',  'SQL', 70, 3), ('backend',  'Redis', 30, 2),
    ('backend',  'Docker', 50, 2), ('backend',  'Linux', 50, 2), ('backend',  'Go', 20, 2),
    ('frontend', 'JavaScript', 90, 3), ('frontend', 'TypeScript', 60, 3), ('frontend', 'React', 70, 3),
    ('frontend', 'Angular', 35, 2), ('frontend', 'Vue.js', 35, 2), ('frontend', 'Figma', 40, 2),
    ('frontend', 'Node.js', 30, 2),
    ('web',      'JavaScript', 90, 3), ('web',      'Node.js', 75, 3), ('web',      'Express.js', 60, 2),
    ('web',      'React', 60, 3), ('web',      'MongoDB', 50, 2), ('web',      'PostgreSQL', 45, 2),
    ('web',      'Docker', 35, 2), ('web',      'TypeScript', 40, 2), ('web',      'GraphQL', 20, 1),
    ('devops',   'Linux', 90, 3), ('devops',   'Docker', 85, 3), ('devops',   'Kubernetes', 55, 2),
    ('devops',   'AWS', 50, 2), ('devops',   'Microsoft Azure', 25, 2), ('devops',   'CI/CD', 60, 2),
    ('devops',   'Terraform', 30, 2), ('devops',   'Python', 50, 2), ('devops',   'Go', 20, 1),
    ('java',     'Java', 95, 3), ('java',     'Spring Boot', 70, 3), ('java',     'SQL', 70, 2),
    ('java',     'PostgreSQL', 50, 2), ('java',     'Oracle Database', 25, 2), ('java',     'Docker', 35, 2),
    ('java',     'Kotlin', 20, 2),
    ('mobil',    'Kotlin', 80, 3), ('mobil',    'Java', 50, 2), ('mobil',    'Swift', 40, 2),
    ('mobil',    'Flutter', 55, 3), ('mobil',    'Figma', 25, 1), ('mobil',    'SQL', 30, 1),
    ('test',     'Python', 70, 2), ('test',     'Postman', 80, 3), ('test',     'Jira', 70, 2),
    ('test',     'SQL', 50, 2), ('test',     'Java', 35, 2), ('test',     'Kotlin', 20, 1),
    ('veri',     'Python', 95, 3), ('veri',     'SQL', 85, 3), ('veri',     'Pandas', 75, 3),
    ('veri',     'PostgreSQL', 50, 2), ('veri',     'TensorFlow', 35, 2), ('veri',     'MySQL', 30, 2),
    ('dotnet',   'C#', 95, 3), ('dotnet',   '.NET Core', 75, 3), ('dotnet',   'SQL', 70, 2),
    ('dotnet',   'Angular', 35, 2), ('dotnet',   'Microsoft Azure', 25, 2), ('dotnet',   'JavaScript', 40, 2),
    ('gomulu',   'C++', 90, 3), ('gomulu',   'Linux', 70, 3), ('gomulu',   'Python', 50, 2),
    ('gomulu',   'Rust', 20, 1), ('gomulu',   'Go', 15, 1),
    ('oyun',     'C#', 90, 3), ('oyun',     'Unity', 80, 3), ('oyun',     'C++', 45, 2),
    ('oyun',     'Figma', 20, 1), ('oyun',     'Python', 25, 1),
    ('ortak',    'Git', 85, 3), ('ortak',    'İngilizce', 75, 3), ('ortak',    'Takım Çalışması', 60, 2),
    ('ortak',    'İletişim', 55, 2), ('ortak',    'Problem Çözme', 55, 2), ('ortak',    'Analitik Düşünme', 45, 2),
    ('ortak',    'Zaman Yönetimi', 40, 2);

-- Üretim kuralları (h1, h2, h3, hs: öğrenci sırası i ve yetkinlik tohumu k'dan
-- türetilen sözde rastgele ama deterministik sayılar):
--   * h1 < olasilik ise öğrenci bu yetkinliği eklemiştir.
--   * ust: ulaşılan en yüksek seviye (h2'ye ve 4. sınıf olmaya göre, tavanla sınırlı).
--   * h3: geçmiş derinliği; ust'tan geriye 0–2 alt seviye kaydı da eklenir
--     (seviye yükseltme geçmişi, sözlük 2.12).
--   * En üst kayıt: %10 reddedildi, %15 bekliyor, %25 beyan, %50 onaylandi.
--     Alt (geçmiş) kayıtlar: %10 reddedildi, %90 onaylandi.
INSERT INTO tmp_oy_plan (kullanici_adi, yetkinlik, seviye, kdurum, kaciklama, kanit, eklenme, karar, sira)
SELECT o.kullanici_adi,
       iy.yetkinlik,
       s.seviye,
       d.kdurum,
       CASE WHEN d.kdurum = 'reddedildi' THEN
           (ARRAY['Kanıt beyan edilen seviyeyi desteklemiyor; daha kapsamlı bir proje bağlantısı ekleyin.',
                  'Belirtilen bağlantıya erişilemiyor.',
                  'Bu seviye için yeterli uygulama örneği bulunmuyor.'])[(o.i + iy.k) % 3 + 1]
       END,
       CASE (o.i + iy.k + s.seviye) % 4
           WHEN 0 THEN 'https://git.example.com/' || o.kullanici_adi || '/proje-' || iy.k || '-' || s.seviye
           WHEN 1 THEN 'Ders projesi'
       END,
       e.eklenme,
       e.eklenme + make_interval(days => 2 + (o.i + iy.k) % 12),
       s.seviye
  FROM tmp_ogrenci AS o
  JOIN tmp_iz_yetkinlik AS iy ON iy.iz IN (o.iz, 'ortak')
 CROSS JOIN LATERAL (
        SELECT (o.i * 7919 + iy.k * 104729 + 17) % 100 AS h1,
               (o.i * 31   + iy.k * 17)          % 10  AS h2,
               (o.i        + iy.k)               % 3   AS h3
       ) AS h
 CROSS JOIN LATERAL (
        SELECT least(iy.tavan,
                     1 + (h.h2 >= 4)::int
                       + (h.h2 >= 8 OR (o.sinif = 4 AND h.h2 >= 6))::int) AS ust
       ) AS u
 CROSS JOIN LATERAL generate_series(greatest(1, u.ust - h.h3), u.ust) AS s (seviye)
 CROSS JOIN LATERAL (
        SELECT CASE
                   WHEN (o.i * 13 + iy.k * 7 + s.seviye * 3) % 20 < 2  THEN 'reddedildi'
                   WHEN s.seviye < u.ust                               THEN 'onaylandi'
                   WHEN (o.i * 13 + iy.k * 7 + s.seviye * 3) % 20 < 5  THEN 'bekliyor'
                   WHEN (o.i * 13 + iy.k * 7 + s.seviye * 3) % 20 < 10 THEN 'beyan'
                   ELSE 'onaylandi'
               END AS kdurum
       ) AS d
 CROSS JOIN LATERAL (
        SELECT TIMESTAMPTZ '2025-10-01 10:00+03'
                 + make_interval(days  => (s.seviye - 1) * 120 + (o.i * 7 + iy.k * 3) % 90,
                                 hours => (o.i + iy.k) % 8) AS eklenme
       ) AS e
 WHERE o.i > 8
   AND h.h1 < iy.olasilik;

-- Dalgalar halinde ekleme (İK-04 için seviye sırası korunur)
DO $$
DECLARE
    v_sira  SMALLINT;
BEGIN
    FOR v_sira IN 1..4 LOOP
        INSERT INTO ogrenci_yetkinlik (ogrenci_id, yetkinlik_id, seviye_id, kanit, eklenme_tarihi,
                                       koordinator_durum, koordinator_karar_tarihi, koordinator_aciklama)
        SELECT o.ogrenci_id, y.yetkinlik_id, p.seviye, p.kanit, p.eklenme, p.kdurum,
               CASE WHEN p.kdurum IN ('onaylandi', 'reddedildi') THEN p.karar END,
               p.kaciklama
          FROM tmp_oy_plan AS p
          JOIN kullanici   AS k ON k.kullanici_adi = p.kullanici_adi
          JOIN ogrenci     AS o ON o.kullanici_id  = k.kullanici_id
          JOIN yetkinlik   AS y ON y.ad            = p.yetkinlik
         WHERE p.sira = v_sira
         ORDER BY p.eklenme, p.kullanici_adi COLLATE "C", p.yetkinlik COLLATE "C", p.seviye;
    END LOOP;
END;
$$;

-- =============================================================================
-- 9. Başvurular ve stajlar
-- =============================================================================
-- Başvurular plan tablosunda hazırlanır; kabul edilenlerin staj bilgisi de
-- aynı satırdadır. İK-22 constraint trigger'ı COMMIT anında her kabul
-- başvurusunun stajı olduğunu denetler; seed tek transaction olduğu için
-- başvuruların önce, stajların sonra eklenmesi bu kurala uyar.

CREATE TEMP TABLE tmp_basvuru_plan (
    kullanici_adi   VARCHAR(50),
    firma           VARCHAR(50),
    baslik          VARCHAR(150),
    durum           VARCHAR(12),
    basvuru_tarihi  TIMESTAMPTZ,
    karar_tarihi    TIMESTAMPTZ,
    karar_aciklama  TEXT,
    staj_durum      VARCHAR(12),
    staj_baslangic  DATE,
    staj_bitis      DATE
) ON COMMIT DROP;

-- 9.1 Çekirdek demo başvuruları
INSERT INTO tmp_basvuru_plan VALUES
    -- ogrenci001: tamamlanan staj + boşluk analizi demo pozisyonuna bekleyen başvuru
    ('ogrenci001', 'bulutyazilim',     'Backend Stajyeri',               'kabul',        '2026-03-10 10:00+03', '2026-03-24 14:00+03', 'Mülakat sonrası kabul edildi.',     'tamamlandi',   '2026-06-15', '2026-08-28'),
    ('ogrenci001', 'verikoprusu',      'Junior Backend Geliştirici',     'beklemede',    '2026-11-05 09:30+03', NULL, NULL,                                                  NULL, NULL, NULL),
    -- ogrenci002: devam eden staj + karar öncesi geri çekilen başvuru
    ('ogrenci002', 'bulutyazilim',     'Frontend Stajyeri',              'kabul',        '2026-06-05 10:00+03', '2026-06-19 14:00+03', 'Teknik görüşme başarılı.',          'devam_ediyor', '2026-09-07', NULL),
    ('ogrenci002', 'sepetpazaryeri',   'Frontend Stajyeri',              'geri_cekildi', '2026-05-20 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    -- ogrenci003: ret → aynı pozisyona yeniden başvuru (İK-19); kapatılacak pozisyona başvuru
    ('ogrenci003', 'bulutyazilim',     'Backend Stajyeri',               'ret',          '2026-04-02 10:00+03', '2026-04-16 11:00+03', 'Python seviyesi pozisyonun beklentisinin altında.', NULL, NULL, NULL),
    ('ogrenci003', 'bulutyazilim',     'Backend Stajyeri',               'beklemede',    '2026-11-10 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    ('ogrenci003', 'verikoprusu',      'Python Geliştirici Stajyeri',    'beklemede',    '2026-11-12 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    ('ogrenci003', 'maviufuk',         'Web Geliştirme Stajyeri',        'beklemede',    '2026-10-01 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    -- ogrenci004: geri çekme → aynı pozisyona yeniden başvuru
    ('ogrenci004', 'kuzeytek',         'Node.js Backend Stajyeri',       'geri_cekildi', '2026-10-05 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    ('ogrenci004', 'kuzeytek',         'Node.js Backend Stajyeri',       'beklemede',    '2026-11-15 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    -- ogrenci005: planlanan staj + ret
    ('ogrenci005', 'pikseloyun',       'Unity Oyun Geliştirme Stajyeri', 'kabul',        '2026-10-01 10:00+03', '2026-10-10 15:00+03', 'Portfolyo değerlendirmesi olumlu.', 'planlandi',    '2027-02-01', '2027-03-26'),
    ('ogrenci005', 'zaroyun',          'Mobil Oyun Geliştirici',         'ret',          '2026-09-12 10:00+03', '2026-09-25 10:00+03', 'Giriş seviyesi pozisyon için İleri düzey C# bekleniyor.', NULL, NULL, NULL),
    -- ogrenci006: kapatılacak pozisyona bekleyen başvuru (İK-48 ile reddedilecek)
    ('ogrenci006', 'verikoprusu',      'Veri Analisti Stajyeri',         'beklemede',    '2026-10-20 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    ('ogrenci006', 'verikoprusu',      'Veri Mühendisliği Stajyeri',     'beklemede',    '2026-11-01 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    -- ogrenci007: pasifleştirilen öğrencinin başvurusu geri çekildi (İK-50)
    ('ogrenci007', 'kodatolyesi',      'Java Stajyeri',                  'geri_cekildi', '2026-10-25 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL),
    -- ogrenci008: iptal edilen staj + bekleyen başvuru
    ('ogrenci008', 'kalkansavunma',    'Gömülü Yazılım Stajyeri',        'kabul',        '2026-04-10 10:00+03', '2026-04-24 10:00+03', 'Kabul edildi.',                     'iptal',        '2026-07-01', NULL),
    ('ogrenci008', 'atmacaelektronik', 'Gömülü Linux Stajyeri',          'beklemede',    '2026-11-03 10:00+03', NULL, NULL,                                                  NULL, NULL, NULL);

-- 9.2 Üretilen başvurular
-- Her üretilen öğrenci kendi izindeki AKTİF pozisyonlara 1–3 başvuru yapar
-- (izdeki pozisyon sayısını aşmadan, farklı pozisyonlara). İlk başvurusu
-- i % 5 = 0 olan aktif öğrencilerde kabul edilir: her öğrencinin en fazla bir
-- stajı olur. Pasif öğrencinin bekleyen başvurusu geri çekilmiş sayılır (İK-50).
WITH iz_pozisyon AS (
    SELECT t.iz, t.firma, t.baslik,
           (row_number() OVER (PARTITION BY t.iz ORDER BY t.firma COLLATE "C", t.baslik COLLATE "C") - 1)::int AS rn,
           (count(*)     OVER (PARTITION BY t.iz))::int                                AS adet
      FROM tmp_pozisyon AS t
     WHERE t.plan = 'aktif'
),
secim AS (
    SELECT o.i, o.kullanici_adi, o.aktif, n.k, p.firma, p.baslik
      FROM tmp_ogrenci AS o
     CROSS JOIN LATERAL (SELECT max(adet) AS adet FROM iz_pozisyon WHERE iz = o.iz) AS c
     CROSS JOIN LATERAL generate_series(0, least(1 + (o.i * 37 / 7) % 3, c.adet) - 1) AS n (k)
      JOIN iz_pozisyon AS p ON p.iz = o.iz AND p.rn = (o.i / 11 + n.k) % c.adet
     WHERE o.i > 8
),
durumlu AS (
    SELECT s.*,
           CASE
               WHEN s.k = 0 AND s.i % 5 = 0 AND s.aktif         THEN 'kabul'
               WHEN (s.i * 3 + s.k * 11) % 10 < 5               THEN CASE WHEN s.aktif THEN 'beklemede' ELSE 'geri_cekildi' END
               WHEN (s.i * 3 + s.k * 11) % 10 < 8               THEN 'ret'
               ELSE 'geri_cekildi'
           END AS durum,
           CASE (s.i / 5) % 10
               WHEN 0 THEN 'planlandi'    WHEN 1 THEN 'planlandi'    WHEN 2 THEN 'planlandi'
               WHEN 3 THEN 'devam_ediyor' WHEN 4 THEN 'devam_ediyor' WHEN 5 THEN 'devam_ediyor'
               WHEN 6 THEN 'tamamlandi'   WHEN 7 THEN 'tamamlandi'   WHEN 8 THEN 'tamamlandi'
               ELSE 'iptal'
           END AS staj_durum_aday
      FROM secim AS s
)
INSERT INTO tmp_basvuru_plan
SELECT d.kullanici_adi, d.firma, d.baslik, d.durum,
       -- Başvuru tarihi: kabulde staj takvimine göre, diğerlerinde duruma göre
       CASE d.durum
           WHEN 'kabul' THEN
               CASE d.staj_durum_aday
                   WHEN 'tamamlandi'   THEN TIMESTAMPTZ '2026-03-02 10:00+03' + make_interval(days => d.i % 50)
                   WHEN 'devam_ediyor' THEN TIMESTAMPTZ '2026-06-01 10:00+03' + make_interval(days => d.i % 50)
                   WHEN 'planlandi'    THEN TIMESTAMPTZ '2026-09-15 10:00+03' + make_interval(days => d.i % 40)
                   ELSE                     TIMESTAMPTZ '2026-04-01 10:00+03' + make_interval(days => d.i % 40)
               END
           WHEN 'beklemede' THEN TIMESTAMPTZ '2026-10-20 10:00+03' + make_interval(days => (d.i + d.k) % 35)
           WHEN 'ret'       THEN TIMESTAMPTZ '2026-04-01 10:00+03' + make_interval(days => (d.i * 3 + d.k) % 150)
           ELSE                  TIMESTAMPTZ '2026-04-15 10:00+03' + make_interval(days => (d.i + d.k * 5) % 150)
       END AS basvuru_tarihi,
       NULL, NULL,                                         -- karar alanları aşağıda doldurulur
       CASE WHEN d.durum = 'kabul' THEN d.staj_durum_aday END,
       NULL, NULL
  FROM durumlu AS d;

-- Karar ve staj tarihleri başvuru tarihinden türetilir
UPDATE tmp_basvuru_plan AS bp
   SET karar_tarihi   = CASE bp.durum
                            WHEN 'kabul' THEN bp.basvuru_tarihi + INTERVAL '10 days'
                            WHEN 'ret'   THEN bp.basvuru_tarihi + INTERVAL '12 days'
                        END,
       karar_aciklama = CASE bp.durum
                            WHEN 'kabul' THEN 'Mülakat sonrası kabul edildi.'
                            WHEN 'ret'   THEN (ARRAY['Aranan yetkinlik seviyesi karşılanmıyor.',
                                                     'Pozisyon için daha deneyimli bir aday seçildi.',
                                                     'Başvuru dönemi içinde kontenjan doldu.',
                                                     'Zorunlu yetkinliklerde onay düzeyi yetersiz.'])[extract(doy FROM bp.basvuru_tarihi)::int % 4 + 1]
                        END,
       staj_baslangic = CASE bp.staj_durum
                            WHEN 'tamamlandi'   THEN DATE '2026-06-15' + extract(doy FROM bp.basvuru_tarihi)::int % 14
                            WHEN 'devam_ediyor' THEN DATE '2026-09-01' + extract(doy FROM bp.basvuru_tarihi)::int % 30
                            WHEN 'planlandi'    THEN DATE '2027-02-01' + extract(doy FROM bp.basvuru_tarihi)::int % 10
                            WHEN 'iptal'        THEN DATE '2026-07-01'
                        END
  FROM tmp_ogrenci AS o
 WHERE o.kullanici_adi = bp.kullanici_adi
   AND o.i > 8;                                            -- yalnızca üretilen başvurular

UPDATE tmp_basvuru_plan AS bp
   SET staj_bitis = CASE bp.staj_durum
                        WHEN 'tamamlandi'   THEN bp.staj_baslangic + 70
                        WHEN 'devam_ediyor' THEN CASE WHEN extract(doy FROM bp.basvuru_tarihi)::int % 2 = 0 THEN DATE '2026-12-31' END
                        WHEN 'planlandi'    THEN bp.staj_baslangic + 60
                    END
  FROM tmp_ogrenci AS o
 WHERE o.kullanici_adi = bp.kullanici_adi
   AND o.i > 8;                                            -- yalnızca üretilen başvurular

-- Ret sonrası yeniden başvuru (İK-19): reddedilen üretilmiş başvuruların
-- bir kısmında öğrenci aynı pozisyona tekrar başvurmuştur.
INSERT INTO tmp_basvuru_plan (kullanici_adi, firma, baslik, durum, basvuru_tarihi)
SELECT bp.kullanici_adi, bp.firma, bp.baslik, 'beklemede', bp.karar_tarihi + INTERVAL '20 days'
  FROM tmp_basvuru_plan AS bp
  JOIN tmp_ogrenci      AS o ON o.kullanici_adi = bp.kullanici_adi
 WHERE bp.durum = 'ret'
   AND o.i > 8
   AND o.i % 3 = 0
   AND o.aktif;

INSERT INTO basvuru (ogrenci_id, pozisyon_id, basvuru_tarihi, durum, karar_tarihi, karar_aciklama)
SELECT o.ogrenci_id, p.pozisyon_id, bp.basvuru_tarihi, bp.durum, bp.karar_tarihi, bp.karar_aciklama
  FROM tmp_basvuru_plan AS bp
  JOIN kullanici AS ko ON ko.kullanici_adi = bp.kullanici_adi
  JOIN ogrenci   AS o  ON o.kullanici_id   = ko.kullanici_id
  JOIN kullanici AS kf ON kf.kullanici_adi = bp.firma
  JOIN firma     AS f  ON f.kullanici_id   = kf.kullanici_id
  JOIN pozisyon  AS p  ON p.firma_id = f.firma_id AND p.baslik = bp.baslik
 ORDER BY bp.basvuru_tarihi, bp.kullanici_adi COLLATE "C", bp.firma COLLATE "C", bp.baslik COLLATE "C";

-- Staj yalnızca kabul edilmiş başvurudan (İK-23). Bir öğrenci–pozisyon
-- çifti için en fazla bir kabul başvurusu olabileceğinden (uq_basvuru_etkin)
-- eşleşme tektir.
INSERT INTO staj (basvuru_id, baslangic_tarihi, bitis_tarihi, durum)
SELECT b.basvuru_id, bp.staj_baslangic, bp.staj_bitis, bp.staj_durum
  FROM tmp_basvuru_plan AS bp
  JOIN kullanici AS ko ON ko.kullanici_adi = bp.kullanici_adi
  JOIN ogrenci   AS o  ON o.kullanici_id   = ko.kullanici_id
  JOIN kullanici AS kf ON kf.kullanici_adi = bp.firma
  JOIN firma     AS f  ON f.kullanici_id   = kf.kullanici_id
  JOIN pozisyon  AS p  ON p.firma_id = f.firma_id AND p.baslik = bp.baslik
  JOIN basvuru   AS b  ON b.ogrenci_id = o.ogrenci_id AND b.pozisyon_id = p.pozisyon_id AND b.durum = 'kabul'
 WHERE bp.durum = 'kabul'
 ORDER BY bp.staj_baslangic, bp.kullanici_adi COLLATE "C";

-- =============================================================================
-- 10. Firma yetkinlik kararları (İK-11, İK-12, İK-47)
-- =============================================================================
-- Yalnızca firmada 'devam_ediyor' / 'tamamlandi' stajı olan öğrenciye karar
-- verilir; trg_ogrenci_yetkinlik_ik11_firma_karar bunu ayrıca doğrular.

-- 10.1 Çekirdek demo kararları
UPDATE ogrenci_yetkinlik AS oy
   SET firma_durum        = v.firma_durum,
       onaylayan_firma_id = f.firma_id,
       firma_karar_tarihi = v.karar_tarihi,
       firma_aciklama     = v.aciklama
  FROM (VALUES
        ('ogrenci001', 'Python',     3, 'bulutyazilim', 'onaylandi',  TIMESTAMPTZ '2026-08-29 16:00+03', NULL),
        ('ogrenci001', 'PostgreSQL', 2, 'bulutyazilim', 'onaylandi',  TIMESTAMPTZ '2026-08-29 16:00+03', NULL),
        ('ogrenci001', 'Git',        2, 'bulutyazilim', 'onaylandi',  TIMESTAMPTZ '2026-08-29 16:00+03', NULL),
        ('ogrenci001', 'Docker',     1, 'bulutyazilim', 'reddedildi', TIMESTAMPTZ '2026-08-29 16:05+03',
         'Staj süresince Docker kullanımı gözlemlenmedi.'),
        ('ogrenci002', 'JavaScript', 2, 'bulutyazilim', 'onaylandi',  TIMESTAMPTZ '2026-11-02 15:00+03', NULL),
        ('ogrenci002', 'React',      2, 'bulutyazilim', 'onaylandi',  TIMESTAMPTZ '2026-11-02 15:00+03', NULL),
        ('ogrenci002', 'Figma',      1, 'bulutyazilim', 'reddedildi', TIMESTAMPTZ '2026-11-02 15:05+03',
         'Stajda tasarım aracı kullanımı beklenen düzeyde değildi.')
       ) AS v (ogrenci, yetkinlik, seviye, firma, firma_durum, karar_tarihi, aciklama)
  JOIN kullanici AS ko ON ko.kullanici_adi = v.ogrenci
  JOIN ogrenci   AS o  ON o.kullanici_id   = ko.kullanici_id
  JOIN yetkinlik AS y  ON y.ad             = v.yetkinlik
  JOIN kullanici AS kf ON kf.kullanici_adi = v.firma
  JOIN firma     AS f  ON f.kullanici_id   = kf.kullanici_id
 WHERE oy.ogrenci_id   = o.ogrenci_id
   AND oy.yetkinlik_id = y.yetkinlik_id
   AND oy.seviye_id    = v.seviye;

-- 10.2 Üretilen kararlar: stajyerin, staj pozisyonunun beklediği her
-- yetkinlikteki en yüksek kaydına firma karar verir (~%85 onay, ~%15 ret).
-- DISTINCT ON her (öğrenci, yetkinlik) için tek kayıt seçer; her öğrencinin
-- en fazla bir stajı olduğundan güncelleme belirlenimcidir.
UPDATE ogrenci_yetkinlik AS oy
   SET firma_durum        = a.firma_durum,
       onaylayan_firma_id = a.firma_id,
       firma_karar_tarihi = a.karar_tarihi,
       firma_aciklama     = CASE WHEN a.firma_durum = 'reddedildi'
                                 THEN 'Staj süresince bu seviyede uygulama gözlemlenmedi.' END
  FROM (
        SELECT DISTINCT ON (x.ogrenci_id, x.yetkinlik_id)
               x.ogrenci_yetkinlik_id, x.firma_id,
               CASE WHEN (x.i + x.seviye_id + length(x.yetkinlik_ad)) % 7 = 0
                    THEN 'reddedildi' ELSE 'onaylandi' END AS firma_durum,
               CASE x.staj_durum
                   WHEN 'tamamlandi' THEN (x.bitis_tarihi     + 3)  + TIME '15:00'
                   ELSE                   (x.baslangic_tarihi + 30) + TIME '15:00'
               END::timestamptz AS karar_tarihi
          FROM (
                SELECT oy2.ogrenci_yetkinlik_id, oy2.ogrenci_id, oy2.yetkinlik_id, oy2.seviye_id,
                       p.firma_id, s.durum AS staj_durum, s.baslangic_tarihi, s.bitis_tarihi,
                       t.i, y.ad AS yetkinlik_ad
                  FROM staj               AS s
                  JOIN basvuru            AS b   ON b.basvuru_id    = s.basvuru_id
                  JOIN pozisyon           AS p   ON p.pozisyon_id   = b.pozisyon_id
                  JOIN pozisyon_yetkinlik AS pyk ON pyk.pozisyon_id = p.pozisyon_id
                  JOIN ogrenci_yetkinlik  AS oy2 ON oy2.ogrenci_id  = b.ogrenci_id
                                                AND oy2.yetkinlik_id = pyk.yetkinlik_id
                  JOIN yetkinlik          AS y   ON y.yetkinlik_id  = oy2.yetkinlik_id
                  JOIN ogrenci            AS o   ON o.ogrenci_id    = b.ogrenci_id
                  JOIN tmp_ogrenci        AS t   ON t.ogrenci_no    = o.ogrenci_no
                 WHERE s.durum IN ('devam_ediyor', 'tamamlandi')
                   AND t.i > 8
               ) AS x
         ORDER BY x.ogrenci_id, x.yetkinlik_id, x.seviye_id DESC
       ) AS a
 WHERE oy.ogrenci_yetkinlik_id = a.ogrenci_yetkinlik_id;

-- =============================================================================
-- 11. Pasifleştirmeler (İK-48, İK-49)
-- =============================================================================
-- Uygulamanın tek transaction'da yaptığı işlemin seed karşılığı:
--   * Mavi Ufuk firma hesabı pasifleşir → tüm aktif pozisyonları kapanır (İK-49)
--   * Veri Köprüsü 'Veri Analisti Stajyeri' pozisyonunu kapatır
--   * Kapanan pozisyonların bekleyen başvuruları "Pozisyon kapatıldı" ile reddedilir (İK-48)

UPDATE kullanici
   SET aktif_mi = FALSE
 WHERE kullanici_adi = 'maviufuk';

UPDATE pozisyon AS p
   SET aktif_mi = FALSE
  FROM tmp_pozisyon AS t
  JOIN kullanici    AS k ON k.kullanici_adi = t.firma
  JOIN firma        AS f ON f.kullanici_id  = k.kullanici_id
 WHERE t.plan     = 'kapatilacak'
   AND p.firma_id = f.firma_id
   AND p.baslik   = t.baslik;

UPDATE basvuru AS b
   SET durum          = 'ret',
       karar_tarihi   = TIMESTAMPTZ '2026-11-20 17:00+03',
       karar_aciklama = 'Pozisyon kapatıldı'
  FROM pozisyon AS p
 WHERE p.pozisyon_id = b.pozisyon_id
   AND NOT p.aktif_mi
   AND b.durum = 'beklemede';

-- =============================================================================
-- 12. Yükleme doğrulaması
-- =============================================================================
-- Doğal anahtar JOIN'lerinde bir ad yanlış yazılırsa ilgili satır hata
-- vermeden düşer (INNER JOIN). Bu blok plan tablolarındaki satır sayısını
-- eklenen satırlarla karşılaştırır ve NFR-07 alt sınırlarını kontrol eder.
-- Herhangi bir uyumsuzlukta transaction tümüyle geri alınır.
DO $$
DECLARE
    v_hatalar  TEXT[] := '{}';
    r          RECORD;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            ('kullanici',          (SELECT count(*) FROM kullanici),
                                   5 + (SELECT count(*) FROM tmp_firma) + (SELECT count(*) FROM tmp_ogrenci)),
            ('koordinator',        (SELECT count(*) FROM koordinator),        5::bigint),
            ('firma',              (SELECT count(*) FROM firma),              (SELECT count(*) FROM tmp_firma)),
            ('pozisyon',           (SELECT count(*) FROM pozisyon),           (SELECT count(*) FROM tmp_pozisyon)),
            ('pozisyon_yetkinlik', (SELECT count(*) FROM pozisyon_yetkinlik), (SELECT count(*) FROM tmp_pozisyon_yetkinlik)),
            ('yetkinlik',          (SELECT count(*) FROM yetkinlik),          48::bigint),
            ('yetkinlik_talebi',   (SELECT count(*) FROM yetkinlik_talebi),   8::bigint),
            ('sektor_talebi',      (SELECT count(*) FROM sektor_talebi),      5::bigint),
            ('ogrenci',            (SELECT count(*) FROM ogrenci),            (SELECT count(*) FROM tmp_ogrenci)),
            ('ogrenci_yetkinlik',  (SELECT count(*) FROM ogrenci_yetkinlik),  (SELECT count(*) FROM tmp_oy_plan)),
            ('basvuru',            (SELECT count(*) FROM basvuru),            (SELECT count(*) FROM tmp_basvuru_plan)),
            ('staj',               (SELECT count(*) FROM staj),
                                   (SELECT count(*) FROM tmp_basvuru_plan WHERE durum = 'kabul')),
            -- 10.1'deki 7 çekirdek firma kararının hepsi eşleşmiş olmalı
            ('cekirdek firma kararı', (SELECT count(*) FROM ogrenci_yetkinlik oy
                                         JOIN ogrenci o   ON o.ogrenci_id   = oy.ogrenci_id
                                         JOIN kullanici k ON k.kullanici_id = o.kullanici_id
                                        WHERE k.kullanici_adi IN ('ogrenci001', 'ogrenci002')
                                          AND oy.firma_durum <> 'yok'), 7::bigint)
        ) AS t (tablo, gerceklesen, beklenen)
    LOOP
        IF r.gerceklesen <> r.beklenen THEN
            v_hatalar := v_hatalar || format('%s: beklenen %s, eklenen %s', r.tablo, r.beklenen, r.gerceklesen);
        END IF;
    END LOOP;

    -- NFR-07 alt sınırları
    IF (SELECT count(*) FROM ogrenci) < 200 THEN
        v_hatalar := v_hatalar || 'NFR-07: öğrenci sayısı 200''den az'::text;
    END IF;
    IF (SELECT count(*) FROM pozisyon) < 50 THEN
        v_hatalar := v_hatalar || 'NFR-07: pozisyon sayısı 50''den az'::text;
    END IF;
    IF (SELECT count(*) FROM ogrenci_yetkinlik) < 2000 THEN
        v_hatalar := v_hatalar || 'NFR-07: öğrenci–yetkinlik kaydı 2000''den az'::text;
    END IF;

    IF cardinality(v_hatalar) > 0 THEN
        RAISE EXCEPTION 'Seed doğrulaması başarısız: %', array_to_string(v_hatalar, '; ');
    END IF;
END;
$$;

-- pgcrypto yalnızca yukarıdaki tek seferlik hash üretimi için gerekliydi
-- (db/schema.sql'de ona bağımlı fonksiyon/varsayılan değer yoktur). Hash artık
-- tmp_ayar üzerinden düz metin olarak kullanıldığından eklenti kaldırılır:
-- çalışma ortamındaki saldırı yüzeyi küçülür. COMMIT'ten önce, aynı transaction'da.
DROP EXTENSION IF EXISTS pgcrypto;

COMMIT;

