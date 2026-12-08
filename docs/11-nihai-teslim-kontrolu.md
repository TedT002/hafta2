# 11 — Nihai Teslim Kontrolü (GitHub ve LMS)

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2, Grup 2)
**Belge sürümü:** v1.0
**Hazırlayan:** Lider — Tarık Kılıç
**Tarih:** 05.12.2026 (ilk sürüm: 03.12.2026)
**İlgili görev:** P2-20 — GitHub ve LMS nihai teslim kontrolünü yap (#31)
**Kaynaklar:** [`docs/ders/eylem-plani.md`](ders/eylem-plani.md) Bölüm 6, [`docs/ders/degerlendirme-ve-formlar.md`](ders/degerlendirme-ve-formlar.md) Bölüm 2, [`docs/ders/teknik-dokuman.md`](ders/teknik-dokuman.md) Bölüm 10

Bu belge, dönem sonu teslim listesindeki her maddenin karşılandığını kanıtıyla birlikte gösterir. Durumlar 05.12.2026'da baştan yeniden doğrulandı (Bölüm 7). Sürüm etiketi, bu belgenin v1.0 sürümünü içeren commit'e atılır (Bölüm 5). Uygulanmamış gereksinimler ve açık maddeler Bölüm 8'de açıkça listelenmiştir.

---

## 1. Teslim bilgileri

| Alan | Değer |
|---|---|
| GitHub deposu | https://github.com/TedT002/hafta2 (herkese açık) |
| Ana dal | `main`. Dal koruması açık: PR zorunlu ve dört CI kontrolünün geçmesi gerekiyor (Lint ve tip denetimi, Test (PostgreSQL 16), E2E (Playwright), Güvenlik). Force push ve dal silme kapalı. |
| Sürüm etiketi | `v1.0.0`: nihai teslim commit'i (Bölüm 5). |
| Üye erişimleri | TedT002 (yönetici), rumeyus, nilaysezinyalcin-collab, lilahoshi (yazma). Dört üye de daveti kabul etti. |
| Milestone'lar | Hafta 1, Hafta 2, Hafta 3, Hafta 4. P2-01 … P2-20 görevlerinin her biri bir issue. |

## 2. Grup final kontrol listesi

Liste, [değerlendirme formundaki](ders/degerlendirme-ve-formlar.md) "Grup final kontrol listesi" ile birebir aynıdır.

| # | Madde | Durum | Kanıt |
|---|---|---|---|
| 1 | GitHub bağlantısı ve üye erişimleri doğrulandı | Tamam | Bölüm 1 |
| 2 | ER diyagramı / şema / normalizasyon açıklaması hazır | Tamam | [er-diyagrami.md](er-diyagrami.md), [07-iliskisel-sema.md](07-iliskisel-sema.md), [08-normalizasyon.md](08-normalizasyon.md) (#4, #6, #7) |
| 3 | `schema.sql` ve `seed.sql` temiz kurulumda çalışıyor | Tamam | CI "Test (PostgreSQL 16)" işindeki temiz kurulum ve negatif atomiklik adımları; `npm run test:kurulum` (#8) |
| 4 | CRUD ve JOIN/rapor senaryoları çalışıyor | Tamam | `apps/api` entegrasyon testleri, `tests/e2e` Playwright senaryoları (#9, #11, #12, #42–#47) |
| 5 | Negatif testler ve izlenebilirlik matrisi kayıtlı | Tamam | [09-izlenebilirlik.md](09-izlenebilirlik.md), [test/](test/) (#13, #14, #15, #27) |
| 6 | README, kullanıcı kılavuzu, teknik rapor ve sunum hazır | Tamam | [README.md](../README.md), [10-sql-sorgulari-ve-kurulum-dogrulama.md](10-sql-sorgulari-ve-kurulum-dogrulama.md) (#28), [12-kullanici-kilavuzu.md](12-kullanici-kilavuzu.md) ve [13-teknik-rapor.md](13-teknik-rapor.md) (#29), [14-sunum-ve-canli-demo.md](14-sunum-ve-canli-demo.md) (#30). 05.12 doğrulamasındaki düzeltmeler Bölüm 7'de. |
| 7 | Tüm üyeler demo sırasında teknik katkısını açıklayabiliyor | Tamam | Konuşmacı dağılımı: [14-sunum-ve-canli-demo.md](14-sunum-ve-canli-demo.md) Bölüm 1. Her üye kendi rol çıktısını ve PR'larını (Bölüm 6) anlatır. |
| 8 | LMS dosyaları yüklendi | Hazır | Dosyalar hazır; yükleme teslim günü yapılır (Bölüm 4). |

## 3. Dönem sonu teslim listesi (eylem planı Bölüm 6)

| Teslim kalemi | Durum | Yer |
|---|---|---|
| Kaynak kod, SQL şema/seed, anlamlı commit ve issue/PR geçmişi | Tamam | `apps/`, `db/`, Conventional Commits, her PR bir issue'ya bağlı |
| README: bağımlılıklar, ortam yapılandırması, veri tabanı kurulumu ve çalıştırma | Tamam | [README.md](../README.md) |
| Teknik rapor: paydaşlar, gereksinimler, ER, normalizasyon, sorgular, tasarım kararları | Tamam | [13-teknik-rapor.md](13-teknik-rapor.md) (#29). Kaynak belgeler: [01](01-kapsam-ve-vizyon.md), [02](02-paydaslar-ve-personalar.md), [03](03-kullanici-hikayeleri.md), [05](05-gereksinimler.md), [06](06-veri-sozlugu.md), [07](07-iliskisel-sema.md), [08](08-normalizasyon.md) |
| Test belgeleri: FR–TC izlenebilirliği, pozitif/negatif testler, hata sonuçları | Tamam | [09-izlenebilirlik.md](09-izlenebilirlik.md), [test/04-hata-kayitlari.md](test/04-hata-kayitlari.md), [test/05-test-sonuc-ozeti.md](test/05-test-sonuc-ozeti.md) |
| Kullanıcı dokümanı, sunum ve ortak çalışan demo | Tamam | [12-kullanici-kilavuzu.md](12-kullanici-kilavuzu.md) (#29), [14-sunum-ve-canli-demo.md](14-sunum-ve-canli-demo.md) (#30). Demo doğrulama senaryoları: [test/06-demo-dogrulama-senaryolari.md](test/06-demo-dogrulama-senaryolari.md) |
| Bireysel katkı özeti ve akran değerlendirmesi | Üye sorumluluğunda | Her üye kendi formunu LMS'e yükler |

## 4. LMS dosyaları

| Dosya | Sorumlu | Kaynak | Durum |
|---|---|---|---|
| Teknik rapor (PDF) | Leyla Kurt | #29 | Hazır |
| Kullanıcı kılavuzu (PDF) | Leyla Kurt | #29 | Hazır |
| Sunum dosyası | Tüm ekip (derleyen: Leyla Kurt) | #30 | Hazır |
| GitHub bağlantısı ve sürüm etiketi | Tarık Kılıç | Bölüm 1, Bölüm 5 | Etiket bu belgenin birleştirilmesinden sonra atılır |
| Bireysel yansıtma raporu ve akran değerlendirmesi | Her üye | [Değerlendirme formu](ders/degerlendirme-ve-formlar.md) Bölüm 3 | Üye sorumluluğunda |

## 5. Sürüm etiketi prosedürü

Ön koşullar: #28, #29 ve #30 kapandı (04.12.2026). Etiketten önce açık PR kalmamış ve `main` üzerinde CI yeşil olmalı.

1. Son doğrulama (temiz bir klonda):

   ```bash
   npm ci
   npm run lint && npm run format:check && npm run typecheck
   npm run build && npm run build:web
   npm test && npm run test:web && npm run test:e2e
   npm audit --omit=dev --audit-level=high
   ```

2. Bu belge v1.0'a yükseltilir ve PR açıklamasında `Closes #31` ile birleştirilir.
3. Birleştirme commit'ine açıklamalı (annotated) etiket atılır ve GitHub sürümü (release) oluşturulur:

   ```bash
   git switch main && git pull --ff-only
   git tag -a v1.0.0 -m "Proje 2 nihai teslim"
   git push origin v1.0.0
   gh release create v1.0.0 --title "v1.0.0 — Nihai teslim" --notes-file <sürüm-notu>
   ```

4. LMS'e GitHub bağlantısı ve etiket bağlantısı (`https://github.com/TedT002/hafta2/releases/tag/v1.0.0`) yazılır.

## 6. Bireysel katkının GitHub kanıtı

Bireysel değerlendirmede GitHub geçmişi zorunlu kanıttır. Her üyenin rol çıktısı kendi hesabından açtığı PR'larla ve kendisine atanan issue'larla izlenir.

| Üye | Rol | Sorumlu olduğu görevler | Birleştirilen PR'lar (05.12.2026) |
|---|---|---|---|
| Tarık Kılıç (TedT002) | Lider ve geliştirici | P2-04, P2-05, P2-06, P2-08, P2-09, P2-11, P2-12, P2-20; kimlik doğrulama ve yetkilendirme (#22); eksik API uçları (#42–#47) | #18, #19, #23, #32, #33, #36–#40, #50–#56, #58, #60–#62, #70 |
| Tahir Taş (rumeyus) | Analist | P2-01, P2-02, P2-03, P2-07; veri sözlüğü kararları (#17), rapor sorguları (#20) | #16, #21, #25, #26, #35 |
| Nilay Sezin Yalçın (nilaysezinyalcin-collab) | Test/Kalite | P2-13, P2-14, P2-16; eksik uç tespitleri (#42–#47) | #41, #48, #49, #57 |
| Leyla Kurt (lilahoshi) | Dokümantasyon ve sunum | P2-10, P2-17, P2-18; sunumun derlenmesi (P2-19) | #34, #59, #71, #72 |

P2-15 (#15) ve P2-19 (#30) bütün ekibin ortak görevleridir. Sunumda her üye kendi bölümünü anlatır.

EKS-01 … EKS-06 (#42–#47) issue'larını test sırasında Nilay Sezin Yalçın açtı (eksik uç tespiti); uçları Tarık Kılıç #50, #51 ve #52 ile geliştirdi.

## 7. Son doğrulama (05.12.2026)

Teslimden önce depo baştan incelendi: kod ve CI, belgelerin koda göre doğruluğu, canlı demo adımları ve izlenebilirlik matrisi.

| Kontrol | Sonuç |
|---|---|
| `main` CI (`603d098`): Lint ve tip denetimi, Test (PostgreSQL 16), E2E (Playwright), Güvenlik | Dördü de geçti |
| Temiz klonda `npm ci`, lint, format, tip denetimi, API ve web derlemesi | Geçti |
| Testler (CI, 05.12.2026) | 2053 API (Vitest), 212 web (Vitest), 111 Playwright: 104 geçti, 7 bloklu (`test.fixme`, uygulanmamış gereksinimler), 0 kaldı |
| Şema sayıları belgelerle tutarlı (17 tablo, 26 FK, 28 CHECK, 17 trigger) | Tutarlı |
| Asgari kabul kriterleri ([teknik doküman](ders/teknik-dokuman.md) Bölüm 12) | Karşılanıyor |

İnceleme sonucunda düzeltilenler:

- Canlı demo senaryoları 4 ve 5 oturum açma, çerez ve CSRF başlığıyla güncellendi; kimlik doğrulama eklendikten sonra oturumsuz komutlar 401 dönüyordu.
- README ve teknik rapor, uygulanmamış özellikleri (boşluk analizi, grup raporu) var gibi anlatıyordu. Bu kısımlar düzeltildi; arayüzde ekranı olmayan, yalnızca API düzeyinde sunulan akışlar ayrıca belirtildi.
- Teknik rapora "Bilinen sınırlamalar" bölümü eklendi; test sayıları güncellendi.
- Kullanıcı kılavuzundaki öğrenci kayıt ucu ve staj oluşturma akışı düzeltildi.
- İzlenebilirlik matrisi ve test sonuç özeti, kimlik doğrulama ve eksik uçlar (#50–#56) birleştikten sonraki duruma getirildi. Bağımlılığı karşılanan bloklu testler gerçek teste çevrildi.

## 8. Bilinen sınırlamalar ve açık maddeler

- **Uygulanmamış gereksinimler:** Zorunlu (M) gereksinimlerden FR-05, FR-24, FR-28, FR-29, FR-34, FR-36, FR-37 uygulanmadı; FR-14 kısmen uygulandı. Ayrıntı ve S/C öncelikli eksikler: [13-teknik-rapor.md](13-teknik-rapor.md) "Bilinen sınırlamalar" ve [09-izlenebilirlik.md](09-izlenebilirlik.md). Asgari kabul kriterleri bu eksiklerden etkilenmez.
- **Yalnızca API düzeyinde sunulan akışlar:** Başvuru, öğrenci yetkinlik kaydı ve onay akışı, pozisyon yönetimi; uçları ve entegrasyon testleri var, web ekranı yok.
- **Pasif öğrencinin görünürlüğü (#22):** Analist onayıyla İK-53 olarak veri sözlüğüne işlendi (#77); kod davranışı kuralla uyumlu. Açık madde kalmadı.
