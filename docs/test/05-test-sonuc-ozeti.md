# 05 — Test Sonuç Özeti

| Alan | Değer |
|---|---|
| Belge sürümü | v1.1 |
| Hazırlayan | Nilay Sezin Yalçın (Test/Kalite) |
| Tarih | 05.12.2026 |
| Amaç | Teknik rapora (P2-18) girdi; sonuç şablonu SPEC 10.6 |
| Kaynak koşu | 05.12.2026, `main` (`603d098`) üzerine `fix/nihai-teslim-duzeltmeleri` dalı çalışma ağacı; yerel izole PostgreSQL 16 konteyneri |
| Kaynak dosyalar | `test-results/vitest-junit.xml`, `tests/e2e/test-results/junit.xml`, `test-results/tc-sonuclari.md` |

İlgili belgeler: [Test planı](00-test-plani.md) · [Bütünlük kayıtları](01-p2-13-butunluk-test-kayitlari.md) · [Güvenlik notu](02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md) · [Entegrasyon turu raporu](03-p2-15-entegrasyon-turu-raporu.md) · [Hata kayıtları](04-hata-kayitlari.md) · [İzlenebilirlik matrisi](../09-izlenebilirlik.md)

Bu belgedeki sayılar 05.12.2026 yerel koşusunun JUnit çıktılarından ve `npm run test:ozet` raporundan alınmıştır. Yerel PostgreSQL'de `staj_app` rolü kurulu olmadığından `db-rolu` testlerinin 27'si atlanmıştır; CI'da bu testler koşar ("CI ile doğrulanacak": 2023 Vitest testi, 2023 geçti; 111 Playwright testi, 104 geçti + 7 atlandı).

---

## 1. Ortam ve sürümler

| Bileşen | Değer |
|---|---|
| Koşu tarihi | 05.12.2026 |
| İşletim ortamı | Linux, yerel Docker (ağsız izole PostgreSQL konteyneri) |
| Çalışma zamanı | Node.js 24, npm workspaces |
| Veri tabanı | PostgreSQL 16.16 (Docker, ICU `tr-TR`) |
| Test araçları | Vitest 4.1.12, Supertest 7.3.2, Playwright Test 1.65.1 |
| Kalite araçları | TypeScript 5.9.3, ESLint, Prettier |
| Veri tabanları | `…_test` (Vitest), geçici `…_kurulum_test`/`…_seed_test`/`…_performans_test`, `…_e2e` (Playwright) |

## 2. Katman bazında sonuç

