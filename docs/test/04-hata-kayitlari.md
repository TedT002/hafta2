# 04 — Hata Kayıtları

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.0
**Hazırlayan:** Nilay Sezin Yalçın (Test/Kalite)
**Tarih:** 01.12.2026
**İlgili görev:** P2-15 (#15)
**Kaynak koşu:** 01.12.2026, commit `066862d` üzerindeki çalışma ağacı; Node.js 24.16.0, PostgreSQL 16.16

---

## 1. Hata yönetimi süreci (özet)

Süreç `00-test-plani.md` Bölüm 9'da tanımlıdır. Özet:

| Önem | Tanım |
|---|---|
| Kritik | Veri kaybı/bozulması, güvenlik açığı veya ana iş akışının tamamen çalışmaması |
| Yüksek | Önemli bir işlevin yanlış çalışması, geçici çözümü olmayan hata |
| Orta | İşlev çalışıyor ama kurala aykırı sonuç veya yanlış hata kodu/mesajı |
| Düşük | Görünüm, metin veya belge tutarsızlığı |

| Öncelik | Tanım |
|---|---|
| P1 | Teslimi engeller; aynı hafta içinde düzeltilmeli |
| P2 | Teslimden önce düzeltilmeli |
| P3 | Zaman kalırsa; teslimde bilinen sınır olarak belgelenebilir |

Yaşam döngüsü: tespit (ortam sorunu mu, gerçek hata mı) → kayıt (test beklenen davranışa göre bırakılır, "beklenen başarısız" işaretlenir, issue açılır) → atama (lider) → düzeltme (geliştirici, `Closes #n`) → yeniden test (işaret kaldırılır) → regresyon → kapatma. Sözleşmede bilinçli tasarım kararı olarak yazılan davranışlar hata sayılmaz; "bilinen sınır" olarak kaydedilir.

## 2. Bulunan ürün hataları

**Bulunan ürün hataları: yok.**

01.12.2026 tam koşusunda 343 izlenen TC için Kaldı 0, Kaldı (bilinen hata) 0; Vitest 1154/1154 ve Playwright 81 geçti, 26 gerekçeli atlandı. Hiçbir test `it.fails` veya `test.fail` ile işaretlenmemiştir; dolayısıyla `HATA-TASLAK-nn` kaydı yoktur.

## 3. Bilinen sınırlar (hata değil, sözleşme kararı)

Bunlar `[P]` testiyle mevcut davranış olarak kaydedilmiştir; ileride davranış değişirse ilgili test bilerek güncellenmelidir.

| # | Sınır | Dayanak | TC | Risk / iyileştirme önerisi |
|---|---|---|---|---|
| S-1 | `firma.ad`, `yetkinlik.ad`, `sektor.ad` benzersizliği harf duyarlıdır: "Python" varken "python" ayrı kayıt olarak eklenebilir | Sözleşme 10.1 madde 2; düz `UNIQUE` | TC-N04.319 | AC-11.2 ("aynı adlı kayıt reddedilir") harf farkıyla aşılabilir. Öneri: `lower(ad)` üzerinde benzersiz indeks (şema sahibi) |
| S-2 | `kullanici_adi` benzersizliği ICU kök sıralamasında `lower()` ile sağlanır; "İrem" ile "irem" ayrı sayılır | Şema yorumu | TC-N04.320 | API yalnızca ASCII kullanıcı adı kabul ederek açığı uygulama katmanında kapatır (TC-04.51); veri tabanı tek başına kapatmaz |
| S-3 | `sektor_id` API'den `null` yapılamaz (şema NULL kabul eder) | Sözleşme 10.1 madde 4, İK-39 | TC-17.54, TC-17.2 | Sektörü olan firma yeniden sektörsüz bırakılamaz; bilinçli |
| S-4 | Trigger hatalarında `constraint` alanı boştur; API eşlemesi İK kodu önekine dayanır | Sözleşme 10.1 madde 3 | TC-N04.1xx, N04.4xx (İK-xx önekini doğrular) | Mesaj metni değişirse eşleme bozulur; öneri: trigger'lara constraint adı eklemek |
| S-5 | NOT NULL ihlali (23502) API'de 500 `SUNUCU_HATASI` olarak eşlenir | Sözleşme 5.4 | TC-N04.2xx (veri tabanı düzeyi) | Doğrulama katmanının kaçırdığı boş alan kod hatası sayılır; uygulanabilir yollarda 422 beklenir |
| S-6 | İK-22 normal akışta tetiklenmez (kabul ve staj aynı işlemde oluşur) | Sözleşme 10.1 madde 7 | TC-21.2 | Yalnızca COMMIT aşamasında görünür; test işlemi bilerek böler |
| S-7 | Kimlik doğrulama ve rol/sahiplik kuralları uygulanmadı; API `NODE_ENV=production` ve loopback dışı adreste başlamaz | Sözleşme 1.2, 6.4; #22 | TC-01.50–N03.50 (Bloklu) | Üretime çıkışta zorunlu; test kapsamı #22 ile genişler |

## 4. Dokümantasyon bulguları (manuel kurulum denemesi, TC-N10.90)

| # | Bulgu | Konum | Önem / öncelik | Öneri |
|---|---|---|---|---|
| D-1 | README "Testler" bölümü yalnızca `npm test -w apps/api` anlatır; uçtan uca testler (`npm run test:e2e`), CI JUnit (`npm run test:ci`) ve TC özeti (`npm run test:ozet`) ile `E2E_DATABASE_URL`/`E2E_PORT` değişkenleri yer almaz | `README.md` Kurulum → Testler | Düşük / P3 | Bölüme bu komutlar ve `_e2e` veri tabanı kuralı eklenmeli (P2-17) |
| D-2 | `.env.example` "Oluşturma: bkz. 8.4" der; README'de 8.4 numaralı bölüm yoktur (kırık atıf). Bu satır `HEAD` sürümünde de vardır | `.env.example` (TEST_DATABASE_URL açıklaması) | Düşük / P3 | Atıf kaldırılmalı veya doğru bölüme yönlendirilmeli; test veri tabanını testin kendisi oluşturur (`global-setup`) |

Denemede kurulum adımlarının kendisinde (şema, seed, API başlatma, sağlık uç noktası) eksik veya yanlış adım bulunmamıştır; ayrıntı `03-p2-15-entegrasyon-turu-raporu.md` Bölüm 7.

## 5. Eksik uç noktalar için issue taslakları

Aşağıdaki taslaklar GitHub'a **açılmamıştır**; testçi kendi hesabıyla açacaktır. Açıldığında `tests/e2e/api/bloklu.spec.ts` içindeki "P2-15 turunda issue açılacak" metni issue numarasıyla değiştirilecektir. Etiketler: `enhancement`, `rol: geliştirici`. Milestone: ekip takviminde Hafta 4'e karşılık gelen milestone (adı testçi tarafından seçilecek).

### EKS-01 — Öğrenci yetkinlik kayıtları için uç noktalar (listeleme, ekleme, silme, onaya gönderme)

- Etiketler: `enhancement`, `rol: geliştirici` · Milestone: Hafta 4
- Bağlı: FR-09 (ana), FR-05, FR-06, FR-08, FR-32 (aynı uç nokta ailesi) · AC-07.1–07.4 (ana), AC-04.1–04.4, AC-06.1–06.3
- Gerekçe: `ogrenci_yetkinlik` kuralları (İK-04, İK-06, `beyan → bekliyor`) veri tabanında doğrulanmıştır, ancak API'de öğrenci uç noktası yoktur (sözleşme 1.2: "Öğrenci, koordinatör CRUD ayrı görev"). Bu nedenle FR-09 yalnızca veri tabanı katmanında Kısmi'dir.
- Kabul ölçütü:
  1. Öğrencinin `beyan` durumundaki tüm kayıtları tek istekle `bekliyor` olur; `onaylandi`, `reddedildi` ve `bekliyor` kayıtlar değişmez (AC-07.1, 07.2).
  2. Gönderilecek kayıt yoksa "Onaya gönderilecek yeni kayıt yok" bilgisi döner (AC-07.3).
  3. Gönderilen kayıtlar koordinatörün bekleyen onaylar listesinde görünür (AC-07.4).
  4. Hata yanıtları sözleşmedeki zarfa uyar (`expectTemizHata`).
- İlgili TC: TC-09.50 (Bloklu), TC-09.1 (Geçti, veri tabanı), TC-07.1–07.7, TC-08.1–08.5

### EKS-02 — Koordinatör onay, ret ve toplu onay uç noktaları

- Etiketler: `enhancement`, `rol: geliştirici` · Milestone: Hafta 4
- Bağlı: FR-12 (ana), FR-11, FR-40 · AC-09.3 (ana), AC-09.1, 09.2, 09.5, AC-37.1–37.2
- Gerekçe: Koordinatör karar kuralları (`ck_ogrenci_yetkinlik_koordinator_karar`, gerekçeli ret) veri tabanında doğrulanmıştır; "Tümünü onayla" dahil hiçbir onay ucu API'de yoktur. Toplu onay NFR-05 gereği tek transaction içinde olmalıdır. Rol ve sahiplik kuralları (AC-09.4) #22'ye bağlıdır; bu issue yalnızca uç noktaları kapsar.
- Kabul ölçütü:
  1. Tek kaydı onaylama `onaylandi` yapar ve karar tarihini yazar; gerekçesiz ret 422 döner (AC-09.1, 09.2).
  2. "Tümünü onayla" öğrencinin bekleyen tüm kayıtlarını (ör. 5) tek işlemde `onaylandi` yapar; işlem ortasında hata olursa hiçbir kayıt değişmez (AC-09.3, NFR-05).
  3. Seviye alanı onay işleminde değiştirilemez (AC-09.5).
- İlgili TC: TC-12.50 (Bloklu), TC-11.1–11.2, TC-40.1 (Geçti, veri tabanı), TC-02.51 (#22)

### EKS-03 — Pozisyon oluşturma, güncelleme ve pasifleştirme uç noktaları

- Etiketler: `enhancement`, `rol: geliştirici` · Milestone: Hafta 4
- Bağlı: FR-18 · AC-15.1, 15.4, 15.5 (ve FR-33, FR-25 için ön koşul)
- Gerekçe: Pozisyon kuralları (İK-18, pasif pozisyona başvuru engeli, sektörsüz firma) veri tabanında doğrulanmıştır; firma pasifleştirmesinin pozisyonlara etkisi API'de test edilmiştir (TC-38.50), ancak pozisyonun kendi uç noktaları yoktur.
- Kabul ölçütü:
  1. Başlık, tür ve çalışma şekliyle oluşturulan pozisyon aktif listelenir (AC-15.1).
  2. Pozisyon pasifleştirilince aramalarda görünmez, başvuru almaz ve beklemedeki başvuruları "Pozisyon kapatıldı" açıklamasıyla `ret` olur; işlem tek transaction'dadır (AC-15.4).
  3. Sektörü boş firma pozisyon oluşturamaz (422, İK-39).
  4. Başka firmanın pozisyonu düzenlenemez (AC-15.5; #22 ile birlikte).
- İlgili TC: TC-18.51 (Bloklu), TC-18.1–18.2, TC-38.50

### EKS-04 — Pozisyon yetkinlik beklentisi uç noktaları

- Etiketler: `enhancement`, `rol: geliştirici` · Milestone: Hafta 4
- Bağlı: FR-19 · AC-15.2, 15.3
- Gerekçe: `pozisyon_yetkinlik` anahtar ve kısıtları veri tabanında doğrulanmıştır; beklenti ekleme/güncelleme/silme uçları yoktur. Boşluk analizi (#12) bu verinin API üzerinden girilmesine bağlıdır.
- Kabul ölçütü:
  1. "Python – en az Orta – koordinatör onaylı – zorunlu" beklentisi eklenir ve pozisyon detayında görünür (AC-15.2).
  2. Aynı yetkinlik aynı pozisyona ikinci kez eklenemez; 409 `BENZERSIZ_CAKISMA` döner (AC-15.3).
  3. Var olmayan yetkinlik, seviye veya onay düzeyi 422 döner.
- İlgili TC: TC-19.50 (Bloklu), TC-19.1–19.2

### EKS-05 — Başvuru oluşturma, geri çekme ve firma kabul/ret uç noktaları

- Etiketler: `enhancement`, `rol: geliştirici` · Milestone: Hafta 4
- Bağlı: FR-20 (ana), FR-21 (firma ret), FR-31 · AC-16.1–16.4 (ana), AC-17.2
- Gerekçe: Başvuru kuralları (`uq_basvuru_etkin`, İK-18, İK-19, yeniden başvuru) veri tabanında doğrulanmıştır; sözleşme 1.2 başvuru uçlarını (oluşturma, geri çekme, firma ret) kapsam dışı bırakmıştır. Staj oluşturma yalnızca mevcut başvuruyu kabul eder (`POST /stajlar`).
- Kabul ölçütü:
  1. Aktif pozisyona başvuru `beklemede` oluşur (AC-16.1).
  2. Beklemede veya kabul edilmiş başvuru varken aynı pozisyona yeni başvuru 409 döner (AC-16.2).
  3. Pasif pozisyona başvuru reddedilir (AC-16.3).
  4. Beklemedeki başvuru geri çekilir; karar verilmiş başvuru geri çekilemez (AC-16.4).
  5. Firma başvuruyu gerekçeli reddedebilir; ret durumunda staj oluşmaz (AC-17.2).
- İlgili TC: TC-20.51 (Bloklu), TC-20.1–20.7, TC-21.1–21.5

### EKS-06 — Öğrenci kaydı ve en az öğrencili koordinatöre otomatik atama

- Etiketler: `enhancement`, `rol: geliştirici` · Milestone: Hafta 4
- Bağlı: FR-04 · AC-25.1, 25.4 (ayrıca AC-25.6 arayüz #10) · bağımlı: #22
- Gerekçe: Firma kaydı uçtan uca doğrulanmıştır (TC-04.50–04.54, TC-N05.50); öğrenci kaydı ucu ve İK-33 koordinatör atama kuralı API'de yoktur. FR-04 bu yüzden Kısmi'dir.
- Kabul ölçütü:
  1. Öğrenci rolüyle kayıt, hesabı ve öğrenci profilini tek işlemde oluşturur; öğrenci en az aktif öğrencisi olan aktif koordinatöre atanır (AC-25.1, İK-33).
  2. Eşitlikte atama belirlenimcidir (kuralı sözlük belirler; test bunu doğrular).
  3. Aktif koordinatör yoksa "Şu anda öğrenci kaydı alınamıyor" hatası döner ve kullanıcı satırı da oluşmaz (AC-25.4, NFR-05).
  4. Kullanılmış kullanıcı adı, e-posta veya öğrenci numarası alan belirtilerek 409 döner (AC-25.3).
- İlgili TC: TC-04.58 (Bloklu, #22 ve uç nokta yok), TC-N04.301/302/305 (Geçti, veri tabanı)

### Taslakların izlenebilirliği

| Taslak | TC | `bloklu.spec.ts` metni | Bağlı FR |
|---|---|---|---|
| EKS-01 | TC-09.50 | uç nokta yok | FR-09 (FR-05, 06, 08, 32) |
| EKS-02 | TC-12.50 | uç nokta yok | FR-12 (FR-11, 40) |
| EKS-03 | TC-18.51 | uç nokta yok | FR-18 |
| EKS-04 | TC-19.50 | uç nokta yok | FR-19 |
| EKS-05 | TC-20.51 | uç nokta yok | FR-20 (FR-21, 31) |
| EKS-06 | TC-04.58 | #22 ve öğrenci kayıt ucu yok | FR-04 |

Not: Koordinatör profil güncelleme (FR-35), öğrenci aktarma (FR-39), CV yükleme (FR-10), hesap pasifleştirme uçları (FR-38 öğrenci/koordinatör kısmı), talep uçları (FR-15, FR-16), sektör/kategori yazma (FR-14) ve ana sayfa sayaçları (FR-42) için de uç nokta yoktur; bunlar için TC tanımlanmadığından bu turda taslak yazılmamıştır ve `09-izlenebilirlik.md` matrisinde "Bloklu — uç nokta yok" veya "Kısmi" olarak görünür.
