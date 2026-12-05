# 01 — Kapsam ve Vizyon

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v0.9 (taslak, ekip incelemesine açık)
**Hazırlayan:** Analist — Tahir TAŞ
**Tarih:** 28.11.2026
**İlgili görev:** P2-01, P2-02 (hazırlık)

| Sürüm | Tarih | Değişiklik | Yazan |
|---|---|---|---|
| v0.1 | 26.11.2026 | İlk taslak | Tahir TAŞ |
| v0.2 | 26.11.2026 | Kimlik doğrulama ve rol bazlı erişim kapsama alındı | Tahir TAŞ |
| v0.3 | 26.11.2026 | Şifre değiştirme kapsama alındı; şifre sıfırlama kapsam dışı | Tahir TAŞ |
| v0.4 | 26.11.2026 | 3 kademeli seviye ölçeği; koordinatör/firma onay modeli; koordinatöre bağlılık; hakkımda ve CV | Tahir TAŞ |
| v0.5 | 26.11.2026 | Açık sorular karara bağlandı; staj başvuru süreci ve yetkinlik talebi kapsama alındı | Tahir TAŞ |
| v0.6 | 26.11.2026 | Tüm roller için kendi kendine kayıt olma kapsama alındı | Tahir TAŞ |
| v0.7 | 27.11.2026 | Koordinatörler yönetici oldu, kayıt yalnızca öğrenci ve firmaya açık; otomatik koordinatör atama; öğrenci–sektör karşılaştırması ve profil özeti; karar geri alma; ret sonrası yeniden başvuru; sektör talebi; ana sayfa sayaçları | Tahir TAŞ |
| v0.8 | 28.11.2026 | Firma reddinin önceliği; pasifleştirmenin başvurulara etkisi | Tahir TAŞ |
| v0.9 | 05.12.2026 | Bağımlılık satırına seçilen teknoloji yığını işlendi | Tarık Kılıç |

---

## 1. Problem tanımı

Öğrenciler hangi yetkinliklerinin staj ve giriş seviyesi pozisyonlar için yeterli olduğunu, hangilerinde eksik kaldıklarını somut biçimde göremiyor. Staj ilanlarındaki beklentiler dağınık ve öğrencinin kendi profiliyle karşılaştırılabilir bir yapıda değil.

Staj koordinatörleri de öğrenci grubunun hangi alanlarda güçlü ya da zayıf olduğunu toplu olarak göremediği için yönlendirme ve ders/eğitim planlaması tahmine dayanıyor. Ayrıca öğrencilerin beyan ettiği yetkinliklerin ne kadar güvenilir olduğu bilinmiyor.

## 2. Vizyon

> Öğrencilerin yetkinlik profillerini, firmaların staj/pozisyon beklentileriyle **aynı yetkinlik sözlüğü ve aynı seviye ölçeği** üzerinden karşılaştıran; beyan edilen yetkinlikleri **koordinatör ve firma onayıyla doğrulayan**; eşleşen ve eksik yetkinlikleri veriye dayalı olarak gösteren, ilişkisel veri tabanı tabanlı bir web uygulaması.

## 3. Hedefler

| ID | Hedef | Ölçüt |
|---|---|---|
| H-1 | Öğrenci kendi yetkinlik profilini yönetebilsin | Öğrenci havuzdan yetkinlik ve seviye ekleyebiliyor, profil özetini görebiliyor |
| H-2 | Pozisyon beklentileri yapılandırılmış biçimde tutulsun | Her pozisyon için gerekli yetkinlikler, minimum seviyeler ve minimum onay düzeyleri kayıtlı |
| H-3 | Öğrenci yetkinlikleri pozisyon ve sektör beklentileriyle karşılaştırılabilsin | Seçilen pozisyon için eşleşen, eksik ve onayı yetersiz yetkinlikler; seçilen sektör için sektörün beklenen yetkinlikleriyle karşılaştırma listeleniyor |
| H-4 | Karar destekleyen raporlar üretilsin | En az 2 rapor: "en çok talep edilen yetkinlikler", "öğrenci/grup yetkinlik boşlukları" |
| H-5 | Veri bütünlüğü korunsun | Geçersiz FK, boş zorunlu alan ve tekrar kayıt veri tabanı düzeyinde engelleniyor |
| H-6 | Yetkinlik beyanları doğrulanabilsin | Koordinatör ve staj yapılan firma, öğrenci yetkinliklerini gerekçeli olarak onaylayıp reddedebiliyor |
| H-7 | Staj süreci sistem üzerinden izlenebilsin | Öğrenci pozisyona başvurabiliyor; firmanın kabulüyle staj kaydı oluşuyor |
| H-8 | Sistem koordinatörler tarafından yönetilebilsin | Koordinatör yeni koordinatör ekleyebiliyor, hesapları pasifleştirebiliyor, öğrencileri koordinatörler arasında aktarabiliyor |

## 4. Kapsam

### 4.1 Kapsam içi

**Profil ve yetkinlikler**

