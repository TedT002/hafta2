# Başvuru ve Öğrenci Kaydı API Sözleşmesi

| Alan | Değer |
|---|---|
| Belge sürümü | v1.1 |
| Hazırlayan | Geliştirici — Tarık Kılıç |
| Tarih | 02.12.2026 |
| Kapsam | Başvuru oluşturma, geri çekme, firma reddi, başvuru listeleme; öğrenci kaydı ve koordinatör ataması |
| Gereksinimler | FR-20 (ana), FR-21 (ret), FR-31, FR-04 · AC-16.1–16.4, AC-17.2, AC-25.1, AC-25.3, AC-25.4 |
| İş kuralları | İK-18, İK-19, İK-20, İK-21, İK-33, İK-51 |
| Bağlayıcı kaynaklar | `db/schema.sql`, `docs/06-veri-sozlugu.md`, `docs/05-gereksinimler.md`, `docs/03-kullanici-hikayeleri.md`, `docs/api/crud-api.md` |

**v1.1 değişiklik notu (#22 PR-3).** KIRICI DEĞİŞİKLİK: `POST /basvurular` gövdesinden `ogrenci_id` kaldırıldı; başvuran oturumdaki öğrencidir ve alan gönderilirse 422 "Bu alan kabul edilmez" döner. `GET /basvurular` ve `GET /basvurular/:id` rol kapsamlıdır (koordinatör yalnızca bağlı öğrencilerinin başvurularını görür, İK-27; önceki "koordinatör hepsi" ifadesi veri sözlüğüyle çeliştiği için kaldırıldı). `geri-cek` ve `reddet` sahiplik denetimi kilit sonrası yapılır; başkasının başvurusu 404 "Başvuru bulunamadı" döner (durumu sızmaz). Ayrıntı: `docs/api/kimlik-ve-yetki-api.md` 6.

Bu belge `docs/api/crud-api.md` sözleşmesinin tamamlayıcısıdır. Zarf, sayfalama, hata biçimi (4.0, 5.x), güvenlik (6.x) ve dinamik SQL kuralları (3.3) aynen geçerlidir; burada yalnızca farklar ve yeni uçlar yazılır. Yeni hata kodu eklenmemiştir; mevcut kodlar (crud-api 5.2) kullanılır. crud-api 1.2'de "kapsam dışı" bırakılan başvuru uçları bu belgeyle tanımlanır. Başvurunun KABULÜ ve staj oluşturma `POST /api/v1/stajlar` (crud-api 4.3.3) ucunda kalır; bu belge onu değiştirmez.

---

## 1. Uç nokta özeti

| Metot ve yol | Amaç | Yetki kuralı | Başarı |
|---|---|---|---|
| `POST /api/v1/basvurular` | Pozisyona başvuru oluştur | `OGRENCI_KENDISI` | 201 |
| `GET /api/v1/basvurular` | Başvuruları filtreli listele | `KAPSAMLI_OKUMA` | 200 |
| `GET /api/v1/basvurular/:id` | Tek başvuru | `KAPSAMLI_OKUMA` | 200 |
| `POST /api/v1/basvurular/:id/geri-cek` | Beklemedeki başvuruyu geri çek | `OGRENCI_KENDISI` | 200 |
| `POST /api/v1/basvurular/:id/reddet` | Firma gerekçeli ret | `FIRMA_SAHIBI` | 200 |
| `POST /api/v1/ogrenciler` | Öğrenci kaydı (hesap + profil + koordinatör ataması) | `HERKESE_ACIK` | 201 |

Kimlik doğrulama ve yetkilendirme uygulanmıştır (`docs/api/kimlik-ve-yetki-api.md`): her rotada `authorize('<KURAL>')` zorunludur; aktör (öğrenci, firma, koordinatör) yalnızca oturumdan gelir, gövdeden alınmaz. Kayıt ucu (`POST /ogrenciler`) kimliksizdir ve hız sınırlıdır.

### 1.1 Yol kararları

- `POST /ogrenciler` seçildi (`/ogrenciler/kayit` değil). Gerekçe: firma kaydı `POST /firmalar` ile koleksiyona POST biçimindedir; öğrenci kaydı da aynı kalıpta tutarlıdır. `GET /ogrenciler` (koordinatör filtre listesi) ile aynı yolu paylaşır ama metotlar ayrıdır. Rapor router'ındaki `/ogrenciler/:ogrenciId/sektorler/...` yolları kök altında tam yolla tanımlıdır ve `/ogrenciler` kök yoluyla çakışmaz.
- `/ogrenciler` kökünde artık `GET` ve `POST` vardır; diğer metotlar 405 ve `Allow: GET, POST` döner.
- Başvuru durum geçişleri (`geri-cek`, `reddet`) `PATCH` yerine eylem alt kaynağı olarak `POST` ile yapılır. Gerekçe: her eylemin kendi kuralı, gövdesi ve hata kümesi vardır (ret gerekçesi zorunlu, geri çekme gövdesiz); tek bir `PATCH {durum}` ucu kabul/kapanma gibi bu uçların sahip olmadığı durumları da yanlışlıkla açardı. Kabul `POST /stajlar`, `kapandi` ise staj durumundan (İK-51) oluşur; bu iki durum bu uçlardan ulaşılamaz.
- `POST /ogrenciler` yanıtında `Location` başlığı yoktur: tekil öğrenci okuma ucu (`GET /ogrenciler/:id`) tanımlı olmadığı için var olmayan bir yola işaret etmek yanıltıcı olurdu.

---

## 2. Başvuru nesnesi (BasvuruDTO)

```json
{
  "basvuru_id": 14,
  "durum": "beklemede",
  "basvuru_tarihi": "2026-12-02T08:30:00.000Z",
  "karar_tarihi": null,
  "karar_aciklama": null,
  "ogrenci": { "ogrenci_id": 4, "ad": "Elif", "soyad": "Yılmaz", "ogrenci_no": "2021001" },
  "pozisyon": { "pozisyon_id": 2, "baslik": "Backend Stajyeri" },
  "firma": { "firma_id": 1, "ad": "Örnek Yazılım A.Ş." },
  "staj": null
}
```

- `durum`: `beklemede` | `kabul` | `ret` | `geri_cekildi` | `kapandi`.
- `karar_tarihi` yalnızca firma kararı (kabul/ret) ve `kapandi` durumunda doludur; `geri_cekildi` iken `null` (şema `ck_basvuru_karar_tarihi`).
- `karar_aciklama`: firmanın notu veya ret gerekçesi (FR-31: reddedilen başvuruda gerekçe görünür). Pozisyon kapatma kaynaklı toplu retlerde "Pozisyon kapatıldı" (İK-48).
- `staj`: başvurunun stajı varsa `{ "staj_id": 5, "durum": "planlandi" }`, yoksa `null` (FR-31: kabul edilenlerde staj durumu görünür).
- Öğrenci e-posta/kullanıcı adı, firma kullanıcı bilgisi yanıtta yoktur (crud-api 4.0.4).

Ortak hata durumları: geçersiz `:id` biçimi 400 `GECERSIZ_ISTEK`; INTEGER aralığı dışı veya olmayan başvuru 404 `KAYIT_BULUNAMADI` ("Başvuru bulunamadı").

---

## 3. `POST /api/v1/basvurular` — başvuru oluşturma

Gereksinim: FR-20, AC-16.1, AC-16.2, AC-16.3 · İK-18, İK-19.

Gövde (zod, `.strict()`). `ogrenci_id` gövdede YOKTUR: başvuran oturumdaki öğrencidir (`OGRENCI_KENDISI`); gönderilirse 422 `ogrenci_id`: "Bu alan kabul edilmez".

| Alan | Tip | Zorunlu | Kural | Veri tabanı karşılığı |
|---|---|---|---|---|
| `pozisyon_id` | integer | evet | 1..2147483647 | `basvuru.pozisyon_id`, FK `fk_basvuru_pozisyon` |

Servis akışı (tek transaction):

1. Pozisyon satırı `FOR SHARE` ile kilitlenir ve pozisyonun ve firma hesabının aktifliği okunur. Pozisyon yoksa 422 `pozisyon_id`: "Seçilen pozisyon bulunamadı".
2. Pozisyon pasifse 422 `IS_KURALI_IHLALI`, `pozisyon_id`: "Pasif pozisyona başvuru yapılamaz." (İK-18). Firma hesabı pasifse 422 `IS_KURALI_IHLALI`, `pozisyon_id`: "Pasif firmanın pozisyonuna başvuru yapılamaz."
3. `INSERT INTO basvuru (ogrenci_id, pozisyon_id)`: `ogrenci_id` oturumdan, `durum` varsayılanı `beklemede`.
4. Etkin (beklemede/kabul) başvuru varsa `uq_basvuru_etkin` kısmi benzersiz indeksi 409 `BENZERSIZ_CAKISMA` üretir, `pozisyon_id`: "Bu pozisyona etkin bir başvurunuz var" (AC-16.2).
5. Yanıt, aynı bağlantıda JOIN ile okunur.

Yeniden başvuru (İK-19): önceki başvuru `ret`, `geri_cekildi` veya `kapandi` ise kısmi indeks onu saymaz; yeni satır eklenir ve eski kayıt geçmiş olarak kalır. Önceki başvuru `beklemede` veya `kabul` iken ikinci başvuru 409 alır.

Yarış koşulları ve kilit stratejisi:

- Aynı öğrencinin iki eşzamanlı başvurusu: ön kontrol (SELECT) yapılmaz; tek kapı `uq_basvuru_etkin` indeksidir. İkinci INSERT, birincinin commit'ini bekler ve 409 alır. Ön kontrol yapılsaydı iki işlem de "yok" görüp yarışırdı.
- Pozisyon pasifleştirme ile başvuru yarışı: pozisyon satırı `FOR SHARE` tutulduğu için firma/pozisyon pasifleştirmenin `UPDATE pozisyon` ifadesi başvuru commit'ine kadar bekler; sonrasında toplu ret (İK-48) bu başvuruyu da görür. Pasifleştirme önce commit olursa İK-18 kontrolü başvuruyu reddeder. Bekleyen başvuru pasif pozisyonda kalamaz. Şema trigger'ı (`fn_ik18_aktif_pozisyon_kontrol`) aynı kontrolü son savunma olarak yapar.
- Kilit sırası firma pasifleştirmesindeki sırayla çakışmaz (pasifleştirme kullanıcı → pozisyon, başvuru yalnızca pozisyon kilitler); kilitlenme (deadlock) oluşmaz.

Yanıt 201: `BasvuruDTO`, `Location: /api/v1/basvurular/{basvuru_id}`.

Hatalar:

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 422 | `DOGRULAMA_HATASI` | Alan doğrulaması; bilinmeyen alan (ör. `durum`, `karar_tarihi`) "Bu alan kabul edilmez" |
| 422 | `DOGRULAMA_HATASI` | `pozisyon_id`: "Seçilen pozisyon bulunamadı" |
| 422 | `DOGRULAMA_HATASI` | `ogrenci_id` gönderildi: "Bu alan kabul edilmez" |
| 422 | `IS_KURALI_IHLALI` | `pozisyon_id`: "Pasif pozisyona başvuru yapılamaz." (İK-18) |
| 422 | `IS_KURALI_IHLALI` | `pozisyon_id`: "Pasif firmanın pozisyonuna başvuru yapılamaz." |
| 409 | `BENZERSIZ_CAKISMA` | `pozisyon_id`: "Bu pozisyona etkin bir başvurunuz var" (AC-16.2) |
| 413 | `ICERIK_COK_BUYUK` | Gövde 100 KB üstü |

---

## 4. `GET /api/v1/basvurular` ve `GET /api/v1/basvurular/:id`

Gereksinim: FR-31 (öğrencinin başvuruları, geçmiş dahil), AC-17.3 (firmanın gelen başvuruları; firma kapsamı oturumdan zorlanır).

Sorgu:

| Parametre | Tip | Kural |
|---|---|---|
| `limit`, `offset` | — | crud-api 4.0.2 |
| `ogrenci_id` | integer | 1..2147483647 (opsiyonel) |
| `pozisyon_id` | integer | 1..2147483647 (opsiyonel) |
| `firma_id` | integer | 1..2147483647 (opsiyonel) |
| `durum` | enum | `beklemede` \| `kabul` \| `ret` \| `geri_cekildi` \| `kapandi` (opsiyonel) |

- Filtreler birlikte uygulanır (AND). Sıralama: `basvuru_id DESC` (en yeni önce; sabit ve belirlenimci).
- Tek sorgu: başvuru ⋈ öğrenci ⋈ pozisyon ⋈ firma, `LEFT JOIN staj`. Döngü içinde sorgu yoktur (N+1 yok).
- Yanıt 200: `{ veri: BasvuruDTO[], sayfalama }`. Filtre eşleşmezse boş liste.
- Hatalar: 422 (sorgu doğrulama). Tekil uçta 400, 404.
- Kapsam notu: öğrencinin yalnızca kendi başvurularını, firmanın yalnızca kendi pozisyonlarına gelenleri görmesi (IDOR koruması) oturumdan zorlanır (`docs/api/kimlik-ve-yetki-api.md` 6.6); istemciden gelen filtreler kapsamı genişletemez.

---

## 5. `POST /api/v1/basvurular/:id/geri-cek` — geri çekme

Gereksinim: FR-20, AC-16.4 · İK-21.

Gövde yoktur (boş gövde veya `{}` kabul edilir; başka alan 422). Öğrenci kimliği oturumdan alınır ve başvurunun sahibi olduğu kilit sonrası doğrulanır.

Servis akışı (tek transaction):

1. `SELECT ... FOR UPDATE` ile başvuru kilitlenir. Yoksa 404.
2. `durum <> 'beklemede'` ise 409 `DURUM_CAKISMASI`: "Yalnızca beklemedeki başvuru geri çekilebilir (başvurunun durumu: {durum})." Karar verilmiş (`kabul`, `ret`), `kapandi` ve zaten `geri_cekildi` olan başvurular bu kapsamdadır.
3. `UPDATE basvuru SET durum = 'geri_cekildi'`. `karar_tarihi` ve `karar_aciklama` değişmez (`null` kalır; şema kuralı).
4. Güncel başvuru okunur.

Kilit gerekçesi: firmanın kabulü (`POST /stajlar`) aynı satırı `FOR UPDATE` kilitler. İki işlem eşzamanlı gelirse ikincisi birincinin sonucunu görür ve 409 alır; hem "geri çekildi" hem "kabul + staj" durumu oluşamaz.

Yanıt 200: `BasvuruDTO` (`durum: "geri_cekildi"`). Yeniden başvuru serbesttir (bölüm 3).

Hatalar: 400, 404, 409 `DURUM_CAKISMASI`, 422 (gövdede bilinmeyen alan).

---

## 6. `POST /api/v1/basvurular/:id/reddet` — firma reddi

Gereksinim: FR-21, AC-17.2 · İK-14, İK-20.

Gövde (zod, `.strict()`):

| Alan | Tip | Zorunlu | Kural | Veri tabanı karşılığı |
|---|---|---|---|---|
| `karar_aciklama` | string | evet | trim sonrası 1–2000 karakter; çok satırlı (`\n`, `\r`, `\t` serbest); boş veya yalnızca boşluk reddedilir | `basvuru.karar_aciklama` TEXT (ret gerekçesi) |

Servis akışı (tek transaction):

1. `SELECT ... FOR UPDATE` ile başvuru kilitlenir. Yoksa 404.
2. `durum <> 'beklemede'` ise 409 `DURUM_CAKISMASI`: "Yalnızca beklemedeki başvuru reddedilebilir (başvurunun durumu: {durum})."
3. `UPDATE basvuru SET durum = 'ret', karar_tarihi = now(), karar_aciklama = $2`.
4. Staj kaydı OLUŞTURULMAZ (AC-17.2). Başvurunun stajı olmadığı için yanıtta `staj: null` döner.
5. Güncel başvuru okunur.

Firmanın yalnızca kendi pozisyonlarına gelen başvurulara karar vermesi (İK-20) oturumdan zorlanır; başka firmanın başvurusu 404 döner. Firma pasif olsa da bekleyen başvuruların reddi serbesttir (firma pasifleştirme zaten tümünü reddeder; tek tek ret zararsızdır).

Yanıt 200: `BasvuruDTO` (`durum: "ret"`, `karar_tarihi` dolu, `karar_aciklama` gerekçe).

Hatalar:

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 400 | `GECERSIZ_ISTEK` | Geçersiz `:id` |
| 404 | `KAYIT_BULUNAMADI` | "Başvuru bulunamadı" |
| 409 | `DURUM_CAKISMASI` | Başvuru beklemede değil |
| 422 | `DOGRULAMA_HATASI` | `karar_aciklama` eksik/boş: "Bu alan zorunludur" / "Bu alan boş olamaz"; 2000 üstü; geçersiz karakter |

---

## 7. `POST /api/v1/ogrenciler` — öğrenci kaydı

Gereksinim: FR-04, AC-25.1, AC-25.3, AC-25.4 · İK-33 · NFR-05. Kayıt formunda koordinatör rolü yoktur: `rol` gövdede kabul edilmez (422) ve her zaman `ogrenci` yazılır.

Gövde (zod, `.strict()`). Parola, e-posta ve kullanıcı adı kuralları firma kaydıyla (crud-api 4.1.3) birebir aynıdır ve aynı şema bileşenlerinden gelir:

| Alan | Tip | Zorunlu | Kural | Veri tabanı karşılığı |
|---|---|---|---|---|
| `kullanici_adi` | string | evet | crud-api 4.1.3: `^[a-z0-9](?:[a-z0-9_-]\|\.(?!\.)){1,48}[a-z0-9]$` (3–50) | `kullanici.kullanici_adi`; `uq_kullanici_kullanici_adi` |
| `eposta` | string | evet | e-posta biçimi, 1–255 | `kullanici.eposta`; `uq_kullanici_eposta` |
| `sifre` | string | evet | en az 8 karakter; UTF-8 olarak en fazla 72 bayt; trim edilmez | yalnızca bcrypt hash: `kullanici.sifre_hash` |
| `ogrenci_no` | string | evet | trim sonrası 1–20 karakter | `ogrenci.ogrenci_no` VARCHAR(20); `uq_ogrenci_ogrenci_no` |
| `ad` | string | evet | trim sonrası 1–50 | `ogrenci.ad` VARCHAR(50) |
| `soyad` | string | evet | trim sonrası 1–50 | `ogrenci.soyad` VARCHAR(50) |
| `bolum` | string | evet | trim sonrası 1–100 | `ogrenci.bolum` VARCHAR(100) |
| `sinif` | integer | evet | 1..4 | `ogrenci.sinif`; `ck_ogrenci_sinif` |

`koordinator_id`, `aktif_mi`, `rol`, `hakkimda`, `cv_dosya_yolu` kabul edilmez (422 "Bu alan kabul edilmez"): koordinatör yalnızca otomatik atanır (İK-33, İK-34).

Servis akışı:

1. zod doğrulaması.
2. Parola hash'i (`bcrypt`, `BCRYPT_ROUNDS`) transaction DIŞINDA hesaplanır.
3. `withTransaction`:
   a. `INSERT INTO kullanici` (`rol = 'ogrenci'`, `aktif_mi = TRUE`, `sifre_degistirilmeli = FALSE`). Kullanıcı adı/e-posta çakışması burada 409 verir.
   b. Aktif koordinatörlerin satırları `koordinator_id` artan sırada `FOR UPDATE` ile kilitlenir (bölüm 7.1). Hiç satır dönmezse 422 `IS_KURALI_IHLALI`: "Şu anda öğrenci kaydı alınamıyor" ve transaction geri alınır; 3a'da eklenen kullanıcı satırı da kalmaz (AC-25.4).
   c. Atama sorgusu: aktif koordinatörler arasında, hesabı aktif öğrenci sayısı en az olan; eşitlikte en küçük `koordinator_id`.
   d. `INSERT INTO ogrenci` (seçilen `koordinator_id`). `ogrenci_no` çakışması 409 verir ve 3a geri alınır.
4. Commit sonrası yanıt okunur.

### 7.1 Atama kuralı ve kilit stratejisi

**Kural (İK-33).** Öğrenci, aktif öğrencisi en az olan aktif koordinatöre atanır.

- "Aktif koordinatör": koordinatörün `kullanici.aktif_mi = TRUE` olması.
- "Aktif öğrenci sayısı": o koordinatöre bağlı, hesabı `aktif_mi = TRUE` olan öğrenci sayısı. Pasif öğrenciler sayılmaz. Öğrencisi olmayan koordinatörün sayısı 0'dır (AC-34.3: yeni koordinatör öncelik alır).
- **Eşitlik kuralı (veri sözlüğü İK-33):** "eşitlikte en önce oluşturulan koordinatör". `koordinator` tablosunda oluşturma zamanı sütunu yoktur; `koordinator_id` kimlik sütunu üretim sırasını izlediği için en küçük `koordinator_id` en önce oluşturulandır. Sıralama: `aktif_ogrenci_sayisi ASC, koordinator_id ASC`. Böylece sonuç belirlenimcidir (rastgelelik veya fiziksel satır sırası yoktur).

**Kilit stratejisi.** Atama "say, en azı seç, ekle" üç adımlıdır. Kilitsiz çalışırsa iki eşzamanlı kayıt aynı sayıları görür, ikisi de aynı koordinatörü seçer ve dağılım bozulur (kayıp güncelleme benzeri). Çözüm: sayımdan ÖNCE aktif koordinatör satırlarının tümü `SELECT ... FOR UPDATE` ile, `ORDER BY koordinator_id` sırasıyla kilitlenir.

- İkinci kayıt, birincinin commit'ine kadar bu kilitte bekler; kilidi aldığında yeni bir ifadeyle sayıma başlar (READ COMMITTED) ve birincinin eklediği öğrenciyi görür.
- Tüm kayıtlar kilitleri aynı sırada (artan `koordinator_id`) aldığı için kilitlenme (deadlock) oluşmaz.
- Advisory lock yerine satır kilidi seçildi: kilit, korunan veriyle (koordinatör satırı) aynı yerdedir ve koordinatör pasifleştirme/aktarma işlemleri aynı satırı kilitleyerek kayıtla doğru sıralanabilir. Bu uçlar henüz yoktur; yazıldıklarında İK-34/İK-35 kontrollerinden önce ilgili koordinatör satırını `FOR UPDATE` ile kilitlemelidir. Advisory lock yalnızca kayıt uçlarını birbirine karşı serileştirir, diğer işlemleri görmezdi.
- Kilit kapsamı: yalnızca aktif koordinatör satırları ve yalnızca kayıt transaction'ı süresince (bcrypt transaction dışında olduğundan kısa). Koordinatör sayısı küçüktür; kayıtlar birbirini sırayla bekler. Kilit beklemesi `lock_timeout` (`LOCK_TIMEOUT_MS`) ile sınırlıdır; aşılırsa 409 `ESZAMANLI_ISLEM` ("Lütfen kısa süre sonra tekrar deneyin").
- Not: kayıt kilidi, koordinatörün hesabını kilitlemez; kayıt sırasında bir koordinatörün hesabının aynı anda pasifleştirilmesi yukarıdaki yazılacak uçların sorumluluğundadır (İK-35: bağlı öğrencisi olan koordinatör pasifleştirilemez).

Yanıt 201: `OgrenciKayitDTO`, `Location` başlığı yoktur (bölüm 1.1).

```json
{
  "ogrenci_id": 31,
  "kullanici_id": 58,
  "ogrenci_no": "20260101",
  "ad": "Deniz",
  "soyad": "Kaya",
  "bolum": "Bilgisayar Mühendisliği",
  "sinif": 2,
  "koordinator": { "koordinator_id": 3, "ad": "Ayşe", "soyad": "Demir" }
}
```

Yanıtta `kullanici_adi`, `eposta`, `sifre`, `sifre_hash` bulunmaz (NFR-09). Kayıt sonrası otomatik giriş yapılmaz; kullanıcı `POST /oturum/giris` ile giriş yapar.

Hatalar:

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 422 | `DOGRULAMA_HATASI` | Alan bazlı zod mesajları; bilinmeyen alan "Bu alan kabul edilmez" |
| 409 | `BENZERSIZ_CAKISMA` | `kullanici_adi`: "Bu kullanıcı adı zaten kullanılıyor" (AC-25.3) |
| 409 | `BENZERSIZ_CAKISMA` | `eposta`: "Bu e-posta adresi zaten kayıtlı" (AC-25.3) |
| 409 | `BENZERSIZ_CAKISMA` | `ogrenci_no`: "Bu öğrenci numarası zaten kayıtlı" (AC-25.3) |
| 422 | `IS_KURALI_IHLALI` | Aktif koordinatör yok: "Şu anda öğrenci kaydı alınamıyor" (AC-25.4); alan yok |
| 409 | `ESZAMANLI_ISLEM` | Kilit beklemesi `lock_timeout` aşıldı |
| 413 | `ICERIK_COK_BUYUK` | Gövde 100 KB üstü |

Birden çok çakışma aynı istekte varsa (ör. hem kullanıcı adı hem öğrenci numarası kullanılmış) ilk karşılaşılan döner: sıra `kullanici_adi`/`eposta` (kullanıcı eklenirken), sonra `ogrenci_no`. İstemci düzeltip yeniden gönderir.

Güvenlik notları: parola yalnızca hash olarak yazılır, log'a girmez; `rol` gövdeden alınmaz (mass assignment kapalı); tüm SQL sabit ve parametrelidir. Kayıt ucu kimliksiz olduğundan kötüye kullanım (kitlesel hesap açma, kullanıcı adı/e-posta/öğrenci numarası deneme) için `kayit` hız sınırı kovası uygulanır (`POST /firmalar` ile ortak kova). Çakışma mesajları hesabın varlığını açığa çıkarır; bu, AC-25.3 gereği alan belirten bir davranıştır.

---

## 8. PostgreSQL hata eşlemesine eklenenler (crud-api 5.4 tamamlayıcısı)

| SQLSTATE | Koşul | HTTP | Kod | Alan ve mesaj |
|---|---|---|---|---|
| 23505 | `uq_basvuru_etkin` | 409 | `BENZERSIZ_CAKISMA` | `pozisyon_id`: "Bu pozisyona etkin bir başvurunuz var" |
| 23505 | `uq_ogrenci_ogrenci_no` | 409 | `BENZERSIZ_CAKISMA` | `ogrenci_no`: "Bu öğrenci numarası zaten kayıtlı" |
| 23503 | `fk_basvuru_ogrenci` | 422 | `DOGRULAMA_HATASI` | `ogrenci_id`: "Seçilen öğrenci bulunamadı" |
| 23503 | `fk_basvuru_pozisyon` | 422 | `DOGRULAMA_HATASI` | `pozisyon_id`: "Seçilen pozisyon bulunamadı" |

İK-18 eşlemesi (crud-api 5.5, `pozisyon_id`) zaten vardır; artık erişilebilirdir.

---

## 9. Yetkilendirme (crud-api 6.4 tamamlayıcısı)

| Uç nokta | Kural adı | Uygulanan kural |
|---|---|---|
| `POST /basvurular` | `OGRENCI_KENDISI` | Öğrenci yalnızca kendi adına başvurur; `ogrenci_id` oturumdan |
| `POST /basvurular/:id/geri-cek` | `OGRENCI_KENDISI` | İK-21; `basvuru.ogrenci_id` kilit sonrası karşılaştırılır; başkasının başvurusu 404 |
| `POST /basvurular/:id/reddet` | `FIRMA_SAHIBI` | İK-20; başvuru → pozisyon → `firma_id` kilit sonrası karşılaştırılır; başka firma 404 |
| `GET /basvurular`, `GET /basvurular/:id` | `KAPSAMLI_OKUMA` | Öğrenci kendi başvuruları; firma kendi pozisyonlarına gelenler (AC-17.3); koordinatör yalnızca bağlı öğrencilerinin başvuruları (İK-27) |
| `POST /ogrenciler` | `HERKESE_ACIK` | Kayıt formu; `kayit` hız sınırı |

Kapsam koşulu varlık sorgusunun aynı SQL ifadesindedir; kapsam dışı kimlikle filtrelenen liste boş döner, tekil getirme 404 "Başvuru bulunamadı" verir ve gövde var olmayan kimlikle aynıdır (IDOR'a karşı varlık sızdırılmaz).

---

## 10. Gereksinim izleri

| Gereksinim | Karşılığı |
|---|---|
| AC-16.1 | `POST /basvurular` → `beklemede` (bölüm 3) |
| AC-16.2 | `uq_basvuru_etkin` → 409 (bölüm 3) |
| AC-16.3 | İK-18 → 422 (bölüm 3) |
| AC-16.4 | `POST /basvurular/:id/geri-cek` (bölüm 5) |
| AC-17.2 | `POST /basvurular/:id/reddet`, staj oluşmaz (bölüm 6) |
| FR-31 | `GET /basvurular` (bölüm 4) |
| AC-25.1 | `POST /ogrenciler`, İK-33 ataması (bölüm 7) |
| AC-25.3 | 409 ve alan belirtimi (bölüm 7) |
| AC-25.4 | "Şu anda öğrenci kaydı alınamıyor", kullanıcı satırı kalmaz (bölüm 7) |

Kapsam dışı (ilgili işlerde): boşluk analizi (AC-16.5); öğrenci aktarma ve koordinatör pasifleştirme (İK-34, İK-35).
