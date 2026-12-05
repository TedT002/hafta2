# 10 — SQL Sorguları, Şema Envanteri ve Kurulum Doğrulaması

| Alan | Değer |
|---|---|
| Proje | Staj ve Sektör Yetkinlik Haritası (Proje 2, Grup 2) |
| Belge sürümü | v1.2 |
| Hazırlayan | Leyla Kurt — Dokümantasyon ve Sunum |
| Tarih | 02.12.2026 (v1.1: 04.12.2026, v1.2: 05.12.2026) |
| İlgili görev | P2-17 — Şema, sorgu ve kurulum belgelerini tamamla (#28) |
| Bağlantılı kaynaklar | [`db/schema.sql`](../db/schema.sql) · [`db/seed.sql`](../db/seed.sql) · [`db/roller.sql`](../db/roller.sql) · [`db/queries/`](../db/queries/) · [ER Diyagramı](er-diyagrami.md) · [İlişkisel Şema](07-iliskisel-sema.md) · [Normalizasyon](08-normalizasyon.md) |

Bu belge; ER diyagramı, DDL şeması (`db/schema.sql`), örnek rapor/JOIN sorguları (`db/queries/` ve `apps/api`) ile temiz ortamda şema/seed kurulum adımlarını tek bir referans altında toplar.

**Sürüm notu (v1.1):** En az yetkili uygulama rolü `staj_app` (`db/roller.sql`, #62) Bölüm 1.4'e, kurulum adımlarına (Bölüm 4.1 ve 4.2) eklendi.

**Sürüm notu (v1.2):** `aktif_pozisyon` CTE kapsamı ve CI kurulum adımı açıklamaları kaynak dosya ve iş akışıyla uyumlu hale getirildi (değiştiren: Tarık Kılıç, 05.12.2026).

---

## 1. Veri Tabanı Şeması (DDL), ER ve Seed Özeti

### 1.1 ER ve DDL Tasarım İlkeleri

- **Hedef Sürüm ve Sıralama:** PostgreSQL 16 (`postgres:16.16-alpine`), Türkçe alfabetik sıralama için ICU `tr-TR` collation (`--locale-provider=icu --icu-locale=tr-TR --locale=C.UTF-8`). Türkçe/İngilizce karışık başlıklarda arama (`ILIKE`) hem varsayılan `tr-TR` hem de `"und-x-icu"` collation ile çalıştırılır.
- **Atomik Kurulum (NFR-05):** Hem `db/schema.sql` hem de `db/seed.sql` tek transaction (`BEGIN;` … `COMMIT;`) bloğu içinde çalışır ve `ON_ERROR_STOP=1` ile yürütülür. Herhangi bir adım hata verirse yarım şema veya yarım veri kalmaz.
- **Adlandırılmış Kısıtlar (NFR-04):** Hata mesajlarında ihlal edilen kuralın doğrudan okunabilmesi için tüm nesneler standart öneklerle adlandırılmıştır: `pk_<tablo>`, `fk_<tablo>_<hedef>`, `uq_<tablo>_<alan>`, `ck_<tablo>_<alan|kural>`, `ix_<tablo>_<alan>`, `trg_<tablo>_<kural>`, `fn_<kural>_...`.
- **ER Kaynakları:**
  - Tam ER diyagramı (Mermaid + öznitelikler): [docs/er-diyagrami.md](er-diyagrami.md)
  - Görsel çıktı: [docs/er/er-diyagrami.png](er/er-diyagrami.png)
  - dbdiagram.io kaynağı: [docs/er/er-diyagrami.dbml](er/er-diyagrami.dbml)

### 1.2 Doğrulanmış Şema Envanteri (`db/schema.sql`)

Aşağıdaki sayılar `apps/api/test/kurulum/temiz-kurulum.test.ts` (`TC-N10.1`) ve `apps/api/test/butunluk/kapsam-kaydi.ts` ile doğrulanmaktadır:

| Nesne Türü | Adet | Açıklama |
|---|---|---|
| Tablo (`public`) | **17** | 16 alan tablosu (`kullanici`, `koordinator`, `ogrenci`, `sektor`, `firma`, `yetkinlik_kategori`, `yetkinlik`, `seviye`, `onay_duzeyi`, `yetkinlik_talebi`, `sektor_talebi`, `pozisyon`, `pozisyon_yetkinlik`, `ogrenci_yetkinlik`, `basvuru`, `staj`) + 1 teknik oturum tablosu (`oturum`) |
| Birincil Anahtar (`pk_*`) | **17** | Her tabloda adlandırılmış tek PK (`pozisyon_yetkinlik` bileşik PK) |
| Yabancı Anahtar (`fk_*`) | **26** | Çoğunluğu `ON DELETE RESTRICT`; bağlantı ve geçici oturum tablolarında (`pozisyon_yetkinlik`, `ogrenci_yetkinlik`, `oturum`) `ON DELETE CASCADE` |
| UNIQUE Kısıtı (`uq_*`) | **15** | Tekil alan ve bileşik tekillik kuralları |
| Benzersiz İndeks (`uq_*`) | **3** | İfade indeksleri (`uq_kullanici_kullanici_adi`, `uq_kullanici_eposta`) ve kısmi indeks (`uq_basvuru_etkin` WHERE `durum IN ('beklemede', 'kabul')`) |
| Performans İndeksi (`ix_*`) | **7** | `ix_ogrenci_koordinator`, `ix_oturum_kullanici`, `ix_firma_sektor`, `ix_pozisyon_yetkinlik_yetkinlik`, `ix_ogrenci_yetkinlik_yetkinlik`, `ix_basvuru_ogrenci`, `ix_basvuru_pozisyon` |
| CHECK Kısıtı (`ck_*`) | **28** | Durum kümeleri, aralıklar, uzunluklar, karar alanı tutarlılığı ve oturum hash/süre kuralları |
| PL/pgSQL Fonksiyonu (`fn_*`) | **15** | İş kuralı trigger fonksiyonları (`SET search_path = public, pg_temp`) |
| Trigger (`trg_*`) | **17** | İK-04, İK-06, İK-11, İK-18, İK-22 (`DEFERRABLE INITIALLY DEFERRED`), İK-23, İK-28, İK-39, İK-45, İK-51, İK-52 |

### 1.3 Sentetik Demo Verisi (`db/seed.sql`)

- **Gizlilik (NFR-09):** Gerçek kişi verisi içermez; e-postalar RFC 2606 ayrılmış `.example` alan adını kullanır.
- **Hacim (NFR-07 / `TC-N10.2`):** En az **200** öğrenci, **50** pozisyon, **2000** öğrenci–yetkinlik kaydı, **5** koordinatör ve **7** sektör üretir.
- **Determinizm (`TC-N10.4`):** İki ayrı temiz kurulumda `ogrenci_yetkinlik`, `basvuru` ve `staj` tablolarının `md5` özeti birebir aynıdır.

### 1.4 Uygulama Veri Tabanı Rolü (`db/roller.sql`)

- **Ayrım:** Şema ve seed, sahibi olan `staj_admin` (süper kullanıcı) ile kurulur. API ise yalnızca `staj_app` rolüyle bağlanır (`DATABASE_URL`).
- **Yetkiler:** `staj_app` yalnızca uygulamanın gerçekten yazdığı tablolarda gereken satır işlemlerini (`SELECT/INSERT/UPDATE/DELETE`, `firma`, `pozisyon`, `basvuru`, `staj`, `ogrenci_yetkinlik` gibi tablolarda yalnızca uygulamanın yazdığı sütunlarda `UPDATE`; anahtar/FK sütunları, örn. `staj.basvuru_id`, `pozisyon.firma_id`, değiştirilemez) yapabilir. Tablo oluşturma/silme, `TRUNCATE` ve rol yönetimi yetkisi yoktur. Tablo bazında yetki matrisi `db/roller.sql` başlığındadır.
- **Parola:** Dosyada parola yoktur. `APP_DB_PASSWORD` ortam değişkeninden psql değişkeni olarak okunur. Betik idempotenttir: rol varsa aynı duruma getirilir (parola değiştirmek için de kullanılır).
- **Şema sayılarına etkisi yoktur:** Rol ve yetkiler Bölüm 1.2'deki tablo, kısıt, fonksiyon ve trigger sayılarını değiştirmez. Davranış `apps/api/test/integration/db-rolu.integration.test.ts` ile doğrulanır.

---

## 2. Hazır Rapor ve Sektör Karşılaştırma Sorguları (`db/queries/`)

`apps/api` başlangıçta `db/queries/` altındaki parametreli `.sql` dosyalarını doğrudan okuyup çalıştırır (`$1`, `$2` parametreleriyle, SQL metni birleştirilmeden — NFR-02).

### 2.1 Sorgu Envanteri ve Performans Ölçümleri

Performans ölçümleri [docs/test/05-test-sonuc-ozeti.md](test/05-test-sonuc-ozeti.md) Bölüm 5.1'deki `EXPLAIN (ANALYZE)` kayıtlarından (`NFR-07` eşiği: `2000 ms`) alınmıştır:

| Dosya | Amaç / Gereksinim | Parametreler | Birleştirilen Tablolar | En Yüksek Ölçüm |
|---|---|---|---|---|
| `rapor-en-cok-talep-edilen-yetkinlikler.sql` | En çok talep edilen yetkinlikler ve en sık minimum seviye (`FR-27`, `AC-23.3`, `İK-41`, `İK-42`) | `$1`: `sektor_id` (`SMALLINT` veya `NULL`) | `pozisyon`, `firma`, `kullanici`, `pozisyon_yetkinlik`, `yetkinlik`, `yetkinlik_kategori`, `seviye` | **1,4 ms** |
| `sektor-beklentisi.sql` | Sektördeki aktif pozisyonların en az %30'unda istenen yetkinlikler ve beklenen seviye (`İK-41`, `İK-42`, `İK-44`) | `$1`: `sektor_id` (`SMALLINT`) | `pozisyon`, `firma`, `kullanici`, `pozisyon_yetkinlik`, `yetkinlik`, `seviye` | **0,9 ms** |
| `ogrenci-sektor-karsilastirma.sql` | Öğrencinin sayılan yetkinliklerini sektör beklentisiyle karşılaştırma (`FR-30`, `İK-43`, `İK-47`) | `$1`: `ogrenci_id` (`INT`), `$2`: `sektor_id` (`SMALLINT`) | `pozisyon`, `firma`, `kullanici`, `pozisyon_yetkinlik`, `ogrenci_yetkinlik`, `yetkinlik`, `seviye`, `onay_duzeyi` | **1,1 ms** |
| `sektor-aktif-pozisyon-sayisi.sql` | Boş sonuçlarda "aktif pozisyon yok" ile "%30 eşiğini geçen yetkinlik yok" ayrımı (`AC-27.4`, `İK-44`) | `$1`: `sektor_id` (`SMALLINT`) | `pozisyon`, `firma`, `kullanici` | **0,1 ms** |

### 2.2 Uygulanan Kritik İş Kuralları

- **Aktif Pozisyon Kapsamı (`İK-41`, `İK-49`):** `aktif_pozisyon` CTE'si (`rapor-en-cok-talep-edilen-yetkinlikler.sql`, `sektor-beklentisi.sql`, `ogrenci-sektor-karsilastirma.sql`) ve `sektor-aktif-pozisyon-sayisi.sql` içindeki eşdeğer `WHERE` koşulu hem pozisyonun (`p.aktif_mi`) hem de firmanın kullanıcı hesabının (`k.aktif_mi`) aktif olmasını şart koşar.
- **Yuvarlamasız %30 Eşiği (`İK-41`):** `HAVING 10 * count(*) >= 3 * (SELECT pozisyon_sayisi FROM toplam)` tam sayı karşılaştırmasıyla ondalık yuvarlama hatası önlenir.
- **Eşitlikte Düşük Seviye (`İK-42`):** `mode()` yerine `ROW_NUMBER() OVER (PARTITION BY yetkinlik_id ORDER BY count(*) DESC, min_seviye_id ASC)` kullanılır.
- **Sayılan Yetkinlik Kuralı (`İK-43`, `İK-47`):** `ogrenci-sektor-karsilastirma.sql` içinde `DISTINCT ON (oy.yetkinlik_id)` ile en yüksek seviyeli sayılan kayıt seçilir; firmanın reddettiği kayıt (koordinatör onaylı olsa bile) elenir.

### 2.3 `psql` ile Örnek Çalıştırma

Sorgu dosyaları `$1`, `$2` konumsal parametreleri kullandığı ve `;` ile bittiği için, dosyayı olduğu gibi `PREPARE` gövdesi olarak verip `EXECUTE` ile çalıştırabilirsiniz (`stdin` yönlendirildiği için `docker compose exec` komutunda `-T` kullanılır):

```bash
# Öğrenci 1'in sektör 1 beklentisiyle karşılaştırması
{ printf 'PREPARE q (integer, smallint) AS\n'; cat db/queries/ogrenci-sektor-karsilastirma.sql; printf '\nEXECUTE q(1, 1);\n'; } \
  | docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'

# Tüm sektörlerde en çok talep edilen yetkinlikler ($1 = NULL)
{ printf 'PREPARE r (smallint) AS\n'; cat db/queries/rapor-en-cok-talep-edilen-yetkinlikler.sql; printf '\nEXECUTE r(NULL);\n'; } \
  | docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1'
```

---

## 3. Uygulama Katmanı Çoklu Tablo (JOIN) ve Filtreleme Sorguları

Eylem planındaki en az 3 çoklu tablo JOIN sorgusu ve 3 filtre senaryosu koşulunu karşılayan temel repository sorguları `apps/api/src/modules/` altındadır:

| # | Senaryo ve Kaynak Dosya | Birleştirilen Tablolar | Sabit Parametreli Filtreler ve Teknik Not |
|---|---|---|---|
| 1 | **Aktif Pozisyon Arama** ([`pozisyon.repository.ts`](../apps/api/src/modules/pozisyon/pozisyon.repository.ts)) | `pozisyon ⋈ firma ⋈ kullanici ⋈ sektor` + `LEFT JOIN LATERAL (pozisyon_yetkinlik ⋈ yetkinlik)` | `sektor_id`, `firma_id`, `calisma_sekli`, `pozisyon_turu`, `sehir`, `yetkinlik_id`, `seviye_id`, `ara` (`$n::tip IS NULL OR ...`); beklentiler `json_agg` ile N+1 olmadan tek sorguda döner. |
| 2 | **Koordinatör Öğrenci Filtreleme** ([`ogrenci.repository.ts`](../apps/api/src/modules/ogrenci/ogrenci.repository.ts)) | `sayilan` CTE + `ogrenci ⋈ kullanici ⋈ koordinator` + `LEFT JOIN LATERAL (sayilan ⋈ yetkinlik ⋈ seviye ⋈ onay_duzeyi)` | `koordinator_id` (oturumdan zorunlu kapsam), `ara`, `yetkinlik_id`, `min_seviye_id`, `min_onay_duzeyi_id`; `LIMIT 1` sayesinde öğrenci başına satır çoğalmaz. |
| 3 | **Staj Detay ve Listeleme** ([`staj.repository.ts`](../apps/api/src/modules/staj/staj.repository.ts)) | `staj ⋈ basvuru ⋈ ogrenci ⋈ pozisyon ⋈ firma` | `durum`, `firma_id`, `ogrenci_id` ve aynı sorguda rol kapsamı (`o.ogrenci_id = $4 OR p.firma_id = $5 OR o.koordinator_id = $6`); 3NF gereği tekrarlanan alan tutulmaz. |

Ayrıntılı API sözleşmeleri için: [docs/api/sorgu-ve-rapor-api.md](api/sorgu-ve-rapor-api.md) ve [docs/api/crud-api.md](api/crud-api.md).

---

## 4. Temiz Ortamda Kurulum ve Doğrulama Adımları

### 4.1 Docker Compose ile Tam Kurulum (Önerilen)

1. Ortam dosyasını oluşturun ve iki farklı güçlü şifre atayın. `POSTGRES_PASSWORD` şema/seed sahibi `staj_admin` içindir. `APP_DB_PASSWORD`, API'nin bağlandığı `staj_app` rolünün şifresidir ve `DATABASE_URL` satırındaki şifreyle aynı olmalıdır:

   ```bash
   cp .env.example .env
   openssl rand -hex 24
   ```

2. PostgreSQL 16 konteynerini başlatın; ilk boş açılışta sırasıyla `db/schema.sql`, `db/seed.sql` ve `db/roller.sh` (`staj_app` rolü) otomatik çalışır:

   ```bash
   docker compose up -d
   docker compose ps
   ```

   `STATUS` sütunu `(healthy)` olana kadar bekleyin. Sağlık kontrolü hem `pg_isready` yanıtını hem de `kullanici` tablosunda seed verisinin oluştuğunu doğrular.

3. Bağımlılıkları kurup API ve Web arayüzünü başlatın:

   ```bash
   npm ci
   npm run dev -w apps/api    # http://127.0.0.1:3000/api/v1
   npm run dev -w apps/web    # http://localhost:5173
   ```

4. Sağlık ucunu doğrulayın:

   ```bash
   curl -s http://127.0.0.1:3000/api/v1/health
   # Beklenen: {"durum":"ok","veritabani":"ok"}
   ```

5. Şema veya seed değiştiğinde temiz kurulumla sıfırlamak için:

   ```bash
   docker compose down -v && docker compose up -d
   ```

   `staj_app` rolünden önce oluşturulmuş bir volume'de rol yoktur. Volume'u silmeden rolü eklemek için README'deki "Mevcut bir veri tabanında" komutunu kullanın.

### 4.2 Doğrudan `psql` ile Temiz Veri Tabanı Kurulumu (CI Yöntemi)

`.github/workflows/ci.yml` içinde doğrulanan temiz kurulum adımları:

```bash
psql -d postgres -v ON_ERROR_STOP=1 -c \
  "CREATE DATABASE staj_yetkinlik TEMPLATE template0 ENCODING 'UTF8' LOCALE_PROVIDER icu ICU_LOCALE 'tr-TR' LOCALE 'C.UTF-8'"
psql -d staj_yetkinlik -v ON_ERROR_STOP=1 -f db/schema.sql
psql -d staj_yetkinlik -v ON_ERROR_STOP=1 -f db/seed.sql
psql -d staj_yetkinlik -v ON_ERROR_STOP=1 -c '\getenv app_sifre APP_DB_PASSWORD' -f db/roller.sql
```

CI aynı adımları tek kullanımlık `kurulum_dogrulama` veri tabanında çalıştırır ve sonunda veri tabanını siler. CI'daki fark: rol betiği `\getenv` yerine `-v app_sifre=<geçici şifre> -f db/roller.sql` ile, sabit bir geçici uygulama şifresiyle çalıştırılır. Yukarıdaki son komut için `APP_DB_PASSWORD` ortam değişkeninin tanımlı olması gerekir; tanımlı değilse betik rol oluşturmadan hata ile durur.

Kurulum sonrası hızlı doğrulama sorgusu:

```sql
SELECT
  (SELECT count(*)::int FROM pg_tables WHERE schemaname = 'public') AS tablo_sayisi,
  (SELECT count(*)::int FROM pg_trigger WHERE NOT tgisinternal)    AS trigger_sayisi,
  (SELECT count(*)::int FROM ogrenci)                              AS ogrenci_sayisi,
  (SELECT count(*)::int FROM pozisyon)                             AS pozisyon_sayisi,
  (SELECT count(*)::int FROM ogrenci_yetkinlik)                    AS ogrenci_yetkinlik_sayisi;
-- Beklenen: tablo_sayisi = 17, trigger_sayisi = 17, ogrenci >= 200, pozisyon >= 50, ogrenci_yetkinlik >= 2000
```

### 4.3 Otomatik Kurulum ve Atomiklik Doğrulaması

PostgreSQL çalışırken temiz kurulum, seed hacmi, determinizm ve atomiklik testleri tek komutla koşturulabilir:

```bash
npm run test:kurulum
```

Ayrıca CI (`.github/workflows/ci.yml`, **Test (PostgreSQL 16)** işi) her PR'da `schema.sql` üzerinde **negatif atomiklik** testi uygular: önceden `CREATE TABLE staj(x int)` bulunan boş bir veri tabanında `schema.sql` hata ile durmalı ve `public.kullanici` dahil hiçbir kısmi tablo kalmamalıdır.
