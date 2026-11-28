# 05 — Fonksiyonel ve Fonksiyonel Olmayan Gereksinimler

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v0.6 (taslak, ekip incelemesine açık)
**Hazırlayan:** Analist — Tahir TAŞ
**Tarih:** 26.11.2026
**İlgili görev:** P2-02 — Fonksiyonel/fonksiyonel olmayan gereksinimleri oluştur

**Kaynaklar:** `03-kullanici-hikayeleri.md`, `06-veri-sozlugu.md`

**Kurallar**

- Her FR tek bir yeteneği tanımlar ve "Sistem, … -meli/-malı" kalıbıyla yazılır.
- Her FR'nin gözlenebilir kabul kriteri vardır; ayrıntılı Given–When–Then senaryoları ilgili kullanıcı hikâyesindedir (AC-xx.y).
- Her NFR ölçülebilir bir hedef ve doğrulama yöntemi içerir.
- Öncelik (MoSCoW): **M** olmazsa olmaz · **S** olmalı · **C** zaman kalırsa
- Kimlik zinciri: US-xx → **FR-xx** → TC-xx (`09-izlenebilirlik.md`)
- FR-29 ve sonrası v0.3'te eklenmiştir; mevcut numaralar korunmak için ilgili bölümlerin sonuna yerleştirilmiştir.

---

## 1. Fonksiyonel gereksinimler (FR)

### 1.1 Hesap ve erişim

| ID | Gereksinim | Öncelik | Kaynak | Kabul kriteri | Tablolar |
|---|---|---|---|---|---|
| FR-01 | Sistem, kullanıcıların kullanıcı adı ve şifreyle giriş ve çıkış yapmasını sağlamalıdır. | M | US-01 | Doğru bilgilerle giriş rol ana sayfasına yönlendirir; hatalı bilgide alan belirtmeyen genel hata verilir; pasif hesap giriş yapamaz (AC-01.1–01.3). | kullanici |
| FR-02 | Sistem, her rolün yalnızca kendi yetkisindeki ekranlara ve verilere erişmesini sağlamalıdır. | M | US-01, US-09, US-15, US-18 | Bir rolün başka rolün sayfasına veya başka bir kullanıcının verisine doğrudan adresle erişimi engellenir (AC-01.4, AC-09.4, AC-15.5, AC-18.4). | kullanici |
| FR-03 | Sistem, giriş yapmış kullanıcının mevcut şifresini doğrulayarak şifresini değiştirmesini sağlamalıdır. | M | US-02 | Yanlış mevcut şifre, 8 karakterden kısa veya eşleşmeyen yeni şifre reddedilir; başarılı değişiklikte yeni şifre yalnızca hash olarak saklanır (AC-02.1–02.4). | kullanici |
| FR-04 | Sistem, öğrenci ve firma kullanıcılarının kendi hesaplarını oluşturmasını sağlamalıdır; öğrenciye en az öğrencisi olan aktif koordinatör otomatik atanır, firma kaydında sektör istenmez. Kayıt formunda koordinatör rolü bulunmaz. | M | US-25 | Kayıt sonrası kullanıcı giriş yapabilir; hesap ve rol profili tek işlemde oluşur; öğrenci en az öğrencili koordinatöre atanır; kullanılmış kullanıcı adı/e-posta/öğrenci no/firma adı reddedilir; aktif koordinatör yoksa öğrenci kaydı yapılamaz; kayıt formunda koordinatör rolü yoktur (AC-25.1–25.6). | kullanici, ogrenci, firma, koordinator |
| FR-37 | Sistem, koordinatörün geçici şifreyle yeni koordinatör hesabı oluşturmasını; yeni koordinatörün ilk girişte şifresini değiştirmeden başka işlem yapamamasını sağlamalıdır. | M | US-34 | Oluşturulan koordinatör geçici şifreyle giriş yapınca şifre değiştirme ekranına yönlendirilir; değiştirmeden diğer sayfalara erişemez (AC-34.1–34.3). | kullanici, koordinator |
| FR-38 | Sistem, koordinatörün öğrenci, firma ve koordinatör hesaplarını pasifleştirip yeniden aktifleştirmesini sağlamalıdır; koordinatör kendi hesabını ve bağlı öğrencisi olan bir koordinatörü pasifleştiremez. | S | US-35 | Pasifleştirilen hesap giriş yapamaz, yeniden aktifleştirilince yapabilir; kendi hesabını ve öğrencisi olan koordinatörü pasifleştirme denemesi reddedilir; pasifleşen firmanın pozisyonları kapanır, pasifleşen öğrencinin bekleyen başvuruları geri çekilir (AC-35.1–35.5). | kullanici |
| FR-42 | Sistem, her rolün ana sayfasında bekleyen işleri sayı olarak göstermeli ve sektörü boş olan firmaya sektör seçimi uyarısı vermelidir. | S | US-39, US-14 | Sayaçlar veri tabanındaki güncel durumla eşleşir; firma sektörünü seçince uyarı kaybolur (AC-39.1–39.4, AC-14.4). | (sorgu; tablo yok) |

