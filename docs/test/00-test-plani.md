# 00 — Test Planı

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.1
**Hazırlayan:** Nilay Sezin Yalçın (Test/Kalite)
**Tarih:** 01.12.2026
**İlgili görevler:** P2-13 (#13), P2-14 (#14), P2-15 (#15, test tarafı), P2-16 (#27)

| Sürüm | Tarih | Değişiklik | Hazırlayan |
|---|---|---|---|
| v1.0 | 01.12.2026 | İlk sürüm: Hafta 3–4 test kapsamı, yaklaşım, ortam, ölçütler, hata süreci, takvim | Nilay Sezin Yalçın |
| v1.1 | 01.12.2026 | Gerçek koşu sonuçlarına göre hizalama: E2E sunucu başlatıcısı, CI negatif atomiklik adımı, gerekçesiz atlanan testin hata sayılması, TC sayıları (planlanan 335 → gerçekleşen 343), NOT NULL kapsam meta-testi | Nilay Sezin Yalçın |
| v1.2 | 05.12.2026 | Güncel durum notu eklendi (aşağıda); plan metni 01.12.2026 durumunu yansıtır | Tarık Kılıç |

> Bu plan IEEE 829 ve ISO/IEC/IEEE 29119-3 test belgelendirme yapısından esinlenen sade bir yapı izler. Test senaryolarının ayrıntılı kataloğu (kimlik, ön koşul, adım, beklenen sonuç) uygulama sözleşmesinde tutulur; sonuçlar Bölüm 13'teki belgelere gerçek koşulardan aktarılır.


> **Güncel durum (05.12.2026):** Kimlik doğrulama, rol yetkilendirmesi, öğrenci, pozisyon, başvuru, filtre ve rapor uçları sonradan tamamlanmıştır; bu planda "Bloklu" yazan bu alanların testleri artık gerçek testtir. Güncel bloklu TC sayısı 7'dir (bkz. [05](05-test-sonuc-ozeti.md), [09](../09-izlenebilirlik.md)). Aşağıdaki kapsam dışı/bloklu ifadeleri tarihsel plandır.
---

## 1. Amaç

Bu planın amacı, Hafta 3 ve Hafta 4 boyunca yürütülecek test faaliyetlerinin kapsamını, yaklaşımını, ortamını, giriş/çıkış ölçütlerini ve hata yönetimi sürecini tanımlamaktır. Plan, ders eylem planında Test/Kalite rolüne verilen "test planı, veri bütünlüğü, negatif testler" sorumluluğunu ve dönem sonu teslim listesindeki "FR–TC izlenebilirliği, pozitif/negatif testler, hata sonuçları" maddesini karşılar.

Ölçülebilir hedefler:

| Görev | Tamamlanma ölçütü (eylem planı) | Bu planda karşılığı |
|---|---|---|
| P2-13 | Geçersiz FK, boş zorunlu alan ve tekrar veri kontrol edilmiş | Şemadaki her FK, NOT NULL zorunlu alan, UNIQUE/PK ve CHECK kısıtı ile her iş kuralı trigger'ı için en az bir negatif ve bir pozitif test; kısıt kapsamını veri tabanı kataloğundan doğrulayan meta-test |
| P2-14 | Kullanıcı verisi SQL metnine doğrudan birleştirilmiyor; gerçek kişi verisi kullanılmıyor | Kaynak kodda statik sorgu analizi, API'ye karşı SQL enjeksiyonu denemeleri, parola saklama ve veri minimizasyonu denetimleri; "parametreli sorgu ve veri minimizasyonu notu" |
| P2-15 | En az 5 işlevsel test çalıştırılmış; kritik hatalar kapatılmış | Çalışan API'ye karşı uçtan uca işlevsel senaryolar (40'ın üzerinde); bulunan hataların issue kaydı ve kapanış takibi |
| P2-16 | Her zorunlu FR en az bir test ile eşleştirilmiş | 31 zorunlu (M) FR'nin tamamı için FR–AC–TC–sonuç matrisi |

