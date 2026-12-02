# 05 — Test Sonuç Özeti

| Alan | Değer |
|---|---|
| Belge sürümü | v1.0 |
| Hazırlayan | Nilay Sezin Yalçın (Test/Kalite) |
| Tarih | 01.12.2026 |
| Amaç | Teknik rapora (P2-18) girdi; sonuç şablonu SPEC 10.6 |
| Kaynak koşu | 01.12.2026, temel commit `066862d` (test dosyaları henüz birleştirilmemiş çalışma kopyası) |
| Kaynak dosyalar | `test-results/vitest-junit.xml`, `tests/e2e/test-results/junit.xml`, `test-results/tc-sonuclari.md` |

İlgili belgeler: [Test planı](00-test-plani.md) · [Bütünlük kayıtları](01-p2-13-butunluk-test-kayitlari.md) · [Güvenlik notu](02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md) · [Entegrasyon turu raporu](03-p2-15-entegrasyon-turu-raporu.md) · [Hata kayıtları](04-hata-kayitlari.md) · [İzlenebilirlik matrisi](../09-izlenebilirlik.md)

Bu belgedeki tüm sayılar JUnit çıktılarından ve `npm run test:ozet` raporundan alınmıştır; tahmin içermez.

---

## 1. Ortam ve sürümler

| Bileşen | Değer |
|---|---|
| Koşu tarihi | 01.12.2026 |
| İşletim ortamı | Linux, yerel Docker |
| Çalışma zamanı | Node.js 24, npm workspaces |
| Veri tabanı | PostgreSQL 16.16 (Docker, ICU `tr-TR`) |
| Test araçları | Vitest 4.1.12, Supertest 7.3.2, Playwright Test 1.65.1 |
| Kalite araçları | TypeScript 5.9.3, ESLint, Prettier |
| Veri tabanları | `…_test` (Vitest), geçici `…_kurulum_test`/`…_seed_test`/`…_performans_test`, `…_e2e` (Playwright) |

## 2. Katman bazında sonuç

| Katman | Araç | Dosya | Test | TC | Geçti | Kaldı | Bloklu | Süre (JUnit) |
|---|---|---|---|---|---|---|---|---|
| DB bütünlük (P2-13) | Vitest | 10 | 400 | 227 | 227 | 0 | 0 | 45,9 sn |
| Güvenlik (P2-14) | Vitest, Supertest | 5 | 167 | 32 | 32 | 0 | 0 | 25,2 sn |
| Kurulum ve performans | Vitest | 2 | 13 | 10 | 10 | 0 | 0 | 2,3 sn |
| API entegrasyon (mevcut geliştirici testleri) | Vitest, Supertest | 7 | 201 | — | 201 test | 0 | 0 | 15,4 sn |
| Birim (mevcut geliştirici testleri) | Vitest | 12 | 373 | — | 373 test | 0 | 0 | 0,1 sn |
| Uçtan uca (P2-15) | Playwright | 9 | 107 | 74 | 48 TC (81 test) | 0 | 26 | 5,1 sn |
| **Toplam** | | **45** | **1261** | **343** | | **0** | **26** | |

- Vitest: 36 dosya, **1154/1154 geçti**, 0 kaldı, 0 atlandı; toplam test süresi 88,9 sn.
- Playwright: 107 test; **81 geçti**, 26 bloklu (`test.fixme`), 0 kaldı; tekrar deneme (retry) kapalıdır, tek işçi (worker) ile koşar.
- Mevcut geliştirici testleri (API entegrasyon + birim, 574 test) TC kimliği taşımaz; izlenebilirlik matrisinde ek kanıt olarak anılır ve değiştirilmemiştir.
- Sürelerin toplamı dosya sürelerinin toplamıdır (duvar saati değil).

## 3. TC bazında özet

`npm run test:ozet` çıktısı (`test-results/tc-sonuclari.md`):

