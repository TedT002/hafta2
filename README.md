# Staj ve Sektör Yetkinlik Haritası

Öğrencilerin yetkinlik profillerini, firmaların staj pozisyonu beklentileriyle aynı yetkinlik sözlüğü ve seviye ölçeği üzerinden karşılaştıran, ilişkisel veri tabanı tabanlı bir web uygulaması.

Yazılım Geliştirme dersi, Proje 2, Grup 2.

## İçindekiler

- [Proje hakkında](#proje-hakkında)
- [Temel özellikler](#temel-özellikler)
- [Ekran görüntüleri](#ekran-görüntüleri)
- [Gereksinimler özeti](#gereksinimler-özeti)
- [Bilinen sınırlamalar](#bilinen-sınırlamalar)
- [Veri tabanı yapısı](#veri-tabanı-yapısı)
- [ER diyagramı](#er-diyagramı)
- [Teknoloji yığını](#teknoloji-yığını)
- [Kurulum](#kurulum)
- [Demo verisi](#demo-verisi)
- [Proje yapısı](#proje-yapısı)
- [Belgeler](#belgeler)
- [Geliştirme süreci](#geliştirme-süreci)
- [Ekip](#ekip)
- [Lisans](#lisans)

## Proje hakkında

Öğrenciler hangi yetkinliklerinin staj ve giriş seviyesi pozisyonlar için yeterli olduğunu, hangilerinde eksik kaldıklarını göremiyor; staj ilanlarındaki beklentiler dağınık ve öğrencinin profiliyle karşılaştırılabilir değil. Koordinatörler ise grubun güçlü ve zayıf alanlarını toplu olarak göremiyor. Bu proje, ortak bir yetkinlik sözlüğü ve üç kademeli seviye ölçeği ile profilleri ve beklentileri karşılaştırır; beyan edilen yetkinlikleri koordinatör ve firma onayıyla doğrulatır.

Hedef kullanıcılar:

- **Öğrenci:** Pozisyon arar, kendi profilini sektör beklentisiyle karşılaştırır, staj kayıtlarını izler. Yetkinlik kaydı ve başvuru işlemleri API düzeyinde vardır; arayüz ekranı yoktur.
- **Staj koordinatörü / danışman:** Bağlı öğrencileri yetkinliğe, seviyeye ve onay düzeyine göre filtreler, raporları inceler, yetkinlik sözlüğünü ve firma kayıtlarını yönetir. Yetkinlik onayı API düzeyindedir; arayüz ekranı yoktur.
- **Firma:** Kendi profilini günceller, staj kayıtlarını oluşturur ve günceller. Pozisyon ve başvuru yönetimi API düzeyindedir; arayüz ekranı yoktur.

## Temel özellikler

Aşağıdaki özellikler web arayüzünde kullanılabilir:

1. **Pozisyon araması ve ayrıntısı:** Pozisyonlar sektör, firma, yetkinlik, seviye, çalışma şekli ve şehre göre filtrelenir; her pozisyonun beklentileri minimum seviye ve onay düzeyiyle listelenir.
2. **Sektör karşılaştırması:** Sektördeki aktif pozisyonların en az %30'unda geçen yetkinlikler sektörün beklentisi sayılır ve öğrenci profiliyle karşılaştırılır (Karşılanıyor, Seviye yetersiz, Eksik).
3. **Öğrenci filtresi:** Koordinatör, bağlı öğrencileri yetkinlik, en az seviye ve en az onay düzeyine göre listeler.
4. **Raporlar:** Aktif pozisyonlarda en çok talep edilen yetkinlikler, tüm sektörlerde veya tek sektörde.
5. **Staj kayıtları:** Firma, `beklemede` durumundaki bir başvuruyu kabul ederek staj kaydı oluşturur ve durumunu izin verilen geçişlerle günceller.
6. **Yönetim ekranları:** Öğrenci ve firma kaydı, firma profili güncelleme, firma pasifleştirme ve aktifleştirme, yetkinlik sözlüğü yönetimi (koordinatör).
7. **Rol bazlı erişim:** Öğrenci, koordinatör ve firma rolleri; her rol yalnızca yetkili olduğu verilere erişir. Yetkilendirme sunucu tarafında, varsayılan red ilkesiyle ve nesne düzeyinde sahiplik denetimiyle yapılır.
8. **Oturum ve hesap güvenliği:** Kullanıcı adı ve şifreyle giriş, çıkış ve şifre değiştirme. Oturum sunucu tarafında tutulur (httpOnly çerez); yazma isteklerinde CSRF denetimi, giriş ve kayıt uçlarında hız sınırı uygulanır.

Aşağıdaki işlemler yalnızca API düzeyinde vardır (entegrasyon testleriyle doğrulanmıştır, arayüz ekranı yoktur):

- Öğrencinin yetkinlik kaydı ekleme, silme ve onaya gönderme; koordinatörün onay, ret, geri alma ve toplu onayı.
- Pozisyon oluşturma, güncelleme, pasifleştirme ve pozisyon yetkinlik beklentilerinin tanımlanması.
- Başvuru oluşturma, geri çekme ve firmanın reddetmesi.

Uygulanmamış gereksinimler için [Bilinen sınırlamalar](#bilinen-sınırlamalar) bölümüne bakın.

## Ekran görüntüleri

Görüntüler `db/seed.sql` içindeki sentetik demo verisiyle alınmıştır.

### Pozisyon araması

Aktif staj ve giriş seviyesi pozisyonları sektör, firma, yetkinlik ve öğrencinin seviyesi, çalışma şekli, pozisyon türü ve şehre göre filtrelenir. Uygulanan filtreler kaldırılabilir etiketler olarak gösterilir ve adres çubuğunda saklanır; bağlantı paylaşıldığında aynı sonuç açılır.

![Pozisyon araması](docs/ekran-goruntuleri/01-pozisyon-arama.png)

### Pozisyon ayrıntısı

Pozisyonun zorunlu ve tercih sebebi yetkinlikleri, her biri için beklenen en düşük seviye ve onay düzeyiyle listelenir.

![Pozisyon ayrıntısı](docs/ekran-goruntuleri/02-pozisyon-detay.png)

### Sektör karşılaştırması

Seçilen öğrencinin yetkinlikleri, sektördeki aktif pozisyonların en az %30'unda geçen yetkinliklerle karşılaştırılır. Firmanın reddettiği kayıtlar hesaba katılmaz; örnekte Docker satırı bu nedenle "Eksik"tir.

![Sektör karşılaştırması](docs/ekran-goruntuleri/04-sektor-karsilastirmasi.png)

### En çok talep edilen yetkinlikler

Aktif pozisyonlarda istenen yetkinlikler, geçtikleri pozisyon sayısına göre tüm sektörlerde veya tek bir sektörde sıralanır.

![En çok talep edilen yetkinlikler](docs/ekran-goruntuleri/05-raporlar.png)

### Öğrenci filtresi

Koordinatör, öğrencileri yetkinlik, en az seviye ve en az onay düzeyine göre listeler. Her satırda eşleşen kaydın seviyesi ve onay düzeyi görünür.

![Öğrenci filtresi](docs/ekran-goruntuleri/03-ogrenci-filtresi.png)

### Staj kayıtları

Staj kayıtları durum, firma veya öğrenciye göre filtrelenir; durum yalnızca izin verilen geçişlerle güncellenir.

![Staj kayıtları](docs/ekran-goruntuleri/06-stajlar.png)

### Mobil görünüm

<img src="docs/ekran-goruntuleri/07-mobil-karsilastirma.png" alt="Mobil görünümde sektör karşılaştırması" width="300">

## Gereksinimler özeti

Ayrıntılı gereksinimler, kabul kriterleri ve izlenebilirlik için [docs/05-gereksinimler.md](docs/05-gereksinimler.md) belgesine bakın. Toplam 42 işlevsel gereksinim (FR; 31 M, 10 S, 1 C) ve 11 işlevsel olmayan gereksinim (NFR) tanımlanmıştır. Kullanıcı hikâyesi sayısı 39'dur ([docs/03-kullanici-hikayeleri.md](docs/03-kullanici-hikayeleri.md)).

| Kategori | Kimlik | Gereksinim |
|---|---|---|
| Güvenlik | NFR-01 | Şifreler bcrypt veya argon2 ile özetlenerek saklanır; düz metin şifre bulunmaz. |
| Güvenlik | NFR-02 | Tüm sorgular parametreli yazılır; kullanıcı girdisi SQL metnine eklenmez. |
| Güvenlik | NFR-03 | Yetkilendirme sunucu tarafında yapılır; arayüzde gizlenen işlemler doğrudan istekle de engellenir. |
| Bütünlük | NFR-04 | PK, FK, UNIQUE, NOT NULL ve CHECK kuralları veri tabanı düzeyinde uygulanır. |
| Bütünlük | NFR-05 | Birden fazla tabloyu değiştiren işlemler tek transaction içinde yapılır. |
| Bütünlük | NFR-06 | Geçmişi olan kayıtlar silinmez, pasifleştirilir. |
| Performans | NFR-07 | En az 200 öğrenci, 50 pozisyon ve 2000 öğrenci–yetkinlik kaydı ile analiz, filtre ve rapor ekranları 2 saniyenin altında yanıt verir. |
| Gizlilik | NFR-09 | Yalnızca sentetik veya anonim veri kullanılır; T.C. kimlik no, telefon ve adres tutulmaz. |

## Bilinen sınırlamalar

Aşağıdaki işlevsel gereksinimler uygulanmamıştır; API'de de arayüzde de karşılıkları yoktur. Gereksinim–test eşlemesi için [docs/09-izlenebilirlik.md](docs/09-izlenebilirlik.md) belgesine bakın.

- Zorunlu (M) gereksinimler: FR-05 (öğrenci profil düzenleme), FR-24 (pozisyon bazlı yetkinlik boşluğu analizi), FR-28 (koordinatör grup yetkinlik boşlukları raporu), FR-29 (profil özeti), FR-34 (koordinatörün tam öğrenci profili), FR-36 (firmanın başvuran profilini görmesi), FR-37 (koordinatör hesabı oluşturma ve geçici şifre; geçici şifre bayrağı API'de zorlanır, hesap açma ucu yoktur) ve FR-14'ün kategori ile sektör yazma kısmı (yetkinlik CRUD'u vardır).
- Olmalı (S) ve Zaman kalırsa (C) gereksinimler: FR-10 (CV, C), FR-13 (firmanın yetkinlik onayı), FR-15 ve FR-16 (firma talepleri), FR-35, FR-38 (öğrenci ve koordinatör hesabı pasifleştirme uçları; firma pasifleştirme vardır, pasif hesabın girişi engellenir), FR-39 (öğrenci aktarma), FR-41 (firmanın kararını geri alma), FR-42 (ana sayfa sayaçları).
- Öğrenci ile pozisyon arasında boşluk analizi yoktur; yalnızca öğrenci ile sektör karşılaştırması (FR-30) sunulur.

## Veri tabanı yapısı

Veri tabanı PostgreSQL 16 üzerinde çalışır. Veri sözlüğündeki 16 tablo dört gruba ayrılır; bunlara ek olarak sunucu taraflı oturumlar için teknik bir `oturum` tablosu bulunur (toplam 17 tablo):

- **Hesap ve rol:** `kullanici`, `koordinator`, `ogrenci`, `firma`
- **Sözlükler:** `sektor`, `yetkinlik_kategori`, `yetkinlik`, `seviye`, `onay_duzeyi`
- **Yetkinlik ve pozisyon:** `pozisyon`, `pozisyon_yetkinlik`, `ogrenci_yetkinlik`
- **Başvuru ve staj:** `basvuru`, `staj`, `yetkinlik_talebi`, `sektor_talebi`

Bütünlük veri tabanı düzeyinde şu yollarla korunur:

- Tüm kısıtlar adlandırılmıştır (`pk_`, `fk_`, `uq_`, `ck_` önekleri). Bir ihlalde hata, hangi kuralın çiğnendiğini gösterir.
- İş kuralları trigger'larla zorlanır. Örneğin İK-04 uyarınca yeni seviye kaydı, o yetkinlikteki mevcut en yüksek sayılan seviyeden yüksek olmalıdır; İK-18 uyarınca pasif pozisyona başvuru yapılamaz.
- Kısmi benzersiz indeks, aynı öğrenci ve pozisyon için yalnızca bir etkin (`beklemede` veya `kabul`) başvuruya izin verir. Ret veya geri çekme sonrası yeniden başvuru mümkündür.
- Geçmişi olan kayıtlar silinmez, `aktif_mi` ile pasifleştirilir. Bağlı kayıtlara başvuran yabancı anahtarlar çoğunlukla `ON DELETE RESTRICT` ile tanımlanmıştır.

İşlemi kimin yaptığına bağlı olan ya da birden fazla tabloyu birlikte değiştiren kurallar (ör. öğrenciye koordinatör otomatik atanması, pozisyon kapatıldığında bekleyen başvuruların reddedilmesi) uygulama katmanında ve tek transaction içinde çalışır.

Ayrıntılar için [docs/06-veri-sozlugu.md](docs/06-veri-sozlugu.md) (alanlar, tipler, iş kuralları), [docs/07-iliskisel-sema.md](docs/07-iliskisel-sema.md) (anahtarlar, ilişki matrisi, kısıtlar) ve [docs/10-sql-sorgulari-ve-kurulum-dogrulama.md](docs/10-sql-sorgulari-ve-kurulum-dogrulama.md) (DDL envanteri, örnek JOIN/rapor sorguları ve temiz kurulum doğrulaması) belgelerine bakın.

## ER diyagramı

Aşağıdaki diyagram okunabilirlik için yalnızca ilişkileri gösterir; öznitelikler çıkarılmıştır.

```mermaid
erDiagram
    kullanici ||--o| koordinator : "hesabıdır"
    kullanici ||--o| ogrenci : "hesabıdır"
    kullanici ||--o| firma : "hesabıdır"
    koordinator ||--o{ ogrenci : "danışmanıdır"
    sektor |o--o{ firma : "içerir"
    firma ||--o{ pozisyon : "açar"
    yetkinlik_kategori ||--o{ yetkinlik : "gruplar"
    yetkinlik_kategori ||--o{ yetkinlik_talebi : "önerilen kategori"
    firma ||--o{ yetkinlik_talebi : "gönderir"
    koordinator |o--o{ yetkinlik_talebi : "karar verir"
    yetkinlik |o--o| yetkinlik_talebi : "talepten oluşur"
    firma ||--o{ sektor_talebi : "gönderir"
    koordinator |o--o{ sektor_talebi : "karar verir"
    sektor |o--o| sektor_talebi : "talepten oluşur"
    pozisyon ||--o{ pozisyon_yetkinlik : "bekler"
    yetkinlik ||--o{ pozisyon_yetkinlik : "beklenir"
    seviye ||--o{ pozisyon_yetkinlik : "min seviye"
    onay_duzeyi ||--o{ pozisyon_yetkinlik : "min onay"
    ogrenci ||--o{ ogrenci_yetkinlik : "beyan eder"
    yetkinlik ||--o{ ogrenci_yetkinlik : "beyan edilir"
    seviye ||--o{ ogrenci_yetkinlik : "seviye"
    firma |o--o{ ogrenci_yetkinlik : "onaylar"
    ogrenci ||--o{ basvuru : "başvurur"
    pozisyon ||--o{ basvuru : "başvuru alır"
    basvuru ||--o| staj : "kabulde oluşur"
```

Alanlar, tipler ve anahtarlarla birlikte tam ER diyagramı (büyütmek için görsele tıklayın):

[![ER diyagramı](docs/er/er-diyagrami.png)](docs/er/er-diyagrami.png)

Gösterim: `||` tam olarak bir, `o|` sıfır veya bir, `o{` sıfır veya çok.

Alanlar, tipler ve anahtarlar için tam diyagram: [docs/er-diyagrami.md](docs/er-diyagrami.md). Kaynak dosya: [docs/er/er-diyagrami.dbml](docs/er/er-diyagrami.dbml) (dbdiagram.io'ya yüklenebilir).

## Teknoloji yığını

| Katman | Teknoloji | Kullanım amacı / nasıl kullanıldığı | Durum |
|---|---|---|---|
| Veri tabanı | PostgreSQL 16 | İlişkisel model, kısıtlar, PL/pgSQL trigger'lar, kısmi ve ifade indeksleri. Şema `db/schema.sql`, örnek veri `db/seed.sql`. | Kullanımda |
| Yerel ortam | Docker Compose | Tek komutla PostgreSQL kurulumu. İlk açılışta şema ve seed otomatik yüklenir; sağlık kontrolü yapılır. | Kullanımda |
| Şifre özeti | pgcrypto (bcrypt) | Seed'deki demo hesapların şifreleri bcrypt ile özetlenir. Uygulama da bcrypt kullanır (NFR-01). | Kullanımda |
| Backend | Node.js 24, TypeScript, Express 5 | `/api/v1` altında REST API; katmanlı yapı (route, service, repository), zod ile istek doğrulama, Türkçe alan bazlı hata modeli, pino ile yapılandırılmış log. | Kullanımda |
| Veri erişimi | node-postgres (pg), ham SQL | Yalnızca parametreli sorgular (`$1`, `$2`). ORM kullanılmaz; sorgular ve trigger/kısıtlar açıkça görünür kalır (NFR-02). Çok tablolu işlemler tek transaction içinde (NFR-05). | Kullanımda |
| Test | Vitest, Supertest | Birim testleri ve gerçek PostgreSQL'e karşı API entegrasyon testleri; her çalıştırmada ayrı `_test` veri tabanı sıfırdan kurulur. | Kullanımda |
| Frontend | React, Vite, TypeScript | Temel ekranlar, pozisyon araması, öğrenci filtresi, sektör karşılaştırması ve raporlar; filtre durumu adres çubuğunda, alan bazlı Türkçe hata yönetimi (`apps/web`). | Kullanımda |

Ham SQL tercih edilmesinin nedeni, JOIN sorgularının değerlendirmede ve bakımda açıkça açıklanabilmesi ve trigger ile CHECK kısıtlarının ORM modellerinde tam olarak temsil edilememesidir. TypeScript, API istek ve yanıt sözleşmelerini ile yetkinlik seviyesi, onay düzeyi gibi sabit değer kümelerini derleme zamanında denetlemek için seçilmiştir.

## Kurulum

### Önkoşullar

- Docker ve Docker Compose v2 (`docker compose` komutu)
- Node.js 24 ve npm
- Git

### Adımlar

```bash
git clone https://github.com/TedT002/hafta2.git
cd hafta2
cp .env.example .env
```

`.env` dosyasında `POSTGRES_PASSWORD` ve `APP_DB_PASSWORD` değerlerini birbirinden farklı, güçlü şifrelerle değiştirin. `POSTGRES_PASSWORD` şema ve seed sahibi `staj_admin` (süper kullanıcı) içindir; API ise en az yetkili `staj_app` rolüyle bağlanır, bu yüzden `APP_DB_PASSWORD` değeri `DATABASE_URL` satırındaki şifreyle AYNI olmalıdır. Onaltılık (hex) şifre URL kodlaması gerektirmez:

```bash
openssl rand -hex 24
```

Sonra veri tabanını başlatın:

```bash
docker compose up -d
docker compose ps
```

`docker compose ps` çıktısında `db` servisinin durumu `(healthy)` görünene kadar bekleyin. İlk açılışta şema ve seed yüklenirken durum önce `starting` olarak görünür.

İlk açılışta `db/roller.sh` (`APP_DB_PASSWORD` ile) `staj_app` rolünü oluşturur: yalnızca satır işlemleri (`SELECT/INSERT/UPDATE/DELETE`) yapabilir; tablo oluşturma/silme, `TRUNCATE` ve rol yönetimi yetkisi yoktur.

**Mevcut bir veri tabanında** (volume zaten kurulmuşsa, `docker compose down -v` yapmadan) rolü elle uygulayın; betik idempotenttir, parola değiştirmek için de aynı komut kullanılır:

```bash
docker compose exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\getenv app_sifre APP_DB_PASSWORD" -f -' < db/roller.sql
```

Veri tabanına bağlanmak için:

```bash
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Bu komut kullanıcı ve veri tabanı adını konteynerin ortam değişkenlerinden okur; `.env` değerlerini ayrıca girmeniz gerekmez.

Şema veya seed dosyası değiştiğinde ortamı sıfırlayın:

```bash
docker compose down -v
docker compose up -d
```

`-v` seçeneği veri birimini (volume) siler ve tüm verileri kaldırır. Şema ve seed betikleri yalnızca veri dizini boşken çalıştığı için değişikliklerin uygulanması bu sıfırlamayı gerektirir.

> **Not:** `db/schema.sql` değiştiğinde (ör. `git pull` sonrası) yukarıdaki sıfırlama yapılmazsa eski şema ve veri kalır. Örneğin İK-51 öncesi kurulmuş bir veri tabanında sonlanmış stajların başvuruları `kabul` durumunda kalır.

### API

Veri tabanı çalışırken:

```bash
npm install
npm run dev -w apps/api
```

API `http://127.0.0.1:3000/api/v1` adresinde açılır; `GET /api/v1/health` veri tabanı bağlantısını da denetler. Geliştirme sunucusu ayarları kök dizindeki `.env` dosyasından okur. Uç noktaların sözleşmeleri [docs/api/](docs/api/) altındadır (liste: [Belgeler](#belgeler)). Sağlık denetimi (`GET /health`), giriş/çıkış ve öğrenci ile firma kaydı dışındaki tüm uçlar oturum ister; oturum `POST /api/v1/oturum/giris` ile açılır. Kimlik doğrulama ve yetki kuralları: [docs/api/kimlik-ve-yetki-api.md](docs/api/kimlik-ve-yetki-api.md).

Derlenmiş sürüm:

```bash
npm run build -w apps/api
npm start -w apps/api
```

`npm start` `.env` dosyasını okumaz; değişkenler ortamdan verilmelidir.

**Üretim (`NODE_ENV=production`) önkoşulları** her başlatmada denetlenir; biri eksikse API Türkçe gerekçeyle başlamaz:

| Önkoşul | Nasıl sağlanır |
|---|---|
| Veri tabanı TLS'i doğrulanmış | `DATABASE_SSL=verify-full` ve `DATABASE_SSL_CA=<CA dosya yolu>` (ikisi de zorunlu; `DATABASE_URL` içinde `sslmode` vb. parametre kullanılamaz) |
| En az yetkili veri tabanı rolü | `DATABASE_URL` içinde `staj_app`: süper kullanıcı/`CREATEDB`/`CREATEROLE`/`REPLICATION`/`BYPASSRLS` olmayan, yetkili role üye olmayan, `public` şemada nesne sahibi olmayan ve `CREATE` yetkisi bulunmayan rol |
| Güvenli HTTP ayarları | `COOKIE_SECURE=false` olmamalı; `IZINLI_HOSTLAR` loopback dışı alan adı içermeli; `CORS_ORIGIN` yalnızca `https://` |
| Demo hesap yok | `db/seed.sql` yüklenmemiş (veya parolalar değiştirilmiş) |

Loopback dışı `HOST` (ör. `0.0.0.0`) yalnızca production'da, bu önkoşullarla kabul edilir; geliştirme ve testte reddedilir. Hız sınırı sayaçları süreç belleğinde tutulduğundan **tek API süreci** desteklenir. Ters vekil arkasında `TRUST_PROXY` (hop sayısı veya vekil IP/CIDR listesi) verilmelidir; aksi halde IP bazlı hız sınırı tüm kullanıcılar için tek kovaya düşer. Ayrıntı: [docs/api/kimlik-ve-yetki-api.md](docs/api/kimlik-ve-yetki-api.md) 4.8 ve 8.3. Bağımlılıklar `.github/dependabot.yml` ile haftalık taranır.

### Testler

Komutlar depo kök dizininden çalıştırılır:

| Komut | Kapsam |
|---|---|
| `npm test` | API birim ve entegrasyon testleri (Vitest + Supertest) |
| `npm run test:butunluk` · `test:guvenlik` · `test:kurulum` | Yalnızca veri bütünlüğü (P2-13), güvenli sorgu (P2-14) veya temiz kurulum ve performans testleri |
| `npm run test:ci` | Tüm API testleri ve JUnit çıktısı (`test-results/vitest-junit.xml`) |
| `npm run test:web` | Web arayüzü birim testleri |
| `npm run test:e2e` | Playwright uçtan uca API testleri; API'yi ayrı bir `_e2e` veri tabanıyla kendisi derleyip başlatır |
| `npm run test:ozet` | JUnit çıktılarından TC bazlı sonuç özeti (`test-results/tc-sonuclari.md`) |

API testleri `.env` içindeki `TEST_DATABASE_URL` ile çalışır; veri tabanı adı `_test` ile bitmek zorundadır. Test veri tabanı her çalıştırmada aynı PostgreSQL sunucusunda sıfırdan oluşturulur, geliştirme verisine dokunulmaz. Test planı, sonuçlar ve izlenebilirlik matrisi [docs/test/](docs/test/) ve [docs/09-izlenebilirlik.md](docs/09-izlenebilirlik.md) içindedir.

Kod kalitesi denetimleri:

```bash
npm run lint
npm run format:check
npm run typecheck   # API, web ve E2E çalışma alanlarının tip denetimi
```

### Web Arayüzü

API çalışırken web arayüzünü başlatmak için:

```bash
npm run dev -w apps/web
```

Arayüz `http://localhost:5173` adresinde açılır ve `/api` isteklerini `http://127.0.0.1:3000` adresindeki API sunucusuna yönlendirir. Açılışta giriş ekranı gelir; [demo hesaplarından](#demo-verisi) biriyle giriş yapılır. Öğrenci ve firma hesapları giriş ekranındaki kayıt bağlantısından da oluşturulabilir. Sekmeler ve sayfa içi işlemler oturumdaki role göre gösterilir; şifre, kullanıcı menüsündeki şifre değiştirme ekranından güncellenir.

> **Not:** `.env` içindeki `CORS_ORIGIN` web arayüzünün adresini (`http://localhost:5173`) içermelidir. İçermezse yazma istekleri `403 CSRF_GECERSIZ` ile reddedilir.

Derleme ve birim testleri için:

```bash
npm run build -w apps/web
npm test -w apps/web
```

Ekranların ve uçtan uca öğrenci kullanım akışının özeti: [docs/web/ekranlar-ve-akis.md](docs/web/ekranlar-ve-akis.md).

### Sık karşılaşılan durumlar

- **`POSTGRES_PASSWORD` hatası:** `.env` dosyası yoktur ya da değişken boştur. Compose, varsayılan şifre olmadan başlamaz.
- **Port çakışması:** Makinede 5432 kullanımdaysa `.env` içinde `POSTGRES_PORT` değerini (ör. `5433`) değiştirin ve `DATABASE_URL` içindeki portu da aynı yapın.
- **`healthy` olmuyor:** `docker compose logs db` ile hatayı inceleyin. Betikler `ON_ERROR_STOP=1` ile çalışır; hata sonrası `docker compose down -v` ile veri dizinini temizleyip yeniden başlatın. Aksi halde sunucu eksik kurulmuş veri dizinleriyle açılır.

## Demo verisi

`db/seed.sql` tamamen sentetiktir. Kişi adları, firma adları ve öğrenci numaraları uydurmadır; e-posta adresleri RFC 2606 ile ayrılmış `.example` alan adlarını kullanır. Seed, NFR-07 alt sınırlarını karşılayacak hacimde veri üretir: en az 200 öğrenci, 50 pozisyon ve 2000 öğrenci–yetkinlik kaydı. Kimlik değerleri dahil veri her kurulumda aynı üretilir; seed sonunda hacim ve eşleşme doğrulaması yapılır, eksik yükleme kurulumu durdurur.

Örnek hesaplar (her rolden biri):

| Rol | Kullanıcı adı |
|---|---|
| Koordinatör | `skaraca` |
| Firma | `bulutyazilim` |
| Öğrenci | `ogrenci001` |

Tüm demo hesapların şifresi aynıdır: `StajDemo2026!`

`ogrenci001` hesabı, Sektör Karşılaştırması ekranında sonuç veren örnek yetkinlik kayıtlarına sahiptir.

> **Uyarı:** Demo şifre ve hesaplar yalnızca yerel geliştirme içindir. Seed, paylaşılan veya yayındaki bir ortamda çalıştırılmamalıdır.

## Proje yapısı

```
.
├── .github/
│   ├── workflows/ci.yml           CI: lint ve tip denetimi, testler (PostgreSQL 16), uçtan uca (Playwright), güvenlik
│   └── pull_request_template.md   Pull request şablonu
├── apps/
│   ├── api/                       REST API (Express 5, TypeScript)
│   │   ├── src/                   route, service, repository katmanları; yapılandırma, hata modeli
│   │   └── test/                  birim ve entegrasyon testleri
│   └── web/                       Web arayüzü (React, Vite, TypeScript)
│       ├── src/                   api istemcisi, bileşenler, ekranlar ve doğrulama
│       └── test/                  istemci, doğrulama, URL durumu ve biçimlendirme birim testleri
├── db/
│   ├── queries/                   Rapor ve sektör karşılaştırma sorguları (parametreli; API çalışma anında okur)
│   ├── schema.sql                 PostgreSQL şeması (tablolar, kısıtlar, trigger'lar, indeksler)
│   └── seed.sql                   Sentetik demo verisi
├── docs/
│   ├── 01-kapsam-ve-vizyon.md     Problem, vizyon, kapsam
│   ├── 02-paydaslar-ve-personalar.md
│   ├── 03-kullanici-hikayeleri.md
│   ├── 05-gereksinimler.md        FR ve NFR
│   ├── 06-veri-sozlugu.md         Veri sözlüğü ve iş kuralları
│   ├── 07-iliskisel-sema.md       İlişkisel şema özeti
│   ├── 08-normalizasyon.md        Normalizasyon analizi (1NF–3NF)
│   ├── 09-izlenebilirlik.md       Gereksinim–test izlenebilirlik matrisi
│   ├── 10-sql-sorgulari-ve-kurulum-dogrulama.md  DDL envanteri, örnek JOIN/rapor sorguları ve kurulum doğrulaması
│   ├── 11-nihai-teslim-kontrolu.md  GitHub ve LMS nihai teslim kontrol listesi
│   ├── 12-kullanici-kilavuzu.md     Rol bazlı kullanıcı kılavuzu ve sorun giderme
│   ├── 13-teknik-rapor.md           Dönem sonu teknik proje raporu
│   ├── 14-sunum-ve-canli-demo.md    Ekip sunumu slayt planı ve canlı demo senaryosu
│   ├── er-diyagrami.md            ER diyagramı (ayrıntılı)
│   ├── er/                        ER kaynak dosyaları (Mermaid, DBML, PNG)
│   ├── api/                       API sözleşmeleri (CRUD, sorgu ve rapor, pozisyon, başvuru, öğrenci yetkinlik, kimlik ve yetki)
│   ├── web/                       Web arayüzü ekran ve kullanım akışı belgesi
│   ├── test/                      Test planı, test kayıtları, sonuç özeti ve demo senaryoları
│   ├── ekran-goruntuleri/         README'deki arayüz ekran görüntüleri
│   ├── docx/                      Analiz belgelerinin Word (.docx) sürümleri
│   └── ders/                      Resmî ders belgeleri (Markdown)
├── scripts/
│   └── test-sonuc-ozeti.mjs       JUnit çıktılarından TC bazlı sonuç özeti üretir
├── tests/
│   └── e2e/                       Playwright uçtan uca API testleri (ayrı npm çalışma alanı)
├── .editorconfig                  Biçim kuralları (UTF-8, LF, girinti)
├── .env.example                   Ortam değişkenleri örneği
├── .gitignore
├── docker-compose.yml             PostgreSQL servisi
├── package.json                   npm workspaces kökü; lint, format, test komutları
└── README.md
```

## Belgeler

| Belge | İçerik |
|---|---|
| [docs/01-kapsam-ve-vizyon.md](docs/01-kapsam-ve-vizyon.md) | Problem tanımı, vizyon, hedefler, kapsam içi ve dışı, yetkinlik doğrulama modeli, staj süreci |
| [docs/02-paydaslar-ve-personalar.md](docs/02-paydaslar-ve-personalar.md) | Paydaşlar, personalar, persona–işlev matrisi |
| [docs/03-kullanici-hikayeleri.md](docs/03-kullanici-hikayeleri.md) | Kullanıcı hikâyeleri ve kabul kriterleri |
| [docs/05-gereksinimler.md](docs/05-gereksinimler.md) | Fonksiyonel ve fonksiyonel olmayan gereksinimler, asgari kabul koşullarıyla eşleşme |
| [docs/06-veri-sozlugu.md](docs/06-veri-sozlugu.md) | Tablo ve alan tanımları, iş kuralları, ilişkiler, veri tipi kararları |
| [docs/07-iliskisel-sema.md](docs/07-iliskisel-sema.md) | Anahtarlar, ilişki matrisi, kısıtlar, indeksler, silme ilkesi |
| [docs/08-normalizasyon.md](docs/08-normalizasyon.md) | Normalizasyon: fonksiyonel bağımlılıklar, 1NF–3NF ve BCNF gerekçesi, türetilen veriler |
| [docs/10-sql-sorgulari-ve-kurulum-dogrulama.md](docs/10-sql-sorgulari-ve-kurulum-dogrulama.md) | Şema (DDL) envanteri, örnek JOIN/rapor sorguları ve temiz kurulum doğrulaması (P2-17) |
| [docs/er-diyagrami.md](docs/er-diyagrami.md) | ER diyagramı, varlıklar, kardinaliteler, aday anahtarlar |
| [docs/er/er-diyagrami.dbml](docs/er/er-diyagrami.dbml) | ER diyagramının dbdiagram.io kaynağı |
| [docs/er/er-diyagrami.png](docs/er/er-diyagrami.png) | Alanlar ve anahtarlarla tam ER diyagramı görseli |
| [docs/docx/](docs/docx/) | 01–08 belgeleri ve ER diyagramının Word (.docx) sürümleri (Markdown'dan üretilmiştir) |
| [docs/ders/README.md](docs/ders/README.md) | Ders belgeleri dizini |
| [docs/ders/teknik-dokuman.md](docs/ders/teknik-dokuman.md) | Resmî teknik proje dokümanı |
| [docs/ders/eylem-plani.md](docs/ders/eylem-plani.md) | 4 haftalık eylem planı ve görev tanımları |
| [docs/ders/degerlendirme-ve-formlar.md](docs/ders/degerlendirme-ve-formlar.md) | Puanlama rubriği, teslim kontrol listesi, akran değerlendirme formu |
| [docs/api/crud-api.md](docs/api/crud-api.md) | CRUD API sözleşmesi: uç noktalar, hata modeli, güvenlik, test stratejisi (P2-09) |
| [docs/api/sorgu-ve-rapor-api.md](docs/api/sorgu-ve-rapor-api.md) | Sorgu, filtreleme ve rapor API sözleşmesi: çoklu tablo sorguları, sektör karşılaştırması, raporlar (P2-11, P2-12) |
| [docs/api/pozisyon-yonetimi-api.md](docs/api/pozisyon-yonetimi-api.md) | Pozisyon oluşturma, güncelleme, pasifleştirme ve yetkinlik beklentisi uçları |
| [docs/api/basvuru-ve-kayit-api.md](docs/api/basvuru-ve-kayit-api.md) | Başvuru oluşturma, geri çekme, firma kabul/ret ve öğrenci kaydı uçları |
| [docs/api/ogrenci-yetkinlik-api.md](docs/api/ogrenci-yetkinlik-api.md) | Öğrenci yetkinlik kayıtları ve koordinatör onay uçları |
| [docs/api/kimlik-ve-yetki-api.md](docs/api/kimlik-ve-yetki-api.md) | Kimlik doğrulama ve yetkilendirme sözleşmesi: oturum, CSRF, hız sınırı, rol ve sahiplik kuralları (#22) |
| [docs/web/ekranlar-ve-akis.md](docs/web/ekranlar-ve-akis.md) | Temel web ekranları, uçtan uca öğrenci akışı ve hata yönetimi (P2-10) |
| [docs/09-izlenebilirlik.md](docs/09-izlenebilirlik.md) | Gereksinim–test izlenebilirlik matrisi: FR → AC → TC → sonuç (P2-16) |
| [docs/11-nihai-teslim-kontrolu.md](docs/11-nihai-teslim-kontrolu.md) | GitHub ve LMS nihai teslim kontrol listesi, sürüm etiketi prosedürü, bireysel katkı kanıtı (P2-20) |
| [docs/12-kullanici-kilavuzu.md](docs/12-kullanici-kilavuzu.md) | Rol bazlı kullanıcı kılavuzu, ekran görüntüleri ve hata çözüm rehberi (P2-18) |
| [docs/13-teknik-rapor.md](docs/13-teknik-rapor.md) | Kapsam, mimari, ER, normalizasyon, sorgular, güvenlik ve test sonuçlarıyla teknik rapor (P2-18) |
| [docs/14-sunum-ve-canli-demo.md](docs/14-sunum-ve-canli-demo.md) | 12 slaytlık sunum planı, konuşmacı dağılımı, canlı demo akışı ve soru–cevap notları (P2-19) |
| [docs/test/00-test-plani.md](docs/test/00-test-plani.md) | Test planı, TC kimlik düzeni ve test ortamı |
| [docs/test/01-p2-13-butunluk-test-kayitlari.md](docs/test/01-p2-13-butunluk-test-kayitlari.md) | Veri bütünlüğü test kayıtları (P2-13) |
| [docs/test/02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md](docs/test/02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md) | Güvenli sorgu ve veri minimizasyonu denetimi (P2-14) |
| [docs/test/03-p2-15-entegrasyon-turu-raporu.md](docs/test/03-p2-15-entegrasyon-turu-raporu.md) | Uçtan uca entegrasyon turu raporu (P2-15) |
| [docs/test/04-hata-kayitlari.md](docs/test/04-hata-kayitlari.md) | Hata ve eksik özellik kayıtları |
| [docs/test/05-test-sonuc-ozeti.md](docs/test/05-test-sonuc-ozeti.md) | Test sonuç özeti |
| [docs/test/06-demo-dogrulama-senaryolari.md](docs/test/06-demo-dogrulama-senaryolari.md) | Demoda gösterilecek test senaryoları (P2-19) |

## Geliştirme süreci

1. Her iş bir issue ile tanımlanır.
2. Çalışma dalı `feature/<görev-kodu>-<kısa-ad>` biçiminde açılır.
3. Commit mesajları [Conventional Commits](https://www.conventionalcommits.org/tr/v1.0.0/) biçimindedir. Örnek: `feat(api): firma CRUD uç noktalarını ekle`
4. Pull request açılır; açıklamasına `Closes #<issue-no>` yazılır. Şablon: `.github/pull_request_template.md`.
5. Pull request ekip lideri tarafından incelenir; bulgular PR'a yorum olarak yazılır.
6. CI'daki dört zorunlu kontrol (**Lint ve tip denetimi**, **Test (PostgreSQL 16)**, **E2E (Playwright)**, **Güvenlik**) geçtikten sonra squash merge ile birleştirilir ve dal silinir.

Haftalık milestone'lar (Hafta 1–4) ve `rol: *` etiketleri ile görevin sorumlu rolü işaretlenir. `main` dalı korumalıdır: doğrudan push yapılamaz, değişiklikler yalnızca zorunlu kontrolleri geçen pull request'lerle girer.

## Ekip

| Ad Soyad | GitHub | Rol |
|---|---|---|
| Tarık Kılıç | [@TedT002](https://github.com/TedT002) | Lider, geliştirici |
| Tahir Taş | [@rumeyus](https://github.com/rumeyus) | Analist, geliştirici |
| Nilay Sezin Yalçın | [@nilaysezinyalcin-collab](https://github.com/nilaysezinyalcin-collab) | Test ve kalite, geliştirici |
| Leyla Kurt | [@lilahoshi](https://github.com/lilahoshi) | Dokümantasyon ve sunum, geliştirici |

## Lisans

Bu depo ders kapsamında hazırlanmıştır; eğitim amaçlıdır.
