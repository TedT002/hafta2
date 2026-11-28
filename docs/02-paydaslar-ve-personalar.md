# 02 — Paydaşlar ve Personalar

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v0.6 (taslak, ekip incelemesine açık)
**Hazırlayan:** Analist — Tahir TAŞ
**Tarih:** 26.11.2026
**İlgili görev:** P2-01 — Paydaş ve kullanım senaryolarını belirle

> Personalar kurgusaldır; gerçek kişilere ait veri içermez.

---

## 1. Paydaş tablosu

| ID | Paydaş | Tür | Sistemle ilişkisi | Temel ihtiyaç |
|---|---|---|---|---|
| PD-1 | Öğrenci | Birincil kullanıcı | Kendi profilini ve yetkinliklerini yönetir, profilini onaya gönderir, pozisyonlarla karşılaştırır ve başvurur | Eksiklerini görmek, ne çalışacağını bilmek |
| PD-2 | Staj koordinatörü / danışman | Birincil kullanıcı, sistem yöneticisi | Kendisine bağlı öğrencilerin yetkinliklerini onaylar, hesapları ve koordinatörleri yönetir, grubu toplu izler, yetkinlik sözlüğünü yönetir, raporları kullanır | Grubun güçlü/zayıf alanlarını görmek, yönlendirme yapmak |
| PD-3 | Firma / sektör temsilcisi | Birincil kullanıcı (senaryo paydaşı) | Firma profilini ve sektörünü, pozisyon beklentilerini tanımlar, başvuruları değerlendirir, staj durumunu günceller, stajyerlerinin yetkinliklerini onaylar, havuza yeni yetkinlik veya sektör talep eder | Doğru yetkinliklere sahip stajyer adaylarına ulaşmak |

---

## 2. Personalar

### Persona 1 — Elif Yıldırım (Öğrenci, hedefi belli)

| | |
|---|---|
| **Paydaş** | PD-1 Öğrenci |
| **Profil** | 21 yaşında, Yazılım Mühendisliği 3. sınıf. Yaz döneminde backend stajı yapmak istiyor. |
| **Mevcut yetkinlikler** | Python (Orta), SQL (Orta), Git (Başlangıç), Java (Başlangıç), REST API (Başlangıç) |
| **Hedefleri** | Belirli bir backend staj pozisyonu için ne kadar hazır olduğunu öğrenmek; eksiklerini yaz dönemine kadar kapatmak. |
| **Sıkıntıları** | İlanlarda istenen teknolojiler dağınık; hangisinin önemli olduğunu ve kendisinin hangi seviyede kaldığını kestiremiyor. |
| **Sistemden beklentisi** | Bir pozisyon seçip "eşleşen / eksik / seviyesi yetersiz" yetkinlikleri net bir listede görmek; profilini koordinatörüne onaylatarak güvenilir hale getirmek; uygun pozisyona başvurmak. |
| **Kullanım sıklığı** | Haftada 1–2 kez |
| **İlgili işlevler** | Öğrenci profili yönetimi, havuzdan yetkinlik ekleme, profili onaya gönderme, pozisyon arama/filtreleme, boşluk analizi, pozisyona başvuru |

> *"Python bildiğimi söylüyorum ama ilan Django ve Docker da istiyor. Tam olarak neyi eksik bildiğimi görmek istiyorum."*

---

### Persona 2 — Burak Demir (Öğrenci, keşif aşamasında)

| | |
|---|---|
| **Paydaş** | PD-1 Öğrenci |
| **Profil** | 20 yaşında, 2. sınıf. Henüz hangi alanda staj yapacağına karar vermedi (web, veri, siber güvenlik?). |
| **Mevcut yetkinlikler** | C (Başlangıç), Python (Başlangıç), HTML/CSS (Orta) |
| **Hedefleri** | Sektörlerin en çok hangi yetkinlikleri talep ettiğini görüp alan seçmek. |
| **Sıkıntıları** | Belirli bir ilanla karşılaştırma yapacak kadar netleşmemiş; önce genel tabloyu görmek istiyor. |
| **Sistemden beklentisi** | Sektöre göre "en çok talep edilen yetkinlikler" raporu; kendi profilini bir sektörün genel beklentileriyle karşılaştırmak; profil özetini görmek. |
| **Kullanım sıklığı** | Ayda birkaç kez |
| **İlgili işlevler** | Sektöre/alana göre filtreleme, en çok talep edilen yetkinlikler raporu, öğrenci–sektör karşılaştırması, profil özeti |

> *"Önce hangi alanda ne isteniyor onu görmem lazım, sonra ona göre kendimi geliştiririm."*

---

### Persona 3 — Öğr. Gör. Selma Karaca (Staj koordinatörü / danışman)

| | |
|---|---|
| **Paydaş** | PD-2 Staj koordinatörü / danışman |
| **Profil** | 38 yaşında, bölümde staj koordinatörü. Her dönem yaklaşık 60 öğrencinin staj sürecini takip ediyor. |
| **Hedefleri** | Öğrenci grubunun hangi yetkinliklerde toplu olarak eksik olduğunu görmek; öğrencileri uygun pozisyonlara yönlendirmek; atölye/eğitim planlamak. |
| **Sıkıntıları** | Bilgiler e-posta ve tablolar arasında dağınık; öğrenci bazında tek tek bakmak zaman alıyor. |
| **Sistemden beklentisi** | Kendisine bağlı öğrencilerin onaya gönderdiği yetkinlikleri onaylamak/reddetmek; grup düzeyinde yetkinlik boşluğu raporu; yetkinlik, seviye ve onay durumuna göre öğrenci filtreleme ("SQL'de en az Orta, onaylı öğrenciler"); öğrencilerinin başvuru ve stajlarının takibi; ortak yetkinlik ve sektör sözlüğünün yönetimi ve firmalardan gelen taleplerin değerlendirilmesi; yönetici olarak koordinatör ekleme, hesap pasifleştirme ve öğrenci aktarma. |
| **Kullanım sıklığı** | Staj dönemlerinde haftada birkaç kez |
| **İlgili işlevler** | Yetkinlik onayı ve geri alma, öğrenci profili görüntüleme, sözlük yönetimi, talep değerlendirme, öğrenci filtreleme, başvuru ve staj takibi, grup boşluk raporu, hesap ve koordinatör yönetimi, öğrenci aktarma |

