# 03 — Kullanıcı Hikâyeleri ve Kabul Kriterleri

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v0.6 (taslak, ekip incelemesine açık)
**Hazırlayan:** Analist — Tahir TAŞ
**Tarih:** 26.11.2026
**İlgili görev:** P2-01 — Paydaş ve kullanım senaryolarını belirle

**Kaynaklar:** `01-kapsam-ve-vizyon.md`, `02-paydaslar-ve-personalar.md`, `06-veri-sozlugu.md`

**Yazım kalıpları**

- Hikâye: *[Rol]* olarak, *[amaç]* istiyorum, böylece *[fayda]*.
- Kabul kriteri (AC): **Verilen** (başlangıç durumu) · **Ne zaman** (eylem) · **O zaman** (gözlenebilir sonuç)
- Öncelik (MoSCoW): **M** olmazsa olmaz · **S** olmalı · **C** zaman kalırsa
- Kimlik zinciri: US-xx → FR-xx (`05-gereksinimler.md`) → TC-xx (test)

---

## Özet

| ID | Hikâye | Rol | Persona | Öncelik |
|---|---|---|---|---|
| **E1 — Hesap** | | | | |
| US-01 | Sisteme giriş / çıkış | Tümü | Elif, Selma, Can | M |
| US-02 | Şifre değiştirme | Tümü | Elif, Selma, Can | M |
| US-25 | Kayıt olma (öğrenci ve firma) | Öğrenci, Firma | Elif, Burak, Can | M |
| **E2 — Öğrenci profili ve yetkinlikler** | | | | |
| US-03 | Profil ve hakkımda bilgisini düzenleme | Öğrenci | Elif, Burak | M |
| US-04 | Havuzdan yetkinlik ekleme | Öğrenci | Elif, Burak | M |
| US-05 | Seviye yükseltme (yeni kayıt) | Öğrenci | Elif | M |
| US-06 | Onaylanmamış yetkinliği silme | Öğrenci | Elif, Burak | M |
| US-07 | Profili koordinatöre onaya gönderme | Öğrenci | Elif | M |
| US-08 | CV yükleme | Öğrenci | Elif | C |
| US-26 | Yetkinlik profili özeti | Öğrenci, Koordinatör | Elif, Selma | M |
| US-29 | Kayıtlarımın onay durumu ve ret gerekçeleri | Öğrenci | Elif | M |
| **E3 — Doğrulama** | | | | |
| US-09 | Koordinatörün yetkinlikleri onaylaması / reddetmesi | Koordinatör | Selma | M |
| US-10 | Firmanın stajyer yetkinliklerini onaylaması / reddetmesi | Firma | Can | S |
| US-31 | Öğrencinin tam profilini görüntüleme | Koordinatör | Selma | M |
| US-37 | Koordinatör kararını geri alma | Koordinatör | Selma | S |
| US-38 | Firma kararını geri alma | Firma | Can | S |
| **E4 — Yetkinlik sözlüğü, sektör ve firma** | | | | |
| US-11 | Yetkinlik, kategori ve sektör yönetimi | Koordinatör | Selma | M |
| US-12 | Yeni yetkinlik veya sektör talebi gönderme | Firma | Can | S |
| US-13 | Yetkinlik ve sektör taleplerini değerlendirme | Koordinatör | Selma | S |
| US-14 | Firma profilini ve sektörünü düzenleme | Firma | Can | M |
| **E5 — Pozisyon, başvuru ve staj** | | | | |
| US-15 | Pozisyon ve yetkinlik beklentisi tanımlama | Firma | Can | M |
| US-16 | Pozisyona başvurma / başvuruyu geri çekme | Öğrenci | Elif | M |
| US-17 | Başvuruyu değerlendirme ve staj başlatma | Firma | Can | M |
| US-18 | Staj durumunu güncelleme | Firma | Can | M |
| US-19 | Bağlı öğrencilerin başvuru ve stajlarını izleme | Koordinatör | Selma | S |
| US-28 | Başvurularımı ve sonuçlarını görme | Öğrenci | Elif | M |
| US-30 | Pozisyon detayını ve firma profilini görüntüleme | Öğrenci, Koordinatör | Elif, Burak, Selma | M |
| US-33 | Başvuran öğrencinin profilini görüntüleme | Firma | Can | M |
| **E6 — Analiz, filtreleme ve raporlar** | | | | |
| US-20 | Öğrenci–pozisyon boşluk analizi | Öğrenci, Koordinatör | Elif, Selma | M |
| US-21 | Pozisyonları filtreleme | Öğrenci | Elif, Burak | M |
| US-22 | Öğrencileri yetkinliğe göre filtreleme | Koordinatör | Selma | M |
| US-23 | Rapor: en çok talep edilen yetkinlikler | Tümü | Burak, Selma, Can | M |
| US-24 | Rapor: grup yetkinlik boşlukları | Koordinatör | Selma | M |
| US-27 | Öğrenci–sektör karşılaştırması | Öğrenci | Burak, Elif | M |
| **E7 — Yönetim ve bildirimler** | | | | |
| US-34 | Yeni koordinatör hesabı oluşturma | Koordinatör | Selma | M |
| US-35 | Hesapları pasifleştirme / aktifleştirme | Koordinatör | Selma | S |
| US-36 | Öğrenciyi başka koordinatöre aktarma | Koordinatör | Selma | S |
| US-32 | Koordinatör profilini düzenleme | Koordinatör | Selma | S |
| US-39 | Ana sayfada bekleyen işler | Tümü | Elif, Selma, Can | S |

Toplam: 39 hikâye (M: 28 · S: 10 · C: 1)

> US-25 ve sonrası sonradan eklendiği için ilgili epiklerin altına yerleştirilmiştir; mevcut numaralar değiştirilmemiştir.

---

## E1 — Hesap

### US-01 — Sisteme giriş / çıkış · M

**Kullanıcı** olarak, kullanıcı adı ve şifremle giriş yapmak istiyorum, böylece yalnızca rolüme ait ekranlara ve verilere erişebilirim.