### 1.2 Öğrenci profili ve yetkinlikler

| ID | Gereksinim | Öncelik | Kaynak | Kabul kriteri | Tablolar |
|---|---|---|---|---|---|
| FR-05 | Sistem, öğrencinin profil bilgilerini ve hakkımda metnini düzenlemesini sağlamalıdır. | M | US-03 | Güncelleme profilde görünür; 2000 karakteri aşan metin reddedilir; öğrenci koordinatörünü değiştiremez (AC-03.1–03.3). | ogrenci |
| FR-06 | Sistem, öğrencinin ortak havuzdan yetkinlik ve seviye seçerek profiline kayıt eklemesini sağlamalıdır. | M | US-04 | Yeni kayıt `beyan` durumunda listelenir; serbest metin yetkinlik girilemez; seviye tanımları seçim sırasında görünür; kanıt boş bırakılabilir (AC-04.1–04.4). | ogrenci_yetkinlik, yetkinlik, seviye |
| FR-07 | Sistem, bir yetkinliğe yalnızca mevcut en yüksek **sayılan** (reddedilmemiş) seviyeden daha yüksek seviyeli yeni kayıt eklenmesine izin vermeli ve mevcut kayıtların düzenlenmesine izin vermemelidir. | M | US-05 | Orta kaydı varken İleri eklenir ve iki kayıt ayrı görünür; İleri varken Orta, Orta varken tekrar Orta reddedilir; reddedilmiş İleri kaydı Orta eklenmesine engel olmaz; kayıtta düzenleme seçeneği yoktur (AC-05.1–05.5). | ogrenci_yetkinlik |
| FR-08 | Sistem, öğrencinin yalnızca onaylanmamış yetkinlik kayıtlarını silmesine izin vermelidir. | M | US-06 | `beyan`, `bekliyor`, `reddedildi` kayıtlar silinir; koordinatör veya firma onaylı kayıt silinemez (AC-06.1–06.2). | ogrenci_yetkinlik |
| FR-09 | Sistem, öğrencinin `beyan` durumundaki tüm kayıtlarını tek işlemle koordinatörüne onaya göndermesini sağlamalıdır. | M | US-07 | Gönderimde yalnızca `beyan` kayıtlar `bekliyor` olur; diğer kayıtlar değişmez; gönderilecek kayıt yoksa bilgi mesajı verilir (AC-07.1–07.4). | ogrenci_yetkinlik |
| FR-10 | Sistem, öğrencinin profiline yalnızca PDF biçiminde ve en fazla 5 MB büyüklüğünde CV yüklemesini sağlamalıdır. | C | US-08 | Geçerli PDF yüklenince profilde bağlantı görünür; başka biçim veya büyük dosya reddedilir; yeni yükleme eskisinin yerini alır (AC-08.1–08.3). | ogrenci |
| FR-29 | Sistem, öğrencinin yetkinlik profilini özetleyen bir görünüm sunmalıdır: her yetkinliğin sayılan en yüksek seviyesi ve onay düzeyi, kategori bazında yetkinlik sayısı, onay durumu dağılımı. Koordinatör bağlı öğrencileri için aynı özeti görebilmelidir. | M | US-26 | Özet, öğrencinin kayıtlarıyla tutarlıdır; reddedilmiş kayıtlar en yüksek seviye hesabına katılmaz (AC-26.1–26.3). | ogrenci_yetkinlik, yetkinlik, yetkinlik_kategori, seviye |
| FR-32 | Sistem, öğrencinin yetkinlik kayıtlarının koordinatör ve firma onay durumlarını, karar veren firmayı ve ret gerekçelerini görüntülemesini sağlamalıdır. | M | US-29 | Her kayıtta iki onay durumu ayrı gösterilir; reddedilen kayıtta gerekçe görünür; yeniden onay için kayıt silinip tekrar eklenir (AC-29.1–29.3). | ogrenci_yetkinlik, firma |

