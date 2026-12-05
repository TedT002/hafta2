# 12 — Kullanıcı Kılavuzu

| Alan | Değer |
|---|---|
| Proje | Staj ve Sektör Yetkinlik Haritası (Proje 2, Grup 2) |
| Belge sürümü | v1.1 |
| Hazırlayan | Leyla Kurt — Dokümantasyon ve Sunum |
| Tarih | 04.12.2026 (v1.1: 05.12.2026) |
| İlgili görev | P2-18 — Kullanıcı kılavuzu ve teknik rapor hazırla (#29) |
| İlgili belgeler | [Web Ekranları ve Akış](web/ekranlar-ve-akis.md) · [Kimlik ve Yetki Sözleşmesi](api/kimlik-ve-yetki-api.md) · [Kurulum Doğrulaması](10-sql-sorgulari-ve-kurulum-dogrulama.md) |

Bu kılavuz, web arayüzünü (`http://localhost:5173`) kullanan **Öğrenci**, **Firma** ve **Staj Koordinatörü** rollerinin günlük iş akışlarını, oturum/yetki kurallarını ve hata mesajlarının çözüm adımlarını açıklar.

---

## 1. Sistem Gereksinimleri ve Erişim

### 1.1 Yerel Ortamda Başlatma

Uygulamanın yerel ortamda çalışması için Docker Compose ile PostgreSQL 16 veri tabanı, Express 5 API sunucusu ve Vite web arayüzü ayakta olmalıdır:

```bash
docker compose up -d          # PostgreSQL 16 (healthy olana kadar bekleyin)
npm run dev -w apps/api       # REST API: http://127.0.0.1:3000/api/v1
npm run dev -w apps/web       # Web Arayüzü: http://localhost:5173
```

### 1.2 Demo Hesaplar ve Kendi Kendine Kayıt

`db/seed.sql` ile yüklenen sentetik demo hesapların tümünde ortak şifre `StajDemo2026!` kullanılır:

| Rol | Örnek Kullanıcı Adı | Şifre | Açıklama |
|---|---|---|---|
| **Koordinatör** | `skaraca` | `StajDemo2026!` | Bölüm staj koordinatörü; yetkinlik sözlüğünü ve firma kayıtlarını yönetir, bağlı öğrencileri izler |
| **Firma** | `bulutyazilim` | `StajDemo2026!` | Aktif sektörlü örnek firma hesabı |
| **Öğrenci** | `ogrenci001` | `StajDemo2026!` | Sektör karşılaştırmasında sonuç veren örnek yetkinlik kayıtlarına sahip öğrenci profili |

> **Kendi kendine kayıt:** Giriş ekranındaki kayıt bağlantısından yeni **Öğrenci** veya **Firma** hesabı oluşturulabilir (`POST /api/v1/ogrenciler`, `POST /api/v1/firmalar`). Öğrenci kaydında sistem en az aktif öğrencisi olan aktif koordinatörü otomatik atar (`İK-33`).

---

## 2. Oturum, Şifre Değiştirme ve Rol Bazlı Gezinme

### 2.1 Oturum ve Güvenlik Kuralları

- **Oturum (`HttpOnly` Çerez):** Giriş başarılı olduğunda oturum sunucu tarafında (`oturum` tablosu) saklanır. Tarayıcı `localStorage`/`sessionStorage` üzerinde parola veya oturum token'ı tutmaz.
- **Zorunlu Şifre Değiştirme (`İK-32`):** Geçici şifreyle açılan hesaplarda (`sifre_degistirilmeli = true`; API bu bayrağı zorlar, ancak koordinatör hesabı açma ucu henüz yoktur) giriş sonrası yalnızca **Şifre değiştir** ekranı ve **Çıkış** düğmesi gösterilir; yeni şifre belirlenmeden diğer sekmelere geçilemez.
- **Normal Şifre Değiştirme ve Çıkış:** Üst sağdaki kullanıcı menüsündeki **Şifre değiştir** düğmesiyle ilgili ekrana ulaşılabilir veya **Çıkış** ile oturum sonlandırılabilir.
- **CSRF Koruması:** Tüm oluşturma/güncelleme/silme istekleri `X-CSRF-Token` başlığı ile korunur.

### 2.2 Rol–Sekme Erişim Matrisi

Üst gezinme çubuğundaki sekmeler oturumdaki role göre filtrelenir (asıl yetkilendirme sunucu tarafında `NFR-03` ile zorlanır):

| Sekme | Öğrenci | Firma | Koordinatör |
|---|---|---|---|
| **Öğrenci Akışı** | Erişebilir | — | Erişebilir |
| **Yetkinlikler** | Salt okuma (listele/ara) | Salt okuma (listele/ara) | Tam CRUD (ekle/düzenle/sil) |
| **Firmalar** | — | Yalnızca kendi firma profili: güncelleme ve hesabı pasifleştirme | Liste, kayıt, düzenleme, pasifleştirme, aktifleştirme |
| **Stajlar** | Kendi staj kayıtlarını görüntüler | Kendi pozisyonlarının stajlarını görür, oluşturur, günceller | Bağlı öğrencilerinin stajlarını görüntüler |
| **Pozisyonlar** | Aktif pozisyonları arar ve inceler | Kendi pozisyonlarını listeler ve inceler | Tüm aktif pozisyonları arar ve inceler |
| **Öğrenci Filtresi** | — | — | Bağlı öğrencileri yetkinlik/seviye/onay düzeyine göre filtreler |
| **Sektör Karşılaştırması** | Kendi profilini sektörle karşılaştırır | — | Bağlı bir öğrenciyi seçip sektörle karşılaştırır |
| **Raporlar** | En çok talep edilen yetkinlikler | En çok talep edilen yetkinlikler | En çok talep edilen yetkinlikler |

---

## 3. Öğrenci İş Akışları

### 3.1 Pozisyon Arama ve Ayrıntı İnceleme

1. **Pozisyonlar** sekmesini açın.
2. Sektör, firma, yetkinlik, kendi seviyeniz, çalışma şekli (`yerinde`, `uzaktan`, `hibrit`), pozisyon türü (`staj`, `giris_seviyesi`), şehir veya anahtar kelimeyle filtreleyin.
3. Uygulanan filtreler kaldırılabilir etiketler olarak listelenir ve tarayıcı adres çubuğuna (`?sekme=pozisyonlar&...`) yazılır; bağlantı paylaşıldığında aynı filtre sonuçları açılır.

![Pozisyon araması ekranı](ekran-goruntuleri/01-pozisyon-arama.png)

4. Bir pozisyon kartına tıklayarak sağdaki/altındaki ayrıntı panelinde **Zorunlu** ve **Tercih** yetkinlikleri, beklenen minimum seviyeyi (`Başlangıç`, `Orta`, `İleri`) ve minimum onay düzeyini (`Beyan`, `Koordinatör onaylı`, `Firma onaylı`) inceleyin.

![Pozisyon ayrıntısı ekranı](ekran-goruntuleri/02-pozisyon-detay.png)

### 3.2 Sektör Karşılaştırması

1. **Sektör Karşılaştırması** sekmesini açın (öğrenci rolünde kimlik oturumdan otomatik alınır).
2. Hedeflediğiniz sektörü seçin. Sistem, o sektördeki aktif pozisyonların **en az %30'unda** geçen yetkinlikleri sektörün beklentisi kabul eder (`İK-41`) ve sizin sayılan yetkinliklerinizle karşılaştırır:
   - **Karşılanıyor:** En yüksek sayılan seviyeniz sektörün beklediği seviyeyi karşılıyor.
   - **Seviye yetersiz:** Yetkinliğiniz var ancak seviyeniz beklenen seviyenin altında.
   - **Eksik:** Kayıt yok veya firmanın reddettiği kayıt nedeniyle (`İK-47`, koordinatör onaylı olsa bile) sayılmıyor.

![Sektör karşılaştırması ekranı](ekran-goruntuleri/04-sektor-karsilastirmasi.png)

Mobil cihazlarda karşılaştırma tablosu dar ekrana uyumlu biçimde görüntülenir:

![Mobil görünümde sektör karşılaştırması](ekran-goruntuleri/07-mobil-karsilastirma.png)

### 3.3 En Çok Talep Edilen Yetkinlikler Raporu

**Raporlar** sekmesinde tüm sektörler genelinde veya seçilen tek bir sektörde aktif pozisyonların en çok istediği yetkinlikleri, pozisyon sayılarını, yüzdelik oranları ve en sık istenen minimum seviyeyi inceleyebilirsiniz.

![En çok talep edilen yetkinlikler raporu](ekran-goruntuleri/05-raporlar.png)

### 3.4 Öğrenci Akışı ve Staj Durumu Takibi

- Yetkinlik kaydı ekleme, onaya gönderme ve başvuru oluşturma işlemleri arayüzde sunulmaz; bu işlemler API üzerinden yapılır ([API sözleşmeleri](api/ogrenci-yetkinlik-api.md), [başvuru](api/basvuru-ve-kayit-api.md)).
- **Öğrenci Akışı** sekmesinde tek sayfada 3 adımlı temel senaryoyu (yetkinlik sözlüğünü keşfetme → aktif firmaları inceleme → staj kayıtlarını görüntüleme) takip edebilirsiniz.
- **Stajlar** sekmesinde kendi stajlarınızın durumunu (`Planlandı`, `Devam Ediyor`, `Tamamlandı`, `İptal`) ve tarih aralıklarını izleyebilirsiniz.

---

## 4. Firma İş Akışları

1. **Firma Profili ve Sektör Seçimi (`Firmalar` sekmesi):**
   - Firma temsilcisi yalnızca kendi firma kaydını görür.
   - Şehir, web sitesi (`http://` veya `https://`), açıklama ve sektör bilgisini güncelleyebilirsiniz.
   - **Önemli (`İK-39`):** Sektörü seçilmemiş bir firma aktif pozisyon açamaz; sektör atandıktan sonra kaldırılamaz.
   - Pozisyon oluşturma, güncelleme, pasifleştirme ve yetkinlik beklentilerinin tanımlanması yalnızca API üzerinden yapılır; arayüzde bu işlemler için ekran yoktur ([pozisyon-yonetimi-api.md](api/pozisyon-yonetimi-api.md)). **Pozisyonlar** sekmesi salt okunurdur.
   - Hesabı **Pasifleştir** işlemi satır içi onay ister; onaylandığında firmaya bağlı aktif pozisyonlar kapatılır ve bekleyen başvurular otomatik reddedilir (`İK-49`).
2. **Staj Kaydı Oluşturma ve Güncelleme (`Stajlar` sekmesi):**
   - `beklemede` durumundaki bir başvuru için `basvuru_id`, `baslangic_tarihi` ve opsiyonel `bitis_tarihi` ile yeni staj kaydı oluşturulur. `POST /stajlar` yalnızca `beklemede` başvuruyu kabul eder; başvurunun kabulü ve staj kaydı tek transaction içinde yapılır (`İK-22`). Başvuruların kendisi (oluşturma, geri çekme, ret) şu an yalnızca API üzerinden yapılır; arayüzde başvuru ekranı yoktur.
   - Mevcut stajlarda yalnızca izin verilen durum geçişleri seçilebilir:
     - `Planlandı` → `Devam Ediyor` veya `İptal`
     - `Devam Ediyor` → `Tamamlandı` (bitiş tarihi zorunludur) veya `İptal`
     - `Tamamlandı` ve `İptal` sonlanmış durumlardır; değiştirilemez (`İK-52`).
   - Kurumsal kural (`FR-22`) gereği staj kayıtları silinmez; yalnızca güncellenir.

![Staj kayıtları ekranı](ekran-goruntuleri/06-stajlar.png)

---

## 5. Koordinatör İş Akışları

1. **Yetkinlik Sözlüğü Yönetimi (`Yetkinlikler` sekmesi):**
   - Kategori ve arama metniyle yetkinlikleri filtreleyebilir, yeni yetkinlik ekleyebilir veya mevcut yetkinlikleri güncelleyebilirsiniz.
   - **Silme Koruması:** Bir pozisyonda, öğrenci kaydında veya yetkinlik talebinde kullanılan yetkinlik silinmeye çalışıldığında sistem `409 KULLANIMDA` hatası döndürür ve etkilenen kayıt sayılarını bildirir.
2. **Öğrenci Filtreleme (`Öğrenci Filtresi` sekmesi):**
   - Yalnızca size bağlı aktif öğrencileri yetkinlik, minimum seviye (`Başlangıç` / `Orta` / `İleri`), minimum onay düzeyi (`Beyan` / `Koordinatör onaylı` / `Firma onaylı`) ve ad/soyad/öğrenci no aramasıyla listeleyebilirsiniz.

![Öğrenci filtresi ekranı](ekran-goruntuleri/03-ogrenci-filtresi.png)

3. **Yetkinlik onayı (yalnızca API):** Bağlı öğrencilerin yetkinlik kayıtlarının onayı, reddi, geri alınması ve toplu onayı API düzeyinde vardır; arayüzde ekranı yoktur ([ogrenci-yetkinlik-api.md](api/ogrenci-yetkinlik-api.md)).
4. **Sektör Karşılaştırması ve Firma Yönetimi:**
   - **Sektör Karşılaştırması** sekmesinde bağlı bir öğrenciyi seçip hedef sektörle karşılaştırabilirsiniz.
   - **Firmalar** sekmesinde tüm firmaları aktif/pasif durumuna göre listeleyebilir, yeni firma kaydı açabilir, pasifleştirme ve yeniden aktifleştirme (`POST /firmalar/:id/aktiflestir`) işlemlerini yapabilirsiniz.

---

## 6. Hata Mesajları ve Sorun Giderme

Arayüz, hataları kullanıcı dostu Türkçe başlık ve alan altı mesajlarla gösterir; teknik ayrıntılar (hata kodu ve HTTP durum kodu) hata kutusundaki **Teknik ayrıntı** bölümünde yer alır.

| Hata Kodu / Durum | Ne Zaman Görülür? | Kullanıcı Ne Yapmalıdır? |
|---|---|---|
| `422 DOGRULAMA_HATASI` | Eksik zorunlu alan, geçersiz e-posta/URL, kısa şifre (<8) veya bitiş < başlangıç tarihi | Kırmızı çerçeveli ve odaklanan alanın altındaki mesajı okuyup değeri düzeltin. |
| `401 KIMLIK_DOGRULANMADI` | Oturum süresi doldu veya giriş yapılmadan korunan sayfa açıldı | Giriş ekranında kullanıcı adı ve şifrenizle yeniden oturum açın. |
| `403 SIFRE_DEGISTIRILMELI` | Geçici şifreyle ilk giriş yapıldı (`İK-32`) | Açılan ekranda yeni şifrenizi belirleyin. |
| `403 CSRF_GECERSIZ` | `.env` `CORS_ORIGIN` uyumsuzluğu veya eski CSRF token | İstemci token'ı otomatik yeniler; sürerse sayfayı yenileyin ve `.env` `CORS_ORIGIN=http://localhost:5173` ayarını doğrulayın. |
| `403 YETKISIZ` | Rolün yetkili olmadığı bir işlem denendi (`NFR-03`) | Yalnızca rolünüze açık sekmelerdeki işlemleri kullanın. |
| `409 KULLANIMDA` | Pozisyon/öğrenci/talep tarafından kullanılan yetkinlik silinmek istendi | Yetkinliği silmek yerine adını/açıklamasını güncelleyin. |
| `409 BENZERSIZ_CAKISMA` | Aynı kullanıcı adı, e-posta, firma adı veya yetkinlik adı zaten kayıtlı | Farklı ve benzersiz bir ad/e-posta girin. |
| `409 DURUM_CAKISMASI` | Zaten kabul edilmiş (`beklemede` olmayan) başvuru için staj açma veya sonlanmış stajı değiştirme | Kaydı yenileyip güncel durumunu kontrol edin. |
| `429 COK_FAZLA_ISTEK` | Kısa sürede çok fazla giriş veya kayıt isteği gönderildi | Yanıtta belirtilen bekleme süresi dolduktan sonra tekrar deneyin. |
| `503 VERITABANI_ERISILEMIYOR` / `AG_HATASI` | API sunucusu veya PostgreSQL çalışmıyor | `docker compose ps` ve `npm run dev -w apps/api` durumunu kontrol edip **Tekrar Dene**'ye basın. |