- **AC-01.1** Verilen kayıtlı ve aktif bir kullanıcı · Ne zaman doğru kullanıcı adı ve şifreyi girerse · O zaman rolüne ait ana sayfaya yönlendirilir.
- **AC-01.2** Verilen yanlış şifre · Ne zaman giriş denenirse · O zaman "Kullanıcı adı veya şifre hatalı" mesajı gösterilir; hangi alanın hatalı olduğu belirtilmez.
- **AC-01.3** Verilen pasif (`aktif_mi = FALSE`) bir hesap · Ne zaman doğru bilgilerle giriş denenirse · O zaman giriş reddedilir.
- **AC-01.4** Verilen giriş yapmış bir öğrenci · Ne zaman koordinatör veya firma sayfasının adresine doğrudan gidilirse · O zaman erişim engellenir.

İlgili İK: İK-28, İK-29

### US-02 — Şifre değiştirme · M

**Kullanıcı** olarak, şifremi değiştirmek istiyorum, böylece hesabımın güvenliğini koruyabilirim.

- **AC-02.1** Verilen giriş yapmış kullanıcı · Ne zaman mevcut şifresini doğru, yeni şifresini iki kez aynı girerse · O zaman şifre güncellenir ve onay mesajı gösterilir.
- **AC-02.2** Verilen yanlış mevcut şifre · Ne zaman değişiklik denenirse · O zaman değişiklik reddedilir.
- **AC-02.3** Verilen 8 karakterden kısa veya iki girişte eşleşmeyen yeni şifre · Ne zaman kaydedilmek istenirse · O zaman açıklayıcı hata mesajı gösterilir, şifre değişmez.
- **AC-02.4** Verilen başarılı bir değişiklik · Ne zaman veri tabanı incelenirse · O zaman yeni şifre yalnızca hash olarak saklanmıştır.

İlgili İK: İK-29

### US-25 — Kayıt olma (öğrenci ve firma) · M

**Öğrenci veya firma temsilcisi** olarak, kendi hesabımı oluşturmak istiyorum, böylece sistemi kullanmaya başlayabilirim.

- **AC-25.1** Verilen kayıt formu · Ne zaman öğrenci rolüyle bilgilerini girip kaydolursa · O zaman hesabı ve öğrenci profili oluşur, en az aktif öğrencisi olan koordinatöre otomatik atanır ve giriş yapabilir.
- **AC-25.2** Verilen kayıt formu · Ne zaman firma rolüyle kaydolursa · O zaman sektör sorulmadan hesabı ve firma profili oluşur (sektör boş).
- **AC-25.3** Verilen kullanılmış bir kullanıcı adı, e-posta, öğrenci numarası veya firma adı · Ne zaman kayıt denenirse · O zaman ilgili alanı belirten hata mesajıyla reddedilir.
- **AC-25.4** Verilen sistemde aktif koordinatör yok · Ne zaman öğrenci kayıt olmaya çalışırsa · O zaman "Şu anda öğrenci kaydı alınamıyor" mesajı gösterilir ve kayıt tamamlanmaz.
- **AC-25.5** Verilen kayıt sırasında rol profili oluşturulamazsa (ör. geçersiz alan) · Ne zaman işlem tamamlanırsa · O zaman kullanıcı hesabı da oluşmaz (tek işlem).
- **AC-25.6** Verilen kayıt formu · Ne zaman açılırsa · O zaman rol seçeneklerinde koordinatör bulunmaz.

İlgili İK: İK-28, İK-29, İK-30, İK-33

---

## E2 — Öğrenci profili ve yetkinlikler

### US-03 — Profil ve hakkımda bilgisini düzenleme · M

**Öğrenci** olarak, profil bilgilerimi ve hakkımda yazımı düzenlemek istiyorum, böylece koordinatörüm ve firmalar beni tanıyabilir.

- **AC-03.1** Verilen öğrenci profil sayfasında · Ne zaman hakkımda metnini güncelleyip kaydederse · O zaman yeni metin profilde görünür.
- **AC-03.2** Verilen 2000 karakteri aşan hakkımda metni · Ne zaman kaydedilmek istenirse · O zaman karakter sınırını belirten hata mesajı gösterilir.
- **AC-03.3** Verilen öğrencinin profili · Ne zaman görüntülenirse · O zaman sistem tarafından atanmış koordinatörün adı görünür; öğrenci koordinatörünü değiştiremez.

### US-04 — Havuzdan yetkinlik ekleme · M

**Öğrenci** olarak, ortak havuzdan yetkinlik ve seviye seçerek profilime eklemek istiyorum, böylece yetkinliklerim pozisyonlarla karşılaştırılabilir.

- **AC-04.1** Verilen öğrenci yetkinlik ekleme ekranında · Ne zaman havuzdan "Python" ve "Orta" seçip kaydederse · O zaman kayıt `beyan` durumuyla profilinde listelenir.
- **AC-04.2** Verilen seviye seçim alanı · Ne zaman açılırsa · O zaman her seviyenin tanımı (Başlangıç / Orta / İleri) görüntülenir.
- **AC-04.3** Verilen havuzda olmayan bir yetkinlik · Ne zaman öğrenci serbest metin girmeye çalışırsa · O zaman buna izin verilmez; yalnızca listeden seçim yapılabilir.
- **AC-04.4** Verilen kanıt alanı boş · Ne zaman kayıt eklenirse · O zaman kayıt başarıyla oluşturulur (kanıt isteğe bağlıdır).

İlgili İK: İK-01, İK-02, İK-07

### US-05 — Seviye yükseltme (yeni kayıt) · M

**Öğrenci** olarak, kendimi geliştirdiğim bir yetkinliğe daha yüksek seviyeli yeni bir kayıt eklemek istiyorum, böylece eski onaylı kaydım kaybolmadan gelişimim görünür.

