# 08 — Normalizasyon Analizi

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v0.2 (taslak, ekip incelemesine açık)
**Hazırlayan:** Analist / Veri tabanı tasarımı — Tahir TAŞ
**Tarih:** 28.11.2026
**İlgili görev:** P2-07 — Normalizasyon analizi yap

**Kaynaklar:** `06-veri-sozlugu.md`, `07-iliskisel-sema.md`, `er-diyagrami.md`, `db/schema.sql`

| Sürüm | Tarih | Değişiklik | Yazan |
|---|---|---|---|
| v0.1 | 28.11.2026 | İlk taslak: normalize edilmemiş görünümden 3NF'ye ayrıştırma, 16 tablonun fonksiyonel bağımlılık ve normal form gerekçesi, türetilmiş veriler | Tahir TAŞ |
| v0.2 | 28.11.2026 | `basvuru.durum = 'kapandi'` bilinçli tekrar olarak eklendi (sözlük v0.8, İK-51) | Tahir TAŞ |
| v0.3 | 05.12.2026 | Benzersiz ifade gösterimi şemadaki `COLLATE "und-x-icu"` biçimine uyduruldu | Tarık Kılıç |

> Bu belge şemanın neden en az 3NF düzeyinde olduğunu gerekçelendirir. Tablo ve alan tanımları için esas belge `06-veri-sozlugu.md`'dir.

**Gösterim:**

- `A → B`: A'nın değeri B'nin değerini tek başına belirler (fonksiyonel bağımlılık, FB).
- Kod bloklarında `*` ile işaretli alanlar birlikte anahtarı oluşturur.
- `{ … }` tekrarlayan grubu (bir hücrede birden fazla değer) gösterir.

---

## 1. Amaç ve yöntem

Normalizasyon, aynı bilginin birden fazla yerde tutulmasından doğan **ekleme, güncelleme ve silme anomalilerini** önlemek için tabloları fonksiyonel bağımlılıklara göre ayrıştırma işlemidir. Bu belgede:

1. Uygulamanın işlediği bilgiler önce tek bir "düz form" gibi düşünülür (normalize edilmemiş görünüm, UNF).
2. Bu görünüm adım adım 1NF, 2NF ve 3NF'ye ayrıştırılır; her adımda hangi bağımlılığın neden sorun olduğu yazılır.
3. Son şemadaki 16 tablonun her biri için anahtarlar ve fonksiyonel bağımlılıklar listelenip normal formu gerekçelendirilir.