| Sonuç | TC sayısı |
|---|---|
| İzlenen TC | **343** |
| Geçti | **317** (Vitest 269, Playwright 48) |
| Kaldı | **0** |
| Kaldı (bilinen hata) | **0** |
| Bloklu | **26** |
| Atlandı (gerekçesiz) | **0** |

Bu TC'lere girmeyen 574 test, TC kimliksiz mevcut geliştirici testleridir.

Planlanan sayıdan fark: planda otomatik testler için 334 TC öngörülmüştü (Vitest 261, Playwright 73; manuel TC-N10.90 ile birlikte 335). Gerçekleşen **343**'tür (+9):

| Fark | Neden |
|---|---|
| +1 | TC-N04.249 — `sektor_talebi.durum` NOT NULL sütunu, kapsam meta-testi (TC-N04.704) tarafından katalogda eksik bulundu |
| +2 | TC-N04.704 (NOT NULL iki yönlü kapsam) ve TC-N04.705 (EXCLUDE kısıtı yok) — meta-teste eklendi |
| +5 | TC-N02.22 – 26 — ek enjeksiyon senaryoları (NUL bayt, dizi ve tekrarlı parametre, tip karmaşası, çok uzun girdi, kapsanmayan yazma uçları) |
| +1 | TC-N02.51 — uçtan uca NUL bayt ve tekrarlı parametre denemesi |

Manuel TC-N10.90 (temiz makinede kurulum süresi, NFR-10) otomatik sonuç kümesinde yoktur; manuel deneme sonucu ayrıca kayıt altına alınır ve bu otomatik sayıya dahil değildir.

## 4. Bloklu TC'ler (26) ve bağımlılıkları

Bloklu testler gerçek bir bağımlılık nedeniyle koşturulamayan senaryolardır; `test.fixme` ile izlenir, sonuç "Bloklu" kalır ve bağımlılık kapanınca etkinleştirilir. Gerekçesiz atlanan test yoktur.