### 1.3 Doğrulama

| ID | Gereksinim | Öncelik | Kaynak | Kabul kriteri | Tablolar |
|---|---|---|---|---|---|
| FR-11 | Sistem, koordinatörün kendisine bağlı öğrencilerin `bekliyor` durumundaki yetkinlik kayıtlarını tek tek onaylamasını veya gerekçe yazarak reddetmesini sağlamalıdır. | M | US-09 | Onayda durum `onaylandi` olur ve tarih kaydedilir; gerekçesiz ret engellenir; başka koordinatörün öğrencisine erişilemez; seviye değiştirilemez (AC-09.1, 09.2, 09.4, 09.5). | ogrenci_yetkinlik |
| FR-12 | Sistem, koordinatörün bir öğrencinin bekleyen tüm kayıtlarını tek işlemle onaylamasını sağlamalıdır. | M | US-09 | "Tümünü onayla" ile öğrencinin bekleyen kayıtlarının tamamı `onaylandi` olur (AC-09.3). | ogrenci_yetkinlik |
| FR-13 | Sistem, firmanın yalnızca kendisinde `devam_ediyor` veya `tamamlandi` durumunda stajı olan öğrencilerin yetkinlik kayıtlarını onaylamasını veya gerekçe yazarak reddetmesini sağlamalıdır. | S | US-10 | Uygun stajı olan öğrencinin kaydı koordinatör onayı aranmadan firma onaylı olur ve firma adıyla gösterilir; stajı olmayan veya `planlandi` stajlı öğrencide işlem reddedilir; gerekçesiz ret engellenir; firmanın reddettiği kayıt koordinatör onaylı olsa da sayılmaz (AC-10.1–10.5). | ogrenci_yetkinlik, staj, basvuru, pozisyon |
| FR-40 | Sistem, koordinatörün kendisine bağlı öğrencinin kayıtlarındaki koordinatör kararını (onay veya ret) geri almasını sağlamalıdır; geri alınan kayıt `bekliyor` durumuna döner. | S | US-37 | Geri almada durum `bekliyor` olur, tarih ve gerekçe temizlenir; kayıt yeniden karar verilebilir hale gelir (AC-37.1–37.2). | ogrenci_yetkinlik |
| FR-41 | Sistem, firmanın yalnızca kendi verdiği firma kararını (onay veya ret) geri almasını sağlamalıdır; geri alınan kaydın firma durumu `yok` olur. | S | US-38 | Firma kendi kararını geri alır; başka firmanın kararını geri alma denemesi reddedilir (AC-38.1–38.2). | ogrenci_yetkinlik |
| FR-34 | Sistem, koordinatörün kendisine bağlı öğrencinin tam profilini (kişisel bilgiler, hakkımda, CV, tüm yetkinlik kayıtları ve kanıtları, başvuru ve staj geçmişi) görüntülemesini sağlamalıdır. | M | US-31 | Onay ekranından öğrenci profiline geçilebilir; başka koordinatörün öğrencisinin tam profili açılmaz (AC-31.1–31.2). | ogrenci, ogrenci_yetkinlik, basvuru, staj |
| FR-36 | Sistem, firmanın yalnızca kendi pozisyonlarına başvurmuş öğrencilerin profilini (hakkımda, CV, yetkinlik kayıtları ve onay durumları) görüntülemesini sağlamalıdır. | M | US-33 | Başvuran öğrencinin profili açılır; başvurmamış öğrencinin profiline erişim engellenir (AC-33.1–33.2). | ogrenci, ogrenci_yetkinlik, basvuru, pozisyon |

### 1.4 Yetkinlik sözlüğü, sektör ve firma