- **AC-05.1** Verilen öğrencinin "C++ – Orta – koordinatör onaylı" kaydı · Ne zaman "C++ – İleri" eklenirse · O zaman iki kayıt da profilde ayrı ayrı görünür; eski kaydın onayı korunur.
- **AC-05.2** Verilen öğrencinin "C++ – İleri" kaydı · Ne zaman "C++ – Orta" eklenmek istenirse · O zaman "Mevcut en yüksek seviyeden yüksek bir seviye seçmelisiniz" mesajıyla reddedilir.
- **AC-05.3** Verilen öğrencinin "C++ – Orta" kaydı · Ne zaman yine "C++ – Orta" eklenmek istenirse · O zaman tekrar kayıt reddedilir.
- **AC-05.4** Verilen mevcut bir kayıt · Ne zaman öğrenci yetkinlik listesine bakarsa · O zaman kayıtta seviye değiştirme (düzenleme) seçeneği bulunmaz.
- **AC-05.5** Verilen öğrencinin "C++ – İleri" kaydı reddedilmiş · Ne zaman "C++ – Orta" eklenirse · O zaman kayıt kabul edilir (reddedilmiş kayıtlar seviye kuralında sayılmaz).

İlgili İK: İK-03, İK-04, İK-05

### US-06 — Onaylanmamış yetkinliği silme · M

**Öğrenci** olarak, henüz onaylanmamış bir yetkinlik kaydımı silmek istiyorum, böylece yanlış eklediğim kayıtları düzeltebilirim.

- **AC-06.1** Verilen `beyan`, `bekliyor` veya `reddedildi` durumundaki kayıt · Ne zaman öğrenci silerse · O zaman kayıt profilden kaldırılır.
- **AC-06.2** Verilen firma tarafından onaylanmış ya da koordinatör tarafından onaylanıp firma tarafından reddedilmemiş kayıt · Ne zaman öğrenci silmeye çalışırsa · O zaman işlem reddedilir ve "Onaylı kayıtlar silinemez" mesajı gösterilir.
- **AC-06.3** Verilen koordinatör onaylı ama firma tarafından reddedilmiş kayıt · Ne zaman öğrenci silerse · O zaman kayıt kaldırılır; öğrenci aynı seviyeyi yeniden ekleyebilir (İK-46, İK-47).

İlgili İK: İK-06

### US-07 — Profili koordinatöre onaya gönderme · M

**Öğrenci** olarak, profilimi koordinatörüme onaya göndermek istiyorum, böylece yetkinliklerim doğrulanmış olarak görünür.

- **AC-07.1** Verilen `beyan` durumunda 3 kaydı olan öğrenci · Ne zaman "Onaya gönder" düğmesine basarsa · O zaman bu 3 kaydın durumu `bekliyor` olur.
- **AC-07.2** Verilen onaylı veya reddedilmiş kayıtlar · Ne zaman profil onaya gönderilirse · O zaman bu kayıtların durumu değişmez.
- **AC-07.3** Verilen `beyan` durumunda hiç kaydı olmayan öğrenci · Ne zaman gönderim denenirse · O zaman "Onaya gönderilecek yeni kayıt yok" mesajı gösterilir.
- **AC-07.4** Verilen gönderilmiş profil · Ne zaman öğrencinin koordinatörü giriş yaparsa · O zaman bu kayıtları bekleyen onaylar listesinde görür.

İlgili İK: İK-08

### US-08 — CV yükleme · C

**Öğrenci** olarak, CV'mi profilime yüklemek istiyorum, böylece firmalar başvurumu değerlendirirken detaylı bilgime ulaşabilir.

- **AC-08.1** Verilen 5 MB'den küçük bir PDF · Ne zaman yüklenirse · O zaman profilde "CV'yi görüntüle" bağlantısı belirir.
- **AC-08.2** Verilen PDF dışında bir dosya veya 5 MB'yi aşan bir dosya · Ne zaman yüklenmek istenirse · O zaman açıklayıcı hata mesajıyla reddedilir.
- **AC-08.3** Verilen yeni bir CV · Ne zaman mevcut CV'nin üzerine yüklenirse · O zaman eski dosya yenisiyle değiştirilir.

---

### US-26 — Yetkinlik profili özeti · M

**Öğrenci** olarak, yetkinlik profilimin özetini görmek istiyorum, böylece güçlü olduğum ve geliştirmem gereken alanları tek bakışta anlarım.
*(Koordinatör de bağlı öğrencileri için aynı özeti görebilir.)*

- **AC-26.1** Verilen "Python Orta (koordinatör onaylı)" ve "Python İleri (beyan)" kayıtları · Ne zaman özet açılırsa · O zaman Python için güncel seviye İleri, onay düzeyi beyan olarak gösterilir.
- **AC-26.2** Verilen yetkinlik kayıtları · Ne zaman özet açılırsa · O zaman kategori bazında yetkinlik sayıları ve onay durumu dağılımı (beyan / koordinatör onaylı / firma onaylı / reddedilmiş) gösterilir.
- **AC-26.3** Verilen yalnızca reddedilmiş kaydı olan bir yetkinlik · Ne zaman özet açılırsa · O zaman bu yetkinlik güncel seviye listesinde yer almaz.

### US-29 — Kayıtlarımın onay durumu ve ret gerekçeleri · M

**Öğrenci** olarak, yetkinlik kayıtlarımın onay durumlarını ve reddedilenlerin gerekçesini görmek istiyorum, böylece eksiklerimi giderip kaydı yeniden ekleyerek tekrar onay alabilirim.

- **AC-29.1** Verilen yetkinlik listesi · Ne zaman görüntülenirse · O zaman her kayıtta koordinatör durumu ve firma durumu ayrı ayrı, firma onayı varsa firma adıyla gösterilir.
- **AC-29.2** Verilen reddedilmiş bir kayıt · Ne zaman görüntülenirse · O zaman ret gerekçesi ve reddedenin rolü görünür.
- **AC-29.3** Verilen reddedilmiş bir kayıt · Ne zaman öğrenci yeniden onay almak isterse · O zaman kaydı silip (gerekirse yeni kanıtla) tekrar ekler; yeni kayıt `beyan` olarak başlar ve onaya gönderilebilir.

İlgili İK: İK-46

---

