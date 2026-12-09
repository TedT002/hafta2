# Temel Web Ekranları ve Kullanım Akışı (P2-10)

Bu belge, **P2-10 — Temel web ekranlarını ve hata mesajlarını oluştur** görevi kapsamında `apps/web` altında geliştirilen React + Vite + TypeScript arayüzünün ekran envanterini, uçtan uca öğrenci senaryosunu ve hata mesajı modelini özetler.

## 1. Ekran Envanteri

| Sekme / Ekran | Bileşen | Amaç | İlgili API Uç Noktaları |
|---|---|---|---|
| Öğrenci Akışı | `OgrenciAkisiSayfasi` | Öğrencinin tek ekranda uçtan uca senaryoyu tamamlaması ve API sağlık kontrolü | `GET /health`, `GET /yetkinlik-kategorileri`, `GET /yetkinlikler`, `GET /firmalar`, `GET /firmalar/:id`, `GET /stajlar` |
| Yetkinlikler | `YetkinliklerSayfasi` | Yetkinlik sözlüğünü filtreleme, sayfalama, ekleme, düzenleme ve silme | `GET /yetkinlik-kategorileri`, `GET /yetkinlikler`, `POST /yetkinlikler`, `PATCH /yetkinlikler/:id`, `DELETE /yetkinlikler/:id` |
| Firmalar | `FirmalarSayfasi` | Aktif/pasif firma listesi, yeni firma kaydı, profil/sektör güncelleme, pasifleştirme/aktifleştirme | `GET /sektorler`, `GET /firmalar`, `GET /firmalar/:id`, `POST /firmalar`, `PATCH /firmalar/:id`, `DELETE /firmalar/:id`, `POST /firmalar/:id/aktiflestir` |
| Stajlar | `StajlarSayfasi` | Durum/firma/öğrenci bazlı filtreleme, başvuru kabulüyle staj oluşturma, durum/tarih güncelleme | `GET /stajlar`, `POST /stajlar`, `PATCH /stajlar/:id` |

## 2. Uçtan Uca Öğrenci Kullanım Akışı

`OgrenciAkisiSayfasi` ekranı, P2-10 tamamlanma ölçütü olan *"Öğrenci en az bir temel senaryoyu uçtan uca tamamlayabiliyor"* koşulunu karşılamak için üç adımlı bir akış sunar:

1. **Adım 1 — Yetkinlik Sözlüğünü Keşfet:** Öğrenci kategori seçer veya anahtar kelimeyle arama yapar; listeden hedeflediği yetkinliği seçer.
2. **Adım 2 — Aktif Firmaları İncele:** Sistemdeki aktif firmalar listelenir; öğrenci bir firmayı seçerek şehir, sektör, web sitesi ve açıklama bilgilerini görüntüler.
3. **Adım 3 — Öğrenci Staj Durumunu Takip Et:** Koordinatör, bağlı öğrencilerinin listesinden (`Ad Soyad — öğrenci no`, `GET /ogrenciler`) bir öğrenci seçer; öğrencinin staj kayıtları ve güncel durumları (`Planlandı`, `Devam Ediyor`, `Tamamlandı`, `İptal`) görüntülenir. Öğrenci rolünde sorgu oturumdaki öğrenciye sabittir.

Üç adım tamamlandığında sayfada senaryonun tamamlandığını doğrulayan özet bildirimi gösterilir.

## 3. Hata Mesajları ve Doğrulama Modeli

Arayüz, iki katmanlı Türkçe hata yönetimi uygular:

1. **İstemci Tarafı Form Doğrulaması (`apps/web/src/utils/dogrulama.ts`):**
   - Kurallar `apps/api` şemalarıyla eşitlenmiştir: kullanıcı adı 3-50 karakter ve sunucudaki karakter kalıbı; şifre en az 8 karakter ve en fazla 72 bayt (UTF-8); e-posta; web sitesi en fazla 255 karakter, yalnızca `http://` / `https://` ve içinde kullanıcı adı/parola olmayan adres; firma açıklaması ve yetkinlik açıklaması en fazla 5000, staj karar açıklaması en fazla 2000 karakter; görünmez/kontrol karakterleri reddi. Ayrıca pozitif tam sayı kimlikler, `YYYY-AA-GG` tarih biçimi, `bitis_tarihi >= baslangic_tarihi` ve `staj` durum geçişleri (`planlandi → devam_ediyor | iptal`, `devam_ediyor → tamamlandi | iptal`) istek gönderilmeden önce denetlenir. Sunucu şemaları değişirse bu dosya da güncellenmelidir.
   - Hatalar ilgili alanın hemen altında (`AlanHatasi`, `role="alert"`) gösterilir; hatalı girdi `aria-invalid="true"` ve `aria-describedby` ile bağlanır, zorunlu alanlar `required` işaretlidir ve odak ilk hatalı alana taşınır.
   - Düzenleme formları (`PATCH`) yalnızca başlangıç değerinden farklı alanları gönderir (`utils/degisiklik.ts`); fark yoksa istek atılmaz ve "Değişiklik yok." bilgisi gösterilir. Sektörü olan firmada boş "Sektör seçin" seçeneği kapalıdır (API `sektor_id` için `null` kabul etmez).