- Öğrenci profili yönetimi (kişisel bilgiler, hakkımda alanı); her öğrenciye kayıtta sistem tarafından bir koordinatör atanır
- Öğrenci yetkinliklerinin yönetimi: yetkinlikler ortak havuzdan seçilir, seviye 3 kademeli ölçekle belirtilir; isteğe bağlı kanıt eklenebilir
- Yetkinlik profili özeti (güncel seviyeler, kategori ve onay durumu dağılımı)
- Öğrencinin kayıtlarının onay durumlarını ve ret gerekçelerini görmesi
- CV yükleme (yalnızca PDF) — öncelik: zaman kalırsa

**Doğrulama**

- Öğrencinin profilini koordinatöre onaya göndermesi
- Koordinatörün ve öğrencinin staj yaptığı firmanın yetkinlik kayıtlarını onaylaması/reddetmesi; ret durumunda gerekçe zorunlu
- Koordinatörün ve firmanın yanlış verdikleri kararı geri alması
- Koordinatörün onay verirken öğrencinin tam profilini (kanıtlar, CV, geçmiş) görmesi

**Yetkinlik sözlüğü, sektör ve firma**

- Yetkinlik/teknoloji sözlüğünün koordinatör tarafından yönetimi (kategori bilgisiyle)
- Sektör listesinin koordinatör tarafından yönetimi
- Firmanın, havuzda olmayan bir yetkinlik veya listede olmayan bir sektör için koordinatöre talep göndermesi; koordinatörün talebi onaylaması veya gerekçeli reddetmesi
- Firma profilinin firma tarafından yönetimi; sektör kayıtta sorulmaz, profilden sonradan seçilir. Sektörü seçilmemiş firma uyarı görür ve pozisyon açamaz

**Pozisyon ve staj**

- Firmanın staj / giriş seviyesi pozisyonu tanımlaması; gerekli yetkinliklerin minimum seviye ve minimum onay düzeyiyle kaydedilmesi
- Pozisyon detayı ve firma profilinin görüntülenmesi
- Öğrencinin aktif bir pozisyona başvurması; reddedilen veya geri çekilen başvurudan sonra yeniden başvurabilmesi; başvurularını ve sonuçlarını izlemesi
- Firmanın başvuruyu, başvuran öğrencinin profilini inceleyerek kabul veya reddetmesi (firma yalnızca kendisine başvuran öğrencilerin profilini görebilir)
- Başvuru kabul edildiğinde staj kaydının oluşması; staj durumunun firma tarafından güncellenmesi

**Analiz ve raporlama**

- Öğrenci–pozisyon yetkinlik karşılaştırması (boşluk analizi)
- Öğrenci–sektör karşılaştırması: sektördeki aktif pozisyonların en az %30'unda geçen yetkinlikler sektörün beklenen yetkinlikleri sayılır
- Teknoloji, alan/sektör, firma, yetkinlik, seviye ve onay durumuna göre filtreleme
- En az iki rapor/özet ekranı

**Yönetim ve bildirimler**

- Koordinatörler sistemin yöneticisidir: ilk koordinatör `seed.sql` ile oluşturulur; koordinatörler yeni koordinatör hesabı açabilir (geçici şifre, ilk girişte değiştirme zorunlu)
- Koordinatörün hesapları pasifleştirmesi/aktifleştirmesi ve öğrencileri koordinatörler arasında aktarması
- Koordinatörün kendi profilini düzenlemesi
- Her rolün ana sayfasında bekleyen işlerin sayaçlarla gösterilmesi

**Güvenlik ve altyapı**

- Kayıt olma: yalnızca öğrenci ve firma kendi hesabını oluşturur; öğrenciye en az öğrencisi olan koordinatör otomatik atanır
- Kimlik doğrulama ve rol bazlı erişim (Öğrenci / Koordinatör / Firma): kullanıcı adı–şifre ile giriş, şifrelerin hash'lenerek saklanması, her rolün yalnızca yetkili olduğu verilere erişmesi
- Şifre değiştirme: giriş yapmış kullanıcı mevcut şifresini doğrulayarak yeni şifre belirler
- Sentetik örnek veri seti (`seed.sql`)

### 4.2 Kapsam dışı

- Firmayla mesajlaşma, mülakat planlama ve sistem dışı başvuru süreçleri
- Harici platform entegrasyonları (LinkedIn, Kariyer.net API vb.)
- Gerçek kişilere ait veriler (yalnızca sentetik/anonim veri kullanılır)
- Proje/deneyim kayıtları (ileride istenirse eklenebilir)
- Yapay zekâ tabanlı otomatik yetkinlik önerisi (gelecek çalışma olarak raporda anılabilir)
- Gelişmiş kimlik doğrulama özellikleri: e-posta doğrulama, şifre sıfırlama, iki adımlı doğrulama, harici giriş (Google, e-Devlet vb.)
- Onaylayanların seviye değiştirmesi (koordinatör ve firma yalnızca onay/ret verir)
- Hesap doğrulama ve sahte hesap önleme (gerçek kullanımda ele alınmalıdır; raporda sınırlılık olarak belirtilecek)
- Bir firmanın birden fazla sektöre ait olması veya birden fazla temsilci hesabı olması
- E-posta veya anlık bildirim (yalnızca ana sayfa sayaçları vardır)
- Karar geçmişi kaydı: geri alınan kararların önceki hali saklanmaz
- Öğrencinin koordinatörünü kendisinin seçmesi veya değiştirmesi
- Mobil uygulama