## E3 — Doğrulama

### US-09 — Koordinatörün yetkinlikleri onaylaması / reddetmesi · M

**Koordinatör** olarak, bağlı öğrencilerimin onaya gönderdiği yetkinlikleri onaylamak veya reddetmek istiyorum, böylece profillerdeki bilgiler güvenilir olur.

- **AC-09.1** Verilen `bekliyor` durumundaki bir kayıt · Ne zaman koordinatör onaylarsa · O zaman durum `onaylandi` olur ve karar tarihi kaydedilir.
- **AC-09.2** Verilen `bekliyor` durumundaki bir kayıt · Ne zaman koordinatör gerekçe yazmadan reddetmeye çalışırsa · O zaman işlem engellenir; gerekçe yazılınca durum `reddedildi` olur.
- **AC-09.3** Verilen bir öğrencinin bekleyen 5 kaydı · Ne zaman "Tümünü onayla" seçilirse · O zaman 5 kaydın tamamı `onaylandi` olur.
- **AC-09.4** Verilen başka bir koordinatöre bağlı öğrenci · Ne zaman koordinatör onun kayıtlarına erişmeye çalışırsa · O zaman erişim engellenir.
- **AC-09.5** Verilen onay ekranı · Ne zaman açılırsa · O zaman koordinatör seviyeyi değiştiremez; yalnızca onay/ret seçenekleri bulunur.

İlgili İK: İK-09, İK-10, İK-13, İK-14

### US-10 — Firmanın stajyer yetkinliklerini onaylaması / reddetmesi · S

**Firma temsilcisi** olarak, firmamda staj yapan öğrencinin yetkinliklerini onaylamak veya reddetmek istiyorum, böylece öğrencinin gerçek iş ortamındaki yetkinliği belgelenir.

- **AC-10.1** Verilen firmada `devam_ediyor` veya `tamamlandi` durumunda stajı olan öğrenci · Ne zaman firma bir kaydını onaylarsa · O zaman kaydın firma durumu `onaylandi` olur; koordinatör onayı aranmaz.
- **AC-10.2** Verilen firmada stajı olmayan veya stajı yalnızca `planlandi` durumunda olan öğrenci · Ne zaman firma onay vermeye çalışırsa · O zaman işlem reddedilir.
- **AC-10.3** Verilen bir kayıt · Ne zaman firma gerekçe yazmadan reddetmeye çalışırsa · O zaman işlem engellenir.
- **AC-10.4** Verilen firma onaylı bir kayıt · Ne zaman profil görüntülenirse · O zaman kayıt "Firma onaylı" olarak, onaylayan firmanın adıyla gösterilir.
- **AC-10.5** Verilen koordinatör onaylı bir kayıt · Ne zaman firma bu kaydı reddederse · O zaman kayıt boşluk analizi, sektör karşılaştırması ve raporlarda sayılmaz; profilde "Firma reddetti" olarak gösterilir.

İlgili İK: İK-10, İK-11, İK-12, İK-14, İK-47

---

### US-31 — Öğrencinin tam profilini görüntüleme · M

**Koordinatör** olarak, onay verirken bağlı öğrencimin tam profilini görmek istiyorum, böylece kanıtlara bakarak doğru karar verebilirim.

- **AC-31.1** Verilen bekleyen onaylar listesi · Ne zaman bir öğrenci seçilirse · O zaman kişisel bilgiler, hakkımda, CV bağlantısı, tüm yetkinlik kayıtları ve kanıtları, başvuru ve staj geçmişi görüntülenir.
- **AC-31.2** Verilen başka koordinatöre bağlı öğrenci · Ne zaman tam profili açılmak istenirse · O zaman erişim engellenir.

### US-37 — Koordinatör kararını geri alma · S

**Koordinatör** olarak, yanlışlıkla verdiğim onay veya ret kararını geri almak istiyorum, böylece hatalı kayıtları düzeltebilirim.

- **AC-37.1** Verilen koordinatörün onayladığı bir kayıt · Ne zaman "Kararı geri al" seçilirse · O zaman kayıt `bekliyor` durumuna döner, karar tarihi ve gerekçe temizlenir ve yeniden karar verilebilir.
- **AC-37.2** Verilen geri alınmış eski onaylı kayıt · Ne zaman öğrenci silmek isterse · O zaman silme işlemi yapılabilir (kayıt artık onaysızdır).

İlgili İK: İK-36, İK-38

### US-38 — Firma kararını geri alma · S

**Firma temsilcisi** olarak, stajyerim için verdiğim yanlış onay veya ret kararını geri almak istiyorum, böylece hatalı doğrulamaları düzeltebilirim.

- **AC-38.1** Verilen firmanın onayladığı bir kayıt · Ne zaman firma kararı geri alırsa · O zaman firma durumu `yok` olur; firma, tarih ve gerekçe alanları temizlenir.
- **AC-38.2** Verilen başka bir firmanın onayladığı kayıt · Ne zaman firma geri almaya çalışırsa · O zaman işlem reddedilir.

İlgili İK: İK-37, İK-38

---

## E4 — Yetkinlik sözlüğü, sektör ve firma

### US-11 — Yetkinlik, kategori ve sektör yönetimi · M

**Koordinatör** olarak, yetkinlik havuzunu, kategorileri ve sektörleri yönetmek istiyorum, böylece öğrenciler ve firmalar ortak bir sözlük kullanır.

- **AC-11.1** Verilen koordinatör · Ne zaman yeni bir yetkinlik adı ve kategorisi girip kaydederse · O zaman yetkinlik havuzda listelenir.
- **AC-11.2** Verilen havuzda zaten var olan bir ad · Ne zaman tekrar eklenmek istenirse · O zaman "Bu yetkinlik zaten mevcut" mesajıyla reddedilir.
- **AC-11.3** Verilen bir öğrenci veya pozisyon tarafından kullanılan yetkinlik · Ne zaman silinmek istenirse · O zaman silme engellenir ve kullanım bilgisi gösterilir.
- **AC-11.4** Verilen öğrenci veya firma rolü · Ne zaman havuza doğrudan ekleme yapmaya çalışırsa · O zaman erişim engellenir.

