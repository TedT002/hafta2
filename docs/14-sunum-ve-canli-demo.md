# 14 — Ekip Sunumu ve Canlı Demo Senaryosu

| Alan | Değer |
|---|---|
| Proje | Staj ve Sektör Yetkinlik Haritası (Proje 2, Grup 2) |
| Belge sürümü | v1.2 |
| Derleyen | Leyla Kurt — Dokümantasyon ve Sunum |
| Sunum ekibi | Tahir Taş · Tarık Kılıç · Leyla Kurt · Nilay Sezin Yalçın |
| Tarih | 04.12.2026 (v1.1: 05.12.2026, v1.2: 08.12.2026) |
| İlgili görev | P2-19 — Ekip sunumu ve canlı demo senaryosu hazırla (#30) |
| Bağlantılı belge | [06 — Demo Doğrulama Senaryoları](test/06-demo-dogrulama-senaryolari.md) |

Bu belge, dönem sonu sunumunun slayt planını, ekip üyelerinin konuşma dağılımını ve canlı demo sırasında izlenecek uçtan uca CRUD, JOIN/rapor sorgusu, yetkilendirme ve bütünlük adımlarını içerir.

---

## 1. Sunum Yapısı ve Konuşmacı Dağılımı (12 Slayt, ~13 Dakika)

Her ekip üyesi kendi sorumluluk alanını ve teknik katkısını sunar:

| Slayt | Başlık | Konuşmacı | Süre | Temel İçerik |
|---|---|---|---|---|
| 1 | Kapak ve Problem Tanımı | Tahir Taş (Analist) | 1 dk | Proje amacı, öğrenci/koordinatör/firma sorunları, ortak sözlük ve 3 kademeli ölçek vizyonu |
| 2 | Paydaşlar, Personalar ve Gereksinimler | Tahir Taş (Analist) | 1 dk | PD-1–PD-3, 4 persona, 39 hikâye, 42 FR (`31 M`, `10 S`, `1 C`) ve 11 NFR |
| 3 | Kavramsal ER Modeli ve Normalizasyon | Tahir Taş (Analist) | 1,5 dk | `docs/er/er-diyagrami.png`, 1NF–3NF/BCNF ayrıştırması, `%30` sektör beklentisi (`İK-41`–`İK-44`) |
| 4 | Sistem Mimarisi ve Ham SQL Tercihi | Tarık Kılıç (Lider/Geliştirici) | 1 dk | React + Express 5 + `pg` + PostgreSQL 16; neden ORM yerine parametreli ham SQL |
| 5 | Veri Tabanı Şeması ve İş Kuralı Trigger'ları | Tarık Kılıç (Lider/Geliştirici) | 1,5 dk | 17 tablo, 26 FK, 28 CHECK, `uq_basvuru_etkin`, `İK-22` ertelenmiş constraint trigger |
| 6 | API Güvenliği, Oturum ve CI Disiplini | Tarık Kılıç (Lider/Geliştirici) | 1 dk | `HttpOnly` oturum, CSRF, varsayılan-red sahiplik denetimi, denetim izi, en az yetkili DB rolü |
| 7 | Web Arayüzü ve Rol Bazlı Gezinme | Leyla Kurt (Dokümantasyon/Sunum) | 1 dk | `apps/web` mimarisi, Öğrenci/Firma/Koordinatör sekme matrisi ve URL filtre durumu |
| 8 | Türkçe Doğrulama ve Hata Yönetimi | Leyla Kurt (Dokümantasyon/Sunum) | 1 dk | İstemci + Zod doğrulama eşitliği, `HataKutusu` / `AlanHatasi`, sağlık kontrolü ve satır içi onay |
| 9 | Kurulum, Kılavuz ve Teknik Rapor | Leyla Kurt (Dokümantasyon/Sunum) | 1 dk | Temiz kurulum (`docker compose` / `psql`), Kullanıcı Kılavuzu (`12`), Teknik Rapor (`13`) |
| 10 | Test Stratejisi ve Bütünlük Meta-Testleri | Nilay Sezin Yalçın (Test/Kalite) | 1 dk | 2053 API (Vitest) + 111 Playwright (104 geçti, 7 bloklu) + 212 Web (Vitest) testi; `pg_constraint`/`pg_trigger` katalog denetimi |
| 11 | Güvenli Sorgu, E2E ve Performans | Nilay Sezin Yalçın (Test/Kalite) | 1 dk | AST SQL enjeksiyon denetimi, `EXPLAIN (ANALYZE)` ölçümleri (`0,1–1,4 ms` << `2000 ms`) |
| 12 | İzlenebilirlik Matrisi ve Canlı Demoya Geçiş | Nilay Sezin Yalçın (Test/Kalite) | 1 dk | `US → FR → AC → TC` zinciri (`09-izlenebilirlik.md`) ve canlı demo akışına geçiş |

---

## 2. Canlı Demo Senaryo Akışı (~8 Dakika)

### 2.1 Demo Ön Hazırlığı

Demo öncesinde tek komutla PostgreSQL 16, API ve Web arayüzü ayağa kaldırılır:

```bash
docker compose up -d
docker compose ps                   # db servisi (healthy) olmalı
npm run dev -w apps/api             # http://127.0.0.1:3000/api/v1
npm run dev -w apps/web             # http://localhost:5173
```

Tüm demo hesapların şifresi: `StajDemo2026!`.

Notlar:

- Yerel API portu `.env.example` ile 3000'dir; Vite geliştirme sunucusu `/api` isteklerini `127.0.0.1:3000` adresine yönlendirir.
- Demo hesaplarla giriş için API `NODE_ENV=production` ile çalışmamalıdır. Production modunda demo hesap koruması ortak parola özetli hesapların girişini reddeder ve seed yüklüyse API başlamaz (`apps/api/src/server.ts`, `demoHesapKorumasi`).
- Başvuru ve yetkinlik onayı akışlarının arayüz ekranı yoktur; bunlar canlı demoda gösterilmez, yalnızca slaytta veya API çağrısıyla anlatılır.
- Demo veriyi değiştirir (Adım 3'te staj durumu ilerletilir; geçiş geri alınamaz). Prova yapıldıysa sunumdan önce veri tabanı seed'le yeniden kurulur: `docker compose down -v && docker compose up -d`, ardından `docker compose ps` ile `healthy` beklenir. Açık oturumlar da bu işlemle silinir; tarayıcıda yeniden giriş yapılır.
- Tarayıcı konsolunda girişten önce görülen tek `401` kaydı beklenen davranıştır: uygulama açılışta `GET /oturum/ben` ile mevcut oturumu sorar.

**Prova kaydı (08.12.2026, `main` `eace409`):** Adım 1–4 temiz kurulum (şema + seed) üzerinde Vite proxy'si üzerinden API ve tarayıcıyla baştan sona denendi; tüm adımlar beklenen çıktıyı verdi.

### 2.2 Adım 1 — Öğrenci Oturumu (`ogrenci001`, Süre: ~2 dk, Sunan: Leyla Kurt / Tahir Taş)

1. `http://localhost:5173` adresinde `ogrenci001` ile giriş yapılır.
2. **Pozisyonlar** sekmesinde sektör/çalışma şekli/yetkinlik filtresi uygulanır (arka planda çoklu tablo `JOIN` + `LATERAL json_agg` sorgusu çalışır); adres çubuğundaki URL sorgu parametrelerinin korunduğu gösterilir.
3. **Sektör Karşılaştırması** sekmesine geçilerek bir sektör seçilir:
   - Sektördeki aktif pozisyonların `>= %30` oranında beklediği yetkinliklerin listelendiği gösterilir (`İK-41`).
   - Firmanın reddettiği kayıt nedeniyle `Docker` satırının `Eksik` göründüğü (`İK-47`) açıklanır.

### 2.3 Adım 2 — Koordinatör Oturumu (`skaraca`, Süre: ~2 dk, Sunan: Tarık Kılıç / Leyla Kurt)

1. Çıkış yapılıp `skaraca` ile giriş yapılır (`Firmalar` ve `Öğrenci Filtresi` sekmelerinin açıldığı gösterilir).
2. **Yetkinlikler** sekmesinde canlı **CRUD**:
   - Yeni bir test yetkinliği oluşturulur (`POST /yetkinlikler`), adı güncellenir (`PATCH /yetkinlikler/:id`) ve silinir (`DELETE /yetkinlikler/:id`).
   - Ardından kullanımdaki bir yetkinlik silinmeye çalışılarak `409 KULLANIMDA` Türkçe hata mesajının gösterildiği doğrulanır.
3. **Öğrenci Filtresi** ve **Raporlar** (En Çok Talep Edilen Yetkinlikler) sekmelerinde canlı çoklu tablo filtreleme ve toplulaştırma çıktısı gösterilir.

### 2.4 Adım 3 — Firma Oturumu (`bulutyazilim`, Süre: ~1,5 dk, Sunan: Tarık Kılıç)

1. `bulutyazilim` ile giriş yapılır; **Firmalar** sekmesinin firma rolünde liste yerine yalnızca "Firmam" profil formunu gösterdiği vurgulanır. Firma kataloğu (ad, şehir, sektör) oturum açan her role açık bilgidir; asıl **nesne düzeyinde sahiplik** yazma işlemlerinde zorlanır: başka bir firmanın kaydını güncelleme veya pasifleştirme isteği API'de `404 "Firma bulunamadı"` ile reddedilir (isteğe bağlı gösterim; `API=http://127.0.0.1:3000/api/v1`):

   ```bash
   CSRF_F=$(curl -s -c /tmp/demo-firma.txt -H 'Content-Type: application/json' \
     -d '{"kullanici_adi":"bulutyazilim","sifre":"StajDemo2026!"}' "$API/oturum/giris" \
     | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).csrf_token))")
   curl -s -b /tmp/demo-firma.txt -X PATCH -H "X-CSRF-Token: $CSRF_F" -H 'Content-Type: application/json' \
     -d '{"sehir":"Ankara"}' -w "\n%{http_code}\n" "$API/firmalar/7"   # 404: firma 7 başka firmanın kaydı
   ```

   Aynı istek koordinatör oturumuyla (`skaraca`) yapılırsa başarılı olur; koordinatör tüm firmalarda yetkilidir.
2. **Stajlar** sekmesinde firmanın pozisyonuna ait `planlandi` durumundaki bir staj `devam_ediyor` durumuna geçirilir (`PATCH /stajlar/:id`). Geri yönlü geçiş (`devam_ediyor → planlandi`) `409 DURUM_CAKISMASI` ile reddedilir; silme düğmesinin bulunmadığı ve API'de silmenin `405` döndüğü (`FR-22`) vurgulanır.

### 2.5 Adım 4 — Veri Tabanı, SQL ve Güvenlik Doğrulaması (Süre: ~2,5 dk, Sunan: Nilay Sezin Yalçın)

[06 — Demo Doğrulama Senaryoları](test/06-demo-dogrulama-senaryolari.md) belgesindeki canlı komutlar gösterilir; `PREPARE / EXECUTE` örnekleri için [10 — SQL Sorguları ve Kurulum Doğrulaması](10-sql-sorgulari-ve-kurulum-dogrulama.md) Bölüm 2.3 kullanılır:
1. **Canlı Rapor Sorgusu (`psql`):** `PREPARE / EXECUTE` ile (Bölüm 2.3 komutları) `db/queries/ogrenci-sektor-karsilastirma.sql` doğrudan veri tabanında çalıştırılır.
2. **Negatif Bütünlük Testi (`NFR-04`):** `psql` içinde `BEGIN; INSERT INTO ogrenci_yetkinlik ... VALUES (999999, 1, 1); ROLLBACK;` ile `23503` (`fk_ogrenci_yetkinlik_ogrenci`) kısıt adının doğrudan hata mesajında göründüğü kanıtlanır.
3. **SQL Enjeksiyon Koruması (`NFR-02`):** Oturum açılarak (giriş yapıp çerez ve CSRF belirteci alınarak) `curl` ile `' OR '1'='1` ve `1;DROP TABLE firma` isteklerinin sırasıyla boş sonuç / `400 GECERSIZ_ISTEK` ile reddedildiği ve tablonun korunduğu gösterilir.
4. **Otomatik Test Özeti:** `npm run test:ozet` veya Playwright HTML raporuyla `FR → AC → TC` izlenebilirliği özetlenir.

---

## 3. Sözlü Soru–Cevap Hazırlık Notları

| Olası Soru | Kısa Teknik Yanıt |
|---|---|
| Neden ORM (Prisma/TypeORM) yerine ham SQL kullandınız? | Çoklu tablo `LATERAL` + `json_agg` sorgularının ve `DEFERRABLE INITIALLY DEFERRED` trigger / `CHECK` kurallarının açıkça görülebilmesi, `EXPLAIN (ANALYZE)` ile doğrudan ölçülebilmesi için (`NFR-02`). |
| Başvuru kabulü ile staj kaydı arasındaki tutarlılık nasıl korunuyor? | Uygulama iki `UPDATE/INSERT` komutunu tek transaction'da çalıştırır; ayrıca `trg_basvuru_ik22_kabul_staj` ertelenmiş constraint trigger'ı `COMMIT` anında stajı olmayan `kabul` başvurusunu geri alır (`İK-22`). |
| Öğrencinin sektör karşılaştırmasında firma reddi ne yapar? | `İK-47` gereği firmanın reddettiği kayıt, koordinatör onaylı olsa bile sayılmaz; `ogrenci-sektor-karsilastirma.sql` bu satırı `WHERE` ile eler. |
| Yetkilendirme yalnızca arayüzde sekme gizleyerek mi yapılıyor? | Hayır (`NFR-03`). Arayüz yalnızca yönlendirir; asıl zorlama API'de `yetki-zorunlu.ts` ve repository katmanındaki sahiplik `WHERE` koşullarıyla yapılır. |
| Eski bir staj sonlandığında aynı öğrenci aynı pozisyona yeniden başvurabilir mi? | Evet (`İK-51`, `İK-19`). Staj `tamamlandi`/`iptal` olunca başvuru trigger ile `kapandi` durumuna geçer; kısmi indeks `uq_basvuru_etkin` yalnızca `beklemede` ve `kabul` kayıtlarını tekilleştirir. |
| Testlerin şemadaki her kısıtı kapsadığından nasıl emin oluyorsunuz? | `apps/api/test/butunluk/kapsam.test.ts` meta-testi PostgreSQL `pg_constraint` ve `pg_trigger` kataloglarını okuyup `kapsam-kaydi.ts` ile karşılaştırır; yeni eklenen kısıtın testi unutulursa CI kırılır. |