| Bağımlılık | TC sayısı | TC'ler |
|---|---|---|
| Kimlik doğrulama (#22) | 11 | TC-01.50, 01.51, 01.52, 02.50, 02.51, 03.50, 04.58, 34.50, 36.50, 37.50, N03.50 |
| Boşluk analizi/filtreleme (#12) | 5 | TC-24.50, 27.50, 28.50, 29.50, 30.50 |
| Profil ve grup raporu (#11) | 4 | TC-25.50, 26.50, 31.50, 33.50 |
| Web arayüzü (#10) | 1 | TC-N11.50 |
| API uç noktası yok (P2-15 turunda issue açılacak) | 5 | TC-09.50, 12.50, 18.51, 19.50, 20.51 |

Eksik özellik taslakları [04](04-hata-kayitlari.md) içinde, `enhancement` etiketli ayrı bölümdedir. Bu bloklar test hatası değil, bağımlı işlevin henüz bulunmayışıdır.

## 5. Performans ölçümleri (NFR-07)

Eşik: seed hacminde (≥200 öğrenci, ≥50 pozisyon, ≥2000 öğrenci yetkinliği) her sorgu ve liste ucu **2000 ms**'nin altında olmalıdır.

### 5.1 Rapor sorguları (TC-N07.1 – 5)

`cd apps/api && npx vitest run test/kurulum/performans.test.ts` çıktısı (`[TC-N07 ölçümleri]`, 01.12.2026; tek ölçüm, PostgreSQL `EXPLAIN (ANALYZE)` yürütme süresi):

| Sorgu dosyası | Parametre kombinasyonu | En yüksek ölçüm | Eşik | Sonuç |
|---|---|---|---|---|
| `rapor-en-cok-talep-edilen-yetkinlikler.sql` | tüm sektörler: 1,4 ms; sektör 1: 0,9 ms | 1,4 ms | 2000 ms | Geçti |
| `sektor-beklentisi.sql` | 7 sektör: 0,3 – 0,9 ms | 0,9 ms | 2000 ms | Geçti |
| `ogrenci-sektor-karsilastirma.sql` | 5 öğrenci × 3 sektör (15 kombinasyon): 0,2 – 1,1 ms | 1,1 ms | 2000 ms | Geçti |
| `sektor-aktif-pozisyon-sayisi.sql` | 7 sektör: 0,0 – 0,1 ms | 0,1 ms | 2000 ms | Geçti |

Tam dosya bazlı ölçümler: 1,2 ms, 0,4 ms, 0,4 ms, 0,1 ms (sırasıyla yukarıdaki dosyalar). En yavaş ölçüm eşiğin yaklaşık %0,07'sidir. Süreler makineye ve yüke göre dalgalanır; belge sonuçları bir koşunun kaydıdır, garanti değildir.

### 5.2 Liste uç noktaları (TC-N07.50, Playwright)

JUnit kaydı (HTTP gidiş-dönüş, `limit=100`, seed verisi):

| Uç nokta | Süre | Eşik | Sonuç |
|---|---|---|---|
| `GET /api/v1/firmalar?limit=100` | 2 ms | 2000 ms | Geçti |
| `GET /api/v1/yetkinlikler?limit=100` | 2 ms | 2000 ms | Geçti |
| `GET /api/v1/stajlar?limit=100` | 5 ms | 2000 ms | Geçti |

## 6. Bulunan hatalar

**Bulunan hata yoktur.** Hiçbir test `Kaldı` veya `Kaldı (bilinen hata)` durumunda değildir; `HATA-TASLAK` işaretli test bulunmaz. Hata kaydı belgesi [04](04-hata-kayitlari.md) bu durumu ve bloklu testlerden doğan eksik özellik taslaklarını içerir.

### 6.1 İnceleme sürecinde test altyapısında yapılan iyileştirmeler

Ürün hatası değil, testlerin kendisinin sağlamlaştırılmasıdır:

| İyileştirme | Sonuç |
|---|---|
| TC-N10.3 yanlış-pozitif riski: çalışma zamanı atomiklik testi, `schema.sql`'den `BEGIN`/`COMMIT` silinse de geçerdi (örtük tek işlem). | `BEGIN;`/`COMMIT;` sınırını yorum ve dizeleri ayıklayarak kontrol eden **statik denetim** eklendi; denetimin kendisi de negatif örneklerle test edilir. CI'a ayrıca `psql` ile negatif atomiklik adımı eklendi. |
| Kapsam meta-testi ad kalıplarına dayanıyordu. | Katalog niteliklerine geçirildi: benzersiz indeksler `pg_index.indisunique` ile kalıp aranmadan bulunur; kısıtlar `pg_constraint` türüyle (`p, f, u, c, x`) okunur. |
| NOT NULL kapsamı elle tutulan listeye dayanıyordu. | TC-N04.704 (iki yönlü kapsam) ve TC-N04.705 (EXCLUDE yok) eklendi; denetim `sektor_talebi.durum` boşluğunu buldu → TC-N04.249. |
| Özet betiğinde gerekçesiz atlanan test sessiz kalabiliyordu. | `Bloklu:` gerekçesi olmayan `skipped` test artık `Atlandı (gerekçesiz)` sayılır ve `npm run test:ozet` hata koduyla çıkar. |
| E2E sunucusu kabuk komut zincirine bağlıydı (POSIX'e özgü). | `tests/e2e/scripts/sunucu-baslat.ts` ile hazırlık, derleme ve başlatma tek Node sürecinde, kabuktan bağımsız yapılır. |

## 7. Yeniden üretme komutları

Ön koşul: `docker compose up -d` (PostgreSQL 16 sağlıklı), `.env` hazır, `npm ci` tamamlanmış.

| Amaç | Komut |
|---|---|
| Tüm Vitest takımı + JUnit (`test-results/vitest-junit.xml`) | `npm run test:ci` |
| Yalnızca bütünlük / güvenlik / kurulum | `npm run test:butunluk` · `npm run test:guvenlik` · `npm run test:kurulum` |
| Performans ölçümlerini görmek | `cd apps/api && npx vitest run test/kurulum/performans.test.ts` |
| Uçtan uca (Playwright; API'yi kendisi derleyip başlatır) | `npm run test:e2e` |
| TC bazlı özet (`test-results/tc-sonuclari.md`) | `npm run test:ozet` |
| Lint, biçim, tip denetimi | `npm run lint` · `npm run format:check` · `npx tsc -p apps/api/tsconfig.json --noEmit` |

`npm run test:ozet`, `Kaldı` veya `Atlandı (gerekçesiz)` TC varsa ya da hiç test bulunamazsa 1 ile çıkar; `Bloklu` ve `Kaldı (bilinen hata)` çıkış kodunu bozmaz.

## 8. Sürekli entegrasyon

Dosya: `.github/workflows/ci.yml`. Her PR'da ve `main`'e itmede çalışır; aşağıdaki job adları dal korumasında zorunlu kontrol olarak tanımlanır.

| Job | İçerik |
|---|---|
| **Lint ve tip denetimi** | `npm run lint`, `npm run format:check`, API ve E2E için `tsc --noEmit` |
| **Test (PostgreSQL 16)** | PostgreSQL 16.16 servis konteyneri (digest ile sabit, ICU `tr-TR`); şema ve seed temiz kurulumu (`ON_ERROR_STOP=1`); **şema atomikliği negatif adımı** (çakışan tabloya karşı `schema.sql` başarısız olmalı ve `public.kullanici` kalmamalı); `npm run test:ci` |
| **E2E (Playwright)** | Ayrı PostgreSQL servisi; `npm run test:e2e` (tarayıcı indirilmez, yalnızca `request` fixture'lı API projeleri) |
| **Güvenlik** | `npm audit --omit=dev --audit-level=high` ve gitleaks (tam geçmiş taraması) |

Artifact'ler (saklama süresi 14 gün): `vitest-junit` (`test-results/vitest-junit.xml`), `playwright-report` (HTML rapor), `playwright-junit` (`tests/e2e/test-results/`). Bu artifact'ler `npm run test:ozet` için girdidir.

## 9. Bilinen sınırlar ve riskler

- **Kimlik doğrulama yok (#22):** rol ve sahiplik testleri bloklu; API yalnızca loopback'te başlar. Ayrıntı: [02](02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md).
- **Bloklu 26 TC:** bağımlı işlevler (#22, #12, #11, #10) ve eksik uç noktalar tamamlanınca etkinleştirilmelidir; bu TC'ler "geçti" sayılmaz.
- **Harf duyarlı benzersizlik:** firma, yetkinlik ve sektör adları büyük/küçük harfe duyarlıdır (bilinçli sözleşme kararı; TC-N04.319 davranış kaydı). Ayrıntı: [01](01-p2-13-butunluk-test-kayitlari.md).
- **NOT NULL ihlali API'de 500:** zod'un kaçırdığı boş alan kod hatası sayılır (sözleşme §5.4); bilinçli.
- **`npm audit`:** tek kritik bulgu `cross-spawn` (geliştirme bağımlılığı, yalnızca Windows, önceden mevcut); CI üretim bağımlılıklarını denetler.
- **Performans:** yalnızca seed hacminde ölçülür; yük/stres testi ve sızma testi kapsam dışıdır.
- **Manuel TC-N10.90** (temiz makinede kurulum ≤ 15 dk) bu otomatik sonuçlara dahil değildir.

## 10. Rapora konacak tablo ve şekil önerileri

1. Bölüm 2 katman tablosu ve Bölüm 3 TC özeti (tek tablo olarak).
2. Bölüm 5.1 performans tablosu (NFR-07 kanıtı).
3. Bölüm 4 bloklu TC tablosu (bağımlılık görünürlüğü).
4. Playwright HTML raporunun özet ekranı (`tests/e2e/playwright-report/index.html`): 81 geçti, 26 atlandı; ekran görüntüsü kişisel veri içermez (yalnızca sentetik test verisi).