2. **Sunucu ve Ağ Hataları (`apps/web/src/utils/hataMesajlari.ts`, `HataKutusu.tsx`):**
   - `apps/api` tarafından döndürülen `{ hata: { kod, mesaj, alanlar } }` zarfı ayrıştırılır.
   - Hata kutusu son kullanıcı dilindedir: başlık ve açıklayıcı mesaj gösterilir; ham hata kodu ve HTTP durumu yalnızca "Teknik ayrıntı" açılır bölümündedir.
   - `422 DOGRULAMA_HATASI` yanıtlarında alan bazlı mesajlar yalnızca form alanlarının altında gösterilir; kutuda genel "Formdaki hatalı alanları düzeltin." mesajı yer alır.
   - `409 KULLANIMDA`, `409 BENZERSIZ_CAKISMA`, `409 DURUM_CAKISMASI`, `404 KAYIT_BULUNAMADI` ve `503 VERITABANI_ERISILEMIYOR` durumları kullanıcıya Türkçe başlık ve açıklamayla sunulur.
   - Sunucuya erişilemediğinde (`AG_HATASI`) "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin." mesajı gösterilir. **Tekrar Dene** düğmesi yalnızca liste/yükleme hatalarında bulunur; form gönderim hatalarında gösterilmez (listeyi yeniler, formu değil).
   - Sağlık kontrolü üç durumu ayırır: "API ve veri tabanı çalışıyor", "API çalışıyor, veri tabanına ulaşılamıyor" (`/health` 503 + `veritabani: erisilemiyor` gövdesi normal yanıt gibi işlenir) ve "API'ye ulaşılamıyor" (ağ hatası).
3. **Geri Alınamayan İşlemler ve Liste Davranışı:**
   - Yetkinlik **Sil** ve firma **Pasifleştir** işlemleri satır içi onay ister ("Emin misiniz? [Sil/Pasifleştir] [Vazgeç]"); odak güvenli seçenek olan Vazgeç'e gider, Esc/Vazgeç odağı tetik düğmeye geri verir.
   - Filtre, sayfa değişimi ve "Tekrar Dene" çağrılarında önceki istek iptal edilir; iptal edilen yanıt ekrana yazılmaz (eski yanıt yarışı önlenir).
   - Silme/pasifleştirme sonrası geçerli sayfa boş kalırsa liste son geçerli sayfaya düşer.

## 4. Yerel Çalıştırma

API (`http://127.0.0.1:3000`) ve PostgreSQL çalışırken:

```bash
npm run dev -w apps/web
```

Vite geliştirme sunucusu `http://localhost:5173` adresinde açılır ve `/api` isteklerini `http://127.0.0.1:3000` adresine yönlendirir (`apps/web/vite.config.ts`). Farklı bir API adresi kullanmak için `VITE_API_BASE_URL` ortam değişkeni tanımlanabilir.

> **CORS notu:** `VITE_API_BASE_URL` farklı bir origin'e (ör. `https://api.ornek.com`) ayarlanırsa tarayıcı istekleri çapraz kaynaklı olur; API tarafındaki `CORS_ORIGIN` ortam değişkeni de web arayüzünün origin'ine göre güncellenmelidir. Varsayılan `/api/v1` yolu (Vite proxy veya aynı origin) bu ayarı gerektirmez.

## 5. Giriş Akışı, Oturum Durumu ve Rol Tablosu (#22)

Sözleşme: `docs/api/kimlik-ve-yetki-api.md`. Oturum, sunucu taraflı ve `HttpOnly` çerezle taşınır; arayüz çerezi okuyamaz.

