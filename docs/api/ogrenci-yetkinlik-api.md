# EKS-01 / EKS-02 — Öğrenci Yetkinlik Kayıtları ve Koordinatör Onayı API Sözleşmesi

**v1.1 değişiklik notu (#22 PR-3).** KIRICI DEĞİŞİKLİK: tüm uçlar oturum ister (401/403). Öğrenci uçlarında yol kimliği oturumdaki öğrenciyle, `bekleyen-onaylar` yolundaki koordinatör kimliği oturumdaki koordinatörle aynı olmalıdır; kapsam dışı kimlik 404 ("Öğrenci bulunamadı" / "Koordinatör bulunamadı") döner. Karar uçları ve toplu onay yalnızca bağlı öğrencinin koordinatörüne açıktır; başka koordinatörün öğrencisinin kaydı 404 alır ve kilitlenmez. Ayrıntı: `docs/api/kimlik-ve-yetki-api.md` 6.

| Alan | Değer |
|---|---|
| Belge sürümü | v1.1 |
| Hazırlayan | Geliştirici — Tarık Kılıç |
| Tarih | 02.12.2026 |
| İlgili görevler | #42 (EKS-01: öğrenci yetkinlik kayıtları) ve #43 (EKS-02: koordinatör onay, ret ve toplu onay) |
| Gereksinimler | FR-09 (ana), FR-05, FR-06, FR-08, FR-32; FR-12 (ana), FR-11, FR-40; NFR-05 |
| Kabul ölçütleri | AC-04.1–04.4, AC-06.1–06.3, AC-07.1–07.4; AC-09.1, 09.2, 09.3, 09.5, AC-37.1–37.2 |
| Bağlayıcı kaynaklar | `db/schema.sql` (doğruluk kaynağı), `docs/06-veri-sozlugu.md` (İK-04, İK-06, İK-08 – İK-10, İK-13, İK-14, İK-36, İK-38, İK-46, İK-47), `docs/api/crud-api.md` |

> Bu belge `docs/api/crud-api.md` ile birlikte okunur: liste zarfı (4.0.2), durum kodu politikası (4.0.3), yanıt gizliliği (4.0.4), hata zarfı (5.1), hata kodları (5.2), zod eşlemesi (5.3), PostgreSQL eşlemesi (5.4) ve güvenlik kuralları (6.x) aynen geçerlidir. Yeni hata kodu eklenmemiştir. Çelişkide öncelik: `db/schema.sql` > bu belge > sözlük > gereksinim belgeleri.

---

## 1. Kapsam

### 1.1 Dahil

| # | Uç nokta | İşlem | İz |
|---|---|---|---|
| 1 | `GET /api/v1/seviyeler` | Seviye tanımları (seçim ekranı için) | FR-06, AC-04.2 |
| 2 | `GET /api/v1/ogrenciler/:ogrenciId/yetkinlikler` | Öğrencinin kayıtlarını listele | FR-32, FR-06 |
| 3 | `POST /api/v1/ogrenciler/:ogrenciId/yetkinlikler` | Yetkinlik kaydı ekle (`beyan`) | FR-06, AC-04.1, 04.3, 04.4, İK-04 |
| 4 | `GET /api/v1/ogrenciler/:ogrenciId/yetkinlikler/:id` | Tek kayıt | 3. uç noktanın `Location` hedefi |
| 5 | `DELETE /api/v1/ogrenciler/:ogrenciId/yetkinlikler/:id` | Kaydı sil | FR-08, AC-06.1–06.3, İK-06 |
| 6 | `POST /api/v1/ogrenciler/:ogrenciId/yetkinlikler/onaya-gonder` | `beyan` kayıtları `bekliyor` yap | FR-09, AC-07.1–07.3, İK-08 |
| 7 | `GET /api/v1/koordinatorler/:koordinatorId/bekleyen-onaylar` | Koordinatörün bekleyen onayları | AC-07.4 |
| 8 | `POST /api/v1/ogrenci-yetkinlikleri/:id/onayla` | Tek kayıt onayı | FR-11, AC-09.1, AC-09.5 |
| 9 | `POST /api/v1/ogrenci-yetkinlikleri/:id/reddet` | Tek kayıt reddi (gerekçeli) | FR-11, AC-09.2, İK-14 |
| 10 | `POST /api/v1/ogrenci-yetkinlikleri/:id/geri-al` | Koordinatör kararını geri al | FR-40, AC-37.1–37.2, İK-36 |
| 11 | `POST /api/v1/ogrenciler/:ogrenciId/yetkinlikler/tumunu-onayla` | Bekleyen tüm kayıtları onayla | FR-12, AC-09.3, NFR-05 |

### 1.2 Kapsam dışı

- Kimlik doğrulama ve rol/sahiplik denetimi (#22) uygulanmıştır: "yalnızca kendi kayıtları" (öğrenci), "yalnızca kendisine bağlı öğrenciler" (koordinatör, İK-09, AC-09.4). Kurallar Bölüm 7'dedir.
- Firma kararı (onay/ret/geri alma, İK-11, İK-37). Bu belge yalnızca koordinatör kararını ve öğrenci işlemlerini kapsar; `firma_*` alanları yalnızca okunur.
- Öğrenci profil güncelleme (FR-05'in profil/hakkımda kısmı) ve öğrenci kaydı: ayrı görevlerdir. FR-05 bu belgede yalnızca öğrencinin kayıt listesini görmesi kapsamındadır.

---

## 2. Ortak kurallar

### 2.1 Yol parametreleri

| Parametre | Tip aralığı | Biçim hatası | Aralık dışı |
|---|---|---|---|
| `:ogrenciId` | INTEGER (1..2147483647) | 400 `GECERSIZ_ISTEK` | 404 "Öğrenci bulunamadı" |
| `:koordinatorId` | SMALLINT (1..32767) | 400 | 404 "Koordinatör bulunamadı" |
| `:id` (kayıt) | INTEGER | 400 | 404 "Yetkinlik kaydı bulunamadı" |

Biçim/aralık kuralı crud-api 4.0.1 ile aynıdır. Öğrenci veya koordinatör biçimce geçerli ama yoksa 404'tür. İç içe yollarda (`/ogrenciler/:ogrenciId/yetkinlikler/:id`) kayıt başka bir öğrenciye aitse de 404 döner (kaynağın varlığı sızdırılmaz). Öğrenci başka öğrencinin yoluna, koordinatör bağlı olmadığı öğrencinin yoluna girerse de 404 "Öğrenci bulunamadı" alır; gövde var olmayan kimlikle aynıdır.

### 2.2 Durum makinesi (İK-08, İK-36, İK-46)

```
beyan --(onaya-gonder)--> bekliyor --(onayla)--> onaylandi --(geri-al)--+
                              |  ^                                      |
                              |  +--------------------------------------+
                              +--(reddet, gerekçeli)--> reddedildi --(geri-al)--> bekliyor
```

- `onaya-gonder` yalnızca `beyan` kayıtlara dokunur. `bekliyor`, `onaylandi`, `reddedildi` kayıtlar değişmez (AC-07.2). Reddedilen kayıt yeniden gönderilemez; öğrenci kaydı silip yeniden ekler (İK-46).
- `onayla`, `reddet` yalnızca `bekliyor` kayıtta çalışır; aksi 409 `DURUM_CAKISMASI`.
- `geri-al` yalnızca `onaylandi` veya `reddedildi` kayıtta çalışır; kayıt `bekliyor` olur, `koordinator_karar_tarihi` ve `koordinator_aciklama` temizlenir (`ck_ogrenci_yetkinlik_koordinator_karar` ile tutarlı).
- Seviye (`seviye_id`) hiçbir karar işleminde değişmez (İK-10, AC-09.5): karar uçlarının gövde şeması `strict`tir, `seviye_id` gönderilirse 422 ("Bu alan kabul edilmez").
- Firma kararı koordinatör kararından bağımsızdır (İK-12); koordinatör işlemleri `firma_*` sütunlarına yazmaz.

### 2.3 Ortak yanıt nesnesi

**OgrenciYetkinlikDTO**

```json
{
  "ogrenci_yetkinlik_id": 1980,
  "ogrenci_id": 1,
  "yetkinlik": { "yetkinlik_id": 14, "ad": "Django", "kategori_id": 2, "kategori_ad": "Web Geliştirme" },
  "seviye": { "seviye_id": 2, "ad": "Orta" },
  "kanit": "https://github.com/ornek/django-projesi",
  "eklenme_tarihi": "2026-11-20T09:30:00.000Z",
  "koordinator": { "durum": "beyan", "karar_tarihi": null, "aciklama": null },
  "firma": { "durum": "yok", "karar_veren": null, "karar_tarihi": null, "aciklama": null }
}
```

- `koordinator.durum`: `beyan` | `bekliyor` | `onaylandi` | `reddedildi`. `aciklama` yalnızca ret gerekçesidir (reddedilmişse dolu).
- `firma.durum`: `yok` | `onaylandi` | `reddedildi`. `karar_veren` firma kararı varsa `{ "firma_id": 3, "ad": "..." }`, yoksa `null` (AC-29.1, AC-29.2).
- Örnek değerler seed verisindeki biçime uygundur; kimlikler ekleme sırasına bağlıdır.

**BekleyenOnayDTO** = `OgrenciYetkinlikDTO` + öğrenci özeti:

```json
{
  "ogrenci_yetkinlik_id": 2158,
  "ogrenci": { "ogrenci_id": 1, "ogrenci_no": "20220001", "ad": "Ece", "soyad": "Yalçınkaya", "bolum": "Bilgisayar Mühendisliği", "sinif": 4 },
  "...": "OgrenciYetkinlikDTO alanları"
}
```

Kişisel alanlar (`kullanici_adi`, `eposta`, `hakkimda`, `cv_dosya_yolu`) hiçbir yanıtta yoktur (crud-api 4.0.4).

**Toplu işlem yanıtı** (6 ve 11 numaralı uçlar). İşlenecek kayıt yoksa hata değil bilgidir (`sorgu-ve-rapor-api` 2.5'teki `bilgi` desenini izler; `bilgi.kod` hata kodu değildir):

```json
{ "gonderilen_sayisi": 3 }
{ "gonderilen_sayisi": 0, "bilgi": { "kod": "GONDERILECEK_KAYIT_YOK", "mesaj": "Onaya gönderilecek yeni kayıt yok" } }
{ "onaylanan_sayisi": 5 }
{ "onaylanan_sayisi": 0, "bilgi": { "kod": "ONAYLANACAK_KAYIT_YOK", "mesaj": "Onaylanacak bekleyen kayıt yok" } }
```

---

## 3. Uç noktalar

### 3.1 `GET /api/v1/seviyeler`

Sabit seviye sözlüğü (`seviye` tablosu). Yanıt 200: `{ "veri": [{ "seviye_id": 1, "ad": "Başlangıç", "tanim": "Temel kavramları biliyor; ..." }, ...] }`, `seviye_id` artan. Sayfalanmaz (3 satır). Kural adı `OTURUM_GEREKLI`.

### 3.2 `GET /api/v1/ogrenciler/:ogrenciId/yetkinlikler`

Öğrencinin kayıtlarını listeler (tüm durumlar; öğrencinin kendi ekranı ve koordinatörün öğrenci profili için).

| Parametre | Tip | Kural |
|---|---|---|
| `limit`, `offset` | — | crud-api 4.0.2 |
| `koordinator_durum` | enum | `beyan` \| `bekliyor` \| `onaylandi` \| `reddedildi` (opsiyonel) |

- Sıralama sabittir: `eklenme_tarihi DESC, ogrenci_yetkinlik_id DESC`.
- Tek sorgu: yetkinlik, kategori, seviye ve firma adı JOIN ile gelir (N+1 yok); `toplam` ayrı `COUNT` sorgusudur.
- Yanıt 200: `{ veri: OgrenciYetkinlikDTO[], sayfalama }`. Hatalar: 400, 404 (öğrenci yok), 422 (sorgu).
- Kural adı: `OGRENCI_KENDISI_VEYA_KOORDINATORU`.

### 3.3 `POST /api/v1/ogrenciler/:ogrenciId/yetkinlikler`

Gövde (zod, `.strict()`):

| Alan | Tip | Zorunlu | Kural | Veri tabanı karşılığı |
|---|---|---|---|---|
| `yetkinlik_id` | integer | evet | 1..32767 | `fk_ogrenci_yetkinlik_yetkinlik` |
| `seviye_id` | integer | evet | 1..3 | `fk_ogrenci_yetkinlik_seviye` |
| `kanit` | string \| null | hayır | trim; en fazla 1000; boşsa `null` (İK-07, AC-04.4) | `kanit` TEXT |

Servis akışı (tek transaction):

1. Öğrenci satırı `FOR NO KEY UPDATE` ile kilitlenir; yoksa 404. (İK-04 trigger'ı aynı kilidi alır; aynı sırayı baştan almak kilit sırasını sabitler ve aynı öğrenci için eşzamanlı eklemeleri serileştirir.)
2. `INSERT`; `koordinator_durum = 'beyan'`, `firma_durum = 'yok'` veri tabanı varsayılanlarıdır. İstemci durum alanı gönderemez (bilinmeyen alan, 422).
3. Kayıt JOIN'li sorguyla okunur.

Yanıt 201: `OgrenciYetkinlikDTO`, `Location: /api/v1/ogrenciler/{ogrenciId}/yetkinlikler/{id}`.

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 404 | `KAYIT_BULUNAMADI` | "Öğrenci bulunamadı" |
| 422 | `DOGRULAMA_HATASI` | Alan doğrulaması; serbest metin yetkinlik (`yetkinlik_id` sayı değil) "Bu alan bir tam sayı olmalıdır" (AC-04.3) |
| 422 | `DOGRULAMA_HATASI` | `yetkinlik_id`: "Seçilen yetkinlik bulunamadı" (havuzda yok) |
| 422 | `DOGRULAMA_HATASI` | `seviye_id`: "Seçilen seviye bulunamadı" (gövde şemasını aşan güvenlik ağı) |
| 422 | `IS_KURALI_IHLALI` | `seviye_id`: "Yeni seviye, mevcut en yüksek seviyeden yüksek olmalıdır." (İK-04) |
| 409 | `BENZERSIZ_CAKISMA` | `seviye_id`: "Bu yetkinlik bu seviyede zaten kayıtlı; reddedilen kaydı silip yeniden ekleyebilirsiniz" (`uq_ogrenci_yetkinlik_seviye`; yalnızca sayılmayan, yani reddedilmiş kayıt aynı seviyede duruyorsa görülür, İK-46) |

### 3.4 `GET /api/v1/ogrenciler/:ogrenciId/yetkinlikler/:id`

Yanıt 200: `OgrenciYetkinlikDTO`. Hatalar: 400, 404 ("Öğrenci bulunamadı" veya "Yetkinlik kaydı bulunamadı").

### 3.5 `DELETE /api/v1/ogrenciler/:ogrenciId/yetkinlikler/:id`

Yanıt 204 (gövdesiz). Fiziksel silmedir (İK-05: kayıtlar düzenlenmez, yalnızca eklenir/silinir).

Servis akışı (tek transaction): kayıt `(id, ogrenci_id)` ile `FOR UPDATE` kilitlenir (yoksa 404); `DELETE` çalışır. Silinebilirlik kuralını veri tabanı trigger'ı (`fn_ik06_onayli_kayit_silme_kontrol`) tek kaynak olarak uygular: `beyan`, `bekliyor`, `reddedildi` kayıtlar ve firma tarafından reddedilmiş koordinatör onaylı kayıt silinir (AC-06.1, AC-06.3); firma onaylı veya firma reddetmemiş koordinatör onaylı kayıt silinemez (AC-06.2). Kilit, eşzamanlı bir onay ile silme arasındaki yarışı serileştirir: silme, onay commit edildikten sonra trigger tarafından onaylı görülüp reddedilir.

| Durum | Kod | Mesaj |
|---|---|---|
| 404 | `KAYIT_BULUNAMADI` | "Öğrenci bulunamadı" / "Yetkinlik kaydı bulunamadı" |
| 409 | `KULLANIMDA` | "Onaylanmış yetkinlik kaydı silinemez." (İK-06, crud-api 5.4 eşlemesi) |

Geri alınmış (`bekliyor`) eski onaylı kayıt silinebilir (AC-37.2, İK-38).

### 3.6 `POST /api/v1/ogrenciler/:ogrenciId/yetkinlikler/onaya-gonder`

Gövde yoktur (boş gövde ve `{}` kabul edilir; alan gönderilirse 422).

Servis: öğrenci varlığı doğrulanır (yoksa 404). Tek `UPDATE ... WHERE ogrenci_id = $1 AND koordinator_durum = 'beyan'` ifadesi tüm `beyan` kayıtları `bekliyor` yapar; tek ifade olduğundan yarım gönderim oluşmaz. Diğer durumdaki kayıtlar WHERE koşulu nedeniyle hiç dokunulmaz (AC-07.2).

Yanıt 200: `{ "gonderilen_sayisi": n }`; `n = 0` ise `bilgi.kod = GONDERILECEK_KAYIT_YOK`, mesaj "Onaya gönderilecek yeni kayıt yok" (AC-07.3). Bu bir hata değildir (200).

Hatalar: 400, 404, 422 (gövdede alan var).

### 3.7 `GET /api/v1/koordinatorler/:koordinatorId/bekleyen-onaylar`

Koordinatöre bağlı öğrencilerin `bekliyor` kayıtları (AC-07.4, İK-09).

| Parametre | Tip | Kural |
|---|---|---|
| `limit`, `offset` | — | crud-api 4.0.2 |
| `ogrenci_id` | integer | 1..2147483647 (opsiyonel); yalnızca o öğrencinin bekleyenleri. Öğrenci bu koordinatöre bağlı değilse liste boştur |

- Sıralama sabittir: en eski önce, `eklenme_tarihi ASC, ogrenci_yetkinlik_id ASC` (bekleme sırası).
- Yanıt 200: `{ veri: BekleyenOnayDTO[], sayfalama }`. Hatalar: 400, 404 ("Koordinatör bulunamadı"), 422.
- Kural adı: `KOORDINATOR_KENDISI`.

### 3.8 `POST /api/v1/ogrenci-yetkinlikleri/:id/onayla`

Gövde yoktur (`{}` kabul edilir; `seviye_id` dahil herhangi bir alan 422 "Bu alan kabul edilmez", AC-09.5).

Servis akışı (tek transaction): kayıt `FOR UPDATE` ile kilitlenir (yoksa 404); `koordinator_durum <> 'bekliyor'` ise 409 `DURUM_CAKISMASI` "Yalnızca bekleyen kayıt onaylanabilir (kaydın durumu: {durum})."; `UPDATE` ile `koordinator_durum = 'onaylandi'`, `koordinator_karar_tarihi = now()`, `koordinator_aciklama = NULL`. Başka hiçbir sütun yazılmaz. Yanıt 200: `OgrenciYetkinlikDTO` (AC-09.1).

Hatalar: 400, 404, 409 `DURUM_CAKISMASI`, 422.

### 3.9 `POST /api/v1/ogrenci-yetkinlikleri/:id/reddet`

Gövde (`.strict()`):

| Alan | Tip | Zorunlu | Kural |
|---|---|---|---|
| `aciklama` | string | evet | trim; 1..2000; boş veya yalnızca boşluk 422 (İK-14, `ck_ogrenci_yetkinlik_koordinator_ret`) |

Akış 3.8 ile aynıdır; `koordinator_durum = 'reddedildi'`, karar tarihi `now()`, `koordinator_aciklama = aciklama`. Gerekçesiz istek, veri tabanına gitmeden şemada 422 `alanlar.aciklama` ile durdurulur (AC-09.2); CHECK kısıtı ikinci savunma hattıdır. Yanıt 200: `OgrenciYetkinlikDTO`.

Hatalar: 400, 404, 409 `DURUM_CAKISMASI` ("Yalnızca bekleyen kayıt reddedilebilir (kaydın durumu: {durum})."), 422.

### 3.10 `POST /api/v1/ogrenci-yetkinlikleri/:id/geri-al`

Gövde yoktur. Kayıt `FOR UPDATE` ile kilitlenir (yoksa 404). `koordinator_durum` `onaylandi` veya `reddedildi` değilse 409 `DURUM_CAKISMASI` "Yalnızca karar verilmiş kayıtta karar geri alınabilir (kaydın durumu: {durum})."; aksi halde `koordinator_durum = 'bekliyor'`, `koordinator_karar_tarihi = NULL`, `koordinator_aciklama = NULL` (İK-36, AC-37.1). Firma alanlarına dokunulmaz. Eski durum `reddedildi` ise ek olarak öğrenci satırı İK-04 trigger'ının kilidiyle (`FOR NO KEY UPDATE`) kilitlenir ve aynı öğrenci + yetkinlik için İK-04'ün "sayılan" kabul ettiği başka bir kayıt (firma onaylı veya firma `yok` ve koordinatör `reddedildi` değil) varsa 409 `DURUM_CAKISMASI` "Bu yetkinlik için sayılan başka bir kayıt olduğundan karar geri alınamaz."; kayıt `reddedildi` kalır. Gerekçe: reddedilen kayıt sayılmadığından öğrenci aynı yetkinliğe yeni seviye ekleyebilir; geri alma ise İK-04 trigger'ını tetiklemez ve iki sayılan kaydı önlemek için burada denetlenir. Yanıt 200: `OgrenciYetkinlikDTO`.

Hatalar: 400, 404, 409 `DURUM_CAKISMASI` (karar verilmemiş kayıt; ya da reddi geri alırken sayılan başka kayıt).

Geri alınan kayıt onaysız sayılır; öğrenci silebilir (AC-37.2) ve koordinatör yeniden karar verebilir.

### 3.11 `POST /api/v1/ogrenciler/:ogrenciId/yetkinlikler/tumunu-onayla`

Gövde yoktur. Öğrencinin `bekliyor` durumundaki tüm kayıtları tek işlemde onaylanır (AC-09.3).

Servis akışı (tek transaction, NFR-05):

1. Öğrenci varlığı doğrulanır (yoksa 404).
2. Öğrencinin `bekliyor` kayıtları `ORDER BY ogrenci_yetkinlik_id FOR UPDATE` ile kilitlenir. Sabit kilit sırası, iki koordinatör oturumunun karşılıklı beklemesini (deadlock) önler.
3. Tek `UPDATE` bu kilitli kayıtları `onaylandi` yapar ve ortak `koordinator_karar_tarihi = now()` yazar (aynı transaction'ta tek zaman damgası: toplu kararın aynı anda verildiği görülür).
4. Herhangi bir hata (kısıt, trigger, bağlantı) transaction'ı geri alır: hiçbir kayıt değişmez.

Yanıt 200: `{ "onaylanan_sayisi": n }`; `n = 0` ise `bilgi.kod = ONAYLANACAK_KAYIT_YOK`. Seed örneği: `ogrenci_id = 74` öğrencisinin 5 bekleyen kaydı vardır; çağrı sonrası `onaylanan_sayisi = 5`.

Hatalar: 400, 404, 409 `ESZAMANLI_ISLEM` (kilit zaman aşımı veya çözülemeyen çakışma), 422 (gövdede alan var).

---

## 4. Yol düzeni ve çakışma güvencesi

- Yeni router (`createOgrenciYetkinlikRouter`) `/api/v1` köküne TAM YOLLARLA bağlanır (rapor router'ı gibi). `/ogrenciler` router'ı yalnızca `'/'` yolunu tanımladığı için alt yollar ona takılmaz; yeni router `app.ts`'de `/ogrenciler` router'ından sonra, rapor router'ından önce bağlanır. Rapor router'ının `/ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma` yolu ile yeni yollar birbirinden ayrıktır (üçüncü segment `yetkinlikler` ile `sektorler`).
- Aynı yol, farklı metot: tanımlı olmayan metot 405 + `Allow` başlığı döner (crud-api 4.0.3):

| Yol | İzinli metotlar |
|---|---|
| `/seviyeler` | GET |
| `/ogrenciler/:ogrenciId/yetkinlikler` | GET, POST |
| `/ogrenciler/:ogrenciId/yetkinlikler/onaya-gonder` | POST |
| `/ogrenciler/:ogrenciId/yetkinlikler/tumunu-onayla` | POST |
| `/ogrenciler/:ogrenciId/yetkinlikler/:id` | GET, DELETE |
| `/koordinatorler/:koordinatorId/bekleyen-onaylar` | GET |
| `/ogrenci-yetkinlikleri/:id/onayla`, `/reddet`, `/geri-al` | POST |

- Sabit yollar (`onaya-gonder`, `tumunu-onayla`) `:id` yolundan ÖNCE tanımlanır; böylece `GET .../yetkinlikler/onaya-gonder` 400 "geçersiz kimlik" yerine 405 `Allow: POST` döner.
- Mevcut `GET /ogrenciler` (liste) ve `/ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma` davranışı değişmez; regresyon testleriyle kanıtlanır.
- Öğrenci/koordinatör/kayıt kimliği sınırı yol düzeyinde doğrulanır (2.1).

## 5. Hata modeli

Yeni hata kodu yoktur. Bu belgeye özgü eşlemeler `src/errors/pg-error-map.ts` ve `messages.ts` içindedir:

| Kaynak | HTTP / kod | Alan ve mesaj |
|---|---|---|
| 23505 `uq_ogrenci_yetkinlik_seviye` | 409 `BENZERSIZ_CAKISMA` | `seviye_id`: "Bu yetkinlik bu seviyede zaten kayıtlı; reddedilen kaydı silip yeniden ekleyebilirsiniz" |
| 23503 `fk_ogrenci_yetkinlik_yetkinlik` (ekleme) | 422 `DOGRULAMA_HATASI` | `yetkinlik_id`: "Seçilen yetkinlik bulunamadı" |
| 23503 `fk_ogrenci_yetkinlik_seviye` (ekleme) | 422 `DOGRULAMA_HATASI` | `seviye_id`: "Seçilen seviye bulunamadı" |
| İK-04 trigger'ı (23514) | 422 `IS_KURALI_IHLALI` | `seviye_id`: "Yeni seviye, mevcut en yüksek seviyeden yüksek olmalıdır." (crud-api 5.5'te "bu kapsamda erişilmez" idi; bu belgeyle erişilir ve alan adı eklenir) |
| İK-06 trigger'ı (23001) | 409 `KULLANIMDA` | "Onaylanmış yetkinlik kaydı silinemez." |
| `ck_ogrenci_yetkinlik_koordinator_ret` (23514) | 422 `DOGRULAMA_HATASI` | "Girilen değer kurallara uymuyor." (savunma hattı; normal akışta şema yakalar) |

## 6. Transaction, kilit ve izolasyon

| İşlem | Sınır | Kilit | Not |
|---|---|---|---|
| Ekleme | Tek transaction | `ogrenci` satırı `FOR NO KEY UPDATE` | İK-04 kontrolü ile aynı kilit; eşzamanlı eklemeler sıraya girer |
| Silme | Tek transaction | Kayıt `FOR UPDATE` | Onay ile silme yarışı serileştirilir |
| Onaya gönderme | Tek ifade | `UPDATE` satır kilitleri | Yarım gönderim yoktur |
| Tek karar / geri al | Tek transaction | Kayıt `FOR UPDATE` | Durum kontrolü ile yazma arasında araya girilemez |
| Tümünü onayla | Tek transaction | Bekleyen kayıtlar `ORDER BY id FOR UPDATE` | NFR-05; hata = tam geri alma |

İzolasyon `READ COMMITTED` (PostgreSQL varsayılanı) kalır; çakışmalar satır kilidiyle çözülür. 40001/40P01 `withTransaction` içinde bir kez yeniden denenir, sonra 409 `ESZAMANLI_ISLEM`. `lock_timeout` aşımı 409 `ESZAMANLI_ISLEM` döner (crud-api 5.4). Uzun işlem transaction içinde tutulmaz: transaction içinde yalnızca birkaç sabit SQL çalışır.

## 7. Güvenlik ve yetkilendirme

Tüm SQL sabit ve parametrelidir (crud-api 3.3, 6.1); gövdeler `strict` şemadır (mass assignment engeli: `koordinator_durum`, `firma_durum`, `seviye_id` gövdeden yazılamaz). Kimlik doğrulama ve yetkilendirme `docs/api/kimlik-ve-yetki-api.md` ile uygulanmıştır; aktör yalnızca oturumdan gelir:

| Uç nokta | Kural adı | Uygulanan kural |
|---|---|---|
| `GET /seviyeler` | `OTURUM_GEREKLI` | Giriş yapmış kullanıcı |
| Öğrenci kayıt listesi / tek kayıt (GET) | `OGRENCI_KENDISI_VEYA_KOORDINATORU` | Öğrenci kendisi; koordinatör bağlı öğrencisi (AC-09.4). Kapsam varlık sorgusunda; dışı 404 "Öğrenci bulunamadı" |
| Ekleme, silme, onaya gönderme | `OGRENCI_KENDISI` | `:ogrenciId` oturumdaki öğrenciyle aynı olmalı (FR-06, FR-08, FR-09); değilse 404 "Öğrenci bulunamadı" |
| `bekleyen-onaylar` | `KOORDINATOR_KENDISI` | `:koordinatorId` oturumdaki koordinatör olmalı; değilse 404 "Koordinatör bulunamadı"; `ogrenci_id` süzgeci kapsamla kesiştirilir |
| `onayla`, `reddet`, `geri-al` | `KOORDINATOR_BAGLI_OGRENCI` | Kayıt → öğrenci → `koordinator_id` oturumdaki koordinatörle, kilit ifadesinde (`FOR UPDATE OF`) karşılaştırılır; dışı 404 (kayıt bulunamadı) |
| `tumunu-onayla` | `KOORDINATOR_BAGLI_OGRENCI` | Öğrenci satırı kapsamla birlikte `FOR NO KEY UPDATE` kilitlenir; bağlı değilse 404 "Öğrenci bulunamadı" |

Karar veren koordinatörün kimliği şemada saklanmadığı için gövde/yol parametresi olarak alınmaz; sahiplik oturumdaki koordinatör ile `ogrenci.koordinator_id` karşılaştırılarak denetlenir.

## 8. Kabul ölçütü izlenebilirliği

| Ölçüt | Uç nokta | Kanıt (entegrasyon testi) |
|---|---|---|
| AC-04.1 | 3 | Ekleme `beyan` durumuyla listelenir |
| AC-04.2 | 1 | Seviye tanımları döner |
| AC-04.3 | 3 | Serbest metin yetkinlik ve olmayan kimlik 422 |
| AC-04.4 | 3 | Kanıtsız ekleme 201 |
| AC-06.1–06.3 | 5 | `beyan`/`bekliyor`/`reddedildi` silinir; onaylı 409; firma reddi olan onaylı kayıt silinir ve yeniden eklenir |
| AC-07.1–07.3 | 6 | 3 `beyan` → `bekliyor`; diğer durumlar değişmez; kayıt yoksa bilgi |
| AC-07.4 | 6, 7 | Gönderilen kayıtlar koordinatörün bekleyen listesinde; başka koordinatörün listesinde yok |
| AC-09.1 | 8 | `onaylandi` + karar tarihi |
| AC-09.2 | 9 | Gerekçesiz ret 422; gerekçeli ret `reddedildi` |
| AC-09.3, NFR-05 | 11 | 5 kayıt toplu onay; enjekte edilen hatada 0 değişim |
| AC-09.5 | 8, 9 | `seviye_id` gönderimi 422; kayıtta seviye aynı |
| AC-37.1, 37.2 | 10, 5 | Geri alma `bekliyor`, tarih/gerekçe temiz; sonra silinebilir |
| Bölüm 4 | tümü | Rapor/`GET /ogrenciler` regresyonu; 405 ve sabit yol öncelikleri |