| ID | Gereksinim | Öncelik | Kaynak | Kabul kriteri | Tablolar |
|---|---|---|---|---|---|
| FR-14 | Sistem, koordinatörün yetkinlik, yetkinlik kategorisi ve sektör kayıtlarını oluşturmasını, listelemesini, güncellemesini ve silmesini sağlamalıdır. | M | US-11 | Yeni kayıt listede görünür; aynı adlı kayıt reddedilir; kullanımdaki kayıt silinemez ve kullanım bilgisi gösterilir; diğer roller doğrudan değişiklik yapamaz (AC-11.1–11.4). | yetkinlik, yetkinlik_kategori, sektor |
| FR-15 | Sistem, firmanın havuzda olmayan bir yetkinlik (ad, kategori, gerekçe) veya listede olmayan bir sektör (ad, gerekçe) için koordinatöre talep göndermesini ve taleplerinin durumunu izlemesini sağlamalıdır. | S | US-12 | Talep `beklemede` oluşur; firma kendi taleplerinin durumunu ve ret gerekçesini görür (AC-12.1–12.3). | yetkinlik_talebi, sektor_talebi |
| FR-16 | Sistem, koordinatörün yetkinlik ve sektör taleplerini onaylamasını veya gerekçe yazarak reddetmesini sağlamalıdır; onaylanan yetkinlik havuza, sektör listeye eklenir ve sektörü boş olan talep sahibi firmaya bu sektör atanır. | S | US-13 | Onayda kayıt eklenir ve talebe bağlanır; sektör talebinde firmanın boş sektörü doldurulur; ret durumunda liste değişmez; var olan adla gelen talep onaylanamaz (AC-13.1–13.4). | yetkinlik_talebi, sektor_talebi, yetkinlik, sektor, firma |
| FR-17 | Sistem, firmanın kendi profil bilgilerini güncellemesini ve sektörünü tanımlı sektörlerden seçmesini sağlamalıdır; sektörü seçilmemiş firma pozisyon açamaz. | M | US-14 | Güncellemeler profilde görünür; sektör yalnızca listeden seçilir; başka firmanın adı kullanılamaz; sektör boşken pozisyon oluşturma engellenir (AC-14.1–14.5). | firma, sektor |
| FR-35 | Sistem, koordinatörün kendi profil bilgilerini (ad, soyad, unvan, bölüm) güncellemesini sağlamalıdır. | S | US-32 | Güncellemeler profilde görünür; zorunlu alanlar boş bırakılamaz (AC-32.1). | koordinator |
| FR-39 | Sistem, koordinatörün bir öğrenciyi başka bir aktif koordinatöre aktarmasını sağlamalıdır. | S | US-36 | Aktarılan öğrenci yeni koordinatörün listesinde görünür, eskisinde görünmez; bekleyen onayları yeni koordinatöre geçer; pasif koordinatöre aktarma reddedilir (AC-36.1–36.3). | ogrenci, koordinator |

### 1.5 Pozisyon, başvuru ve staj

