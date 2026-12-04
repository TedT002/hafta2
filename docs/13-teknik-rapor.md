# 13 — Teknik Proje Raporu

| Alan | Değer |
|---|---|
| Proje | Staj ve Sektör Yetkinlik Haritası (Yazılım Geliştirme — Proje 2, Grup 2) |
| Belge sürümü | v1.0 |
| Derleyen | Leyla Kurt — Dokümantasyon ve Sunum |
| Ekip | Tarık Kılıç (Lider/Geliştirici) · Tahir Taş (Analist/Geliştirici) · Nilay Sezin Yalçın (Test/Kalite/Geliştirici) · Leyla Kurt (Dokümantasyon/Sunum/Geliştirici) |
| Tarih | 04.12.2026 |
| İlgili görev | P2-18 — Kullanıcı kılavuzu ve teknik rapor hazırla (#29) |
| Bağlantılı belgeler | [01 Kapsam](01-kapsam-ve-vizyon.md) · [02 Paydaşlar](02-paydaslar-ve-personalar.md) · [03 Hikâyeler](03-kullanici-hikayeleri.md) · [05 Gereksinimler](05-gereksinimler.md) · [06 Veri Sözlüğü](06-veri-sozlugu.md) · [07 İlişkisel Şema](07-iliskisel-sema.md) · [08 Normalizasyon](08-normalizasyon.md) · [09 İzlenebilirlik](09-izlenebilirlik.md) · [10 SQL ve Kurulum](10-sql-sorgulari-ve-kurulum-dogrulama.md) · [Test Özeti](test/05-test-sonuc-ozeti.md) |

---

## 1. Problem Tanımı, Vizyon ve Hedefler

Staj ve giriş seviyesi pozisyon arayan öğrenciler, kendi yetkinliklerinin ilan beklentilerine göre nerede yeterli veya eksik kaldığını somut biçimde görememektedir. Staj ilanlarındaki beklentiler standart bir sözlük ve ölçekten yoksun olduğu için karşılaştırılamamakta; koordinatörler ise danışmanı oldukları öğrenci grubunun güçlü ve zayıf alanlarını toplu olarak izleyememektedir.

Bu soruna çözüm olarak **Staj ve Sektör Yetkinlik Haritası**, öğrenci profillerini ve firma pozisyon beklentilerini **ortak bir yetkinlik sözlüğü** ve **üç kademeli seviye ölçeği** (`Başlangıç`, `Orta`, `İleri`) üzerinden eşleştiren, beyan edilen yetkinlikleri **koordinatör ve firma onayıyla** doğrulatan, ilişkisel veri tabanı merkezli bir web uygulaması olarak tasarlanmıştır.

Temel proje hedefleri (`H-1`–`H-8`):
1. Öğrencinin yetkinlik profilini yönetebilmesi ve pozisyon/sektör beklentileriyle karşılaştırabilmesi (`H-1`, `H-3`).
2. Firma pozisyon beklentilerinin minimum seviye ve onay düzeyiyle yapılandırılmış biçimde tutulması (`H-2`).
3. Karar destekleyici raporların (en çok talep edilen yetkinlikler, öğrenci–sektör karşılaştırması) üretilmesi (`H-4`).
4. Veri bütünlüğünün veri tabanı düzeyinde PK, FK, UNIQUE, CHECK ve trigger'larla korunması (`H-5`, `H-6`).
5. Başvuru ve staj sürecinin izlenmesi (`H-7`) ile koordinatör düzeyinde yönetim (`H-8`).

---

## 2. Paydaşlar, Personalar ve Gereksinim Analizi

Sistemde üç birincil paydaş rolü tanımlanmıştır ([02-paydaslar-ve-personalar.md](02-paydaslar-ve-personalar.md)):

| Paydaş | Persona Örneği | Temel Sorumluluk ve Sistem İhtiyacı |
|---|---|---|
| **PD-1 Öğrenci** | Elif Yıldırım (hedefi belli 3. sınıf), Burak Demir (keşif aşamasında 2. sınıf) | Yetkinlik profilini yönetmek, pozisyon aramak, sektör/pozisyon karşılaştırması yapmak ve başvurularını/stajlarını izlemek |
| **PD-2 Staj Koordinatörü** | Öğr. Gör. Selma Karaca | Bağlı öğrencilerin yetkinliklerini onaylamak/reddetmek, öğrenci filtrelemek, sözlük/talep ve hesap yönetimi yapmak, raporları incelemek |
| **PD-3 Firma Temsilcisi** | Can Aksoy (Nova Yazılım) | Firma profili ve sektörünü tanımlamak, pozisyon beklentilerini oluşturmak, başvuruları değerlendirmek, staj durumunu güncellemek ve stajyer yetkinliklerini onaylamak |

Bu paydaş ihtiyaçlarından **39 kullanıcı hikâyesi** ([03-kullanici-hikayeleri.md](03-kullanici-hikayeleri.md)), **42 işlevsel gereksinim** (`31 M` Zorunlu, `10 S` Olmalı, `1 C` Zaman kalırsa) ve **11 işlevsel olmayan gereksinim** (`NFR-01`–`NFR-11`) türetilmiştir ([05-gereksinimler.md](05-gereksinimler.md)).

---

## 3. Sistem Mimarisi ve Teknoloji Seçim Gerekçeleri

Uygulama npm workspaces üzerinde modüler bir monorepo olarak düzenlenmiştir:

| Katman | Teknoloji | Seçim Gerekçesi |
|---|---|---|
| **Veri Tabanı** | PostgreSQL 16 (`postgres:16.16-alpine`) | İlişkisel kısıtlar, `DEFERRABLE INITIALLY DEFERRED` constraint trigger'lar, kısmi/ifade indeksleri ve ICU `tr-TR` Türkçe sıralama desteği |
| **Veri Erişimi** | `node-postgres` (`pg`), parametreli ham SQL | ORM kullanılmamıştır: karmaşık çoklu tablo `JOIN` / `LATERAL` sorgularının doğrudan denetlenebilir olması, `EXPLAIN (ANALYZE)` ile ölçülmesi ve PostgreSQL trigger/CHECK kurallarının ORM modellerinde kaybolmaması amaçlanmıştır (`NFR-02`) |
| **Arka Uç (API)** | Node.js 24, TypeScript 5.9, Express 5, Zod, `pino` | `/api/v1` altında `route → service → repository` katmanlı mimari; Zod ile katı giriş doğrulaması (`.strict()`), Türkçe alan bazlı hata modeli ve yapılandırılmış JSON loglama |
| **Ön Yüz (Web)** | React 19, Vite 6, TypeScript 5.9 | Rol bazlı sekme görünürlüğü, URL sorgu dizgisiyle paylaşılabilir filtre durumu, saf oturum durum makinesi (`oturum.ts`) ve alan bazlı Türkçe hata gösterimi |
| **Test & CI** | Vitest, Supertest, Playwright Test, GitHub Actions | Birim, veri tabanı bütünlük, güvenlik/AST statik analiz, API entegrasyon ve E2E testleri; 4 zorunlu CI kapısı |

---

## 4. Veri Modeli, ER Diyagramı ve İlişkisel Şema

Veri modeli, veri sözlüğündeki ([06-veri-sozlugu.md](06-veri-sozlugu.md)) **16 alan tablosu** ve sunucu taraflı oturum yönetimi için eklenen teknik **`oturum`** tablosuyla toplam **17 tablodan** oluşur ([07-iliskisel-sema.md](07-iliskisel-sema.md), [10-sql-sorgulari-ve-kurulum-dogrulama.md](10-sql-sorgulari-ve-kurulum-dogrulama.md)):

- **Hesap ve rol (5):** `kullanici`, `koordinator`, `ogrenci`, `firma`, `oturum`
- **Sözlükler (5):** `sektor`, `yetkinlik_kategori`, `yetkinlik`, `seviye`, `onay_duzeyi`
- **Yetkinlik ve pozisyon (3):** `pozisyon`, `pozisyon_yetkinlik`, `ogrenci_yetkinlik`
- **Başvuru ve staj (4):** `basvuru`, `staj`, `yetkinlik_talebi`, `sektor_talebi`

![Tam ER Diyagramı](er/er-diyagrami.png)

### Kritik Bütünlük ve İş Kuralı Mekanizmaları (`db/schema.sql`)

| Mekanizma | Sayı | Öne Çıkan Kurallar |
|---|---|---|
| **Birincil & Yabancı Anahtarlar** | 17 PK, 26 FK | Geçmişi olan tablolarda `ON DELETE RESTRICT` (`NFR-06`); bağlantı/oturum tablolarında (`pozisyon_yetkinlik`, `ogrenci_yetkinlik`, `oturum`) `ON DELETE CASCADE` |
| **Benzersizlik & Kısmi/İfade İndeksleri** | 15 UNIQUE, 3 benzersiz indeks | `uq_kullanici_kullanici_adi` ve `uq_kullanici_eposta` (`lower(... COLLATE "und-x-icu")`); `uq_basvuru_etkin` (`WHERE durum IN ('beklemede', 'kabul')` — ret/geri çekme/kapanış sonrası yeniden başvuru, `İK-19`) |
| **CHECK Kısıtları** | 28 | Rol, durum kümeleri, sınıf aralığı (`1–4`), ret gerekçesi zorunluluğu (`İK-14`), tarih sırası (`ck_staj_bitis_tarihi`), `oturum` SHA-256 32 bayt ve süre kontrolü |
| **PL/pgSQL Trigger'lar** | 17 trigger (15 `fn_*`) | `İK-04` seviye artışı, `İK-06` onaylı kayıt silme engeli, `İK-11` başka firmanın kararını ezme engeli, `İK-18` pasif pozisyona başvuru engeli, `İK-22` `DEFERRABLE INITIALLY DEFERRED` kabul–staj bütünlüğü, `İK-28` rol–profil uyumu, `İK-39` sektörsüz pozisyon engeli, `İK-45` pasifleşmede oturum silme, `İK-51`/`İK-52` staj sonlanması |

---

## 5. Normalizasyon Değerlendirmesi (1NF–3NF ve BCNF)

`db/schema.sql` şeması [08-normalizasyon.md](08-normalizasyon.md) belgesinde UNF'den 3NF ve BCNF'ye kadar incelenmiştir:

- **1NF:** `ad_soyad` gibi bileşik alanlar atomik sütunlara (`ad`, `soyad`) ayrılmış; tekrarlayan `ogrenci_yetkinlik`, `pozisyon_yetkinlik` ve `basvuru` grupları kendi tablolarına taşınmıştır.
- **2NF:** Bileşik anahtarlı `pozisyon_yetkinlik (pozisyon_id, yetkinlik_id)` tablosunda yalnızca anahtarın tamamına bağlı alanlar (`min_seviye_id`, `min_onay_duzeyi_id`, `onem`) tutulur; yetkinlik kategorisi `yetkinlik` tablosunda kalır.
- **3NF ve BCNF:** `pozisyon → firma → sektor` ve `staj → basvuru → ogrenci / pozisyon` zincirlerinde geçişli bağımlılık oluşturabilecek alanlar (`firma_id`, `sektor_id`, `ogrenci_id`) alt tablolarda tekrarlanmaz; okuma anında `JOIN` ile birleştirilir. Tüm tablolar BCNF koşulunu sağlar.
- **Türetilen Veriler ve Bilinçli Kontrol:** Sektör beklentileri (`%30` eşiği) ve onay düzeyleri tabloda tutulmaz, sorgu anında hesaplanır. Tek kontrollü durum geçişi olan `basvuru.durum = 'kapandi'` (`İK-51`), `trg_staj_ik51_basvuru_kapat` ve `trg_basvuru_ik51_kapanma` trigger'larıyla tutarsızlığa karşı veri tabanında korunur.

---

## 6. Sorgu Tasarımı, Filtreleme ve Raporlama

### 6.1 Hazır Rapor ve Karşılaştırma Sorguları (`db/queries/`)

| Sorgu Dosyası | İşlev ve İş Kuralları | Ölçülen Süre |
|---|---|---|
| `rapor-en-cok-talep-edilen-yetkinlikler.sql` | Tüm sektörlerde veya tek sektörde aktif pozisyonların (`p.aktif_mi AND k.aktif_mi`) talep ettiği yetkinlikler ve en sık minimum seviye (`İK-41`, `İK-42`) | 1,4 ms |
| `sektor-beklentisi.sql` | Sektördeki aktif pozisyonların `>= %30` (`10 * count(*) >= 3 * toplam`) oranında geçen yetkinlikler ve eşitlikte düşük minimum seviye | 0,9 ms |
| `ogrenci-sektor-karsilastirma.sql` | `DISTINCT ON` ile öğrencinin en yüksek sayılan seviyesi (`İK-43`, `İK-47` firma reddinin önceliği) ve sektör beklentisi karşılaştırması | 1,1 ms |
| `sektor-aktif-pozisyon-sayisi.sql` | Boş sonuçlarda "aktif pozisyon yok" ile "%30 eşiğini geçen yetkinlik yok" ayrımı (`İK-44`) | 0,1 ms |

### 6.2 Çoklu Tablo Uygulama Sorguları (`apps/api`)

- **Pozisyon Arama (`pozisyon.repository.ts`):** `pozisyon ⋈ firma ⋈ kullanici ⋈ sektor` + `LEFT JOIN LATERAL (pozisyon_yetkinlik ⋈ yetkinlik)` içinde `json_agg` kullanılarak N+1 sorgu problemi önlenmiştir.
- **Öğrenci Filtreleme (`ogrenci.repository.ts`):** `sayilan` CTE + `LEFT JOIN LATERAL (... LIMIT 1)` ile öğrencinin en iyi eşleşen kaydı tek satırda döndürülür; sayfalama toplamı bozulmaz.
- **Staj Listeleme (`staj.repository.ts`):** 5 tablolu (`staj ⋈ basvuru ⋈ ogrenci ⋈ pozisyon ⋈ firma`) `INNER JOIN` ile 3NF modeli tam uygulanır ve aynı `WHERE` içinde rol kapsamı zorlanır.

---

## 7. Güvenlik, Kimlik Doğrulama ve Veri Gizliliği

- **Parola Güvenliği (`NFR-01`):** Tüm parolalar `bcrypt` (`pgcrypto` / Node `bcrypt`) ile özetlenir; düz metin parola loglanmaz ve döndürülmez.
- **SQL Enjeksiyon Koruması (`NFR-02`):** Tüm sorgular `$1..$n` yer tutucularıyla parametreli yazılır; opsiyonel filtreler `($n::tip IS NULL OR ...)` sabit SQL şablonunu kullanır. `sql-statik-analiz.test.ts` kaynak kodda şablon dize birleştirmesi olmadığını AST düzeyinde doğrular.
- **Kimlik Doğrulama, CSRF ve Yetkilendirme (`NFR-03`):** `HttpOnly` çerez tabanlı sunucu oturumu (`oturum` tablosunda SHA-256 hash), yazma işlemlerinde `X-CSRF-Token`, giriş/kayıt uçlarında hız sınırı, varsayılan-red yetkilendirme ve satır düzeyinde sahiplik kontrolü uygulanmıştır ([kimlik-ve-yetki-api.md](api/kimlik-ve-yetki-api.md)).
- **Üretim Sertleştirme ve Denetim İzi (#61, #62):** Kritik işlemlerde yapılandırılmış denetim izi (`denetim.ts`), en az yetkili veri tabanı rolü (`db/roller.sql`) ve TLS/başlatma koruması (`baslatma-korumasi.ts`) eklenmiştir.
- **Gizlilik (`NFR-09`):** `db/seed.sql` tamamen sentetiktir; T.C. kimlik no, telefon ve adres tutulmaz, e-postalar `.example` alan adını kullanır.

---

## 8. Test Stratejisi, İzlenebilirlik ve Performans Sonuçları

Test stratejisi ([00-test-plani.md](test/00-test-plani.md)), gereksinim izlenebilirliği ([09-izlenebilirlik.md](09-izlenebilirlik.md)) ve 01.12.2026 tam koşu kayıtları ([05-test-sonuc-ozeti.md](test/05-test-sonuc-ozeti.md)) aşağıdaki sonuçları ortaya koymaktadır:

| Katman / Araç | Dosya | Test Sayısı | Sonuç |
|---|---|---|---|
| DB Bütünlük (P2-13, Vitest) | 10 | 400 | 400/400 Geçti (227 TC) |
| Güvenlik & AST Analizi (P2-14, Vitest + Supertest) | 5 | 167 | 167/167 Geçti (32 TC) |
| Temiz Kurulum & Performans (Vitest) | 2 | 13 | 13/13 Geçti (10 TC) |
| API Birim & Entegrasyon (Vitest + Supertest) | 19 | 574 | 574/574 Geçti |
| Uçtan Uca API (P2-15, Playwright) | 9 | 107 | 81 Geçti, 26 Bloklu (`test.fixme`), 0 Kaldı |
| Web Arayüzü Birim Testleri (`apps/web`, Vitest) | 15 | 202 | 202/202 Geçti (04.12.2026 `main` koşusu) |

- **Kapsam Meta-Testi (`kapsam.test.ts`):** `pg_constraint` ve `pg_trigger` kataloglarını okuyarak şemadaki her PK, FK, UNIQUE, CHECK ve trigger'ın en az bir TC ile sınandığını otomatik doğrular.
- **Performans (`NFR-07`):** Seed hacminde (`≥200` öğrenci, `≥50` pozisyon, `≥2000` öğrenci yetkinliği) rapor sorguları `0,1 – 1,4 ms`, liste API uçları (`limit=100`) `2 – 5 ms` aralığında yanıt vermiş olup `2000 ms` hedefinin çok altındadır.
- **Sürekli Entegrasyon (`.github/workflows/ci.yml`):** Her PR'da *Lint ve tip denetimi*, *Test (PostgreSQL 16)* (temiz kurulum + negatif atomiklik dahil), *E2E (Playwright)* ve *Güvenlik* (`npm audit` + `gitleaks`) işleri zorunlu kapı olarak çalışır.

---

## 9. Ekip Organizasyonu ve Mühendislik Süreci

Proje 4 kişilik ekip tarafından haftalık milestone'lar, Conventional Commits ve zorunlu PR inceleme/CI kapılarıyla yürütülmüştür:
- **Tarık Kılıç (`@TedT002` — Lider/Geliştirici):** Şema DDL, API mimarisi, CRUD/sorgu/rapor/oturum/yetkilendirme geliştirme, kod incelemeleri ve sürüm kontrolü.
- **Tahir Taş (`@rumeyus` — Analist/Geliştirici):** Kapsam, personalar, 39 hikâye, 42 FR/11 NFR, veri sözlüğü, ER diyagramı, normalizasyon ve rapor SQL sorguları.
- **Nilay Sezin Yalçın (`@nilaysezinyalcin-collab` — Test/Kalite/Geliştirici):** Test planı, katalog meta-testli bütünlük testleri, SQL güvenlik/AST testleri, Playwright E2E, izlenebilirlik matrisi ve demo doğrulama senaryoları.
- **Leyla Kurt (`@lilahoshi` — Dokümantasyon/Sunum/Geliştirici):** Temel web arayüzü (`apps/web`), ekran/hata dokümantasyonu, şema/sorgu/kurulum doğrulama belgesi, kullanıcı kılavuzu, teknik rapor ve ekip sunumu.