### 5.1 Oturum durumu

Durum makinesi saf fonksiyondur (`apps/web/src/utils/oturum.ts`, `oturumGecisi`); React bağlamı (`oturum/OturumBaglami.tsx`) yalnızca sunucu yanıtlarını bu makineye iletir. Rol URL'den veya tarayıcı deposundan okunmaz.

| Durum | Ne zaman | Ekran |
|---|---|---|
| `yukleniyor` | Sayfa açılışı, `GET /oturum/ben` bekleniyor | "Oturum denetleniyor…" |
| `oturumsuz` | `ben` 401, çıkış veya çalışırken 401 | Giriş ekranı |
| `oturumsuzMod` | `ben` 404 (yalnızca oturum uçları hiç sunulmayan bir arka uçta) | Geriye uyum için kodda durur; oturum uçları mevcut olduğundan normal akışta oluşmaz |
| `sifreDegisimi` | `sifre_degistirilmeli = true` (İK-32) | Yalnızca zorunlu şifre değiştirme ekranı ve "Çıkış" |
| `oturumlu` | `ben` / giriş 200 | Rolün sekmeleri, kullanıcı adı, rol etiketi, "Şifre değiştir", "Çıkış" |
| `hata` | `ben` ağ hatası veya 5xx | Mesaj ve "Tekrar dene" |

`ben` yanıtı: 200 → oturum; 401 → giriş ekranı; 404 → `oturumsuzMod` (normal akışta oluşmaz; oturum uçları arka uçta vardır); diğerleri → `hata` (sessizce oturumsuz varsayılmaz).

### 5.2 Giriş, CSRF, hata yönetimi

- **Giriş ekranı:** ortada tek kart; "Kullanıcı adı", "Şifre" (göster/gizle düğmesi `aria-pressed`), "Giriş yap". Gönderimde düğme devre dışı ve "Giriş yapılıyor…". Yanlış kullanıcı, yanlış şifre ve pasif hesap aynı genel mesajı gösterir (alan vurgusu yok); 429'da bekleme metni.
- **CSRF:** `X-CSRF-Token` değeri `giris`, `sifre-degistir` ve `ben` yanıt gövdesinden alınır ve yalnızca modül belleğinde tutulur (localStorage/sessionStorage yok). Başlık yalnızca `POST/PATCH/PUT/DELETE` isteklerinde ve token varken eklenir; `GET`'e eklenmez. Çerez `credentials: 'same-origin'` ile gönderilir (Vite proxy / aynı alan).
- **401:** giriş/`ben`/çıkış dışındaki her istekte oturum bellekten silinir ve giriş ekranına dönülür; `?sekme=` korunur, girişten sonra aynı sekmeye dönülür.
- **403:** `SIFRE_DEGISTIRILMELI` → şifre değiştirme ekranı; `CSRF_GECERSIZ` → token `ben` ile bir kez yenilenip istek bir kez tekrarlanır; `YETKISIZ` → sunucunun anlamlı mesajı hata kutusunda gösterilir.
- **Çıkış:** `POST /oturum/cikis`; ağ/sunucu hatasında çerez canlı kalabileceğinden ekran değişmez ve hata gösterilir.

### 5.3 Rol → sekme tablosu

Arayüz yalnızca gizler; asıl yetki denetimi sunucudadır (NFR-03). Tablo `ROL_SEKMELERI` sabitindedir.

| Sekme | Öğrenci | Firma | Koordinatör |
|---|---|---|---|
| Öğrenci Akışı | ✓ | — | ✓ |
| Yetkinlikler | ✓ | ✓ | ✓ |
| Firmalar | — | ✓ | ✓ |
| Stajlar | ✓ | ✓ | ✓ |
| Pozisyonlar | ✓ | ✓ | ✓ |
| Öğrenci Filtresi | — | — | ✓ |
| Sektör Karşılaştırması | ✓ | — | ✓ |
| Raporlar | ✓ | ✓ | ✓ |

Varsayılan sekme (AC-01.1): öğrenci → Öğrenci Akışı, firma → Stajlar, koordinatör → Öğrenci Filtresi. Rolün göremeyeceği bir sekme adres çubuğuna yazılırsa URL `replaceState` ile varsayılana düzeltilir. Rollü modda `?sekme=` her zaman URL'ye yazılır; çünkü parametresiz adres rolün varsayılanına çözülür.

### 5.4 Şifre değiştirme (İK-32)