| ID | Gereksinim | Öncelik | Kaynak | Kabul kriteri | Tablolar |
|---|---|---|---|---|---|
| FR-18 | Sistem, firmanın kendi pozisyonlarını oluşturmasını, listelemesini, güncellemesini ve pasifleştirmesini sağlamalıdır. | M | US-15 | Yeni pozisyon aktif listelenir; pasif pozisyon aramalarda görünmez, başvuru almaz ve beklemedeki başvuruları "Pozisyon kapatıldı" açıklamasıyla reddedilir; başka firmanın pozisyonu düzenlenemez (AC-15.1, 15.4, 15.5). | pozisyon |
| FR-19 | Sistem, firmanın bir pozisyon için gerekli yetkinlikleri minimum seviye, minimum onay düzeyi ve önem (zorunlu/tercih) bilgisiyle tanımlamasını sağlamalıdır. | M | US-15 | Eklenen beklenti pozisyon detayında görünür; aynı yetkinlik bir pozisyona iki kez eklenemez (AC-15.2–15.3). | pozisyon_yetkinlik, onay_duzeyi |
| FR-20 | Sistem, öğrencinin aktif bir pozisyona başvurmasını ve karar verilmemiş başvurusunu geri çekmesini sağlamalıdır; aynı pozisyona, önceki başvurusu reddedildiyse veya geri çekildiyse yeniden başvurabilmelidir. | M | US-16 | Başvuru `beklemede` oluşur; beklemede veya kabul edilmiş başvuru varken aynı pozisyona yeni başvuru reddedilir; ret/geri çekme sonrası yeniden başvuru kabul edilir; pasif pozisyona başvuru reddedilir; başvuru öncesinde boşluk analizi görüntülenebilir (AC-16.1–16.6). | basvuru, pozisyon |
| FR-21 | Sistem, firmanın kendi pozisyonlarına gelen başvuruları kabul veya ret etmesini; kabulde aynı işlemde `planlandi` durumunda staj kaydı oluşturmasını sağlamalıdır. | M | US-17 | Kabulde başvuru `kabul` olur ve staj oluşur; ret durumunda staj oluşmaz; firma yalnızca kendi başvurularını ve boşluk özetini görür; öğrenci ve koordinatör doğrudan staj oluşturamaz (AC-17.1–17.4). | basvuru, staj |
| FR-22 | Sistem, firmanın kendi stajlarının durumunu (`planlandi` → `devam_ediyor` → `tamamlandi` / `iptal`) ve tarihlerini güncellemesini sağlamalıdır. Stajlar silinmez, iptal edilir. | M | US-18 | Durum geçişleri kaydedilir; başlangıçtan önceki bitiş tarihi reddedilir; başka firmanın stajı güncellenemez (AC-18.1–18.4). | staj |
| FR-23 | Sistem, koordinatörün kendisine bağlı öğrencilerin başvurularını ve stajlarını duruma göre filtreleyerek listelemesini sağlamalıdır. | S | US-19 | Yalnızca bağlı öğrencilerin kayıtları listelenir; durum filtresi çalışır (AC-19.1–19.2). | basvuru, staj, ogrenci |
| FR-31 | Sistem, öğrencinin kendi başvurularını durumları, karar tarihleri ve firma açıklamalarıyla listelemesini sağlamalıdır. | M | US-28 | Tüm başvurular (geçmiş dahil) listelenir; reddedilen başvuruda firma açıklaması görünür; kabul edilenlerde staj durumu görünür (AC-28.1–28.3). | basvuru, staj, pozisyon, firma |
| FR-33 | Sistem, kullanıcıların aktif pozisyonların detayını (açıklama, beklenen yetkinlikler, seviye ve onay şartları) ve ilgili firmanın profilini görüntülemesini sağlamalıdır. | M | US-30 | Pozisyon detayında tüm beklentiler ve firma bilgileri görünür; pasif pozisyon detayı öğrenciye listelenmez (AC-30.1–30.2). | pozisyon, pozisyon_yetkinlik, firma, sektor |

### 1.6 Analiz, filtreleme ve raporlar