## 2. Kapsam

### 2.1 Dahil

- **Veri tabanı bütünlüğü:** `db/schema.sql`'deki 16 tablonun birincil anahtarları, yabancı anahtarları, NOT NULL alanları, benzersizlik kısıtları ve büyük/küçük harf duyarsız benzersiz indeksleri, kısmi benzersiz indeks (`uq_basvuru_etkin`), CHECK kısıtları, iş kuralı trigger'ları (İK-04, İK-06, İK-11, İK-18, İK-22, İK-23, İK-28, İK-37, İK-39, İK-51, İK-52), silme davranışları (RESTRICT/CASCADE) ve pasifleştirme ilkesi (NFR-04, NFR-05, NFR-06).
- **Rapor sorguları:** `db/queries/` altındaki dört sorgunun (en çok talep edilen yetkinlikler, sektör beklentisi, öğrenci–sektör karşılaştırması, sektör aktif pozisyon sayısı) kabul kriterlerine göre doğruluğu (FR-27, FR-30, İK-41 – İK-44).
- **REST API (sözleşme v1.3):** firma, sektör, yetkinlik/kategori, staj ve sağlık uç noktalarının uçtan uca işlevsel davranışı, durum kodu politikası, hata yanıtı biçimi ve gizliliği.
- **Güvenlik:** parametreli sorgu kullanımı (NFR-02), parola saklama (NFR-01), veri minimizasyonu ve sentetik veri (NFR-09), trigger fonksiyonlarının arama yolu sabitlemesi.
- **Kurulum:** `schema.sql` ve `seed.sql`'in boş bir PostgreSQL 16 veri tabanına hatasız ve atomik yüklenmesi, seed'in belirlenimci (deterministik) olması (NFR-10).
- **Performans:** seed veri hacminde rapor sorgularının ve liste uç noktalarının 2 saniye sınırı (NFR-07).
- **Regresyon:** tüm testlerin sürekli entegrasyonda (CI) her PR'da koşması.

### 2.2 Hariç (gerekçesiyle)

