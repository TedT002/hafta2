# P2-11 / P2-12 — Sorgu, Filtreleme ve Rapor API Sözleşmesi

| Alan | Değer |
|---|---|
| Belge sürümü | v1.1 |
| Hazırlayan | Geliştirici — Tarık Kılıç |
| Tarih | 01.12.2026 |
| İlgili görevler | P2-11 (#11) — Çoklu tablo sorguları ve filtreleme · P2-12 (#12) — Yetkinlik eşleştirme ve rapor ekranı |
| Bağlayıcı kaynaklar | `db/schema.sql` (doğruluk kaynağı), `db/queries/*.sql`, `docs/api/crud-api.md`, `docs/06-veri-sozlugu.md`, `docs/05-gereksinimler.md`, `docs/03-kullanici-hikayeleri.md` |
| Kapsam dizini | `apps/api/` |

**v1.1 değişiklik notu (#22 PR-3).** KIRICI DEĞİŞİKLİK: tüm uçlar oturum ister. `GET /ogrenciler` yalnızca koordinatöre açıktır (diğer roller 403) ve `koordinator_id` sorgu parametresi doğrulanır ama YOK SAYILIR; liste her zaman oturumdaki koordinatörün öğrencilerini döner. Karşılaştırma ucunda kapsam (öğrenci kendisi, koordinatör bağlı öğrencisi) öğrenci sorgusundadır; kapsam dışı 404 "Öğrenci bulunamadı" döner ve gövde var olmayan öğrenciyle aynıdır. Ayrıntı: `docs/api/kimlik-ve-yetki-api.md` 6.

> Bu belge `docs/api/crud-api.md` (v1.4) sözleşmesinin devamıdır. Yol biçimi, kimlik doğrulama kuralları (4.0.1), liste zarfı ve sayfalama (4.0.2), durum kodu politikası (4.0.3), yanıt gizliliği (4.0.4), `HataDTO` (4.0.5), hata modeli (Bölüm 5), dinamik SQL kuralları (3.3) ve güvenlik (Bölüm 6) burada **aynen** geçerlidir ve tekrar edilmez. Yalnızca farklılıklar ve eklemeler yazılmıştır.
> Çelişki durumunda öncelik sırası: `db/schema.sql` > `db/queries/*.sql` > `docs/api/crud-api.md` > bu belge > sözlük > gereksinim belgeleri.

---

## 1. Kapsam

### 1.1 Dahil

| Görev | Uç nokta | Gereksinim |
|---|---|---|
| P2-11 | `GET /api/v1/pozisyonlar` — aktif pozisyon araması (çok filtreli) | FR-25, AC-21.1 – 21.4, FR-18 (pasif görünmez), AC-30.2 |
| P2-11 | `GET /api/v1/pozisyonlar/sehirler` — filtre için şehir listesi | FR-25 |
| P2-11 | `GET /api/v1/pozisyonlar/:id` — pozisyon detayı ve beklentiler | FR-33, AC-30.1, AC-30.2 |
| P2-11 | `GET /api/v1/ogrenciler` — öğrencileri yetkinlik, seviye ve onay düzeyine göre filtreleme | FR-26, AC-22.1, AC-22.2 |
| P2-12 | `GET /api/v1/sektorler/:id/beklenti` — sektör beklentisi | İK-41, İK-42, İK-44 |
| P2-12 | `GET /api/v1/ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma` — öğrenci–sektör karşılaştırması | FR-30, AC-27.1 – 27.4, İK-41 – İK-44, İK-47 |
| P2-12 | `GET /api/v1/raporlar/en-cok-talep-edilen-yetkinlikler` — en çok talep edilen yetkinlikler | FR-27, AC-23.1 – 23.4 |

Tüm uçlar **yalnızca okuma** yapar (`GET`). Kaynakta tanımsız metotlar 405 `YONTEM_DESTEKLENMIYOR` döner, `Allow: GET` başlığı ile.

### 1.2 Kapsam dışı

| Konu | Not |
|---|---|
| Kimlik doğrulama ve rol bazlı kapsam (FR-01, FR-02) | Sonradan `docs/api/kimlik-ve-yetki-api.md` ile uygulandı; bu belgedeki kurallar Bölüm 6'dadır. |
| Pozisyon CRUD, pasif pozisyonun firmaya gösterilmesi | Ayrı görev. Bu belgedeki pozisyon uçları yalnızca **aktif** pozisyonları döndürür. |
| Öğrenci–pozisyon boşluk analizi (FR-24), grup boşluk raporu (FR-28), profil özeti (FR-29) | Ayrı görevler. |
| Öğrenci tam profili (FR-34) | `GET /ogrenciler/:id` bu belgede tanımlı değildir. |

---

## 2. Ortak kurallar (eklemeler)

### 2.1 Aktif pozisyon tanımı

Bu belgedeki tüm uçlarda bir pozisyon, yalnızca **pozisyon aktif ve firmanın hesabı aktif** ise sayılır ve listelenir:

```
p.aktif_mi AND k.aktif_mi      -- k: firmanın kullanici satırı
```

Bu tanım `db/queries/*.sql` dosyalarındaki `aktif_pozisyon` CTE'siyle birebir aynıdır (İK-41, İK-49).

### 2.2 Sorgu parametreleri

- Sorgu parametreleri zod ile doğrulanır; doğrulanmış değer `validateQuery` → `sorguAl` deseniyle okunur.
- Tam sayı parametreleri `tamSayiSorgu(min, max)` kuralına uyar: yalnızca işaretsiz ondalıksız rakamlar (`"1.5"`, `"-1"`, `""` → 422 "Bu alan bir tam sayı olmalıdır"); aralık dışı → 422 "Değer {min} ile {max} arasında olmalıdır".
- Metin parametreleri trim edilir; trim sonrası boş → 422 "Bu alan boş olamaz"; görünmez/kontrol karakteri → 422 "Geçersiz karakter içeriyor" (crud-api 4.1.3).
- Tanımlı olmayan sorgu parametreleri mevcut liste uçlarında olduğu gibi **yok sayılır**.
- Tüm filtreler birlikte uygulanır (AND).

### 2.3 Dinamik filtre (NFR-02)

- Filtreli sorgular **sabit SQL metnidir**. Opsiyonel her filtre `($n::tip IS NULL OR koşul)` biçimindedir; verilmeyen filtre `NULL` parametre olarak gönderilir. SQL metni çalışma anında birleştirilmez; repository dosyalarında `${` bulunmaz (crud-api 3.3, AK-17).
- Sıralama her uç için sabittir; istemciden sıralama sütunu alınmaz.
- Metin araması `escapeLike` ile kaçırılır ve iki collation ile denenir (varsayılan ve `"und-x-icu"`), `yetkinlik.repository.ts` ile aynı biçimde.
- Sayfalanan uçlarda `toplam` aynı filtre metniyle çalışan ayrı `COUNT` sorgusundan gelir.

### 2.4 Rapor sorgularının kaynağı

- Bölüm 5'teki uçlar `db/queries/` altındaki hazır sorguları **değiştirmeden** çalıştırır. SQL metni uygulama başlangıcında dosyadan bir kez okunur (`src/db/sql-dosyasi.ts`). Dosya eksikse uygulama başlamaz.
- Kullanılan dosyalar: `sektor-beklentisi.sql`, `ogrenci-sektor-karsilastirma.sql`, `sektor-aktif-pozisyon-sayisi.sql`, `rapor-en-cok-talep-edilen-yetkinlikler.sql`.
- Oran alanları (`pozisyon_orani`, `oran`) yüzde cinsinden, en fazla bir ondalık basamaklı `number` döner (`70.0` JSON'da `70` olarak görünür). Bir ondalıklı gösterim istemcinin işidir.

### 2.5 Bilgi nesnesi (`bilgi`)

Rapor uçlarında **boş sonuç bir hata değildir**. Sonuç boş olduğunda yanıt 200 döner ve nedeni `bilgi` alanında belirtilir. Sonuç doluysa `bilgi` `null`dır.

```json
{ "bilgi": { "kod": "AKTIF_POZISYON_YOK", "mesaj": "Bu sektörde aktif pozisyon bulunmuyor." } }
```

| `bilgi.kod` | Ne zaman | Mesaj |
|---|---|---|
| `AKTIF_POZISYON_YOK` | Kapsamda aktif pozisyon sayısı 0 (İK-44, AC-27.4) | Sektör seçiliyken: "Bu sektörde aktif pozisyon bulunmuyor." · Sektör seçili değilken: "Sistemde aktif pozisyon bulunmuyor." |
| `ESIK_GECEN_YETKINLIK_YOK` | Aktif pozisyon var, ancak %30 eşiğini geçen yetkinlik yok (İK-41) | "Bu sektördeki aktif pozisyonlarda %30 eşiğini geçen yetkinlik bulunmuyor." |
| `YETKINLIK_BEKLENTISI_YOK` | Aktif pozisyon var, ancak hiçbirinde yetkinlik beklentisi tanımlı değil (yalnızca en çok talep raporu) | "Kapsamdaki aktif pozisyonlarda tanımlı yetkinlik beklentisi bulunmuyor." |

`bilgi.kod` bir hata kodu değildir; crud-api 5.2 listesine eklenmez. Mesajlar `src/errors/messages.ts` içinde `rapor` grubunda tutulur.

### 2.6 Tutarlı okuma

Bir yanıtta birden fazla sorgu çalışan rapor uçları (Bölüm 5.1, 5.2, 5.3) sorgularını tek bir `REPEATABLE READ READ ONLY` transaction içinde çalıştırır. Böylece aktif pozisyon sayısı ile rapor satırları aynı anlık görüntüden okunur ve `bilgi` nedeni yanlış belirlenmez.

### 2.7 Ortak yanıt nesneleri

**SektorOzet**

```json
{ "sektor_id": 1, "ad": "Yazılım" }
```

**OgrenciOzet**

```json
{ "ogrenci_id": 1, "ogrenci_no": "20220001", "ad": "Ece", "soyad": "Yalçınkaya", "bolum": "Bilgisayar Mühendisliği", "sinif": 4 }
```

Öğrenci yanıtlarında `kullanici_adi`, `eposta`, `hakkimda`, `cv_dosya_yolu` bulunmaz (NFR-09, crud-api 4.0.4).

> Bu belgedeki yanıt örnekleri `db/schema.sql` + `db/seed.sql` ile kurulmuş veri tabanına dayanır. Kimlik değerleri seed'in ekleme sırasına bağlıdır.

---

## 3. Pozisyon araması (P2-11)

### 3.1 `GET /api/v1/pozisyonlar`

Aktif pozisyonları filtreler. Pasif pozisyon ve pasif firmanın pozisyonu hiçbir filtre kombinasyonunda dönmez (FR-18, AC-15.4, AC-30.2).

**Sorgu parametreleri**

| Parametre | Tip | Kural | Uygulandığı yer | İz |
|---|---|---|---|---|
| `limit`, `offset` | — | crud-api 4.0.2 (varsayılan 20 / 0) | — | — |
| `sektor_id` | integer | 1..32767 | `firma.sektor_id` | AC-21.1 |
| `firma_id` | integer | 1..2147483647 | `pozisyon.firma_id` | AC-21.3 |
| `yetkinlik_id` | integer | 1..32767 | pozisyonun beklentilerinde bu yetkinlik var | AC-21.2 |
| `seviye_id` | integer | 1..3; **yalnızca `yetkinlik_id` ile birlikte** | beklentideki `min_seviye_id <= seviye_id` | AC-21.2 |
| `calisma_sekli` | enum | `yerinde` \| `uzaktan` \| `hibrit` | `pozisyon.calisma_sekli` | AC-21.3 |
| `pozisyon_turu` | enum | `staj` \| `giris_seviyesi` | `pozisyon.pozisyon_turu` | FR-25 |
| `sehir` | string | trim sonrası 1–50 karakter; tam eşleşme | `pozisyon.sehir` | AC-21.3 |
| `ara` | string | trim sonrası 1–100 karakter | `pozisyon.baslik` alt dize, büyük/küçük harf duyarsız | FR-25 |

`seviye_id` anlamı (AC-21.2): seçilen seviye, öğrencinin o yetkinlikteki seviyesidir. Pozisyon, yetkinliği **en fazla** bu seviyede bekliyorsa listelenir. Örneğin Python + Orta seçildiğinde Python'u Başlangıç veya Orta bekleyen pozisyonlar gelir; İleri bekleyen pozisyon gelmez.

Eşleşen kayıt yoksa (ör. var olmayan `sektor_id`, `firma_id`, `yetkinlik_id`) boş liste döner; bu bir hata değildir (crud-api 4.2.2 `kategori_id` ile aynı davranış).

**Sıralama:** `olusturma_tarihi DESC, pozisyon_id DESC` (en yeni ilan önce).

**Yanıt 200:** `{ veri: PozisyonOzetDTO[], sayfalama }`

**PozisyonOzetDTO**

| Alan | Tip | Açıklama |
|---|---|---|
| `pozisyon_id` | number | |
| `baslik` | string | |
| `pozisyon_turu` | `staj` \| `giris_seviyesi` | |
| `calisma_sekli` | `yerinde` \| `uzaktan` \| `hibrit` | |
| `sehir` | string \| null | Uzaktan pozisyonlarda genellikle `null` |
| `olusturma_tarihi` | string | ISO 8601 |
| `firma` | `{ firma_id, ad }` | |
| `sektor` | SektorOzet | Aktif pozisyonun firmasının sektörü her zaman doludur (İK-39) |
| `yetkinlikler` | `{ yetkinlik_id, ad, onem }[]` | Pozisyonun beklentileri; önce `zorunlu`, sonra `tercih`, her grupta ada göre |

Örnek — `GET /api/v1/pozisyonlar?sektor_id=1&calisma_sekli=uzaktan&limit=2`

```json
{
  "veri": [
    {
      "pozisyon_id": 45,
      "baslik": "Python Geliştirici Stajyeri",
      "pozisyon_turu": "staj",
      "calisma_sekli": "uzaktan",
      "sehir": null,
      "olusturma_tarihi": "2026-02-26T06:00:00.000Z",
      "firma": { "firma_id": 3, "ad": "Veri Köprüsü Teknoloji A.Ş." },
      "sektor": { "sektor_id": 1, "ad": "Yazılım" },
      "yetkinlikler": [
        { "yetkinlik_id": 22, "ad": "Flask", "onem": "zorunlu" },
        { "yetkinlik_id": 8, "ad": "Python", "onem": "zorunlu" },
        { "yetkinlik_id": 43, "ad": "Analitik Düşünme", "onem": "tercih" },
        { "yetkinlik_id": 35, "ad": "Linux", "onem": "tercih" },
        { "yetkinlik_id": 17, "ad": "SQL", "onem": "tercih" }
      ]
    },
    {
      "pozisyon_id": 31,
      "baslik": "Bulut Altyapı Stajyeri",
      "pozisyon_turu": "staj",
      "calisma_sekli": "uzaktan",
      "sehir": null,
      "olusturma_tarihi": "2026-02-12T06:00:00.000Z",
      "firma": { "firma_id": 4, "ad": "Nova Bilişim A.Ş." },
      "sektor": { "sektor_id": 1, "ad": "Yazılım" },
      "yetkinlikler": [
        { "yetkinlik_id": 37, "ad": "AWS", "onem": "zorunlu" },
        { "yetkinlik_id": 39, "ad": "Docker", "onem": "zorunlu" },
        { "yetkinlik_id": 35, "ad": "Linux", "onem": "zorunlu" },
        { "yetkinlik_id": 42, "ad": "Terraform", "onem": "tercih" }
      ]
    }
  ],
  "sayfalama": { "limit": 2, "offset": 0, "toplam": 5 }
}
```

**Hatalar**

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 422 | `DOGRULAMA_HATASI` | Parametre doğrulaması (2.2) |
| 422 | `DOGRULAMA_HATASI` | `seviye_id`: "Seviye filtresi için önce bir yetkinlik seçilmelidir" (`yetkinlik_id` yokken) |
| 422 | `DOGRULAMA_HATASI` | `calisma_sekli`, `pozisyon_turu`: "Geçersiz değer" |

### 3.2 Filtre senaryoları (kabul)

Seed verisiyle beklenen sonuçlar:

| No | İstek | Beklenen | İz |
|---|---|---|---|
| F-1 | `?sektor_id=1` | Yalnızca Yazılım sektöründeki aktif pozisyonlar: 20 kayıt. Mavi Ufuk (pasif firma) ve Veri Köprüsü "Veri Analisti Stajyeri" (pasif pozisyon) yoktur | AC-21.1, AC-30.2 |
| F-2 | `?yetkinlik_id=8&seviye_id=2` | Python'u Başlangıç veya Orta bekleyen aktif pozisyonlar; "Junior Backend Geliştirici" (Python İleri) listede yoktur. `seviye_id=3` ile tekrarlandığında bu pozisyon da gelir | AC-21.2 |
| F-3 | `?firma_id=5&calisma_sekli=hibrit&sehir=İstanbul` | Kuzey Teknoloji'nin "Go Geliştirici Stajyeri" ve "Node.js Backend Stajyeri" pozisyonları (2 kayıt) | AC-21.3 |
| F-4 | `?sektor_id=6&calisma_sekli=uzaktan&pozisyon_turu=giris_seviyesi` | `veri: []`, `toplam: 0` (istemci "Sonuç bulunamadı" gösterir) | AC-21.4 |

### 3.3 `GET /api/v1/pozisyonlar/sehirler`

Aktif pozisyonlarda geçen, boş olmayan şehirlerin listesi. Şehir filtresi seçim kutusunu besler.

- Sayfalanmaz. Sıralama `sehir ASC`. Tekrarsız.
- Yanıt 200: `{ "veri": ["Ankara", "Eskişehir", "İstanbul", "İzmir", "Kocaeli", "Konya"] }`

Not: Bursa'daki pozisyonlar pasif olduğu için seed verisinde "Bursa" listede **yer almaz**; örnek seed'li veri tabanındaki gerçek yanıttır. Sıralama veri tabanı collation'ıdır (tr-TR): "İstanbul", "Eskişehir"den sonra gelir.

Yol önceliği: `/sehirler` yolu `/:id` yolundan önce tanımlanır.

### 3.4 `GET /api/v1/pozisyonlar/:id`

Aktif pozisyonun detayı, firma bilgisi ve tüm yetkinlik beklentileri (AC-30.1).

- `:id` INTEGER aralığı (crud-api 4.0.1).
- Pozisyon yoksa **veya pasifse** veya firmanın hesabı pasifse 404 (AC-30.2).

**Yanıt 200 — PozisyonDetayDTO**

```json
{
  "pozisyon_id": 44,
  "baslik": "Junior Backend Geliştirici",
  "aciklama": "Junior Backend Geliştirici pozisyonunda ekibimize katılacak, öğrenmeye açık adaylar arıyoruz.",
  "pozisyon_turu": "giris_seviyesi",
  "calisma_sekli": "hibrit",
  "sehir": "İzmir",
  "olusturma_tarihi": "2026-02-25T06:00:00.000Z",
  "firma": {
    "firma_id": 3,
    "ad": "Veri Köprüsü Teknoloji A.Ş.",
    "sehir": "İzmir",
    "web_sitesi": "https://verikoprusu.example.com",
    "aciklama": "Veri mühendisliği ve Python tabanlı servisler"
  },
  "sektor": { "sektor_id": 1, "ad": "Yazılım" },
  "beklentiler": [
    {
      "yetkinlik_id": 20, "yetkinlik": "Django", "kategori": "Framework",
      "min_seviye_id": 2, "min_seviye": "Orta",
      "min_onay_duzeyi_id": 2, "min_onay_duzeyi": "Koordinatör onaylı",
      "onem": "zorunlu"
    },
    {
      "yetkinlik_id": 48, "yetkinlik": "İngilizce", "kategori": "Yumuşak Beceri",
      "min_seviye_id": 2, "min_seviye": "Orta",
      "min_onay_duzeyi_id": 1, "min_onay_duzeyi": "Beyan",
      "onem": "zorunlu"
    },
    {
      "yetkinlik_id": 15, "yetkinlik": "PostgreSQL", "kategori": "Veri Tabanı",
      "min_seviye_id": 1, "min_seviye": "Başlangıç",
      "min_onay_duzeyi_id": 2, "min_onay_duzeyi": "Koordinatör onaylı",
      "onem": "zorunlu"
    },
    {
      "yetkinlik_id": 8, "yetkinlik": "Python", "kategori": "Programlama Dili",
      "min_seviye_id": 3, "min_seviye": "İleri",
      "min_onay_duzeyi_id": 3, "min_onay_duzeyi": "Firma onaylı",
      "onem": "zorunlu"
    },
    {
      "yetkinlik_id": 16, "yetkinlik": "Redis", "kategori": "Veri Tabanı",
      "min_seviye_id": 1, "min_seviye": "Başlangıç",
      "min_onay_duzeyi_id": 1, "min_onay_duzeyi": "Beyan",
      "onem": "tercih"
    }
  ]
}
```

`beklentiler` sıralaması: önce `zorunlu`, sonra `tercih`; her grupta yetkinlik adına göre (veri tabanı collation'ı tr-TR olduğundan "İngilizce", "Django"dan sonra ve "PostgreSQL"den önce gelir).

**Hatalar:** 400 (`:id` biçimi), 404 `KAYIT_BULUNAMADI` "Pozisyon bulunamadı".

---

## 4. Öğrenci filtreleme (P2-11)

### 4.1 `GET /api/v1/ogrenciler`

Koordinatörün öğrencilerini yetkinlik, minimum seviye ve minimum onay düzeyine göre filtreler (FR-26). Aynı uç, karşılaştırma ekranında öğrenci seçimi için ad/numara aramasıyla da kullanılır.

**Sorgu parametreleri**

| Parametre | Tip | Kural | Açıklama | İz |
|---|---|---|---|---|
| `limit`, `offset` | — | crud-api 4.0.2 | | |
| `koordinator_id` | integer | 1..32767 | Doğrulanır ama YOK SAYILIR: liste her zaman oturumdaki koordinatörün öğrencileridir (kesişim değil, oturumla ezme) | AC-22.2 |
| `yetkinlik_id` | integer | 1..32767 | Bu yetkinlikte koşulu sağlayan sayılan kaydı olan öğrenciler | AC-22.1 |
| `min_seviye_id` | integer | 1..3; yalnızca `yetkinlik_id` ile | Kayıt seviyesi `>=` | AC-22.1 |
| `min_onay_duzeyi_id` | integer | 1..3; yalnızca `yetkinlik_id` ile | Kaydın onay düzeyi `>=` (sözlük 3.5) | AC-22.1 |
| `ara` | string | trim sonrası 1–100 | `ad`, `soyad` veya `ogrenci_no` alt dize araması | — |

**Eşleşme kuralı (sözlük 3.5):** Öğrenci, `yetkinlik_id` verilmişse şu koşulu sağlayan **en az bir sayılan** kaydı varsa listelenir:

> yetkinlik = Y **ve** seviye ≥ `min_seviye_id` (verilmezse 1) **ve** onay düzeyi ≥ `min_onay_duzeyi_id` (verilmezse 1)

Kaydın onay düzeyi: firma onaylı → 3; değilse ve firma reddetmişse sayılmaz (İK-47); değilse koordinatör onaylı → 2; `beyan` / `bekliyor` → 1; koordinatör reddetmişse sayılmaz.

**Kapsam:** Yalnızca hesabı aktif öğrenciler listelenir.

**Sıralama:** `soyad ASC, ad ASC, ogrenci_id ASC`.

**Yanıt 200:** `{ veri: OgrenciListeDTO[], sayfalama }`

**OgrenciListeDTO** = `OgrenciOzet` + `koordinator: { koordinator_id, ad, soyad }` + `eslesen_kayit`.

`eslesen_kayit`: koşulu sağlayan kayıtlardan seviyesi, eşitlikte onay düzeyi en yüksek olan; `yetkinlik_id` verilmemişse `null`.

Örnek — `GET /api/v1/ogrenciler?koordinator_id=2&yetkinlik_id=17&min_seviye_id=2&min_onay_duzeyi_id=2&limit=1`

```json
{
  "veri": [
    {
      "ogrenci_id": 138,
      "ogrenci_no": "20240138",
      "ad": "Ali",
      "soyad": "Demirkol",
      "bolum": "Yönetim Bilişim Sistemleri",
      "sinif": 2,
      "koordinator": { "koordinator_id": 2, "ad": "Murat", "soyad": "Aydemir" },
      "eslesen_kayit": {
        "yetkinlik_id": 17,
        "yetkinlik": "SQL",
        "seviye_id": 2,
        "seviye": "Orta",
        "onay_duzeyi_id": 2,
        "onay_duzeyi": "Koordinatör onaylı"
      }
    }
  ],
  "sayfalama": { "limit": 1, "offset": 0, "toplam": 5 }
}
```

Seed verisinde bu istek 5 öğrenci döner (soyada göre: Demirkol, Kocabaş, Taşdelen, Zorluoğlu, Zorluoğlu); `limit=1` yalnızca ilkini gösterir. Emre Taşdelen (`ogrenci_id` 6) listededir.

**Hatalar**

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 422 | `DOGRULAMA_HATASI` | Parametre doğrulaması (2.2) |
| 422 | `DOGRULAMA_HATASI` | `min_seviye_id` / `min_onay_duzeyi_id`: "Seviye ve onay düzeyi filtresi için önce bir yetkinlik seçilmelidir" |

Var olmayan `yetkinlik_id` boş liste döndürür; `koordinator_id` her değerde yok sayılır.

### 4.2 Filtre senaryosu (kabul)

| No | İstek | Beklenen | İz |
|---|---|---|---|
| F-5 | `?yetkinlik_id=17&min_seviye_id=2&min_onay_duzeyi_id=2` (koordinatör 2 oturumuyla) | Emre Taşdelen listededir; listedeki herkesin `koordinator.koordinator_id` değeri 2'dir; yalnızca beyan düzeyinde SQL kaydı olan öğrenci listede yoktur | AC-22.1, AC-22.2 |
| F-6 | `?yetkinlik_id=39` (Docker) | Ece Yalçınkaya listede **yoktur**: tek Docker kaydı koordinatör onaylı ama firma tarafından reddedilmiştir | İK-47, AC-10.5 |

---

## 5. Rapor ve karşılaştırma (P2-12)

### 5.1 `GET /api/v1/sektorler/:id/beklenti`

Sektörün beklenen yetkinlikleri (İK-41, İK-42).

- `:id` SMALLINT aralığı. Kaynak sorgular: `sektor-beklentisi.sql`, `sektor-aktif-pozisyon-sayisi.sql`.
- Akış (2.6 transaction'ı içinde): sektör var mı → aktif pozisyon sayısı → 0 ise `AKTIF_POZISYON_YOK` ile döner (beklenti sorgusu çalışmaz) → beklenti sorgusu → boşsa `ESIK_GECEN_YETKINLIK_YOK`.

**Yanıt 200 — SektorBeklentiDTO**

```json
{
  "sektor": { "sektor_id": 1, "ad": "Yazılım" },
  "aktif_pozisyon_sayisi": 20,
  "esik_yuzde": 30,
  "veri": [
    { "yetkinlik_id": 33, "yetkinlik": "Git",        "pozisyon_sayisi": 14, "pozisyon_orani": 70, "beklenen_seviye_id": 1, "beklenen_seviye": "Başlangıç" },
    { "yetkinlik_id": 39, "yetkinlik": "Docker",     "pozisyon_sayisi": 6,  "pozisyon_orani": 30, "beklenen_seviye_id": 1, "beklenen_seviye": "Başlangıç" },
    { "yetkinlik_id": 15, "yetkinlik": "PostgreSQL", "pozisyon_sayisi": 6,  "pozisyon_orani": 30, "beklenen_seviye_id": 1, "beklenen_seviye": "Başlangıç" },
    { "yetkinlik_id": 8,  "yetkinlik": "Python",     "pozisyon_sayisi": 6,  "pozisyon_orani": 30, "beklenen_seviye_id": 2, "beklenen_seviye": "Orta" }
  ],
  "bilgi": null
}
```

Seed notları: SQL 5 pozisyonda (%25) ve Kotlin 4 pozisyonda (%20) geçtiği için listede yoktur; SQL pasif pozisyonlar sayılsaydı %30,4 olurdu (AC-27.3). PostgreSQL'in minimum seviye dağılımı 3 Başlangıç / 3 Orta olduğu için eşitlik kuralıyla Başlangıç seçilir (İK-42).

**Hatalar:** 400 (`:id` biçimi), 404 `KAYIT_BULUNAMADI` "Sektör bulunamadı".

### 5.2 `GET /api/v1/ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma`

Öğrencinin yetkinliklerini sektörün beklenen yetkinlikleriyle karşılaştırır (FR-30, US-27).

- `:ogrenciId` INTEGER, `:sektorId` SMALLINT aralığı. Kaynak sorgular: `ogrenci-sektor-karsilastirma.sql`, `sektor-aktif-pozisyon-sayisi.sql`.
- Pasif hesaplı öğrenci için de karşılaştırma yapılır.
- Akış (2.6 transaction'ı içinde):
  1. Öğrenci yoksa 404 "Öğrenci bulunamadı". (İki kimlik de geçersizse önce öğrenci denetlenir.)
  2. Sektör yoksa 404 "Sektör bulunamadı".
  3. Aktif pozisyon sayısı 0 ise `veri: []`, `bilgi.kod = AKTIF_POZISYON_YOK` (AC-27.4). Karşılaştırma sorgusu çalışmaz.
  4. Karşılaştırma sorgusu. Boşsa `bilgi.kod = ESIK_GECEN_YETKINLIK_YOK`.
- Kurallar sorgu dosyasındadır: onay düzeyi şartı aranmaz, yalnızca sayılan kayıtlar kullanılır (İK-43, İK-47); en yüksek sayılan kaydın onay düzeyi bilgi olarak döner.

**Yanıt 200 — SektorKarsilastirmaDTO**

| Alan | Tip | Açıklama |
|---|---|---|
| `ogrenci` | OgrenciOzet + `aktif_mi: boolean` | |
| `sektor` | SektorOzet | |
| `aktif_pozisyon_sayisi` | number | |
| `esik_yuzde` | number | Sabit 30 (İK-41) |
| `ozet` | `{ toplam, karsilanan, seviye_yetersiz, eksik }` | `veri` satırlarından hesaplanır |
| `veri` | KarsilastirmaSatiri[] | Sıralama sorgudaki gibi: oran azalan, eşitlikte yetkinlik adı |
| `bilgi` | Bilgi \| null | 2.5 |

**KarsilastirmaSatiri**

| Alan | Tip | Açıklama |
|---|---|---|
| `yetkinlik_id` | number | |
| `yetkinlik` | string | |
| `pozisyon_orani` | number | Yüzde, en fazla bir ondalık |
| `beklenen_seviye` | string | Başlangıç \| Orta \| İleri |
| `ogrenci_seviyesi` | string \| null | `Eksik` satırında `null` |
| `onay_duzeyi` | string \| null | Beyan \| Koordinatör onaylı \| Firma onaylı; `Eksik` satırında `null` |
| `sonuc` | string | `Karşılanıyor` \| `Seviye yetersiz` \| `Eksik` (sorgunun döndürdüğü değer, değiştirilmeden) |

Örnek — `GET /api/v1/ogrenciler/1/sektorler/1/karsilastirma`

```json
{
  "ogrenci": {
    "ogrenci_id": 1, "ogrenci_no": "20220001", "ad": "Ece", "soyad": "Yalçınkaya",
    "bolum": "Bilgisayar Mühendisliği", "sinif": 4, "aktif_mi": true
  },
  "sektor": { "sektor_id": 1, "ad": "Yazılım" },
  "aktif_pozisyon_sayisi": 20,
  "esik_yuzde": 30,
  "ozet": { "toplam": 4, "karsilanan": 3, "seviye_yetersiz": 0, "eksik": 1 },
  "veri": [
    { "yetkinlik_id": 33, "yetkinlik": "Git",        "pozisyon_orani": 70, "beklenen_seviye": "Başlangıç", "ogrenci_seviyesi": "Orta",  "onay_duzeyi": "Firma onaylı", "sonuc": "Karşılanıyor" },
    { "yetkinlik_id": 39, "yetkinlik": "Docker",     "pozisyon_orani": 30, "beklenen_seviye": "Başlangıç", "ogrenci_seviyesi": null,    "onay_duzeyi": null,           "sonuc": "Eksik" },
    { "yetkinlik_id": 15, "yetkinlik": "PostgreSQL", "pozisyon_orani": 30, "beklenen_seviye": "Başlangıç", "ogrenci_seviyesi": "Orta",  "onay_duzeyi": "Firma onaylı", "sonuc": "Karşılanıyor" },
    { "yetkinlik_id": 8,  "yetkinlik": "Python",     "pozisyon_orani": 30, "beklenen_seviye": "Orta",      "ogrenci_seviyesi": "İleri", "onay_duzeyi": "Firma onaylı", "sonuc": "Karşılanıyor" }
  ],
  "bilgi": null
}
```

Docker satırı `Eksik`tir: öğrencinin tek Docker kaydı koordinatör onaylı olsa da firma tarafından reddedilmiştir ve hiçbir hesapta sayılmaz (İK-47). Aynı sektörde Emre Taşdelen (`ogrenci_id` 6) için Python satırı `Seviye yetersiz` döner (Başlangıç < Orta).

Örnek — aktif pozisyonu olmayan sektör (AC-27.4; biçim örneği, seed verisinde yalnızca 7 sektör vardır, `sektor_id` 8 yoktur; gerçek istek 404 "Sektör bulunamadı" döner):

```json
{
  "ogrenci": { "ogrenci_id": 1, "ogrenci_no": "20220001", "ad": "Ece", "soyad": "Yalçınkaya", "bolum": "Bilgisayar Mühendisliği", "sinif": 4, "aktif_mi": true },
  "sektor": { "sektor_id": 8, "ad": "Telekomünikasyon" },
  "aktif_pozisyon_sayisi": 0,
  "esik_yuzde": 30,
  "ozet": { "toplam": 0, "karsilanan": 0, "seviye_yetersiz": 0, "eksik": 0 },
  "veri": [],
  "bilgi": { "kod": "AKTIF_POZISYON_YOK", "mesaj": "Bu sektörde aktif pozisyon bulunmuyor." }
}
```

**Hata ve bilgi durumları**

| Durum | HTTP | Kod | Mesaj |
|---|---|---|---|
| `:ogrenciId` / `:sektorId` biçimi geçersiz | 400 | `GECERSIZ_ISTEK` | "Geçersiz kimlik değeri." |
| Öğrenci yok (veya INTEGER aralığı dışı) | 404 | `KAYIT_BULUNAMADI` | "Öğrenci bulunamadı" |
| Sektör yok (veya SMALLINT aralığı dışı) | 404 | `KAYIT_BULUNAMADI` | "Sektör bulunamadı" |
| Sektörde aktif pozisyon yok | 200 | `bilgi.kod` `AKTIF_POZISYON_YOK` | "Bu sektörde aktif pozisyon bulunmuyor." |
| Aktif pozisyon var, eşik geçen yetkinlik yok | 200 | `bilgi.kod` `ESIK_GECEN_YETKINLIK_YOK` | "Bu sektördeki aktif pozisyonlarda %30 eşiğini geçen yetkinlik bulunmuyor." |
| Öğrencinin hiç sayılan kaydı yok | 200 | — | Tüm satırlar `Eksik` (özel durum değildir) |

### 5.3 `GET /api/v1/raporlar/en-cok-talep-edilen-yetkinlikler`

Aktif pozisyonlarda en çok talep edilen yetkinlikler (FR-27, US-23). Kaynak sorgular: `rapor-en-cok-talep-edilen-yetkinlikler.sql`, `sektor-aktif-pozisyon-sayisi.sql`.

**Sorgu parametreleri**

| Parametre | Tip | Kural |
|---|---|---|
| `sektor_id` | integer | 1..32767 (opsiyonel). Verilmezse tüm sektörler |

- Sayfalanmaz (satır sayısı yetkinlik havuzuyla sınırlıdır).
- `sektor_id` verilmiş ama sektör yoksa 422 (sorgu parametresindeki referans; crud-api 4.0.3 "referansın bulunmaması").
- Sıralama sorgudaki gibi: `pozisyon_sayisi` azalan, eşitlikte yetkinlik adı (AC-23.1).
- Zorunlu ve tercih beklentileri birlikte sayılır; pasif pozisyonlar sayılmaz (AC-23.4).

**Yanıt 200 — TalepRaporuDTO**

Örnek — `GET /api/v1/raporlar/en-cok-talep-edilen-yetkinlikler?sektor_id=1` (ilk 6 satır)

```json
{
  "kapsam": { "sektor": { "sektor_id": 1, "ad": "Yazılım" }, "aktif_pozisyon_sayisi": 20 },
  "veri": [
    { "yetkinlik_id": 33, "yetkinlik": "Git",        "kategori": "Araç",             "pozisyon_sayisi": 14, "oran": 70, "en_sik_min_seviye_id": 1, "en_sik_min_seviye": "Başlangıç" },
    { "yetkinlik_id": 39, "yetkinlik": "Docker",     "kategori": "Bulut ve DevOps",  "pozisyon_sayisi": 6,  "oran": 30, "en_sik_min_seviye_id": 1, "en_sik_min_seviye": "Başlangıç" },
    { "yetkinlik_id": 15, "yetkinlik": "PostgreSQL", "kategori": "Veri Tabanı",      "pozisyon_sayisi": 6,  "oran": 30, "en_sik_min_seviye_id": 1, "en_sik_min_seviye": "Başlangıç" },
    { "yetkinlik_id": 8,  "yetkinlik": "Python",     "kategori": "Programlama Dili", "pozisyon_sayisi": 6,  "oran": 30, "en_sik_min_seviye_id": 2, "en_sik_min_seviye": "Orta" },
    { "yetkinlik_id": 17, "yetkinlik": "SQL",        "kategori": "Veri Tabanı",      "pozisyon_sayisi": 5,  "oran": 25, "en_sik_min_seviye_id": 1, "en_sik_min_seviye": "Başlangıç" },
    { "yetkinlik_id": 6,  "yetkinlik": "Kotlin",     "kategori": "Programlama Dili", "pozisyon_sayisi": 4,  "oran": 20, "en_sik_min_seviye_id": 1, "en_sik_min_seviye": "Başlangıç" }
  ],
  "bilgi": null
}
```

`sektor_id` verilmediğinde `kapsam.sektor` `null`, `kapsam.aktif_pozisyon_sayisi` tüm sektörlerdeki aktif pozisyon sayısıdır. Seed verisinde bu sayı 47'dir (7 sektörün toplamı: 20 + 7 + 5 + 5 + 4 + 4 + 2); ilk satırlar Git (22 pozisyon, 46,8), Python (14, 29,8), SQL (12, 25,5).

**Hata ve bilgi durumları**

| Durum | HTTP | Kod | Alan / mesaj |
|---|---|---|---|
| `sektor_id` biçim/aralık hatası | 422 | `DOGRULAMA_HATASI` | 2.2 |
| `sektor_id` verilmiş, sektör yok | 422 | `DOGRULAMA_HATASI` | `sektor_id`: "Seçilen sektör bulunamadı" |
| Kapsamda aktif pozisyon yok | 200 | `bilgi.kod` `AKTIF_POZISYON_YOK` | 2.5 |
| Aktif pozisyon var, hiç beklenti tanımlı değil | 200 | `bilgi.kod` `YETKINLIK_BEKLENTISI_YOK` | 2.5 |

---

## 6. Yetkilendirme

`authorize()` kimlik, İK-32 ve rol denetimini her zaman uygular (varsayılan red; `docs/api/kimlik-ve-yetki-api.md` 6). Zincir sırası: `authorize(...)` → `validateIdParam` / `validateQuery` → handler. Kapsam servis SQL'indedir.

| Uç nokta | Kural adı | Uygulanan kural |
|---|---|---|
| `GET /pozisyonlar`, `/pozisyonlar/sehirler`, `/pozisyonlar/:id` | `OTURUM_GEREKLI` | Giriş yapmış her rol (FR-33) |
| `GET /ogrenciler` | `KOORDINATOR` | Yalnızca koordinatör; `koordinator_id` oturumdan zorlanır, istemcinin gönderdiği değer yok sayılır (AC-22.2, FR-02); diğer roller 403 |
| `GET /sektorler/:id/beklenti` | `OTURUM_GEREKLI` | Giriş yapmış her rol |
| `GET /ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma` | `OGRENCI_KENDISI_VEYA_KOORDINATORU` | Öğrenci yalnızca kendisi; koordinatör yalnızca bağlı öğrencisi; kapsam dışı 404 "Öğrenci bulunamadı" (FR-02, US-26 notu) |
| `GET /raporlar/en-cok-talep-edilen-yetkinlikler` | `OTURUM_GEREKLI` | Tüm roller (US-23) |

Karşılaştırmada öğrenci sorgusu kapsam koşulunu aynı ifadede taşır; öğrenci denetimi sektör denetiminden önce yapıldığı için kapsam dışı öğrenci her zaman öğrenci mesajını alır.

**Açık risk:** Üretim önkoşulları (en az yetkili veri tabanı rolü, TLS, paylaşılan hız sınırı deposu) tamamlanana kadar sunucu yalnızca loopback'te dinler (crud-api 7.1 `HOST`) ve `production` modunda başlamaz. Rapor uçları için hız sınırı ve önbellek bu turda yoktur.

---

## 7. Hata ve mesaj sözlüğü eklemeleri (`src/errors/messages.ts`)

Yeni hata kodu eklenmez (crud-api 5.2 değişmez). Eklenen mesajlar:

| Anahtar | Metin |
|---|---|
| `pozisyon.bulunamadi` | Pozisyon bulunamadı |
| `pozisyon.seviyeIcinYetkinlikGerekli` | Seviye filtresi için önce bir yetkinlik seçilmelidir |
| `ogrenci.bulunamadi` | Öğrenci bulunamadı |
| `ogrenci.filtreIcinYetkinlikGerekli` | Seviye ve onay düzeyi filtresi için önce bir yetkinlik seçilmelidir |
| `sektor.bulunamadi` | Sektör bulunamadı |
| `rapor.aktifPozisyonYokSektor` | Bu sektörde aktif pozisyon bulunmuyor. |
| `rapor.aktifPozisyonYokGenel` | Sistemde aktif pozisyon bulunmuyor. |
| `rapor.esikGecenYetkinlikYok` | Bu sektördeki aktif pozisyonlarda %30 eşiğini geçen yetkinlik bulunmuyor. |
| `rapor.yetkinlikBeklentisiYok` | Kapsamdaki aktif pozisyonlarda tanımlı yetkinlik beklentisi bulunmuyor. |

Var olan `firma.sektorBulunamadi` ("Seçilen sektör bulunamadı") 5.3'teki 422 için yeniden kullanılır.

---

## 8. Test stratejisi

crud-api Bölüm 8 aynen geçerlidir (Supertest + gerçek PostgreSQL, `_test` veri tabanı, `beforeEach` TRUNCATE, fixtures ile minimum veri). Test verisi seed'e bağlı değildir; her senaryonun verisi fixture ile kurulur.

### 8.1 Entegrasyon testleri

| Dosya | Senaryolar |
|---|---|
| `test/integration/pozisyon.api.test.ts` | F-1 … F-4'ün fixture karşılıkları; pasif pozisyon ve pasif firmanın pozisyonu hiçbir filtrede dönmez; `seviye_id` sınırı (eşit seviye dahil, üst seviye hariç); `seviye_id` yalnız → 422; `calisma_sekli=bilinmeyen` → 422; `limit=101` → 422; `ara` içinde `%` ve `_` düz karakter; `' OR '1'='1` sonuçsuz ve hatasız; `yetkinlikler` sıralaması; `toplam` filtreli sayı; `/sehirler` tekrarsız ve pasif pozisyon şehri yok; `/:id` aktif → 200, pasif → 404, pasif firma → 404, `abc` → 400; `POST /pozisyonlar` → 405 `Allow: GET` |
| `test/integration/ogrenci.api.test.ts` | F-5, F-6 fixture karşılıkları; koordinatör kapsamı; firma reddi koordinatör onayını geçersiz kılar (İK-47); koordinatör reddi sayılmaz; pasif öğrenci listelenmez; `min_seviye_id` yalnız → 422; `ara` ad/soyad/numara; `eslesen_kayit` en yüksek kayıt; yanıtta `eposta`, `kullanici_adi` yok |
| `test/integration/rapor.api.test.ts` | Beklenti: %30 eşiği tam sınırda dahil (3/10), altında hariç (2/10); İK-42 eşitlikte düşük seviye; pasif pozisyon ve pasif firma sayılmaz; sektör yok → 404; aktif pozisyon yok → 200 + `AKTIF_POZISYON_YOK`; eşik geçen yok → 200 + `ESIK_GECEN_YETKINLIK_YOK`. Karşılaştırma: üç sonucun üçü; İK-47 kaydı `Eksik`; reddedilmiş üst seviye kaydı sayılmaz; `ozet` sayıları; öğrenci yok → 404 "Öğrenci bulunamadı"; sektör yok → 404 "Sektör bulunamadı"; ikisi de yok → öğrenci mesajı; `:sektorId=40000` → 404. Talep raporu: sıralama ve oran; `sektor_id` filtresi; sektör yok → 422 `sektor_id`; kapsam boş → `AKTIF_POZISYON_YOK` |

### 8.2 Birim testleri

| Dosya | Kapsam |
|---|---|
| `test/unit/db/sql-dosyasi.test.ts` | Dört sorgu dosyası okunur; her biri boş değildir ve beklenen parametre yer tutucularını (`$1`, karşılaştırmada `$2`) içerir; izin listesi dışındaki ad derleme zamanında reddedilir |
| `test/unit/modules/rapor.service.test.ts` | `bilgi` karar tablosu (sayı 0 → `AKTIF_POZISYON_YOK`, sayı > 0 ve boş → `ESIK_GECEN_YETKINLIK_YOK`); `ozet` hesabı; sayı 0 iken ana sorgunun çağrılmadığı (repository mock'lu) |
| `test/unit/modules/schemas.test.ts` (genişletme) | Yeni sorgu şemalarının sınır değerleri ve `seviye_id` / `min_*` bağımlılık kuralı |

---

## 9. Kabul kriterleri

### 9.1 P2-11 tamamlanma ölçütü

- [ ] AK-31: En az üç farklı çoklu tablo sorgusu çalışır ve test edilmiştir:
  - (J1) Pozisyon araması: `pozisyon ⋈ firma ⋈ kullanici ⋈ sektor` + `pozisyon_yetkinlik ⋈ yetkinlik` (Ek A.1)
  - (J2) Pozisyon detayı: `pozisyon ⋈ firma ⋈ kullanici ⋈ sektor` ve `pozisyon_yetkinlik ⋈ yetkinlik ⋈ yetkinlik_kategori ⋈ seviye ⋈ onay_duzeyi` (Ek A.2)
  - (J3) Öğrenci filtresi: `ogrenci ⋈ kullanici ⋈ koordinator` + `ogrenci_yetkinlik ⋈ yetkinlik ⋈ seviye ⋈ onay_duzeyi` (Ek A.3)
- [ ] AK-32: F-1 … F-6 filtre senaryoları seed verisinde Bölüm 3.2 ve 4.2'deki sonuçları verir; aynı senaryoların fixture karşılıkları entegrasyon testinde geçer. (FR-25, FR-26)
- [ ] AK-33: Pasif pozisyon ve pasif firmanın pozisyonu hiçbir filtre, detay veya şehir listesinde görünmez. (FR-18, AC-30.2)
- [ ] AK-34: Tüm filtreler parametreli sabit SQL ile uygulanır; `sql-guard` testi yeni repository dosyalarını da tarar ve geçer. (NFR-02)

### 9.2 P2-12 tamamlanma ölçütü

- [ ] AK-35: Örnek öğrencinin (Ece Yalçınkaya) Yazılım sektörüyle karşılaştırması 5.2'deki sonucu verir; üç sonuç türü testte üretilir. (FR-30, AC-27.1, AC-27.2)
- [ ] AK-36: Rapor uçları `db/queries/` dosyalarındaki SQL'i değiştirmeden çalıştırır; dosya içeriği kodda kopyalanmamıştır.
- [ ] AK-37: Aktif pozisyonu olmayan sektör `AKTIF_POZISYON_YOK`, eşik geçen yetkinliği olmayan sektör `ESIK_GECEN_YETKINLIK_YOK` ile ayrılır. (AC-27.4, İK-44)
- [ ] AK-38: En çok talep edilen yetkinlikler raporu sıralama, sektör filtresi, en sık minimum seviye ve pasif pozisyon hariç tutma kurallarını sağlar. (AC-23.1 – 23.4)
- [ ] AK-39: Öğrenci ve sektör bulunamadığında 404 ve ayrı mesajlar döner; tüm hata yanıtları crud-api 5.1 biçimindedir.

### 9.3 Performans

- [ ] AK-40: Seed veri setiyle her uç 2 saniyenin altında yanıt verir (NFR-07). `EXPLAIN ANALYZE` çıktısı PR açıklamasına eklenir. Mevcut indeksler (`ix_firma_sektor`, `ix_pozisyon_yetkinlik_yetkinlik`, `ix_ogrenci_yetkinlik_yetkinlik`, `ix_ogrenci_koordinator`, `uq_ogrenci_yetkinlik_seviye`) yeterlidir; şema değişikliği yapılmaz.

---

## 10. Kararlar

| Konu | Karar | Dayanak |
|---|---|---|
| Boş rapor sonucu | 200 + `bilgi`; hata kodu değil | AC-27.4 "bilgi mesajı gösterilir"; boş sonuç geçerli bir yanıttır |
| Yeni hata kodu | Eklenmez | crud-api 5.2 değişmeden kalır |
| Karşılaştırma yolu | Öğrenci ve sektör yol parametresi | İki kaynak da zorunludur; bulunamama 404 ile ayrı mesaj verir |
| Talep raporunda `sektor_id` yok | 422 | Parametrelenmiş rapor; kapsam başlığı için sektör adı gerekir |
| Pozisyon ve öğrenci filtrelerinde olmayan referans | Boş liste | crud-api 4.2.2 `kategori_id` ile aynı |
| Rapor SQL kaynağı | Dosyadan, başlangıçta bir kez okunur | Tek doğruluk kaynağı `db/queries/` |
| Tutarlı okuma | `REPEATABLE READ READ ONLY` | `bilgi` nedeninin doğru belirlenmesi |
| Şehir filtresi | Tam eşleşme; değerler `/pozisyonlar/sehirler` listesinden seçilir | Serbest metinde yazım farkı sonuçsuz arama üretir |
| Tek yetkinlik filtresi | `yetkinlik_id` tek değer | AC-21.2 tek yetkinlik tanımlar |
| Şema | Değişiklik yok | 9.3 |
| Tüm sektörlerde aktif pozisyon sayısı | Rapor modülünde, `sektor-aktif-pozisyon-sayisi.sql` ile aynı aktif pozisyon tanımını kullanan ayrı bir sayım sorgusu (`$1` NULL ise tüm sektörler). Analistin dosyası değiştirilmez | Tek sektör için mevcut dosya kullanılır; iki tanım 2.1 ile birebir aynıdır |
| AC-27.4 örneği | Seed verisinde aktif pozisyonu olmayan sektör bulunmadığından aşağıdaki örnek biçim örneğidir; davranış entegrasyon testinde fixture ile doğrulanır | Seed değiştirilmez |
| Koordinatör filtresi | Koordinatör oturumdan gelir; `koordinator_id` sorgu parametresi yok sayılır; ayrı koordinatör listesi ucu eklenmez | #22 (uygulandı) |
| Oran gösterimi | API sayı döndürür; istemci bir ondalık basamak ve Türkçe virgülle gösterir (`%70,0`) | Türkçe arayüz standardı |

---

## Ek A — Sorgu tanımları

Aşağıdaki SQL metinleri repository dosyalarında sabit olarak yer alır. Parametre numaraları bağlayıcı değildir; anlam ve birleşimler bağlayıcıdır.

### A.1 Pozisyon araması (J1)

```sql
SELECT p.pozisyon_id, p.baslik, p.pozisyon_turu, p.calisma_sekli, p.sehir, p.olusturma_tarihi,
       f.firma_id, f.ad AS firma_ad,
       s.sektor_id, s.ad AS sektor_ad,
       COALESCE(e.yetkinlikler, '[]'::json) AS yetkinlikler
  FROM pozisyon  AS p
  JOIN firma     AS f ON f.firma_id     = p.firma_id
  JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
  JOIN sektor    AS s ON s.sektor_id    = f.sektor_id
  LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object('yetkinlik_id', y.yetkinlik_id, 'ad', y.ad, 'onem', py.onem)
                        ORDER BY CASE py.onem WHEN 'zorunlu' THEN 0 ELSE 1 END, y.ad) AS yetkinlikler
          FROM pozisyon_yetkinlik AS py
          JOIN yetkinlik          AS y ON y.yetkinlik_id = py.yetkinlik_id
         WHERE py.pozisyon_id = p.pozisyon_id
       ) AS e ON TRUE
 WHERE p.aktif_mi
   AND k.aktif_mi
   AND ($1::smallint IS NULL OR f.sektor_id     = $1)
   AND ($2::int      IS NULL OR p.firma_id      = $2)
   AND ($3::varchar  IS NULL OR p.calisma_sekli = $3)
   AND ($4::varchar  IS NULL OR p.pozisyon_turu = $4)
   AND ($5::varchar  IS NULL OR p.sehir         = $5)
   AND ($6::smallint IS NULL OR EXISTS (
            SELECT 1
              FROM pozisyon_yetkinlik AS fy
             WHERE fy.pozisyon_id  = p.pozisyon_id
               AND fy.yetkinlik_id = $6
               AND ($7::smallint IS NULL OR fy.min_seviye_id <= $7)))
   AND ($8::text IS NULL
        OR p.baslik ILIKE '%' || $8 || '%' ESCAPE '\'
        OR p.baslik COLLATE "und-x-icu" ILIKE '%' || $8 || '%' ESCAPE '\')
 ORDER BY p.olusturma_tarihi DESC, p.pozisyon_id DESC
 LIMIT $9 OFFSET $10;
```

Sayım sorgusu aynı `FROM … WHERE` bölümünü `LATERAL` olmadan kullanır.

### A.2 Pozisyon detayı (J2)

```sql
-- Başlık
SELECT p.pozisyon_id, p.baslik, p.aciklama, p.pozisyon_turu, p.calisma_sekli, p.sehir, p.olusturma_tarihi,
       f.firma_id, f.ad AS firma_ad, f.sehir AS firma_sehir, f.web_sitesi, f.aciklama AS firma_aciklama,
       s.sektor_id, s.ad AS sektor_ad
  FROM pozisyon  AS p
  JOIN firma     AS f ON f.firma_id     = p.firma_id
  JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
  JOIN sektor    AS s ON s.sektor_id    = f.sektor_id
 WHERE p.pozisyon_id = $1
   AND p.aktif_mi
   AND k.aktif_mi;

-- Beklentiler
SELECT y.yetkinlik_id, y.ad AS yetkinlik, yk.ad AS kategori,
       sv.seviye_id AS min_seviye_id, sv.ad AS min_seviye,
       od.onay_duzeyi_id AS min_onay_duzeyi_id, od.ad AS min_onay_duzeyi,
       py.onem
  FROM pozisyon_yetkinlik AS py
  JOIN yetkinlik          AS y  ON y.yetkinlik_id    = py.yetkinlik_id
  JOIN yetkinlik_kategori AS yk ON yk.kategori_id    = y.kategori_id
  JOIN seviye             AS sv ON sv.seviye_id      = py.min_seviye_id
  JOIN onay_duzeyi        AS od ON od.onay_duzeyi_id = py.min_onay_duzeyi_id
 WHERE py.pozisyon_id = $1
 ORDER BY CASE py.onem WHEN 'zorunlu' THEN 0 ELSE 1 END, y.ad;
```

### A.3 Öğrenci filtresi (J3)

```sql
WITH sayilan AS (                       -- sözlük 3.5: yalnızca sayılan kayıtlar
    SELECT oy.ogrenci_id, oy.yetkinlik_id, oy.seviye_id,
           CASE WHEN oy.firma_durum       = 'onaylandi' THEN 3
                WHEN oy.koordinator_durum = 'onaylandi' THEN 2
                ELSE 1
           END AS onay_duzeyi_id
      FROM ogrenci_yetkinlik AS oy
     WHERE oy.yetkinlik_id = $3::smallint
       AND (    oy.firma_durum = 'onaylandi'
            OR (oy.firma_durum <> 'reddedildi' AND oy.koordinator_durum <> 'reddedildi'))
)
SELECT o.ogrenci_id, o.ogrenci_no, o.ad, o.soyad, o.bolum, o.sinif,
       ko.koordinator_id, ko.ad AS koordinator_ad, ko.soyad AS koordinator_soyad,
       e.yetkinlik_id, e.yetkinlik, e.seviye_id, e.seviye, e.onay_duzeyi_id, e.onay_duzeyi
  FROM ogrenci     AS o
  JOIN kullanici   AS k  ON k.kullanici_id   = o.kullanici_id
  JOIN koordinator AS ko ON ko.koordinator_id = o.koordinator_id
  LEFT JOIN LATERAL (
        SELECT sy.yetkinlik_id, y.ad AS yetkinlik,
               sy.seviye_id, sv.ad AS seviye,
               sy.onay_duzeyi_id, od.ad AS onay_duzeyi
          FROM sayilan     AS sy
          JOIN yetkinlik   AS y  ON y.yetkinlik_id    = sy.yetkinlik_id
          JOIN seviye      AS sv ON sv.seviye_id      = sy.seviye_id
          JOIN onay_duzeyi AS od ON od.onay_duzeyi_id = sy.onay_duzeyi_id
         WHERE sy.ogrenci_id     = o.ogrenci_id
           AND sy.seviye_id      >= COALESCE($4::smallint, 1)
           AND sy.onay_duzeyi_id >= COALESCE($5::smallint, 1)
         ORDER BY sy.seviye_id DESC, sy.onay_duzeyi_id DESC
         LIMIT 1
       ) AS e ON TRUE
 WHERE k.aktif_mi
   AND ($1::smallint IS NULL OR o.koordinator_id = $1)
   AND ($3::smallint IS NULL OR e.yetkinlik_id IS NOT NULL)
   AND ($2::text IS NULL                -- ad/soyad iki collation ile denenir (2.3)
        OR o.ad         ILIKE '%' || $2 || '%' ESCAPE '\'
        OR o.ad         COLLATE "und-x-icu" ILIKE '%' || $2 || '%' ESCAPE '\'
        OR o.soyad      ILIKE '%' || $2 || '%' ESCAPE '\'
        OR o.soyad      COLLATE "und-x-icu" ILIKE '%' || $2 || '%' ESCAPE '\'
        OR o.ogrenci_no ILIKE '%' || $2 || '%' ESCAPE '\')
 ORDER BY o.soyad, o.ad, o.ogrenci_id
 LIMIT $6 OFFSET $7;
```

### A.4 Rapor sorguları

Bölüm 5'teki uçlar `db/queries/` altındaki dosyaları kullanır; SQL metinleri bu belgede tekrar edilmez.