| Normal form | Koşul | Bu projede ihlal edilseydi örnek |
|---|---|---|
| **1NF** | Her alan atomik; tekrarlayan grup yok; her satır bir anahtarla tekil | Öğrencinin yetkinlikleri tek hücrede "Python:Orta, SQL:İleri" diye tutulması |
| **2NF** | 1NF + anahtar dışı her alan anahtarın **tamamına** bağlı (bileşik anahtarda kısmi bağımlılık yok) | `pozisyon_yetkinlik` içinde yetkinliğin kategorisinin tutulması (`yetkinlik_id → kategori_id`) |
| **3NF** | 2NF + anahtar dışı alanlar arasında **geçişli bağımlılık** yok | `pozisyon` içinde sektörün tutulması (`pozisyon_id → firma_id → sektor_id`) |
| BCNF | Her belirleyici bir aday anahtardır | (Bölüm 4'te ayrıca kontrol edilmiştir) |

---

## 2. Başlangıç: normalize edilmemiş görünüm (UNF)

Sistem olmasaydı bir koordinatörün tuttuğu tablo, her öğrenci için tek satır olurdu. Örnek (personalardan Elif):

| ogrenci_no | ad_soyad | bolum | sinif | koordinator | yetkinlikler | basvurular |
|---|---|---|---|---|---|---|
| 2023001 | Elif Yıldırım | Yazılım Müh. | 3 | Öğr. Gör. Selma Karaca (Yazılım Müh.) | {Python, Programlama Dili, Orta, onaylandı; SQL, Veri Tabanı, Orta, beyan; Git, Araç, Başlangıç, beyan} | {Nova Yazılım, Yazılım, İstanbul, Backend Stajyeri, Python≥Orta + Docker≥Başlangıç, kabul, staj 01.07.2027 planlandı} |

### 2.1 Tekrarlayan gruplar

| Grup | Neden tekrarlıyor |
|---|---|
| `yetkinlikler` | Bir öğrencinin birden çok yetkinliği, aynı yetkinlik için de birden çok seviye kaydı olabilir (seviye yükseltme yeni kayıttır, İK-04) |
| `basvurular` | Bir öğrenci birden çok pozisyona, reddedilince aynı pozisyona yeniden başvurabilir (İK-19) |
| Pozisyon beklentileri (`basvurular` içinde) | Bir pozisyon birden çok yetkinlik bekler |
| `ad_soyad`, `koordinator` | Atomik değil: birden fazla bilgi tek hücrede |

### 2.2 Bu görünümdeki anomaliler

| Anomali | Örnek |
|---|---|
| Ekleme | Henüz başvurusu olmayan bir firma veya pozisyon kaydedilemez; hiçbir öğrencinin seçmediği bir yetkinlik havuza eklenemez |
| Güncelleme | Nova Yazılım şehir değiştirirse ona başvuran **her** öğrencinin satırı güncellenmelidir; biri unutulursa veri çelişir. "Programlama Dili" kategorisinin adı değişirse yüzlerce hücre değişir |
| Silme | Bir firmaya başvuran tek öğrenci silinirse firmanın ve pozisyonun bilgisi de kaybolur |
| Sorgulama | "SQL'de en az Orta olan öğrenciler" (FR-26) veya boşluk analizi (FR-24) metin ayrıştırmadan yapılamaz |

---

## 3. Adım adım ayrıştırma

### 3.1 1NF — tekrarlayan grupların ve atomik olmayan alanların kaldırılması

- `ad_soyad` → `ad`, `soyad`; `koordinator` → koordinatörün ayrı alanları.
- Her tekrarlayan grup kendi satırlarına ayrılır; satırı tekil yapan anahtar belirlenir:

```text
OGRENCI_YETKINLIK_1NF (
  ogrenci_no*, yetkinlik_ad*, seviye_ad*,
  ad, soyad, bolum, sinif, koordinator_ad, koordinator_soyad, koordinator_unvan, koordinator_bolum,
  kategori_ad, seviye_tanim, kanit, koordinator_durum, firma_durum, onaylayan_firma_ad, ...
)

BASVURU_1NF (
  ogrenci_no*, firma_ad*, pozisyon_baslik*, basvuru_tarihi*,
  ad, soyad, ..., firma_sehir, sektor_ad, pozisyon_turu, calisma_sekli,
  basvuru_durum, karar_tarihi, staj_baslangic, staj_bitis, staj_durum
)

POZISYON_BEKLENTI_1NF (
  firma_ad*, pozisyon_baslik*, yetkinlik_ad*,
  firma_sehir, sektor_ad, pozisyon_aciklama, kategori_ad, min_seviye_ad, min_onay_ad, onem
)
```

Tablolar artık 1NF'dedir ama öğrenci, firma ve pozisyon bilgileri her satırda tekrar eder.

### 3.2 2NF — kısmi bağımlılıkların kaldırılması

Bileşik anahtarın yalnızca bir parçasına bağlı alanlar:

| Tablo | Kısmi bağımlılık | Ayrılan tablo |
|---|---|---|
| OGRENCI_YETKINLIK_1NF | `ogrenci_no → ad, soyad, bolum, sinif, koordinator_…` | `ogrenci` |
| OGRENCI_YETKINLIK_1NF | `yetkinlik_ad → kategori_ad` | `yetkinlik` |
| OGRENCI_YETKINLIK_1NF | `seviye_ad → seviye_tanim` | `seviye` |
| BASVURU_1NF | `ogrenci_no → ad, soyad, …` | `ogrenci` |
| BASVURU_1NF | `(firma_ad, pozisyon_baslik) → pozisyon_turu, calisma_sekli, …` | `pozisyon` |
| BASVURU_1NF | `firma_ad → firma_sehir, sektor_ad` | `firma` |
| POZISYON_BEKLENTI_1NF | `(firma_ad, pozisyon_baslik) → pozisyon_aciklama, …` | `pozisyon` |
| POZISYON_BEKLENTI_1NF | `yetkinlik_ad → kategori_ad` | `yetkinlik` |
| POZISYON_BEKLENTI_1NF | `firma_ad → firma_sehir, sektor_ad` | `firma` |

Ayrıştırma sonrası ilişki tablolarında yalnızca **anahtarın tamamına** bağlı alanlar kalır:

- `ogrenci_yetkinlik (ogrenci, yetkinlik, seviye)` → `kanit`, `eklenme_tarihi`, koordinatör ve firma onay alanları. Bir onay kararı öğrenciye ya da yetkinliğe değil, **o seviyedeki o kayda** aittir.
- `pozisyon_yetkinlik (pozisyon, yetkinlik)` → `min_seviye_id`, `min_onay_duzeyi_id`, `onem`. Aynı yetkinlik farklı pozisyonlarda farklı seviyede istenebildiği için bu alanlar ne yalnız pozisyona ne yalnız yetkinliğe bağlıdır.
- `basvuru (ogrenci, pozisyon, başvuru)` → `durum`, `karar_tarihi`, `karar_aciklama` ve staj bilgileri.

### 3.3 3NF — geçişli bağımlılıkların kaldırılması

| Tablo | Geçişli bağımlılık | Çözüm |
|---|---|---|
| `ogrenci` | `ogrenci_no → koordinator_id → koordinator_ad, unvan, bolum` | Koordinatör bilgileri `koordinator` tablosuna; öğrencide yalnızca `koordinator_id` |
| `firma` | `firma_id → sektor_id → sektor_ad, sektor_aciklama` | `sektor` tablosu; firmada yalnızca `sektor_id` |
| `pozisyon` | `pozisyon_id → firma_id → sektor_id` | Pozisyonda sektör **tutulmaz**; `firma.sektor_id` üzerinden türetilir |
| `yetkinlik` | `yetkinlik_id → kategori_id → kategori_ad` | `yetkinlik_kategori` tablosu |
| `ogrenci_yetkinlik`, `pozisyon_yetkinlik` | `… → seviye_id → seviye_ad, tanim`; `… → min_onay_duzeyi_id → onay_ad` | `seviye` ve `onay_duzeyi` sözlük tabloları; ilişki tablolarında yalnızca kimlik |
| `basvuru` (staj alanlarıyla) | Staj alanları yalnızca kabul edilen başvuruda anlamlıdır; ayrıca stajı tek başına tanımlamak için öğrenci/pozisyon/firma eklenirse `basvuru_id → ogrenci_id, pozisyon_id` ve `pozisyon_id → firma_id` geçişli bağımlılıkları oluşur | Ayrı `staj` tablosu, yalnızca `basvuru_id` ile bağlı (Bölüm 5.1) |
| `ogrenci_yetkinlik` | `(koordinator_durum, firma_durum) → onay_duzeyi` (saklansaydı) | Onay düzeyi **saklanmaz**, sorguda `CASE` ile hesaplanır (Bölüm 6) |

Son olarak doğal anahtarların yerine vekil anahtarlar (`…_id`) konmuş, doğal anahtarlar `UNIQUE` olarak korunmuştur. Vekil anahtar eklemek normal formu değiştirmez; doğal anahtarlar (firma adı, kullanıcı adı) değiştiğinde değişikliğin FK'lere yayılmasını önler.

Hesap bilgileri (`kullanici_adi`, `eposta`, `sifre_hash`, `rol`, `aktif_mi`) üç rolde ortak olduğu için `kullanici` tablosunda toplanır; rol tabloları ona 1:1 bağlanır (ayrık özelleşme). Sonuç, `06-veri-sozlugu.md`'deki 16 tablodur.

---

## 4. Tablo tablo normal form gerekçesi

Her tabloda: aday anahtarlar, anahtar dışı alanların bağımlılığı ve 1NF / 2NF / 3NF kontrolü. "Tek alanlı anahtar" olan tablolarda kısmi bağımlılık mümkün olmadığından 2NF kendiliğinden sağlanır.

| # | Tablo | Aday anahtarlar | Fonksiyonel bağımlılıklar | 1NF | 2NF | 3NF | Gerekçe |
|---|---|---|---|:-:|:-:|:-:|---|
| 1 | `kullanici` | `kullanici_id`; `lower(kullanici_adi COLLATE "und-x-icu")`; `lower(eposta COLLATE "und-x-icu")` | `kullanici_id → kullanici_adi, eposta, sifre_hash, rol, aktif_mi, sifre_degistirilmeli, olusturma_tarihi` | ✓ | ✓ | ✓ | Yalnızca hesap bilgileri; profil alanları rol tablolarında. Anahtar dışı alanlar birbirini belirlemez |
| 2 | `koordinator` | `koordinator_id`; `kullanici_id` | `koordinator_id → kullanici_id, ad, soyad, unvan, bolum` | ✓ | ✓ | ✓ | `bolum` metni koordinatörün kendi bilgisidir; başka alan üzerinden türemez |
| 3 | `ogrenci` | `ogrenci_id`; `kullanici_id`; `ogrenci_no` | `ogrenci_id → kullanici_id, koordinator_id, ogrenci_no, ad, soyad, bolum, sinif, hakkimda, cv_dosya_yolu` | ✓ | ✓ | ✓ | Koordinatörün adı/unvanı tutulmaz, yalnızca `koordinator_id` (3.3). Yetkinlikler ayrı tabloda (1NF) |
| 4 | `sektor` | `sektor_id`; `ad` | `sektor_id → ad, aciklama` | ✓ | ✓ | ✓ | Sözlük tablosu |
| 5 | `firma` | `firma_id`; `kullanici_id`; `ad` | `firma_id → kullanici_id, sektor_id, ad, sehir, web_sitesi, aciklama` | ✓ | ✓ | ✓ | Sektör adı tutulmaz, yalnızca `sektor_id`. Tek sektör kararı nedeniyle `sektor_id` atomiktir (çok sektör olsaydı ayrı tablo gerekirdi) |
| 6 | `yetkinlik_kategori` | `kategori_id`; `ad` | `kategori_id → ad` | ✓ | ✓ | ✓ | Sözlük tablosu |
| 7 | `yetkinlik` | `yetkinlik_id`; `ad` | `yetkinlik_id → kategori_id, ad, aciklama` | ✓ | ✓ | ✓ | Kategori adı tutulmaz, yalnızca `kategori_id` |
| 8 | `yetkinlik_talebi` | `talep_id`; `olusturulan_yetkinlik_id` (NULL olmayanlar arasında) | `talep_id → firma_id, onerilen_ad, kategori_id, aciklama, talep_tarihi, durum, karar_veren_koordinator_id, karar_tarihi, karar_aciklama, olusturulan_yetkinlik_id` | ✓ | ✓ | ✓ | `onerilen_ad` ve `kategori_id` talep anındaki **öneridir**; oluşan yetkinliğin güncel adından türemez (Bölüm 7) |
| 8a | `sektor_talebi` | `talep_id`; `olusturulan_sektor_id` (NULL olmayanlar arasında) | `talep_id → firma_id, onerilen_ad, aciklama, talep_tarihi, durum, karar_veren_koordinator_id, karar_tarihi, karar_aciklama, olusturulan_sektor_id` | ✓ | ✓ | ✓ | `yetkinlik_talebi` ile aynı gerekçe |
| 9 | `seviye` | `seviye_id`; `ad` | `seviye_id → ad, tanim` | ✓ | ✓ | ✓ | Sözlük tablosu; kimlikler sıralama (`>=`) için anlamlıdır |
| 9a | `onay_duzeyi` | `onay_duzeyi_id`; `ad` | `onay_duzeyi_id → ad` | ✓ | ✓ | ✓ | Sözlük tablosu |
| 10 | `pozisyon` | `pozisyon_id`; `(firma_id, baslik)` | `pozisyon_id → firma_id, baslik, aciklama, pozisyon_turu, calisma_sekli, sehir, aktif_mi, olusturma_tarihi` | ✓ | ✓ | ✓ | Sektör tutulmaz (`firma` üzerinden türetilir). `sehir` pozisyonun çalışma yeridir, firmanın şehrinden türemez |
| 11 | `pozisyon_yetkinlik` | `(pozisyon_id, yetkinlik_id)` | `(pozisyon_id, yetkinlik_id) → min_seviye_id, min_onay_duzeyi_id, onem` | ✓ | ✓ | ✓ | Bileşik anahtarlı tek tablo: üç alan da anahtarın **tamamına** bağlı; yetkinliğin kategorisi veya pozisyonun firması burada tutulmaz (kısmi bağımlılık yok) |
| 12 | `ogrenci_yetkinlik` | `ogrenci_yetkinlik_id`; `(ogrenci_id, yetkinlik_id, seviye_id)` | `ogrenci_yetkinlik_id → ogrenci_id, yetkinlik_id, seviye_id, kanit, eklenme_tarihi, koordinator_durum, koordinator_karar_tarihi, koordinator_aciklama, firma_durum, onaylayan_firma_id, firma_karar_tarihi, firma_aciklama` | ✓ | ✓ | ✓ | Onay alanları kaydın kendisine aittir. Onay düzeyi saklanmaz (Bölüm 6). Aday anahtar `(ogrenci, yetkinlik, seviye)`'nin hiçbir parçası tek başına anahtar dışı bir alanı belirlemez |
| 13 | `basvuru` | `basvuru_id` | `basvuru_id → ogrenci_id, pozisyon_id, basvuru_tarihi, durum, karar_tarihi, karar_aciklama` | ✓ | ✓ | ✓ | `(ogrenci_id, pozisyon_id)` aday anahtar **değildir**: ret, geri çekme veya kapanma (`kapandi`) sonrası aynı çift için yeni satır açılabilir; yalnızca etkin başvurular kısmi UNIQUE indeksle tekildir |
| 14 | `staj` | `staj_id`; `basvuru_id` | `staj_id → basvuru_id, baslangic_tarihi, bitis_tarihi, durum` | ✓ | ✓ | ✓ | Öğrenci, pozisyon ve firma tutulmaz (Bölüm 5.1) |

**BCNF kontrolü:** Tüm tablolarda fonksiyonel bağımlılıkların sol tarafı (belirleyici) bir aday anahtardır; anahtar olmayan bir alan başka bir alanı belirlemez. Bu nedenle şema **BCNF**'yi de sağlar. `pozisyon_yetkinlik` ve `ogrenci_yetkinlik` gibi bileşik aday anahtarlı tablolarda anahtarın bir parçasını belirleyen anahtar dışı alan yoktur.

---

## 5. Öne çıkan tasarım kararları

### 5.1 `staj` başvuruya bağlıdır

| | |
|---|---|
| **Alternatif** | `staj (staj_id, ogrenci_id, pozisyon_id, firma_id, baslangic_tarihi, …)` |
| **Sorun** | `basvuru_id → ogrenci_id, pozisyon_id` zaten `basvuru`'da kayıtlı; `pozisyon_id → firma_id` ise `pozisyon`'da kayıtlı. Bu alanlar `staj`'da tekrar edilirse **geçişli bağımlılık** (3NF ihlali) oluşur ve stajdaki öğrenci ile başvurudaki öğrenci birbirinden farklı yazılabilir (güncelleme anomalisi) |
| **Karar** | `staj` yalnızca `basvuru_id` (FK, UQ) tutar; öğrenci, pozisyon ve firma `staj → basvuru → pozisyon → firma` zinciriyle sorgulanır. Ek kazanç: "staj yalnızca kabul edilmiş başvurudan oluşur" kuralı (İK-23) tek bir FK üzerinden denetlenir |

### 5.2 Sektör `firma` üzerinden türetilir

| | |
|---|---|
| **Alternatif** | `pozisyon.sektor_id` alanı |
| **Sorun** | `pozisyon_id → firma_id → sektor_id` geçişli bağımlılığı. Firma sektörünü değiştirdiğinde (veya sektör talebi onaylanıp firmaya atandığında, İK-40) tüm pozisyonlarının da güncellenmesi gerekirdi; biri atlanırsa sektör filtresi (FR-25) ve sektör karşılaştırması (FR-30) yanlış sonuç verir |
| **Karar** | Sektör yalnızca `firma.sektor_id`'de tutulur. Firmanın tek sektörlü olması kararı bu türetmeyi mümkün kılar |

### 5.3 Kategori, seviye ve onay düzeyi sözlük tablolarıdır

| | |
|---|---|
| **Alternatif** | `yetkinlik.kategori = 'Programlama Dili'`, `ogrenci_yetkinlik.seviye = 'Orta'` gibi metin alanları |
| **Sorun** | Aynı metin binlerce satırda tekrar eder; "Orta" / "orta" / "Orta seviye" gibi yazım farkları oluşur; seviye tanımı (`tanim`) her satırda tutulursa `seviye_ad → tanim` geçişli bağımlılığı olur. Sıralama karşılaştırması (`>=`) metinle yapılamaz |
| **Karar** | `yetkinlik_kategori`, `seviye`, `onay_duzeyi` ayrı tablolar; ilişki tablolarında yalnızca SMALLINT kimlik. Seviye ve onay düzeyi kimlikleri (1–3) doğrudan `>=` ile karşılaştırılır (boşluk analizi, 06 Bölüm 3.5) |

### 5.4 Yetkinlik ve sektör talepleri ayrı tablolardadır

| | |
|---|---|
| **Alternatif** | `talep (talep_id, tur, firma_id, onerilen_ad, kategori_id, …, olusturulan_yetkinlik_id, olusturulan_sektor_id)` |
| **Değerlendirme** | Tek tablo **normal form ihlali sayılmaz**: anahtar dışı her alan yine `talep_id`'ye bağlıdır. Ancak `kategori_id` ve `olusturulan_yetkinlik_id` yalnızca yetkinlik talebinde, `olusturulan_sektor_id` yalnızca sektör talebinde dolu olur; bu alanların türe göre koşullu boş kalması ancak `tur` alanına bağlı ek CHECK kısıtlarıyla korunabilir. "Oluşan kayıt" FK'si de türe göre iki farklı tabloyu göstermek zorunda kalır |
| **Karar** | İki ayrı tablo: her tablo tek bir varlık türünü anlatır, zorunlu alanlar `NOT NULL` ile doğrudan tanımlanır ve FK'ler doğrudan doğru tabloya bağlanır |

### 5.5 Türetilebilen veri saklanmaz

Sektör beklentisi, profil özeti, onay düzeyi ve sayaçlar her sorguda kaynak tablolardan hesaplanır (ayrıntı: Bölüm 6). Saklansalardı kaynak veri değiştikçe (pozisyon pasifleşmesi, onayın geri alınması, firma reddi) güncellenmeleri gerekirdi; bu bir güncelleme anomalisi kaynağıdır. Tek istisna, bir veri tabanı kısıtının ihtiyaç duyduğu `basvuru.durum = 'kapandi'` bilgisidir; trigger ile yazılır ve denetlenir (Bölüm 7).

---

## 6. Saklanmayan (türetilen) veriler

| Türetilen bilgi | Kaynak tablolar | Saklansaydı oluşacak bağımlılık / risk | İlgili kural |
|---|---|---|---|
| Kaydın onay düzeyi (beyan / koordinatör / firma / sayılmaz) | `ogrenci_yetkinlik` | `(koordinator_durum, firma_durum) → onay_duzeyi`: anahtar dışı alanlar arası bağımlılık (3NF ihlali); kararın geri alınmasında unutulursa yanlış analiz | 06 Bölüm 3.5, İK-47 |
| Öğrencinin bir yetkinlikteki güncel seviyesi | `ogrenci_yetkinlik` | Kayıt eklendiğinde/silindiğinde/reddedildiğinde ayrıca güncellenmesi gerekir | İK-04, FR-29 |
| Boşluk analizi sonucu | `ogrenci_yetkinlik`, `pozisyon_yetkinlik` | Öğrencinin veya pozisyonun her değişikliğinde tüm sonuçların yeniden yazılması gerekir | FR-24 |
| Sektörün beklenen yetkinlikleri ve beklenen seviye | `sektor → firma → pozisyon → pozisyon_yetkinlik` | Pozisyon açılıp kapandıkça %30 eşiği değişir; saklanan liste bayatlar | İK-41 – İK-44 |
| Profil özeti (kategori sayıları, onay dağılımı) | `ogrenci_yetkinlik`, `yetkinlik`, `yetkinlik_kategori` | Her kayıt değişikliğinde sayaçların güncellenmesi gerekir | FR-29 |
| Koordinatörün aktif öğrenci sayısı (otomatik atama) | `ogrenci`, `kullanici` | Aktarma ve pasifleştirmede sayaç tutarsızlaşabilir | İK-33 |
| Stajın öğrencisi, pozisyonu, firması | `staj → basvuru → pozisyon → firma` | Geçişli bağımlılık (Bölüm 5.1) | İK-23 |
| Pozisyonun sektörü | `pozisyon → firma → sektor` | Geçişli bağımlılık (Bölüm 5.2) | — |
| Ana sayfa sayaçları | İlgili süreç tabloları | Sayaç ile liste uyuşmazlığı (AC-39.4 bunu yasaklar) | FR-42 |

Performans gerekirse (NFR-07) bu bilgiler saklanmak yerine indeks (06 Bölüm 6.3) veya ileride bir **view** ile desteklenir; tablo olarak tekrar tutulmaz.

---

## 7. Bilinçli tekrarlar ve sınırlar

Aşağıdaki durumlar ilk bakışta tekrar gibi görünür; neden normal form ihlali olmadıkları veya nasıl denetlendikleri:

| Durum | Açıklama |
|---|---|
| `kullanici.rol` ile kullanıcının hangi rol tablosunda kaydı olduğu | Aynı bilgi iki yerden çıkarılabilir (tablolar arası tekrar; tek tablo içindeki bir FB ihlali değildir). Girişte rolü birleştirme yapmadan bilmek için tutulur; tutarlılık İK-28 ile (trigger / uygulama) sağlanır |
| `yetkinlik_talebi.onerilen_ad` / `kategori_id` ile oluşan `yetkinlik.ad` / `kategori_id` | Talep, **talep anındaki öneriyi** kaydeder; koordinatör yetkinliği sonradan yeniden adlandırabilir. İki değer farklı zamanlardaki farklı olgulardır, biri diğerinden türetilmez. Aynı durum `sektor_talebi` için de geçerlidir |
| `basvuru.durum = 'kapandi'` ile `staj.durum` | Başvurunun kapandığı, stajının `tamamlandi` veya `iptal` olmasından türetilebilir (tablolar arası tekrar; `basvuru` içinde FB ihlali yoktur, `durum` yine yalnızca `basvuru_id`'ye bağlıdır). Tutulma nedeni: "aynı anda tek etkin başvuru" kuralını (İK-19) zorlayan kısmi benzersiz indeks yalnızca kendi tablosunun sütunlarına bakabilir. Değeri yalnızca `trg_staj_ik51_basvuru_kapat` yazar; `trg_basvuru_ik51_kapanma` başka yoldan yazılmasını ve geri alınmasını, İK-52 de sonlanmış stajın yeniden açılmasını engeller. Böylece iki tablo çelişemez |
| `firma.sehir` ile `pozisyon.sehir` | Farklı anlamlar: firmanın merkezi ve pozisyonun çalışma yeri (ör. uzaktan veya başka şubede) |
| `ogrenci.bolum` ile `koordinator.bolum` | Öğrenci başka bölümden bir koordinatöre atanabilir (otomatik atama bölüme bakmaz); aralarında bağımlılık yoktur |
| Koordinatör kararını veren kişi `ogrenci_yetkinlik`'te tutulmaz | Kararı veren, öğrencinin o anki koordinatörüdür (`ogrenci.koordinator_id`). Öğrenci aktarılırsa eski kararları kimin verdiği bilgisi kaybolur; karar geçmişi kapsam dışı olduğu için (01, Bölüm 4.2) kabul edilmiştir. Firma kararında ise karar veren firma stajdan tek başına türetilemediği (öğrenci birden çok firmada staj yapabilir) için `onaylayan_firma_id` saklanır |

---

## 8. Sonuç

- Normalize edilmemiş görünümdeki üç tekrarlayan grup (yetkinlikler, başvurular, pozisyon beklentileri) çoktan çoğa ilişki tablolarına ayrılmıştır: `ogrenci_yetkinlik`, `basvuru`, `pozisyon_yetkinlik` (**1NF**).
- Bileşik anahtarlı tablolarda kısmi bağımlılık kalmamıştır; öğrenci, firma, pozisyon, yetkinlik ve seviye bilgileri kendi tablolarındadır (**2NF**).
- Koordinatör, sektör, kategori, seviye ve onay düzeyi bilgileri yalnızca kimlikle referans alınır; `staj` ve `pozisyon` türetilebilen bilgileri tekrar tutmaz (**3NF**).
- Tüm belirleyiciler aday anahtar olduğu için şema **BCNF**'yi de sağlar. Bilinçli olarak tutulan iki tablolar arası tekrar vardır: `kullanici.rol` (İK-28 ile denetlenir) ve `basvuru.durum = 'kapandi'` (İK-51 ve İK-52 trigger'larıyla denetlenir).
- Raporlarda kullanılan türetilebilir bilgiler (onay düzeyi, sektör beklentisi, profil özeti, sayaçlar) saklanmaz; tek istisna kısmi benzersiz indeksin ihtiyaç duyduğu `kapandi` durumudur (Bölüm 7).