| Konu | Gerekçe | Ele alınış |
|---|---|---|
| Giriş/çıkış, rol yetkilendirmesi, 401/403 (FR-01, FR-02, FR-03, FR-37, NFR-03) | Kimlik doğrulama henüz yok (#22) | Test senaryoları tanımlanır, "Bloklu — #22" olarak işaretlenir; veri tabanında doğrulanabilen kısmı (İK-28 rol–profil uyumu) bugünden test edilir |
| Web arayüzü testleri (NFR-11, ekran kabul kriterleri) | Web arayüzü henüz yok (#10) | Uçtan uca test yapısı arayüz eklendiğinde aynı altyapıda genişletilecek şekilde kurulur |
| Pozisyon, başvuru, öğrenci, koordinatör, talep uç noktaları | API'de henüz yok (ayrı görevler) | İlgili iş kuralları veri tabanı katmanında test edilir; API katmanı "Bloklu" |
| Boşluk analizi, grup raporu, profil özeti, filtreleme ekranları (FR-24, FR-25, FR-26, FR-28, FR-29) | P2-11 (#11) ve P2-12 (#12) açık | "Bloklu" olarak matriste yer alır |
| Uygulama kodunun düzeltilmesi | Test rolü davranışı doğrular | Bulunan hatalar issue olarak raporlanır, düzeltmeyi geliştirici yapar |
| Yük/stres testi, sızma testi | Ders kapsamı dışında | NFR-07 yalnızca seed hacminde ölçülür |

## 3. Referans belgeler

| Belge | Konum |
|---|---|
| 4 Haftalık SDLC Eylem Planı | `docs/ders/eylem-plani.md` |
| Değerlendirme, Teslim ve Akran Formları | `docs/ders/degerlendirme-ve-formlar.md` |
| Kullanıcı hikâyeleri ve kabul kriterleri (AC-xx.y) | `docs/03-kullanici-hikayeleri.md` |
| Fonksiyonel ve fonksiyonel olmayan gereksinimler (42 FR, 11 NFR) | `docs/05-gereksinimler.md` |
| Veri sözlüğü (İK-xx iş kuralları) | `docs/06-veri-sozlugu.md` |
| İlişkisel şema | `docs/07-iliskisel-sema.md`, `db/schema.sql` |
| Örnek veri | `db/seed.sql` |
| Rapor sorguları | `db/queries/*.sql` |
| CRUD API sözleşmesi v1.3 | `docs/api/crud-api.md` |
| Sürekli entegrasyon | `.github/workflows/ci.yml` |

Çelişki durumunda öncelik sırası: `db/schema.sql` > API sözleşmesi > veri sözlüğü > gereksinim belgeleri.

## 4. Test yaklaşımı ve seviyeleri

Testler, davranışın gerçekten zorlandığı en alt katmanda yazılır: bir kural veri tabanında zorlanıyorsa doğrudan SQL ile, API'de zorlanıyorsa HTTP ile test edilir. Mock (taklit) veri tabanı kullanılmaz; tüm testler gerçek PostgreSQL 16'ya karşı koşar.

| Seviye | Ne doğrular | Araç | Konum |
|---|---|---|---|
| 1. Veri tabanı bütünlüğü (P2-13) | Kısıtlar, trigger'lar, silme davranışları, transaction atomikliği | Vitest + node-postgres, doğrudan parametreli SQL | `apps/api/test/butunluk/` |
| 2. Sorgu doğruluğu | `db/queries/*.sql` sonuçlarının kabul kriterleriyle uyumu | Vitest, sorgu dosyası değiştirilmeden çalıştırılır | `apps/api/test/butunluk/rapor-sorgulari.test.ts` |
| 3. Güvenlik (P2-14) | Parametreli sorgu, enjeksiyon dayanımı, parola, veri minimizasyonu | Vitest + Supertest + TypeScript sözdizimi ağacı analizi | `apps/api/test/guvenlik/` |
| 4. Uçtan uca işlevsel (P2-15) | Derlenmiş API'nin ayrı süreç olarak, gerçek HTTP üzerinden iş akışları ve hata akışları | Playwright Test (`request` fixture) | `tests/e2e/` |
| 5. Temiz kurulum ve performans | schema + seed kurulumu, atomiklik, belirlenimcilik, 2 s sınırı | Vitest (geçici veri tabanı) + CI'daki psql adımı | `apps/api/test/kurulum/` |
| 6. Regresyon (CI) | Her PR'da tüm seviyeler | GitHub Actions: "Lint ve tip denetimi", "Test (PostgreSQL 16)", "E2E (Playwright)", "Güvenlik" | `.github/workflows/ci.yml` |

Geliştiricinin mevcut birim ve entegrasyon testleri (sözleşme Bölüm 8) korunur ve izlenebilirlik matrisinde ek kanıt olarak anılır; bu plan onları değiştirmez.

**Uygulamada değişen ayrıntılar (v1.1):**

- **E2E sunucusu** artık kabuk komut zinciriyle değil, `tests/e2e/scripts/sunucu-baslat.ts` ile başlatılır: veri tabanı kapısı, sıfırlama, şema ve seed, API derlemesi ve sunucunun başlatılması tek Node sürecinde, sıralı yapılır; böylece işletim sisteminden bağımsızdır. `DATABASE_URL`, kapıdan geçildikten sonra `_e2e` adresine çevrilir.
- **CI'da negatif atomiklik adımı:** "Test (PostgreSQL 16)" job'ında, çakışan bir tablo (`staj`) önceden varken `schema.sql`'in başarısız olduğu ve hiçbir tablonun (ör. `kullanici`) kısmen kurulu kalmadığı `psql` ile doğrulanır. TC-N10.3 ayrıca `BEGIN;`/`COMMIT;` sınırını statik olarak denetler.
- **Gerekçesiz atlanan test hatadır:** `Bloklu:` gerekçesi taşımayan `skipped` test, özet betiğinde (`npm run test:ozet`) `Atlandı (gerekçesiz)` olarak sayılır ve betik hata koduyla çıkar; sessiz kapsam boşluğu kabul edilmez.
- **NOT NULL kapsam meta-testi:** TC-N04.704 (şemadaki NOT NULL sütunlar kayıtla iki yönlü karşılaştırılır) ve TC-N04.705 (EXCLUDE kısıtı yok) eklendi; TC-N04.704, kayıtta olmayan `sektor_talebi.durum` sütununu bularak TC-N04.249'u doğurdu.
- **TC sayısı:** planlanan 335 (otomatik 334 + manuel TC-N10.90) yerine otomatik **343** TC gerçekleşti (317 geçti, 26 bloklu, 0 kaldı). Fark (+9): TC-N04.249, 704, 705 (+3), TC-N02.22 – 26 ek enjeksiyon senaryoları (+5) ve uçtan uca TC-N02.51 (+1). Ayrıntı: [05](05-test-sonuc-ozeti.md).

**Neden Playwright?** Uçtan uca testler API'yi uygulamanın içinden değil, gerçek bir süreç olarak dışarıdan çağırır; böylece derleme, başlatma kontrolleri ve ağ katmanı da sınanır. Aynı araç web arayüzü geldiğinde tarayıcı testlerini de çalıştırabildiği için ikinci bir araç gerekmez.

## 5. Test tasarım teknikleri

| Teknik | Uygulandığı yer | Örnek |
|---|---|---|
| Denklik sınıfları | Durum alanları, roller, sorgu parametreleri | `staj.durum` geçerli 4 değer / geçersiz değer; `rol` 3 geçerli değer / diğerleri |
| Sınır değer analizi | Uzunluk, aralık ve eşik kuralları | `hakkimda` 2000 (kabul) / 2001 (red); `sinif` 0, 1, 4, 5; `limit` 0, 1, 100, 101; İK-41 %30 eşiği (3/10 dahil, 2/7 hariç); bitiş tarihi = başlangıç |
| Negatif test | Her kısıt ve iş kuralı | Var olmayan referans, boş zorunlu alan, tekrar kayıt, yalnızca boşluktan oluşan ret gerekçesi |
| Pozitif eş | Her negatif test | Aynı kuralın geçerli veriyle sorunsuz çalıştığı kanıtlanır (kural aşırı katı değil) |
| Durum geçişi | Staj, başvuru, yetkinlik onay durumları | `planlandi → devam_ediyor → tamamlandi / iptal`; sonlanmış stajın değiştirilememesi; `kabul → kapandi` |
| Hata tahmini | Bilinen tuzaklar | Türkçe yerel ayarda `I/ı` dönüşümü, SQL enjeksiyon yükleri, trigger'ların kısıtları gölgelemesi |
| Kapsam meta-testi | Bütünlük paketi | Veri tabanı kataloğundaki her kısıt/trigger adı ve her NOT NULL sütun en az bir test kimliğiyle eşlenmiş olmalı (TC-N04.701 – 705) |

Her negatif test yalnızca "hata oluştu" demekle yetinmez; beklenen **SQLSTATE kodunu ve kısıt adını** (trigger'larda `İK-xx:` mesaj önekini, NOT NULL'da tablo ve sütun adını) doğrular. Şemada trigger hataları `23514` (`check_violation`), İK-06 `23001` (`restrict_violation`), RESTRICT silme ihlali `23503` kodunu üretir.

## 6. Test kimliklendirme kuralı

Kimlikler, eylem planındaki örnek zincirle (FR-07 → AC-07.1 → TC-07.1) uyumludur:

| Biçim | Anlam | Örnek |
|---|---|---|
| `TC-<FR no>.<sıra>` | İlgili FR'yi doğrulayan test | `TC-07.2` → FR-07 (AC-05.2) |
| `TC-N<NFR no>.<sıra>` | İlgili NFR'yi doğrulayan test | `TC-N02.12` → NFR-02 |
| `TC-N04.<blok><sıra>` | NFR-04 bütünlük testleri; yüzler basamağı blok: 1 FK, 2 NOT NULL, 3 UNIQUE/PK, 4 CHECK, 7 kapsam meta-testi (701–705) | `TC-N04.117` |

- Sıra aralıkları: veri tabanı ve güvenlik testleri `1–49`, uçtan uca testler `50–89`, manuel testler `90–99`.
- Test adı kimlikle başlar ve tür işareti taşır: `[P]` pozitif, `[N]` negatif, `[B]` bloklu. Örnek: `TC-07.2 [N] İleri kaydı varken Orta eklenemez (İK-04, AC-05.2)`.
- Henüz uygulanmamış işlevler için test kimliği yine tanımlanır ve "Bloklu — #issue" olarak işaretlenir; böylece her zorunlu FR matriste en az bir TC ile eşleşir ve bağımlılık görünür kalır.
- Test sonuçları, test araçlarının ürettiği JUnit raporlarından test kimliğine göre otomatik derlenir; izlenebilirlik matrisi elle tahmin edilmez.

## 7. Test ortamı

| Bileşen | Değer |
|---|---|
| İşletim ortamı | Yerel: Linux / Docker; CI: GitHub Actions `ubuntu-24.04` |
| Çalışma zamanı | Node.js 24, npm workspaces |
| Veri tabanı | PostgreSQL 16.16 (alpine, digest ile sabitli imaj), ICU `tr-TR` yerel ayarı |
| Test araçları | Vitest 4.1.12, Supertest 7.3.2, Playwright Test 1.65.1, TypeScript 5.9.3 |
| Kalite araçları | ESLint (tip denetimli), Prettier |

**Veri tabanı yalıtımı** — her test türü kendi veri tabanını kullanır, hiçbiri geliştirme veri tabanına dokunmaz:

| Veri tabanı | Kullanan | İçerik | Koruma |
|---|---|---|---|
| `…_test` | Vitest (mevcut + bütünlük + güvenlik) | Her koşuda yalnızca şema; her test kendi minimum verisini kurar | Ad `_test` ile bitmeli, sunucu yerel olmalı, geliştirme veri tabanıyla aynı olmamalı |
| `…_kurulum_test`, `…_seed_test`, `…_performans_test` | Kurulum, seed taraması ve performans testleri | Şema + seed; test sonunda silinir | Aynı kapı kuralları |
| `…_e2e` | Playwright | Her koşuda şema + seed ile sıfırdan kurulur, API bu veri tabanına bağlanarak başlatılır | Ad `_e2e` ile bitmeli, yerel sunucu, geliştirme ve `_test` veri tabanlarından farklı |

Yerel çalışmada test kopyası, ana çalışma kopyasıyla çakışmamak için ayrı bir Docker Compose projesi ve farklı bir port (5433) kullanır. Bağlantı bilgileri yalnızca git dışındaki `.env` dosyasında tutulur.

**Test verisi:** Yalnızca sentetik veri kullanılır. E-posta ve web alan adları RFC 2606 ile ayrılmış `.example` alanlarıdır; T.C. kimlik numarası, telefon ve adres hiçbir test verisinde yer almaz (NFR-09).

## 8. Giriş ve çıkış ölçütleri

### 8.1 Giriş ölçütleri

- `main` dalı CI'da yeşil; `db/schema.sql` ve `db/seed.sql` temiz kurulumda hatasız.
- Yerel ortam kurulu (Docker PostgreSQL 16 sağlıklı, `.env` hazır, `npm ci` başarılı).
- Test edilecek davranışın sözleşmesi yazılı (şema, API sözleşmesi, AC'ler).
- Test senaryo kataloğu gözden geçirilmiş.

### 8.2 Çıkış ölçütleri (Hafta 3 sonu ve teslim öncesi)

- Kataloğdaki tüm otomatik testler koşturulmuş; sonuçlar JUnit raporlarından derlenmiş.
- Şemadaki her FK, UNIQUE, PK, CHECK, benzersiz indeks ve trigger en az bir testle eşlenmiş (kapsam meta-testi geçer).
- 31 zorunlu FR'nin her biri en az bir TC ile eşlenmiş; sonuç sütunu doldurulmuş.
- Kritik ve yüksek önemdeki hataların tamamı kapatılmış ya da lider onayıyla ertelenmiş ve gerekçesi kaydedilmiş.
- Önceden var olan tüm testler geçmeye devam ediyor; lint, biçim ve tip denetimi hatasız.
- Bölüm 13'teki belgeler gerçek koşu sonuçlarıyla tamamlanmış.

### 8.3 Askıya alma ve sürdürme

Test ortamı kurulamıyorsa (veri tabanı başlamıyor, şema yüklenmiyor) ya da uygulanan şema/sözleşme değişikliği testlerin büyük bölümünü geçersiz kılıyorsa testler askıya alınır; sorun giderilip giriş ölçütleri yeniden sağlandığında kalınan yerden sürdürülür.

## 9. Hata yönetimi süreci

### 9.1 Önem (severity) tanımları

| Önem | Tanım | Örnek |
|---|---|---|
| Kritik | Veri kaybı/bozulması, güvenlik açığı veya ana iş akışının tamamen çalışmaması | Geçersiz kaydın veri tabanına girebilmesi; SQL enjeksiyonunun çalışması; parolanın düz metin saklanması |
| Yüksek | Önemli bir işlevin yanlış çalışması, geçici çözümü olmayan hata | Staj kabulünde başvurunun güncellenip stajın oluşmaması |
| Orta | İşlev çalışıyor ama kurala aykırı sonuç veya yanlış hata kodu/mesajı | 422 beklenirken 500 dönmesi; yanlış alan adının işaretlenmesi |
| Düşük | Görünüm, metin veya belge tutarsızlığı | Mesajda yazım hatası |

### 9.2 Öncelik (priority) tanımları

| Öncelik | Tanım |
|---|---|
| P1 | Teslimi engeller; aynı hafta içinde düzeltilmeli |
| P2 | Teslimden önce düzeltilmeli |
| P3 | Zaman kalırsa; teslimde bilinen sınır olarak belgelenebilir |

### 9.3 Yaşam döngüsü

1. **Tespit:** Test kalırsa önce test ve ortam kaynaklı olup olmadığı ayırt edilir (bağlantı, port gibi ortam sorunları hata sayılmaz).
2. **Kayıt:** Gerçek hata ise test beklenen davranışa göre bırakılır, "beklenen başarısız" olarak işaretlenir (CI yeşil kalır, hata görünür kalır) ve GitHub issue açılır.
3. **Atama:** Lider issue'yu ilgili geliştiriciye atar; önem ve öncelik etiketlenir.
4. **Düzeltme:** Geliştirici düzeltmeyi PR ile yapar; PR açıklaması issue'ya bağlanır (`Closes #n`).
5. **Yeniden test:** Testçi, "beklenen başarısız" işaretini kaldırır ve testi yeniden koşar; düzeltme sonrası test kendiliğinden "beklenmedik geçti" uyarısı verdiği için unutulmaz.
6. **Regresyon:** Tüm test paketi koşar; başka testin bozulmadığı doğrulanır.
7. **Kapatma:** Test geçer ve CI yeşilse issue kapatılır; sonuç belgelerde "Geçti" olarak güncellenir.

Sözleşmede bilinçli tasarım kararı olarak yazılmış davranışlar (ör. firma ve yetkinlik adlarında büyük/küçük harf duyarlı benzersizlik) hata olarak değil, "bilinen sınır / iyileştirme önerisi" olarak kaydedilir.

### 9.4 GitHub issue şablonu

```markdown
### Özet
<tek cümle>

### Sınıflandırma
- Önem: Kritik | Yüksek | Orta | Düşük
- Öncelik: P1 | P2 | P3
- İlgili: FR-xx / NFR-xx / İK-xx / AC-xx.y · Test: TC-xx.y

### Ortam
- Commit: <sha>
- Node.js: 24.x · PostgreSQL: 16.16 · İşletim sistemi: <...>
- Komut: <ör. npm run test:butunluk>

### Yeniden üretme adımları
1. ...
2. ...

### Beklenen sonuç
<kaynak belgeye referansla: sözleşme §..., AC-...>

### Gerçekleşen sonuç
<gözlenen davranış>

### Kanıt
<test adı, çıktı alıntısı veya rapor ekran görüntüsü — parola, bağlantı dizesi veya kişisel veri içermez>
```

Etiketler: `bug`, `test`, önem ve öncelik etiketleri. Eksik özellikten kaynaklanan bloklar `enhancement` etiketiyle ayrı açılır.

## 10. Roller ve sorumluluklar

| Rol | Kişi | Sorumluluk |
|---|---|---|
| Test/Kalite | Nilay Sezin Yalçın | Test planı, test senaryoları, otomatik testler, hata kayıtları, izlenebilirlik matrisi, test sonuç özeti |
| Lider (geliştirici) | Tarık Kılıç | Kapsam ve öncelik kararı, hata atama, PR incelemesi ve birleştirme, CI zorunlu kontrollerinin yönetimi |
| Analist (geliştirici) | Tahir Taş | Gereksinim ve AC belirsizliklerinin çözümü, matrisin gereksinim tarafının gözden geçirilmesi |
| Dokümantasyon/Sunum (geliştirici) | Leyla Kurt | Kurulum kılavuzu (temiz kurulum denemesine katılım), teknik rapora test sonuçlarının alınması, demo akışı |
| Tüm ekip | — | P2-15 entegrasyon turunda bulunan hataların düzeltilmesi ve yeniden test için bildirimi |

## 11. Takvim

Tarihler ekip takvimine göre güncellenebilir.

| Hafta | Gün aralığı | Faaliyet | Çıktı |
|---|---|---|---|
| Hafta 3 | 1.–2. gün | Test planının onayı; veri tabanı bütünlük testleri (FK, NOT NULL, UNIQUE/PK, CHECK, trigger, silme davranışı), temiz kurulum testi | P2-13 testleri (PR) |
| Hafta 3 | 2.–3. gün | Güvenlik testleri: statik sorgu analizi, enjeksiyon denemeleri, parola ve veri minimizasyonu | P2-14 testleri ve not (PR) |
| Hafta 3 | 2.–4. gün (paralel) | Uçtan uca test altyapısı ve işlevsel senaryolar; CI'a uçtan uca job'ı | P2-15 testleri (PR) |
| Hafta 3 | 4.–5. gün | Entegrasyon ve hata düzeltme turu: hataların issue kaydı, düzeltmelerin yeniden testi | P2-15 raporu, issue listesi |
| Hafta 4 | 1.–2. gün | FR–TC–sonuç izlenebilirlik matrisi; P2-11/P2-12 tamamlandıysa bloklu testlerin etkinleştirilmesi | P2-16 matrisi |
| Hafta 4 | 2.–3. gün | Test sonuç özeti (teknik rapor girdisi), manuel temiz kurulum denemesi (NFR-10) | Sonuç özeti |
| Hafta 4 | 3.–4. gün | Demo için canlı doğrulama senaryoları; final kontrol listesi maddelerinin teyidi | Demo senaryoları |

## 12. Riskler ve azaltımlar

| Risk | Olasılık / Etki | Azaltım |
|---|---|---|
| Kimlik doğrulama (#22) gelmeden rol ve sahiplik kuralları test edilemez | Yüksek / Yüksek | İlgili TC'ler tanımlanıp "Bloklu" işaretlenir; veri tabanında zorlanan kısım (İK-28) bugünden test edilir; #22 kapanınca bloklu testler etkinleştirilir |
| Web arayüzü (#10) yok; ekran kabul kriterleri ve tarayıcı uyumluluğu (NFR-11) doğrulanamaz | Yüksek / Orta | Uçtan uca altyapı arayüz projesi eklenecek şekilde kurulur; arayüz geldiğinde aynı yapıda tarayıcı testleri eklenir |
| P2-11/P2-12 gecikirse boşluk analizi, filtre ve rapor ekranı FR'leri bloklu kalır | Orta / Yüksek | Mevcut rapor sorguları SQL katmanında test edilir (FR-27, FR-30); diğerleri matriste bağımlılığıyla birlikte görünür |
| Trigger'ların kısıtları gölgelemesi nedeniyle yanlış hata beklentisi | Orta / Orta | Her negatif test tek kuralı ihlal eden veriyle kurulur; gerektiğinde trigger, geri alınan işlem içinde yalıtılır |
| Testlerin yanlışlıkla geliştirme veri tabanını silmesi | Düşük / Kritik | Ad soneki (`_test`, `_e2e`), yerel sunucu ve farklı veri tabanı kapıları; ihlalde hiçbir şeye dokunulmadan durulur |
| Paylaşılan veri nedeniyle kararsız (flaky) testler | Orta / Orta | Testler sıralı koşar; her test kendi verisini kurar veya kendi kaydını seçer; tekrar deneme kapalıdır (hatalar gizlenmez) |
| Performans ölçümlerinin CI makinesinde dalgalanması | Orta / Düşük | Eşik NFR-07'deki 2 saniyedir; ölçümler kaydedilir, eşik aşımı bulgu olarak incelenir |
| Şema veya sözleşmede geç değişiklik | Orta / Orta | Kapsam meta-testi yeni/silinen kısıtı otomatik yakalar; katalog güncellenir |

## 13. Teslim edilecek test belgeleri

| Belge | İçerik | Görev |
|---|---|---|
| `docs/test/00-test-plani.md` | Bu belge | P2-13 – P2-16 |
| `docs/test/01-p2-13-butunluk-test-kayitlari.md` | Pozitif/negatif bütünlük test kayıtları: geçersiz FK, boş zorunlu alan, tekrar veri, CHECK, iş kuralları, silme davranışları, kapsam sonucu | P2-13 |
| `docs/test/02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md` | Parametreli sorgu ve veri minimizasyonu notu; statik analiz ve enjeksiyon sonuçları | P2-14 |
| `docs/test/03-p2-15-entegrasyon-turu-raporu.md` | Çalıştırılan işlevsel testler, issue listesi, PR/commit referansları, kritik hataların durumu | P2-15 |
| `docs/test/04-hata-kayitlari.md` | Bulunan hataların kayıtları (issue metinleri) ve kapanış durumu | P2-15 |
| `docs/09-izlenebilirlik.md` | FR–AC–TC–sonuç izlenebilirlik matrisi (31 zorunlu FR'nin tamamı; S/C FR ve NFR'ler) | P2-16 |
| `docs/test/05-test-sonuc-ozeti.md` | Teknik rapor için test sonuç özeti | P2-18 girdisi |
| `docs/test/06-demo-dogrulama-senaryolari.md` | Canlı demoda doğrulanabilecek senaryolar ve komutlar | P2-19 girdisi |
| CI artifact'leri | Vitest JUnit raporu, Playwright HTML ve JUnit raporu | Kanıt |

Bu belgeler, dönem sonu teslim listesindeki "Test belgeleri: FR–TC izlenebilirliği, pozitif/negatif testler, hata sonuçları" maddesini ve grup final kontrol listesindeki "Negatif testler ve izlenebilirlik matrisi kayıtlı" ile "schema.sql ve seed.sql temiz kurulumda çalışıyor" maddelerini karşılar.

## 14. Onay

| Rol | Ad | Tarih | Onay |
|---|---|---|---|
| Test/Kalite | Nilay Sezin Yalçın | | |
| Lider | Tarık Kılıç | | |