İlgili İK: İK-15

### US-12 — Yeni yetkinlik veya sektör talebi gönderme · S

**Firma temsilcisi** olarak, havuzda olmayan bir teknoloji veya listede olmayan sektörüm için koordinatöre talep göndermek istiyorum, böylece profilimi ve pozisyon beklentilerimi eksiksiz tanımlayabilirim.

- **AC-12.1** Verilen havuzda "Kotlin" yok · Ne zaman firma ad, kategori ve gerekçe girip talep gönderirse · O zaman talep `beklemede` durumuyla oluşturulur.
- **AC-12.2** Verilen gönderilmiş talepler · Ne zaman firma taleplerim sayfasına bakarsa · O zaman her talebin durumunu ve varsa ret gerekçesini görür.
- **AC-12.3** Verilen sektör listesinde firmanın sektörü yok · Ne zaman firma sektör adı ve gerekçe girip talep gönderirse · O zaman sektör talebi `beklemede` durumuyla oluşturulur.

İlgili İK: İK-16, İK-40

### US-13 — Yetkinlik ve sektör taleplerini değerlendirme · S

**Koordinatör** olarak, firmalardan gelen yetkinlik ve sektör taleplerini değerlendirmek istiyorum, böylece sözlükler kontrollü biçimde genişler.

- **AC-13.1** Verilen `beklemede` bir talep · Ne zaman koordinatör onaylarsa · O zaman yetkinlik havuza eklenir, talep `onaylandi` olur ve yeni yetkinliğe bağlanır.
- **AC-13.2** Verilen `beklemede` bir talep · Ne zaman koordinatör gerekçe yazarak reddederse · O zaman talep `reddedildi` olur ve havuz değişmez.
- **AC-13.3** Verilen havuzda zaten var olan bir adla gelen talep · Ne zaman onaylanmak istenirse · O zaman onay engellenir; koordinatör talebi reddeder.
- **AC-13.4** Verilen sektörü boş olan bir firmanın sektör talebi · Ne zaman koordinatör onaylarsa · O zaman sektör listeye eklenir ve aynı işlemde firmanın sektörü olarak atanır.

İlgili İK: İK-17, İK-40

### US-14 — Firma profilini ve sektörünü düzenleme · M

**Firma temsilcisi** olarak, firma profilimi ve sektörümü düzenlemek istiyorum, böylece öğrenciler firmamı ve sektörümü tanıyabilir.

- **AC-14.1** Verilen firma · Ne zaman ad, şehir, web sitesi ve açıklamayı güncelleyip kaydederse · O zaman yeni bilgiler profilde görünür.
- **AC-14.2** Verilen sektör alanı · Ne zaman düzenlenirse · O zaman yalnızca tanımlı sektörlerden biri seçilebilir.
- **AC-14.3** Verilen başka bir firmanın kullandığı firma adı · Ne zaman kaydedilmek istenirse · O zaman reddedilir.
- **AC-14.4** Verilen sektörü boş olan firma · Ne zaman giriş yaparsa · O zaman ana sayfada "Sektörünüzü seçin" uyarısı ve profil bağlantısı görünür; sektör seçilince uyarı kaybolur.
- **AC-14.5** Verilen sektörü boş olan firma · Ne zaman pozisyon oluşturmaya çalışırsa · O zaman işlem engellenir ve önce sektör seçmesi istenir.

İlgili İK: İK-39

---

## E5 — Pozisyon, başvuru ve staj

### US-15 — Pozisyon ve yetkinlik beklentisi tanımlama · M

**Firma temsilcisi** olarak, staj pozisyonu açıp gerekli yetkinlikleri minimum seviye ve onay düzeyiyle tanımlamak istiyorum, böylece öğrenciler beklentilerimizi açıkça görür.

- **AC-15.1** Verilen firma · Ne zaman başlık, tür, çalışma şekli girip pozisyonu kaydederse · O zaman pozisyon aktif olarak listelenir.
- **AC-15.2** Verilen bir pozisyon · Ne zaman "Python – en az Orta – koordinatör onaylı – zorunlu" beklentisi eklenirse · O zaman beklenti pozisyon detayında görünür.
- **AC-15.3** Verilen aynı pozisyon · Ne zaman aynı yetkinlik ikinci kez eklenmek istenirse · O zaman reddedilir.
- **AC-15.4** Verilen firmanın pozisyonu · Ne zaman pasif yapılırsa · O zaman pozisyon öğrenci aramalarında görünmez, yeni başvuru alamaz ve `beklemede` başvuruları "Pozisyon kapatıldı" açıklamasıyla `ret` olur.
- **AC-15.5** Verilen başka bir firmanın pozisyonu · Ne zaman firma düzenlemeye çalışırsa · O zaman erişim engellenir.

İlgili İK: İK-48

### US-16 — Pozisyona başvurma / başvuruyu geri çekme · M

**Öğrenci** olarak, uygun bir pozisyona başvurmak istiyorum, böylece staj yapma fırsatı elde edebilirim.

- **AC-16.1** Verilen aktif bir pozisyon · Ne zaman öğrenci başvurursa · O zaman başvuru `beklemede` durumuyla oluşturulur.
- **AC-16.2** Verilen aynı pozisyona `beklemede` veya `kabul` durumunda başvurusu olan öğrenci · Ne zaman tekrar başvurmak isterse · O zaman "Bu pozisyona etkin bir başvurunuz var" mesajıyla reddedilir.
- **AC-16.3** Verilen pasif bir pozisyon · Ne zaman başvuru denenirse · O zaman işlem reddedilir.
- **AC-16.4** Verilen `beklemede` başvuru · Ne zaman öğrenci geri çekerse · O zaman durum `geri_cekildi` olur; karar verilmiş başvuru geri çekilemez.
- **AC-16.5** Verilen başvuru ekranı · Ne zaman açılırsa · O zaman öğrenci başvurmadan önce o pozisyon için boşluk analizi sonucunu görebilir.
- **AC-16.6** Verilen aynı pozisyona önceki başvurusu `ret`, `geri_cekildi` veya `kapandi` (staj tamamlandı ya da iptal edildi) olan öğrenci · Ne zaman yeniden başvurursa · O zaman yeni başvuru `beklemede` olarak oluşturulur; eski başvuru geçmişte görünmeye devam eder.

