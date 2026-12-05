# 06 — Demo Doğrulama Senaryoları

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.1
**Hazırlayan:** Nilay Sezin Yalçın (Test/Kalite)
**Tarih:** 05.12.2026
**İlgili görev:** P2-19 — Ekip sunumu ve canlı demo senaryosu (#30, test tarafı)
**Doğrulama:** Senaryo 3, 4 ve 5'teki psql ve curl çıktıları 05.12.2026'da `main` (`603d098`) üzerine `fix/nihai-teslim-duzeltmeleri` dalının çalışma ağacıyla (Node.js 24, PostgreSQL 16, yerel izole konteyner) gerçekten çalıştırılarak alınmıştır; Senaryo 4 ve 5 oturumlu (çerez + CSRF) komutlarla denenmiştir. Playwright ve `test:ozet` sayıları aynı koşudandır (e2e: 104 geçti, 7 atlandı; API: 1996 geçti, 27 atlandı). Demo öncesi komutların bir kez prova edilmesi önerilir.

Her senaryo 1–2 dakikadır. Komutlar depo kök dizininden çalıştırılır; aksi belirtilmedikçe `docker compose up -d` ile PostgreSQL ayaktadır ve `.env` hazırdır.

## Ortak hazırlık (demo öncesi, bir kez)

```bash
docker compose ps                 # db servisi (healthy) görünmeli
npm ci                            # bağımlılıklar kuruluysa atlanabilir
npm run test:e2e                  # _e2e veri tabanını kurar, testleri koşar, raporu üretir (birkaç on saniye)
```

Beklenen son satırlar: `104 passed`, `7 skipped`. Demo sırasında canlı API gerekiyorsa ayrı bir terminalde (**`NODE_ENV=production` OLMAMALIDIR**: üretim modunda demo hesaplar reddedilir ve API başlamaz; `.env.example` varsayılanı `development`'tır):

```bash
npm run dev -w apps/api           # .env içindeki PORT üzerinde açılır (.env.example: PORT=3000)
export API=http://127.0.0.1:3000/api/v1   # PORT değerini kendi .env'inize göre yazın
```

---

## Senaryo 1 — Uçtan uca test paketi ve HTML raporu (NFR-10, FR-17, FR-21, FR-22)

**Amaç:** Tüm API işlevsel testlerinin tek komutla koştuğunu ve sonucun raporlandığını göstermek.
**Ön koşul:** Ortak hazırlık.

```bash
npm run test:e2e
npm run rapor -w tests/e2e        # HTML raporu tarayıcıda açar
```

**Beklenen:** Konsolda `104 passed (…)`, `7 skipped`; 0 failed. Raporda proje bazında `kapi` (20), `api` (84 geçti, 7 atlandı). Atlananlar `bloklu.spec.ts` içindeki yedi `[B]` testidir; her birinin `bloklu` açıklaması eksik uç noktayı veya altyapıyı ("uç nokta yok (...)") gösterir.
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
**Ön koşul:** `npm run dev -w apps/api` çalışıyor (`NODE_ENV=development`), `API` değişkeni tanımlı. Korumalı uçlar oturum ister: aşağıdaki giriş adımı çerezi `/tmp/demo-cerez.txt` dosyasına yazar. Oturumsuz istek `401 KIMLIK_DOGRULANMADI` alır.

```bash
# Giriş: çerez dosyaya yazılır, CSRF token'ı değişkene alınır (yazma isteklerinde X-CSRF-Token başlığı gerekir)
CSRF=$(curl -s -c /tmp/demo-cerez.txt -H 'Content-Type: application/json' \
  -d '{"kullanici_adi":"skaraca","sifre":"StajDemo2026!"}' "$API/oturum/giris" \
  | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).csrf_token))")

curl -s -b /tmp/demo-cerez.txt -G "$API/yetkinlikler" --data-urlencode "ara=' OR '1'='1"
curl -s -b /tmp/demo-cerez.txt -G "$API/yetkinlikler" --data-urlencode "kategori_id=1 OR 1=1"
curl -s -b /tmp/demo-cerez.txt -w "\n%{http_code}\n" "$API/firmalar/1%3BDROP%20TABLE%20firma"
curl -s -b /tmp/demo-cerez.txt "$API/yetkinlikler?limit=1"
```

(`jq` kuruluysa token `jq -r .csrf_token` ile de alınabilir.) Bu senaryoda yalnızca GET istekleri vardır; `X-CSRF-Token` başlığı yazma isteklerinde (Senaryo 5) kullanılır.

**Beklenen:**

1. `{"veri":[],"sayfalama":{"limit":20,"offset":0,"toplam":0}}` — yük düz metin olarak aranır, hiçbir kayıt eşleşmez (`' OR '1'='1` tüm tabloyu döndürmez).
2. `{"hata":{"kod":"DOGRULAMA_HATASI",…,"alanlar":{"kategori_id":"Bu alan bir tam sayı olmalıdır"}}}`
3. `{"hata":{"kod":"GECERSIZ_ISTEK","mesaj":"Geçersiz kimlik değeri.","alanlar":{}}}` ve HTTP 400.
4. `"toplam":48` — tablo ve veri sağlam; hata yanıtlarında SQL metni, yığın izi veya tablo adı yoktur.

Otomatik karşılığı: TC-N02.10–N02.26 (Vitest) ve TC-N02.50–N02.51 (Playwright); statik analiz TC-N02.1–N02.4 kaynak kodda birleştirilmiş sorgu olmadığını doğrular.

## Senaryo 5 — İş kuralı: kullanımdaki yetkinlik silinemez (FR-14, NFR-06)

**Amaç:** Geçmişi/ilişkisi olan kaydın silinmediğini ve Türkçe, ayrıntılı hata verildiğini göstermek.
**Ön koşul:** Canlı API ve Senaryo 4'teki giriş (`/tmp/demo-cerez.txt` ve `$CSRF`). Yetkinlik silme yalnızca **koordinatör** rolüne açıktır (`KOORDINATOR`); öğrenci hesabıyla aynı istek `403 YETKISIZ` alır.

```bash
curl -s -b /tmp/demo-cerez.txt -X DELETE -H "X-CSRF-Token: $CSRF" -w "\n%{http_code}\n" "$API/yetkinlikler/1"
```

**Beklenen:** `{"hata":{"kod":"KULLANIMDA","mesaj":"Bu yetkinlik kullanımda olduğu için silinemez (pozisyon: 7, öğrenci kaydı: 48).","alanlar":{}}}` ve HTTP 409. Otomatik karşılığı: TC-14.52 ve veri tabanı katmanında TC-N06.9. İsteğe bağlı karşıt gösterim: `ogrenci001` ile giriş yapılıp aynı DELETE gönderilirse `{"hata":{"kod":"YETKISIZ",…}}` ve HTTP 403 döner (rol denetimi, TC-N03.50).

## Senaryo 6 — TC sonuç özeti (P2-16)

**Amaç:** Tüm testlerin kimlikli sonuçlarının tek yerde derlendiğini göstermek.
**Ön koşul:** `npm run test:ci` (Vitest JUnit) ve `npm run test:e2e` daha önce koşmuş olmalı; `test-results/vitest-junit.xml` ve `tests/e2e/test-results/junit.xml` mevcuttur. Özet yalnızca bu iki dosyadan okur, testleri yeniden koşturmaz.

```bash
npm run test:ozet
```

**Beklenen:** `TC özeti yazıldı: test-results/tc-sonuclari.md — 410 TC (Geçti 403, Kaldı 0, bilinen hata 0, Bloklu 7, gerekçesiz atlanan 0)` (CI sayısı; PostgreSQL'de `staj_app` rolü kurulu değilse `db-rolu` testleri atlanır ve yerelde 9 TC `gerekçesiz atlanan` görünür: TC-22.60–22.68). Dosyada TC bazlı tablo bulunur (ör. `TC-21.50 | P | Geçti | 1 | playwright`; `TC-24.50 | B | Bloklu — uç nokta yok (pozisyon boşluk analizi ucu yok)`). Kaldı veya gerekçesiz atlama varsa komut hata koduyla çıkar.

## Senaryo 7 — İzlenebilirlik zinciri: FR → AC → TC → sonuç (P2-16)

**Amaç:** Bir gereksinimden teste ve sonuca izlenebilirliği göstermek.
**Ön koşul:** `docs/09-izlenebilirlik.md` açık.

1. Bölüm 2'de **FR-22** satırı: AC-18.1–18.6 → TC-22.1–22.4, TC-22.50–22.56 → **Geçti** → `butunluk/basvuru-staj.test.ts`, `e2e/staj.spec.ts`.
2. Aynı TC kimliğini `test-results/tc-sonuclari.md` içinde gösterin:

```bash
grep -E "^\| TC-22\.5[0-6] " test-results/tc-sonuclari.md
```

   **Beklenen:** yedi satır, hepsi `Geçti`.
3. Karşıt örnek: **FR-24** (boşluk analizi) satırı → TC-24.50 → **Bloklu — uç nokta yok**; doğrulama:

```bash
grep -E "^\| TC-24\.50 " test-results/tc-sonuclari.md
```

   **Beklenen:** `| TC-24.50 | B | Bloklu — uç nokta yok (pozisyon boşluk analizi ucu yok) | 1 | playwright |`.
4. Özet tablo (Bölüm 5): 31 zorunlu FR'nin tamamı ≥ 1 TC ile eşli; 23 Geçti, 3 Kısmi, 5 Bloklu.

## Senaryo 8 — Sürekli entegrasyon (regresyon)

**Amaç:** Her PR'da testlerin otomatik koştuğunu göstermek.
**Ön koşul:** GitHub deposunda ilgili PR veya `main` çalışması açık.

GitHub → Actions → son çalışma. **Beklenen:** Dört job: **Lint ve tip denetimi**, **Test (PostgreSQL 16)**, **E2E (Playwright)**, **Güvenlik**. Çalışmanın "Artifacts" bölümünde `vitest-junit`, `playwright-report` ve `playwright-junit` dosyaları indirilebilir. (Testler `main` üzerinde bulunur; CI, her PR'da aynı komutları koşar. Senaryo 1 bunun yerel karşılığıdır.)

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
