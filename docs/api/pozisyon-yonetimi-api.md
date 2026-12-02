# Pozisyon Yönetimi API Sözleşmesi

| Alan | Değer |
|---|---|
| Belge sürümü | v1.1 |
| Hazırlayan | Geliştirici — Tarık Kılıç |
| Tarih | 02.12.2026 |
| İlgili işler | EKS-03 (#44) pozisyon oluşturma, güncelleme, pasifleştirme; EKS-04 (#45) pozisyon yetkinlik beklentisi |
| Gereksinimler | FR-18, FR-19 · AC-15.1, 15.2, 15.3, 15.4, 15.5 · İK-18, İK-39, İK-48 |
| Bağlayıcı kaynaklar | `db/schema.sql`, `docs/06-veri-sozlugu.md`, `docs/api/crud-api.md` (zarf, hata modeli, hata kodları), `docs/api/sorgu-ve-rapor-api.md` (okuma uçları) |

**v1.1 değişiklik notu (#22 PR-3).** KIRICI DEĞİŞİKLİK: `POST /pozisyonlar` gövdesinden `firma_id` kaldırıldı; pozisyon her zaman oturumdaki firmaya açılır ve alan gönderilirse 422 "Bu alan kabul edilmez" döner. Tüm yazma uçları yalnızca pozisyonun sahibi firmaya açıktır; başka firmanın pozisyonu (pasif olsa da) 404 "Pozisyon bulunamadı" döner, durumu (409) sızmaz.

Bu belge `GET /pozisyonlar`, `GET /pozisyonlar/sehirler` ve `GET /pozisyonlar/:id` uçlarına (P2-11) yazma uçlarını ekler. Okuma uçlarının sözleşmesi değişmez. Yeni hata kodu eklenmemiştir; `crud-api.md` 5.2 listesi geçerlidir. Hata zarfı, sayfalama ve doğrulama kuralları `crud-api.md` ile aynıdır.

## 1. Uç noktalar

| Yöntem | Yol | Amaç | Başarı | Yetki kuralı |
|---|---|---|---|---|
| POST | `/api/v1/pozisyonlar` | Pozisyon oluştur | 201 + `Location` | `FIRMA_SAHIBI` |
| PATCH | `/api/v1/pozisyonlar/:id` | Pozisyon alanlarını güncelle | 200 | `FIRMA_SAHIBI` |
| DELETE | `/api/v1/pozisyonlar/:id` | Pozisyonu pasifleştir ("silme" yoktur) | 200 | `FIRMA_SAHIBI` |
| POST | `/api/v1/pozisyonlar/:id/yetkinlikler` | Beklenti ekle | 201 + `Location` | `FIRMA_SAHIBI` |
| PATCH | `/api/v1/pozisyonlar/:id/yetkinlikler/:yetkinlikId` | Beklenti güncelle | 200 | `FIRMA_SAHIBI` |
| DELETE | `/api/v1/pozisyonlar/:id/yetkinlikler/:yetkinlikId` | Beklenti sil | 204 | `FIRMA_SAHIBI` |

Tutarlılık: firma uçlarında olduğu gibi pasifleştirme `DELETE`, kısmi güncelleme `PATCH` ile yapılır. Tanımlı olmayan yöntemler 405 + `Allow` döner:

| Kaynak | Allow |
|---|---|
| `/pozisyonlar` | `GET, POST` |
| `/pozisyonlar/sehirler` | `GET` |
| `/pozisyonlar/:id` | `GET, PATCH, DELETE` |
| `/pozisyonlar/:id/yetkinlikler` | `POST` |
| `/pozisyonlar/:id/yetkinlikler/:yetkinlikId` | `PATCH, DELETE` |

Pozisyonun yeniden aktifleştirilmesi bu sözleşmenin kapsamında değildir; `aktif_mi` gövdede gönderilemez (422).

### Kimlik ve yetki

Her yazma ucu `authorize('FIRMA_SAHIBI')` taşır (rol firma değilse 403, oturumsuz 401; `docs/api/kimlik-ve-yetki-api.md` 6.6). Sahiplik (AC-15.5) servis içinde, pozisyon satırı kilitlendikten SONRA `pozisyon.firma_id` ile oturumdaki firma karşılaştırılarak denetlenir; eşleşmezse 404 "Pozisyon bulunamadı" döner ve gövde var olmayan kimlikle birebir aynıdır. Sahiplik denetimi pasiflik (409) denetiminden önce yapılır. `POST /pozisyonlar` firmayı oturumdan alır. Okuma uçları (`GET`) her rolde açıktır (`OTURUM_GEREKLI`).

## 2. Yanıt nesneleri

### 2.1 Pozisyon (yönetim görünümü)

Okuma uçlarından farkı: pasif pozisyonu da gösterir ve `aktif_mi` içerir.

```json
{
  "pozisyon_id": 31,
  "firma_id": 4,
  "baslik": "Backend Stajyeri",
  "aciklama": "REST API geliştirme",
  "pozisyon_turu": "staj",
  "calisma_sekli": "hibrit",
  "sehir": "İzmir",
  "aktif_mi": true,
  "olusturma_tarihi": "2026-12-02T09:30:00.000Z"
}
```

### 2.2 Beklenti

Pozisyon detayındaki `beklentiler[]` öğesiyle aynıdır:

```json
{
  "yetkinlik_id": 1,
  "yetkinlik": "Python",
  "kategori": "Programlama Dili",
  "min_seviye_id": 2,
  "min_seviye": "Orta",
  "min_onay_duzeyi_id": 2,
  "min_onay_duzeyi": "Koordinatör onaylı",
  "onem": "zorunlu"
}
```

## 3. Pozisyon uçları

### 3.1 POST /pozisyonlar

Gövde (`strict`, bilinmeyen alan 422). `firma_id` gövdede YOKTUR; firma oturumdan gelir ve gönderilirse 422 `firma_id`: "Bu alan kabul edilmez".

| Alan | Kural |
|---|---|
| `baslik` | zorunlu, trim, 1..150 karakter |
| `pozisyon_turu` | zorunlu, `staj` \| `giris_seviyesi` |
| `calisma_sekli` | zorunlu, `yerinde` \| `uzaktan` \| `hibrit` |
| `aciklama` | opsiyonel, en fazla 5000 karakter, çok satırlı; boş metin null olur |
| `sehir` | opsiyonel, en fazla 50 karakter; boş metin null olur |

Davranış (tek transaction):

1. Oturumdaki firmanın `firma` ve `kullanici` satırı `FOR SHARE` ile kilitlenir. Hesap pasifse 409 `DURUM_CAKISMASI` (pratikte pasif hesabın oturumu düşer, İK-45; bu yol yarış koşulu içindir). Neden kilit? Eşzamanlı firma pasifleştirmesi (`FOR UPDATE`) ile yarışta pasif firma adına aktif pozisyon doğmasın.
2. Pozisyon `aktif_mi = TRUE` olarak eklenir. Veri tabanı tetikleyicisi İK-39'u uygular: firmanın sektörü boşsa 422 `IS_KURALI_IHLALI` ("Sektörü seçilmemiş firma pozisyon açamaz.", `alanlar.sektor_id`).
3. Aynı firmada aynı başlık: 409 `BENZERSIZ_CAKISMA` (`alanlar.baslik`, `uq_pozisyon_firma_baslik`).

Yanıt: 201, `Location: /api/v1/pozisyonlar/{id}`, gövde 2.1. Oluşan pozisyon `GET /pozisyonlar` aramasında hemen görünür (AC-15.1).

### 3.2 PATCH /pozisyonlar/:id

Gövdede `baslik`, `aciklama`, `pozisyon_turu`, `calisma_sekli`, `sehir` alanlarından en az biri bulunur (kurallar 3.1 ile aynı; `firma_id` ve `aktif_mi` değiştirilemez, gönderilirse 422). `aciklama` ve `sehir` `null` ile temizlenebilir.

Davranış (tek transaction): pozisyon `FOR UPDATE` ile kilitlenir; yoksa 404, pasifse 409 `DURUM_CAKISMASI` ("Pasif pozisyon değiştirilemez"). Başlık çakışması 409 `BENZERSIZ_CAKISMA`. Yanıt 200, gövde 2.1.

### 3.3 DELETE /pozisyonlar/:id (pasifleştirme)

Gövde yoktur. Davranış (AC-15.4, İK-18, İK-48), tek transaction:

1. Pozisyon `FOR UPDATE` ile kilitlenir; yoksa 404. Kilit, başvuru ekleyen işlemlerin İK-18 tetikleyicisindeki `FOR SHARE` kilidiyle çakışır: kilit alındıktan sonra yeni başvuru gelemez, bekleyen bir başvuru commit edilmeden kapatma tamamlanmaz. Böylece toplu ret hiçbir başvuruyu kaçırmaz.
2. `aktif_mi = FALSE` yapılır.
3. Bu pozisyonun `beklemede` başvuruları `ret` olur: `karar_tarihi = now()`, `karar_aciklama = 'Pozisyon kapatıldı'`. `kabul`, `ret`, `geri_cekildi`, `kapandi` başvurulara dokunulmaz.

Adımlardan biri başarısız olursa hiçbiri kalıcı olmaz. Idempotenttir: zaten pasif pozisyonda işlem yapılmaz, `basvuru_reddedilen` 0 döner. Pasif pozisyon `GET /pozisyonlar` aramasında, `/pozisyonlar/sehirler` listesinde ve `GET /pozisyonlar/:id` detayında (404) görünmez.

Yanıt 200:

```json
{
  "pozisyon": { "pozisyon_id": 31, "aktif_mi": false, "...": "..." },
  "etkilenen": { "basvuru_reddedilen": 2 }
}
```

## 4. Beklenti uçları

Tüm beklenti uçları önce pozisyonu `FOR SHARE` ile kilitler: pozisyon yoksa 404, pasifse 409 `DURUM_CAKISMASI`. Neden `FOR SHARE`? Aynı pozisyona eşzamanlı farklı yetkinlik eklenebilir (anahtar farklı), ama pasifleştirme (`FOR UPDATE`) bunların bitmesini bekler.

### 4.1 POST /pozisyonlar/:id/yetkinlikler

Gövde (`strict`):

| Alan | Kural |
|---|---|
| `yetkinlik_id` | zorunlu, tam sayı 1..32767 |
| `min_seviye_id` | zorunlu, tam sayı 1..32767 (seed: 1 Başlangıç, 2 Orta, 3 İleri) |
| `min_onay_duzeyi_id` | opsiyonel, tam sayı 1..32767; varsayılan 1 Beyan (seed: 2 Koordinatör onaylı, 3 Firma onaylı) |
| `onem` | opsiyonel, `zorunlu` \| `tercih`; varsayılan `zorunlu` |

Hatalar: aynı yetkinlik aynı pozisyonda varsa 409 `BENZERSIZ_CAKISMA` (`alanlar.yetkinlik_id`, AC-15.3); var olmayan yetkinlik, seviye veya onay düzeyi 422 `DOGRULAMA_HATASI` (`alanlar.yetkinlik_id` / `min_seviye_id` / `min_onay_duzeyi_id`). Yanıt 201, `Location: /api/v1/pozisyonlar/{id}/yetkinlikler/{yetkinlik_id}`, gövde 2.2. Eklenen beklenti `GET /pozisyonlar/:id` detayında `beklentiler` içinde görünür (AC-15.2).

### 4.2 PATCH /pozisyonlar/:id/yetkinlikler/:yetkinlikId

Gövdede `min_seviye_id`, `min_onay_duzeyi_id`, `onem` alanlarından en az biri bulunur (kurallar 4.1 ile aynı). `yetkinlik_id` değiştirilemez (anahtardır; gerekiyorsa silinip yeniden eklenir). Beklenti yoksa 404 "Pozisyon beklentisi bulunamadı". Geçersiz seviye/onay düzeyi 422. Yanıt 200, gövde 2.2.

### 4.3 DELETE /pozisyonlar/:id/yetkinlikler/:yetkinlikId

Beklenti yoksa 404; varsa silinir, 204 (gövdesiz). Pozisyon ve yetkinlik kayıtları etkilenmez.

## 5. Durum kodları ve hata tablosu

| Durum | Kod | Ne zaman |
|---|---|---|
| 400 | `GECERSIZ_ISTEK` | `:id` / `:yetkinlikId` biçimi geçersiz (abc, 0, 1.5) |
| 404 | `KAYIT_BULUNAMADI` | pozisyon veya beklenti yok; pozisyon başka firmaya ait (tip aralığı dışı kimlik dahil) |
| 401 / 403 | `KIMLIK_DOGRULANMADI` / `YETKISIZ` | oturumsuz / rol firma değil |
| 405 | `YONTEM_DESTEKLENMIYOR` | 1. bölümdeki tablo dışı yöntem |
| 409 | `BENZERSIZ_CAKISMA` | aynı firmada aynı başlık; aynı yetkinlik ikinci kez |
| 409 | `DURUM_CAKISMASI` | pasif firma pozisyon açıyor (yarış); sahibi olduğu pasif pozisyon değiştiriliyor |
| 409 | `ESZAMANLI_ISLEM` | kilit zaman aşımı / çıkmaz (yeniden denenebilir) |
| 422 | `DOGRULAMA_HATASI` | gövde kuralı, bilinmeyen alan, boş PATCH, olmayan yetkinlik/seviye/onay düzeyi; gövdede `firma_id` |
| 422 | `IS_KURALI_IHLALI` | sektörü boş firma pozisyon açıyor (İK-39) |

Hata gövdesi `crud-api.md` 5.1 zarfıdır; veri tabanı iç ayrıntısı hiçbir yanıtta yer almaz.

## 6. Transaction ve kilit özeti

| İşlem | Kilit | Neden |
|---|---|---|
| Pozisyon oluşturma | firma + kullanıcı `FOR SHARE` | Eşzamanlı firma pasifleştirmesiyle yarışta pasif firmaya aktif pozisyon açılmaz |
| Pozisyon güncelleme | pozisyon `FOR UPDATE` | Eşzamanlı pasifleştirmeyle sıralama |
| Pozisyon pasifleştirme | pozisyon `FOR UPDATE` | Başvuru ekleyen işlemlerin `FOR SHARE` kilidiyle sıralanır; toplu ret eksiksiz olur |
| Beklenti ekle/güncelle/sil | pozisyon `FOR SHARE` | Pasifleştirme tamamlandıktan sonra pasif pozisyonda değişiklik olmaz |

Kilit beklemesi `lock_timeout` ile sınırlıdır (55P03 → 409 `ESZAMANLI_ISLEM`).

## 7. Gereksinim izleri

| Gereksinim | Karşılandığı yer |
|---|---|
| FR-18, AC-15.1 | 3.1 (oluşturma, aramada hemen görünme) |
| AC-15.4, İK-18, İK-48 | 3.3 (tek transaction, ret açıklaması, aramadan düşme) |
| İK-39 | 3.1 adım 2 |
| AC-15.5 | 1. bölüm "Kimlik ve yetki" (kilit sonrası sahiplik, 404) |
| FR-19, AC-15.2 | 4.1 (beklenti eklenir, detayda görünür) |
| AC-15.3 | 4.1 (409 `BENZERSIZ_CAKISMA`) |

## 8. Örnek (seed verisi)

"Python, en az Orta, koordinatör onaylı, zorunlu" beklentisi:

```http
POST /api/v1/pozisyonlar/31/yetkinlikler
Content-Type: application/json

{ "yetkinlik_id": 1, "min_seviye_id": 2, "min_onay_duzeyi_id": 2, "onem": "zorunlu" }
```

Aynı istek ikinci kez gönderilirse:

```json
{ "hata": { "kod": "BENZERSIZ_CAKISMA", "mesaj": "Bu yetkinlik pozisyona zaten eklenmiş",
            "alanlar": { "yetkinlik_id": "Bu yetkinlik pozisyona zaten eklenmiş" } } }
```