Üç alan: mevcut şifre, yeni şifre, yeni şifre tekrar. Ön denetim sunucuyla aynıdır (FR-03): yeni şifre en az 8 karakter ve en fazla 72 bayt (UTF-8), tekrar birebir eşleşmeli, yeni şifre mevcutla aynı olamaz; şifreler kırpılmaz. Sunucu `alanlar` hataları ilgili alanın altına bağlanır. Başarıda sunucu yeni oturum açar; bağlam yeni DTO ile güncellenir ve zorunlu moddan kabuğa geçilir.

### 5.5 Sayfa içi rol davranışları (`utils/rolYetenekleri.ts`)

Davranış saf fonksiyonlarda durur: `rolYetenekleri(rol)` ve `sabitKimlikler(oturum)` (birim testli). Arayüz yalnızca gizler/sabitler; zorlama sunucudadır (`docs/api/kimlik-ve-yetki-api.md` 6.6). Hedef: hiçbir rol kendi sekmelerinde açılışta 401/403 almaz ve yetkisi olmayan işlemin düğmesini görmez. Geriye uyum modunda (`rol` yok) bugünkü davranış aynen korunur.

| Alan | Öğrenci | Firma | Koordinatör |
|---|---|---|---|
| Öğrenci Akışı, staj sorgusu | Öğrenci seçimi gizli; sorgu oturumdaki öğrenciye sabit | Sekme yok | Bağlı öğrenciler listesinden seçilir |
| Stajlar filtresi | Öğrenci ID gizli (sabit); yazma yok | Firma ID gizli (sabit); oluştur/güncelle var | Her iki filtre; yazma yok (tabloda öğrenci kimliği gösterilir) |
| Sektör Karşılaştırması | Seçici yok; kendisi sabit (URL'deki `ogrenci_id` yok sayılır) | Sekme yok | Öğrenci seçici (`GET /ogrenciler`) |
| `GET /ogrenciler` | Hiç çağrılmaz | Hiç çağrılmaz | Öğrenci Filtresi ve seçici |
| Öğrenci Filtresi | Sekme yok | Sekme yok | `koordinator_id` çipi/URL parametresi yok (oturumdan gelir) |
| Firmalar | Sekme yok | Liste yok; yalnızca kendi kaydı, profil düzenleme, kendi hesabını pasifleştirme | Liste, düzenleme, pasifleştir/aktifleştir, firma kayıt formu |
| Pozisyonlar | Tümü | Yalnızca kendi pozisyonları (firma filtresi sabit, seçici ve çip yok) | Tümü |
| Yetkinlikler | Salt okuma | Salt okuma | Ekle/düzenle/sil |

Firma kendi hesabını pasifleştirirse sunucu oturumunu düşürür (İK-45); arayüz bunu beklemeden giriş ekranına döner. Aktifleştirme firma rolünde sunulmaz (pasif hesap giriş yapamaz). Gövdeden kaldırılan alanlar (`POST /basvurular.ogrenci_id`, `POST /pozisyonlar.firma_id`, `GET /ogrenciler?koordinator_id`) istemci isteklerinde yer almaz.

### 5.6 Oturumsuz kayıt akışı

Giriş ekranının altında "Firma hesabı oluştur" ve "Öğrenci hesabı oluştur" bağlantıları vardır (`POST /firmalar`, `POST /ogrenciler`; ikisi de `HERKESE_ACIK`).

- Firma formu `components/FirmaKayitFormu.tsx` ayrı bileşendir; açılışta `GET /firmalar` çağırmaz, koordinatörün Firmalar sekmesinde de aynı bileşen kullanılır.
- Öğrenci formu (`components/OgrenciKayitFormu.tsx`): kullanıcı adı, e-posta, şifre, öğrenci no, ad, soyad, bölüm, sınıf (1-4). `rol` ve `koordinator_id` gönderilmez; koordinatör sunucuda otomatik atanır. Ön denetim `ogrenciKayitDogrula` (sunucu kurallarıyla aynı).
- 409 çakışmaları (kullanıcı adı, e-posta, öğrenci no) ve 422 alan hataları ilgili alanın altında gösterilir; alana bağlanamayan hatalar (ör. aktif koordinatör yok, 429) hata kutusunda kalır.
- Başarıda giriş ekranına dönülür ve odaklanan bir bilgi mesajı gösterilir; kayıt sonrası otomatik giriş yapılmaz.
