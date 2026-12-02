# 06 — Demo Doğrulama Senaryoları

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.0
**Hazırlayan:** Nilay Sezin Yalçın (Test/Kalite)
**Tarih:** 01.12.2026
**İlgili görev:** P2-19 — Ekip sunumu ve canlı demo senaryosu (#30, test tarafı)
**Doğrulama:** Senaryo 3, 4 ve 5'teki psql ve curl çıktıları 01.12.2026'da (commit `066862d` üzerindeki çalışma ağacı, Node.js 24.16.0, PostgreSQL 16.16) gerçekten çalıştırılarak alınmıştır. Playwright ve `test:ozet` beklenen değerleri 01.12.2026 tam koşu sonuçlarından (JUnit ve `tc-sonuclari.md`) aktarılmıştır; demo öncesi bu komutların bir kez prova edilmesi önerilir.

Her senaryo 1–2 dakikadır. Komutlar depo kök dizininden çalıştırılır; aksi belirtilmedikçe `docker compose up -d` ile PostgreSQL ayaktadır ve `.env` hazırdır.

## Ortak hazırlık (demo öncesi, bir kez)

```bash
docker compose ps                 # db servisi (healthy) görünmeli
npm ci                            # bağımlılıklar kuruluysa atlanabilir
npm run test:e2e                  # _e2e veri tabanını kurar, testleri koşar, raporu üretir (birkaç on saniye)
```

Beklenen son satırlar: `81 passed`, `26 skipped`. Demo sırasında canlı API gerekiyorsa ayrı bir terminalde:

```bash
npm run dev -w apps/api           # .env içindeki PORT üzerinde açılır (örnekte 3458)
export API=http://127.0.0.1:3458/api/v1   # PORT değerini kendi .env'inize göre yazın
```

---

## Senaryo 1 — Uçtan uca test paketi ve HTML raporu (NFR-10, FR-17, FR-21, FR-22)

**Amaç:** Tüm API işlevsel testlerinin tek komutla koştuğunu ve sonucun raporlandığını göstermek.
**Ön koşul:** Ortak hazırlık.

```bash
npm run test:e2e
npm run rapor -w tests/e2e        # HTML raporu tarayıcıda açar
```

**Beklenen:** Konsolda `81 passed (…)`, `26 skipped`; 0 failed. Raporda proje bazında `kapi` (20), `api` (61 geçti, 26 atlandı). Atlananlar `bloklu.spec.ts` içindeki `[B]` testleridir; her birinin `bloklu` açıklaması bağımlı issue'yu (#10, #11, #12, #22 veya "uç nokta yok") gösterir.
**Konuşma notu:** Atlanan testler gizlenmiş hata değildir; henüz uygulanmamış işlevin kapsamda tutulduğunu gösterir.

## Senaryo 2 — Tek TC ile akış: başvuru kabulü ve staj (FR-21)

**Amaç:** Bir izlenebilirlik kimliğinin tek komutla koşturulabildiğini göstermek.
**Ön koşul:** Ortak hazırlık.

```bash
cd tests/e2e && npx playwright test -g "TC-21.50" --project=api
```

**Beklenen:** `1 passed`. Test, bekleyen bir başvuruyu kabul eder; `POST /stajlar` 201 ve `Location` döner, staj `planlandi` olur, veri tabanında başvuru `kabul` durumuna geçer. İkinci denemeyi göstermek için `-g "TC-21.51"` (aynı başvuru → 409 `DURUM_CAKISMASI`).

## Senaryo 3 — Negatif bütünlük testi: geçersiz FK reddi (NFR-04)

**Amaç:** Kuralın yalnızca arayüzde değil, veri tabanında zorlandığını göstermek.
**Ön koşul:** Senaryo 1 çalıştırılmış olmalı (`_e2e` veri tabanı seed'li ve her koşuda yeniden kurulur; demo verisine dokunulmaz).

```bash
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d staj_yetkinlik_e2e'
```

psql içinde:

```sql
\set VERBOSITY verbose
BEGIN;
INSERT INTO ogrenci_yetkinlik (ogrenci_id, yetkinlik_id, seviye_id) VALUES (999999, 1, 1);
ROLLBACK;
BEGIN;
INSERT INTO ogrenci_yetkinlik (ogrenci_id, yetkinlik_id, seviye_id) VALUES (1, 1, 4);
ROLLBACK;
```

**Beklenen:**

```
ERROR:  23503: insert or update on table "ogrenci_yetkinlik" violates foreign key constraint "fk_ogrenci_yetkinlik_ogrenci"
DETAIL:  Key (ogrenci_id)=(999999) is not present in table "ogrenci".
...
ERROR:  23503: insert or update on table "ogrenci_yetkinlik" violates foreign key constraint "fk_ogrenci_yetkinlik_seviye"
DETAIL:  Key (seviye_id)=(4) is not present in table "seviye".
```

Her ihlal kısıt adıyla bildirilir; ikinci hata seviye ölçeği dışındaki değeri (4) gösterir. Otomatik karşılığı: `TC-N04.1xx` testleri (`npm run test:butunluk`). Boş zorunlu alan için aynı oturumda `INSERT INTO sektor (ad) VALUES (NULL);` → `23502 … null value in column "ad"` (TC-N04.2xx).

## Senaryo 4 — SQL enjeksiyon denemesinin reddi (NFR-02)

**Amaç:** Kullanıcı girdisinin SQL olarak yorumlanmadığını göstermek.
**Ön koşul:** `npm run dev -w apps/api` çalışıyor, `API` değişkeni tanımlı.

```bash
curl -s -G "$API/yetkinlikler" --data-urlencode "ara=' OR '1'='1"
curl -s -G "$API/yetkinlikler" --data-urlencode "kategori_id=1 OR 1=1"
curl -s -w "\n%{http_code}\n" "$API/firmalar/1%3BDROP%20TABLE%20firma"
curl -s "$API/yetkinlikler?limit=1"
```

**Beklenen:**

1. `{"veri":[],"sayfalama":{"limit":20,"offset":0,"toplam":0}}` — yük düz metin olarak aranır, hiçbir kayıt eşleşmez (`' OR '1'='1` tüm tabloyu döndürmez).
2. `{"hata":{"kod":"DOGRULAMA_HATASI",…,"alanlar":{"kategori_id":"Bu alan bir tam sayı olmalıdır"}}}`
3. `{"hata":{"kod":"GECERSIZ_ISTEK","mesaj":"Geçersiz kimlik değeri.","alanlar":{}}}` ve HTTP 400.
4. `"toplam":48` — tablo ve veri sağlam; hata yanıtlarında SQL metni, yığın izi veya tablo adı yoktur.

Otomatik karşılığı: TC-N02.10–N02.26 (Vitest) ve TC-N02.50–N02.51 (Playwright); statik analiz TC-N02.1–N02.4 kaynak kodda birleştirilmiş sorgu olmadığını doğrular.

## Senaryo 5 — İş kuralı: kullanımdaki yetkinlik silinemez (FR-14, NFR-06)

**Amaç:** Geçmişi/ilişkisi olan kaydın silinmediğini ve Türkçe, ayrıntılı hata verildiğini göstermek.
**Ön koşul:** Canlı API (Senaryo 4 ile aynı).

```bash
curl -s -X DELETE "$API/yetkinlikler/1"
```

**Beklenen:** `{"hata":{"kod":"KULLANIMDA","mesaj":"Bu yetkinlik kullanımda olduğu için silinemez (pozisyon: 7, öğrenci kaydı: 48).","alanlar":{}}}` (HTTP 409). Otomatik karşılığı: TC-14.52 ve veri tabanı katmanında TC-N06.9.

## Senaryo 6 — TC sonuç özeti (P2-16)

**Amaç:** Tüm testlerin kimlikli sonuçlarının tek yerde derlendiğini göstermek.
**Ön koşul:** `npm run test:ci` (Vitest JUnit) ve `npm run test:e2e` daha önce koşmuş olmalı; `test-results/vitest-junit.xml` ve `tests/e2e/test-results/junit.xml` mevcuttur. Özet yalnızca bu iki dosyadan okur, testleri yeniden koşturmaz.

```bash
npm run test:ozet
```

**Beklenen:** `TC özeti yazıldı: test-results/tc-sonuclari.md — 343 TC (Geçti 317, Kaldı 0, bilinen hata 0, Bloklu 26, gerekçesiz atlanan 0)`. Dosyada TC bazlı tablo bulunur (ör. `TC-21.50 | P | Geçti | 1 | playwright`; `TC-24.50 | B | Bloklu — #12`). Kaldı veya gerekçesiz atlama varsa komut hata koduyla çıkar.

## Senaryo 7 — İzlenebilirlik zinciri: FR → AC → TC → sonuç (P2-16)

**Amaç:** Bir gereksinimden teste ve sonuca izlenebilirliği göstermek.
**Ön koşul:** `docs/09-izlenebilirlik.md` açık.

1. Bölüm 2'de **FR-22** satırı: AC-18.1–18.6 → TC-22.1–22.4, TC-22.50–22.56 → **Geçti** → `butunluk/basvuru-staj.test.ts`, `e2e/staj.spec.ts`.
2. Aynı TC kimliğini `test-results/tc-sonuclari.md` içinde gösterin:

```bash
grep -E "^\| TC-22\.5[0-6] " test-results/tc-sonuclari.md
```

   **Beklenen:** yedi satır, hepsi `Geçti`.
3. Karşıt örnek: **FR-24** (boşluk analizi) satırı → TC-24.50 → **Bloklu — #12**; doğrulama:

```bash
grep -E "^\| TC-24\.50 " test-results/tc-sonuclari.md
```

   **Beklenen:** `| TC-24.50 | B | Bloklu — #12 | 1 | playwright |`.
4. Özet tablo (Bölüm 5): 31 zorunlu FR'nin tamamı ≥ 1 TC ile eşli; 4 Geçti, 16 Kısmi, 11 Bloklu.

## Senaryo 8 — Sürekli entegrasyon (regresyon)

**Amaç:** Her PR'da testlerin otomatik koştuğunu göstermek.
**Ön koşul:** GitHub deposunda ilgili PR veya `main` çalışması açık.

GitHub → Actions → son çalışma. **Beklenen:** Dört job: **Lint ve tip denetimi**, **Test (PostgreSQL 16)**, **E2E (Playwright)**, **Güvenlik**. Çalışmanın "Artifacts" bölümünde `vitest-junit`, `playwright-report` ve `playwright-junit` dosyaları indirilebilir. (Test dosyaları henüz commit edilmediği için bu senaryo, PR'lar birleştirildikten sonra gösterilebilir; o zamana kadar Senaryo 1 yerel karşılığıdır.)

---

## Önerilen sıra ve süre

| Sıra | Senaryo | Süre |
|---|---|---|
| 1 | Uçtan uca paket ve HTML rapor | 2 dk |
| 2 | Tek TC: başvuru kabulü ve staj | 1 dk |
| 3 | Geçersiz FK reddi (psql) | 2 dk |
| 4 | SQL enjeksiyon denemesi | 2 dk |
| 5 | Kullanımdaki yetkinlik silinemez | 1 dk |
| 6 | `npm run test:ozet` | 1 dk |
| 7 | İzlenebilirlik zinciri | 2 dk |
| 8 | CI job'ları | 1 dk |

Zaman kısıtlıysa 1, 3, 4 ve 7 yeterlidir.
