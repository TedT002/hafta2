# P2-09 — CRUD API Sözleşmesi

| Alan | Değer |
|---|---|
| Belge sürümü | v1.4 |
| Hazırlayan | Geliştirici — Tarık Kılıç |
| Tarih | 28.11.2026 |
| İlgili görev | P2-09 (#9) — Veritabanı erişimi ve temel CRUD geliştir |
| Bağlayıcı kaynaklar | `db/schema.sql` (doğruluk kaynağı), `docs/06-veri-sozlugu.md`, `docs/05-gereksinimler.md`, `docs/03-kullanici-hikayeleri.md` |
| Kapsam dizini | `apps/api/` |

**v1.4 değişiklik notu (#22 PR-3).** KIRICI DEĞİŞİKLİK: korumalı uçlar oturumsuz 401 `KIMLIK_DOGRULANMADI`, rol dışı 403 `YETKISIZ`, kapsam dışı kaynak 404 döner; yetkilendirme kuralları, oturum ve CSRF `docs/api/kimlik-ve-yetki-api.md` ile tanımlıdır. Yalnızca `GET /health`, `POST /oturum/giris`, `POST /oturum/cikis`, `POST /firmalar` ve `POST /ogrenciler` kimliksiz çalışır. Firma uçları: `PATCH`/`DELETE /firmalar/:id` ve `POST /firmalar/:id/aktiflestir` firmaya yalnızca kendi kaydında açıktır (başka firma 404 "Firma bulunamadı"); koordinatör tüm firmalarda yetkilidir. `POST /stajlar` ve `PATCH /stajlar/:id` yalnızca pozisyonun sahibi firmaya, `GET /stajlar` rol kapsamına göre açıktır. Kayıt uçları için hız sınırı vardır (429 `COK_FAZLA_ISTEK`, `Retry-After`).

**v1.3 değişiklik notu.** KIRICI DEĞİŞİKLİK: `kullanici_adi` kuralı daraldı (4.1.3); önceden kabul edilen büyük harfli, özel karakterli, noktayla başlayan/biten veya 3 karakterden kısa adlar artık 422 döner. Mevcut kayıtlar etkilenmez, yalnızca yeni kayıt doğrulanır. Diğer eklemeler geriye dönük uyumludur: görünen metinlerde Cc/Cf/Cs/Zl/Zp/Co reddi, `web_sitesi` userinfo reddi, 55P03 → 409, `lock_timeout` / `LOCK_TIMEOUT_MS`, loopback HOST kuralı, 22021 eşlemesi.

> Bu belge geliştirme için bağlayıcıdır. Burada tanımlanmayan bir davranış tahminle uygulanmaz; eksik görülürse uygulama durdurulup belge güncellenir.
> Çelişki durumunda öncelik sırası: `db/schema.sql` > bu sözleşme > sözlük > gereksinim belgeleri.

---

## 1. Kapsam ve kapsam dışı

### 1.1 Dahil

- Veri erişim katmanı: tek `Pool`, `query<T>()`, `withTransaction(fn)`, graceful shutdown.
- Firma: listeleme, tekil getirme, oluşturma (kullanıcı + firma tek transaction), profil güncelleme, sektör seçimi, pasifleştirme ("silme"), yeniden aktifleştirme.
- Sektör: yalnızca okuma (firma sektör seçimi için gerekli liste).
- Yetkinlik: listeleme (kategori filtresi, ada göre arama), tekil getirme, oluşturma, güncelleme, silme (kullanımda değilse).
- Yetkinlik kategorisi: yalnızca okuma.
- Staj: listeleme (durum / firma / öğrenci filtresi, JOIN ile), tekil getirme, oluşturma (başvuru kabulü + staj kaydı tek transaction), durum ve tarih güncelleme. Silme yoktur.
- Sağlık uç noktası (`GET /api/v1/health`).

### 1.2 Kapsam dışı (ileriki görevler)

| Konu | Not |
|---|---|
| Kimlik doğrulama, oturum, giriş/çıkış, şifre değiştirme (FR-01, FR-03) | Sonradan `docs/api/kimlik-ve-yetki-api.md` ile tanımlandı ve uygulandı. Bu belgedeki uçların hepsi (kayıt hariç) oturum ister. |
| Rol bazlı yetkilendirme | Sonradan uygulandı (bkz. 6.4 ve `docs/api/kimlik-ve-yetki-api.md` 6). İK-20, İK-25, İK-27 aktör kuralları servis SQL'inde zorlanır. |
| Hız sınırı | Kayıt (`POST /firmalar`, `POST /ogrenciler`, ortak kova), giriş ve şifre değiştirme uçlarında bellek içi sınır uygulanır (`kimlik-ve-yetki-api.md` 4.8); diğer uçlarda sınır yoktur. |
| Başvuru uç noktaları (oluşturma, geri çekme, firma ret) | Bu görevde başvuru yalnızca staj oluşturma içinde kabul edilir. Sonradan `docs/api/basvuru-ve-kayit-api.md` ile tanımlandı (öğrenci kaydı da orada). |
| Pozisyon CRUD, pozisyon–yetkinlik beklentileri | Ayrı görev. Firma pasifleştirmesinin pozisyonlara etkisi bu görevde uygulanır (bkz. 4.1.6). |
| Öğrenci, koordinatör CRUD | Ayrı görev. |
| JOIN tabanlı rapor ve çok filtreli sorgular | P2-11 / P2-12. Staj listesindeki filtre ve JOIN bu görevin CRUD gereğidir; rapor uç noktası değildir. |
| Yetkinlik talebi, sektör talebi | Ayrı görev. |
| Sektör ve yetkinlik kategorisi yazma | Ayrı görev (koordinatör yönetimi). |
| Veri bütünlüğü test paketi | P2-13 test sorumlusu. Bu görevin testleri yalnızca geliştirici testleridir. |
| Frontend (`apps/web`) | Sonraki görev. |
| Rate limit | Sonradan uygulandı (`kayit`, giriş ve rapor kovaları; bkz. `docs/api/kimlik-ve-yetki-api.md`). |

---

## 2. Klasör yapısı

Aşağıdaki ağaç birebir uygulanır. Ağaca eklenen iki dosya (`app.ts`, `server.ts`) Supertest ile uygulamanın dinlemeden test edilebilmesi için zorunludur.

```
hafta2/
├── package.json                    workspaces: ["apps/*"]
├── tsconfig.base.json              strict: true
├── eslint.config.mjs
├── .prettierrc.json
├── .env.example                    bkz. 7.2
└── apps/
    └── api/
        ├── package.json
        ├── tsconfig.json           extends ../../tsconfig.base.json (tip denetimi, testler dahil)
        ├── tsconfig.build.json     derleme: src → dist
        ├── vitest.config.ts
        ├── src/
        │   ├── app.ts              Express uygulama fabrikası (listen etmez)
        │   ├── server.ts           listen + graceful shutdown
        │   ├── health.routes.ts    GET /api/v1/health
        │   ├── config/
        │   │   ├── env.ts          zod ile ortam değişkeni doğrulama
        │   │   ├── logger.ts       pino; hassas alan maskeleme (redact)
        │   │   └── zod.ts          zod için Türkçe genel hata mesajları
        │   ├── db/
        │   │   ├── pool.ts         tek Pool, tip ayarları
        │   │   ├── query.ts        query<T>, queryOne<T>, withTransaction
        │   │   └── sql-helpers.ts  escapeLike, whitelist tabanlı buildSetClause
        │   ├── errors/
        │   │   ├── app-error.ts    AppError sınıfı
        │   │   ├── pg-error-map.ts PostgreSQL hatası → AppError eşlemesi
        │   │   └── messages.ts     Türkçe alan, kısıt ve İK mesaj sözlüğü
        │   ├── validation/
        │   │   └── ortak.ts        modüllerin ortak zod yardımcıları (sayfalama, tarih, metin)
        │   ├── middleware/
        │   │   ├── validate.ts     zod gövde/sorgu doğrulama, id parametresi
        │   │   ├── authorize.ts    rol kuralı denetimi (`authorize`)
        │   │   ├── request-id.ts   sunucu tarafında X-Request-Id üretimi
        │   │   ├── error-handler.ts
        │   │   └── not-found.ts
        │   └── modules/
        │       ├── firma/
        │       │   ├── firma.routes.ts
        │       │   ├── firma.service.ts
        │       │   ├── firma.repository.ts
        │       │   ├── firma.schemas.ts
        │       │   └── sektor.routes.ts      GET /api/v1/sektorler (okuma)
        │       ├── yetkinlik/
        │       │   ├── yetkinlik.routes.ts   yetkinlik + kategori okuma uçları
        │       │   ├── yetkinlik.service.ts
        │       │   ├── yetkinlik.repository.ts
        │       │   └── yetkinlik.schemas.ts
        │       └── staj/
        │           ├── staj.routes.ts
        │           ├── staj.service.ts
        │           ├── staj.repository.ts
        │           └── staj.schemas.ts
        └── test/
            ├── setup/
            │   ├── global-setup.ts     test DB şemasını sıfırlar ve db/schema.sql uygular
            │   └── fixtures.ts         test verisi kurucuları (doğrudan SQL, yalnızca test)
            ├── unit/
            │   ├── config/env.test.ts
            │   ├── db/sql-helpers.test.ts
            │   ├── errors/pg-error-map.test.ts
            │   ├── modules/schemas.test.ts
            │   ├── modules/firma.service.test.ts
            │   ├── modules/staj.service.test.ts
            │   └── sql-guard.test.ts   repository dosyalarında ${ yok denetimi
            └── integration/
                ├── health.api.test.ts
                ├── firma.api.test.ts
                ├── yetkinlik.api.test.ts
                └── staj.api.test.ts
```

### 2.1 Katman sorumlulukları

| Katman | Sorumluluk | Yapmaz |
|---|---|---|
| `*.routes.ts` | HTTP: yol, metot, middleware zinciri, durum kodu, yanıt zarfı | SQL, iş kuralı |
| `*.schemas.ts` | zod şemaları, girdi normalizasyonu (trim, boş → null) | veri tabanı erişimi |
| `*.service.ts` | İş kuralları, transaction sınırı (`withTransaction`), `AppError` fırlatma | HTTP nesnelerine dokunmak (`req`, `res`), ham SQL metni |
| `*.repository.ts` | Yalnızca SQL: sabit SQL metinleri, parametreli çağrılar, satır → nesne | iş kuralı, HTTP, hata mesajı üretme |
| `db/` | Pool, bağlantı, transaction ilkeli | iş kuralı |
| `errors/` | Hata sınıfı, PG hatası eşleme, Türkçe mesajlar | iş kuralı |

### 2.2 Repository imzaları (bağlayıcı)

Repository fonksiyonları ilk parametre olarak `db: Queryable` alır. `Queryable = Pool | PoolClient`. Servis, transaction içinde kendi `client`'ını geçirir; transaction dışında `pool` geçirir.

```
// firma.repository.ts
findFirmaById(db, id: number): FirmaRow | null
listFirmalar(db, { limit, offset, aktif?: boolean }): { rows: FirmaRow[]; toplam: number }
insertKullanici(db, { kullanici_adi, eposta, sifre_hash }): { kullanici_id: number }   // rol='firma', aktif_mi=TRUE sabit SQL'de
insertFirma(db, { kullanici_id, ad, sehir, web_sitesi, aciklama }): { firma_id: number }
updateFirmaProfil(db, id, patch: FirmaProfilPatch): boolean                          // SET listesi whitelist'ten
lockFirma(db, id): { firma_id; kullanici_id; aktif_mi } | null                       // FOR UPDATE
setKullaniciAktif(db, kullanici_id, aktif: boolean): void
aktiflestirFirma(db, firma_id): boolean                                               // tek UPDATE (4.1.7); firma yoksa false
pasiflestirPozisyonlar(db, firma_id): number[]                                        // dönen: pozisyon_id'ler
reddetBeklemedeBasvurular(db, firma_id): number                                       // etkilenen satır sayısı
listSektorler(db): SektorRow[]

// yetkinlik.repository.ts
listKategoriler(db): KategoriRow[]
listYetkinlikler(db, { limit, offset, kategori_id?, ara? }): { rows; toplam }
findYetkinlikById(db, id): YetkinlikRow | null
insertYetkinlik(db, { ad, kategori_id, aciklama }): { yetkinlik_id: number }
updateYetkinlik(db, id, patch): boolean
countYetkinlikKullanim(db, id): { pozisyon: number; ogrenci_kaydi: number; talep: number }
deleteYetkinlik(db, id): boolean

// staj.repository.ts
lockBasvuru(db, basvuru_id): { basvuru_id; durum } | null                             // FOR UPDATE
kabulEtBasvuru(db, basvuru_id, karar_aciklama: string | null): void                   // durum='kabul', karar_tarihi=now()
insertStaj(db, { basvuru_id, baslangic_tarihi, bitis_tarihi }): { staj_id: number }
lockStaj(db, staj_id): StajTemel | null                                               // FOR UPDATE
updateStaj(db, staj_id, patch): void
findStajDetay(db, staj_id): StajDetayRow | null
listStajlar(db, { limit, offset, durum?, firma_id?, ogrenci_id? }): { rows; toplam }
```

Servis dönüş tipleri, repository satırlarından ayrı DTO'dur; yanıt gövdesi her zaman DTO'dan üretilir (bkz. 4.0.4).

---

## 3. Veri erişim katmanı

### 3.1 Pool (`db/pool.ts`)

- Tek `pg.Pool` örneği; modül yüklenince oluşturulur, dışa `getPool()` ile değil, DI ile verilir (`createApp({ pool })`). Testler kendi havuzunu verir.
- Bağlantı dizesi: `DATABASE_URL` (test: `TEST_DATABASE_URL`). Kaynağı yalnızca `config/env.ts`'tir.
- Havuz ayarları (sabit, ortam değişkeni değil):

| Ayar | Değer | Gerekçe |
|---|---|---|
| `max` | 10 | Tek instance, PostgreSQL 16 varsayılan bağlantı sınırı içinde kalır |
| `idleTimeoutMillis` | 30000 | Boşta kalan bağlantıyı bırakır |
| `connectionTimeoutMillis` | 5000 | Havuz tükenince sonsuz beklemeyi engeller |
| `statement_timeout` | 10000 ms | Takılan sorgu bağlantıyı kilitlemez |
| `lock_timeout` | 5000 ms (`LOCK_TIMEOUT_MS` ile değiştirilebilir, 100..9999; `statement_timeout` 10000 ms'den küçük olmalı, aksi halde kilit beklemesi 57014 → 500 olurdu) | Satır kilidi bekleyen sorgu havuzu tüketmesin; aşılırsa 55P03 → 409 (5.4) |
| `application_name` | `staj-api` | Sunucu tarafı izleme (`pg_stat_activity`) |

- `pool.on('error')` olayı loglanır; süreç düşürülmez.
- Tip ayarları (modül yüklenirken, bir kez):
  - `DATE` (OID 1082) → düz metin `YYYY-MM-DD` olarak okunur. Varsayılan `Date` nesnesi saat dilimi kayması yaratır.
  - `COUNT(*)` sonuçları SQL'de `::int` ile dönüştürülür (bigint string gelmesin).
  - `TIMESTAMPTZ` → ISO 8601 metni (`toISOString()`) olarak yanıta girer.

### 3.2 Sorgu yardımcıları (`db/query.ts`)

| Fonksiyon | İmza (pseudo) | Davranış |
|---|---|---|
| `query<T>` | `(db: Queryable, text: string, params?: unknown[]) => Promise<T[]>` | Parametreli çalıştırır. `text` her zaman sabit bir SQL metnidir. |
| `queryOne<T>` | `(db, text, params?) => Promise<T \| null>` | En fazla bir satır bekler; birden fazlaysa iç hata. |
| `withTransaction` | `<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>) => Promise<T>` | Bağlantı alır; `BEGIN` → `fn` → `COMMIT`; hata olursa `ROLLBACK`; her durumda `client.release()`. |

Kurallar:

- `withTransaction` `COMMIT` hatasını da yakalar ve eşler. Çünkü İK-22 ertelenmiş (DEFERRABLE INITIALLY DEFERRED) trigger'ı hatayı COMMIT anında üretir.
- `ROLLBACK` hatası ana hatayı maskelemez; ROLLBACK hatası loglanır, özgün hata yukarı taşınır.
- 40001 (serileştirme) ve 40P01 (deadlock) hatalarında `withTransaction` işlemi **en fazla bir kez** yeniden dener. Yeniden deneme sonrası hâlâ aynı hata varsa `ESZAMANLI_ISLEM` (409) döner.
- Sorgu parametreleri ve SQL metni log'a yazılmaz (parolalar ve kişisel veri sızmasın). Log'a yalnızca SQLSTATE, constraint adı, tablo adı ve süre yazılır.

### 3.3 Dinamik SQL kuralları

- Kullanıcı girdisi SQL metnine **asla** birleştirilmez. Tüm değerler `$1..$n` ile gider.
- Dinamik `SET` (PATCH) ve dinamik `WHERE` parçaları, yalnızca `sql-helpers.ts` içindeki sabit eşleme tablolarından (whitelist) üretilir. Örnek: `{ ad: 'ad', sehir: 'sehir', ... }` eşlemesinde yalnızca anahtar olan alanlar SET'e girer; sütun adı kullanıcıdan alınmaz.
- Sıralama (`ORDER BY`) sabittir (her liste için tek sabit sıra). Kullanıcıdan sıralama parametresi alınmaz; bu görevde gerekmez.
- Repository dosyalarında (`*.repository.ts`) SQL metni içinde `${` ifadesi **bulunmaz**. Bu kural `test/unit/sql-guard.test.ts` ile denetlenir.
- Arama (`ara`) için `escapeLike(s)` kullanılır: `\`, `%`, `_` karakterleri `\` ile kaçırılır, SQL'de `ILIKE '%' || $n || '%' ESCAPE '\'` kullanılır. Böylece `%` girildiğinde joker olarak değil, düz karakter olarak aranır.

### 3.4 Graceful shutdown (`server.ts`)

1. `SIGINT` veya `SIGTERM` alındığında yeni bağlantı kabul edilmez (`server.close()`).
2. Devam eden istekler en fazla 10 saniye beklenir.
3. `pool.end()` çağrılır; süreç kodu 0 ile çıkar.
4. 10 saniye içinde tamamlanmazsa zorla çıkılır (kod 1) ve bu durum loglanır.
5. Kapatma sürerken ikinci bir `SIGINT`/`SIGTERM` gelirse beklenmeden hemen çıkılır (SIGINT için 130, SIGTERM için 143).
6. Başlangıçta `SELECT 1` ile veri tabanı kontrolü yapılır; başarısızsa süreç kod 1 ile çıkar ve log'a yalnızca "Veri tabanına bağlanılamadı" yazılır (bağlantı dizesi yazılmaz).

---

## 4. Uç noktalar

### 4.0 Genel kurallar

#### 4.0.1 Yol ve biçim

- Taban yol: `/api/v1`. Gövde ve yanıt: `application/json; charset=utf-8`.
- Kimlik (`:id`) pozitif tam sayıdır. Biçim hatası (`abc`, `0`, `-1`, `1.5`) → 400 `GECERSIZ_ISTEK`. Biçim geçerli ama tip aralığı dışında (ör. SMALLINT için `40000`) → 404 `KAYIT_BULUNAMADI`.
- Tip aralıkları: `INTEGER` 1..2147483647 (firma, staj, başvuru, öğrenci); `SMALLINT` 1..32767 (yetkinlik, kategori, sektör).
- Tarih alanları: `YYYY-MM-DD`, takvimde geçerli olmalı (`2026-02-30` reddedilir). Yanıtta aynı biçim.
- Zaman alanları (`*_tarihi` TIMESTAMPTZ): ISO 8601 metni.
- Metin alanları trim edilir. Trim sonrası boş olan zorunlu alan reddedilir. Boş olan opsiyonel metin alanı `null` olarak kaydedilir.
- **Ad normalleştirme (firma adı, yetkinlik adı; `adMetni`, #22).** Benzersiz olması gereken adlar kaydedilmeden önce kanonik biçime indirilir: (1) `NFKC` normalleştirme (tam genişlikli, ligatür, uyumluluk karakterleri); (2) tüm boşluk türleri (NBSP, ince/ideografik boşluk vb.) tek `U+0020` olur; (3) uçlar kırpılır. Önce ham değerde görünmez/biçim (Cf: ör. U+200B–U+200F, U+202A–U+202E, U+2066–U+2069, U+FEFF), `Default_Ignorable_Code_Point` (ör. U+034F, U+FE00–U+FE0F, U+3164), U+2800 (Braille boş desen), kontrol (Cc), Zl/Zp, Co ve Cs karakterleri aranır (bu yasak desen tüm görünen metin alanlarına uygulanır); bulunursa 422 `DOGRULAMA_HATASI` ("Geçersiz karakter içeriyor") döner, sessizce silinmez. Uzunluk sınırı normalleştirilmiş değere uygulanır. Saklanan değer normalleştirilmiş olduğundan `uq_firma_ad` / `uq_yetkinlik_ad` çakışması normalleştirilmiş değer üzerinden yakalanır (409). **Bilinen sınırlamalar:** (a) `UNIQUE` büyük/küçük harfe duyarlıdır; "ACME A.Ş." ile "Acme A.Ş." ayrı kayıt olabilir. (b) Normalleştirme yalnızca yeni yazımlara uygulanır; eski satırlar normalleştirilmemiş olabilir (şema/veri göçü bu turun kapsamı dışındadır). (c) Homoglif (Kiril `а` ile Latin `a` gibi görsel benzerler) tespit EDİLMEZ; NFKC bunları birleştirmez.
- Gövdede tanımsız (bilinmeyen) alan → 422; alan adı `alanlar` içinde "Bu alan kabul edilmez" mesajıyla döner. Bu, `sifre_hash`, `rol`, `aktif_mi` gibi alanların toplu atama (mass assignment) ile yazılmasını engeller.
- `PATCH` en az bir alan içermelidir; boş gövde → 422, `alanlar._genel` = "En az bir alan gönderilmelidir".
- `PATCH`'te gönderilmeyen alan değişmez. `null` yalnızca tabloda "nullable" olarak işaretli alanlarda kabul edilir.

#### 4.0.2 Liste zarfı ve sayfalama

Sayfalanan listeler:

```json
{
  "veri": [ ... ],
  "sayfalama": { "limit": 20, "offset": 0, "toplam": 137 }
}
```

| Parametre | Tip | Kural | Varsayılan |
|---|---|---|---|
| `limit` | tam sayı | 1..100 | 20 |
| `offset` | tam sayı | 0..2147483647 | 0 |

`toplam`, filtrelerle eşleşen toplam satır sayısıdır (ayrı `COUNT` sorgusu). Sayfalanmayan sözlük listeleri (`/sektorler`, `/yetkinlik-kategorileri`) `{ "veri": [...] }` döner.

#### 4.0.3 Durum kodu politikası

| Kod | Ne zaman |
|---|---|
| 200 | Okuma; güncelleme (PATCH); pasifleştirme/aktifleştirme (gövdeli yanıt) |
| 201 | Oluşturma. `Location` başlığı yeni kaynağın yolunu içerir |
| 204 | Fiziksel silme (yetkinlik). Gövde yoktur |
| 400 | Biçim hatası: bozuk JSON, JSON olmayan gövde, geçersiz `:id` |
| 404 | Yolda belirtilen kayıt yok; tanımsız yol (`YOL_BULUNAMADI`) |
| 405 | Kaynakta tanımlı olmayan metot (`YONTEM_DESTEKLENMIYOR`), `Allow` başlığı ile |
| 409 | Benzersizlik çakışması (`BENZERSIZ_CAKISMA`); kullanımda olan kaydın silinmesi (`KULLANIMDA`); durum çakışması (`DURUM_CAKISMASI`); eşzamanlılık (`ESZAMANLI_ISLEM`) |
| 413 | Gövde 100 KB üstü (`ICERIK_COK_BUYUK`) |
| 422 | Alan doğrulaması (`DOGRULAMA_HATASI`); gövdedeki referansın bulunmaması; iş kuralı ihlali (`IS_KURALI_IHLALI`) |
| 500 | Beklenmeyen hata (`SUNUCU_HATASI`) |
| 503 | Veri tabanına erişilemiyor (`VERITABANI_ERISILEMIYOR`) |

401 `KIMLIK_DOGRULANMADI` (oturumsuz), 403 `YETKISIZ` (rol dışı), 403 `SIFRE_DEGISTIRILMELI` ve 403 `CSRF_GECERSIZ` kullanılır; ayrıntılar `docs/api/kimlik-ve-yetki-api.md` 7. Kapsam dışı kaynak 404'tür (varlık sızdırılmaz).

#### 4.0.4 Yanıt gizliliği (zorunlu)

- Hiçbir yanıtta `sifre`, `sifre_hash` alanı bulunmaz.
- Firma yanıtlarında `kullanici_adi` ve `eposta` bulunmaz (kişisel veri minimizasyonu, NFR-09). `kullanici_id` (iç hesap kimliği) yalnızca **firmanın kendi hesabıyla** yapılan isteklerin yanıtında döner: kayıt (`POST /firmalar` 201), firmanın kendi `GET /firmalar/{id}` yanıtı ve kendi `PATCH` yanıtı. Koordinatör ve diğer roller için detayda, tüm liste yanıtlarında ve pasifleştirme/aktifleştirme yanıtlarında alan yer almaz (anahtar hiç bulunmaz); numaralandırma/IDOR yüzeyi bu yolla daraltılır (#22). Karar `kullanici_id`'nin aktördeki `kullanici_id` ile eşleşmesine bakılarak verilir. `FirmaDTO`'da alan bu yüzden opsiyoneldir. Aynı firmanın kayıt yanıtı ile kendi detay yanıtı birebir aynıdır.
- Yanıt yalnızca bu sözleşmede listelenen alanları içerir. Ham satır (`SELECT *`) döndürülmez.

#### 4.0.5 Ortak yanıt nesneleri

**Firma (FirmaDTO)**

```json
{
  "firma_id": 1,
  "ad": "Örnek Yazılım A.Ş.",
  "sehir": "Ankara",
  "web_sitesi": "https://ornek.example",
  "aciklama": null,
  "sektor_id": 3,
  "sektor_ad": "Yazılım",
  "aktif_mi": true
}
```

`sektor_id` ve `sektor_ad` sektörü seçilmemişse `null`dır (İK-39: bu durumda pozisyon açılamaz).

**Yetkinlik (YetkinlikDTO)**

```json
{ "yetkinlik_id": 12, "kategori_id": 2, "kategori_ad": "Veri Tabanı", "ad": "PostgreSQL", "aciklama": null }
```

**Staj (StajDTO)**

```json
{
  "staj_id": 5,
  "durum": "planlandi",
  "baslangic_tarihi": "2027-02-01",
  "bitis_tarihi": null,
  "basvuru": { "basvuru_id": 9, "karar_tarihi": "2026-11-28T07:15:00.000Z" },
  "ogrenci": { "ogrenci_id": 4, "ad": "Elif", "soyad": "Yılmaz", "ogrenci_no": "2021001" },
  "pozisyon": { "pozisyon_id": 2, "baslik": "Backend Stajyeri" },
  "firma": { "firma_id": 1, "ad": "Örnek Yazılım A.Ş." }
}
```

`ogrenci`, `pozisyon`, `firma` bilgileri başvuru zinciri üzerinden JOIN ile okunur (3NF; `staj` tablosunda tekrar tutulmaz).

**Hata (HataDTO)**

```json
{
  "hata": {
    "kod": "DOGRULAMA_HATASI",
    "mesaj": "Girilen bilgilerde hata var.",
    "alanlar": { "eposta": "Geçerli bir e-posta adresi girin" }
  }
}
```

`alanlar` her hata yanıtında bulunur; alan dışı hatalarda boş nesne `{}`dır.

---

### 4.1 Firma

Gereksinim eşlemesi: FR-04 (firma kaydı), FR-17 (profil ve sektör). Silme davranışı: NFR-06, İK-35, İK-48, İK-49.

#### 4.1.1 `GET /api/v1/firmalar`

- Sorgu: `limit`, `offset` (4.0.2), `aktif` (opsiyonel; `true` | `false`; diğer değerler 422).
- Sıralama: `ad ASC, firma_id ASC`.
- Yanıt 200: `{ veri: FirmaDTO[], sayfalama }`.
- `aktif` filtresi `kullanici.aktif_mi` üzerinden uygulanır.
- Hatalar: 422 (sorgu doğrulama).

#### 4.1.2 `GET /api/v1/firmalar/:id`

- Yanıt 200: `FirmaDTO`. Pasif firma da döner (`aktif_mi: false`).
- Hatalar: 400 (id biçimi), 404 (`KAYIT_BULUNAMADI`, mesaj "Firma bulunamadı").

#### 4.1.3 `POST /api/v1/firmalar` — firma kaydı

İK-30 ve İK-39 uyarınca: `kullanici` ve `firma` **tek transaction**da oluşur. Sektör kayıtta istenmez.

Gövde (zod, `.strict()`):

| Alan | Tip | Zorunlu | Kural | Veri tabanı karşılığı |
|---|---|---|---|---|
| `kullanici_adi` | string | evet | trim sonrası `^[a-z0-9](?:[a-z0-9_-]\|\.(?!\.)){1,48}[a-z0-9]$` (3–50 karakter): küçük harf, rakam, `.`, `_`, `-`; ilk ve son karakter harf/rakam; ardışık nokta yok. Büyük harf sessizce küçültülmez (422). Karakter hatası: "Kullanıcı adı küçük harf veya rakamla başlayıp bitmeli; yalnızca küçük harf (a-z), rakam, nokta, alt çizgi ve tire içerebilir; ardışık nokta kullanılamaz"; uzunluk hatası: "En az 3 karakter olmalıdır" / "En fazla 50 karakter olabilir" | `kullanici.kullanici_adi` VARCHAR(50); `uq_kullanici_kullanici_adi` (büyük/küçük harf duyarsız) |
| `eposta` | string | evet | e-posta biçimi, 1–255 karakter | `kullanici.eposta` VARCHAR(255); `uq_kullanici_eposta` |
| `sifre` | string | evet | en az 8 karakter; UTF-8 olarak en fazla 72 bayt (bcrypt sınırı) | yalnızca hash saklanır: `kullanici.sifre_hash` VARCHAR(255) |
| `ad` | string | evet | NFKC + boşluk indirgeme + trim sonrası 1–150 karakter (bkz. 4.0.1 ad normalleştirme) | `firma.ad` VARCHAR(150); `uq_firma_ad` |
| `sehir` | string \| null | hayır | trim sonrası 1–50; boşsa `null` | `firma.sehir` VARCHAR(50) |
| `web_sitesi` | string \| null | hayır | `http://` veya `https://` ile başlayan geçerli URL, en fazla 255; boşsa `null`. URL içinde kullanıcı adı/parola (userinfo, ör. `https://k:p@site`) reddedilir: "Web adresi kullanıcı adı veya parola içeremez" | `firma.web_sitesi` VARCHAR(255) |
| `aciklama` | string \| null | hayır | en fazla 5000 karakter (şemada sınır yok; uygulama sınırı) | `firma.aciklama` TEXT |

Görünen metin alanları (`ad`, `sehir`, `aciklama`; yetkinlik `ad`/`aciklama`; staj `karar_aciklama`; `web_sitesi`; `ara`) kontrol (Unicode Cc) ve biçim (Cf: yön değiştirme, sıfır genişlikli, BOM, yumuşak tire), eşlenmemiş surrogate (Cs), satır/paragraf ayırıcı (Zl, Zp: U+2028/2029) ve özel kullanım (Co) karakterlerini içeremez (atanmamış Cn bilerek denetlenmez: Unicode sürümüne bağlı yeni emojiler reddedilmesin); 422 "Geçersiz karakter içeriyor". Çok satırlı alanlarda (`aciklama`, `karar_aciklama`) yalnızca `\n`, `\r`, `\t` serbesttir. Not: Cf sınıfı ZWJ'yi de kapsadığından ZWJ ile birleşen emoji dizileri reddedilir. Kullanıcı adı kuralı `docs/06-veri-sozlugu.md` ile çelişmez (sözlük yalnızca VARCHAR(50) ve büyük/küçük harf duyarsız benzersizlik der).

Servis akışı:

1. zod doğrulaması.
2. Parola hash'i (`bcrypt`, maliyet `BCRYPT_ROUNDS`). **Transaction dışında** hesaplanır; bağlantı bu sırada tutulmaz.
3. `withTransaction`:
   a. `insertKullanici` (`rol = 'firma'`, `aktif_mi = TRUE`, `sifre_degistirilmeli = FALSE`).
   b. `insertFirma` (`sektor_id` verilmez → NULL).
4. Transaction sonrası `findFirmaById` ile yanıt DTO'su okunur.

Yanıt 201: `FirmaDTO`, `Location: /api/v1/firmalar/{firma_id}`.

Durum kodları ve hatalar:

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 422 | `DOGRULAMA_HATASI` | Alan bazlı zod mesajları; bilinmeyen alan (ör. `sektor_id`, `rol`) "Bu alan kabul edilmez" |
| 409 | `BENZERSIZ_CAKISMA` | `uq_kullanici_kullanici_adi` → `kullanici_adi`: "Bu kullanıcı adı zaten kullanılıyor" |
| 409 | `BENZERSIZ_CAKISMA` | `uq_kullanici_eposta` → `eposta`: "Bu e-posta adresi zaten kayıtlı" |
| 409 | `BENZERSIZ_CAKISMA` | `uq_firma_ad` → `ad`: "Bu firma adı zaten kayıtlı" |
| 413 | `ICERIK_COK_BUYUK` | Gövde 100 KB üstü |

Transaction atomikliği: `insertFirma` başarısız olursa (ör. `uq_firma_ad`) `kullanici` satırı da geri alınır. Bu, test ile doğrulanır (AK-02).

#### 4.1.4 `PATCH /api/v1/firmalar/:id` — profil güncelleme

Güncellenebilir alanlar: `ad`, `sehir`, `web_sitesi`, `aciklama`, `sektor_id`. `kullanici_adi`, `eposta`, `sifre` bu uçtan değiştirilmez (şifre değişimi FR-03 kapsamında ayrı görevdir).

| Alan | Tip | Kural |
|---|---|---|
| `ad` | string | 1–150; `null` kabul edilmez |
| `sehir` | string \| null | 1–50; boş → `null` |
| `web_sitesi` | string \| null | 4.1.3 ile aynı kural |
| `aciklama` | string \| null | 4.1.3 ile aynı kural |
| `sektor_id` | integer | 1..32767; `null` **kabul edilmez** (bkz. 4.1.4 notu) |

Notlar:

- Sektör kaldırma (`null`) bu API'de yoktur. Gerekçe: İK-39 ters yön kuralı (`trg_firma_ik39_sektor_kaldirma`) aktif pozisyonu olan firmada sektörün kaldırılmasını engeller; sözleşmede sektörün kaldırılması bir kullanım senaryosu değildir. `null` gönderilirse 422 `sektor_id`: "Sektör kaldırılamaz; listeden bir sektör seçin".
- Pasif firmanın profili güncellenebilir.
- Sektör seçimi: `sektor_id` yoksa veri tabanındaki FK 23503 → 422 `sektor_id`: "Seçilen sektör bulunamadı".

Servis akışı: tek `UPDATE` ifadesi (whitelist SET) → `findFirmaById`. Transaction gerekmez.

Durum kodları: 200 (`FirmaDTO`), 400 (id), 404 (firma yok), 409 (`uq_firma_ad`: "Bu firma adı zaten kayıtlı"), 422 (doğrulama, FK sektör, boş gövde).

#### 4.1.5 `GET /api/v1/sektorler` — sektör listesi (okuma)

- Sayfalanmaz. Sıralama `ad ASC`.
- Yanıt 200: `{ "veri": [ { "sektor_id": 3, "ad": "Yazılım", "aciklama": null } ] }`.
- Kapsam notu: sektör yönetimi bu görevde yoktur; yalnızca firma sektör seçimini besleyen okuma ucu eklenmiştir.

#### 4.1.6 `DELETE /api/v1/firmalar/:id` — pasifleştirme ("silme")

Firma fiziksel olarak silinmez (NFR-06). Bu uç nokta pasifleştirir. Tümü **tek transaction**:

1. `lockFirma` (`FOR UPDATE`). Firma yoksa 404.
2. Firmanın hesabı zaten pasifse işlem yapılmaz; 200 döner ve `etkilenen` değerleri 0'dır (idempotent).
3. `setKullaniciAktif(kullanici_id, false)` (İK-35).
4. `pasiflestirPozisyonlar(firma_id)`: firmanın aktif pozisyonları `aktif_mi = FALSE` yapılır (İK-49, İK-48). Dönen pozisyon sayısı `pozisyon_pasiflesen`.
5. `reddetBeklemedeBasvurular(firma_id)`: firmanın **tüm** pozisyonlarındaki `beklemede` başvurular `ret` olur; `karar_tarihi = now()`, `karar_aciklama = 'Pozisyon kapatıldı'` (İK-48). Dönen sayı `basvuru_reddedilen`.
   - Kapsam notu: Adım 5 yalnızca adım 4'te pasifleşenleri değil, firmanın tüm `beklemede` başvurularını kapsar. Önceden pasif olan pozisyonlarda `beklemede` başvuru kalmaması beklenir (İK-18 ve İK-48); bu sorgu bu varsayıma dayanmadan tutarlılığı sağlar.
6. Commit. Yanıt `FirmaDTO` ve `etkilenen` ile döner.

Yanıt 200:

```json
{
  "firma": { "...FirmaDTO, aktif_mi": false },
  "etkilenen": { "pozisyon_pasiflesen": 2, "basvuru_reddedilen": 5 }
}
```

Hatalar: 400 (id), 404 (firma yok).

Eşzamanlı staj kabulü (bilinçli karar, #24): `POST /stajlar` başvuruyu `FOR UPDATE` kilitler; pasifleştirmenin `beklemede` başvuruları reddeden UPDATE'i o satırda bekler. Önce kabul commit olursa satır `kabul` olduğu için atlanır ("önce kabul, sonra pasifleştirme"; İK-48/49 yalnızca `beklemede` başvuruları etkiler, kabul edilen staj pasif firmada kalabilir). Önce pasifleştirme commit olursa başvuru `ret` olur ve kabul 409 `DURUM_CAKISMASI` alır. Kabul, pozisyon/firma aktifliğini ayrıca denetlemez. Her iki sıra testle doğrulanır.

Kapsam notu: Pozisyon tablosuna dokunan SQL (firma pasifleştirme), pozisyon repository'si ayrılmadığı için `firma.repository.ts` içinde yer alır ve yorumla belgelenir.

#### 4.1.7 `POST /api/v1/firmalar/:id/aktiflestir` — yeniden aktifleştirme

- Gövde yok.
- Tek `UPDATE kullanici ... WHERE kullanici_id = (SELECT kullanici_id FROM firma WHERE firma_id = $1) RETURNING` → `aktif_mi = TRUE`. Önceden SELECT yapılmaz; satır dönmezse 404. Idempotent.
- **Pozisyonlar otomatik açılmaz** (İK-49). Firma, pozisyonlarını kendisi yeniden açar.
- Yanıt 200: `FirmaDTO` (`aktif_mi: true`).
- Hatalar: 400 (id), 404 (firma yok).

---

### 4.2 Yetkinlik ve kategori

Gereksinim eşlemesi: FR-14 (yetkinlik CRUD, koordinatör yönetimi; bu görevde yalnızca veri erişimi). İK-02, İK-15.

#### 4.2.1 `GET /api/v1/yetkinlik-kategorileri`

- Sayfalanmaz. Sıralama `ad ASC`. Yanıt 200: `{ "veri": [ { "kategori_id": 2, "ad": "Veri Tabanı" } ] }`.
- Yazma uçları bu görevde yoktur (kapsam dışı).

#### 4.2.2 `GET /api/v1/yetkinlikler`

- Sorgu:

| Parametre | Tip | Kural |
|---|---|---|
| `limit`, `offset` | — | 4.0.2 |
| `kategori_id` | integer | 1..32767 (opsiyonel); eşleşen kategori yoksa boş liste döner |
| `ara` | string | trim sonrası 1–100 karakter (opsiyonel); `ad` üzerinde büyük/küçük harf duyarsız alt dize araması, `escapeLike` ile |

- Sıralama: `ad ASC, yetkinlik_id ASC`.
- Yanıt 200: `{ veri: YetkinlikDTO[], sayfalama }`.
- Hatalar: 422 (sorgu doğrulama).

#### 4.2.3 `GET /api/v1/yetkinlikler/:id`

- Yanıt 200: `YetkinlikDTO`. Hatalar: 400, 404 ("Yetkinlik bulunamadı").

#### 4.2.4 `POST /api/v1/yetkinlikler`

| Alan | Tip | Zorunlu | Kural | Veri tabanı karşılığı |
|---|---|---|---|---|
| `ad` | string | evet | NFKC + boşluk indirgeme + trim sonrası 1–100 (bkz. 4.0.1 ad normalleştirme) | `yetkinlik.ad` VARCHAR(100); `uq_yetkinlik_ad` |
| `kategori_id` | integer | evet | 1..32767 | `yetkinlik.kategori_id` SMALLINT, FK `fk_yetkinlik_kategori` |
| `aciklama` | string \| null | hayır | en fazla 5000; boşsa `null` | `yetkinlik.aciklama` TEXT |

- Benzersizlik: şemadaki `uq_yetkinlik_ad` büyük/küçük harfe duyarlıdır; bu görev şemayı değiştirmez, aynı şekilde uygular (bkz. 10, madde 2).
- Yanıt 201: `YetkinlikDTO`, `Location` başlığı ile.
- Hatalar:

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 409 | `BENZERSIZ_CAKISMA` | `ad`: "Bu yetkinlik zaten mevcut" |
| 422 | `DOGRULAMA_HATASI` | `kategori_id`: "Seçilen kategori bulunamadı" (FK 23503, ekleme) |
| 422 | `DOGRULAMA_HATASI` | Alan doğrulaması |

#### 4.2.5 `PATCH /api/v1/yetkinlikler/:id`

- Güncellenebilir: `ad`, `kategori_id`, `aciklama` (4.2.4 kuralları, tümü opsiyonel, en az bir alan).
- Yanıt 200: `YetkinlikDTO`.
- Hatalar: 400, 404, 409 (`uq_yetkinlik_ad`), 422 (doğrulama; FK kategori: "Seçilen kategori bulunamadı").
- Not: Kullanımdaki bir yetkinliğin adı değiştirilebilir (kimliği değişmez). Kategori değişikliği de kullanımdan bağımsızdır.

#### 4.2.6 `DELETE /api/v1/yetkinlikler/:id`

Akış:

1. `countYetkinlikKullanim(id)`. Herhangi bir sayı > 0 ise **silmeden** 409 döner:
   - `KULLANIMDA`, mesaj: "Bu yetkinlik kullanımda olduğu için silinemez (pozisyon: {p}, öğrenci kaydı: {o}, talep: {t})." Sıfır olan sayılar parantezde gösterilmez.
   - Gerekçe: AC-11.3 kullanım bilgisinin gösterilmesini ister.
2. `deleteYetkinlik(id)`. 0 satır etkilenirse 404.
3. Yarış koşulu güvenlik ağı: Kontrol ile silme arasında başka bir transaction kullanım oluşturursa FK RESTRICT hatası 23503 gelir. Bu, 409 `KULLANIMDA` olarak eşlenir (mesaj: "Bu yetkinlik kullanımda olduğu için silinemez.").

Yanıt: 204 (gövdesiz). Hatalar: 400, 404, 409 (`KULLANIMDA`).

---

### 4.3 Staj

Gereksinim eşlemesi: FR-21 (başvuru kabulü ve staj oluşturma), FR-22 (staj durumu ve tarihleri). İK-22, İK-23, İK-24, İK-25, İK-26.

Silme yoktur. Geçmiş korunur (FR-22, `staj.durum` açıklaması). Sonlandırma `durum = 'iptal'` ile yapılır. `DELETE /api/v1/stajlar/:id` tanımlı değildir ve 405 döner (bkz. 4.3.5).

#### 4.3.1 `GET /api/v1/stajlar`

- Sorgu:

| Parametre | Tip | Kural |
|---|---|---|
| `limit`, `offset` | — | 4.0.2 |
| `durum` | enum | `planlandi` \| `devam_ediyor` \| `tamamlandi` \| `iptal` (opsiyonel) |
| `firma_id` | integer | pozitif, INTEGER aralığında (opsiyonel) |
| `ogrenci_id` | integer | pozitif, INTEGER aralığında (opsiyonel) |

- Filtreler birlikte uygulanır (AND).
- Sıralama: `staj_id DESC` (en yeni önce).
- Yanıt 200: `{ veri: StajDTO[], sayfalama }`.
- Hatalar: 422 (sorgu doğrulama).

#### 4.3.2 `GET /api/v1/stajlar/:id`

- Yanıt 200: `StajDTO`. Hatalar: 400, 404 ("Staj bulunamadı").

#### 4.3.3 `POST /api/v1/stajlar` — başvuru kabulü ve staj oluşturma

Bu uç nokta FR-21'in "kabul" işlemidir: başvuruyu `kabul` yapar ve staj kaydını aynı transaction'da oluşturur (İK-22, İK-23). Öğrenci veya koordinatör doğrudan staj oluşturamaz (`FIRMA_SAHIBI`); başka firmanın başvurusu var olmayan başvuruyla aynı 422 yanıtını alır (varlık sızdırılmaz), bkz. 6.4.

Gövde (zod, `.strict()`):

| Alan | Tip | Zorunlu | Kural | Veri tabanı karşılığı |
|---|---|---|---|---|
| `basvuru_id` | integer | evet | 1..2147483647 | `staj.basvuru_id` UNIQUE, FK `fk_staj_basvuru` |
| `baslangic_tarihi` | date | evet | `YYYY-MM-DD` | `staj.baslangic_tarihi` DATE NN |
| `bitis_tarihi` | date \| null | hayır | `YYYY-MM-DD`; verilmişse `baslangic_tarihi`'nden küçük olamaz | `staj.bitis_tarihi` DATE, `ck_staj_bitis_tarihi` |
| `karar_aciklama` | string \| null | hayır | en fazla 2000; boşsa `null` | `basvuru.karar_aciklama` TEXT (firma notu) |

Servis akışı (tek transaction):

1. `lockBasvuru(basvuru_id)` (`FOR UPDATE`). Bulunamazsa 422 `basvuru_id`: "Seçilen başvuru bulunamadı" (gövdeki referans olduğu için 404 değil).
2. `durum !== 'beklemede'` ise 409 `DURUM_CAKISMASI`: "Yalnızca beklemedeki başvuru kabul edilebilir (başvurunun durumu: {durum})."
3. `kabulEtBasvuru(basvuru_id, karar_aciklama)`: `durum = 'kabul'`, `karar_tarihi = now()`.
4. `insertStaj(...)`: `durum` veritabanı varsayılanı `planlandi`.
5. `findStajDetay(staj_id)` ile yanıt okunur.
6. Commit. İK-22 ertelenmiş kontrolü bu anda çalışır; staj mevcut olduğu için geçer.

Sıralama zorunludur: `basvuru` güncellemesi `staj` ekleme öncesinde yapılır, çünkü `fn_ik23_staj_basvuru_kontrol` başvurunun `kabul` olmasını ister.

Yanıt 201: `StajDTO`, `Location: /api/v1/stajlar/{staj_id}`.

Hatalar:

| Durum | Kod | Alan / mesaj |
|---|---|---|
| 422 | `DOGRULAMA_HATASI` | Alan doğrulaması; `bitis_tarihi`: "Bitiş tarihi başlangıç tarihinden önce olamaz" |
| 422 | `DOGRULAMA_HATASI` | `basvuru_id`: "Seçilen başvuru bulunamadı" |
| 409 | `DURUM_CAKISMASI` | Başvuru beklemede değil (kabul/ret/geri_cekildi/kapandi) |
| 409 | `BENZERSIZ_CAKISMA` | `uq_staj_basvuru` → `basvuru_id`: "Bu başvuru için zaten bir staj kaydı var" (yarış koşulu güvenlik ağı) |
| 413 | `ICERIK_COK_BUYUK` | Gövde 100 KB üstü |

#### 4.3.4 `PATCH /api/v1/stajlar/:id` — durum ve tarih güncelleme

Güncellenebilir: `baslangic_tarihi`, `bitis_tarihi`, `durum`. `basvuru_id` değiştirilemez. Gövde en az bir alan içermelidir.

| Alan | Tip | Kural |
|---|---|---|
| `baslangic_tarihi` | date | `YYYY-MM-DD`; `null` kabul edilmez |
| `bitis_tarihi` | date \| null | `YYYY-MM-DD` veya `null` (temizleme) |
| `durum` | enum | `planlandi` \| `devam_ediyor` \| `tamamlandi` \| `iptal` |

Durum geçiş kuralları (bağlayıcı; şemada yoktur, sözlük Bölüm 2.14 ve `staj.durum` açıklamasından türetilmiştir):

| Mevcut durum | İzin verilen yeni durumlar |
|---|---|
| `planlandi` | `devam_ediyor`, `iptal` |
| `devam_ediyor` | `tamamlandi`, `iptal` |
| `tamamlandi` | yok (sonlanmış) |
| `iptal` | yok (sonlanmış) |

Servis akışı (tek transaction):

1. `lockStaj(id)` (`FOR UPDATE`). Yoksa 404.
2. Mevcut durum `tamamlandi` veya `iptal` ise 409 `DURUM_CAKISMASI`: "Sonlanmış staj güncellenemez."
3. `durum` gönderilmiş ve mevcut durumdan farklıysa geçiş tablosu kontrol edilir. İzinsizse 409 `DURUM_CAKISMASI`: "Geçersiz durum geçişi: {eski} → {yeni}." Aynı durum gönderilmesi no-op kabul edilir.
4. Birleştirilmiş değerler hesaplanır: gönderilmeyen alan mevcut değerden alınır.
   - `bitis_tarihi` dolu ve `< baslangic_tarihi` ise 422 `bitis_tarihi`: "Bitiş tarihi başlangıç tarihinden önce olamaz" (AC-18.3).
   - Birleştirilmiş `durum = 'tamamlandi'` ve `bitis_tarihi` boşsa 422 `bitis_tarihi`: "Tamamlanan staj için bitiş tarihi zorunludur" (AC-18.2).
5. `updateStaj(id, patch)`. Sonuç `findStajDetay` ile okunur.

Yan etki (İK-51, İK-52): `durum` `tamamlandi` veya `iptal` olduğunda ilgili başvuru aynı işlemde `kabul` → `kapandi` olur (veri tabanı trigger'ı, API ek sorgu atmaz); sonlanmış staj başka duruma geçemez. Adım 2'deki 409 kontrolü bu kuralın önünde servis düzeyinde bir güvenlik katmanıdır; trigger'a ulaşan ihlal 5.5'e göre 422 döner.

Yanıt 200: `StajDTO`. Hatalar: 400, 404, 409 (`DURUM_CAKISMASI`), 422.

Yetki: yalnızca pozisyonun sahibi firma stajı güncelleyebilir (İK-25, AC-18.4); başka firma 404 "Staj bulunamadı" alır ve durum (409) sızmaz.

#### 4.3.5 `DELETE /api/v1/stajlar/:id` — tanımlı değil

- 405 `YONTEM_DESTEKLENMIYOR`, mesaj: "Staj kayıtları silinemez; sonlandırmak için durumu iptal olarak güncelleyin." Yanıtta `Allow: GET, PATCH` başlığı bulunur.
- Kayıt değişmez. Bu, FR-22 ("Stajlar silinmez, iptal edilir") gereğidir.
- Koleksiyon yolunda (`/stajlar`) `DELETE` yoktur ve 405 döner, `Allow: GET, POST`.

---

### 4.4 Sağlık

#### 4.4.1 `GET /api/v1/health`

- Veri tabanına `SELECT 1` gönderir.
- 200: `{ "durum": "ok", "veritabani": "ok" }`.
- 503: `{ "durum": "hata", "veritabani": "erisilemiyor" }`. Docker healthcheck ve izleme için kullanılır. Hata ayrıntısı yanıta yazılmaz.

---

## 5. Hata modeli

### 5.1 Biçim

Tüm hata yanıtları 4.0.5'teki `HataDTO` biçimindedir. Ham SQL hatası, `stack`, `detail`, `hint`, `constraint`, `table`, `column`, `where` alanları yanıtta **bulunmaz** (NFR-08). Ayrıntı yalnızca sunucu log'unda yer alır.

### 5.2 Uygulama hata kodları

| Kod | HTTP | Anlam |
|---|---|---|
| `GECERSIZ_ISTEK` | 400 | Bozuk JSON, JSON olmayan gövde, geçersiz `:id` biçimi |
| `KAYIT_BULUNAMADI` | 404 | Yoldaki kaynak yok |
| `YOL_BULUNAMADI` | 404 | Tanımsız yol |
| `YONTEM_DESTEKLENMIYOR` | 405 | Kaynakta tanımsız metot |
| `BENZERSIZ_CAKISMA` | 409 | Benzersizlik ihlali |
| `KULLANIMDA` | 409 | Kullanımda olan kaydın silinmesi |
| `DURUM_CAKISMASI` | 409 | Kaynağın mevcut durumu işleme izin vermiyor |
| `ESZAMANLI_ISLEM` | 409 | Yeniden denemeye rağmen eşzamanlılık çakışması |
| `ICERIK_COK_BUYUK` | 413 | Gövde 100 KB üstü |
| `DOGRULAMA_HATASI` | 422 | Alan doğrulaması; gövdedeki referans bulunamadı; FK ekleme/güncelleme hatası |
| `IS_KURALI_IHLALI` | 422 | Veri tabanı trigger'ı (İK-xx) veya uygulama iş kuralı |
| `SUNUCU_HATASI` | 500 | Beklenmeyen hata. Mesaj: "Beklenmeyen bir hata oluştu. Lütfen daha sonra tekrar deneyin." |
| `VERITABANI_ERISILEMIYOR` | 503 | Bağlantı hatası, havuz tükenmesi |
| `KIMLIK_DOGRULANMADI` | 401 | Oturum yok veya geçersiz |
| `YETKISIZ` | 403 | Rol bu uca yetkili değil |
| `GIRIS_BASARISIZ` | 401 | Kullanıcı adı veya şifre hatalı (`kimlik-ve-yetki-api.md` 7) |
| `SIFRE_DEGISTIRILMELI` | 403 | İK-32: şifre değişimi zorunlu hesap |
| `CSRF_GECERSIZ` | 403 | CSRF token veya Origin doğrulanamadı |
| `COK_FAZLA_ISTEK` | 429 | Hız sınırı aşıldı; `Retry-After` başlığı |

### 5.3 zod hatalarının eşlenmesi

- Her zod sorunu bir alan anahtarına çevrilir: iç içe yol `.` ile birleşir (ör. `sorgu.limit` yerine yalnızca `limit`; sorgu ve gövde ayrımı gerekmez, alan adı yeterlidir).
- Gövde düzeyi hatalar (boş PATCH, üst düzey kurallar) `_genel` anahtarına yazılır.
- Bilinmeyen alan: anahtar = alan adı, mesaj = "Bu alan kabul edilmez".
- Aynı alanda birden çok sorun varsa ilk sorun döner.
- Mesajlar `src/errors/messages.ts` içinde Türkçe sabit olarak tutulur; zod'un İngilizce varsayılan mesajları kullanıcıya gösterilmez.

### 5.4 PostgreSQL hata eşleme tablosu (`pg-error-map.ts`)

Girdi: SQLSTATE, `constraint`, `message`, işlem bağlamı (`ekleme`, `guncelleme`, `silme`). Çıktı: `AppError` veya bilinmeyen ise 500.

| SQLSTATE | Koşul | HTTP | Kod | Alan ve mesaj |
|---|---|---|---|---|
| 23505 | `uq_firma_ad` | 409 | `BENZERSIZ_CAKISMA` | `ad`: "Bu firma adı zaten kayıtlı" |
| 23505 | `uq_kullanici_kullanici_adi` | 409 | `BENZERSIZ_CAKISMA` | `kullanici_adi`: "Bu kullanıcı adı zaten kullanılıyor" |
| 23505 | `uq_kullanici_eposta` | 409 | `BENZERSIZ_CAKISMA` | `eposta`: "Bu e-posta adresi zaten kayıtlı" |
| 23505 | `uq_yetkinlik_ad` | 409 | `BENZERSIZ_CAKISMA` | `ad`: "Bu yetkinlik zaten mevcut" |
| 23505 | `uq_staj_basvuru` | 409 | `BENZERSIZ_CAKISMA` | `basvuru_id`: "Bu başvuru için zaten bir staj kaydı var" |
| 23505 | `uq_ogrenci_yetkinlik_seviye` | 409 | `BENZERSIZ_CAKISMA` | `seviye_id`: "Bu yetkinlik bu seviyede zaten kayıtlı; reddedilen kaydı silip yeniden ekleyebilirsiniz" |
| 23505 | diğer | 409 | `BENZERSIZ_CAKISMA` | `{}`: "Kayıt zaten mevcut" |
| 23503 | `silme` bağlamı, `fk_pozisyon_yetkinlik_yetkinlik`, `fk_ogrenci_yetkinlik_yetkinlik`, `fk_yetkinlik_talebi_yetkinlik` | 409 | `KULLANIMDA` | `{}`: "Bu yetkinlik kullanımda olduğu için silinemez." |
| 23503 | `silme` bağlamı, diğer | 409 | `KULLANIMDA` | `{}`: "Bu kayıt kullanımda olduğu için silinemez." |
| 23503 | `fk_firma_sektor` | 422 | `DOGRULAMA_HATASI` | `sektor_id`: "Seçilen sektör bulunamadı" |
| 23503 | `fk_yetkinlik_kategori` | 422 | `DOGRULAMA_HATASI` | `kategori_id`: "Seçilen kategori bulunamadı" |
| 23503 | `fk_staj_basvuru` | 422 | `DOGRULAMA_HATASI` | `basvuru_id`: "Seçilen başvuru bulunamadı" |
| 23503 | `fk_ogrenci_yetkinlik_yetkinlik` (ekleme) | 422 | `DOGRULAMA_HATASI` | `yetkinlik_id`: "Seçilen yetkinlik bulunamadı" |
| 23503 | `fk_ogrenci_yetkinlik_seviye` (ekleme) | 422 | `DOGRULAMA_HATASI` | `seviye_id`: "Seçilen seviye bulunamadı" |
| 23503 | `ekleme`/`guncelleme`, diğer | 422 | `DOGRULAMA_HATASI` | `{}`: "İlişkili kayıt bulunamadı." |
| 23001 | İK-06 trigger'ı (`trg_ogrenci_yetkinlik_ik06_silme`) | 409 | `KULLANIMDA` | `{}`: "Onaylanmış yetkinlik kaydı silinemez." `DELETE /ogrenciler/:ogrenciId/yetkinlikler/:id` onaylanmış kaydı silmeye çalışınca üretilir (`ogrenci-yetkinlik.service.ts`). |
| 23514 | mesaj `İK-(\d+):` ile başlar | 422 | `IS_KURALI_IHLALI` | Bkz. 5.5 |
| 23514 | `ck_staj_bitis_tarihi` | 422 | `DOGRULAMA_HATASI` | `bitis_tarihi`: "Bitiş tarihi başlangıç tarihinden önce olamaz" |
| 23514 | diğer `ck_*` | 422 | `DOGRULAMA_HATASI` | `{}`: "Girilen değer kurallara uymuyor." |
| 23502 | herhangi | 500 | `SUNUCU_HATASI` | Zod'un kaçırdığı boş alan bir kod hatasıdır; log'a `WARN` olarak yazılır. |
| 22001, 22P02, 22007, 22008, 22021 | herhangi | 422 | `DOGRULAMA_HATASI` | `{}`: "Girilen değer biçimi geçersiz." (zod'un kaçırdığı güvenlik ağı) |
| 40001, 40P01 | yeniden deneme sonrası | 409 | `ESZAMANLI_ISLEM` | `{}`: "İşlem eşzamanlı bir değişiklik nedeniyle tamamlanamadı. Lütfen tekrar deneyin." |
| 55P03 | herhangi (`lock_timeout` aşıldı) | 409 | `ESZAMANLI_ISLEM` | `{}`: "Kayıt şu anda başka bir işlem tarafından kullanılıyor. Lütfen kısa süre sonra tekrar deneyin." Yeniden denenmez. |
| 08xxx, 57P01, 53300 | herhangi | 503 | `VERITABANI_ERISILEMIYOR` | `{}`: "Veri tabanına şu anda erişilemiyor." |
| diğer | herhangi | 500 | `SUNUCU_HATASI` | Genel mesaj |

Notlar:

- 23505 için PostgreSQL unique index ihlallerinde `constraint` alanını index adıyla doldurur. `uq_kullanici_*` kısıtları indeks olduğu için bu eşleme geçerlidir. Test ile doğrulanır (AK-03 kapsamında).
- 23503 hangi bağlamda döndüğünü belirlemek için servis `islem` bağlamını geçirir. `ON DELETE RESTRICT` ihlali PostgreSQL'de **23503**'tür; 23001 değildir (bkz. 10, madde 1).

### 5.5 Trigger mesajlarının eşlenmesi (İK kodu ile)

Trigger'lar `RAISE EXCEPTION` ile `check_violation` (23514) üretir ancak `constraint` alanı doldurmaz. Eşleme bu nedenle İK kodu önekine göre yapılır. Kullanıcıya **trigger metni hiçbir zaman** gösterilmez; mesaj `messages.ts` sözlüğünden alınır.

| İK | Trigger / kaynak | Alan | Kullanıcı mesajı |
|---|---|---|---|
| İK-04 | `trg_ogrenci_yetkinlik_ik04_seviye` | `seviye_id` | "Yeni seviye, mevcut en yüksek seviyeden yüksek olmalıdır." (öğrenci yetkinlik ekleme ucunda erişilir, bkz. `ogrenci-yetkinlik-api.md` 3.3) |
| İK-06 | `trg_ogrenci_yetkinlik_ik06_silme` (23001) | — | bkz. 5.4 |
| İK-11 | `trg_ogrenci_yetkinlik_ik11_firma_karar` | — | "Firma yalnızca stajı devam eden veya tamamlanan öğrenciye karar verebilir." (bu kapsamda erişilmez) |
| İK-18 | `trg_basvuru_ik18_aktif_pozisyon` | `pozisyon_id` | "Pasif pozisyona başvuru yapılamaz." (bu kapsamda erişilmez) |
| İK-22 | `trg_basvuru_ik22_kabul_staj` (ertelenmiş, COMMIT anında) | `basvuru_id` | "Kabul edilen başvuru için staj kaydı zorunludur." |
| İK-23 | `trg_staj_ik23_kabul_basvuru` | `basvuru_id` | "Yalnızca kabul edilmiş başvurudan staj oluşturulabilir." |
| İK-23 | `trg_basvuru_ik23_kabul_geri_alma` | `durum` | "Stajı oluşturulmuş başvurunun kabul durumu değiştirilemez." (bu kapsamda erişilmez) |
| İK-28 | rol profili trigger'ları | — | "Hesap rolü ile profil türü uyuşmuyor." (bu kapsamda erişilmez) |
| İK-51 | `trg_basvuru_ik51_kapanma` (kapandi başka yoldan oluşamaz) | `durum` | "Başvuru yalnızca stajı sonlanmış (tamamlanan veya iptal edilen) kabul başvurusundan kapanabilir." (bu kapsamda erişilmez) |
| İK-51 | `trg_basvuru_ik51_kapanma` (kapandi geri alınamaz) | `durum` | "Kapanmış başvurunun durumu değiştirilemez." (bu kapsamda erişilmez) |
| İK-52 | `trg_staj_ik52_sonlanmis` | `durum` | "Sonlanmış (tamamlanan veya iptal edilen) staj başka bir duruma geçirilemez." (normal akışta servis 409 ile önceden yakalar) |
| İK-37 | `trg_ogrenci_yetkinlik_ik11_firma_karar` | — | bu kapsamda erişilmez |
| İK-39 | `trg_pozisyon_ik39_firma_sektor` | `sektor_id` | "Sektörü seçilmemiş firma pozisyon açamaz." (bu kapsamda erişilmez) |
| İK-39 | `trg_firma_ik39_sektor_kaldirma` | `sektor_id` | "Aktif pozisyonu olan firmanın sektörü kaldırılamaz." |
| — | İK kodu eşlenmeyen 23514 | — | "İş kuralı ihlal edildi; işlem tamamlanamadı." (`IS_KURALI_IHLALI`, `{}`) |

İK-22 notu: Bu bir ertelenmiş kontroldür. Uygulama akışında staj her zaman aynı transaction'da oluşturulduğu için normal akışta tetiklenmez. Yalnızca bir hata durumunda COMMIT aşamasında görünür.

---

## 6. Güvenlik

### 6.1 Sorgu güvenliği (NFR-02)

- Tüm SQL parametreli (`$1..$n`). Kullanıcı girdisi SQL metnine birleştirilmez (3.3).
- Arama girdisi `escapeLike` ile kaçırılır (joker karakter enjeksiyonu engellenir).
- `*.repository.ts` içinde `${` denetimi birim testidir (AK-17).

### 6.2 Parola ve kimlik bilgisi (NFR-01)

- Parola bcrypt ile hash'lenir. `BCRYPT_ROUNDS` varsayılanı 12; kabul aralığı 10..14.
- Parola ve hash hiçbir yanıtta, log'da veya hata mesajında yer almaz. Logger, `sifre` ve `sifre_hash` alanlarını redakte eder (`pino` redact listesi veya eşdeğeri).
- bcrypt 72 bayttan uzun parolaları keser; bu nedenle giriş sınırı 72 bayttır (4.1.3).
- Düz metin parola veri tabanına yazılmaz.

### 6.3 Girdi sınırları

| Sınır | Değer |
|---|---|
| Gövde boyutu | 100 KB (`express.json({ limit: '100kb' })`), aşımda 413 |
| Metin alanları | Şema uzunlukları; şemada sınırı olmayan TEXT alanları 5000 karakter (uygulama sınırı) |
| `ara` | 100 karakter |
| `limit` | 100 |
| Sorgu dizgisi | Node varsayılanı; ek kısıt yok |

- JSON dışı gövde (ör. `text/plain`) için `req.body` tanımsızdır ve 400 `GECERSIZ_ISTEK` döner.
- Bilinmeyen gövde alanları 422 ile reddedilir (mass assignment koruması).

### 6.4 Yetkilendirme

Yetkilendirme `docs/api/kimlik-ve-yetki-api.md` ile tanımlıdır ve uygulanmıştır: `authorize(kural)` kimlik, İK-32 ve rol denetimini yapar (varsayılan red; kimlik istemeyen uçlar `HERKESE_ACIK` ile açıkça işaretlenir); sahiplik ve kapsam servis SQL'indedir ve kapsam dışı kaynak 404 döner. Zincir sırası: hız sınırı → `authorize(...)` → doğrulama → handler. Uç → kural eşlemesi için bkz. `kimlik-ve-yetki-api.md` 6.6. Bu belgedeki uçlara uygulanan kurallar:

| Uç nokta | Kural adı | Kapsam |
|---|---|---|
| firma profil PATCH, aktiflestir, DELETE | `FIRMA_SAHIBI_VEYA_KOORDINATOR` | Firma kendi kaydı; koordinatör her firma |
| firma kaydı (POST /firmalar) | `HERKESE_ACIK` | Kayıt formu (İK-30); `kayit` hız sınırı |
| firma okuma, sektör okuma, yetkinlik ve kategori okuma | `OTURUM_GEREKLI` | Giriş yapmış her rol |
| yetkinlik yazma | `KOORDINATOR` | İK-15 |
| staj POST (kabul), staj PATCH | `FIRMA_SAHIBI` | Başvuru → pozisyon → `firma_id` zinciri, kilit sonrası (İK-20, İK-25, AC-18.4) |
| staj GET | `KAPSAMLI_OKUMA` | Öğrenci kendi, firma kendi pozisyonları, koordinatör bağlı öğrencileri (İK-27) |

- **Açık risk:** Üretim önkoşulları (en az yetkili veri tabanı rolü, TLS, paylaşılan hız sınırı deposu) tamamlanmadan API üretime alınmaz; başlatma koruması bunu zorlar (10. bölüm).

### 6.5 Başlıklar ve ağ

- `helmet` varsayılanları etkin. `X-Powered-By` kapalı.
- CORS: yalnızca `CORS_ORIGIN` içindeki tam origin'ler. Eşleşmeyen origin için CORS başlığı üretilmez. Oturum çerezi aynı kaynak (same-origin) istekleriyle taşınır; CORS `credentials` kapalıdır, bu yüzden farklı origin'li tarayıcı istemcisi çerezle çağıramaz. Yazma isteklerinde Origin denetimi uygulanır (`kimlik-ve-yetki-api.md` 4.7).
- İzin verilen CORS metotları: `GET, POST, PATCH, DELETE, OPTIONS`.
- `trust proxy` kapalıdır.
- Host başlığı izin listesi (DNS rebinding savunması): yalnızca `localhost`, `127.0.0.1`, `[::1]` (her port) kabul edilir; diğerleri 400 `GECERSIZ_ISTEK`. İsteğe bağlı `IZINLI_HOSTLAR` (virgülle ayrılmış, port'suz host adları) listeyi değiştirir; varsayılan loopback'tir.
- PostgreSQL bağlantısı yalnızca yerel ağ (docker-compose `127.0.0.1` bağlama) üzerindendir.

### 6.6 Sırlar

- Yalnızca `.env` (git dışı) ve ortam değişkenleri. Kaynak kodda sır yoktur (secret-guard).
- `DATABASE_URL` ve `TEST_DATABASE_URL` log'a yazılmaz; hata mesajlarında maskelenir.

### 6.7 Log ve izleme

- İstek kimliği: sunucu her istek için kendi `X-Request-Id` değerini (UUID) üretir ve yanıt başlığına yazar. İstemcinin gönderdiği değer yansıtılmaz; doğrulanıp yalnızca log'da `istemciIstekId` alanında tutulur (log korelasyonunun taklit edilmesini önler).
- Log formatı: JSON (`pino`). Alanlar: `zaman`, `seviye`, `istekId`, `metot`, `yol`, `durum`, `sureMs`, `hataKodu`, `sqlstate`, `constraint`. Parametre ve gövde yazılmaz.
- 5xx hatalarında tam hata nesnesi (`stack` dahil) yalnızca log'a yazılır. 4xx hataları `info` seviyesinde kod ile kaydedilir.

---

## 7. Yapılandırma

### 7.1 Ortam değişkenleri

Doğrulama `src/config/env.ts` içinde zod ile yapılır. Doğrulama hatasında süreç kod 1 ile çıkar; mesaj eksik veya geçersiz **anahtar adlarını** listeler, değerleri yazmaz.

| Değişken | Zorunlu | Varsayılan | Kural |
|---|---|---|---|
| `DATABASE_URL` | evet | — | `postgresql://` ile başlamalı |
| `TEST_DATABASE_URL` | yalnızca `npm test` için | — | `postgresql://` ile başlamalı; veri tabanı adı `_test` ile bitmeli (aksi halde test başlamaz, bkz. 8.4) |
| `PORT` | hayır | 3000 | 1..65535 |
| `HOST` | hayır | `127.0.0.1` | Dinlenecek arayüz. Development ve test ortamında yalnızca loopback (`127.0.0.1`, `::1`, `localhost`) kabul edilir; başka değer (ör. `0.0.0.0`) başlatmayı reddeder. Loopback dışı HOST yalnızca `NODE_ENV=production` ile ve üretim önkoşulları (TLS, `COOKIE_SECURE`, `IZINLI_HOSTLAR`, https CORS) sağlanınca kabul edilir |
| `NODE_ENV` | hayır | `development` | `development` \| `test` \| `production`. Kimlik doğrulama uygulanana kadar `production` değeriyle uygulama başlamaz (fail-closed) |
| `CORS_ORIGIN` | hayır | boş (CORS kapalı) | virgülle ayrılmış tam origin listesi; her biri `http(s)://` ile başlar |
| `IZINLI_HOSTLAR` | hayır | `localhost,127.0.0.1,[::1]` | Kabul edilen Host başlığı adları (port'suz, virgülle ayrılmış, küçük harfe çevrilir). Bkz. 6.5 |
| `BCRYPT_ROUNDS` | hayır | 12 | 10..14 |
| `LOCK_TIMEOUT_MS` | hayır | 5000 | 100..9999 (`statement_timeout` 10000 ms'den küçük olmalı; aksi halde kilit beklemesi 57014 → 500 olurdu); satır kilidi bekleme sınırı (3.1) |
| `LOG_LEVEL` | hayır | `info` | `fatal` \| `error` \| `warn` \| `info` \| `debug` \| `trace` \| `silent` |

`LOG_LEVEL` sözleşmeye ek olarak eklenmiştir; log seviyesinin ortamdan ayarlanabilmesi için gereklidir.

### 7.2 `.env.example` eklemeleri

`.env.example` dosyasının mevcut `DATABASE_URL` satırı korunur. Aşağıdaki satırlar eklenir:

```
# --- API (apps/api) ---
PORT=3000
# Development/test'te yalnızca loopback (127.0.0.1, ::1, localhost); production'da önkoşullarla ağa açılabilir
HOST=127.0.0.1
NODE_ENV=development
# Virgülle ayrılmış tam origin listesi; web arayüzünün adresi
CORS_ORIGIN=http://localhost:5173
# Parola hash maliyeti (10..14). Üretimde 12 veya üzeri.
BCRYPT_ROUNDS=12
LOG_LEVEL=info
# Satır kilidi bekleme sınırı (ms)
LOCK_TIMEOUT_MS=5000

# --- Test (npm test); docker-compose ile aynı sunucu, ayrı veri tabanı ---
# Veri tabanı adı _test ile bitmelidir. Oluşturma: bkz. 8.4
TEST_DATABASE_URL=postgresql://staj_admin:buraya_guclu_bir_sifre_yazin@localhost:5432/staj_yetkinlik_test
```

### 7.3 Derleme ve çalıştırma (bağlayıcı komutlar)

| Komut | Kapsam |
|---|---|
| `npm install` (kök) | Tüm workspace'ler |
| `npm run dev -w apps/api` | Geliştirme sunucusu (`tsx watch`) |
| `npm run typecheck -w apps/api` | `tsc --noEmit` (testler dahil tip denetimi) |
| `npm run build -w apps/api` | Tip denetimi + `tsconfig.build.json` ile `apps/api/dist/` derlemesi |
| `npm start -w apps/api` | `node dist/server.js` (derlenmiş sürüm) |
| `npm run lint` (kök) | ESLint |
| `npm run format:check` (kök) | Prettier |
| `npm test -w apps/api` | Birim + entegrasyon, tek komut (8.5) |

---

## 8. Test stratejisi

Bu bölüm geliştirici testlerini tanımlar. Veri bütünlüğü test paketi (P2-13) kapsam dışıdır.

### 8.1 Araçlar

- Vitest (birim ve entegrasyon).
- Supertest (Express uygulamasına HTTP çağrısı, `app.ts` fabrikasından).
- Gerçek PostgreSQL 16 (docker-compose'daki sunucu, ayrı `_test` veri tabanı). Veri tabanı taklidi (mock) entegrasyon testinde kullanılmaz.

### 8.2 Birim testleri

| Dosya | Kapsam |
|---|---|
| `unit/config/env.test.ts` | Eksik `DATABASE_URL`, geçersiz `PORT`, `TEST_DATABASE_URL` `_test` kuralı; hata mesajında değer yazmadığı |
| `unit/db/sql-helpers.test.ts` | `escapeLike` (`%`, `_`, `\` kaçışı); `buildSetClause` yalnızca whitelist anahtarlarını üretir, bilinmeyen anahtarda hata |
| `unit/errors/pg-error-map.test.ts` | Bölüm 5.4 ve 5.5'teki her satır için girdi → çıktı (kod, HTTP, alan, mesaj); 23503 `silme` ile `ekleme` ayrımı; ham mesajın yanıta girmediği |
| `unit/modules/schemas.test.ts` | Her zod şemasında: geçerli örnek, zorunlu eksik, sınır değerleri (50/51, 72/73 bayt, 100/101 limit), bilinmeyen alan, `null` kabul/red kuralları, tarih takvim kontrolü |
| `unit/modules/staj.service.test.ts` | Geçiş tablosunun tüm kombinasyonları; `tamamlandi` için bitiş zorunluluğu; `bitis < baslangic`; sonlanmış staj; repository mock'lu |
| `unit/modules/firma.service.test.ts` | Pasifleştirmede `etkilenen` sayılarının doğru birleşimi; idempotent ikinci çağrı; kullanıcı/pozisyon/başvuru çağrı sırası (repository mock'lu) |
| `unit/sql-guard.test.ts` | `src/modules/**/*.repository.ts` dosyalarında SQL sabitleri içinde `${` bulunmadığını doğrular |

### 8.3 Entegrasyon testleri (Supertest + gerçek PostgreSQL)

Her uç nokta için en az şu senaryolar:

| Senaryo | Beklenen |
|---|---|
| Mutlu yol | Doğru durum kodu, yanıt biçimi, veri tabanında kalıcılık |
| Doğrulama hatası | 422, ilgili alan anahtarı, Türkçe mesaj |
| Bulunamadı | 404, `KAYIT_BULUNAMADI` |
| Çakışma | 409 (uygulanabilir uç noktalarda: benzersizlik, kullanımda, durum) |
| Biçim hatası | 400 (geçersiz `:id`) |

Uç noktaya özel zorunlu senaryolar:

| Uç nokta | Ek senaryo |
|---|---|
| `POST /firmalar` | Kullanıcı + firma tek transaction (AK-02); yanıtta `sifre`, `sifre_hash`, `eposta` yok (AK-03); `sektor_id` gönderilirse 422 |
| `DELETE /firmalar/:id` | Pozisyon ve başvuru etkisi (AK-04); ikinci çağrı idempotent |
| `POST /firmalar/:id/aktiflestir` | Pozisyonlar kapalı kalır (AK-05) |
| `GET /yetkinlikler?ara=` | `%` ve `_` düz karakter olarak aranır; SQL enjeksiyon denemesi (`' OR '1'='1`) güvenli biçimde sonuçsuz döner (AK-07) |
| `DELETE /yetkinlikler/:id` | Kullanımda → 409 ve sayılar; kullanılmayan → 204 |
| `POST /stajlar` | Başarılı kabul (başvuru `kabul`, staj `planlandi`); beklemede olmayan başvuru → 409; olmayan `basvuru_id` → 422; `bitis < baslangic` → 422 |
| `PATCH /stajlar/:id` | Geçerli geçişler; geçersiz geçiş → 409; `tamamlandi` ve bitiş yok → 422; sonlanmış staj → 409 |
| `DELETE /stajlar/:id` | 405 ve `Allow` başlığı; kayıt değişmez |
| `GET /stajlar` | Filtreler (durum, firma_id, ogrenci_id) ve JOIN alanları |
| Eşzamanlı kabul | Satır `FOR UPDATE` ile ayrı oturumda kilitlenir; iki isteğin `pg_stat_activity`'de `Lock` beklediği doğrulanır; kilit bırakılınca biri 201, diğeri 409 |
| `withTransaction` | Stajsız kabul → COMMIT'te 422 `IS_KURALI_IHLALI`, başvuru `beklemede`, havuzda sızıntı yok (gerçek tetikleyici) |
| Genel | Bozuk JSON → 400; 100 KB üstü → 413; bilinmeyen alan → 422; `limit=101` → 422; tanımsız yol → 404 |

Yanıtta ham hata alanı kontrolü: `createTestApp` uygulamayı bir kayıt katmanıyla sarar; HTTP >= 400 her yanıt test sonunda (`afterEach`) otomatik denetlenir (açık `expectTemizHataYaniti` çağrısı gerekmez; sağlık ucunun 503 gövdesinde yalnızca sızıntı denetimi uygulanır). Her hata yanıtında `stack`, `detail`, `constraint`, `table`, `column`, `sifre`, `sifre_hash` anahtarlarının bulunmadığı yardımcı fonksiyonla denetlenir.

### 8.4 Test veri tabanı stratejisi

- Gerekçe: Servisler kendi transaction'ını açtığı için "her test transaction içinde ROLLBACK" yaklaşımı kullanılamaz. Bunun yerine temiz veri tabanı yaklaşımı kullanılır.
- Test veri tabanı, `docker compose` sunucusunda ayrı bir veri tabanıdır (ör. `staj_yetkinlik_test`). Oluşturma komutu README'de belgelenir.
- **Güvenlik kapısı:** `global-setup.ts` DROP öncesi şunları doğrular: veri tabanı adı `_test` ile biter; sunucu yerel (`localhost`, `127.0.0.1`, `::1`; `host`/`hostaddr` sorgu parametresi yok) ve `TEST_DATABASE_URL`, `DATABASE_URL` ile aynı veri tabanını (sunucu+port+ad) göstermiyor. CI'daki servis konteyneri localhost'tan erişildiği için etkilenmez. Değilse hiçbir tablo değiştirilmeden test süreci hata ile sonlanır. Geliştirme veri tabanı yanlışlıkla sıfırlanamaz.
- Oturum başına (global setup): `public` şemasını sıfırla → `db/schema.sql` dosyasını `psql -v ON_ERROR_STOP=1` eşdeğeri ile uygula.
- Her test öncesi (`beforeEach`): `TRUNCATE` ile şemanın sabit tablolar (`seviye`, `onay_duzeyi`) dışındaki tüm tabloları `RESTART IDENTITY CASCADE` ile temizle; `fixtures.ts` ile gereken minimum veriyi (kategori, sektör, öğrenci-koordinatör zinciri, pozisyon, başvuru) doğrudan SQL ile kur.
- Test dosyaları **sıralı** çalışır (`fileParallelism: false`); paylaşılan veri tabanı nedeniyle.
- Test verisi sentetiktir (NFR-09): gerçek kişi adı, gerçek e-posta alan adı yok (`ornek.example` gibi).

### 8.5 Çalıştırma

- `npm test -w apps/api` tek komuttur: global setup → birim → entegrasyon → teardown (`pool.end()`).
- Başarısız test sayısı 0 değilse komut kod 1 ile çıkar.
- Kapsam raporu (`v8`) üretilir; ancak eşik zorunluluğu bu görevde yoktur. Servis ve hata eşleyici dosyalarında satır kapsamı raporlanır.

---

## 9. Kabul kriterleri

Her madde test ile veya bağımsız denetimle (kod incelemesi) işaretlenir.

### 9.1 Tamamlanma ölçütü (ders belgesi P2-09)

- [ ] AK-01: Staj, firma ve yetkinlik için oluştur, listele, getir, güncelle ve sil uçları (silme: firma pasifleştirme, yetkinlik fiziksel silme, staj için bilinçli olarak 405) uygulanmış ve Supertest ile test edilmiş.
- [ ] AK-00: Veri erişim katmanı (pool, query, withTransaction, repository ayrımı) çalışır durumda; `npm test -w apps/api` tek komutla geçer.

### 9.2 Firma

- [ ] AK-02: `POST /firmalar` kullanıcı ve firma kaydını tek transaction'da oluşturur. Firma insert'i başarısız olduğunda (ör. `uq_firma_ad`) `kullanici` satırı oluşmaz. (FR-04, İK-30, NFR-05)
- [ ] AK-03: Hiçbir firma yanıtında `sifre`, `sifre_hash`, `eposta`, `kullanici_adi` yoktur. Veri tabanında `sifre_hash` `$2` ile başlayan bcrypt çıktısıdır; düz parola kayıtlı değildir. (NFR-01, NFR-09)
- [ ] AK-04: `DELETE /firmalar/:id` tek transaction'da kullanıcıyı pasifleştirir, firmanın aktif pozisyonlarını kapatır ve `beklemede` başvuruları `ret` yapar; `karar_aciklama = 'Pozisyon kapatıldı'`, `karar_tarihi` dolu. Adımlardan biri hata verirse hiçbir değişiklik kalıcı olmaz (hata enjeksiyonu testi). (FR-18, FR-38, İK-48, İK-49, NFR-05, NFR-06)
- [ ] AK-05: `POST /firmalar/:id/aktiflestir` hesabı açar; pozisyonlar otomatik açılmaz. (İK-49)
- [ ] AK-06: `PATCH /firmalar/:id` sektör seçimini yalnızca var olan sektörle kabul eder; `sektor_id: null` 422 döner; bilinmeyen alan (ör. `rol`) 422 döner. (FR-17, İK-39)

### 9.3 Yetkinlik

- [ ] AK-07: `GET /yetkinlikler?ara=` parametreli ILIKE kullanır; `%` ve `_` düz karakter olarak eşleşir; SQL enjeksiyon denemesi sonuç döndürmez ve hata üretmez. (NFR-02, AC-11)
- [ ] AK-08: `DELETE /yetkinlikler/:id` kullanımda olan kaydı silmez, 409 `KULLANIMDA` ile kullanım sayılarını mesajda verir; kullanılmayan kayıt 204 ile silinir. (FR-14, AC-11.3)
- [ ] AK-09: `POST /yetkinlikler` aynı adla ikinci kaydı 409 `BENZERSIZ_CAKISMA` (`ad`) ile reddeder; `kategori_id` yoksa 422 `kategori_id` döner.

### 9.4 Staj

- [ ] AK-10: `POST /stajlar` tek transaction'da başvuruyu `kabul` yapar ve `planlandi` staj oluşturur. Başvuru beklemede değilse 409 `DURUM_CAKISMASI`; mevcut bir staj varsa 409; olmayan `basvuru_id` 422. (FR-21, İK-22, İK-23, İK-24)
- [ ] AK-11: `PATCH /stajlar/:id` yalnızca tabloda tanımlı geçişleri kabul eder; geçersiz geçiş 409 döner; `tamamlandi` için bitiş tarihi zorunludur; `bitis < baslangic` 422 döner. (FR-22, İK-26, AC-18.1–18.3)
- [ ] AK-12: Sonlanmış (`tamamlandi`, `iptal`) staj güncellenemez (409).
- [ ] AK-13: `DELETE /stajlar/:id` 405 ve `Allow: GET, PATCH` döner; kayıt veri tabanında değişmeden kalır. (FR-22)
- [ ] AK-14: `GET /stajlar` `durum`, `firma_id`, `ogrenci_id` filtrelerini birlikte uygular; yanıtta öğrenci, pozisyon ve firma bilgileri başvuru zincirinden gelir. Sıralama `staj_id DESC`.

### 9.5 Genel sözleşme

- [ ] AK-15: Her hata yanıtı 5.1 biçimindedir; Türkçe mesaj içerir; ham SQL hatası, `stack`, `constraint`, `table`, `column` alanlarını içermez. (NFR-08)
- [ ] AK-16: Liste uçları `limit` 1..100 ve `offset` kurallarına uyar; `limit=101` 422 döner; varsayılanlar 20 ve 0'dır. `toplam` filtreli sayıdır.
- [ ] AK-17: `*.repository.ts` dosyalarında SQL içinde `${` yoktur (`sql-guard.test.ts`); kullanıcı girdisi SQL metnine birleştirilmez. (NFR-02)
- [ ] AK-18: Gövde 100 KB üstü 413, bozuk JSON 400, bilinmeyen alan 422 döner.
- [ ] AK-19: Tanımsız yol 404 `YOL_BULUNAMADI`; desteklenmeyen metot 405 döner.
- [ ] AK-20: `GET /health` veri tabanı erişilebilirken 200, değilken 503 döner.
- [ ] AK-21: `DATE` alanları yanıtta `YYYY-MM-DD` olarak döner (saat dilimi kayması yok); `COUNT` sonuçları sayı olarak döner.
- [ ] AK-22: Ortam değişkeni eksikken süreç başlamaz; hata mesajında değer yer almaz. (7.1)
- [ ] AK-23: Graceful shutdown: SIGTERM sonrası devam eden istekler tamamlanır, havuz kapanır, süreç kod 0 ile çıkar.
- [ ] AK-24: `npm run lint`, `npm run build -w apps/api` (strict TypeScript) ve `npm run format:check` hatasız geçer.
- [ ] AK-25: Her uç noktada mutlu yol, 422, 404 ve (uygulanabilir olanlarda) 409 testi vardır (8.3 tablosu).

---

## 10. Kararlar, belirsizlikler ve açık riskler

### 10.1 Şema ve sözlük ile ilgili bulgular

1. **FK RESTRICT hatası 23503'tür, 23001 değildir.** Yetkinlik silinirken kullanımda ise PostgreSQL `ON DELETE RESTRICT` nedeniyle 23503 üretir. 23001 yalnızca `trg_ogrenci_yetkinlik_ik06_silme` trigger'ında `RAISE` ile üretilir. Bu sözleşme 23503'ü bağlamla (`silme`) 409'a eşler (5.4).
2. **Benzersizlik büyük/küçük harf duyarlılığı tutarsız.** `kullanici.kullanici_adi` ve `eposta` için `lower()` tabanlı indeks vardır; `firma.ad`, `yetkinlik.ad`, `sektor.ad` için düz `UNIQUE` vardır. "Python" ve "python" aynı yetkinlik olarak kabul edilmez, ama ayrı kayıt olarak kabul edilir. AC-11.2 "aynı adlı" kaydı reddetmeyi ister. Bu sözleşme şemayı değiştirmez ve düz UNIQUE davranışını uygular. Öneri: şema sahibi `yetkinlik` ve `firma` için `lower()` indeksi ekleyebilir; bu P2-08 kapsamındadır.
3. **Trigger hatalarında `constraint` alanı boştur.** Eşleme İK kodu önekine dayanır (5.5). Gelecekte şema trigger'lara `DETAIL` veya constraint adı eklerse eşleme sadeleşir. Öneri: şema sahibine bildirilecek.
4. **`sektor_id` NULL'a çekilemez (API).** Şema NULL'ı kabul eder (kayıttan sonra seçilir), ama ters yön kuralı aktif pozisyonu olan firmada NULL'ı engeller. API bu nedenle `null` kabul etmez.
5. **`staj` kabulünde `karar_aciklama`** `basvuru` tablosunda tutulur (firma notu). Staj tablosunda böyle bir alan yoktur ve eklenmez.
6. **Staj durum geçişleri şemada tanımlı değildir.** Geçiş tablosu sözlük Bölüm 2.14'ten türetilmiştir ve bu sözleşmede bağlayıcıdır (4.3.4).
7. **İK-22 normal akışta tetiklenmez.** Kabul ve staj aynı transaction'da oluşur; kontrol yalnızca COMMIT aşamasında bir hata varsa görünür.
8. **Firma pasifleştirme sırasında `pozisyon` tablosuna dokunan SQL** `firma.repository.ts` içindedir. Pozisyon repository'si ayrıldığında bu SQL oraya taşınabilir; davranış değişmez.

### 10.2 Bu sözleşmenin eklediği kararlar (sözlükte veya gereksinimde doğrudan karşılığı olmayan)

| Konu | Karar | Dayanak |
|---|---|---|
| Sektör listesi uç noktası (`GET /sektorler`) | Eklendi (yalnızca okuma) | AC-14.2 "yalnızca tanımlı sektörlerden seçilebilir" için gerekli |
| Yetkinlik kategorisi listesi | Eklendi (yalnızca okuma) | AC-11.1 kategori seçimi için gerekli |
| Firma pasifleştirme | `DELETE` ile, 200 gövdeli yanıt | Fiziksel silme yok (NFR-06); etkilenen sayılar geri bildirilir |
| Yetkinlik silme | 204 (fiziksel silme; kullanımda değilse) | FR-14 "sil" gerekliliği; kullanımdaki kayıt silinmez |
| Staj silme | 405 | FR-22 "stajlar silinmez" |
| Firma yanıtında `kullanici_adi`/`eposta` yok | Kişisel veri minimizasyonu | NFR-09; yetkilendirme görevinde kullanıcı kendi hesabını ayrıca görür |
| Parola uzunluğu 8..72 bayt | FR-03 minimumu + bcrypt sınırı | FR-03, bcrypt teknik sınırı |
| Sıralamalar sabit | Firma: ad; yetkinlik: ad; staj: staj_id DESC | Dinamik sıralama bu görevde yoktur (SQL enjeksiyon yüzeyi) |
| Test veri tabanı sıfırlama | Temiz veri tabanı + TRUNCATE; `_test` güvenlik kapısı | Servislerin kendi transaction'ı var |
| Yetkilendirme kancası | Uygulandı: `authorize(kural)` varsayılan red ile çalışır | Kural tablosu 6.4 |
| `LOG_LEVEL` ortam değişkeni | Eklendi | Log seviyesinin ortamdan ayarlanması |
| `HOST` ortam değişkeni, varsayılan `127.0.0.1` | Eklendi | Geliştirme ortamında API'nin yerel ağa açılmaması |
| `NODE_ENV=production` ile başlatma engeli | Eklendi | Production'da başlatma önkoşulları denetlenir (TLS, güvenli çerez, host listesi, https CORS) |
| Zaman damgası biçimi | ISO 8601, UTC (`...Z`) | Saat dilimi istemcide gösterim sırasında uygulanır |
| `HERKESE_ACIK` kural adı | Eklendi | Firma kaydı kimliksiz yapılır (İK-30) |

### 10.3 Açık riskler

| Risk | Etki | Azaltma |
|---|---|---|
| Yetkilendirme (kapandı) | Önceki risk: uç noktaların kimliksiz olması | Uygulandı (6.4, `docs/api/kimlik-ve-yetki-api.md`); yalnızca kayıt, giriş, çıkış ve `GET /health` kimliksizdir |
| Yetkinlik ve firma adlarında büyük/küçük harf tekrarı | Aynı kavramın iki kaydı | 10.1 madde 2 öneri; şema sahibi kararı |
| İK-20, İK-25, İK-27 aktör kuralları (kapandı) | Önceki risk: sahiplik kontrolü yokluğu | Servis SQL'inde zorlanır (6.4 tablosu) |
| Test veri tabanının docker sunucusunda ayrı oluşturulması gerekir | `npm test` ilk çalıştırmada başarısız olabilir | README'de oluşturma komutu; global setup açık hata mesajı verir |
| `pg` ve `zod` sürüm uyumu | Tip ve hata alanı farkları | Uygulama başlangıcında sürümler sabitlenir (`package.json` tam sürüm); geliştirici kurulumdan sonra sürümleri belgeye not eder |
| 23505 `constraint` değerinin index adı olması | Eşleme varsayımı | AK-03 ve pg-error-map testi ile doğrulanır; farklı çıkarsa eşleme tablosu güncellenir |