İlgili İK: İK-18, İK-19, İK-21

### US-17 — Başvuruyu değerlendirme ve staj başlatma · M

**Firma temsilcisi** olarak, pozisyonlarıma gelen başvuruları değerlendirmek istiyorum, böylece uygun öğrenciyle stajı başlatabilirim.

- **AC-17.1** Verilen `beklemede` başvuru · Ne zaman firma başlangıç tarihi girerek kabul ederse · O zaman başvuru `kabul` olur ve aynı işlemde `planlandi` durumunda staj kaydı oluşur.
- **AC-17.2** Verilen `beklemede` başvuru · Ne zaman firma reddederse · O zaman başvuru `ret` olur, staj oluşmaz.
- **AC-17.3** Verilen başvuru listesi · Ne zaman firma görüntülerse · O zaman yalnızca kendi pozisyonlarına gelen başvuruları ve her başvurunun boşluk analizi özetini görür.
- **AC-17.4** Verilen öğrenci veya koordinatör rolü · Ne zaman doğrudan staj kaydı oluşturmaya çalışırsa · O zaman işlem engellenir.

İlgili İK: İK-20, İK-22, İK-23, İK-24

### US-18 — Staj durumunu güncelleme · M

**Firma temsilcisi** olarak, stajyerimin staj durumunu güncellemek istiyorum, böylece staj süreci doğru izlenir.

- **AC-18.1** Verilen `planlandi` durumundaki staj · Ne zaman firma "Başladı" olarak işaretlerse · O zaman durum `devam_ediyor` olur.
- **AC-18.2** Verilen `devam_ediyor` durumundaki staj · Ne zaman firma bitiş tarihi girerek tamamlarsa · O zaman durum `tamamlandi` olur.
- **AC-18.3** Verilen başlangıçtan önceki bir bitiş tarihi · Ne zaman kaydedilmek istenirse · O zaman reddedilir.
- **AC-18.4** Verilen başka bir firmanın stajı · Ne zaman firma güncellemeye çalışırsa · O zaman erişim engellenir.
- **AC-18.5** Verilen `planlandi` veya `devam_ediyor` durumundaki staj · Ne zaman firma stajı tamamlar ya da iptal ederse · O zaman stajın başvurusu aynı işlemde `kapandi` olur ve öğrenci aynı pozisyona yeniden başvurabilir.
- **AC-18.6** Verilen `tamamlandi` veya `iptal` durumundaki staj · Ne zaman durumu değiştirilmek istenirse · O zaman işlem reddedilir.

İlgili İK: İK-25, İK-26, İK-51, İK-52

### US-19 — Bağlı öğrencilerin başvuru ve stajlarını izleme · S

**Koordinatör** olarak, bana bağlı öğrencilerin başvurularını ve stajlarını görmek istiyorum, böylece staj sürecini takip edip gerektiğinde yönlendirme yapabilirim.

- **AC-19.1** Verilen koordinatör · Ne zaman başvuru/staj sayfasını açarsa · O zaman yalnızca kendisine bağlı öğrencilerin kayıtlarını görür.
- **AC-19.2** Verilen liste · Ne zaman duruma göre (ör. `devam_ediyor`) filtrelenirse · O zaman yalnızca o durumdaki kayıtlar listelenir.

İlgili İK: İK-27

---

### US-28 — Başvurularımı ve sonuçlarını görme · M

**Öğrenci** olarak, başvurularımı ve sonuçlarını görmek istiyorum, böylece hangi pozisyonda nerede olduğumu takip edebilirim.

- **AC-28.1** Verilen öğrencinin başvuruları · Ne zaman "Başvurularım" açılırsa · O zaman geçmiş dahil tüm başvurular pozisyon, firma, tarih ve durumla listelenir.
- **AC-28.2** Verilen reddedilmiş bir başvuru · Ne zaman görüntülenirse · O zaman firmanın açıklaması (varsa) görünür.
- **AC-28.3** Verilen kabul edilmiş bir başvuru · Ne zaman görüntülenirse · O zaman ilgili stajın durumu ve tarihleri görünür.

### US-30 — Pozisyon detayını ve firma profilini görüntüleme · M

**Öğrenci** olarak, bir pozisyonun detayını ve firmasını incelemek istiyorum, böylece başvurmadan önce beklentileri ve firmayı tanırım.

- **AC-30.1** Verilen aktif bir pozisyon · Ne zaman detayı açılırsa · O zaman açıklama, çalışma şekli, şehir ve tüm yetkinlik beklentileri (seviye, onay düzeyi, zorunlu/tercih) ile firma adı, sektörü ve açıklaması görünür.
- **AC-30.2** Verilen pasif bir pozisyon · Ne zaman öğrenci aramaları yapılırsa · O zaman bu pozisyon listelenmez.

### US-33 — Başvuran öğrencinin profilini görüntüleme · M

**Firma temsilcisi** olarak, pozisyonlarıma başvuran öğrencilerin profilini görmek istiyorum, böylece başvuruyu bilinçli değerlendiririm.

- **AC-33.1** Verilen firmanın pozisyonuna başvurmuş öğrenci · Ne zaman firma başvurudan profile geçerse · O zaman hakkımda, CV bağlantısı, yetkinlik kayıtları ve onay durumları görünür.
- **AC-33.2** Verilen firmanın hiçbir pozisyonuna başvurmamış öğrenci · Ne zaman profili açılmak istenirse · O zaman erişim engellenir.

---

## E6 — Analiz, filtreleme ve raporlar

### US-20 — Öğrenci–pozisyon boşluk analizi · M