| ID | Gereksinim | Öncelik | Kaynak | Kabul kriteri | Tablolar |
|---|---|---|---|---|---|
| FR-24 | Sistem, seçilen öğrenci ve pozisyon için her beklentiyi "Karşılanıyor", "Onay yetersiz", "Seviye yetersiz" veya "Eksik" olarak sınıflandıran boşluk analizi üretmelidir. | M | US-20 | Veri sözlüğü 3.5'teki kurala göre örnek veride dört sonucun dördü doğru üretilir; reddedilmiş kayıt sayılmaz; tercih beklentileri ayrı gösterilir; zorunlu beklenti karşılama özeti verilir (AC-20.1–20.4). | ogrenci_yetkinlik, pozisyon_yetkinlik, yetkinlik, seviye, onay_duzeyi |
| FR-25 | Sistem, pozisyonların sektör, firma, yetkinlik, seviye, çalışma şekli ve şehre göre tek başına veya birlikte filtrelenmesini sağlamalıdır. | M | US-21 | Her filtre yalnızca koşulu sağlayan pozisyonları getirir; birleşik filtreler tüm koşulları sağlar; sonuç yoksa bilgi mesajı verilir (AC-21.1–21.4). | pozisyon, firma, sektor, pozisyon_yetkinlik |
| FR-26 | Sistem, koordinatörün bağlı öğrencilerini yetkinlik, minimum seviye ve minimum onay düzeyine göre filtrelemesini sağlamalıdır. | M | US-22 | Yalnızca koşulu sağlayan kaydı olan ve koordinatöre bağlı öğrenciler listelenir (AC-22.1–22.2). | ogrenci, ogrenci_yetkinlik |
| FR-27 | Sistem, aktif pozisyonlarda en çok talep edilen yetkinlikleri pozisyon sayısına göre sıralayan ve sektöre göre filtrelenebilen bir rapor sunmalıdır. | M | US-23 | Yetkinlikler pozisyon sayısına göre azalan sıralanır; sektör filtresi uygulanır; en sık istenen minimum seviye gösterilir; pasif pozisyonlar sayılmaz (AC-23.1–23.4). | pozisyon_yetkinlik, pozisyon, firma, sektor, yetkinlik |
| FR-28 | Sistem, koordinatöre bağlı öğrencilerinin seçilen bir pozisyonun zorunlu beklentilerini veya seçilen bir sektörün beklenen yetkinliklerini (İK-41) karşılama durumunu yetkinlik bazında özetleyen bir rapor sunmalıdır. | M | US-24 | Her beklenti için "karşılayan / toplam öğrenci" gösterilir; en çok eksik olan üstte yer alır; yetkinliğe tıklanınca eksik öğrenciler listelenir; pozisyon veya sektör seçilebilir (AC-24.1–24.4). | ogrenci, ogrenci_yetkinlik, pozisyon_yetkinlik, pozisyon, firma |
| FR-30 | Sistem, öğrencinin yetkinliklerini seçilen sektörün beklenen yetkinlikleriyle (İK-41 – İK-44) karşılaştırmalıdır: her beklenen yetkinlik için geçtiği pozisyon oranı, beklenen seviye ve "Karşılanıyor / Seviye yetersiz / Eksik" sonucu gösterilir. | M | US-27 | Örnek veride %30 eşiğini geçen yetkinlikler doğru belirlenir; sonuçlar kurala uygundur; sektörde aktif pozisyon yoksa bilgi mesajı verilir (AC-27.1–27.4). | sektor, firma, pozisyon, pozisyon_yetkinlik, ogrenci_yetkinlik, seviye |

**Toplam:** 42 FR (M: 31 · S: 10 · C: 1)

---

## 2. Fonksiyonel olmayan gereksinimler (NFR)