| Katman | Araç | Test | Geçti | Atlandı | Kaldı |
|---|---|---|---|---|---|
| Vitest (birim, DB bütünlük, güvenlik, kurulum, API entegrasyon) | Vitest, Supertest | 2023 | 1996 | 27 (yerel: `db-rolu`, `staj_app` rolü yok; CI'da koşar) | 0 |
| Uçtan uca (kapı + API) | Playwright | 111 | 104 | 7 (`test.fixme`, bloklu) | 0 |
| Web arayüzü | Vitest (`apps/web`) | 202 | 202 (CI sayısı) | 0 | 0 |

- Vitest (API): 67 dosya, **1996 geçti**, 27 atlandı (yerel), 0 kaldı; süre 202,7 sn. CI sayısı: 2023 geçti (CI ile doğrulanacak).
- Playwright: 111 test (`kapi` 20, `api` 91); **104 geçti**, 7 bloklu (`test.fixme`), 0 kaldı; tekrar deneme (retry) kapalı, tek işçi (worker). 01.12.2026'daki 81 geçti / 26 bloklu durumundan 23 test artmıştır (19 bloklu TC gerçek teste dönüştü, ek [N] testleri eklendi).
- Web testi (202) bu çalışmada yeniden koşulmadı; CI sayısı alınmıştır.
- Eski belgedeki "1154/1154" ve "1261" toplamları geçersizdir; yukarıdaki sayılar geçerlidir.

## 3. TC bazında özet

`npm run test:ozet` çıktısı (`test-results/tc-sonuclari.md`, yerel koşu):

| Sonuç | TC sayısı |
|---|---|
| İzlenen TC | **410** (Playwright kaynaklı 76) |
| Geçti | **394** yerel; **403** CI beklenen (CI ile doğrulanacak) |
| Kaldı | **0** |
| Kaldı (bilinen hata) | **0** |
| Bloklu | **7** |
| Atlandı (gerekçesiz) | yerel **9** (TC-22.60–22.68, `db-rolu`; `staj_app` rolü kurulu değil), CI'da **0** beklenir |

Bu TC'lere girmeyen 1324 Vitest testi, TC kimliksiz geliştirici testleridir. Playwright'ta 76 TC'nin 69'u Geçti, 7'si Bloklu'dur.

Manuel TC-N10.90 (temiz makinede kurulum süresi, NFR-10) otomatik sonuç kümesinde yoktur; manuel deneme sonucu ayrıca kayıt altına alınır.

## 4. Bloklu TC'ler (7) ve bağımlılıkları

Bloklu testler, ilgili uç nokta veya altyapı bulunmadığı için koşturulamayan senaryolardır; `test.fixme` ile izlenir, sonuç "Bloklu" kalır. Gerekçesiz atlanan Playwright testi yoktur. 01.12.2026'daki 26 bloklu TC'den 19'u (kimlik doğrulama, rol/kapsam, pozisyon, başvuru, filtre, rapor, öğrenci kaydı ve onay uçları) tamamlanmış işlevlere bağlı olduğundan gerçek teste dönüştürülmüştür.

| TC | Gereksinim | Güncel neden |
|---|---|---|
| TC-37.50 | FR-37 | Koordinatör hesabı oluşturma ucu yok (`POST /koordinatorler` tanımlı değil) |
| TC-34.50 | FR-34 | Öğrenci tam profil ucu yok (`GET /ogrenciler/:id` tanımlı değil) |
| TC-36.50 | FR-36 | Firmanın başvuran öğrenci profili ucu yok |
| TC-29.50 | FR-29 | Yetkinlik profil özeti ucu yok |
| TC-24.50 | FR-24 | Pozisyon boşluk analizi ucu yok |
| TC-28.50 | FR-28 | Koordinatör grup raporu ucu yok |
| TC-N11.50 | NFR-11 | Playwright `ui` projesi yok (web arayüzü yalnızca Vitest ile test ediliyor) |

Bu bloklar test hatası değil, bağımlı işlevin henüz bulunmayışıdır. Eksik özellik taslakları [04](04-hata-kayitlari.md) içindedir.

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

- **Kimlik doğrulama ve yetkilendirme uygulanmıştır** (oturum, CSRF, varsayılan red, IDOR); rol ve sahiplik testleri gerçek testlerdir. Üretim önkoşulları (TLS, en az yetkili DB rolü) kapsamı için bkz. [02](02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md).
- **Bloklu 7 TC:** eksik uç noktalar (koordinatör oluşturma, öğrenci tam profil, firma görünümü profil, profil özeti, boşluk analizi, grup raporu) ve Playwright `ui` projesi tamamlanınca etkinleştirilmelidir; bu TC'ler "geçti" sayılmaz.
- **Harf duyarlı benzersizlik:** firma, yetkinlik ve sektör adları büyük/küçük harfe duyarlıdır (bilinçli sözleşme kararı; TC-N04.319 davranış kaydı). Ayrıntı: [01](01-p2-13-butunluk-test-kayitlari.md).
- **NOT NULL ihlali API'de 500:** zod'un kaçırdığı boş alan kod hatası sayılır (sözleşme §5.4); bilinçli.
- **`npm audit`:** tek kritik bulgu `cross-spawn` (geliştirme bağımlılığı, yalnızca Windows, önceden mevcut); CI üretim bağımlılıklarını denetler.
- **Performans:** yalnızca seed hacminde ölçülür; yük/stres testi ve sızma testi kapsam dışıdır.
- **Manuel TC-N10.90** (temiz makinede kurulum ≤ 15 dk) bu otomatik sonuçlara dahil değildir.

## 10. Rapora konacak tablo ve şekil önerileri

1. Bölüm 2 katman tablosu ve Bölüm 3 TC özeti (tek tablo olarak).
2. Bölüm 5.1 performans tablosu (NFR-07 kanıtı).
3. Bölüm 4 bloklu TC tablosu (bağımlılık görünürlüğü).
4. Playwright HTML raporunun özet ekranı (`tests/e2e/playwright-report/index.html`): 104 geçti, 7 atlandı; ekran görüntüsü kişisel veri içermez (yalnızca sentetik test verisi).

## 11. Sürüm geçmişi

| Sürüm | Tarih | Yazar | Değişiklik |
|---|---|---|---|
| v1.0 | 01.12.2026 | Nilay Sezin Yalçın | İlk sürüm: 343 TC, 26 bloklu |
| v1.1 | 05.12.2026 | Tarık Kılıç | Güncel koşu sayıları (API 2023, e2e 111, 104 geçti + 7 bloklu); bloklu TC listesi 7'ye indi ve nedenleri güncellendi; eski 1154/1261 sayıları kaldırıldı |