**Öğrenci** olarak, bir pozisyonun beklentileriyle kendi yetkinliklerimi karşılaştırmak istiyorum, böylece neyi geliştirmem gerektiğini bilirim.
*(Koordinatör de bağlı öğrencileri için aynı analizi yapabilir.)*

Örnek veri — pozisyon beklentileri: Python (Orta, koordinatör), SQL (Orta, beyan), Docker (Başlangıç, beyan), Git (Orta, beyan)
Elif'in kayıtları: Python Orta (beyan), SQL İleri (koordinatör onaylı), Git Başlangıç (beyan); Docker yok

- **AC-20.1** Verilen yukarıdaki veri · Ne zaman Elif analizi çalıştırırsa · O zaman SQL "Karşılanıyor", Python "Onay yetersiz", Git "Seviye yetersiz", Docker "Eksik" olarak listelenir.
- **AC-20.2** Verilen reddedilmiş bir kayıt · Ne zaman analiz çalıştırılırsa · O zaman bu kayıt hesaba katılmaz.
- **AC-20.3** Verilen "tercih" önemindeki bir beklenti · Ne zaman karşılanmazsa · O zaman "Eksik" yerine ayrı bir "Tercih sebebi" bölümünde gösterilir.
- **AC-20.4** Verilen analiz sonucu · Ne zaman görüntülenirse · O zaman zorunlu beklentilerin kaçının karşılandığı özet olarak gösterilir (ör. "4 zorunlu beklentiden 1'i karşılanıyor").

İlgili İK: Bölüm 3.5 (gereksinim karşılama kuralı)

### US-21 — Pozisyonları filtreleme · M

**Öğrenci** olarak, pozisyonları çeşitli ölçütlere göre filtrelemek istiyorum, böylece bana uygun olanları hızlıca bulurum.

- **AC-21.1** Verilen pozisyon listesi · Ne zaman sektör "Yazılım" seçilirse · O zaman yalnızca bu sektördeki firmaların pozisyonları listelenir.
- **AC-21.2** Verilen pozisyon listesi · Ne zaman yetkinlik "Python" ve seviye "Orta" seçilirse · O zaman Python'u en fazla Orta seviyede bekleyen pozisyonlar listelenir.
- **AC-21.3** Verilen birden fazla filtre (firma, çalışma şekli, şehir) · Ne zaman birlikte uygulanırsa · O zaman tüm koşulları sağlayan pozisyonlar listelenir.
- **AC-21.4** Verilen hiçbir pozisyonun sağlamadığı filtreler · Ne zaman uygulanırsa · O zaman "Sonuç bulunamadı" mesajı gösterilir.

### US-22 — Öğrencileri yetkinliğe göre filtreleme · M

**Koordinatör** olarak, bağlı öğrencilerimi yetkinlik, seviye ve onay durumuna göre filtrelemek istiyorum, böylece uygun öğrencileri pozisyonlara yönlendirebilirim.

- **AC-22.1** Verilen koordinatör · Ne zaman "SQL – en az Orta – koordinatör onaylı" filtresini uygularsa · O zaman bu koşulu sağlayan kaydı olan öğrenciler listelenir.
- **AC-22.2** Verilen filtre sonucu · Ne zaman görüntülenirse · O zaman yalnızca kendisine bağlı öğrenciler yer alır.

### US-23 — Rapor: en çok talep edilen yetkinlikler · M

**Kullanıcı** olarak, hangi yetkinliklerin en çok talep edildiğini görmek istiyorum, böylece öğrenciler alan seçebilir, koordinatör eğitim planlayabilir.

- **AC-23.1** Verilen aktif pozisyonlar · Ne zaman rapor açılırsa · O zaman yetkinlikler, istendikleri pozisyon sayısına göre azalan sırada listelenir.
- **AC-23.2** Verilen rapor · Ne zaman sektör filtresi uygulanırsa · O zaman yalnızca o sektördeki pozisyonlar hesaba katılır.
- **AC-23.3** Verilen her satır · Ne zaman görüntülenirse · O zaman pozisyon sayısı ve en sık istenen minimum seviye gösterilir.
- **AC-23.4** Verilen pasif pozisyonlar · Ne zaman rapor hesaplanırsa · O zaman bu pozisyonlar dahil edilmez.

### US-24 — Rapor: grup yetkinlik boşlukları · M

**Koordinatör** olarak, bağlı öğrencilerimin seçilen bir pozisyona veya sektöre göre toplu eksiklerini görmek istiyorum, böylece atölye ve eğitim planlayabilirim.

- **AC-24.1** Verilen koordinatör ve seçilen pozisyon · Ne zaman rapor çalıştırılırsa · O zaman her zorunlu yetkinlik için "karşılayan öğrenci sayısı / toplam öğrenci" gösterilir.
- **AC-24.2** Verilen rapor · Ne zaman sıralanırsa · O zaman en çok öğrencinin eksik olduğu yetkinlik en üstte yer alır.
- **AC-24.3** Verilen rapor · Ne zaman bir yetkinliğe tıklanırsa · O zaman o yetkinlikte eksik olan öğrencilerin listesi görüntülenir.
- **AC-24.4** Verilen koordinatör pozisyon yerine sektör seçerse · Ne zaman rapor çalıştırılırsa · O zaman sektörün beklenen yetkinlikleri (İK-41) için aynı özet gösterilir.

---

### US-27 — Öğrenci–sektör karşılaştırması · M

**Öğrenci** olarak, yetkinliklerimi bir sektörün genel beklentileriyle karşılaştırmak istiyorum, böylece belirli bir ilan seçmeden hangi alana ne kadar hazır olduğumu görürüm.

Örnek veri — "Yazılım" sektöründe 10 aktif pozisyon: Git 7 pozisyonda (en sık min seviye Orta), Docker 3 pozisyonda (Başlangıç), Kotlin 2 pozisyonda.
Örnek öğrencinin kayıtları: Git Orta (beyan), Python Başlangıç (beyan); Docker yok.

