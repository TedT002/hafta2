# #22 — Kimlik Doğrulama ve Yetkilendirme Sözleşmesi

| Alan | Değer |
|---|---|
| Belge sürümü | v1.0 |
| Hazırlayan | Geliştirici — Tarık Kılıç |
| Tarih | 02.12.2026 |
| İlgili görev | #22 — Yetkilendirme görevi (kimlik doğrulama + yetkilendirme bölümü) |
| Bağlayıcı kaynaklar | `db/schema.sql` (doğruluk kaynağı), `docs/06-veri-sozlugu.md`, `docs/05-gereksinimler.md` (FR-01, FR-02, FR-03, FR-37, FR-38, NFR-01, NFR-03), `docs/03-kullanici-hikayeleri.md` (US-01, US-02), `docs/api/crud-api.md` |
| Kapsam dizini | `apps/api/`, `apps/web/`, `db/schema.sql` |

> Bu belge geliştirme için bağlayıcıdır. Burada tanımlanmayan bir davranış tahminle uygulanmaz; eksik görülürse uygulama durdurulup belge güncellenir.
> Çelişki durumunda öncelik sırası: `db/schema.sql` > bu sözleşme > diğer `docs/api/*.md` sözleşmeleri > sözlük > gereksinim belgeleri. Bu belge, diğer sözleşmelerdeki "Gerçek kural (#22)" tablolarının yerini alır.

---

## 1. Kapsam ve kapsam dışı

### 1.1 Dahil