| ID | Kategori | Gereksinim | Ölçüt / hedef | Doğrulama yöntemi |
|---|---|---|---|---|
| NFR-01 | Güvenlik | Şifreler yalnızca güçlü bir tek yönlü algoritmayla (bcrypt veya argon2) hash'lenerek saklanmalıdır. | Veri tabanında düz metin şifre sayısı: 0 | `kullanici` tablosunun incelenmesi; kod incelemesi |
| NFR-02 | Güvenlik | Kullanıcı girdileri SQL metnine doğrudan eklenmemeli; tüm sorgular parametreli olmalıdır. | String birleştirmeyle kurulan sorgu sayısı: 0; SQL enjeksiyon denemeleri (`' OR '1'='1` vb.) başarısız | Kod incelemesi; negatif test |
| NFR-03 | Güvenlik | Yetkilendirme sunucu tarafında yapılmalı; arayüzde gizlenen işlemler doğrudan istekle de çalıştırılamamalıdır. | Rol dışı doğrudan isteklerin tamamı reddedilir (HTTP 403 veya giriş sayfasına yönlendirme) | Negatif test (FR-02) |
| NFR-04 | Veri bütünlüğü | Bütünlük kuralları yalnızca arayüzde değil, veri tabanı düzeyinde de (PK, FK, UNIQUE, NOT NULL, CHECK) uygulanmalıdır. | Veri sözlüğünde `DB` olarak işaretli kuralların tamamı şemada tanımlı; doğrudan SQL ile geçersiz kayıt eklenemez | Doğrudan SQL ile negatif bütünlük testleri (geçersiz FK, boş zorunlu alan, tekrar kayıt) |
| NFR-05 | Veri bütünlüğü | Birden fazla tabloyu değiştiren işlemler (kayıt: kullanıcı + rol profili, sektör talebi onayı + firma sektörü, pozisyon/hesap pasifleştirme + başvurular, başvuru kabulü + staj oluşturma, talep onayı + yetkinlik ekleme, toplu onay) tek bir transaction içinde yapılmalıdır. | İşlemin herhangi bir adımı başarısız olursa hiçbir değişiklik kalıcı olmaz | Hata enjekte edilerek yapılan test |
| NFR-06 | Veri bütünlüğü | Geçmişi olan kayıtlar (kullanıcı, öğrenci, firma, pozisyon) fiziksel olarak silinmemeli, pasifleştirilmelidir; silme davranışları veri sözlüğü Bölüm 4'e uygun olmalıdır. | İlişkili kaydı olan bir firma veya öğrencinin silinmesi denendiğinde işlem reddedilir; pasifleştirme sonrası geçmiş kayıtlar korunur | Negatif test |
| NFR-07 | Performans | Boşluk analizi, filtreleme ve rapor ekranları makul veri hacminde hızlı yanıt vermelidir. | Seed veri seti (en az 200 öğrenci, 50 pozisyon, 2000 öğrenci–yetkinlik kaydı) ile her ekran 2 saniyenin altında yanıt verir | Ölçüm; gerekirse `EXPLAIN ANALYZE` ve indeks eklenmesi |
| NFR-08 | Kullanılabilirlik | Hatalı veya eksik girişlerde kullanıcıya Türkçe, alan bazında ve ne yapması gerektiğini söyleyen hata mesajı gösterilmelidir; teknik hata metinleri (SQL hataları vb.) kullanıcıya gösterilmemelidir. | Tüm form doğrulama senaryolarında açıklayıcı mesaj görünür; hiçbir senaryoda ham veri tabanı hatası görünmez | Negatif test; ekran incelemesi |
| NFR-09 | Gizlilik | Sistemde yalnızca sentetik/anonim veri kullanılmalıdır; kişisel veri minimum düzeyde tutulmalıdır (T.C. kimlik no, telefon, adres tutulmaz). | Seed verisinde gerçek kişiye ait veri yok; şemada belirtilen alanlar dışında kişisel alan yok | Seed ve şema incelemesi |
| NFR-10 | Kurulabilirlik | Uygulama, README'deki adımlar izlenerek temiz bir ortamda kurulabilmelidir. | Projeyi ilk kez gören bir ekip üyesi `schema.sql` + `seed.sql` + README ile uygulamayı 15 dakika içinde çalıştırır | Temiz ortamda kurulum denemesi (P2-17) |
| NFR-11 | Uyumluluk | Arayüz güncel masaüstü tarayıcılarda çalışmalıdır. | Chrome ve Firefox'un güncel sürümlerinde tüm "M" öncelikli senaryolar tamamlanır | Manuel test |

**Toplam:** 11 NFR

---

## 3. Asgari kabul koşullarıyla eşleşme

| Proje belgesindeki koşul | Karşılayan gereksinimler |
|---|---|
| İlişkisel veri tabanı kullanılmalıdır | Tüm FR'ler (PostgreSQL) |
| ER diyagramı bulunmalıdır | P2-04 çıktısı (gereksinim değil, teslim) |
| CRUD işlemleri çalışmalıdır (staj, firma, yetkinlik) | Staj: FR-21, FR-22 · Firma: FR-04 (oluşturma), FR-17 · Yetkinlik: FR-14 · Pozisyon: FR-18 |
| En az bir çoktan çoğa ilişki uygulamada kullanılmalıdır | FR-06 (öğrenci–yetkinlik), FR-19 (pozisyon–yetkinlik), FR-20 (öğrenci–pozisyon / başvuru) |
| Öğrenci yetkinliği ile sektör/pozisyon beklentisi karşılaştırılmalıdır | Pozisyon: FR-24 · Sektör: FR-30 · Grup: FR-28 |
| En az iki anlamlı sorgu/rapor ekranı | FR-27, FR-28 (ek: FR-24, FR-29, FR-30) |
| Teknoloji, alan, firma, yetkinlik ve düzeye göre filtreleme | FR-25, FR-26 |
| En az 3 JOIN sorgusu | FR-24, FR-25, FR-27, FR-28 (her biri en az 3 tablo birleştirir) |
| Güvenli SQL erişimi ve bütünlük testleri | NFR-02, NFR-04 |
| Sentetik/anonim test verisi | NFR-09 |
| En az 10 FR, 4 NFR; her FR için kabul kriteri | 42 FR, 11 NFR; tüm FR'lerde kabul kriteri mevcut |