- **AC-27.1** Verilen yukarıdaki veri · Ne zaman öğrenci "Yazılım" sektörünü seçerse · O zaman beklenen yetkinlikler Git (%70, Orta) ve Docker (%30, Başlangıç) olarak listelenir; Kotlin (%20) listelenmez.
- **AC-27.2** Verilen aynı veri · Ne zaman sonuç gösterilirse · O zaman Git "Karşılanıyor", Docker "Eksik" olur ve Git satırında öğrencinin kaydının onay düzeyi (beyan) bilgi olarak görünür.
- **AC-27.3** Verilen pasif pozisyonlar · Ne zaman oran hesaplanırsa · O zaman bu pozisyonlar hesaba katılmaz.
- **AC-27.4** Verilen hiç aktif pozisyonu olmayan sektör · Ne zaman seçilirse · O zaman "Bu sektörde aktif pozisyon bulunmuyor" mesajı gösterilir.

İlgili İK: İK-41 – İK-44

---

## E7 — Yönetim ve bildirimler

Koordinatörler sistemin yöneticisidir. İlk koordinatör hesabı `seed.sql` ile oluşturulur.

### US-34 — Yeni koordinatör hesabı oluşturma · M

**Koordinatör** olarak, yeni bir koordinatör hesabı oluşturmak istiyorum, böylece sisteme sonradan koordinatör eklenebilir.

- **AC-34.1** Verilen koordinatör · Ne zaman ad, soyad, bölüm, kullanıcı adı, e-posta ve geçici şifre girerek hesap oluşturursa · O zaman yeni koordinatör hesabı ve profili tek işlemde oluşur.
- **AC-34.2** Verilen yeni koordinatör · Ne zaman geçici şifreyle ilk kez giriş yaparsa · O zaman şifre değiştirme ekranına yönlendirilir ve değiştirmeden başka sayfaya erişemez.
- **AC-34.3** Verilen yeni koordinatör · Ne zaman bir öğrenci kayıt olursa · O zaman otomatik atamada diğer koordinatörlerle birlikte değerlendirilir (öğrencisi olmadığı için öncelik alır).

İlgili İK: İK-31, İK-32, İK-33

### US-35 — Hesapları pasifleştirme / aktifleştirme · S

**Koordinatör** olarak, öğrenci, firma ve koordinatör hesaplarını pasifleştirmek ve yeniden aktifleştirmek istiyorum, böylece artık kullanılmaması gereken hesapları geçmişleri kaybolmadan kapatabilirim.

- **AC-35.1** Verilen aktif bir hesap · Ne zaman koordinatör pasifleştirirse · O zaman hesap giriş yapamaz; tüm geçmiş kayıtları korunur. Yeniden aktifleştirilince giriş yapabilir.
- **AC-35.2** Verilen koordinatörün kendi hesabı · Ne zaman pasifleştirilmek istenirse · O zaman işlem reddedilir.
- **AC-35.3** Verilen bağlı öğrencisi olan bir koordinatör · Ne zaman pasifleştirilmek istenirse · O zaman "Önce öğrencileri başka koordinatöre aktarın" mesajıyla reddedilir.
- **AC-35.4** Verilen aktif pozisyonları olan bir firma · Ne zaman hesabı pasifleştirilirse · O zaman tüm pozisyonları pasifleşir ve beklemedeki başvuruları `ret` olur; hesap yeniden aktifleşince pozisyonlar kapalı kalır.
- **AC-35.5** Verilen beklemede başvuruları olan bir öğrenci · Ne zaman hesabı pasifleştirilirse · O zaman bu başvurular `geri_cekildi` olur.

İlgili İK: İK-35, İK-45, İK-48, İK-49, İK-50

### US-36 — Öğrenciyi başka koordinatöre aktarma · S

**Koordinatör** olarak, bir öğrenciyi başka bir koordinatöre aktarmak istiyorum, böylece koordinatör ayrıldığında veya yük dengesizleştiğinde öğrenciler sahipsiz kalmaz.

- **AC-36.1** Verilen bir öğrenci ve başka bir aktif koordinatör · Ne zaman aktarma yapılırsa · O zaman öğrenci yeni koordinatörün listesinde görünür, eskisinde görünmez.
- **AC-36.2** Verilen öğrencinin `bekliyor` durumundaki kayıtları · Ne zaman aktarma yapılırsa · O zaman bu kayıtlar yeni koordinatörün bekleyen onaylar listesine geçer.
- **AC-36.3** Verilen pasif bir koordinatör · Ne zaman hedef olarak seçilmek istenirse · O zaman listede yer almaz.

İlgili İK: İK-34

### US-32 — Koordinatör profilini düzenleme · S

**Koordinatör** olarak, profil bilgilerimi düzenlemek istiyorum, böylece öğrenciler ve firmalar güncel unvan ve bölüm bilgimi görür.

- **AC-32.1** Verilen koordinatör · Ne zaman ad, soyad, unvan veya bölümü güncelleyip kaydederse · O zaman yeni bilgiler görünür; zorunlu alanlar boş bırakılamaz.

### US-39 — Ana sayfada bekleyen işler · S

**Kullanıcı** olarak, ana sayfamda beni bekleyen işleri sayılarıyla görmek istiyorum, böylece her sayfayı tek tek kontrol etmeden neyle ilgilenmem gerektiğini bilirim.

- **AC-39.1** Verilen öğrenci · Ne zaman ana sayfayı açarsa · O zaman onay bekleyen kayıt sayısı, reddedilmiş kayıt sayısı ve beklemedeki başvuru sayısı görünür.
- **AC-39.2** Verilen koordinatör · Ne zaman ana sayfayı açarsa · O zaman onay bekleyen kayıt sayısı (öğrenci bazında) ve bekleyen yetkinlik/sektör talebi sayısı görünür.
- **AC-39.3** Verilen firma · Ne zaman ana sayfayı açarsa · O zaman beklemedeki başvuru sayısı, sonuçlanan talepleri ve (sektör boşsa) sektör seçimi uyarısı görünür.
- **AC-39.4** Verilen bir sayaç · Ne zaman tıklanırsa · O zaman ilgili liste sayfası açılır; sayaç değeri listedeki kayıt sayısıyla aynıdır.