- Sunucu taraflı oturum: PostgreSQL `oturum` tablosu, httpOnly çerez, boşta ve mutlak süre sınırı, iptal.
- Uçlar: `POST /oturum/giris`, `POST /oturum/cikis`, `GET /oturum/ben`, `POST /oturum/sifre-degistir`.
- CSRF koruması (oturuma bağlı başlık token'ı + Origin denetimi).
- Giriş, kayıt ve şifre değiştirme uçlarında bellek içi hız sınırı.
- Yetkilendirme: varsayılan red, `authorize()` gerçek uygulaması, rol + sahiplik (nesne düzeyi) kuralları, kapsam dışı kaynakta tek tip 404.
- İK-32 (şifre değişimi zorunlu hesap), İK-45 (pasif hesap giriş yapamaz; aktif oturumları düşer).
- Demo hesaplarının üretimde kullanılmasını engelleyen koruma (bkz. 4.8).
- Web arayüzü: giriş ekranı, oturum durumu, çıkış, rol bazlı sekme görünürlüğü, şifre değiştirme ekranı.

### 1.2 Kapsam dışı

| Konu | Not |
|---|---|
| En az yetkili veri tabanı rolü, TLS doğrulaması, bağımlılık taraması | Tamamlandı (#22 son tur): `db/roller.sql` (`staj_app`), `DATABASE_SSL`, `.github/dependabot.yml`; production başlatma denetimleri 8.3'te. |
| Denetim izi (pasifleştirme, staj kabulü, yetkinlik silme kimin tarafından) | Üretime çıkış turu. |
| Ad normalleştirme (NFKC, görünmez/yön değiştiren karakter reddi) | Üretime çıkış turu. |
| Eşzamanlı bcrypt sınırı, ters proxy istek sınırı, CAPTCHA, e-posta doğrulama | Üretime çıkış turu. |
| Rapor uçlarında önbellek | Üretime çıkış turu. Kullanıcı başına hız sınırı tamamlandı (4.8 `rapor` kovası). |
| Parola sıfırlama ("şifremi unuttum") | Gereksinimlerde yok. |
| Koordinatör hesabı oluşturma (FR-37), hesap pasifleştirme ekranları (FR-38) | Ayrı görev. Bu belge yalnızca oturumların bu işlemlerle birlikte düşmesini garanti eder (4.6). |
| Kayıt ucunda alan belirten çakışma mesajları | AC-25.3 gereği korunur; risk hız sınırıyla azaltılır (bkz. 11). |

---

## 2. Klasör yapısı (yeni ve değişen dosyalar)

```
db/schema.sql                                  + oturum tablosu, fn_ik45_oturum_iptal, trg_kullanici_ik45_oturum_iptal
apps/api/src/
├── app.ts                                     oturumCozumle + csrfDenetimi zinciri, oturum router'ı, yeni bağımlılıklar
├── server.ts                                  guvenliCerez, demoHesapKorumasi, hız sınırları; başlangıç demo denetimi
├── config/env.ts                              GIRIS_HIZ_SINIRI, KAYIT_HIZ_SINIRI
├── config/baslatma-korumasi.ts                demoHesapEngeli (saf fonksiyon); mevcut engel korunur
├── config/logger.ts                           redaksiyon listesine yeni alanlar (6.2)
├── middleware/
│   ├── authorize.ts                           gerçek uygulama (bölüm 6)
│   ├── oturum-cozumle.ts                      çerez → aktör (res.locals.aktor)
│   ├── csrf.ts                                Origin + X-CSRF-Token denetimi
│   ├── hiz-siniri.ts                          bellek içi sabit pencere
│   └── yetki-zorunlu.ts                       kuralsız rotada başarılı yanıtı engelleyen koruma (6.3)
└── modules/oturum/
    ├── oturum.routes.ts
    ├── oturum.service.ts
    ├── oturum.repository.ts
    ├── oturum.schemas.ts
    └── token.ts                               token üretimi, SHA-256 özeti, CSRF türetimi, sabit süreli karşılaştırma
apps/web/src/
├── api/client.ts                              credentials: 'same-origin', X-CSRF-Token, 401/403 olayları
├── oturum/OturumBaglami.tsx                   oturum durumu (tek kaynak)
├── pages/GirisSayfasi.tsx
├── pages/SifreDegistirSayfasi.tsx
└── App.tsx                                    oturum kapısı, rol bazlı sekmeler, kullanıcı menüsü
```

---

## 3. Veri modeli

### 3.1 `oturum` tablosu

| Sütun | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `token_hash` | `BYTEA` | `NOT NULL`, PK (`pk_oturum`), `ck_oturum_token_hash`: `octet_length(token_hash) = 32` | Oturum token'ının SHA-256 özeti. Düz token veri tabanında tutulmaz. |
| `kullanici_id` | `INTEGER` | `NOT NULL`, FK `fk_oturum_kullanici` → `kullanici(kullanici_id)` `ON DELETE CASCADE` | Oturum sahibi. |
| `olusturma_tarihi` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Giriş anı. |
| `son_erisim` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Boşta kalma süresinin hesaplandığı an (4.4). |
| `son_kullanma` | `TIMESTAMPTZ` | `NOT NULL`, `ck_oturum_son_kullanma`: `son_kullanma > olusturma_tarihi` | Mutlak bitiş anı. |

- İndeks: `ix_oturum_kullanici ON oturum (kullanici_id)` (kullanıcının tüm oturumlarını silme ve sayma).
- İptal ayrı bir sütunla değil, satırın silinmesiyle yapılır. Süresi dolmuş satır geçersizdir ve temizlik sırasında silinir.
- Kullanıcı tablosuna yeni sütun eklenmez.

### 3.2 İK-45 trigger'ı: pasifleşen hesabın oturumları

```
trg_kullanici_ik45_oturum_iptal
  AFTER UPDATE OF aktif_mi ON kullanici
  FOR EACH ROW WHEN (OLD.aktif_mi AND NOT NEW.aktif_mi)
  EXECUTE FUNCTION fn_ik45_oturum_iptal()      -- DELETE FROM oturum WHERE kullanici_id = NEW.kullanici_id
```

- Fonksiyon diğer trigger fonksiyonları gibi `SET search_path = public, pg_temp` ile sabitlenir.
- Neden veri tabanında: hesap pasifleştirmenin birden fazla yolu vardır (firma pasifleştirme, ileride öğrenci/koordinatör pasifleştirme, doğrudan SQL). Trigger tüm yolları tek noktada kapsar; yeniden aktifleştirilen hesap eski oturumlarla geri dönmez.
- Ek güvence: oturum çözümleme sorgusu `kullanici.aktif_mi = TRUE` koşulunu da içerir (4.3).

---

## 4. Oturum mekanizması

### 4.1 Token

- Giriş başarılı olduğunda `crypto.randomBytes(32)` ile token üretilir; çerezde base64url (43 karakter) olarak taşınır.
- Veri tabanında `SHA-256(token)` saklanır. Çerez imzalanmaz: token 256 bit rastgeledir ve her istekte veri tabanında doğrulanır; imza ek güvence sağlamaz ve yönetilmesi gereken bir sır doğururdu.
- Her girişte yeni token üretilir (oturum sabitleme engeli). Geçerli bir oturumla tekrar giriş yapılırsa eski oturum silinir.
- Kullanıcı başına en fazla 10 etkin oturum tutulur; 11. girişte en eski oturum silinir.

### 4.2 Çerez

| Özellik | Değer |
|---|---|
| Ad | `__Host-oturum` (production), `oturum` (development, test) |
| `HttpOnly` | Evet |
| `Secure` | Yalnızca production (`guvenliCerez = true`) |
| `SameSite` | `Lax` |
| `Path` | `/` (`__Host-` öneki bunu zorunlu kılar; `Domain` yazılmaz) |
| `Max-Age` | Mutlak süreye kalan saniye (girişte 28800) |

- Çerez yazma ve silme Express'in yerleşik `res.cookie` / `res.clearCookie` yöntemleriyle yapılır; okuma `Cookie` başlığından yalnızca bu çerez adı ayrıştırılarak yapılır. Yeni bağımlılık eklenmez.
- Oturum uçlarının yanıtları `Cache-Control: no-store` taşır.

### 4.3 Çözümleme (`oturumCozumle`)

Her istekte, `express.json` sonrasında çalışır:

1. Çerez yoksa aktör yoktur; istek devam eder (veri tabanına gidilmez).
2. Çerez varsa tek sorgu: `oturum` ⋈ `kullanici` ⋈ (`ogrenci` | `firma` | `koordinator`) — koşullar: `token_hash = $1`, `son_kullanma > now()`, `son_erisim > now() - interval '30 minutes'`, `kullanici.aktif_mi`.
3. Satır bulunursa `res.locals.aktor` atanır:

```json
{
  "kullanici_id": 12,
  "rol": "firma",
  "ogrenci_id": null,
  "firma_id": 3,
  "koordinator_id": null,
  "sifre_degistirilmeli": false
}
```

4. Satır bulunamazsa aktör yoktur ve yanıtta çerez silinir. Bu adım tek başına 401 üretmez; 401 kararını `authorize()` verir.
5. `son_erisim` 60 saniyeden eskiyse güncellenir (her istekte yazma yapılmaz).

### 4.4 Süre politikası

| Sınır | Değer | Davranış |
|---|---|---|
| Boşta kalma | 30 dakika | `son_erisim` üzerinden; aşılırsa oturum geçersiz |
| Mutlak süre | 8 saat | `son_kullanma`; uzatılmaz, kullanıcı yeniden giriş yapar |

Kayan yenileme yalnızca `son_erisim` içindir; çerez yeniden yazılmaz, token döndürülmez.

### 4.5 Temizlik

Her başarılı girişte süresi dolmuş tüm oturumlar silinir (`son_kullanma <= now()` veya boşta süresi aşılmış). Ayrı zamanlayıcı yoktur.

### 4.6 İptal durumları

| Olay | Davranış |
|---|---|
| Çıkış | O oturumun satırı silinir, çerez silinir |
| Şifre değişimi | Kullanıcının **tüm** oturumları silinir, aynı transaction'da yeni oturum açılır ve yeni çerez yazılır |
| Hesap pasifleştirme (firma pasifleştirme dahil) | Trigger tüm oturumları siler (3.2); sonraki istek 401 |
| Kendi firmasını pasifleştiren firma | İşlem yanıtı 200 döner; oturum silinmiş olduğundan sonraki istek 401 |

### 4.7 CSRF koruması

Seçilen yöntem: **oturuma bağlı başlık token'ı + Origin denetimi**.

- CSRF token'ı oturum token'ından türetilir: `base64url(SHA-256("csrf:" + token))`. Ayrı sütun veya sır gerekmez; httpOnly çerezi okuyamayan bir saldırgan token'ı hesaplayamaz. Veri tabanındaki özetten de türetilemez.
- İstemci token'ı yalnızca `POST /oturum/giris`, `POST /oturum/sifre-degistir` ve `GET /oturum/ben` yanıt gövdesinden alır ve bellekte tutar.
- Durum değiştiren her istekte (`POST`, `PATCH`, `PUT`, `DELETE`) sırasıyla:
  1. **Origin denetimi:** `Origin` başlığı varsa `CORS_ORIGIN` listesinde veya isteğin kendi kökeniyle (`Host`) aynı olmalıdır; değilse 403 `CSRF_GECERSIZ`. Oturumsuz uçlar (giriş, kayıt) dahil uygulanır; giriş CSRF'ine karşı koruma budur.
  2. **Token denetimi:** İstekte geçerli oturum (aktör) varsa (`POST /oturum/giris` hariç: bayat çerezle gelen kullanıcı yeniden giriş yapabilmelidir; giriş CSRF'ine karşı koruma Origin denetimidir) `X-CSRF-Token` başlığı zorunludur ve türetilen değerle sabit süreli (`crypto.timingSafeEqual`) karşılaştırılır; eksik veya hatalıysa 403 `CSRF_GECERSIZ`. Gövdesiz uçlar (`aktiflestir`, `geri-cek`, `DELETE`, `onaya-gonder`, `cikis`) dahildir.
- Gerekçe: Çift gönderim çerezi istemcinin okuyabileceği ikinci bir çerez gerektirir; seçilen yöntem ek çerez ve sır olmadan aynı korumayı sağlar. Özel başlık zorunluluğu, çapraz kökenli isteklerde CORS ön kontrolünü tetikler; `credentials` kapalı CORS ile birlikte çapraz köken çerezle istek yapamaz. `SameSite=Lax` üçüncü savunma katmanıdır.
- Web istemcisi API'ye aynı kökenden (Vite proxy veya aynı alan) erişir; CORS `credentials` kapalı kalır. Geliştirme ortamında `CORS_ORIGIN` web kökenini (`http://localhost:5173`) içermelidir, aksi halde Origin denetimi web'in yazma isteklerini reddeder.

### 4.8 Hız sınırı

| Kova | Uçlar | Anahtar | Varsayılan | Ortam değişkeni |
|---|---|---|---|---|
| `giris` | `POST /oturum/giris` | istemci IP | 10 istek / 15 dk | `GIRIS_HIZ_SINIRI` (adet) |
| `giris-kullanici` | `POST /oturum/giris` | küçük harfli `kullanici_adi` | 5 istek / 15 dk | — |
| `kayit` | `POST /firmalar`, `POST /ogrenciler` (ortak kova) | istemci IP | 5 istek / 60 dk | `KAYIT_HIZ_SINIRI` (adet) |
| `sifre` | `POST /oturum/sifre-degistir` | `kullanici_id` | 10 istek / 15 dk | — |
| `rapor` | `GET /sektorler/:id/beklenti`, `GET /ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma`, `GET /raporlar/en-cok-talep-edilen-yetkinlikler` (ortak kova) | `kullanici_id` | 60 istek / 1 dk | `RAPOR_HIZ_SINIRI` (adet) |

- Sabit pencere; başarılı ve başarısız tüm denemeler sayılır. Sınır aşılınca bcrypt çalıştırılmadan 429 `COK_FAZLA_ISTEK` ve `Retry-After` (saniye) döner.
- IP, Express'in `istek.ip` değeridir. `TRUST_PROXY` verilmezse (varsayılan) `trust proxy` kapalıdır ve değer `istek.socket.remoteAddress`'tir; `X-Forwarded-For` yok sayılır. **Ters vekil (reverse proxy) arkasında çalışma gereksinimi:** vekil arkasında `TRUST_PROXY` (hop sayısı veya vekil IP/CIDR listesi) AYRICA verilmelidir; verilmezse tüm istekler vekilin IP'sinden gelmiş görünür ve IP anahtarlı kovalar (`giris`, `kayit`) bütün kullanıcılar için tek kovaya düşer. Tersine, vekil olmadan `TRUST_PROXY` açmak istemcinin başlıkla IP uydurmasına izin verir; bu yüzden `true` kabul edilmez. IPv4-mapped (`::ffff:a.b.c.d`) adresler IPv4 sayılır; diğer IPv6 adresleri `/64` önekine indirgenir. Giriş ucunda iki kova birlikte uygulanır; yanıt metni ve süresi aynıdır.
- Bellek sınırı: kova başına en fazla 10 000 anahtar. Dolduğunda süresi geçmiş anahtarlar temizlenir; yine doluysa en eski anahtar atılır (anahtar çeşitliliğiyle meşru kullanıcıları 429'a mahkûm etmek mümkün olmasın).
- **Tek süreç dağıtımı (karar):** Sayaçlar süreç belleğindedir. Birden fazla süreç veya yeniden başlatma sayaçları böler/sıfırlar; bu nedenle desteklenen dağıtım **tek API sürecidir**. Paylaşılan depo (ör. veri tabanı tablosu) şema değişikliği gerektirirdi ve bu turda kapsam dışıdır; Redis gibi ek bir altyapı da aşırı mühendislik sayıldı. Çok süreçli dağıtıma geçileceği gün tek noktada değişiklik yeterlidir: sayaç sınıfı `HizDeposu` arayüzünü (`dene(anahtar) → { izinli, beklemeSaniye }`) gerçekler, `hizSiniri()` ara katmanı yalnızca bu arayüzü bilir.
- Giriş, kayıt ve şifre kovalarında hız sınırı ara katmanı ilgili uçta `authorize()`'dan önce ve gövde doğrulamasından önce çalışır. **`rapor` kovası istisnadır:** anahtar aktör kimliği olduğundan `authorize()`'dan SONRA çalışır; oturumsuz (401) veya yetkisiz (403/404) istek kovayı tüketmez. Sınır aşılınca yanıt aynı 429 `COK_FAZLA_ISTEK` + `Retry-After` biçimindedir.

### 4.9 Demo hesap koruması

`db/seed.sql` tüm demo hesaplarda tek bir bcrypt özeti kullanır. bcrypt her özet için ayrı tuz ürettiğinden, gerçek hesaplarda iki kullanıcının aynı `sifre_hash` değerine sahip olması pratikte imkânsızdır. Koruma bu imzaya dayanır; kaynak kodda demo parolası bulunmaz.

| Nokta | Koşul | Davranış |
|---|---|---|
| Başlangıç (`server.ts`) | `NODE_ENV=production` ve `SELECT EXISTS (… GROUP BY sifre_hash HAVING count(*) > 1)` | Başlatma reddedilir, gerekçe stderr'e yazılır |
| Giriş | `demoHesapKorumasi = true` ve parola doğru ve aynı özeti taşıyan başka hesap var | 401 `GIRIS_BASARISIZ` (genel mesaj); uyarı log'u (kullanıcı adı yazılmadan) |

Development ve test ortamında demo hesapları çalışır.

---

## 5. Uç noktalar

Tüm yollar `/api/v1` altındadır. Hata zarfı crud-api 5.1 ile aynıdır: `{ "hata": { "kod", "mesaj", "alanlar" } }`.

### 5.1 Oturum DTO'su (OturumDTO)

```json
{
  "kullanici_id": 12,
  "rol": "koordinator",
  "gorunen_ad": "Selin Karaca",
  "ogrenci_id": null,
  "firma_id": null,
  "koordinator_id": 1,
  "sifre_degistirilmeli": false,
  "son_kullanma": "2026-12-02T17:30:00.000Z",
  "csrf_token": "q2b0…(43 karakter)"
}
```

- `gorunen_ad`: koordinatör ve öğrenci için `ad + " " + soyad`, firma için firma `ad`.
- Rol dışı profil kimlikleri `null`'dır.
- `kullanici_adi`, `eposta`, `sifre_hash` ve oturum token'ı yanıtta bulunmaz (NFR-09).

### 5.2 `POST /api/v1/oturum/giris`

Kural: `HERKESE_ACIK`. Hız sınırı: `giris`.

| Alan | Tip | Zorunlu | Kural |
|---|---|---|---|
| `kullanici_adi` | string | evet | trim sonrası 1–50 karakter |
| `sifre` | string | evet | 1 karakter – 72 bayt (UTF-8); trim edilmez |

Gövde `strict`; bilinmeyen alan 422.

İşleyiş:

1. Kullanıcı `lower(kullanici_adi COLLATE "und-x-icu") = lower($1 COLLATE "und-x-icu")` ile aranır (şemadaki indeks ifadesiyle aynı).
2. Kullanıcı bulunmasa da bcrypt karşılaştırması yapılır: başlangıçta aynı maliyetle üretilmiş sahte bir özet kullanılır. Böylece "kullanıcı yok", "şifre yanlış" ve "hesap pasif" yanıt süreleri ayırt edilemez.
3. Başarı koşulu: kullanıcı var **ve** bcrypt eşleşti **ve** `aktif_mi = TRUE` **ve** demo koruması engellemiyor (4.9).
4. Başarıda: süresi dolmuş oturumlar temizlenir, istekteki eski oturum (varsa) silinir, 10 oturum sınırı uygulanır, yeni oturum yazılır, çerez atanır.

| Durum | Kod | Gövde |
|---|---|---|
| Başarı | 200 | OturumDTO, `Set-Cookie` |
| Biçim hatası | 422 | `DOGRULAMA_HATASI`, `alanlar` yalnızca "zorunlu/uzunluk" bilgisi |
| Kullanıcı yok, şifre yanlış, hesap pasif (İK-45), demo koruması | 401 | `GIRIS_BASARISIZ`, "Kullanıcı adı veya şifre hatalı", `alanlar: {}` |
| Hız sınırı | 429 | `COK_FAZLA_ISTEK` |
| Yabancı Origin | 403 | `CSRF_GECERSIZ` |

`sifre_degistirilmeli = TRUE` olan hesap giriş yapabilir; yanıtta bayrak `true` döner ve diğer uçlar 403 `SIFRE_DEGISTIRILMELI` verir (6.4).

### 5.3 `POST /api/v1/oturum/cikis`

Kural: `HERKESE_ACIK` (idempotent). Gövde yok veya `{}`.

- Geçerli oturum varsa CSRF token'ı zorunludur (4.7); oturum satırı silinir.
- Her durumda çerez silinir ve 204 döner. Oturumsuz çağrı da 204'tür.

### 5.4 `GET /api/v1/oturum/ben`

Kural: `OTURUM_GEREKLI`, şifre değişimi beklenirken de erişilebilir.

| Durum | Kod | Gövde |
|---|---|---|
| Geçerli oturum | 200 | OturumDTO (aynı oturum için aynı `csrf_token`) |
| Oturum yok / süresi dolmuş / hesap pasif | 401 | `KIMLIK_DOGRULANMADI` |

Web istemcisi sayfa yüklenince bu ucu çağırır; CSRF token'ını sayfa yenilemesinden sonra buradan yeniden alır.

### 5.5 `POST /api/v1/oturum/sifre-degistir`

Kural: `OTURUM_GEREKLI`, şifre değişimi beklenirken de erişilebilir. Hız sınırı: `sifre`. CSRF zorunlu.

| Alan | Tip | Zorunlu | Kural |
|---|---|---|---|
| `mevcut_sifre` | string | evet | 1 karakter – 72 bayt |
| `yeni_sifre` | string | evet | Kayıt parola kuralı (crud-api 4.1.3): en az 8 karakter, en fazla 72 bayt |
| `yeni_sifre_tekrar` | string | evet | `yeni_sifre` ile birebir aynı |

| Durum | Kod | Gövde |
|---|---|---|
| Başarı | 200 | Yeni OturumDTO (yeni `csrf_token`), yeni `Set-Cookie` |
| Mevcut şifre yanlış (AC-02.2) | 422 | `DOGRULAMA_HATASI`, `alanlar.mevcut_sifre`: "Mevcut şifre hatalı" |
| Kısa/uzun yeni şifre (AC-02.3) | 422 | `alanlar.yeni_sifre`: mevcut parola mesajları |
| Eşleşmeyen tekrar (AC-02.3) | 422 | `alanlar.yeni_sifre_tekrar`: "Şifreler eşleşmiyor" |
| Yeni şifre mevcutla aynı | 422 | `alanlar.yeni_sifre`: "Yeni şifre mevcut şifreden farklı olmalıdır" |
| Oturum yok | 401 | `KIMLIK_DOGRULANMADI` |
| CSRF | 403 | `CSRF_GECERSIZ` |
| Hız sınırı | 429 | `COK_FAZLA_ISTEK` |

Başarıda tek transaction: `sifre_hash` bcrypt ile güncellenir, `sifre_degistirilmeli = FALSE` yapılır, kullanıcının tüm oturumları silinir, yeni oturum yazılır (AC-02.4, İK-32).

---

## 6. Yetkilendirme

### 6.1 Katmanlar

| Katman | Yer | Karar | Yanıt |
|---|---|---|---|
| Kimlik | `authorize(kural)` | Aktör var mı (kural `HERKESE_ACIK` değilse) | 401 `KIMLIK_DOGRULANMADI` |
| İK-32 | `authorize(kural)` | `sifre_degistirilmeli` ise yalnızca izinli uçlar | 403 `SIFRE_DEGISTIRILMELI` |
| Rol | `authorize(kural)` | Aktörün rolü kuralın rol kümesinde mi | 403 `YETKISIZ` |
| Kapsam (nesne düzeyi) | Servis + repository | Kaynak aktörün kapsamında mı | 404 (kaynağın mevcut "bulunamadı" mesajı) |

- Zincir sırası değişmez: `hizSiniri` (varsa) → `authorize(...)` → `validate...` → handler. Kimlik, İK-32 ve rol denetimi doğrulamadan ve her türlü varlık sorgusundan önce yapılır.
- Kapsam koşulu varlık sorgusunun **aynı SQL ifadesinde** uygulanır (ör. `WHERE p.pozisyon_id = $1 AND p.firma_id = $2`). "Yok" ve "kapsam dışı" aynı sorgudan aynı sonucu (boş) alır; ayrı bir varlık sorgusu yapılmaz. Böylece yetkisiz kullanıcı var/yok bilgisi alamaz.
- Durum değiştiren uçlarda sahiplik, satır kilitlendikten **sonra** aynı transaction içinde karşılaştırılır (ör. `SELECT … FOR UPDATE` ile başvuru → pozisyon → firma zinciri okunur, `firma_id` aktörle eşleşmezse 404). Kilitten önce yapılan denetim yarışa açıktır.
- Servis fonksiyonları işlemi yapan aktörü ilk parametre olarak alır: `servis.olustur(aktor, girdi)`. Aktör yalnızca `res.locals.aktor`'dan gelir; gövde, sorgu veya yol parametresinden alınmaz.
- Rol uyuşmazlığı 403'tür (NFR-03); doğru roldeki kullanıcının kapsamı dışındaki kaynak 404'tür.

### 6.2 Yetki kuralları

| Kural | Roller | Kapsam |
|---|---|---|
| `HERKESE_ACIK` | oturumsuz dahil herkes | — |
| `OTURUM_GEREKLI` | ogrenci, firma, koordinator | Yok (genel okuma) |
| `KAPSAMLI_OKUMA` | ogrenci, firma, koordinator | Rol bazlı liste/kayıt kapsamı (6.5) |
| `KOORDINATOR` | koordinator | Uca göre (ör. `GET /ogrenciler` kendi öğrencileri) |
| `KOORDINATOR_KENDISI` | koordinator | `:koordinatorId = aktor.koordinator_id` |
| `KOORDINATOR_BAGLI_OGRENCI` | koordinator | `ogrenci.koordinator_id = aktor.koordinator_id` (kayıt → öğrenci zinciri dahil) |
| `OGRENCI_KENDISI` | ogrenci | `:ogrenciId = aktor.ogrenci_id` veya kaynağın sahibi öğrenci |
| `OGRENCI_KENDISI_VEYA_KOORDINATORU` | ogrenci, koordinator | Öğrenci kendisi; koordinatör bağlı öğrencisi |
| `FIRMA_SAHIBI` | firma | `pozisyon.firma_id = aktor.firma_id` (başvuru/staj için zincir üzerinden) |
| `FIRMA_SAHIBI_VEYA_KOORDINATOR` | firma, koordinator | Firma: `:id = aktor.firma_id`; koordinatör: tüm firmalar |

`KAPSAMLI_OKUMA` yeni kural adıdır: `OTURUM_GEREKLI` yalnızca kapsamsız okumayı ifade eder; rol bazlı filtrelenen okumalar ayrı adla işaretlenir.

### 6.3 Varsayılan red

- `authorize()` kimlik doğrulamayı varsayılan olarak ister; yalnızca `HERKESE_ACIK` kimliksiz geçer. Bu kural açıkça yazılmak zorundadır.
- `GET /health` rotası `authorize('HERKESE_ACIK')` taşır.
- **Çalışma zamanı koruması (`yetki-zorunlu.ts`):** `authorize()` çalıştığında `res.locals.yetkiKurali` atanır. Bir handler bu değer atanmadan 2xx/3xx yanıt üretmeye çalışırsa yanıt 500 `SUNUCU_HATASI` ile değiştirilir ve `yetkiKuraliEksik` hata log'u yazılır (fail-closed). 404/405 üreten genel işleyiciler (`notFound`, `yontemDesteklenmez`) bu korumanın dışındadır.
- **Statik test:** `src/**/*.routes.ts` dosyalarında her `router.get|post|patch|put|delete(` çağrısının bağımsız değişkenlerinde `authorize(` bulunur; tek istisna `yontemDesteklenmez` işleyicisidir.

### 6.4 İK-32: şifre değişimi zorunlu hesap

`aktor.sifre_degistirilmeli = TRUE` iken yalnızca şu uçlar çalışır: `GET /oturum/ben`, `POST /oturum/sifre-degistir`, `POST /oturum/cikis` ve `HERKESE_ACIK` uçlar. Diğer tüm uçlar 403 `SIFRE_DEGISTIRILMELI` ("Devam etmek için şifrenizi değiştirmelisiniz") döner. `authorize()` bu izni rota bazında açık bir seçenekle alır: `authorize('OTURUM_GEREKLI', { sifreDegisimindeIzinli: true })`.

### 6.5 Rol bazlı okuma kapsamı (`KAPSAMLI_OKUMA`)

| Kaynak | ogrenci | firma | koordinator |
|---|---|---|---|
| Staj (`GET /stajlar`, `GET /stajlar/:id`) | Kendi stajları | Kendi pozisyonlarındaki stajlar | Bağlı öğrencilerinin stajları (İK-27) |
| Başvuru (`GET /basvurular`, `GET /basvurular/:id`) | Kendi başvuruları | Kendi pozisyonlarına gelenler (AC-17.3) | Bağlı öğrencilerinin başvuruları (İK-27) |

- Sorgu parametresi filtreleri (`ogrenci_id`, `firma_id`, `pozisyon_id`, `durum`) korunur ve kapsamla **kesiştirilir** (`AND`). Kapsam dışı bir kimlikle filtrelenen liste boş döner; hata vermez.
- Tekil getirmede kapsam dışı kayıt 404'tür.

### 6.6 Uç → kural → aktör kaynağı → kapsam dışı davranış

| Uç | Kural | Aktör / kapsam kaynağı | Kapsam dışı |
|---|---|---|---|
| `GET /health` | `HERKESE_ACIK` | — | — |
| `POST /oturum/giris` | `HERKESE_ACIK` | — | — |
| `POST /oturum/cikis` | `HERKESE_ACIK` | Oturum (varsa) | — |
| `GET /oturum/ben` | `OTURUM_GEREKLI` (İK-32 izinli) | Oturum | — |
| `POST /oturum/sifre-degistir` | `OTURUM_GEREKLI` (İK-32 izinli) | Oturum | — |
| `GET /sektorler` | `OTURUM_GEREKLI` | — | — |
| `GET /sektorler/:id/beklenti` | `OTURUM_GEREKLI` | — | — |
| `GET /firmalar`, `GET /firmalar/:id` | `OTURUM_GEREKLI` | — | — |
| `POST /firmalar` | `HERKESE_ACIK` (+ `kayit` hız sınırı) | — | — |
| `PATCH /firmalar/:id`, `DELETE /firmalar/:id`, `POST /firmalar/:id/aktiflestir` | `FIRMA_SAHIBI_VEYA_KOORDINATOR` | Firma: `:id = aktor.firma_id` | 404 "Firma bulunamadı" |
| `GET /yetkinlik-kategorileri`, `GET /yetkinlikler`, `GET /yetkinlikler/:id`, `GET /seviyeler` | `OTURUM_GEREKLI` | — | — |
| `POST /yetkinlikler`, `PATCH /yetkinlikler/:id`, `DELETE /yetkinlikler/:id` | `KOORDINATOR` | — | Rol dışı 403 |
| `GET /pozisyonlar`, `GET /pozisyonlar/sehirler`, `GET /pozisyonlar/:id` | `OTURUM_GEREKLI` | — | — |
| `POST /pozisyonlar` | `FIRMA_SAHIBI` | `firma_id` oturumdan | — |
| `PATCH /pozisyonlar/:id`, `DELETE /pozisyonlar/:id` | `FIRMA_SAHIBI` | `pozisyon.firma_id` (kilit sonrası) | 404 "Pozisyon bulunamadı" |
| `POST /pozisyonlar/:id/yetkinlikler`, `PATCH`/`DELETE /pozisyonlar/:id/yetkinlikler/:yetkinlikId` | `FIRMA_SAHIBI` | `pozisyon.firma_id` (kilit sonrası) | 404 "Pozisyon bulunamadı" |
| `GET /ogrenciler` | `KOORDINATOR` | `koordinator_id` oturumdan; sorgudaki `koordinator_id` yok sayılır | Diğer roller 403 |
| `POST /ogrenciler` | `HERKESE_ACIK` (+ `kayit` hız sınırı) | — | — |
| `GET /basvurular`, `GET /basvurular/:id` | `KAPSAMLI_OKUMA` | 6.5 | Liste: boş; tekil: 404 |
| `POST /basvurular` | `OGRENCI_KENDISI` | `ogrenci_id` oturumdan | — |
| `POST /basvurular/:id/geri-cek` | `OGRENCI_KENDISI` | `basvuru.ogrenci_id` (kilit sonrası) | 404 "Başvuru bulunamadı" |
| `POST /basvurular/:id/reddet` | `FIRMA_SAHIBI` | başvuru → pozisyon → `firma_id` (kilit sonrası) | 404 "Başvuru bulunamadı" |
| `GET /stajlar`, `GET /stajlar/:id` | `KAPSAMLI_OKUMA` | 6.5 | Liste: boş; tekil: 404 |
| `POST /stajlar` | `FIRMA_SAHIBI` | başvuru → pozisyon → `firma_id` (kilit sonrası) | 422 `basvuru_id` "Seçilen başvuru bulunamadı" (var olmayan başvuruyla birebir aynı; kimlik gövdededir) |
| `PATCH /stajlar/:id` | `FIRMA_SAHIBI` | staj → başvuru → pozisyon → `firma_id` (kilit sonrası) | 404 "Staj bulunamadı" |
| `GET /ogrenciler/:ogrenciId/yetkinlikler`, `GET …/yetkinlikler/:id` | `OGRENCI_KENDISI_VEYA_KOORDINATORU` | Öğrenci: `:ogrenciId`; koordinatör: `ogrenci.koordinator_id` | 404 "Öğrenci bulunamadı" |
| `POST …/yetkinlikler`, `DELETE …/yetkinlikler/:id`, `POST …/yetkinlikler/onaya-gonder` | `OGRENCI_KENDISI` | `:ogrenciId = aktor.ogrenci_id` | 404 "Öğrenci bulunamadı" |
| `POST /ogrenciler/:ogrenciId/yetkinlikler/tumunu-onayla` | `KOORDINATOR_BAGLI_OGRENCI` | `ogrenci.koordinator_id` | 404 "Öğrenci bulunamadı" |
| `GET /koordinatorler/:koordinatorId/bekleyen-onaylar` | `KOORDINATOR_KENDISI` | `:koordinatorId = aktor.koordinator_id`; `ogrenci_id` filtresi kesiştirilir | 404 "Koordinatör bulunamadı" |
| `POST /ogrenci-yetkinlikleri/:id/onayla`, `…/reddet`, `…/geri-al` | `KOORDINATOR_BAGLI_OGRENCI` | kayıt → öğrenci → `koordinator_id` (kilit sonrası) | 404 (kayıt bulunamadı mesajı) |
| `GET /ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma` | `OGRENCI_KENDISI_VEYA_KOORDINATORU` | Kapsam SQL'de | 404 "Öğrenci bulunamadı" |
| `GET /raporlar/en-cok-talep-edilen-yetkinlikler` | `OTURUM_GEREKLI` | — | — |

Notlar:

- `FIRMA_SAHIBI_VEYA_KOORDINATOR` altında firma kendi kaydını pasifleştirebilir; pasif firma giriş yapamadığı için `aktiflestir` pratikte yalnızca koordinatör tarafından kullanılır.
- Kimliksiz istek tanımlı her yöntemde (biçim ve varlık fark etmeksizin) önce 401 alır. Tanımsız yöntem (405, yalnızca `Allow` bilgisi) ve tanımsız yol (404) kimliksiz de yanıtlanır.

### 6.7 Gövdeden gelen aktör alanları

| Uç | Alan | Karar |
|---|---|---|
| `POST /basvurular` | `ogrenci_id` | Şemadan **kaldırılır**. Gönderilirse 422, `alanlar.ogrenci_id`: "Bu alan kabul edilmez" |
| `POST /pozisyonlar` | `firma_id` | Şemadan **kaldırılır**. Gönderilirse 422, `alanlar.firma_id`: "Bu alan kabul edilmez" |
| `GET /ogrenciler` | `koordinator_id` (sorgu) | Doğrulanır ama **yok sayılır**; her zaman oturumdaki koordinatör kullanılır |
| Liste sorguları (`/stajlar`, `/basvurular`, `bekleyen-onaylar`) | `ogrenci_id`, `firma_id` (sorgu) | Filtre olarak korunur, kapsamla kesiştirilir |

Gerekçe: Gövdeler `strict` şemadır; aktör alanını sessizce yok saymak, istemcinin başka bir kullanıcı adına işlem yaptığını sanmasına yol açar. Açık 422, sözleşme ihlalini görünür kılar. Web istemcisi bu iki ucu çağırmadığı için arayüz etkilenmez. Sorgu filtreleri ise okuma amaçlıdır ve kesiştirme veri sızdırmaz.

### 6.8 Pasif öğrencinin görünürlüğü

- Öğrenci merkezli uçlar (yetkinlik kayıtları, karşılaştırma) yalnızca öğrencinin kendisine ve koordinatörüne açıktır; pasif öğrenci giriş yapamadığı için bu uçlarda pasif öğrenciyi yalnızca koordinatörü görür.
- Firma görünümündeki başvuru ve staj kayıtlarında pasif öğrencinin geçmiş kayıtları görünür kalır. Bu davranış iş kuralı onayına bağlıdır (bkz. 11).

---

## 7. Hata modeli eklemeleri

crud-api 5.2 tablosundaki ayrılmış kodlar kullanıma alınır ve yeni kodlar eklenir.

| Kod | HTTP | Mesaj |
|---|---|---|
| `KIMLIK_DOGRULANMADI` | 401 | "Bu işlem için giriş yapmalısınız" |
| `GIRIS_BASARISIZ` | 401 | "Kullanıcı adı veya şifre hatalı" |
| `YETKISIZ` | 403 | "Bu işlem için yetkiniz yok" |
| `SIFRE_DEGISTIRILMELI` | 403 | "Devam etmek için şifrenizi değiştirmelisiniz" |
| `CSRF_GECERSIZ` | 403 | "İstek doğrulanamadı. Sayfayı yenileyip tekrar deneyin" |
| `COK_FAZLA_ISTEK` | 429 | "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin" |

- 401 yanıtlarında `alanlar` her zaman `{}`'dir.
- 429 yanıtı `Retry-After` başlığı taşır.

---

## 8. Yapılandırma

### 8.1 `createApp` bağımlılıkları

| Alan | Tip | Varsayılan | Not |
|---|---|---|---|
| `guvenliCerez` | boolean | `false` | `true` iken `Secure` ve `__Host-` öneki |
| `demoHesapKorumasi` | boolean | `false` | `true` iken 4.9 giriş denetimi |
| `hizSinirlari` | `{ giris, girisKullanici, kayit, sifre, rapor: { adet, pencereMs } }` | 4.8 değerleri | Test uygulaması yüksek değer verir |
| `saat` | `() => Date` | `() => new Date()` | Yalnızca hız sınırı penceresi için; oturum süreleri veri tabanı `now()` ile hesaplanır |

`server.ts`: `guvenliCerez = demoHesapKorumasi = (nodeEnv === 'production')`.

### 8.2 Ortam değişkenleri

| Anahtar | Tip | Varsayılan | Aralık |
|---|---|---|---|
| `GIRIS_HIZ_SINIRI` | tam sayı | 10 | 1..100000 |
| `KAYIT_HIZ_SINIRI` | tam sayı | 5 | 1..100000 |
| `RAPOR_HIZ_SINIRI` | tam sayı | 60 | 1..100000 |
| `DATABASE_SSL` | `disable` / `require` / `verify-full` | `disable` | Production'da `verify-full` zorunlu (8.3) |
| `DATABASE_SSL_CA` | dosya yolu (PEM) | — | Yalnızca `verify-full` ile; development'ta verilmezse Node sistem CA deposu, **production'da zorunlu** (8.3) |
| `TRUST_PROXY` | hop sayısı (0..10) veya virgüllü IP/CIDR listesi | kapalı | `true` ve önceden tanımlı adlar (`loopback` vb.) reddedilir; `0` = kapalı |
| `COOKIE_SECURE` | `true`/`false` | verilmezse `NODE_ENV=production` veya loopback dışı `HOST` ise `true` | — |

Pencere süreleri sabittir (4.8). Oturum süreleri sabittir (4.4).

TLS modları: `disable` TLS kullanmaz (yerel geliştirme); `require` şifreler ancak sertifikayı doğrulamaz (ortadaki adam riski kalır, yalnızca geçiş/iç ağ); `verify-full` sertifika zincirini ve sunucu adını doğrular (`rejectUnauthorized: true`, `DATABASE_SSL_CA` ile CA). `DATABASE_SSL_CA` verilip mod `verify-full` değilse yapılandırma reddedilir (CA'nın sessizce yok sayılmaması için). `DATABASE_URL` içinde `ssl`, `sslmode`, `sslrootcert`, `sslcert`, `sslkey`, `sslnegotiation`, `uselibpqcompat`, `options` sorgu parametreleri **tüm ortamlarda** reddedilir (yalnızca anahtar adı `DATABASE_URL` raporlanır): `pg` bu parametrelerden TLS ayarı türetip `DATABASE_SSL` ayarını sessizce ezebilir (ör. `sslmode=disable`). Havuza sabit `idle_in_transaction_session_timeout = 30 sn` eklenir (`config/zaman-asimlari.ts`): açık transaction'da takılı kalan bağlantı sunucu tarafından koparılır ve havuz tükenmez.

**Uygulama veri tabanı rolü.** API şema sahibi (süper kullanıcı) ile DEĞİL `staj_app` rolüyle bağlanır. `db/roller.sql` rolü oluşturur: `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, tüm tablolarda yalnızca `SELECT/INSERT/UPDATE/DELETE`, sequence'lerde `USAGE/SELECT`; `TRUNCATE` ve DDL yoktur. Yetkiler `apps/api/src` ve trigger fonksiyonlarındaki gerçek yazma hedeflerinden çıkarılmış TABLO BAŞINA minimumdur (matris `db/roller.sql` başlığında): `kullanici` için yalnızca `INSERT` ve sütun düzeyinde `UPDATE(aktif_mi, sifre_hash, sifre_degistirilmeli)`; sözlük tablolarında (`sektor`, `yetkinlik_kategori`, `seviye`, `onay_duzeyi`, `yetkinlik_talebi`, `sektor_talebi`) ve `koordinator`'da yalnızca `SELECT`; `basvuru`, `staj`, `firma`, `pozisyon` için `INSERT/UPDATE` (silme yok). `SELECT … FOR UPDATE/SHARE` kilitleri tabloda en az bir sütunda `UPDATE` ister; salt kilitlenen `ogrenci`/`koordinator` için yalnızca elle değiştirilemeyen `GENERATED ALWAYS` kimlik sütununda `UPDATE` verilir. `ALTER DEFAULT PRIVILEGES` bilerek yoktur: ileride eklenen tablolara otomatik yazma yetkisi sızmaz, yeni yazma ihtiyacı `roller.sql`'e açıkça eklenir. `PUBLIC`'ten `CREATE` (şema) ve `TEMPORARY` (veri tabanı) geri alınır. Rol adı `app_rol` psql değişkeniyle değiştirilebilir (varsayılan `staj_app`). Betik parolayı `\getenv` ile ortamdan okur, işlem içinde `log_statement='none'` ve `log_min_error_statement='panic'` ayarlar (parola sunucu günlüğüne düşmez) ve parola yoksa gerçek bir SQL hatasıyla (çıkış kodu ≠ 0) durur. `NOINHERIT`: sonradan başka bir role üye yapılsa bile yetki devralmaz; `CONNECTION LIMIT 20`: kaçak istemci tüm sunucu bağlantılarını tüketemez. Parola dosyada yoktur: `psql -c '\getenv app_sifre APP_DB_PASSWORD' -f db/roller.sql` (`APP_DB_PASSWORD` ortamdan); betik idempotenttir (rol varsa `ALTER`; parola döndürme için de kullanılır) ve değişken verilmezse hata ile durur. Tetikleyici fonksiyonları `SECURITY INVOKER` olduğundan `staj_app` yetkileriyle çalışır. Docker'da `db/roller.sh` (`03-roller.sh`) `APP_DB_PASSWORD` ile aynı işi ilk kurulumda yapar. Şema/seed ve test veri tabanı kurulumu süper kullanıcıyla kalır (`TEST_DATABASE_URL`, `E2E_DATABASE_URL`).

### 8.3 Başlatma koruması

`URETIM_ONKOSULLARI_TAMAM` sabiti kaldırıldı; önkoşullar artık her başlatmada **denetlenir** (fail-closed).

| Denetim | Koşul | Sonuç | Yer |
|---|---|---|---|
| TLS | `production` ve `DATABASE_SSL ≠ verify-full` | Başlatma reddedilir | `baslatmaEngeli()` (saf) |
| CA | `production` ve `DATABASE_SSL_CA` yok | Başlatma reddedilir | `baslatmaEngeli()` |
| Çerez | `production` ve `COOKIE_SECURE=false` (Secure olmayan çerez) | Başlatma reddedilir | `baslatmaEngeli()` |
| Host listesi | `production` ve `IZINLI_HOSTLAR` verilmemiş veya yalnızca loopback | Başlatma reddedilir (DNS rebinding savunması) | `baslatmaEngeli()` |
| CORS | `production` ve `CORS_ORIGIN` içinde `https://` ile başlamayan origin | Başlatma reddedilir | `baslatmaEngeli()` |
| Loopback | `development`/`test` ve `HOST` loopback değil | Başlatma reddedilir; TLS modu fark etmez | `baslatmaEngeli()` (saf) |
| Rol yetkisi | `production` ve aşağıdakilerden biri doğru ya da bilgi okunamadı | Başlatma reddedilir | `rolEngeli()` (saf) + `db/rol-denetimi.ts` |
| Demo hesap | `production` ve ortak `sifre_hash` var (4.9) | Başlatma reddedilir | `demoHesapEngeli()` (saf) |

`baslatmaEngeli` production'da tüm eksikleri birlikte (satır satır) raporlar. Rol yetkisi denetimi tek sorguyla şunlara bakar: `current_user` için `rolsuper`, `rolcreaterole`, `rolcreatedb`, `rolreplication`, `rolbypassrls`; `session_user <> current_user` (SET ROLE ile kimlik değişimi); `session_user`'ın yetkili bir role (yukarıdaki bayraklardan biri veya `pg_execute_server_program`, `pg_write_server_files`, `pg_read_server_files`) üyeliği; `public` şemada (tablo, fonksiyon, şemanın kendisi) nesne sahipliği (`pg_has_role(session_user, sahip, 'MEMBER')`); `public` şemada veya veri tabanında `CREATE` yetkisi. `staj_app` bu denetimden geçer, şema sahibi/süper kullanıcı kalır (entegrasyon testi: `db-rolu.integration.test.ts`).

**Ters vekil gereksinimi (production).** Production TLS'i vekilde sonlandırır; API'nin önünde vekil bulunması beklenir. Vekil arkasında `TRUST_PROXY` verilmeli (4.8), `IZINLI_HOSTLAR` vekilin ilettiği genel alan adlarını içermeli, `CORS_ORIGIN` `https://` olmalı ve çerez `Secure` kalmalıdır. Vekil `X-Forwarded-For` başlığını istemciden gelen değeri EZEREK/EKLEYEREK iletmelidir.

- Karar: development/test'te loopback dışı `HOST` hiçbir koşulda kabul edilmez; yalnızca production (yukarıdaki denetimler geçerek) ağa açılabilir. Gerekçe: `NODE_ENV` yazılmazsa varsayılan `development` olur; `HOST=0.0.0.0` ile korumasız ağ açılımı engellenir.
- Rol denetimi veri tabanı bağlantısı kurulduktan sonra, demo hesap denetiminden önce yapılır. Mesajlar Türkçedir ve stderr'e senkron yazılır. Rol yetkisi denetimi development'ta uygulanmaz (yerel kurulum süper kullanıcı kullanabilir).
- `demoHesapEngeli(nodeEnv, ortakOzetVar)` saf fonksiyondur; `server.ts` çağırır.

### 8.4 Log

- Redaksiyon listesine eklenir: `mevcut_sifre`, `yeni_sifre`, `yeni_sifre_tekrar`, `csrf_token`, `req.headers.cookie`, `req.headers["x-csrf-token"]`, `res.headers["set-cookie"]`.
- Erişim log'una `kullaniciId` ve `rol` eklenir (aktör varsa). Kullanıcı adı yazılmaz.
- Başarısız giriş `info` seviyesinde yalnızca `hataKodu` ile loglanır; girilen kullanıcı adı yazılmaz.

#### 8.4.1 Denetim izi

Şema değişikliği olmadan, log tabanlı denetim izi tutulur (`apps/api/src/config/denetim.ts`). Kayıtlar `kanal: "denetim"` alanlı pino alt logger'ıyla `info` seviyesinde yazılır; log toplayıcıda bu alanla ayrıştırılıp daha uzun saklanmalıdır.

| Alan | Anlam |
|---|---|
| `olay` | Sabit olay adı (TS birleşimi `DenetimOlayi`) |
| `aktorKullaniciId`, `aktorRol` | İşlemi yapan oturum aktörü |
| `hedef` | Yalnızca sayısal kimlikler (ör. `{ "firma_id": 3 }`) |
| `ayrinti` | Sayısal özetler / sabit durum sözcükleri (ör. `eski_durum`, `yeni_durum`, `basvuru_reddedilen`) |
| `sonuc` | `basarili` (yalnızca başarılı işlemler loglanır) |

Olaylar: `firma.pasiflestirme`, `firma.aktiflestirme`, `pozisyon.pasiflestirme`, `basvuru.kabul`, `staj.olusturma`, `staj.durum_degisikligi`, `ogrenci_yetkinlik.silme`, `ogrenci_yetkinlik.koordinator_onay`, `ogrenci_yetkinlik.koordinator_ret`, `ogrenci_yetkinlik.koordinator_geri_alma`, `ogrenci_yetkinlik.toplu_onay`. (Öğrenci ve koordinatör hesabını pasifleştiren bir uç bu sürümde yoktur.)

- **Kişisel veri yazılmaz:** ad, e-posta, kullanıcı adı, IP ve serbest metin (karar gerekçesi/açıklama) kayda girmez; `hedef` tip düzeyinde yalnızca `number` kabul eder.
- **Yalnızca COMMIT sonrası:** servisler kaydı transaction içinde tampona (`denetimTamponuOlustur`) ekler, `withTransaction` başarıyla dönünce yazar. Geri alınan işlem iz bırakmaz; 40001/40P01 yeniden denemesinde tampon sıfırlanır (çift kayıt olmaz).
- Idempotent tekrar (zaten pasif/aktif firma, zaten pasif pozisyon, aynı staj durumu) durum değişmediği için kaydedilmez. Firma aktifleştirmede repository, UPDATE'ten önceki değeri aynı ifadede (`FOR UPDATE` alt sorgusu) döndürür.
- **Seviye:** denetim alt logger'ı `info` seviyesine sabitlenmiştir ve kök logger'ın `LOG_LEVEL` değerinden etkilenmez; `LOG_LEVEL=warn` veya `error` iken de denetim kayıtları yazılır (birim testle doğrulanır).
- **Belirsiz COMMIT:** COMMIT sonucu belirsiz kalırsa (bağlantı COMMIT sırasında koparsa) `withTransaction` hata fırlattığı için kayıt atılmaz; işlem gerçekte kalıcı olmuş olabilir. Bu durumda denetim izinde eksik kayıt olabilir, kaybı yerine yanlış kayıt tercih edilmemiştir.
- Sınırlama: log tabanlı izdir; süreç COMMIT ile log yazımı arasında çökerse kayıt kaybolabilir (aynı transaction'lı tablo tabanlı iz şema değişikliği gerektirir; ayrı iş).

---

## 9. Test stratejisi

### 9.1 Test yardımcıları (`apps/api/test/helpers/oturum.ts`)

| Yardımcı | İş |
|---|---|
| `oturumAc(havuz, kullaniciId)` | Uygulamanın kendi oturum repository fonksiyonuyla doğrudan oturum satırı yazar (bcrypt ve HTTP yok); `{ cerez, csrf }` döner |
| `ogrenciOturumu / firmaOturumu / koordinatorOturumu(havuz, profilId)` | Profil kimliğinden `kullanici_id` çözer, `oturumAc` çağırır |
| `oturumlu(app, oturum)` | `get/post/patch/delete` yöntemleri olan istemci döner; her istek `Cookie` ve `X-CSRF-Token` taşır. Zincir Supertest ile aynıdır (`.send()`, `.query()`, `.expect()`) |
| `sifreAta(havuz, kullaniciId, sifre)` | Gerçek bcrypt özeti yazar (giriş testleri için) |
| `createTestApp(havuz, secenek?)` | `hizSinirlari` varsayılan olarak yüksek; hız sınırı ve demo koruması testleri seçenekle düşük değer / `true` verir |

Test parolaları çalışma anında rastgele üretilir; kaynakta sabit parola bulunmaz.

### 9.2 Mevcut testlerin geçişi

Her test dosyasında `request(app)` çağrısı, uçun kuralına uygun aktörün `oturumlu(...)` istemcisiyle değiştirilir. Aktör, testin zaten kurduğu fixture'dan seçilir (pozisyonun firması, başvurunun öğrencisi, öğrencinin koordinatörü). `HERKESE_ACIK` uçların testleri (kayıt, sağlık) değişmez.

### 9.3 Yeni testler

| Grup | İçerik |
|---|---|
| Oturum uçları | Başarılı giriş, genel hata (yok/yanlış/pasif aynı gövde), büyük/küçük harf duyarsız kullanıcı adı, sabit süreli yol (kullanıcı yokken bcrypt çağrıldığı), çıkış idempotent, `ben` 401/200, süre dolumu (boşta ve mutlak), 10 oturum sınırı, oturum sabitleme (girişte yeni token) |
| Şifre değiştirme | AC-02.1–02.4, tüm oturumların silinmesi, yeni çerez/CSRF, hız sınırı |
| İK-32 | Bayraklı hesap: `ben`/`cikis`/`sifre-degistir` dışındaki her uç 403; değişimden sonra erişim açılır |
| İK-45 | Pasif hesap giriş yapamaz; firma pasifleştirildiğinde oturumu bir sonraki istekte 401; yeniden aktifleştirmede eski çerez geçersiz |
| Rol matrisi | 6.6 tablosundaki her uç × (oturumsuz, ogrenci, firma, koordinator): 401/403/izinli |
| IDOR | Her sahiplik kuralı için "başka firmanın/öğrencinin/koordinatörün kaynağı" → 404 ve gövdesi "hiç olmayan kimlik" ile birebir aynı; liste kapsamı; `GET /ogrenciler?koordinator_id=<başka>` yok sayılır (regresyon) |
| CSRF | Oturumlu yazma isteği token'sız/yanlış token'la 403; yabancı Origin 403; gövdesiz uçlar dahil; oturumsuz giriş token'sız çalışır |
| Hız sınırı | Sınırda 429 + `Retry-After`; pencere sonunda açılır; kayıt kovası iki uçta ortak; bellek üst sınırı (birim) |
| Varsayılan red | Statik rota taraması; kuralsız örnek rota 500 + log (birim) |
| Demo koruması | `demoHesapEngeli` saf fonksiyon; `demoHesapKorumasi=true` iken ortak özetli hesapla giriş 401 |

---

## 10. Kabul kriterleri

| Kod | Kriter |
|---|---|
| AK-01 | Doğru bilgilerle giriş 200 ve httpOnly + SameSite=Lax çerez döner; production'da `Secure` ve `__Host-` öneki vardır |
| AK-02 | Kullanıcı yok, şifre yanlış ve hesap pasif durumlarında gövde ve durum kodu birebir aynıdır (AC-01.2, AC-01.3) |
| AK-03 | Veri tabanında düz oturum token'ı bulunmaz; `token_hash` 32 bayttır |
| AK-04 | Çıkıştan, şifre değişiminden ve hesap pasifleştirmeden sonra eski çerez 401 alır |
| AK-05 | Boşta 30 dakika veya giriş üzerinden 8 saat geçen oturum 401 alır |
| AK-06 | `sifre_degistirilmeli` hesap şifre değiştirmeden izinli üç uç dışında hiçbir uca erişemez (İK-32, FR-37) |
| AK-07 | Oturumlu her yazma isteği geçerli `X-CSRF-Token` olmadan 403 alır; yabancı Origin 403 alır |
| AK-08 | Giriş ve kayıt uçları sınır aşımında 429 ve `Retry-After` döner; bcrypt çalışmaz |
| AK-09 | 6.6 tablosundaki her uç için rol matrisi testi geçer; rol dışı istek 403 alır (NFR-03, AC-01.4) |
| AK-10 | Kapsam dışı kaynak 404 alır ve gövdesi var olmayan kaynakla aynıdır (AC-09.4, AC-15.5, AC-18.4) |
| AK-11 | `POST /basvurular` ve `POST /pozisyonlar` gövdesinde aktör alanı 422 alır; aktör oturumdan gelir |
| AK-12 | `authorize()` taşımayan bir rota statik testte yakalanır ve çalışma zamanında 2xx üretemez |
| AK-13 | Production modunda ortak özetli (demo) hesap varken API başlamaz |
| AK-14 | Web: oturumsuz kullanıcı giriş ekranını görür; 401'de giriş ekranına döner; rolüne ait olmayan sekmeler görünmez; İK-32 hesabı yalnızca şifre değiştirme ekranını görür |
| AK-15 | Mevcut API entegrasyon, bütünlük, güvenlik ve uçtan uca testleri oturumlu istemcilerle yeşildir |

---

## 11. Kararlar, belirsizlikler ve açık riskler

| Konu | Karar | Gerekçe / durum |
|---|---|---|
| Oturum türü | Sunucu taraflı, PostgreSQL | Anında iptal (çıkış, pasifleştirme); JWT iptali ek altyapı ister |
| Çerez imzası | Yok | 256 bit rastgele token + veri tabanı doğrulaması yeterli; sır yönetimi gerekmez |
| CSRF yöntemi | Oturumdan türetilen başlık token'ı + Origin denetimi | Ek çerez ve sır yok; gövdesiz uçları da kapsar |
| Pasif hesap mesajı | Genel "Kullanıcı adı veya şifre hatalı" | Hesap durumunu sızdırmaz. AC-01.3 yalnızca reddi şart koşar |
| Koordinatörün başvuru/staj görünürlüğü | Bağlı öğrencilerle sınırlı (İK-27) | `basvuru-ve-kayit-api.md` 9. bölümdeki "koordinatör hepsi" ifadesiyle çelişir; sözlük kuralı esas alındı. Analist onayı gerekir |
| Pasif öğrencinin firma görünümündeki geçmişi | Görünür kalır | Analist onayıyla veri sözlüğüne İK-53 olarak işlendi (v0.9); öğrenci merkezli veriler yalnızca koordinatörüne görünür |
| Demo hesaplarında `sifre_degistirilmeli` | Mevcut değerler korunur (yalnızca `gakinci` TRUE) | Hepsi TRUE olursa her demo oturumunda şifre değişimi gerekir ve belgedeki demo şifresi geçersizleşir; üretim riski 4.9 korumasıyla kapatılır |
| Kayıt ucunda alan belirten çakışma mesajı | Korunur | AC-25.3; hesap varlığı sızıntısı `kayit` hız sınırıyla azaltılır |
| Firma yanıtındaki `kullanici_id` | Bu turda korunur | Kaldırmak kırıcı değişikliktir; ayrı değerlendirilecektir |
| Hız sınırı deposu | Süreç belleği, tek süreç dağıtımı | Şema değişikliği yasak; `HizDeposu` arayüzü ileride Redis'e geçişi tek noktaya indirir. Çok süreçli dağıtım desteklenmez (açık risk) |
| Üretime çıkış | Önkoşullar denetlenerek açıldı | TLS (`verify-full`), yetkisiz DB rolü ve demo hesapsız veri her başlatmada doğrulanır (8.3). Kalan: ters proxy/istek sınırı, eşzamanlı bcrypt sınırı |