> *"Öğrencilerin yarısı Git bilmiyorsa, bunu staj başlamadan önce bilmek ve bir atölye düzenlemek isterim."*

---

### Persona 4 — Can Aksoy (Firma temsilcisi)

| | |
|---|---|
| **Paydaş** | PD-3 Firma / sektör temsilcisi |
| **Profil** | 32 yaşında, kurgusal "Nova Yazılım" firmasında yazılım ekip lideri. Her yaz 3–4 stajyer alıyor. |
| **Hedefleri** | Açtıkları staj pozisyonlarının beklediği yetkinlikleri ve minimum seviyeleri net biçimde tanımlamak. |
| **Sıkıntıları** | İlanlara gelen başvuruların çoğu temel beklentileri karşılamıyor; beklentiler adaylara açık ifade edilmemiş. |
| **Sistemden beklentisi** | Firma profili oluşturmak; pozisyon tanımlayıp her yetkinlik için minimum seviye ve onay düzeyi girmek; gelen başvuruları değerlendirmek; staj süresince veya bitiminde stajyerinin yetkinliklerini onaylamak/reddetmek; havuzda olmayan bir teknoloji veya sektör için koordinatöre talep göndermek. |
| **Kullanım sıklığı** | Dönem başında ve staj bitiminde yoğun, sonrasında seyrek |
| **İlgili işlevler** | Firma profili yönetimi, pozisyon CRUD, pozisyon–yetkinlik beklentisi tanımlama, başvuran profili görüntüleme, başvuru değerlendirme, staj durumu güncelleme, stajyer yetkinlik onayı ve geri alma, yetkinlik/sektör talebi |

> *"Stajyerden Docker'da uzmanlık beklemiyoruz ama temel düzeyde bilmesi gerekiyor. Bunu açıkça yazabilmeliyim."*

---

## 3. Persona – işlev özeti

FR ayrıntıları: `05-gereksinimler.md`

| İşlev | FR | Elif | Burak | Selma | Can |
|---|---|:-:|:-:|:-:|:-:|
| Kayıt olma (öğrenci, firma) | FR-04 | ✓ | ✓ | | ✓ |
| Koordinatör hesabı oluşturma, hesap pasifleştirme, öğrenci aktarma | FR-37 – FR-39 | | | ✓ | |
| Koordinatör profilini düzenleme | FR-35 | | | ✓ | |
| Öğrenci profili ve yetkinlik yönetimi | FR-05 – FR-08, FR-10 | ✓ | ✓ | | |
| Yetkinlik profili özeti | FR-29 | ✓ | ✓ | ✓ | |
| Kayıtların onay durumu ve ret gerekçeleri | FR-32 | ✓ | ✓ | | |
| Profili koordinatöre onaya gönderme | FR-09 | ✓ | ✓ | | |
| Yetkinlik onayı / reddi ve geri alma (koordinatör) | FR-11, FR-12, FR-40 | | | ✓ | |
| Öğrencinin tam profilini görüntüleme (koordinatör) | FR-34 | | | ✓ | |
| Yetkinlik onayı / reddi ve geri alma (firma, yalnızca stajyerleri) | FR-13, FR-41 | | | | ✓ |
| Yetkinlik sözlüğü ve sektör yönetimi | FR-14 | | | ✓ | |
| Yeni yetkinlik / sektör talebi gönderme ve değerlendirme | FR-15, FR-16 | | | ✓ | ✓ |
| Firma profili ve sektör seçimi | FR-17 | | | | ✓ |
| Pozisyon ve pozisyon–yetkinlik beklentisi tanımlama | FR-18, FR-19 | | | | ✓ |
| Pozisyon detayı ve firma profili görüntüleme | FR-33 | ✓ | ✓ | ✓ | |
| Pozisyona başvuru ve başvurularımı izleme | FR-20, FR-31 | ✓ | ✓ | | |
| Başvuran öğrencinin profilini görüntüleme | FR-36 | | | | ✓ |
| Başvuru değerlendirme ve staj durumu güncelleme | FR-21, FR-22 | | | | ✓ |
| Bağlı öğrencilerin başvuru ve stajlarını izleme | FR-23 | | | ✓ | |
| Öğrenci–pozisyon boşluk analizi | FR-24 | ✓ | | ✓ | |
| Öğrenci–sektör karşılaştırması | FR-30 | ✓ | ✓ | | |
| Pozisyon filtreleme | FR-25 | ✓ | ✓ | | |
| Öğrenci filtreleme | FR-26 | | | ✓ | |
| Rapor: en çok talep edilen yetkinlikler | FR-27 | | ✓ | ✓ | ✓ |
| Rapor: grup yetkinlik boşlukları (pozisyon / sektör) | FR-28 | | | ✓ | |
| Ana sayfa sayaçları | FR-42 | ✓ | ✓ | ✓ | ✓ |
