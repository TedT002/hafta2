# 03 — P2-15 Entegrasyon Turu Raporu

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.0
**Hazırlayan:** Nilay Sezin Yalçın (Test/Kalite)
**Tarih:** 01.12.2026
**İlgili görev:** P2-15 — Entegrasyon ve hata düzeltme turu (#15, test tarafı)
**Kaynak koşu:** 01.12.2026, commit `066862d` üzerindeki çalışma ağacı (test dosyaları henüz commit edilmemiştir), Node.js 24.16.0, PostgreSQL 16.16, Playwright Test 1.65.1
**Komut:** `npm run test:e2e` (JUnit: `tests/e2e/test-results/junit.xml`, HTML: `tests/e2e/playwright-report/index.html`)

---

## 1. Kapsam ve ortam

Uçtan uca testler API'yi uygulamanın içinden değil, derlenmiş ve ayrı bir süreç olarak başlatılmış hâliyle, gerçek HTTP üzerinden çağırır (Playwright `request` fixture; tarayıcı kullanılmaz).

| Bileşen | Değer |
|---|---|
| Veri tabanı | PostgreSQL 16.16, her koşuda sıfırdan kurulan `…_e2e` veri tabanı (`db/schema.sql` + `db/seed.sql`) |
| API | `webServer` ile başlatılan derlenmiş süreç, yalnızca `127.0.0.1`, `E2E_PORT` (yerelde 3100) |
| Koruma | Veri tabanı kapısı: ad `_e2e` ile bitmeli, sunucu yerel olmalı, geliştirme ve `_test` veri tabanlarından farklı olmalı (TC-N10.51–N10.53) |
| Yürütme | Tek işçi, sıralı, tekrar deneme yok; iz/ekran görüntüsü/video kapalı (istek gövdeleri rapora girmesin) |
| Veri | Yalnızca sentetik; durum değiştiren testler kendi kaydını seçer veya oluşturur |

**Koşu sonucu (JUnit):** 107 test — **81 geçti**, 0 kaldı, **26 atlandı** (tümü gerekçeli `test.fixme`, bloklu). Süre 5,1 sn.

| Proje | Dosya | Test | Geçti | Atlandı |
|---|---|---|---|---|
| kapi | `kapi/veritabani-kapisi.spec.ts` | 20 | 20 | 0 |
| api | `firma.spec.ts` | 17 | 17 | 0 |
| api | `yetkinlik.spec.ts` | 6 | 6 | 0 |
| api | `staj.spec.ts` | 11 | 11 | 0 |
| api | `hata-sozlesmesi.spec.ts` | 17 | 17 | 0 |
| api | `guvenlik.spec.ts` | 6 | 6 | 0 |
| api | `performans.spec.ts` | 3 | 3 | 0 |
| api | `saglik.spec.ts` | 1 | 1 | 0 |
| api | `bloklu.spec.ts` | 26 | 0 | 26 |
| | **Toplam** | **107** | **81** | **26** |

Bu testler 48 TC'ye (Geçti) ve 26 Bloklu TC'ye karşılık gelir.

## 2. Çalıştırılan işlevsel senaryolar

Tüm satırlarda "Gerçekleşen", beklenen davranışın gözlenmesidir; her TC'nin tüm testleri geçmiştir. Sonuç: **Geçti**. Hata yanıtlarının hepsi ortak `expectTemizHata` denetiminden geçer (zarf `{hata:{kod,mesaj,alanlar}}`, Türkçe mesaj, yasaklı anahtar ve ham SQL metni yok).

### 2.1 Sağlık ve ortam

| TC | Senaryo ve adımlar | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|
| TC-N10.50 | `GET /api/v1/health` | 200, `{durum:'ok', veritabani:'ok'}` | Beklenen gözlendi | Geçti |
| TC-N10.51 | Kapı: ad `_e2e` ile bitmiyor / uzak sunucu / `?host=` / `DATABASE_URL` ile aynı / `TEST_DATABASE_URL` ile aynı; geçerli hedef | Her ihlal Türkçe gerekçeyle reddedilir; geçerli hedef kabul | Beklenen gözlendi | Geçti |
| TC-N10.52 | Kalıp dışı adlar (`staj-e2e`, tırnak/noktalı virgül içeren ad) | Reddedilir | Beklenen gözlendi | Geçti |
| TC-N10.53 | Ret gerekçesi metni | Bağlantı dizesi/parola içermez | Beklenen gözlendi | Geçti |

### 2.2 Firma kaydı, profil ve pasifleştirme (FR-04, FR-17, FR-38)

| TC | Senaryo ve adımlar | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|
| TC-04.50 | `POST /firmalar` geçerli gövde; `Location` ile `GET` | 201, `Location`, `sektor_id: null`, aynı DTO | Beklenen gözlendi | Geçti |
| TC-04.51 | Seed kullanıcı adıyla yeniden kayıt; farklı kullanıcı adıyla pozitif eş | 409 `BENZERSIZ_CAKISMA` (`kullanici_adi`); eş: 201 | Beklenen gözlendi | Geçti |
| TC-04.52 | Seed e-postasının büyük harfli hâli | 409 (`eposta`) | Beklenen gözlendi | Geçti |
| TC-04.53 | Seed firma adı | 409 (`ad`) | Beklenen gözlendi | Geçti |
| TC-04.54 | Gövdede `sektor_id` / `rol` | 422 "Bu alan kabul edilmez" | Beklenen gözlendi | Geçti |
| TC-N05.50 | Firma adı çakışınca kullanıcı satırının geri alınması (aynı kullanıcı adıyla yeni firma adı) | İlk istek 409; ikincisi 201 | Beklenen gözlendi | Geçti |
| TC-17.50 | `PATCH` ad/şehir/web/açıklama; `GET` | 200, güncel değerler | Beklenen gözlendi | Geçti |
| TC-17.51 | Sektör listesinden seçilen sektörü sektörsüz firmaya atama | 200, `sektor_ad` dolu | Beklenen gözlendi | Geçti |
| TC-17.52 | Var olmayan sektör | 422 (`sektor_id`) | Beklenen gözlendi | Geçti |
| TC-17.53 | Başka firmanın adı | 409 (`ad`) | Beklenen gözlendi | Geçti |
| TC-17.54 | `sektor_id: null` | 422 "Sektör kaldırılamaz" | Beklenen gözlendi | Geçti |
| TC-38.50 | Aktif pozisyonlu, beklemede başvurulu seed firmasına `DELETE` (pasifleştirme) | 200, `aktif_mi=false`, etkilenen sayılar > 0; DB: başvurular `ret`, "Pozisyon kapatıldı" | Beklenen gözlendi | Geçti |
| TC-38.51 | Aynı firmaya `POST /aktiflestir` | 200, hesap açık; pozisyonlar kapalı kalır | Beklenen gözlendi | Geçti |
| TC-38.52 | İkinci `DELETE` | 200, etkilenen 0/0 (idempotent) | Beklenen gözlendi | Geçti |
| TC-N06.50 | Pasifleştirilen firmayı `GET` ve `?aktif=false` listesi | Kayıt silinmemiş, `aktif_mi:false` | Beklenen gözlendi | Geçti |

### 2.3 Yetkinlik ve kategori (FR-14)

| TC | Senaryo ve adımlar | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|
| TC-14.50 | Oluştur → getir → güncelle → ara → sil → `GET` | 201, 200, 200, bulunur, 204, 404 | Beklenen gözlendi | Geçti |
| TC-14.51 | Aynı adlı yetkinlik; farklı adla pozitif eş | 409 `ad`; eş: 201 | Beklenen gözlendi | Geçti |
| TC-14.52 | Kullanımdaki seed yetkinliğini silme | 409 `KULLANIMDA`, kullanım sayıları mesajda; kayıt yerinde | Beklenen gözlendi | Geçti |
| TC-14.53 | Var olmayan kategori | 422 (`kategori_id`) | Beklenen gözlendi | Geçti |
| TC-14.54 | `GET /yetkinlik-kategorileri` ve kategori + `ara` filtresi | Yalnızca eşleşenler, filtreli toplam | Beklenen gözlendi | Geçti |

### 2.4 Staj akışı (FR-21, FR-22, FR-23 kısmen)

| TC | Senaryo ve adımlar | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|
| TC-21.50 | Bekleyen başvuruyu kabul edip `POST /stajlar` | 201, `planlandi`; DB: başvuru `kabul` | Beklenen gözlendi | Geçti |
| TC-21.51 | Aynı başvuruya ikinci staj | 409 `DURUM_CAKISMASI` | Beklenen gözlendi | Geçti |
| TC-21.52 | Olmayan başvuru | 422 (`basvuru_id`) | Beklenen gözlendi | Geçti |
| TC-21.53 | Bitiş tarihi başlangıçtan önce | 422 (`bitis_tarihi`); başvuru beklemede kalır | Beklenen gözlendi | Geçti |
| TC-22.50 | `planlandi → devam_ediyor → tamamlandi` | Her adım 200 | Beklenen gözlendi | Geçti |
| TC-22.51 | Tamamlanan staja `PATCH` | 409 "Sonlanmış staj güncellenemez." | Beklenen gözlendi | Geçti |
| TC-22.52 | `planlandi → tamamlandi` | 409 geçersiz geçiş | Beklenen gözlendi | Geçti |
| TC-22.53 | Bitişsiz `tamamlandi` | 422 | Beklenen gözlendi | Geçti |
| TC-22.54 | `DELETE /stajlar/:id`, `DELETE /stajlar` | 405 + `Allow`; kayıt yerinde | Beklenen gözlendi | Geçti |
| TC-22.55 | `planlandi → iptal` | 200; DB: başvuru `kapandi` | Beklenen gözlendi | Geçti |
| TC-22.56 | Liste filtreleri (durum, firma, öğrenci) | Yalnızca eşleşenler, `staj_id` azalan | Beklenen gözlendi | Geçti |

### 2.5 Hata sözleşmesi (NFR-08)

| TC | Senaryo | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|
| TC-N08.50 | Bozuk JSON | 400 `GECERSIZ_ISTEK` | Beklenen gözlendi | Geçti |
| TC-N08.51 | 100 KB üstü gövde | 413 `ICERIK_COK_BUYUK` | Beklenen gözlendi | Geçti |
| TC-N08.52 | `PUT /firmalar/1`, `POST /health`, `GET /firmalar/1/aktiflestir` | 405 `YONTEM_DESTEKLENMIYOR` + `Allow` | Beklenen gözlendi | Geçti |
| TC-N08.53 | Tanımsız yol | 404 `YOL_BULUNAMADI` | Beklenen gözlendi | Geçti |
| TC-N08.54 | Bilinmeyen gövde alanı | 422, alan adıyla | Beklenen gözlendi | Geçti |
| TC-N08.55 | `:id` = `abc`, `0`, `-1`, `1.5` | 400 | Beklenen gözlendi | Geçti |
| TC-N08.56 | Aralık dışı ama biçimi geçerli id | 404 `KAYIT_BULUNAMADI` | Beklenen gözlendi | Geçti |
| TC-N08.57 | `limit=101`, `limit=0`, `offset=-1`; `limit=100` pozitif eş | 422; eş: 200 | Beklenen gözlendi | Geçti |
| TC-N08.58 | İstemcinin `X-Request-Id` değeri | Sunucu kendi UUID'sini üretir | Beklenen gözlendi | Geçti |

### 2.6 Güvenlik, performans ve veri tabanı kapısı

| TC | Senaryo | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|
| TC-N02.50 | Enjeksiyon yükleri (`ara`, `kategori_id`, `aktif`, `durum`, `:id`) | 500 yok; öncesi/sonrası toplamlar eşit | Beklenen gözlendi | Geçti |
| TC-N02.51 | NUL bayt (sorgu, yol, JSON gövde), tekrarlı parametre | 500 yok; kayıt oluşmaz | Beklenen gözlendi | Geçti |
| TC-N09.50 | Firma listesinin tüm sayfaları | `kullanici_adi`, `eposta`, `sifre_hash` yok | Beklenen gözlendi | Geçti |
| TC-N07.50 | `GET /firmalar`, `/yetkinlikler`, `/stajlar` (`limit=100`, seed hacmi) | Her biri < 2000 ms | firmalar 2 ms, yetkinlikler 2 ms, stajlar 5 ms | Geçti |

### 2.7 "En az 5 işlevsel test" ölçütü

P2-15 ölçütü en az 5 işlevsel testin çalıştırılmasıdır. Bu turda **48 uçtan uca TC (81 Playwright testi; 61'i API, 20'si kapı testi)** yürütülmüş ve tamamı geçmiştir; yalnızca firma/yetkinlik/staj iş akışı senaryoları sayıldığında bile 31 TC (TC-04.50–04.54, N05.50, 17.50–17.54, 38.50–38.52, N06.50, 14.50–14.54, 21.50–21.53, 22.50–22.56) vardır. Ölçüt karşılanmıştır.

## 3. Bulunan hatalar

| HATA-TASLAK / issue | Önem | Öncelik | Durum | PR/commit |
|---|---|---|---|---|
| — (ürün hatası bulunmadı) | — | — | — | — |

Test sonucu: Kaldı 0, Kaldı (bilinen hata) 0. Hiçbir test `it.fails` / `test.fail` ile işaretlenmemiştir. Ayrıntı: `04-hata-kayitlari.md`.

## 4. Kritik hataların kapanış durumu

Açık kritik veya yüksek önemli ürün hatası yoktur; kapatılacak hata kaydı bulunmadığından ölçüt ("kritik hatalar kapatılmış") karşılanmıştır.

Tur sırasında yapılan test altyapısı iyileştirmeleri (kod incelemesi ve güvenlik denetimi bulgularının ürettiği değişiklikler; ürün kodu değişmemiştir):

| İyileştirme | Amaç |
|---|---|
| Veri tabanı kapılarına protokol denetimi (`postgres:`/`postgresql:` dışı şema reddedilir) | Ayrıştırıcı farklarıyla kapıların atlatılmasını önlemek |
| Hata zarfı denetiminde `alanlar` muafiyetinin daraltılması: yalnızca alan adı anahtarları muaf, değerler ve diğer anahtarlar taranır | Hata yanıtlarında iç ayrıntı sızıntısının kaçmaması |
| Tanımlayıcı alıntılama yardımcısı (`tanimlayici`) ve birim testi | Test altyapısındaki dinamik tablo/veri tabanı adlarında enjeksiyon riskini kapatmak |
| Statik SQL analizinin sertleştirilmesi (import yeniden adlandırma, `.call/.apply/.bind`, yapılandırma nesnesi, `new Query`/`pg-cursor`, `require`/dinamik import, fail-closed) | Parametresiz sorgunun analizden kaçmasını engellemek |
| NUL bayt ve tekrarlı parametre testleri (TC-N02.22–N02.26, TC-N02.51) | Enjeksiyon dışı ama 500 üreten girdileri kapsamak |
| Playwright'ta iz, ekran görüntüsü ve videonun kapalı tutulması | İstek gövdelerinin (şifre dahil) CI artifact'ine girmesini önlemek |
| CI: action'ların SHA ile sabitlenmesi, şema atomikliği negatif kurulum adımı, JUnit ve HTML rapor artifact'leri | Tedarik zinciri güvenliği ve kanıt saklama |

Bu maddeler çalışma ağacındaki değişikliklerden derlenmiştir; inceleme kayıtlarının kendisi bu belgeye alınmamıştır.

## 5. Issue listesi ve PR/commit referansları

Test dosyaları henüz commit edilmemiştir; PR'ları testçi açacaktır. Dal planı uygulama sözleşmesi §9.2'ye göredir.

| Sıra | Dal | Kapsam | Kapanış | PR |
|---|---|---|---|---|
| 1 | `feature/P2-13-test-plani` | `docs/test/00-test-plani.md` | `Refs #13` | (açılacak) |
| 2 | `feature/P2-13-butunluk-testleri` | Yardımcılar, `butunluk/`, `kurulum/`, api script'leri, belge 01 | `Closes #13` | (açılacak) |
| 3 | `feature/P2-14-guvenli-sorgu-testleri` | `guvenlik/`, belge 02 | `Closes #14` | (açılacak) |
| 4 | `feature/P2-15-e2e-testleri` | `tests/e2e`, CI E2E job'ı, belgeler 03 ve 04 | `Refs #15` (kritik hata yok; testçi kararıyla `Closes #15`) | (açılacak) |
| 5 | `feature/P2-16-izlenebilirlik-matrisi` | `docs/09-izlenebilirlik.md`, belgeler 05, 06 | `Closes #27` | (açılacak) |

Açık ilgili issue'lar: #10 (web ekranları), #11 (P2-11), #12 (P2-12), #22 (yetkilendirme), #13, #14, #15, #27.

## 6. Bloklu senaryolar ve bağımlı issue'lar

Playwright raporunda "skipped" görünen 26 `test.fixme` TC:

| Bağımlılık | TC'ler |
|---|---|
| #22 kimlik doğrulama ve yetkilendirme | TC-01.50, 01.51, 01.52, 02.50, 02.51, 03.50, 04.58, 34.50, 36.50, 37.50, N03.50 (11) |
| #12 P2-12 | TC-24.50, 27.50, 28.50, 29.50, 30.50 (5) |
| #11 P2-11 | TC-25.50, 26.50, 31.50, 33.50 (4) |
| #10 web arayüzü | TC-N11.50 (1) |
| Uç nokta yok (issue taslağı hazır, `04-hata-kayitlari.md`) | TC-09.50, 12.50, 18.51, 19.50, 20.51 (5) |

## 7. TC-N10.90 (manuel) — README ile temiz veri tabanı kurulumu (NFR-10)

**Amaç:** README'deki kurulum adımlarının (şema + seed + API) çalıştığını, mevcut Docker Compose ortamını ve `.env`'i değiştirmeden doğrulamak.
**Ortam:** 01.12.2026; Linux; Node.js 24.16.0, npm 11.13.0; PostgreSQL 16.16 (`postgres:16.16-alpine`, `hafta2test-db-1`, `127.0.0.1:5433`, healthy); commit `066862d`. Yeni compose projesi açılmadı, `.env` değiştirilmedi.

| Adım | Komut (özet) | Gerçek çıktı | Sonuç |
|---|---|---|---|
| 1 | Geçici veri tabanı: `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE staj_yetkinlik_manuel_test"'` | `CREATE DATABASE` | Geçti |
| 2 | Şema: `… psql -d staj_yetkinlik_manuel_test -v ON_ERROR_STOP=1 -f - < db/schema.sql` | Hata yok; son çıktı `COMMIT` | Geçti |
| 3 | Seed: aynı komut, `db/seed.sql` | Hata yok; son çıktı `COMMIT` | Geçti |
| 4 | Süre (adım 1–3 toplam) | 0,61 sn | — |
| 5 | Satır sayıları | tablo 16, kullanici 224, ogrenci 200, firma 19, koordinator 5, pozisyon 51, ogrenci_yetkinlik 2159, basvuru 427, staj 39, sektor 7, yetkinlik 48; bcrypt olmayan parola özeti 0 | Geçti (NFR-07 hacim alt sınırları: ≥ 200 öğrenci, ≥ 50 pozisyon, ≥ 2000 kayıt karşılandı) |
| 6 | API: `DATABASE_URL` yalnızca bu komut için geçici veri tabanına, `PORT=3459` ile verilerek `npm run dev -w apps/api` | `API dinlemeye başladı` (127.0.0.1:3459) | Geçti |
| 7 | `GET /api/v1/health` | HTTP 200, `{"durum":"ok","veritabani":"ok"}` | Geçti |
| 8 | `GET /api/v1/firmalar?limit=2` | 200, seed firmaları döndü | Geçti |
| 9 | API süreci kapatıldı | Port kapalı (bağlantı reddedildi) | Geçti |
| 10 | Temizlik: `DROP DATABASE staj_yetkinlik_manuel_test` | `DROP DATABASE`; kalan veri tabanları: `staj_yetkinlik`, `staj_yetkinlik_e2e`, `staj_yetkinlik_test` | Geçti |

**Sonuç:** TC-N10.90 **Geçti (kapsam sınırlı)**. Doğrulanan: şema + seed yüklemesi, API'nin başlaması ve sağlık uç noktası. Doğrulanmayan: depoyu klonlama, `cp .env.example .env`, `npm ci`, `docker compose up -d` ile sıfırdan başlatma ve NFR-10'daki 15 dakika ölçümü — bunlar çalışma ortamında zaten kurulu olduğundan ölçülemedi; temiz makine denemesi P2-17 kapsamında dokümantasyon ekibiyle yapılacaktır.

**Dokümantasyon bulguları** (ayrıntı: `04-hata-kayitlari.md` §4): README "Testler" bölümü yalnızca `npm test -w apps/api` anlatır; E2E, CI JUnit ve TC özeti komutları ile `E2E_DATABASE_URL`/`E2E_PORT` değişkenleri yoktur. `.env.example` dosyası "Oluşturma: bkz. 8.4" der, README'de böyle bir bölüm yoktur.
