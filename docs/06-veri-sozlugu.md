# 06 — Veri Sözlüğü

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v0.8.1 (taslak, ekip incelemesine açık)
**Hazırlayan:** Analist — Tahir TAŞ
**Tarih:** 28.11.2026
**İlgili görev:** P2-03 — Varlıkları ve veri sözlüğünü çıkar
**Veri tabanı:** PostgreSQL

| Sürüm | Tarih | Değişiklik | Yazan |
|---|---|---|---|
| v0.1 | 26.11.2026 | İlk taslak | Tahir TAŞ |
| v0.2 | 26.11.2026 | Açık sorular karara bağlandı; `basvuru` ve `yetkinlik_talebi` eklendi; `staj` başvuruya bağlandı; ret gerekçeleri eklendi | Tahir TAŞ |
| v0.3 | 26.11.2026 | Kendi kendine kayıt (İK-30) | Tahir TAŞ |
| v0.4 | 27.11.2026 | Koordinatör = yönetici; öğrenciye otomatik koordinatör atama; firma sektörü sonradan seçilir, `sektor_talebi` eklendi; karar geri alma; ret sonrası tekrar başvuru; sektör beklentisi tanımı; seviye kuralında reddedilmiş kayıtlar hariç | Tahir TAŞ |
| v0.5 | 28.11.2026 | Veri tipi optimizasyonu (SMALLINT sözlük anahtarları, TIMESTAMPTZ, durum alanı uzunlukları); `onay_duzeyi` sözlük tablosu; büyük/küçük harf duyarsız benzersizlik; FK indeksleri; ret sonrası yeniden onay kuralı (İK-46). Şema PostgreSQL 16'da kurularak doğrulandı | Tahir TAŞ |
| v0.6 | 28.11.2026 | Firma reddi koordinatör onayından ağır basar (İK-47); pozisyon/firma/öğrenci pasifleştirmenin başvurulara etkisi (İK-48 – İK-50) | Tahir TAŞ |
| v0.7 | 28.11.2026 | Talep tablolarını ayırma gerekçesi düzeltildi (normal form ihlali değil, tasarım tercihi); normalizasyon notlarından `08-normalizasyon.md`'ye bağlantı | Tahir TAŞ |
| v0.8 | 28.11.2026 | Şema incelemesindeki karar noktaları (#17): stajı sonlanan başvuru `kapandi` olur ve yeniden başvuruya açılır (İK-19, İK-51); sonlanmış staj değiştirilemez (İK-52); firmanın reddettiği kayıt koordinatör onaylı olsa da silinebilir (İK-06); boş veya yalnızca boşluktan oluşan ret gerekçesi kabul edilmez; ilişki tablosuna `yetkinlik_talebi.kategori_id` eklendi | Tahir TAŞ |
| v0.8.1 | 30.11.2026 | İK-41'e firma hesabı aktiflik koşulu açıkça eklendi (İK-49 ile uyum); İK-52 tetikleyici mesajı kurala göre daraltıldı | Tahir TAŞ |
| v0.8.2 | 05.12.2026 | İK-04 trigger'ı reddedilmiş kaydı yeniden sayılan yapan durum geçişlerini de denetler; İK-23: staj `basvuru_id` değeri değiştirilemez; kullanıcı adı/e-posta benzersizlik ifadesi şemadaki `COLLATE "und-x-icu"` biçimine uyduruldu | Tarık Kılıç |
| v0.9 | 07.12.2026 | Pasif öğrencinin görünürlüğü (İK-53, #22): öğrenci merkezli veriler yalnızca koordinatörüne görünür; firmanın başvuru ve staj geçmişi korunur | Tahir TAŞ |

> Bu belge mantıksal tasarımın temelidir. ER diyagramı (P2-04) ve `schema.sql` (P2-08) bu belgeyle tutarlı olmalıdır.

**Gösterim:**

- `PK` birincil anahtar · `FK` yabancı anahtar · `UQ` benzersiz · `NN` boş olamaz
- Kimlik alanları `GENERATED ALWAYS AS IDENTITY` ile otomatik artar. Tip seçimi için bkz. Bölüm 6.
- Tarih-saat alanları `TIMESTAMPTZ` (saat dilimi bilgili), yalnızca tarih alanları `DATE`'tir.
- Tablo ve alan adları küçük harf, Türkçe karaktersiz, `snake_case`.

---

## 1. Varlık listesi

| # | Tablo | Açıklama | Tür |
|---|---|---|---|
| 1 | `kullanici` | Sisteme giriş yapan tüm hesaplar | Temel |
| 2 | `koordinator` | Staj koordinatörü / danışman profili | Temel |
| 3 | `ogrenci` | Öğrenci profili | Temel |
| 4 | `sektor` | Sektör/alan tanımları | Sözlük |
| 5 | `firma` | Firma profili | Temel |
| 6 | `yetkinlik_kategori` | Yetkinlik kategorileri | Sözlük |
| 7 | `yetkinlik` | Ortak yetkinlik/teknoloji havuzu | Sözlük |
| 8 | `yetkinlik_talebi` | Firmanın havuza yeni yetkinlik ekleme talebi | Süreç |
| 8a | `sektor_talebi` | Firmanın yeni sektör ekleme talebi | Süreç |
| 9 | `seviye` | Seviye ölçeği (Başlangıç, Orta, İleri) | Sözlük |
| 9a | `onay_duzeyi` | Onay düzeyi ölçeği (Beyan, Koordinatör onaylı, Firma onaylı) | Sözlük |
| 10 | `pozisyon` | Staj / giriş seviyesi pozisyonu | Temel |
| 11 | `pozisyon_yetkinlik` | Pozisyonun beklediği yetkinlikler (M:N) | İlişki |
| 12 | `ogrenci_yetkinlik` | Öğrencinin beyan ettiği yetkinlikler ve onay durumları (M:N) | İlişki |
| 13 | `basvuru` | Öğrencinin pozisyona başvurusu (M:N) | İlişki / Süreç |
| 14 | `staj` | Kabul edilen başvurudan oluşan staj | Süreç |

---

## 2. Tablolar

### 2.1 `kullanici`

Tüm roller için ortak giriş bilgileri. Profil bilgileri rol tablolarında tutulur. Öğrenci ve firma hesapları kayıt formuyla, koordinatör hesapları sistem (seed) veya mevcut bir koordinatör tarafından oluşturulur.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| kullanici_id | INTEGER | PK | |
| kullanici_adi | VARCHAR(50) | NN, UQ* | Giriş adı |
| eposta | VARCHAR(255) | NN, UQ* | İletişim e-postası |
| sifre_hash | VARCHAR(255) | NN | bcrypt/argon2 hash; düz şifre asla saklanmaz |
| rol | VARCHAR(12) | NN, CHECK IN ('ogrenci','koordinator','firma') | |
| aktif_mi | BOOLEAN | NN, DEFAULT TRUE | Silme yerine pasifleştirme; koordinatör (yönetici) değiştirir |
| sifre_degistirilmeli | BOOLEAN | NN, DEFAULT FALSE | Koordinatör tarafından geçici şifreyle oluşturulan hesapta TRUE; ilk girişte şifre değişimi zorunlu |
| olusturma_tarihi | TIMESTAMPTZ | NN, DEFAULT now() | |

\* Büyük/küçük harf duyarsız benzersizlik: `CREATE UNIQUE INDEX ... ON kullanici (lower(kullanici_adi COLLATE "und-x-icu"))` ve `(lower(eposta COLLATE "und-x-icu"))` (ICU kökü: sorgularda aynı ifade kullanılmalıdır, aksi halde indeks devreye girmez). Böylece `Ali@x.com` ile `ali@x.com` ayrı hesap açamaz.

### 2.2 `koordinator`

Koordinatörler sistemin yöneticisidir (bkz. İK-31 – İK-35).

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| koordinator_id | SMALLINT | PK | |
| kullanici_id | INTEGER | FK → kullanici, NN, UQ | 1:1 hesap bağlantısı |
| ad | VARCHAR(50) | NN | |
| soyad | VARCHAR(50) | NN | |
| unvan | VARCHAR(50) | | Ör. Öğr. Gör., Dr. Öğr. Üyesi |
| bolum | VARCHAR(100) | NN | |

### 2.3 `ogrenci`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| ogrenci_id | INTEGER | PK | |
| kullanici_id | INTEGER | FK → kullanici, NN, UQ | 1:1 hesap bağlantısı |
| koordinator_id | SMALLINT | FK → koordinator, NN | Kayıtta sistem tarafından otomatik atanır (N:1); yalnızca koordinatör aktarabilir |
| ogrenci_no | VARCHAR(20) | NN, UQ | Sentetik numara |
| ad | VARCHAR(50) | NN | |
| soyad | VARCHAR(50) | NN | |
| bolum | VARCHAR(100) | NN | |
| sinif | SMALLINT | NN, CHECK BETWEEN 1 AND 4 | |
| hakkimda | TEXT | CHECK char_length ≤ 2000 | |
| cv_dosya_yolu | VARCHAR(255) | | PDF dosyasının sunucudaki yolu; dosya veri tabanında tutulmaz |

### 2.4 `sektor`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| sektor_id | SMALLINT | PK | |
| ad | VARCHAR(100) | NN, UQ | Ör. Yazılım, Finans Teknolojileri, Savunma |
| aciklama | TEXT | | |

### 2.5 `firma`

Bir firma en fazla bir sektöre aittir ve tek hesapla temsil edilir. Sektör kayıt sırasında seçilmez; firma profilinden sonradan seçilir.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| firma_id | INTEGER | PK | |
| kullanici_id | INTEGER | FK → kullanici, NN, UQ | Tek temsilci hesabı (1:1) |
| sektor_id | SMALLINT | FK → sektor | Tek sektör (N:1); kayıttan sonra seçilene kadar NULL. NULL iken pozisyon açılamaz (İK-39) |
| ad | VARCHAR(150) | NN, UQ | |
| sehir | VARCHAR(50) | | |
| web_sitesi | VARCHAR(255) | | |
| aciklama | TEXT | | |

### 2.6 `yetkinlik_kategori`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| kategori_id | SMALLINT | PK | |
| ad | VARCHAR(50) | NN, UQ | Ör. Programlama Dili, Veri Tabanı, Framework, Araç, Yumuşak Beceri |

### 2.7 `yetkinlik`

Havuzu koordinatör yönetir.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| yetkinlik_id | SMALLINT | PK | |
| kategori_id | SMALLINT | FK → yetkinlik_kategori, NN | |
| ad | VARCHAR(100) | NN, UQ | Ör. Python, PostgreSQL, Git |
| aciklama | TEXT | | |

### 2.8 `yetkinlik_talebi`

Firmanın havuzda olmayan bir yetkinlik için koordinatöre gönderdiği talep. Onaylanırsa yetkinlik havuza eklenir ve talep bu kayda bağlanır.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| talep_id | INTEGER | PK | |
| firma_id | INTEGER | FK → firma, NN | Talebi gönderen firma |
| onerilen_ad | VARCHAR(100) | NN | |
| kategori_id | SMALLINT | FK → yetkinlik_kategori, NN | Önerilen kategori |
| aciklama | TEXT | | Talebin gerekçesi |
| talep_tarihi | TIMESTAMPTZ | NN, DEFAULT now() | |
| durum | VARCHAR(10) | NN, CHECK IN ('beklemede','onaylandi','reddedildi'), DEFAULT 'beklemede' | |
| karar_veren_koordinator_id | SMALLINT | FK → koordinator | |
| karar_tarihi | TIMESTAMPTZ | | |
| karar_aciklama | TEXT | | Ret gerekçesi |
| olusturulan_yetkinlik_id | SMALLINT | FK → yetkinlik, UQ | Onay sonucu eklenen yetkinlik |

Tablo düzeyi CHECK kısıtları:

```sql
-- Beklemedeyken karar alanları boş; karar verildiyse koordinatör ve tarih dolu
CHECK (
  (durum =  'beklemede' AND karar_veren_koordinator_id IS NULL     AND karar_tarihi IS NULL) OR
  (durum <> 'beklemede' AND karar_veren_koordinator_id IS NOT NULL AND karar_tarihi IS NOT NULL)
)
-- Onaylanan talep bir yetkinliğe bağlı olmalı; diğerleri bağlanamaz
CHECK ( (durum = 'onaylandi') = (olusturulan_yetkinlik_id IS NOT NULL) )
-- Ret gerekçesi zorunlu; boş veya yalnızca boşluktan oluşan metin kabul edilmez
CHECK ( durum <> 'reddedildi' OR COALESCE(btrim(karar_aciklama), '') <> '' )
```

> Not: `... OR btrim(karar_aciklama) <> ''` biçimi yanlış olur: gerekçe NULL iken ifade NULL döner ve CHECK geçer. `COALESCE` NULL'ı da boş metin gibi reddeder.

### 2.8a `sektor_talebi`

Firmanın, listede olmayan bir sektör için koordinatöre gönderdiği talep. Onaylanırsa sektör eklenir; talep eden firmanın sektörü boşsa bu sektör otomatik atanır.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| talep_id | INTEGER | PK | |
| firma_id | INTEGER | FK → firma, NN | Talebi gönderen firma |
| onerilen_ad | VARCHAR(100) | NN | |
| aciklama | TEXT | | Talebin gerekçesi |
| talep_tarihi | TIMESTAMPTZ | NN, DEFAULT now() | |
| durum | VARCHAR(10) | NN, CHECK IN ('beklemede','onaylandi','reddedildi'), DEFAULT 'beklemede' | |
| karar_veren_koordinator_id | SMALLINT | FK → koordinator | |
| karar_tarihi | TIMESTAMPTZ | | |
| karar_aciklama | TEXT | | Ret gerekçesi |
| olusturulan_sektor_id | SMALLINT | FK → sektor, UQ | Onay sonucu eklenen sektör |

Tablo düzeyi CHECK kısıtları `yetkinlik_talebi` ile aynıdır (`olusturulan_yetkinlik_id` yerine `olusturulan_sektor_id`).

> Tasarım notu: Yetkinlik ve sektör talepleri tek bir `talep` tablosunda birleştirilebilirdi; ancak bu durumda yalnızca bir türe ait alanlar (`kategori_id`, oluşan kaydın FK'si) koşullu olarak boş kalırdı. Tek tablo bir normal form ihlali olmazdı (her alan yine `talep_id`'ye bağlıdır); ancak türe özgü alanların doğru doldurulması ek CHECK kısıtları gerektirirdi ve "oluşan kayıt" FK'si türe göre iki farklı tabloyu göstermek zorunda kalırdı. Ayrı tablolarda her tablo tek bir varlık türünü anlatır, zorunlu alanlar `NOT NULL` ile tanımlanır ve FK'ler doğrudan doğru tabloya bağlanır (ayrıntı: `08-normalizasyon.md`, Bölüm 5.4).

### 2.9 `seviye`

Sabit sözlük tablosu. Kimlikler elle verilir; sıralama karşılaştırmaları (`>=`) için kullanılır.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| seviye_id | SMALLINT | PK, CHECK BETWEEN 1 AND 3 | 1, 2, 3 |
| ad | VARCHAR(20) | NN, UQ | Başlangıç, Orta, İleri |
| tanim | TEXT | NN | Öğrenciye gösterilen seviye tanımı |

Başlangıç verisi:

| seviye_id | ad | tanim |
|---|---|---|
| 1 | Başlangıç | Temel kavramları biliyor; yardımla küçük görevleri yapabiliyor |
| 2 | Orta | Bağımsız olarak küçük–orta ölçekli bir proje geliştirebiliyor |
| 3 | İleri | Gerçek bir projede/stajda kullandı; başkalarına yardım edebiliyor |

### 2.9a `onay_duzeyi`

Sabit sözlük tablosu. Sayısal kimlik, onay düzeylerinin `>=` ile doğrudan karşılaştırılmasını sağlar.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| onay_duzeyi_id | SMALLINT | PK, CHECK BETWEEN 1 AND 3 | 1, 2, 3 |
| ad | VARCHAR(20) | NN, UQ | Beyan, Koordinatör onaylı, Firma onaylı |

### 2.10 `pozisyon`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| pozisyon_id | INTEGER | PK | |
| firma_id | INTEGER | FK → firma, NN | Firma pozisyon açar (N:1) |
| baslik | VARCHAR(150) | NN | Ör. Backend Stajyeri |
| aciklama | TEXT | | |
| pozisyon_turu | VARCHAR(15) | NN, CHECK IN ('staj','giris_seviyesi') | |
| calisma_sekli | VARCHAR(10) | NN, CHECK IN ('yerinde','uzaktan','hibrit') | |
| sehir | VARCHAR(50) | | |
| aktif_mi | BOOLEAN | NN, DEFAULT TRUE | Pasif pozisyona başvuru yapılamaz |
| olusturma_tarihi | TIMESTAMPTZ | NN, DEFAULT now() | |
| | | UQ (firma_id, baslik) | Aynı firmada aynı başlık tekrar edemez |

### 2.11 `pozisyon_yetkinlik` (M:N)

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| pozisyon_id | INTEGER | PK, FK → pozisyon | |
| yetkinlik_id | SMALLINT | PK, FK → yetkinlik | |
| min_seviye_id | SMALLINT | FK → seviye, NN | Beklenen minimum seviye |
| min_onay_duzeyi_id | SMALLINT | FK → onay_duzeyi, NN, DEFAULT 1 | Beklenen minimum doğrulama |
| onem | VARCHAR(8) | NN, CHECK IN ('zorunlu','tercih'), DEFAULT 'zorunlu' | Tercih sebebi olan yetkinlikler eksik sayılmaz, ayrıca gösterilir |

### 2.12 `ogrenci_yetkinlik` (M:N)

Her (öğrenci, yetkinlik, seviye) ayrı bir kayıttır. Kayıtlar düzenlenmez; yalnızca eklenir veya silinir (onay alanları hariç).

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| ogrenci_yetkinlik_id | INTEGER | PK | Aynı yetkinlik için birden fazla seviye kaydı olabildiğinden vekil anahtar |
| ogrenci_id | INTEGER | FK → ogrenci, NN | |
| yetkinlik_id | SMALLINT | FK → yetkinlik, NN | |
| seviye_id | SMALLINT | FK → seviye, NN | |
| kanit | TEXT | | İsteğe bağlı: GitHub linki, sertifika, ders bilgisi vb. |
| eklenme_tarihi | TIMESTAMPTZ | NN, DEFAULT now() | |
| koordinator_durum | VARCHAR(10) | NN, CHECK IN ('beyan','bekliyor','onaylandi','reddedildi'), DEFAULT 'beyan' | |
| koordinator_karar_tarihi | TIMESTAMPTZ | | Yalnızca onaylandi/reddedildi iken dolu |
| koordinator_aciklama | TEXT | | Ret gerekçesi (ret durumunda zorunlu) |
| firma_durum | VARCHAR(10) | NN, CHECK IN ('yok','onaylandi','reddedildi'), DEFAULT 'yok' | |
| onaylayan_firma_id | INTEGER | FK → firma | Yalnızca firma kararı varsa dolu |
| firma_karar_tarihi | TIMESTAMPTZ | | Yalnızca firma kararı varsa dolu |
| firma_aciklama | TEXT | | Ret gerekçesi (ret durumunda zorunlu) |
| | | UQ (ogrenci_id, yetkinlik_id, seviye_id) | Aynı seviye iki kez eklenemez |

Tablo düzeyi CHECK kısıtları:

```sql
-- Koordinatör kararı ile karar tarihi tutarlı olmalı
CHECK ( (koordinator_durum IN ('onaylandi','reddedildi')) = (koordinator_karar_tarihi IS NOT NULL) )

-- Firma kararı varsa firma ve tarih dolu, yoksa boş olmalı
CHECK (
  (firma_durum =  'yok' AND onaylayan_firma_id IS NULL     AND firma_karar_tarihi IS NULL) OR
  (firma_durum <> 'yok' AND onaylayan_firma_id IS NOT NULL AND firma_karar_tarihi IS NOT NULL)
)

-- Ret gerekçeleri zorunlu; boş veya yalnızca boşluk kabul edilmez (bkz. 2.8 notu)
CHECK ( koordinator_durum <> 'reddedildi' OR COALESCE(btrim(koordinator_aciklama), '') <> '' )
CHECK ( firma_durum       <> 'reddedildi' OR COALESCE(btrim(firma_aciklama), '')       <> '' )
```

### 2.13 `basvuru` (M:N)

Öğrencinin bir pozisyona başvurusu. Öğrenci ile pozisyon arasındaki çoktan çoğa ilişkiyi kurar.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| basvuru_id | INTEGER | PK | |
| ogrenci_id | INTEGER | FK → ogrenci, NN | |
| pozisyon_id | INTEGER | FK → pozisyon, NN | |
| basvuru_tarihi | TIMESTAMPTZ | NN, DEFAULT now() | |
| durum | VARCHAR(12) | NN, CHECK IN ('beklemede','kabul','ret','geri_cekildi','kapandi'), DEFAULT 'beklemede' | `kapandi`: stajı sonlanmış kabul başvurusu (İK-51) |
| karar_tarihi | TIMESTAMPTZ | | Firma kararı verildiğinde dolu; `kapandi` durumunda kabul tarihi korunur |
| karar_aciklama | TEXT | | Firmanın notu / ret gerekçesi |

Tablo düzeyi kısıtlar:

```sql
-- Firma kararı (kabul/ret) varsa karar tarihi dolu olmalı; kapandi kabulden geldiği için tarih korunur
CHECK ( (durum IN ('kabul','ret','kapandi')) = (karar_tarihi IS NOT NULL) )

-- Aynı öğrenci–pozisyon için aynı anda yalnızca bir etkin (beklemede veya kabul) başvuru olabilir.
-- Reddedilen, geri çekilen veya stajı sonlanarak kapanan başvurudan sonra yeniden başvurulabilir.
-- (PostgreSQL kısmi benzersiz indeks)
CREATE UNIQUE INDEX uq_basvuru_etkin ON basvuru (ogrenci_id, pozisyon_id)
  WHERE durum IN ('beklemede','kabul');
```

> Tasarım notu: `kapandi` bilgisi `staj.durum`'dan türetilebilir. Kısmi benzersiz indeks başka bir tabloya bakamadığı için bu bilgi başvuru satırında tutulur. Değeri yalnızca İK-51 trigger'ı yazar; böylece iki tablo birbiriyle çelişemez (bkz. `08-normalizasyon.md`, Bölüm 7).

### 2.14 `staj`

Yalnızca kabul edilmiş bir başvurudan oluşur. Öğrenci, pozisyon ve firma bilgisi başvuru üzerinden türetilir; 3NF gereği burada tekrar tutulmaz.

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| staj_id | INTEGER | PK | |
| basvuru_id | INTEGER | FK → basvuru, NN, UQ | Bir başvurudan en fazla bir staj (1:0..1) |
| baslangic_tarihi | DATE | NN | |
| bitis_tarihi | DATE | CHECK (bitis_tarihi IS NULL OR bitis_tarihi >= baslangic_tarihi) | |
| durum | VARCHAR(12) | NN, CHECK IN ('planlandi','devam_ediyor','tamamlandi','iptal'), DEFAULT 'planlandi' | Firma günceller; `tamamlandi` ve `iptal` sonlanmıştır (İK-52) |

---

## 3. İş kuralları

**Uygulama yeri:** `DB` = veri tabanı kısıtı (CHECK/UNIQUE/FK) · `TRG` = trigger · `APP` = uygulama katmanı

Kural numaraları eklenme sırasını izler; konuya göre gruplanmıştır.

### 3.1 Yetkinlik ve onay

| ID | Kural | Uygulama yeri |
|---|---|---|
| İK-01 | Seviye yalnızca Başlangıç, Orta, İleri olabilir | DB (FK → seviye) |
| İK-02 | Öğrenci yetkinliği yalnızca ortak havuzdan seçilir | DB (FK → yetkinlik) |
| İK-03 | Aynı öğrenci, aynı yetkinliği aynı seviyede iki kez ekleyemez | DB (UQ) |
| İK-04 | Yeni kayıt, o yetkinlikteki mevcut en yüksek seviyeden yüksek olmalıdır. Hesaplamada yalnızca **sayılan** kayıtlar dikkate alınır; reddedilmiş kayıtlar (bkz. 3.5) hariçtir. Trigger yalnızca eklemede değil, kaydı reddedilmiş (sayılmayan) durumdan sayılan duruma geçiren güncellemelerde de çalışır (`koordinator_durum` reddedildi → bekliyor, `firma_durum` reddedildi → yok); uygulama bu geçişi (reddi geri alma) önceden denetleyip 409 verir, trigger doğrudan SQL'e karşı ikinci savunmadır | TRG / APP |
| İK-05 | Öğrenci yetkinlik kayıtları düzenlenmez; yalnızca eklenir/silinir | APP (düzenleme ekranı yok); onay alanları hariç |
| İK-06 | Öğrenci yalnızca sayılan onayı olmayan kayıtlarını silebilir. Silinemeyen kayıt: `firma_durum = 'onaylandi'` **veya** (`koordinator_durum = 'onaylandi'` **ve** `firma_durum <> 'reddedildi'`). Firmanın reddettiği kayıt koordinatör onaylı olsa bile hiçbir hesapta sayılmadığı için (İK-47) silinebilir ve İK-46'ya göre yeniden eklenebilir | TRG / APP |
| İK-07 | Kanıt isteğe bağlıdır | DB (NULL olabilir) |
| İK-08 | Profili onaya gönderme, öğrencinin `beyan` durumundaki tüm kayıtlarını `bekliyor` yapar | APP |
| İK-09 | Koordinatör yalnızca kendisine bağlı öğrencilerin `bekliyor` kayıtlarına karar verir; kayıt bazında veya toplu | APP |
| İK-10 | Koordinatör ve firma yalnızca onay/ret verir; seviyeyi değiştiremez | APP |
| İK-11 | Firma yalnızca kendi pozisyonlarından birinde durumu `devam_ediyor` veya `tamamlandi` olan stajı bulunan öğrencinin kayıtlarına karar verebilir | TRG / APP |
| İK-12 | Firma onayı koordinatör onayından bağımsızdır | DB (ayrı durum alanları) |
| İK-13 | Karar alanları ile tarih/firma alanları tutarlı olmalıdır | DB (CHECK, bkz. 2.12) |
| İK-14 | Ret kararlarında gerekçe zorunludur | DB (CHECK, bkz. 2.12) |
| İK-36 | Koordinatör, kendisine bağlı öğrencinin kayıtlarındaki koordinatör kararını (onay veya ret) geri alabilir: durum `bekliyor` olur, karar tarihi ve açıklama temizlenir | APP |
| İK-37 | Firma yalnızca kendi verdiği kararı (onay veya ret) geri alabilir: `firma_durum` `yok` olur, firma, tarih ve açıklama alanları temizlenir | TRG / APP |
| İK-38 | Geri alınan onay sonrası kayıt onaysız sayılır; öğrenci tarafından silinebilir hale gelir (İK-06) | APP |
| İK-46 | Reddedilen kayıt düzenlenemez ve yeniden onaya gönderilemez; öğrenci kaydı silip (gerekirse yeni kanıtla) tekrar ekler, yeni kayıt `beyan` olarak başlar | APP |
| İK-47 | Firma reddi koordinatör onayından ağır basar: firmanın reddettiği kayıt, koordinatör onaylı olsa bile hiçbir hesapta sayılmaz (firma, öğrenciyi stajda bizzat gözlemlemiştir) | Sorgu kuralı (bkz. 3.5) |

### 3.2 Yetkinlik ve sektör sözlüğü

| ID | Kural | Uygulama yeri |
|---|---|---|
| İK-15 | Yetkinlik havuzunu yalnızca koordinatör doğrudan değiştirebilir | APP |
| İK-16 | Firma, havuzda olmayan bir yetkinlik için talep gönderebilir | APP |
| İK-17 | Koordinatör talebi onaylarsa yetkinlik havuza eklenir ve talebe bağlanır; reddederse gerekçe yazılır | DB (CHECK, bkz. 2.8) + APP (tek işlemde) |
| İK-39 | Sektörü seçilmemiş (NULL) firma pozisyon açamaz | TRG / APP |
| İK-40 | Firma, listede olmayan bir sektör için talep gönderebilir; koordinatör onaylarsa sektör eklenir, talep eden firmanın sektörü boşsa aynı işlemde bu sektör atanır | DB (CHECK, bkz. 2.8a) + APP (tek işlemde) |

### 3.3 Başvuru ve staj

| ID | Kural | Uygulama yeri |
|---|---|---|
| İK-18 | Öğrenci yalnızca aktif pozisyona başvurabilir | TRG / APP |
| İK-19 | Bir öğrenci aynı pozisyona, önceki başvurusu `beklemede` veya `kabul` durumundayken tekrar başvuramaz; `ret`, `geri_cekildi` veya `kapandi` (staj sonlandı, İK-51) sonrası yeniden başvurabilir | DB (kısmi UNIQUE indeks, bkz. 2.13) |
| İK-20 | Firma yalnızca kendi pozisyonlarına gelen başvurulara karar verir | APP |
| İK-21 | Öğrenci, karar verilmemiş başvurusunu geri çekebilir | APP |
| İK-22 | Başvuru kabul edildiğinde staj kaydı aynı işlemde oluşturulur | APP (transaction) / TRG |
| İK-23 | Staj kaydı yalnızca durumu `kabul` olan başvurudan oluşturulabilir; öğrenci ve koordinatör doğrudan staj oluşturamaz. Oluşmuş stajın `basvuru_id` değeri sonradan değiştirilemez (başka başvuruya taşıma trigger'da reddedilir; ayrıca uygulama rolünün bu sütunda UPDATE yetkisi yoktur, `db/roller.sql`) | TRG / APP |
| İK-24 | Bir başvurudan en fazla bir staj oluşur | DB (UQ) |
| İK-25 | Staj durumunu yalnızca ilgili firma günceller | APP |
| İK-26 | Staj bitiş tarihi başlangıçtan önce olamaz | DB (CHECK) |
| İK-27 | Koordinatör kendisine bağlı öğrencilerin başvuru ve stajlarını görüntüler | APP |
| İK-48 | Pozisyon pasifleştirildiğinde o pozisyonun `beklemede` başvuruları aynı işlemde `ret` olur; karar açıklaması "Pozisyon kapatıldı" yazılır. Pozisyon yeniden aktifleşirse başvurular geri gelmez; öğrenci yeniden başvurabilir (İK-19) | APP (transaction) |
| İK-51 | Staj `tamamlandi` veya `iptal` olduğunda başvurusu aynı işlemde `kabul` → `kapandi` olur; kabul tarihi ve açıklaması korunur. Kapanan başvuru etkin sayılmaz, öğrenci aynı pozisyona yeniden başvurabilir (İK-19). `kapandi` başka yoldan oluşamaz ve geri alınamaz | TRG |
| İK-52 | Sonlanmış staj (`tamamlandi` veya `iptal`) başka bir duruma geçemez | TRG + APP |

### 3.4 Hesap ve güvenlik

| ID | Kural | Uygulama yeri |
|---|---|---|
| İK-28 | `ogrenci`, `koordinator`, `firma` kayıtları yalnızca ilgili roldeki kullanıcıya bağlanabilir | TRG / APP |
| İK-45 | Pasif hesap giriş yapamaz | APP |
| İK-53 | Pasif öğrencinin öğrenci merkezli verileri (yetkinlik kayıtları, sektör karşılaştırması) yalnızca öğrencinin koordinatörüne görünür; diğer kullanıcılar için öğrenci yokmuş gibi davranılır. Firmanın başvuru ve staj kayıtlarında pasif öğrencinin geçmiş kayıtları görünür kalır | APP |
| İK-29 | Şifreler yalnızca hash olarak saklanır; şifre değişiminde mevcut şifre doğrulanır | APP |
| İK-30 | Kayıt formu yalnızca öğrenci ve firma rollerine açıktır; `kullanici` ve rol profili tek transaction içinde oluşturulur. Firma kaydında sektör istenmez | APP (transaction) |

### 3.4a Yönetim (koordinatör = yönetici)

| ID | Kural | Uygulama yeri |
|---|---|---|
| İK-31 | Koordinatör hesapları kayıt formuyla açılamaz; ilk koordinatör `seed.sql` ile, sonrakiler mevcut bir koordinatör tarafından oluşturulur | APP + seed |
| İK-32 | Koordinatörün oluşturduğu hesap geçici şifreyle açılır (`sifre_degistirilmeli = TRUE`); kullanıcı ilk girişte şifresini değiştirmeden başka işlem yapamaz | APP |
| İK-33 | Öğrenci kayıt olurken, en az aktif öğrencisi olan aktif koordinatöre otomatik atanır (eşitlikte en önce oluşturulan koordinatör). Aktif koordinatör yoksa öğrenci kaydı yapılamaz | APP |
| İK-34 | Koordinatör herhangi bir öğrenciyi başka bir aktif koordinatöre aktarabilir | APP |
| İK-35 | Koordinatör öğrenci, firma ve koordinatör hesaplarını pasifleştirip yeniden aktifleştirebilir; kendi hesabını ve bağlı öğrencisi olan koordinatörü pasifleştiremez | APP |
| İK-49 | Firma hesabı pasifleştirildiğinde firmanın tüm aktif pozisyonları aynı işlemde pasifleşir (İK-48 uygulanır). Hesap yeniden aktifleşirse pozisyonlar otomatik açılmaz; firma kendisi açar | APP (transaction) |
| İK-50 | Öğrenci hesabı pasifleştirildiğinde öğrencinin `beklemede` başvuruları aynı işlemde `geri_cekildi` olur | APP (transaction) |

### 3.5 Onay düzeyi ve gereksinim karşılama kuralı (boşluk analizi)

Bir öğrenci yetkinlik kaydının **onay düzeyi**:

| Durum | Onay düzeyi |
|---|---|
| `firma_durum = 'onaylandi'` | firma |
| değilse `firma_durum = 'reddedildi'` | **sayılmaz** (firma reddi koordinatör onayından ağır basar, İK-47) |
| değilse `koordinator_durum = 'onaylandi'` | koordinator |
| değilse `koordinator_durum IN ('beyan','bekliyor')` | beyan |
| diğer (`koordinator_durum = 'reddedildi'`) | **sayılmaz** |

Sıralama `onay_duzeyi` tablosundaki kimliklerle aynıdır: beyan (1) < koordinator (2) < firma (3). Kaydın onay düzeyi sorguda `CASE` ile hesaplanır ve `pozisyon_yetkinlik.min_onay_duzeyi_id` ile doğrudan karşılaştırılır.

Bir pozisyon gereksinimi (yetkinlik **Y**, min seviye **S**, min onay **O**), öğrencinin şu koşulu sağlayan **en az bir** kaydı varsa karşılanmış sayılır:

> yetkinlik = Y **ve** seviye ≥ S **ve** onay düzeyi ≥ O

Seviye kuralında (İK-04) da yalnızca **sayılan** kayıtlar dikkate alınır.

Boşluk analizi sonucu her gereksinim için şu dört durumdan birini verir:

| Sonuç | Anlamı |
|---|---|
| Karşılanıyor | Koşulu sağlayan kayıt var |
| Onay yetersiz | Seviye yeterli ama istenen onay düzeyinde değil |
| Seviye yetersiz | Yetkinlik var ama seviyesi düşük |
| Eksik | Yetkinliğe ait (sayılan) hiç kayıt yok |

### 3.6 Sektör beklentisi ve öğrenci–sektör karşılaştırması

Sektör beklentileri ayrı bir tabloda tutulmaz; her sorguda `sektor → firma → pozisyon → pozisyon_yetkinlik` zincirinden hesaplanır.

| ID | Kural |
|---|---|
| İK-41 | Bir yetkinlik, sektördeki **aktif** pozisyonların **en az %30'unda** (zorunlu veya tercih fark etmeksizin) geçiyorsa o sektörün **beklenen yetkinliği** sayılır. Pozisyonun aktif sayılması için firma hesabı da aktif olmalıdır; firma pasifleşince pozisyonları zaten kapanır (İK-49), hesap kontrolü ikinci güvencedir |
| İK-42 | Beklenen seviye, o yetkinliği isteyen pozisyonlardaki minimum seviyelerin en sık görülenidir; eşitlikte düşük olan seçilir |
| İK-43 | Sektör karşılaştırmasında onay düzeyi şartı aranmaz; öğrencinin sayılan kayıtları kullanılır ve en yüksek kaydın onay düzeyi bilgi olarak gösterilir |
| İK-44 | Sektörde hiç aktif pozisyon yoksa karşılaştırma yapılmaz, bilgi mesajı gösterilir |

Sonuç her beklenen yetkinlik için şunlardan biridir: **Karşılanıyor** (seviye ≥ beklenen), **Seviye yetersiz**, **Eksik**. Her satırda yetkinliğin geçtiği pozisyon oranı (%) da gösterilir.

Uygulama notu: İK-42'deki eşitlik kuralı sorguda açıkça uygulanmalıdır (yetkinlik ve seviye bazında sayım → sayıya göre azalan, seviyeye göre artan sıralama). PostgreSQL'in `mode()` fonksiyonu eşitlikte hangi değeri seçeceğini garanti etmez.

Örnek: "Yazılım" sektöründe 10 aktif pozisyon var. Git 7 pozisyonda (%70), Docker 3 pozisyonda (%30), Kotlin 2 pozisyonda (%20) geçiyor → Git ve Docker beklenen yetkinliktir; Kotlin değildir.

---

## 4. İlişkiler ve kardinaliteler

| İlişki | Kardinalite | FK | Silme davranışı |
|---|---|---|---|
| kullanici – koordinator | 1 : 0..1 | koordinator.kullanici_id | RESTRICT (kullanıcı pasifleştirilir) |
| kullanici – ogrenci | 1 : 0..1 | ogrenci.kullanici_id | RESTRICT |
| kullanici – firma | 1 : 0..1 | firma.kullanici_id | RESTRICT |
| koordinator – ogrenci | 1 : N | ogrenci.koordinator_id | RESTRICT (önce öğrenciler başka koordinatöre aktarılır) |
| sektor – firma | 0..1 : N | firma.sektor_id (NULL olabilir) | RESTRICT |
| firma – pozisyon | 1 : N | pozisyon.firma_id | RESTRICT |
| yetkinlik_kategori – yetkinlik | 1 : N | yetkinlik.kategori_id | RESTRICT |
| firma – yetkinlik_talebi | 1 : N | yetkinlik_talebi.firma_id | RESTRICT |
| yetkinlik_kategori – yetkinlik_talebi (önerilen) | 1 : N | yetkinlik_talebi.kategori_id | RESTRICT |
| koordinator – yetkinlik_talebi (karar veren) | 0..1 : N | yetkinlik_talebi.karar_veren_koordinator_id | RESTRICT |
| yetkinlik_talebi – yetkinlik (oluşan) | 0..1 : 0..1 | yetkinlik_talebi.olusturulan_yetkinlik_id | RESTRICT |
| firma – sektor_talebi | 1 : N | sektor_talebi.firma_id | RESTRICT |
| koordinator – sektor_talebi (karar veren) | 0..1 : N | sektor_talebi.karar_veren_koordinator_id | RESTRICT |
| sektor_talebi – sektor (oluşan) | 0..1 : 0..1 | sektor_talebi.olusturulan_sektor_id | RESTRICT |
| pozisyon – yetkinlik (pozisyon_yetkinlik) | M : N | pozisyon_id, yetkinlik_id | pozisyon silinirse CASCADE; yetkinlik kullanımdaysa RESTRICT |
| ogrenci – yetkinlik (ogrenci_yetkinlik) | M : N | ogrenci_id, yetkinlik_id | öğrenci silinirse CASCADE; yetkinlik kullanımdaysa RESTRICT |
| seviye – pozisyon_yetkinlik / ogrenci_yetkinlik | 1 : N | min_seviye_id, seviye_id | RESTRICT |
| onay_duzeyi – pozisyon_yetkinlik | 1 : N | min_onay_duzeyi_id | RESTRICT |
| firma – ogrenci_yetkinlik (onaylayan) | 1 : N | onaylayan_firma_id | RESTRICT |
| ogrenci – pozisyon (basvuru) | M : N | basvuru.ogrenci_id, basvuru.pozisyon_id | RESTRICT (aynı çift için birden fazla başvuru olabilir; aynı anda en fazla bir etkin) |
| basvuru – staj | 1 : 0..1 | staj.basvuru_id | RESTRICT |

Genel ilke: Geçmişi olan kayıtlar (öğrenci, firma, kullanıcı, pozisyon) fiziksel olarak silinmez, `aktif_mi = FALSE` ile pasifleştirilir. CASCADE yalnızca kendi başına anlamı olmayan bağlantı kayıtlarında kullanılır.

---

## 5. Normalizasyon notları

Özet notlardır; tablo tablo fonksiyonel bağımlılıklar ve 1NF–3NF gerekçesi için: `08-normalizasyon.md`.

- **1NF:** Çok değerli alan yok; öğrencinin birden fazla yetkinliği virgüllü metin yerine `ogrenci_yetkinlik` satırlarında tutulur.
- **2NF:** Bileşik anahtarlı `pozisyon_yetkinlik` tablosundaki `min_seviye_id`, `min_onay_duzeyi_id`, `onem` alanları anahtarın tamamına bağlıdır (pozisyon + yetkinlik).
- **3NF:**
  - `staj` tablosunda öğrenci, pozisyon ve firma tutulmaz; `basvuru` → `pozisyon` → `firma` zinciriyle türetilir.
  - Sektör bilgisi `pozisyon` tablosunda tutulmaz; `firma.sektor_id` üzerinden türetilir.
  - Kategori, seviye ve onay düzeyi adları ayrı tablolarda; metin tekrarı yok.
  - Sektör beklentisi ve profil özeti saklanmaz, sorguyla türetilir (türetilmiş veri tekrarı yok).

---

## 6. Veri tipi ve indeks kararları

### 6.1 Kimlik (anahtar) tipleri

| Tip | Aralık | Boyut | Kullanıldığı tablolar | Gerekçe |
|---|---|---|---|---|
| SMALLINT | 1 – 32.767 | 2 bayt | `seviye`, `onay_duzeyi`, `sektor`, `yetkinlik_kategori`, `yetkinlik`, `koordinator` | Kayıt sayısı doğası gereği küçük (sözlükler yüzlerle, koordinatörler onlarla sınırlı). Bu anahtarlar en büyük tablolarda (`ogrenci_yetkinlik`, `pozisyon_yetkinlik`) FK olarak tekrarlandığı için indeksler küçülür |
| INTEGER | 1 – 2,1 milyar | 4 bayt | Diğer tüm tablolar | Öğrenci, firma, pozisyon, başvuru ve yetkinlik kaydı sayısı sınırsız büyüyebilir |
| BIGINT | — | 8 bayt | Kullanılmadı | Bu ölçekte gereksiz |

FK sütunu her zaman başvurduğu anahtarla **aynı tiptedir** (ör. `ogrenci.koordinator_id` SMALLINT).

> Not: PostgreSQL satırları hizalayarak sakladığı için SMALLINT'in kazancı her zaman tam 2 bayt olmaz; asıl fayda bileşik indekslerde ve tipin veri alanını belgelemesindedir. Örneğin `ogrenci_yetkinlik` üzerindeki `(ogrenci_id, yetkinlik_id, seviye_id)` benzersiz indeksinin anahtarı 12 yerine 8 bayttır.

### 6.2 Diğer tip kararları

| Karar | Gerekçe |
|---|---|
| `TIMESTAMPTZ` (TIMESTAMP yerine) | Aynı boyutta (8 bayt) ama saat dilimi bilgisi taşır; sunucu ve kullanıcı farklı dilimde olsa da zaman doğru yorumlanır. PostgreSQL'in önerdiği tiptir |
| Durum alanları `VARCHAR(n)` + `CHECK` | Okunaklı, kolay açıklanır ve değer eklemek tek bir CHECK değişikliğidir. PostgreSQL `ENUM` tipi de kullanılabilirdi; ancak değer eklemek/çıkarmak zahmetlidir ve diğer veri tabanlarına taşınamaz |
| Seviye ve onay düzeyi için sözlük tablosu | Sayısal kimlikler sayesinde `seviye_id >= min_seviye_id` gibi doğrudan karşılaştırma yapılır; adlar tek yerde tutulur |
| `VARCHAR(n)` uzunlukları | PostgreSQL'de `VARCHAR(n)` ile `TEXT` aynı biçimde saklanır; uzunluk sınırı performans için değil, **veri doğrulaması** içindir |
| `lower(... COLLATE "und-x-icu")` ile benzersiz indeks | Kullanıcı adı ve e-postada büyük/küçük harf farkıyla mükerrer hesap açılmasını engeller |

### 6.3 İndeksler

PostgreSQL PK ve UNIQUE için indeksi otomatik oluşturur, **FK sütunları için oluşturmaz**. Sık kullanılan birleştirmeler (NFR-07) için şu indeksler eklenir:

| İndeks | Kullanıldığı yer |
|---|---|
| `ogrenci (koordinator_id)` | Koordinatörün öğrenci listesi, otomatik atama sayımı |
| `firma (sektor_id)` | Sektör karşılaştırması, sektör filtreleri |
| `pozisyon_yetkinlik (yetkinlik_id)` | En çok talep edilen yetkinlikler, yetkinliğe göre pozisyon filtresi |
| `ogrenci_yetkinlik (yetkinlik_id)` | Yetkinliğe göre öğrenci filtresi, grup boşluk raporu |
| `basvuru (ogrenci_id)`, `basvuru (pozisyon_id)` | Başvurularım ve firmanın gelen başvuruları |
| `basvuru (ogrenci_id, pozisyon_id) WHERE durum IN ('beklemede','kabul')` | Kısmi benzersiz indeks (İK-19) |

`pozisyon (firma_id)` için ayrı indeks gerekmez; `UNIQUE (firma_id, baslik)` indeksi bu aramaları da karşılar.
