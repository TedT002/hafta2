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
   - Zorunlu alanlar, e-posta biçimi, minimum 8 karakter şifre, geçerli `http://` / `https://` web adresi, pozitif tam sayı kimlikler, `YYYY-AA-GG` tarih biçimi, `bitis_tarihi >= baslangic_tarihi` kuralı ve `staj` durum geçişleri (`planlandi → devam_ediyor | iptal`, `devam_ediyor → tamamlandi | iptal`) istek gönderilmeden önce denetlenir.
   - Hatalar ilgili alanın hemen altında (`AlanHatasi` bileşeni ve `aria-describedby` ile) gösterilir.
2. **Sunucu ve Ağ Hataları (`apps/web/src/utils/hataMesajlari.ts`, `HataKutusu.tsx`):**
   - `apps/api` tarafından döndürülen `{ hata: { kod, mesaj, alanlar } }` zarfı ayrıştırılır.
   - `422 DOGRULAMA_HATASI` yanıtlarındaki alan bazlı mesajlar hem genel uyarı kutusunda hem de form alanlarının altında gösterilir.
   - `409 KULLANIMDA`, `409 BENZERSIZ_CAKISMA`, `409 DURUM_CAKISMASI`, `404 KAYIT_BULUNAMADI` ve `503 VERITABANI_ERISILEMIYOR` durumları kullanıcıya Türkçe başlık ve açıklamayla sunulur.
   - API sunucusuna erişilemediğinde (`AG_HATASI`), kullanıcıya servisin çalışıp çalışmadığını kontrol etmesini öneren yönlendirme ve **Tekrar Dene** butonu gösterilir.

## 4. Yerel Çalıştırma

API (`http://127.0.0.1:3000`) ve PostgreSQL çalışırken:

```bash
npm run dev -w apps/web
```

Vite geliştirme sunucusu `http://localhost:5173` adresinde açılır ve `/api` isteklerini `http://127.0.0.1:3000` adresine yönlendirir (`apps/web/vite.config.ts`). Farklı bir API adresi kullanmak için `VITE_API_BASE_URL` ortam değişkeni tanımlanabilir.
