# 02 — P2-14 Parametreli Sorgu ve Veri Minimizasyonu Notu

| Alan | Değer |
|---|---|
| Belge sürümü | v1.0 |
| Hazırlayan | Nilay Sezin Yalçın (Test/Kalite) |
| Tarih | 01.12.2026 |
| İlgili görev | P2-14 (#14) — Güvenli sorgu ve veri minimizasyonu |
| İlgili gereksinimler | NFR-01 (parola saklama), NFR-02 (parametreli sorgu), NFR-09 (gizlilik, sentetik veri) |
| Kaynak koşu | 01.12.2026, temel commit `066862d` (test dosyaları henüz birleştirilmemiş çalışma kopyası); Vitest 1154/1154 geçti |

İlgili belgeler: [Test planı](00-test-plani.md) · [Bütünlük test kayıtları](01-p2-13-butunluk-test-kayitlari.md) · [Test sonuç özeti](05-test-sonuc-ozeti.md) · [İzlenebilirlik matrisi](../09-izlenebilirlik.md)

---

## 1. Amaç ve kapsam

Görev ölçütü: **"Kullanıcı verisi SQL metnine doğrudan birleştirilmiyor; gerçek kişi verisi kullanılmıyor."** Bu not, ölçütün nasıl ve hangi kanıtla karşılandığını kaydeder. Kapsam:

- Uygulama kaynak kodundaki (`apps/api/src`) tüm SQL ifadeleri ve `db/queries/*.sql` dosyaları.
- Çalışan API'ye karşı SQL enjeksiyonu denemeleri (firma, yetkinlik ve staj uçları).
- Yanıt gizliliği, parola saklama, trigger fonksiyonlarının arama yolu (`search_path`).
- Veri minimizasyonu kararları, seed ve test verisinin sentetikliği.

Kapsam dışı: kimlik doğrulama ve yetkilendirme (#22 henüz yok), sızma testi ve yük/stres testi (ders kapsamı dışı).

Testler `apps/api/test/guvenlik/` altındadır ve tamamı gerçek PostgreSQL 16'ya karşı koşar (mock veri tabanı yoktur).

## 2. Yöntem

### 2.1 Parametreli sorgu ilkesi (uygulama biçimi)

Uygulama, kullanıcı verisini yalnızca `$1…$n` parametreleriyle veri tabanına gönderir (ham SQL + `pg`; ORM yoktur). Sözleşmedeki (`docs/api/crud-api.md` §3.2, §3.3, §6.1) kurallar:

- Sorgular `query` / `queryOne` yardımcılarıyla çalışır (`apps/api/src/db/query.ts`).
- Dinamik `SET` listesi `buildSetClause` ile kurulur; sütun adları kodda sabit bir beyaz listeden (`^[a-z_]+$` dize sabitleri) gelir, istemci anahtarı hiçbir zaman SQL'e girmez. Beyaz liste dışı anahtar API'de 422 "Bu alan kabul edilmez" ile reddedilir.
- `LIKE` aramasında `escapeLike`, `%`, `_` ve `\` karakterlerini kaçırır; kullanıcı joker karakter üretemez.
- Sıralama sabittir; istemciden sıralama sütunu alınmaz.

### 2.2 Statik analiz (TypeScript AST)

`apps/api/src` altındaki her dosya TypeScript Compiler API ile **çalıştırılmadan** ayrıştırılır (`helpers/sql-analizor.ts`). Veri tabanına giden SQL ifadesinin **güvenli ifade** olduğu doğrulanır:

- dize sabiti veya yer tutucusuz şablon,
- aynı dosyada `const` ile tanımlı, başlatıcısı güvenli ifade olan tanımlayıcı,
- iki tarafı güvenli `+` birleştirmesi,
- `buildSetClause(...)` sonucunun `.clause` alanı.

Güvensiz sayılanlar: `${...}` içeren şablon, `let` ile yeniden atanan değişken, fonksiyon parametresi, tanınmayan ifade.

**Tanınan sink biçimleri:** `query(db, sql)` / `queryOne(db, sql)` (yeniden adlandırılmış içe aktarma dahil), `<x>.query(sql)` ve `<x>['query'](sql)`, yapı bozmayla alınan `query`, `.call/.apply/.bind` biçimleri (`bind` SQL'i gizlediği için ihlal sayılır), `new Query/Cursor/QueryStream(sql)`, `copyFrom/copyTo(sql)` ve `{ text: sql, values }` nesnesi.

**Fail-closed (kapalı-güvenli) ilke:** `src/db/query` ve `pg` ailesinden içe aktarılan bir bağlama tanınmayan biçimde dokunulursa (değer olarak atama, dizi içinde, dışa aktarma, bilinmeyen üye) bu başlı başına ihlaldir; SQL'in nereye aktığı izlenemediği için "güvenli" varsayılmaz.

**Boş geçiş koruması:** TC-N02.1 en az 20 çağrı bulunduğunu doğrular; tarama hiçbir çağrı bulamasaydı "ihlal yok" anlamsız olurdu. Tek sabit istisna, `src/db/query.ts` içindeki iki sarmalayıcının kendi `text` parametresini iletmesidir (tam 2 istisna; sayısı da test edilir). Asıl SQL'i veren çağıran yer ayrıca denetlenir.

**Analizörün kendisi test edilir** (TC-N02.2): güvenli örnekler ihlal üretmez; `` `…${girdi}` ``, `'…' + req.query.x`, `let` ile atanan SQL, fonksiyon parametresi ve diğer güvensiz biçimler (13 negatif örnek) ihlal olarak yakalanır. Böylece analizör "hep geçer" şeklinde bozulursa test kırılır.

**Bilinen sınır:** Analiz sözdizimseldir, **tür bilgisi kullanmaz**. Bu nedenle bir değerin çalışma zamanında hangi türde olduğu bilinmez; belirsiz her durum ihlal sayılarak güvenli tarafta kalınır (yanlış-pozitif olabilir, yanlış-negatif üretmemesi hedeflenir). Ad haritası dosya geneli ve düzdür (kapsam çözümlemesi yoktur); belirsizlikte ad güvensiz sayılır.

Sorgu dosyaları için ayrıca (TC-N02.4) `db/queries/*.sql` dosyalarının bulunduğu, her birinin en az bir `$n` yer tutucusu içerdiği ve psql değişkeni, `format(` veya `EXECUTE` içermediği doğrulanır. Mevcut `test/unit/sql-guard.test.ts` (`${` taraması) ek kanıt olarak korunmuştur.

### 2.3 Çalışma zamanı enjeksiyon denemeleri

`sql-enjeksiyon.api.test.ts`, Supertest ile gerçek uygulamaya ve gerçek veri tabanına karşı koşar. Yük listesi sabit ve belirlenimcidir (rastgelelik yok), 15 yük içerir. Örnekler: `' OR '1'='1`, `1 OR 1=1`, `1; DROP TABLE firma;--`, `'); DROP TABLE yetkinlik;--`, `1 UNION SELECT sifre_hash FROM kullanici--`, `%' OR ad LIKE '%`, `\'`, `1::int`, `$1`, `pg_sleep(5)`, `' AND (SELECT pg_sleep(5)) IS NULL--`, `--`, `/*`, `true OR true`, `0x31`.

Her denemede ortak ilkeler: yanıt **500 değildir**; yanıt süresi 2 saniyenin altındadır (`pg_sleep` çalışmadı, zaman tabanlı enjeksiyon yok); `firma`, `yetkinlik`, `staj`, `kullanici` tabloları yerindedir ve satır sayıları değişmemiştir; hata yanıtları ayrıca otomatik denetimden geçer (ham SQL, yığın izi, kısıt adı sızıntısı yok). Her yük kategorisinin yanında, aynı ucun geçerli girdiyle 200 döndüğünü gösteren bir **pozitif kontrol** vardır; test boş geçmez.

### 2.4 Yanıt gizliliği

Firma uçlarının (POST, GET liste, GET tekil, PATCH, DELETE) yanıt gövdesi **derinlemesine** taranır: iç içe nesne ve dizilerde yasak anahtar (`sifre`, `sifre_hash`; ayrıca `kullanici_adi`, `eposta`) aranır. Yalnızca üst düzey anahtara bakan bir denetim, iç içe sızıntıyı kaçırırdı (sözleşme §4.0.4).

## 3. Bulgular

Genel sonuç: **sıfır ihlal, sıfır bulgu**. Aşağıdaki tüm kontroller geçti.

| Kontrol | Gereksinim | Yöntem | Sonuç | Kanıt TC |
|---|---|---|---|---|
| Kaynak koddaki SQL ifadeleri sabit | NFR-02 | TypeScript AST statik analizi, fail-closed; en az 20 çağrı, 2 gerekçeli istisna | Geçti — ihlal yok | TC-N02.1 |
| Statik analizörün doğruluğu | NFR-02 | Satır içi güvenli ve güvensiz örnekler (13 negatif) | Geçti | TC-N02.2 |
| `buildSetClause` beyaz listesi sabit | NFR-02 | 2. argüman değerleri `^[a-z_]+$` dize sabiti olan `const` nesne | Geçti | TC-N02.3 |
| Sorgu dosyaları yalnızca `$n` kullanır | NFR-02 | `db/queries/*.sql` taraması; psql değişkeni, `format(`, `EXECUTE` yok | Geçti | TC-N02.4 |
| Arama parametresindeki yük düz metin | NFR-02 | 15 yük × `GET /yetkinlikler?ara=`; 200 (boş) veya 422, tablolar sağlam | Geçti | TC-N02.10 |
| Sayısal ve sabit değerli sorgu parametreleri | NFR-02 | 15 yük × `kategori_id`, `aktif`, `durum`, `firma_id`, `ogrenci_id`, `limit`, `offset` (üç liste ucu); 422 | Geçti | TC-N02.11 – 14 |
| Yol parametresi (`:id`) | NFR-02 | 15 yük × firma, yetkinlik, staj; 400 `GECERSIZ_ISTEK` | Geçti | TC-N02.15 |
| Bilinmeyen sıralama parametresi yok sayılır | NFR-02 | `?siralama`, `?sort`, `?order` yükleri; yanıt sabit sıralamayla aynı | Geçti | TC-N02.16 |
| Yazma uçlarında yük veri olarak saklanır | NFR-02 | `POST /yetkinlikler` `'); DROP TABLE yetkinlik;--`: 16 tablo yerinde, 1 yeni satır; `POST /firmalar` ad/açıklama yükleri aynen saklanır, `kullanici_adi` yükleri 422 | Geçti | TC-N02.17, 18 |
| Sütun adı enjeksiyonu (PATCH) | NFR-02 | `{"ad = 'x', sifre_hash": …}`, `{"sifre_hash": …}`, `{"rol": …}`; 422 "Bu alan kabul edilmez", veri değişmez; `PATCH /stajlar` `durum` yükü 422 | Geçti | TC-N02.19, 20 |
| LIKE jokerleri düz karakter | NFR-02 | `ara=%` ve `ara=_` yalnızca adında gerçek karakter olan kaydı bulur | Geçti | TC-N02.21 |
| NUL bayt (`\u0000`) yükleri | NFR-02 | Sorgu, JSON gövde, anahtar adı, yol; 500 yok, 422/400/200 | Geçti | TC-N02.22 |
| Dizi ve tekrarlı parametreler | NFR-02 | `ara[]=x`, `ara=a&ara=b` ve diğer parametreler; 422 veya yok sayılır, asla 500 | Geçti | TC-N02.23 |
| JSON tip karmaşası | NFR-02 | Metin alanına nesne/dizi/sayı/bool/null; sayısal alana metin, ondalık, eksi, taşma; `1e999`; satır eklenmez | Geçti | TC-N02.24 |
| Çok uzun girdi | NFR-02 | 10.000 karakterlik sorgu/gövde alanları 422, 200 KB gövde 413; süre sınırı aşılmaz | Geçti | TC-N02.25 |
| Kapsanmayan yazma uçları | NFR-02 | `POST /stajlar`, `PATCH /stajlar`, `PATCH/DELETE /yetkinlikler`, `aktiflestir`; yükler veri olarak saklanır veya 422/400, satır silinmez | Geçti | TC-N02.26 |
| Uçtan uca enjeksiyon ve NUL denemesi | NFR-02 | Derlenmiş API'ye ayrı süreç olarak, gerçek HTTP; 500 yok, veri değişmez | Geçti | TC-N02.50, 51 (Playwright) |
| Trigger fonksiyonlarında `search_path` sabit | NFR-02 | `pg_proc`: public şemadaki tüm plpgsql/sql fonksiyonları ve trigger'ların başvurduğu tüm fonksiyonlar `search_path=public, pg_temp` | Geçti | TC-N02.30 |
| Parola bcrypt ile saklanır | NFR-01 | Kayıt sonrası `sifre_hash` bcrypt (maliyet 10) biçiminde, düz parolayı içermez, `compare` doğru/yanlışı ayırır | Geçti | TC-N01.1 |
| Seed parolaları bcrypt | NFR-01 | Seed'deki tüm `sifre_hash` değerleri bcrypt biçiminde; hiçbiri düz parola değil | Geçti | TC-N01.2 |
| Yanıtlarda parola/hash yok | NFR-01 | Firma uçlarının tüm yanıtlarında derin anahtar araması | Geçti | TC-N01.3 |
| Parola benzeri başka sütun yok | NFR-01 | `information_schema`: `sifre_hash` dışında parola benzeri sütun yok | Geçti | TC-N01.4 |
| Şemada kişisel veri sütunu yok | NFR-09 | Sütun adları yasak listeyle (alt dize, harf duyarsız) karşılaştırılır | Geçti | TC-N09.1 |
| Seed e-postaları sentetik | NFR-09 | Hepsi `@ornek-universite.example` veya `*.example`/`*.example.com` | Geçti | TC-N09.2 |
| Seed web siteleri sentetik | NFR-09 | Dolu `web_sitesi` değerleri `.example`/`.example.com` | Geçti | TC-N09.3 |
| Seed'de TC kimlik/telefon deseni yok | NFR-09 | Tüm metin sütunlarında 11 haneli TC kimlik ve cep telefonu deseni aranır | Geçti | TC-N09.4 |
| Firma yanıtında `kullanici_adi` ve `eposta` yok | NFR-09 | Firma uçlarının tüm yanıtlarında derin anahtar araması | Geçti | TC-N09.5 |
| Test verisi sentetik | NFR-09 | `apps/api/test` ve `tests/e2e` altındaki tüm e-posta desenleri `.example` | Geçti | TC-N09.6 |

## 4. Veri minimizasyonu kararları

Prensip: bir alan, bir işlevsel gereksinimi karşılamak için gerekmiyorsa **tutulmaz**. Şema ve API bu ilkeye göre tasarlanmıştır; kararlar TC-N09.1 ile makine tarafından denetlenir (yasak sütun adları: `tc`, `tckn`, `tc_kimlik`, `kimlik_no`, `telefon`, `tel`, `gsm`, `cep`, `adres`, `dogum_tarihi`, `cinsiyet`, `iban`).

| Kişisel alan | Karar | Gerekçe |
|---|---|---|
| T.C. kimlik numarası | **Tutulmaz** | Hiçbir FR'nin ihtiyacı yok; öğrenci, öğrenci numarasıyla tanımlanır. Sızması halinde en yüksek zarar. NFR-09 açıkça yasaklar. |
| Telefon | **Tutulmaz** | İletişim, ders kapsamında sistem dışında yürür; yetkinlik haritası için gerekmez. |
| Adres | **Tutulmaz** | Firma için yalnızca `sehir` tutulur (sektör/konum filtreleme için yeterli); öğrenci için hiçbir konum alanı yoktur. |
| Doğum tarihi, cinsiyet, IBAN | **Tutulmaz** | İşlevsel karşılığı yok. |
| Kullanıcı adı ve e-posta | Tutulur (giriş kimliği) | **Firma yanıtında döndürülmez** (TC-N09.5); hesap bilgisi, firma profili verisinden ayrıdır. |
| Parola | Yalnızca bcrypt özeti (`sifre_hash`) | Düz parola hiçbir yerde saklanmaz ve yanıta girmez (TC-N01.x). |

**Seed verisi tamamen sentetiktir.** Kişi adları uydurmadır, e-postalar RFC 2606 ile ayrılmış `.example` alan adlarını kullanır (`@ornek-universite.example`, `*.example.com`), web siteleri `.example`/`.example.com`'dur, seed'de TC kimlik veya telefon deseni bulunmaz (TC-N09.2 – 4).

**Test verisi politikası:** Testlerde yalnızca sentetik veri kullanılır; e-postalar `.example` alanlıdır (TC-N09.6 bunu `apps/api/test` ve `tests/e2e` genelinde tarar). Gerçek kişiye ait veri, gerçek e-posta veya gerçek parola hiçbir testte yer almaz. Testler yalnızca `_test`/`_e2e` ile biten yerel veri tabanlarına bağlanır; bağlantı bilgileri git dışındaki `.env` dosyasındadır, belgelerde yer almaz.

## 5. Açık riskler ve öneriler

| # | Risk / öneri | Etki | Öneri |
|---|---|---|---|
| 1 | **Kimlik doğrulama ve yetkilendirme yok (#22, kapsam dışı).** Tüm uçlar kimliksiz erişilebilir; bu yüzden API yalnızca loopback adresinde başlar ve production modunda başlamaz. Rol ve sahiplik testleri (FR-01, FR-02, FR-03, FR-37, NFR-03) "Bloklu — #22" olarak izlenir. | Yüksek (canlıya alınamaz) | #22 tamamlanınca bloklu TC'ler etkinleştirilecek; o zamana kadar dış ağa açılmaz. |
| 2 | **Test veri tabanları için yetki daraltma (güvenlik denetimi O-1).** Test altyapısı veri tabanı oluşturup sildiği için CREATEDB yetkili bir rol kullanır; yerelde bu rol veri tabanı sahibi (superuser) olabilir. İsim ve yerel sunucu kapıları yanlışlıkla silmeyi engeller, ancak yetki kendisi geniştir. | Düşük–Orta | Testler için **superuser olmayan, yalnızca CREATEDB yetkili** ayrı bir rol kullanılması önerilir. |
| 3 | **`pg` içe aktarımının derleme zamanında sınırlanması.** Statik analiz bu testte koşar; aynı garantiyi derleme zamanında vermek için ESLint `no-restricted-imports` ile `pg` yalnızca `src/db/**` içine, `src/db/query` yalnızca repository dosyalarına izinli kılınabilir. | Düşük (savunma derinliği) | Lider kararıyla ESLint yapılandırmasına eklenmesi önerilir. |
| 4 | **`npm audit` — tek kritik bulgu: `cross-spawn` 7.0.0 – 7.0.6** (GHSA-ghv9-86vm-4v8m, yalnızca Windows'ta toplu iş dosyası çalıştırılırken komut enjeksiyonu). Paket `eslint` üzerinden gelen bir **geliştirme bağımlılığıdır**, üretimde yoktur ve bu çalışmayla eklenmedi: kilit dosyasında önceden mevcuttu. CI "Güvenlik" job'ı `npm audit --omit=dev` ile yalnızca üretim bağımlılıklarını denetlediğinden bu bulgu job'ı düşürmez. | Düşük (yalnızca geliştirme, yalnızca Windows) | `npm audit fix` ile bağımlılık güncellemesi ayrı bir PR'da yapılabilir; test kapsamında kod değiştirilmedi. |
| 5 | Statik analiz tür bilgisi kullanmaz (Bölüm 2.2). | Düşük | Belirsizlik ihlal sayıldığı için güvenli tarafta; ihlal çıkarsa gerekçeli istisna olarak belgelenir. |
| 6 | Sızma testi, yük/stres ve zamanlama yan kanalları kapsam dışıdır. | — | Ders kapsamı dışında. |

## 6. Ölçüt karşılama beyanı

**"Kullanıcı verisi SQL metnine doğrudan birleştirilmiyor; gerçek kişi verisi kullanılmıyor."** — **Karşılanmıştır.**

| Ölçüt | Kanıt |
|---|---|
| Kullanıcı verisi SQL metnine doğrudan birleştirilmiyor | Statik analiz: `apps/api/src` genelinde tüm SQL ifadeleri sabit, sıfır ihlal (TC-N02.1 – 4, N02.30); çalışma zamanında 15 yük kategorisi tüm uçlarda zararsız: 500 yok, tablolar sağlam, yük veri olarak saklanır (TC-N02.10 – 26, N02.50 – 51) |
| Gerçek kişi verisi kullanılmıyor | Şemada kişisel veri sütunu yok (TC-N09.1); seed ve test verisi tamamen sentetik, `.example` alan adlı (TC-N09.2 – 4, N09.6); TC kimlik, telefon ve adres tutulmaz |
| Parola güvenliği (ek) | bcrypt özeti; düz parola ve hash yanıta girmez (TC-N01.1 – 4) |

Açık riskler Bölüm 5'te kayıtlıdır; hiçbiri bu ölçütün karşılanmasını engellemez. Komutlar: `npm run test:guvenlik` (Vitest) ve `npm run test:e2e` (Playwright TC-N02.50 – 51); ayrıntı için bkz. [05](05-test-sonuc-ozeti.md).
