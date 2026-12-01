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
3. **Adım 3 — Öğrenci Staj Durumunu Takip Et:** Öğrenci ID (ör. demo öğrenci `ogrenci001` için `1`) girilerek staj kayıtları ve güncel durumları (`Planlandı`, `Devam Ediyor`, `Tamamlandı`, `İptal`) görüntülenir.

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
