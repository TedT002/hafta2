# ER Diyagramı v1

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.5 (taslak, ekip incelemesine açık)
**Hazırlayan:** Veri tabanı tasarımı — Tahir TAŞ
**Gözden geçiren:** Geliştirici — Tarık Kılıç
**Tarih:** 28.11.2026
**İlgili görev:** P2-04 — Kavramsal ER diyagramını çiz
**Kaynak:** `06-veri-sozlugu.md` · Şema doğruluk kaynağı: `db/schema.sql` (PostgreSQL 16'da temiz kurulumla doğrulanmıştır)

**Sürüm geçmişi**

| Sürüm | Tarih | Değişiklik | Yazan |
|---|---|---|---|
| v1.3 | 28.11.2026 | db/schema.sql ile eşitlendi; şema atıfları güncellendi | Tarık Kılıç |
| v1.4 | 28.11.2026 | `basvuru.durum` değerlerine `kapandi` eklendi (sözlük v0.8, İK-51) | Tahir TAŞ |
| v1.5 | 05.12.2026 | Teknik tablo `oturum` eklendi (db/schema.sql ile eşitlendi); tablo sayısı 17 | Tarık Kılıç |

**Dosyalar**

- `docs/er-diyagrami.md` — bu belge (Mermaid diyagramı GitHub'da otomatik çizilir)
- `docs/er/er-diyagrami.dbml` — dbdiagram.io kaynak kodu (rapor görseli ve SQL çıktısı için)
- `docs/er/er-diyagrami.png` — rapora eklenecek görsel. Not: PNG kavramsal modeli gösterir ve teknik `oturum` tablosunu içermez; güncel şema için bu belgedeki diyagram ve `db/schema.sql` esas alınır.

**Gösterim (crow's foot):** `||` tam olarak bir · `o|` sıfır veya bir · `o{` sıfır veya çok · `PK` birincil anahtar · `FK` yabancı anahtar · `UK` benzersiz

---

## 1. Diyagram

[![ER diyagramı](er/er-diyagrami.png)](er/er-diyagrami.png)

Aynı diyagramın Mermaid sürümü:

```mermaid
erDiagram
    kullanici ||--o| koordinator : "hesabıdır"
    kullanici ||--o| ogrenci : "hesabıdır"
    kullanici ||--o| firma : "hesabıdır"
    kullanici ||--o{ oturum : "oturum açar"
    koordinator ||--o{ ogrenci : "danışmanıdır"
    sektor |o--o{ firma : "içerir"
    firma ||--o{ pozisyon : "açar"
    yetkinlik_kategori ||--o{ yetkinlik : "gruplar"
    yetkinlik_kategori ||--o{ yetkinlik_talebi : "önerilen kategori"
    firma ||--o{ yetkinlik_talebi : "gönderir"
    koordinator |o--o{ yetkinlik_talebi : "karar verir"
    yetkinlik |o--o| yetkinlik_talebi : "talepten oluşur"
    firma ||--o{ sektor_talebi : "gönderir"
    koordinator |o--o{ sektor_talebi : "karar verir"
    sektor |o--o| sektor_talebi : "talepten oluşur"
    pozisyon ||--o{ pozisyon_yetkinlik : "bekler"
    yetkinlik ||--o{ pozisyon_yetkinlik : "beklenir"
    seviye ||--o{ pozisyon_yetkinlik : "min seviye"
    onay_duzeyi ||--o{ pozisyon_yetkinlik : "min onay"
    ogrenci ||--o{ ogrenci_yetkinlik : "beyan eder"
    yetkinlik ||--o{ ogrenci_yetkinlik : "beyan edilir"
    seviye ||--o{ ogrenci_yetkinlik : "seviye"
    firma |o--o{ ogrenci_yetkinlik : "onaylar"
    ogrenci ||--o{ basvuru : "başvurur"
    pozisyon ||--o{ basvuru : "başvuru alır"
    basvuru ||--o| staj : "kabulde oluşur"

    kullanici {
        integer kullanici_id PK
        varchar kullanici_adi UK
        varchar eposta UK
        varchar sifre_hash
        varchar rol "ogrenci | koordinator | firma"
        boolean aktif_mi
        boolean sifre_degistirilmeli
        timestamptz olusturma_tarihi
    }
    oturum {
        bytea token_hash PK
        integer kullanici_id FK
        timestamptz olusturma_tarihi
        timestamptz son_erisim
        timestamptz son_kullanma
    }
    koordinator {
        smallint koordinator_id PK
        integer kullanici_id FK,UK
        varchar ad
        varchar soyad
        varchar unvan
        varchar bolum
    }
    ogrenci {
        integer ogrenci_id PK
        integer kullanici_id FK,UK
        smallint koordinator_id FK
        varchar ogrenci_no UK
        varchar ad
        varchar soyad
        varchar bolum
        smallint sinif "1-4"
        text hakkimda
        varchar cv_dosya_yolu
    }
    sektor {
        smallint sektor_id PK
        varchar ad UK
        text aciklama
    }
    firma {
        integer firma_id PK
        integer kullanici_id FK,UK
        smallint sektor_id FK "NULL olabilir"
        varchar ad UK
        varchar sehir
        varchar web_sitesi
        text aciklama
    }
    yetkinlik_kategori {
        smallint kategori_id PK
        varchar ad UK
    }
    yetkinlik {
        smallint yetkinlik_id PK
        smallint kategori_id FK
        varchar ad UK
        text aciklama
    }
    yetkinlik_talebi {
        integer talep_id PK
        integer firma_id FK
        varchar onerilen_ad
        smallint kategori_id FK
        text aciklama
        timestamptz talep_tarihi
        varchar durum "beklemede | onaylandi | reddedildi"
        smallint karar_veren_koordinator_id FK
        timestamptz karar_tarihi
        text karar_aciklama
        smallint olusturulan_yetkinlik_id FK,UK
    }
    sektor_talebi {
        integer talep_id PK
        integer firma_id FK
        varchar onerilen_ad
        text aciklama
        timestamptz talep_tarihi
        varchar durum "beklemede | onaylandi | reddedildi"
        smallint karar_veren_koordinator_id FK
        timestamptz karar_tarihi
        text karar_aciklama
        smallint olusturulan_sektor_id FK,UK
    }
    seviye {
        smallint seviye_id PK "1-3"
        varchar ad UK
        text tanim
    }
    onay_duzeyi {
        smallint onay_duzeyi_id PK "1-3"
        varchar ad UK
    }
    pozisyon {
        integer pozisyon_id PK
        integer firma_id FK
        varchar baslik "UK (firma_id, baslik)"
        text aciklama
        varchar pozisyon_turu "staj | giris_seviyesi"
        varchar calisma_sekli "yerinde | uzaktan | hibrit"
        varchar sehir
        boolean aktif_mi
        timestamptz olusturma_tarihi
    }
    pozisyon_yetkinlik {
        integer pozisyon_id PK,FK
        smallint yetkinlik_id PK,FK
        smallint min_seviye_id FK
        smallint min_onay_duzeyi_id FK
        varchar onem "zorunlu | tercih"
    }
    ogrenci_yetkinlik {
        integer ogrenci_yetkinlik_id PK
        integer ogrenci_id FK "UK (ogrenci, yetkinlik, seviye)"
        smallint yetkinlik_id FK
        smallint seviye_id FK
        text kanit
        timestamptz eklenme_tarihi
        varchar koordinator_durum "beyan | bekliyor | onaylandi | reddedildi"
        timestamptz koordinator_karar_tarihi
        text koordinator_aciklama
        varchar firma_durum "yok | onaylandi | reddedildi"
        integer onaylayan_firma_id FK
        timestamptz firma_karar_tarihi
        text firma_aciklama
    }
    basvuru {
        integer basvuru_id PK
        integer ogrenci_id FK "etkin başvuru tekil (kısmi UK)"
        integer pozisyon_id FK
        timestamptz basvuru_tarihi
        varchar durum "beklemede | kabul | ret | geri_cekildi | kapandi"
        timestamptz karar_tarihi
        text karar_aciklama
    }
    staj {
        integer staj_id PK
        integer basvuru_id FK,UK
        date baslangic_tarihi
        date bitis_tarihi
        varchar durum "planlandi | devam_ediyor | tamamlandi | iptal"
    }
```

---

## 2. Varlıklar

| Grup | Tablolar |
|---|---|
| Hesap ve roller | `kullanici`, `koordinator`, `ogrenci`, `firma` |
| Sözlükler | `sektor`, `yetkinlik_kategori`, `yetkinlik`, `seviye`, `onay_duzeyi` |
| Pozisyon ve yetkinlik | `pozisyon`, `pozisyon_yetkinlik`, `ogrenci_yetkinlik` |
| Süreçler | `yetkinlik_talebi`, `sektor_talebi`, `basvuru`, `staj` |
| Teknik tablo (oturum yönetimi) | `oturum` |

Toplam 17 tablo (16 kavramsal + 1 teknik). Alan tipleri, kısıtlar ve iş kuralları için: `06-veri-sozlugu.md`.

---

## 3. İlişkiler ve kardinaliteler

| # | İlişki | Kardinalite | Açıklama |
|---|---|---|---|
| R1 | kullanici – koordinator | 1 : 0..1 | Her koordinatörün tam olarak bir hesabı vardır |
| R2 | kullanici – ogrenci | 1 : 0..1 | Her öğrencinin tam olarak bir hesabı vardır |
| R3 | kullanici – firma | 1 : 0..1 | Her firmanın tam olarak bir hesabı vardır |
| R4 | koordinator – ogrenci | 1 : 0..N | Her öğrenci bir koordinatöre bağlıdır |
| R5 | sektor – firma | 0..1 : 0..N | Firma en fazla bir sektöre aittir; kayıttan sonra seçilene kadar boştur |
| R6 | firma – pozisyon | 1 : 0..N | Pozisyonu firma açar |
| R7 | yetkinlik_kategori – yetkinlik | 1 : 0..N | Her yetkinlik bir kategoridedir |
| R8 | pozisyon – yetkinlik | **M : N** | `pozisyon_yetkinlik` ile çözülür |
| R9 | ogrenci – yetkinlik | **M : N** | `ogrenci_yetkinlik` ile çözülür |
| R10 | ogrenci – pozisyon | **M : N** | `basvuru` ile çözülür; aynı çift için aynı anda en fazla bir etkin başvuru |
| R11 | basvuru – staj | 1 : 0..1 | Staj yalnızca kabul edilen başvurudan oluşur |
| R12 | seviye – pozisyon_yetkinlik / ogrenci_yetkinlik | 1 : 0..N | Seviye sözlüğü |
| R13 | firma – ogrenci_yetkinlik | 0..1 : 0..N | Firma onayı (isteğe bağlı) |
| R14 | firma – yetkinlik_talebi | 1 : 0..N | Talebi firma gönderir |
| R15 | koordinator – yetkinlik_talebi | 0..1 : 0..N | Kararı koordinatör verir (beklemedeyken yok) |
| R16 | yetkinlik_talebi – yetkinlik | 0..1 : 0..1 | Onaylanan talepten bir yetkinlik oluşur |
| R17 | yetkinlik_kategori – yetkinlik_talebi | 1 : 0..N | Talebin önerilen kategorisi |
| R18 | firma – sektor_talebi | 1 : 0..N | Sektör talebini firma gönderir |
| R19 | koordinator – sektor_talebi | 0..1 : 0..N | Kararı koordinatör verir |
| R20 | sektor_talebi – sektor | 0..1 : 0..1 | Onaylanan talepten bir sektör oluşur |
| R21 | onay_duzeyi – pozisyon_yetkinlik | 1 : 0..N | Pozisyonun beklediği minimum onay düzeyi |

---

## 4. Çoktan çoğa ilişkiler

| İlişki | Ara tablo | Anahtar | İlişkiye ait nitelikler |
|---|---|---|---|
| Pozisyon – Yetkinlik | `pozisyon_yetkinlik` | PK (pozisyon_id, yetkinlik_id) | min_seviye_id, min_onay_duzeyi_id, onem |
| Öğrenci – Yetkinlik | `ogrenci_yetkinlik` | PK ogrenci_yetkinlik_id · UK (ogrenci_id, yetkinlik_id, seviye_id) | seviye_id, kanit, koordinatör ve firma onay alanları |
| Öğrenci – Pozisyon | `basvuru` | PK basvuru_id · kısmi UK (ogrenci_id, pozisyon_id) WHERE durum IN ('beklemede','kabul') | basvuru_tarihi, durum, karar alanları |

`ogrenci_yetkinlik` ve `basvuru` tablolarında vekil anahtar kullanılmasının nedeni: `ogrenci_yetkinlik`'te aynı yetkinlik için birden fazla seviye kaydı bulunabilir; `basvuru`'da ise ret veya geri çekme sonrası aynı öğrenci–pozisyon çifti için yeni satır oluşabilir ve `staj` tablosu başvuruyu tek bir alanla referans alır. Doğal anahtarlar UNIQUE kısıtıyla korunur.

---

## 5. Anahtarlar ve aday anahtarlar

| Tablo | Birincil anahtar | Diğer aday anahtarlar (UNIQUE) |
|---|---|---|
| kullanici | kullanici_id | lower(kullanici_adi) · lower(eposta) (büyük/küçük harf duyarsız) |
| koordinator | koordinator_id | kullanici_id |
| ogrenci | ogrenci_id | kullanici_id · ogrenci_no |
| sektor | sektor_id | ad |
| firma | firma_id | kullanici_id · ad |
| yetkinlik_kategori | kategori_id | ad |
| yetkinlik | yetkinlik_id | ad |
| yetkinlik_talebi | talep_id | olusturulan_yetkinlik_id (NULL olmayanlar arasında) |
| sektor_talebi | talep_id | olusturulan_sektor_id (NULL olmayanlar arasında) |
| seviye | seviye_id | ad |
| onay_duzeyi | onay_duzeyi_id | ad |
| pozisyon | pozisyon_id | (firma_id, baslik) |
| pozisyon_yetkinlik | (pozisyon_id, yetkinlik_id) | — |
| ogrenci_yetkinlik | ogrenci_yetkinlik_id | (ogrenci_id, yetkinlik_id, seviye_id) |
| basvuru | basvuru_id | — (etkin başvurular için kısmi benzersizlik; aday anahtar değildir) |
| staj | staj_id | basvuru_id |

Vekil anahtar (`..._id`) tercih nedeni: doğal anahtarlar (kullanıcı adı, firma adı, öğrenci numarası) değişebilir; değişiklik FK'lere yayılmamalıdır.

---

## 6. Temel tasarım kararları

1. **Hesap ve rol ayrımı:** Giriş bilgileri `kullanici` tablosunda, role özgü bilgiler `koordinator`, `ogrenci`, `firma` tablolarındadır (ayrık özelleşme). Her rol tablosu `kullanici_id` üzerinden 1:1 bağlıdır.
2. **Seviye geçmişi:** Her (öğrenci, yetkinlik, seviye) ayrı kayıttır; seviye yükseltme yeni kayıt ekler. Onaylı geçmiş kaybolmaz.
3. **Bağımsız onaylar:** Koordinatör ve firma onayı ayrı alanlarda tutulur; biri diğerini beklemez.
4. **Staj başvuruya bağlıdır:** Öğrenci, pozisyon ve firma bilgisi `basvuru → pozisyon → firma` zincirinden türetilir (3NF).
5. **Sektör talebi türetilir:** Sektörün beklediği yetkinlikler ayrı tabloda tutulmaz; `sektor → firma → pozisyon → pozisyon_yetkinlik` zincirinden hesaplanır.
6. **Seviye ve onay düzeyi sözlük tablolarıdır:** Sayısal kimlikler (1–3) sıralama karşılaştırmasına (`>=`) olanak verir; boşluk analizi sorgusu doğrudan sayı karşılaştırır.
7. **Ayrı talep tabloları:** Yetkinlik ve sektör talepleri ayrı tablolarda tutulur; tek tabloda birleştirmek türe özgü alanları koşullu olarak boş bırakırdı.
8. **Koordinatör = yönetici:** Ayrı bir yönetici tablosu yoktur; yönetim yetkileri koordinatör rolüne aittir. Koordinatör hesapları kayıt formundan değil, seed veya başka bir koordinatör tarafından açılır.
9. **Silme yerine pasifleştirme:** Geçmişi olan kayıtlar `aktif_mi` ile pasifleştirilir; yalnızca bağlantı kayıtlarında CASCADE kullanılır.

---

## 6a. Veri tipleri (özet)

- **SMALLINT anahtar:** `seviye`, `onay_duzeyi`, `sektor`, `yetkinlik_kategori`, `yetkinlik`, `koordinator`. Kayıt sayısı doğal olarak küçük; büyük ilişki tablolarındaki bileşik indeksler küçülür.
- **INTEGER anahtar:** diğer tüm tablolar (sınırsız büyüyebilen veriler).
- **TIMESTAMPTZ:** tüm tarih-saat alanları; **DATE:** staj tarihleri.
- FK sütunları başvurduğu anahtarla aynı tiptedir.
- Ayrıntılar ve gerekçeler: veri sözlüğü Bölüm 6.

---

## 7. Veri tabanında doğrudan uygulanamayan kurallar

Aşağıdaki kurallar birden fazla tabloya bakmayı gerektirdiği için CHECK ile ifade edilemez; trigger veya uygulama katmanında uygulanacaktır (ayrıntı: veri sözlüğü Bölüm 3).

| Kural | Neden CHECK ile olmaz |
|---|---|
| Rol tablosu yalnızca ilgili roldeki kullanıcıya bağlanır (İK-28) | `kullanici.rol` başka tabloda |
| Firma yalnızca stajyerini onaylar (İK-11) | `staj → basvuru → pozisyon` zinciri gerekir |
| Yeni seviye mevcut en yüksekten büyük olmalı (İK-04) | Aynı tablonun diğer satırlarına bakar |
| Staj yalnızca kabul edilmiş başvurudan oluşur (İK-23) | `basvuru.durum` başka tabloda |
| Başvuru yalnızca aktif pozisyona yapılır (İK-18) | `pozisyon.aktif_mi` başka tabloda |
| Sektörü boş firma pozisyon açamaz (İK-39) | `firma.sektor_id` başka tabloda |
| Öğrenciye en az öğrencili koordinatör atanır (İK-33) | Toplu sayım gerektirir; kayıt işleminde uygulama yapar |
