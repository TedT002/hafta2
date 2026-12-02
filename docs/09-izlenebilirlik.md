# 09 — Gereksinim–Test İzlenebilirlik Matrisi

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.0
**Hazırlayan:** Nilay Sezin Yalçın (Test/Kalite)
**Tarih:** 01.12.2026
**İlgili görev:** P2-16 — Gereksinim–test izlenebilirlik tablosunu tamamla (#27)
**Kaynak koşu:** 01.12.2026, commit `066862d` üzerindeki çalışma ağacı (henüz commit edilmemiş test dosyalarıyla), Node.js 24.16.0, PostgreSQL 16.16, Vitest 4.1.12, Playwright Test 1.65.1
**Komutlar:** `npm run test:ci` (1154 Vitest testi), `npm run test:e2e` (107 Playwright testi), `npm run test:ozet` (TC derlemesi)
**Kaynaklar:** `test-results/tc-sonuclari.md`, `test-results/vitest-junit.xml`, `tests/e2e/test-results/junit.xml`, `05-gereksinimler.md`, `03-kullanici-hikayeleri.md`, `test/00-test-plani.md`

> Bu belgedeki sonuçlar elle tahmin edilmemiştir; JUnit çıktılarından `npm run test:ozet` ile derlenen TC sonuçlarından aktarılmıştır. Matris ders eylem planındaki örnek zincirle (FR-07 → AC-07.1 → TC-07.1) aynı kimlik düzenini izler.

---

## 1. Kimlik zinciri ve okuma kılavuzu

```
US-xx  →  FR-xx  →  AC-xx.y  →  TC-xx.n  →  Sonuç  →  Kanıt (test dosyası)
```

Örnek zincir: **FR-07** (yetkinliğe yalnızca daha yüksek seviyeli kayıt eklenir) → **AC-05.2** (İleri varken Orta reddedilir) → **TC-07.2** (`[N]` negatif test) → **Geçti** → `apps/api/test/butunluk/ogrenci-yetkinlik.test.ts`.

| Kimlik | Anlam |
|---|---|
| `TC-<FF>.<n>` | FR-FF'ye izlenen test. `.1–.49` veri tabanı/SQL katmanı, `.50–.89` uçtan uç (API) testi |
| `TC-N<NN>.<n>` | NFR-NN'ye izlenen test |
| `TC-N04.<b><nn>` | NFR-04 bütünlük testi; yüzler basamağı blok: 1 FK, 2 NOT NULL, 3 UNIQUE/PK, 4 CHECK, 7 kapsam meta-testi |
| `[P]` / `[N]` / `[B]` | Pozitif / negatif / bloklu test türü (test adının başında) |

Her `[N]` testin aynı kimlikle bir `[P]` eşi vardır; bir TC'nin birden çok test içermesi mümkündür ve TC sonucu, içerdiği tüm testler geçtiyse **Geçti**'dir.

**Katman kısaltmaları**

| Kısaltma | Katman | Araç |
|---|---|---|
| DB | Veri tabanı bütünlüğü (kısıt, trigger, silme davranışı), doğrudan parametreli SQL | Vitest + node-postgres |
| SQL | `db/queries/*.sql` rapor sorgularının sonuç doğruluğu | Vitest |
| API-S | Süreç içi API entegrasyonu | Vitest + Supertest |
| API-E | Ayrı süreç olarak başlatılan API'ye gerçek HTTP | Playwright Test (`request`) |
| ST | Kaynak kod statik analizi | Vitest + TypeScript sözdizimi ağacı |

**Sonuç değerleri**

| Değer | Anlamı |
|---|---|
| Geçti | FR'ye atanmış tüm TC'ler geçti; FR'nin çekirdek davranışı bugün test edilebiliyor. Rol/arayüz kaynaklı kabul kriterleri (#22, #10) bu FR'ye ait değil, ilgili Bloklu TC'lerle (TC-02.50, TC-N03.50, TC-N11.50) izlenir ve **Not** sütununda belirtilir |
| Kısmi | Bazı TC'ler geçti; FR'nin bir bölümü bloklu. Ya FR'ye bağlı Bloklu bir TC vardır ya da FR'nin ilgili uç noktası (veya bir bölümü) henüz bulunmadığından yalnızca bulunan kısım ya da veri tabanı katmanı doğrulanabilmiştir (Not sütununda belirtilir) |
| Bloklu — #n | Bağımlı iş (issue) tamamlanmadığından test koşturulamıyor; TC tanımlıdır ve raporda "skipped" görünür |
| Bloklu — uç nokta yok | İlgili uç nokta API'de bulunmuyor; eksik özellik taslağı `test/04-hata-kayitlari.md` içindedir |

Bağımlılık issue'ları: **#22** kimlik doğrulama ve yetkilendirme · **#10** web ekranları · **#11** P2-11 çoklu tablo sorguları ve filtreleme · **#12** P2-12 yetkinlik eşleştirme ve rapor ekranı.

Kanıt sütunundaki yollar kısaltılmıştır: `butunluk/…` = `apps/api/test/butunluk/…`, `e2e/…` = `tests/e2e/api/…`, `rapor` = `apps/api/test/butunluk/rapor-sorgulari.test.ts`.

---

## 2. Zorunlu (M) gereksinim matrisi — 31 FR

| FR | Öncelik | Gereksinim (kısa) | AC | TC kimlikleri | Katman | Sonuç | Kanıt | Not |
|---|---|---|---|---|---|---|---|---|
| FR-01 | M | Kullanıcı adı ve şifreyle giriş/çıkış | AC-01.1–01.3 | TC-01.50–01.52 | API-E | Bloklu — #22 | e2e/bloklu.spec.ts | Kimlik doğrulama uygulanmadı |
| FR-02 | M | Rol bazlı erişim kısıtı | AC-01.4, 09.4, 15.5, 18.4 | TC-02.1–02.4; TC-02.50–02.51 | DB; API-E | Kısmi — rol dışı erişim Bloklu #22 | butunluk/hesap-firma.test.ts; e2e/bloklu.spec.ts | Veri tabanında zorlanan rol–profil uyumu (İK-28) geçti; sunucu tarafı yetkilendirme #22'ye bağlı |
| FR-03 | M | Mevcut şifreyi doğrulayarak şifre değiştirme | AC-02.1–02.4 | TC-03.50 | API-E | Bloklu — #22 | e2e/bloklu.spec.ts | Şifre değiştirme akışı yok; hash saklama için ek kanıt NFR-01 (TC-N01.1–N01.4, Geçti) |
| FR-04 | M | Öğrenci ve firma kendi hesabını oluşturur | AC-25.1–25.6 | TC-04.50–04.54, TC-N05.50; TC-N04.301, N04.302, N04.305; TC-04.58 | API-E; DB | Kısmi — TC-04.58 Bloklu #22 | e2e/firma.spec.ts; butunluk/benzersizlik.test.ts; e2e/bloklu.spec.ts | Firma kaydı (AC-25.2, 25.3, 25.5) geçti; öğrenci kaydı ve koordinatör ataması (AC-25.1, 25.4) bloklu; AC-25.6 arayüz (#10) |
| FR-05 | M | Öğrenci profil ve hakkımda metnini düzenler | AC-03.1–03.3 | TC-05.1 | DB | Kısmi — öğrenci uç noktası yok | butunluk/ogrenci-yetkinlik.test.ts | Yalnızca 2000 karakter sınırı (AC-03.2) veri tabanında doğrulandı; AC-03.1 ve 03.3 için uç nokta yok |
| FR-06 | M | Ortak havuzdan yetkinlik ve seviye ekleme | AC-04.1–04.4 | TC-06.1–06.5 | DB | Kısmi — öğrenci yetkinlik uç noktası yok | butunluk/ogrenci-yetkinlik.test.ts | Havuz dışı yetkinlik/ölçek dışı seviye reddi, `beyan` varsayılanı, isteğe bağlı kanıt veri tabanında doğrulandı |
| FR-07 | M | Yalnızca daha yüksek seviyeli yeni kayıt, düzenleme yok | AC-05.1–05.5 | TC-07.1–07.7 | DB | Geçti | butunluk/ogrenci-yetkinlik.test.ts | AC-05.4 (düzenleme seçeneği yok) arayüz (#10); UPDATE ile seviye çekme TC-07.6 ile engelli |
| FR-08 | M | Yalnızca onaylanmamış kayıtlar silinir | AC-06.1–06.3 | TC-08.1–08.5 | DB | Geçti | butunluk/ogrenci-yetkinlik.test.ts | `05-gereksinimler.md` AC-06.1–06.2 sayar; testler AC-06.3'ü de izler |
| FR-09 | M | `beyan` kayıtları tek işlemle onaya gönderme | AC-07.1–07.4 | TC-09.1; TC-09.50 | DB; API-E | Kısmi — TC-09.50 Bloklu, uç nokta yok | butunluk/ogrenci-yetkinlik.test.ts; e2e/bloklu.spec.ts | `beyan → bekliyor` geçişi ve karar tarihi kuralı veri tabanında doğrulandı; toplu gönderim ucu yok (EKS-01) |
| FR-29 | M | Yetkinlik profili özeti | AC-26.1–26.3 | TC-29.50 | API-E | Bloklu — #12 | e2e/bloklu.spec.ts | Özet uç noktası P2-12 kapsamında |
| FR-32 | M | Onay durumları, karar veren firma ve ret gerekçeleri görüntüleme | AC-29.1–29.3 | TC-32.1; TC-13.3; TC-11.2 | DB | Kısmi — görüntüleme uç noktası yok | butunluk/ogrenci-yetkinlik.test.ts | İki onay durumunun bağımsız saklanması ve gerekçe zorunluluğu doğrulandı; öğrenci görünümü yok |
| FR-11 | M | Koordinatör bekleyen kaydı onaylar veya gerekçeyle reddeder | AC-09.1, 09.2, 09.4, 09.5 | TC-11.1–11.2; TC-02.51 | DB; API-E | Kısmi — AC-09.4 Bloklu #22 | butunluk/ogrenci-yetkinlik.test.ts; e2e/bloklu.spec.ts | Onay tarihi ve gerekçesiz ret engeli geçti; başka koordinatörün öğrencisine erişim engeli (AC-09.4) #22'ye bağlı; onay ucu yok (EKS-02 ile aynı aile) |
| FR-12 | M | Bekleyen tüm kayıtları tek işlemle onaylama | AC-09.3 | TC-12.50 | API-E | Bloklu — uç nokta yok | e2e/bloklu.spec.ts | EKS-02 |
| FR-34 | M | Koordinatör bağlı öğrencinin tam profilini görür | AC-31.1–31.2 | TC-34.50 | API-E | Bloklu — #22 | e2e/bloklu.spec.ts | Sahiplik kontrolü yetkilendirmeye bağlı |
| FR-36 | M | Firma yalnızca başvuran öğrencinin profilini görür | AC-33.1–33.2 | TC-36.50 | API-E | Bloklu — #22 | e2e/bloklu.spec.ts | Sahiplik kontrolü yetkilendirmeye bağlı |
| FR-14 | M | Yetkinlik, kategori ve sektör CRUD | AC-11.1–11.4 | TC-14.50–14.54; TC-N04.308–N04.310; TC-N06.4, N06.9 | API-E; DB | Kısmi — kategori/sektör yazma uç noktası yok | e2e/yetkinlik.spec.ts; butunluk/benzersizlik.test.ts; butunluk/silme-davranisi.test.ts | Yetkinlik CRUD (oluştur, güncelle, ara, kullanımdaki kaydı silmeme) uçtan uca geçti; kategori ve sektör için API yalnızca okuma (sözleşme 1.2), yazma kuralları yalnız veri tabanında doğrulandı; AC-11.4 rol kısıtı #22 (TC-02.50); ad benzersizliği harf duyarlı (bilinen sınır TC-N04.319) |
| FR-17 | M | Firma profili ve sektör seçimi; sektörsüz firma pozisyon açamaz | AC-14.1–14.5 | TC-17.50–17.54; TC-17.1–17.2 | API-E; DB | Geçti | e2e/firma.spec.ts; butunluk/hesap-firma.test.ts | AC-14.4 (ana sayfa uyarısı) arayüz, TC-N11.50 (#10) |
| FR-18 | M | Firma pozisyon oluşturur, günceller, pasifleştirir | AC-15.1, 15.4, 15.5 | TC-18.1–18.2; TC-38.50; TC-18.51 | DB; API-E | Kısmi — TC-18.51 Bloklu, uç nokta yok | butunluk/basvuru-staj.test.ts; e2e/firma.spec.ts; e2e/bloklu.spec.ts | Pozisyon varsayılanları ve pasif pozisyona başvuru engeli veri tabanında; firma pasifleşince pozisyonların kapanması API'de (TC-38.50) geçti; pozisyon ucu yok (EKS-03) |
| FR-19 | M | Pozisyon için yetkinlik beklentisi tanımlama | AC-15.2–15.3 | TC-19.1–19.2; TC-19.50 | DB; API-E | Kısmi — TC-19.50 Bloklu, uç nokta yok | butunluk/basvuru-staj.test.ts; e2e/bloklu.spec.ts | Aynı yetkinliğin ikinci kez eklenememesi veri tabanında doğrulandı; beklenti ucu yok (EKS-04) |
| FR-20 | M | Başvuru oluşturma, geri çekme, yeniden başvuru | AC-16.1–16.6 | TC-20.1–20.7; TC-20.51 | DB; API-E | Kısmi — TC-20.51 Bloklu, uç nokta yok | butunluk/basvuru-staj.test.ts; e2e/bloklu.spec.ts | Etkin başvuru tekrarı, pasif pozisyon, ret/geri çekme/kapanış sonrası yeniden başvuru veri tabanında geçti; başvuru ucu yok (EKS-05); AC-16.5 (boşluk analizi) TC-24.50 (#12) |
| FR-21 | M | Başvuru kabulü ve aynı işlemde staj oluşturma | AC-17.1–17.4 | TC-21.1–21.5; TC-21.50–21.53 | DB; API-E | Kısmi — firma ret ucu yok | butunluk/basvuru-staj.test.ts; e2e/staj.spec.ts | Kabul + staj (tek işlem), tekrar kabul 409, geçersiz başvuru/tarih 422 uçtan uca geçti; ret yalnızca veri tabanı katmanında (TC-21.5); firma ret ucu API'de yok (EKS-05); AC-17.3/17.4 rol #22 |
| FR-22 | M | Staj durumu ve tarihleri; stajlar silinmez | AC-18.1–18.6 | TC-22.1–22.4; TC-22.50–22.56 | DB; API-E | Geçti | butunluk/basvuru-staj.test.ts; e2e/staj.spec.ts | `05-gereksinimler.md` AC-18.1–18.4 sayar; testler AC-18.5–18.6'yı da izler; AC-18.4 (başka firmanın stajı) rol #22 |
| FR-31 | M | Öğrenci kendi başvurularını listeler | AC-28.1–28.3 | TC-31.1; TC-31.50 | DB; API-E | Kısmi — TC-31.50 Bloklu #11 | butunluk/basvuru-staj.test.ts; e2e/bloklu.spec.ts | Başvuru geçmişinin korunması veri tabanında doğrulandı; liste ucu P2-11 kapsamında |
| FR-33 | M | Aktif pozisyon detayı ve firma profili | AC-30.1–30.2 | TC-33.50 | API-E | Bloklu — #11 | e2e/bloklu.spec.ts | Pozisyon uç noktaları P2-11 kapsamında |
| FR-24 | M | Boşluk analizi (dört sonuç sınıfı) | AC-20.1–20.4 | TC-24.50 | API-E | Bloklu — #12 | e2e/bloklu.spec.ts | Boşluk analizi sorgusu/ucu P2-12 kapsamında |
| FR-25 | M | Pozisyon filtreleme (sektör, firma, yetkinlik, seviye, şekil, şehir) | AC-21.1–21.4 | TC-25.50 | API-E | Bloklu — #11 | e2e/bloklu.spec.ts | Filtre ucu P2-11 kapsamında |
| FR-26 | M | Koordinatör öğrenci filtreleme | AC-22.1–22.2 | TC-26.50 | API-E | Bloklu — #11 | e2e/bloklu.spec.ts | Filtre ucu P2-11 kapsamında |
| FR-27 | M | En çok talep edilen yetkinlikler raporu | AC-23.1–23.4 | TC-27.1–27.7; TC-27.50 | SQL; API-E | Kısmi — API/ekran katmanı TC-27.50 Bloklu #12 | butunluk/rapor-sorgulari.test.ts; e2e/bloklu.spec.ts | Sorgu sonucu (sıralama, sektör filtresi, en sık seviye, pasif pozisyon) geçti; performans TC-N07.1 (Geçti) |
| FR-28 | M | Koordinatör grup yetkinlik boşluğu raporu | AC-24.1–24.4 | TC-28.50 | API-E | Bloklu — #12 | e2e/bloklu.spec.ts | Rapor sorgusu/ucu P2-12 kapsamında |
| FR-30 | M | Öğrenci–sektör karşılaştırması (İK-41 – İK-44) | AC-27.1–27.4 | TC-30.1–30.10; TC-30.50 | SQL; API-E | Kısmi — API/ekran katmanı TC-30.50 Bloklu #12 | butunluk/rapor-sorgulari.test.ts; e2e/bloklu.spec.ts | %30 eşiği, beklenen seviye, onay düzeyi, pasif pozisyon ve İK-47 sorgu düzeyinde geçti; performans TC-N07.2–N07.4 (Geçti) |
| FR-37 | M | Koordinatör hesabı oluşturma, geçici şifre | AC-34.1–34.3 | TC-37.1; TC-37.50 | DB; API-E | Kısmi — TC-37.50 Bloklu #22 | butunluk/hesap-firma.test.ts; e2e/bloklu.spec.ts | `sifre_degistirilmeli` bayrağı ve seed'deki durum doğrulandı; hesap oluşturma ve ilk giriş akışı #22'ye bağlı |

---

## 3. Olmalı (S) ve zaman kalırsa (C) gereksinim matrisi — 11 FR

| FR | Öncelik | Gereksinim (kısa) | AC | TC kimlikleri | Katman | Sonuç | Kanıt | Not |
|---|---|---|---|---|---|---|---|---|
| FR-10 | C | PDF CV yükleme (en çok 5 MB) | AC-08.1–08.3 | — (TC tanımlı değil) | — | Bloklu — uç nokta yok | — | Öğrenci uç noktaları API'de yok |
| FR-13 | S | Firma, stajı olan öğrencinin kaydını onaylar/reddeder | AC-10.1–10.5 | TC-13.1–13.3 | DB | Kısmi — API ucu yok | butunluk/ogrenci-yetkinlik.test.ts | Staj şartı ve gerekçe zorunluluğu veri tabanında geçti; AC-10.5 etkisi TC-30.7 ile doğrulandı; onay ucu ve firma kimliği #22'ye bağlı |
| FR-15 | S | Firma yetkinlik/sektör talebi gönderir | AC-12.1–12.3 | TC-15.1 | DB | Kısmi — API ucu yok | butunluk/hesap-firma.test.ts | Talep varsayılanları doğrulandı; talep uç noktası yok |
| FR-16 | S | Koordinatör talepleri onaylar/reddeder | AC-13.1–13.4 | TC-16.1; TC-N04.313, N04.314 | DB | Kısmi — API ucu yok | butunluk/hesap-firma.test.ts; butunluk/benzersizlik.test.ts | Onaylı talebin tek kayda bağlanması ve reddedilen talebin bağlanamaması doğrulandı; talep ucu yok |
| FR-23 | S | Koordinatör başvuru ve stajları filtreler | AC-19.1–19.2 | TC-22.56 | API-E | Kısmi — başvuru listesi ucu yok | e2e/staj.spec.ts | Staj listesi durum/firma/öğrenci filtresi geçti; koordinatör kapsamı #22, başvuru listesi ucu yok |
| FR-35 | S | Koordinatör kendi profilini günceller | AC-32.1 | — (TC tanımlı değil) | — | Bloklu — uç nokta yok | — | Koordinatör uç noktaları API'de yok |
| FR-38 | S | Hesap pasifleştirme/aktifleştirme | AC-35.1–35.5 | TC-38.50–38.52; TC-N06.14; TC-N06.50 | API-E; DB | Kısmi — AC-35.1–35.3, 35.5 Bloklu | e2e/firma.spec.ts; butunluk/silme-davranisi.test.ts | Firma pasifleştirme/aktifleştirme (AC-35.4, idempotens) geçti; giriş engeli #22; öğrenci/koordinatör hesap uçları yok |
| FR-39 | S | Öğrenciyi başka koordinatöre aktarma | AC-36.1–36.3 | — (TC tanımlı değil) | — | Bloklu — uç nokta yok | — | Öğrenci/koordinatör uç noktaları API'de yok |
| FR-40 | S | Koordinatör kararını geri alma | AC-37.1–37.2 | TC-40.1 | DB | Kısmi — API ucu yok | butunluk/ogrenci-yetkinlik.test.ts | Geri alma veri tabanı düzeyinde doğrulandı |
| FR-41 | S | Firma yalnızca kendi kararını geri alır | AC-38.1–38.2 | TC-41.1 | DB | Kısmi — API ucu yok | butunluk/ogrenci-yetkinlik.test.ts | İK-37 veri tabanında doğrulandı |
| FR-42 | S | Ana sayfa sayaçları ve sektör uyarısı | AC-39.1–39.4, 14.4 | — (TC tanımlı değil) | — | Bloklu — #10 | — | Arayüz ve sayaç ucu yok |

---

## 4. Fonksiyonel olmayan gereksinim (NFR) matrisi — 11 NFR

| NFR | Kategori | Gereksinim (kısa) | TC kimlikleri | Katman | Sonuç | Kanıt | Not |
|---|---|---|---|---|---|---|---|
| NFR-01 | Güvenlik | Parola yalnızca bcrypt hash | TC-N01.1–N01.4 | DB; API-S | Geçti | guvenlik/parola.test.ts | Düz metin parola 0; yanıtlarda `sifre_hash` yok |
| NFR-02 | Güvenlik | Parametreli sorgu | TC-N02.1–N02.4; TC-N02.10–N02.26; TC-N02.30; TC-N02.50–N02.51 | ST; API-S; DB; API-E | Geçti | guvenlik/sql-statik-analiz.test.ts; guvenlik/sql-enjeksiyon.api.test.ts; guvenlik/trigger-search-path.test.ts; e2e/guvenlik.spec.ts | Statik analiz, enjeksiyon yükleri, NUL bayt, trigger `search_path` |
| NFR-03 | Güvenlik | Sunucu tarafı yetkilendirme | TC-N03.50 | API-E | Bloklu — #22 | e2e/bloklu.spec.ts | Rol dışı doğrudan istek testi kimlik doğrulama bekliyor |
| NFR-04 | Veri bütünlüğü | DB düzeyinde PK/FK/UNIQUE/NOT NULL/CHECK | TC-N04.101–N04.125 (FK, 25); N04.201–N04.249 (NOT NULL, 49); N04.301–N04.317, N04.319–N04.320, N04.331–N04.346 (UNIQUE/PK, 35); N04.401–N04.426 (CHECK, 26); N04.701–N04.705 (meta, 5) | DB | Geçti | butunluk/fk.test.ts; not-null.test.ts; benzersizlik.test.ts; check.test.ts; kapsam.test.ts | 140 TC; TC-N04.318 ve TC-N06.13 katalogdan kaldırıldı (TC-20.1/20.2 ve TC-08.5 ile eşli). Bilinen sınırlar: TC-N04.319, N04.320 |
| NFR-05 | Veri bütünlüğü | Çok tablolu işlemler tek transaction | TC-N10.3; TC-N05.50; TC-21.2 | DB; API-E | Geçti | kurulum/temiz-kurulum.test.ts; e2e/firma.spec.ts; butunluk/basvuru-staj.test.ts | Ek kanıt: `firma.api.test.ts` (AK-02, AK-04), `transaction.integration.test.ts` |
| NFR-06 | Veri bütünlüğü | Silme yerine pasifleştirme | TC-N06.1–N06.12, N06.14; TC-N06.50; TC-22.54 | DB; API-E | Geçti | butunluk/silme-davranisi.test.ts; e2e/firma.spec.ts; e2e/staj.spec.ts | 13 silme davranışı + API |
| NFR-07 | Performans | Seed hacminde < 2 sn | TC-N07.1–N07.5; TC-N07.50 | SQL; API-E | Geçti | kurulum/performans.test.ts; e2e/performans.spec.ts | API ölçümleri: firmalar 2 ms, yetkinlikler 2 ms, stajlar 5 ms |
| NFR-08 | Kullanılabilirlik | Türkçe, alan bazlı, teknik ayrıntısız hata | TC-N08.50–N08.58 | API-E | Geçti | e2e/hata-sozlesmesi.spec.ts | Ek kanıt: otomatik hata denetimi (`otomatik-hata-denetimi`) |
| NFR-09 | Gizlilik | Sentetik veri, kişisel veri minimizasyonu | TC-N09.1–N09.6; TC-N09.50 | DB; API-S; API-E | Geçti | guvenlik/veri-minimizasyonu.test.ts; e2e/guvenlik.spec.ts | Seed e-postaları `.example` |
| NFR-10 | Kurulabilirlik | README ile temiz kurulum | TC-N10.1–N10.5; TC-N10.50–N10.53; TC-N10.90 (manuel) | DB; API-E; manuel | Kısmi — manuel temiz makine süre ölçümü bekliyor | kurulum/temiz-kurulum.test.ts; e2e/saglik.spec.ts; e2e/kapi/veritabani-kapisi.spec.ts | Otomatik TC'ler Geçti; TC-N10.90'ın veri tabanı + API adımları Geçti (bkz. `test/03-p2-15-entegrasyon-turu-raporu.md` §7), klon/`npm ci`/15 dk ölçümü P2-17'de |
| NFR-11 | Uyumluluk | Chrome/Firefox'ta M senaryoları | TC-N11.50 | API-E | Bloklu — #10 | e2e/bloklu.spec.ts | Web arayüzü yok |

---

## 5. Özet

### 5.1 "Her M FR ≥ 1 TC ile eşleşmiş" ölçütü

| Ölçüt | Sonuç |
|---|---|
| Toplam FR | 42 (M 31, S 10, C 1) — matristeki satır: 31 + 11 = 42 |
| Zorunlu FR sayısı / ≥1 TC ile eşleşen | 31 / **31** |
| ≥1 TC'si **Geçti** olan M FR | 20 (4 tam geçti + 16 kısmi) |
| Yalnızca Bloklu TC'si olan M FR | 11 |
| NFR sayısı / ≥1 TC ile eşleşen | 11 / 11 |

Ölçüt sağlanmıştır: 31 zorunlu FR'nin tamamı en az bir TC ile eşleşmiştir.

### 5.2 M FR sonuç dağılımı

| Sonuç | Adet | FR'ler |
|---|---|---|
| Geçti | 4 | FR-07, FR-08, FR-17, FR-22 |
| Kısmi | 16 | FR-02, FR-04, FR-05, FR-06, FR-09, FR-11, FR-14, FR-18, FR-19, FR-20, FR-21, FR-27, FR-30, FR-31, FR-32, FR-37 |
| Bloklu | 11 | FR-01, FR-03, FR-29 (#12), FR-12, FR-24 (#12), FR-25 (#11), FR-26 (#11), FR-28 (#12), FR-33 (#11), FR-34, FR-36 |
| **Toplam** | **31** | |

Bloklu FR'lerin bağımlılıkları: #22 → FR-01, FR-03, FR-34, FR-36 · #12 → FR-24, FR-28, FR-29 · #11 → FR-25, FR-26, FR-33 · uç nokta yok → FR-12.

S/C FR'ler (11): Kısmi 7 (FR-13, 15, 16, 23, 38, 40, 41); Bloklu 4 (FR-10, 35, 39 uç nokta yok; FR-42 #10). Geçti 0.

NFR'ler (11): Geçti 8 (N01, N02, N04, N05, N06, N07, N08, N09); Kısmi 1 (N10); Bloklu 2 (N03 #22, N11 #10).

### 5.3 TC düzeyi sayılar (`tc-sonuclari.md`)

| Ölçü | Değer |
|---|---|
| İzlenen TC | 343 (Vitest kaynaklı 269, Playwright kaynaklı 74) |
| Geçti | 317 |
| Kaldı / Kaldı (bilinen hata) | 0 / 0 |
| Bloklu | 26 (#22: 11, #12: 5, #11: 4, #10: 1, uç nokta yok: 5; TC-04.58 sonuç dosyasında #22 altında sayılır) |
| Gerekçesiz atlanan | 0 |
| Manuel (araç dışı) | TC-N10.90 — `tc-sonuclari.md` yalnızca otomatik TC'leri izler |

Not: 26 Bloklu TC'nin tamamı Playwright `fixme` testidir; bağımlılık dağılımı `tc-sonuclari.md` sonuç sütunundan alınmıştır.

### 5.4 Katalog ile gerçek durum arasındaki farklar

| Konu | Uygulama sözleşmesi | Gerçek |
|---|---|---|
| TC-N04.318, TC-N06.13 | Katalogda | Düzeltme ekiyle kaldırıldı; TC-20.1/20.2 ve TC-08.5 ile eşli |
| TC-N02.22–N02.26, TC-N02.51 | Katalogda yok | Eklendi (NUL bayt, tekrarlı parametre, staj yükleri) |
| TC-N04.249, TC-N04.332–N04.346, TC-N04.704–N04.705 | Katalogda yok | Eklendi (ek NOT NULL, PK ve meta testleri) |
| Playwright TC sayısı | 73 | 74 (TC-N02.51 eklendi) |
| FR sınıflaması | FR-14, 20, 21, 27, 30: "tam" (T) | Bu belgede Kısmi: bağlı Bloklu TC (FR-20, 27, 30) veya API'de bulunmayan bölüm (FR-14 kategori/sektör yazma, FR-21 firma ret) nedeniyle |
| `05-gereksinimler.md` AC listeleri | FR-08: AC-06.1–06.2; FR-22: AC-18.1–18.4 | Kullanıcı hikâyelerinde AC-06.3, AC-18.5, AC-18.6 da vardır; testler bunları izler |

---

## 6. Mevcut geliştirici testleri (TC kimliksiz) — ek kanıt

`test-results/tc-sonuclari.md`: izlenmeyen 574 Vitest testi (tümü geçti). Matristeki TC'lere ek kanıt olarak kullanılır.

| Dosya | Test sayısı | İlgili FR/NFR |
|---|---|---|
| `apps/api/test/integration/firma.api.test.ts` | 72 | FR-04, FR-17, FR-38; NFR-05 (AK-02, AK-04), NFR-09 |
| `apps/api/test/integration/yetkinlik.api.test.ts` | 43 | FR-14 |
| `apps/api/test/integration/staj.api.test.ts` | 47 | FR-21, FR-22 |
| `apps/api/test/integration/genel.api.test.ts` | 27 | NFR-08 |
| `apps/api/test/integration/health.api.test.ts` | 8 | NFR-10 |
| `apps/api/test/integration/transaction.integration.test.ts` | 2 | NFR-05 |
| `apps/api/test/integration/lock-timeout.integration.test.ts` | 2 | NFR-05 (eşzamanlılık) |
| `apps/api/test/unit/**` (14 dosya) | 373 | Doğrulama şemaları, hata eşleme, yapılandırma, servis mantığı, test altyapısı korumaları |