### 4.3 Yetkinlik doğrulama modeli (özet)

- Seviyeler: **Başlangıç, Orta, İleri**.
- Her (öğrenci, yetkinlik, seviye) ayrı bir kayıttır ve kendi onay durumunu taşır. Kayıtlar düzenlenmez; yalnızca eklenir veya silinir.
- Seviye yükseltmek için yeni kayıt eklenir (ör. "C++ Orta – koordinatör onaylı" dururken "C++ İleri" eklenir). Böylece onaylı geçmiş korunur.
- Yeni kayıt, o yetkinlikteki mevcut en yüksek seviyeden yüksek olmalıdır; reddedilmiş kayıtlar bu hesaba katılmaz.
- Öğrenci yalnızca onaylanmamış kayıtlarını silebilir.
- Öğrenci profilini toplu olarak koordinatöre gönderir; koordinatör her kayıt için ayrı karar verir ("tümünü onayla" seçeneği vardır).
- Firma yalnızca durumu "devam ediyor" veya "tamamlandı" olan bir stajı bulunan öğrencinin kayıtlarını onaylar/reddeder. Firma onayı koordinatör onayından bağımsızdır.
- Ret kararlarında gerekçe yazmak zorunludur.
- Koordinatör ve firma kendi kararlarını geri alabilir; geri alınan kayıt yeniden karar bekler.
- Kanıt isteğe bağlıdır; kanıt eklemek koordinatörün kararını kolaylaştırır.
- Onay düzeyi sıralaması: beyan < koordinatör onaylı < firma onaylı. Firmanın reddettiği kayıt, koordinatör onaylı olsa bile sayılmaz.

### 4.4 Staj süreci (özet)

1. Firma (sektörünü seçtikten sonra) pozisyon açar.
2. Öğrenci aktif pozisyona başvurur.
3. Firma, öğrencinin profilini inceleyerek başvuruyu kabul eder veya reddeder. Reddedilen veya geri çekilen başvurudan sonra öğrenci aynı pozisyona yeniden başvurabilir.
4. Kabul edilen başvurudan staj kaydı oluşur (durum: planlandı).
5. Firma staj durumunu günceller: devam ediyor → tamamlandı (veya iptal).
6. Staj devam ederken veya tamamlandıktan sonra firma, öğrencinin yetkinliklerini onaylayabilir.

Koordinatör kendisine bağlı öğrencilerin başvurularını ve stajlarını görüntüler. Staj kaydı yalnızca kabul edilmiş bir başvurudan oluşur; öğrenci veya koordinatör doğrudan staj kaydı oluşturamaz.

Ayrıntılı iş kuralları: `06-veri-sozlugu.md`, Bölüm 3.

## 5. Varsayımlar ve kısıtlar

| Tür | Açıklama |
|---|---|
| Kısıt | Süre 4 hafta; tek nihai teslim GitHub ve LMS üzerinden yapılır |
| Kısıt | Veri tabanı: **PostgreSQL** (ekip kararı) |
| Kısıt | Tüm kullanıcı girdileri parametreli sorgularla işlenir; SQL metnine doğrudan eklenmez |
| Varsayım | Yetkinlik seviyesi tüm sistemde **3 kademeli** ölçekle tutulur: Başlangıç / Orta / İleri |
| Varsayım | Öğrenci ve pozisyon aynı yetkinlik sözlüğünü kullanır; serbest metin yetkinlik girilmez |
| Varsayım | Sektörün talep ettiği yetkinlikler, o sektördeki firmaların pozisyon beklentilerinden türetilir |
| Varsayım | Seviyeler nihayetinde beyana ve onaya dayanır; objektif bir sınav değildir (raporda sınırlılık olarak belirtilecek) |
| Bağımlılık | Backend teknolojisi başlangıçta seçilmemişti; veri modeli bundan bağımsızdır. Karar: TypeScript, Express 5, ham SQL + pg, PostgreSQL 16; web arayüzü Vite + React. CRUD geliştirme (P2-09) bu yığınla yapılmıştır |

## 6. Başarı ölçütleri (asgari kabul koşulları ile eşleşme)

- [ ] İlişkisel veri tabanı kullanılıyor (PostgreSQL)
- [ ] ER diyagramı mevcut ve uygulamadaki tablolarla tutarlı
- [ ] Staj, firma ve yetkinlik için CRUD çalışıyor
- [ ] En az bir çoktan çoğa ilişki uygulamada kullanılıyor (Öğrenci–Yetkinlik, Pozisyon–Yetkinlik, Öğrenci–Pozisyon başvurusu)
- [ ] Öğrenci yetkinliği ile pozisyon/sektör beklentisi karşılaştırılabiliyor
- [ ] En az 3 JOIN sorgusu ve 3 filtre senaryosu çalışıyor
- [ ] En az 2 anlamlı rapor ekranı var
- [ ] Şema en az 3NF düzeyinde ve gerekçelendirilmiş
