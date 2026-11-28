# PROJE 2 Teknik Proje Dokümanı

> Kaynak: Öğretim elemanı tarafından verilen resmî proje belgesi. Bu sürüm, okunabilirlik için Markdown'a dönüştürülmüştür; içerik değiştirilmemiştir.

*YAZILIM GELİŞTİRME — Staj ve Sektör Yetkinlik Haritası*

**Web geliştirme • Veri tabanı • Yapay zekâ • Takım çalışması • GitHub**

## 1. Proje özeti

Bu projede öğrenciler staj ilanları/kurumları, sektör beklentileri ve öğrenci yetkinlikleri arasındaki ilişkiyi veri tabanında modelleyen bir sistem geliştirecektir. Ana öğrenme hedefi arayüzden çok veri modelidir: doğru varlıklar, ilişkiler, veri bütünlüğü, sorgular, filtreleme ve anlamlı raporlar.

> **Ana teknik odak:** İlişkisel veri tabanı tasarımı, CRUD, çoktan çoğa ilişkiler, sorgulama, filtreleme ve raporlama

## 2. Öğrenme hedefleri

- Gerçek bir problem için kavramsal ve mantıksal veri modeli oluşturmak.
- Birincil/yabancı anahtarlar ve çoktan çoğa ilişkileri doğru kurmak.
- CRUD işlemlerini veri tabanı üzerinde güvenilir biçimde gerçekleştirmek.
- Filtreleme, toplulaştırma ve raporlama sorguları geliştirmek.
- Veri bütünlüğünü doğrulama ve kısıtlarla korumak.
- Web katmanı ile veri tabanı katmanını düzenli biçimde entegre etmek.

## 3. Hedef kullanıcılar ve ihtiyaç analizi

| Kullanıcı / paydaş | Beklenen ihtiyaç |
|---|---|
| Öğrenci | Kendi yetkinliklerini görmek, geliştirmek istediği alanları takip etmek ve staj/sector beklentileriyle karşılaştırmak. |
| Staj koordinatörü / danışman | Öğrencilerin hangi yetkinliklerde güçlü veya eksik olduğunu toplu olarak görmek. |
| Firma / sektör temsilcisi (senaryo paydaşı) | Staj veya giriş seviyesi pozisyon için beklenen teknoloji ve yetkinlikleri tanımlamak. |

Ekipler, burada verilen kullanıcıları başlangıç noktası kabul etmeli; ilk hafta kendi ihtiyaç analizlerini yaparak kullanıcı hikâyelerini ve kabul kriterlerini netleştirmelidir.

## 4. Zorunlu işlevsel gereksinimler

- Öğrenci profili ve öğrenci yetkinlikleri yönetilmelidir.
- Yetkinlik/teknoloji sözlüğü yönetilmelidir.
- Firma veya sektör profili tutulmalıdır.
- Staj fırsatı/pozisyonu veya örnek sektör rolü tanımlanabilmelidir.
- Bir pozisyon için gerekli yetkinlikler ve beklenen düzeyler kaydedilmelidir.
- Öğrenci yetkinlikleri ile sektör beklentileri karşılaştırılabilmelidir.
- Teknoloji, alan, firma, yetkinlik ve düzeye göre filtreleme yapılabilmelidir.
- En az iki anlamlı rapor/özet görünümü bulunmalıdır; örn. “en çok talep edilen yetkinlikler”, “öğrenci-yetkinlik boşlukları”.
- CRUD işlemleri veri tabanı üzerinde yapılmalıdır.

## 5. Teknik gereksinimler

- İlişkisel veri tabanı zorunludur: PostgreSQL, MySQL/MariaDB, SQLite, SQL Server vb.
- ER diyagramı zorunludur.
- En az bir çoktan çoğa ilişki bulunmalıdır.
- Foreign key ve uygun veri bütünlüğü kuralları kullanılmalıdır.
- Önemli alanlarda doğrulama yapılmalıdır.
- Sorgular/ORM kullanımı ekip tarafından açıklanabilmelidir.
- Teknoloji yığını serbesttir.

## 6. Veri / içerik modeli

- Önerilen varlıklar: Öğrenci, Yetkinlik, ÖğrenciYetkinlik, Firma/Sektör, Pozisyon/Staj, PozisyonYetkinlik, Proje/Deneyim (isteğe bağlı), Değerlendirme/Seviye geçmişi (isteğe bağlı).
- Öğrenci-Yetkinlik ve Pozisyon-Yetkinlik ilişkileri çoktan çoğa örnek olarak modellenebilir.
- Yetkinlik düzeyi 1-5 gibi sayısal ölçekle veya Başlangıç/Orta/İleri gibi kontrollü değerlerle tutulabilir.
- ER diyagramındaki ilişkiler uygulamadaki CRUD ve sorgularla gerçekten kullanılmalıdır.

## 7. Örnek kullanıcı senaryoları

### 7.1 Öğrenci yetkinlik profili

1. Öğrenci profili açılır.
2. Yetkinlikler ve seviyeler eklenir/güncellenir.
3. Sistem yetkinlik profilini özetler.

### 7.2 Staj/pozisyon beklentisi

1. Firma/pozisyon kaydı oluşturulur.
2. Pozisyonun beklediği yetkinlikler ve minimum düzeyler tanımlanır.
3. Kayıtlar veri tabanında saklanır.

### 7.3 Yetkinlik boşluğu analizi

1. Bir öğrenci ve pozisyon seçilir.
2. Sistem eşleşen ve eksik yetkinlikleri veri tabanındaki verilere göre listeler.
3. Sonuç filtrelenebilir veya raporlanabilir.

## 8. İşlevsel olmayan gereksinimler

- Veri bütünlüğü bozuk kayıtları engellemelidir.
- Silme/güncelleme davranışları ilişkilere uygun tasarlanmalıdır.
- Sorgu sonuçları makul veri hacminde hızlı ve doğru üretilmelidir.
- Formlar hatalı veya eksik veri girişinde kullanıcıya açıklayıcı geri bildirim vermelidir.
- Veri tabanı şeması raporda açıklanmalıdır.

## 9. Önerilen 4 haftalık çalışma planı

| Hafta | Teknik çalışma |
|---|---|
| 1 | İhtiyaç analizi, kullanıcı hikâyeleri, kabul kriterleri, repository ve görev planı |
| 2 | Arayüz/teknik tasarım; temel yapı ve ana işlevlerin geliştirilmesi |
| 3 | Ana işlevlerin tamamlanması, entegrasyon, test, hata düzeltme |
| 4 | Kalite kontrol, dokümantasyon, demo senaryoları, sunum ve teslim paketi |

## 10. Teslim paketi

- GitHub repository ve README
- Çalışan web uygulaması
- ER diyagramı ve veri tabanı açıklaması
- Örnek/seed veri veya kurulum scripti
- Proje raporu
- Kullanıcı dokümantasyonu
- Sunum dosyası
- Bireysel yansıtma raporu ve akran değerlendirmesi

## 11. Projeye özel değerlendirme rubriği

| Grup ürünü kriteri | Puan |
|---|---|
| Veri modeli ve ilişkiler | 14 |
| Veri tabanı işlemleri ve veri bütünlüğü | 12 |
| Sorgulama, filtreleme ve raporlama | 10 |
| Gerçek kullanıcı senaryosu / ihtiyaç analizi | 7 |
| Teknik mimari ve kod düzeni | 6 |
| GitHub / issue düzeni | 4 |
| Rapor, kullanıcı dokümanı, sunum/demo | 7 |
| Toplam | 60 |

Bireysel katkı ayrıca dersin genel modeli doğrultusunda %40 ağırlıkla değerlendirilir: GitHub katkısı, rol çıktısı, issue/task katkısı, akran değerlendirmesi ve sunum/demo performansı.

## 12. Asgari kabul kriterleri

- İlişkisel veri tabanı kullanılmalıdır.
- ER diyagramı bulunmalıdır.
- CRUD işlemleri çalışmalıdır.
- En az bir çoktan çoğa ilişki uygulamada kullanılmalıdır.
- Öğrenci yetkinliği ile sektör/pozisyon beklentisini karşılaştıran işlev bulunmalıdır.
- En az iki anlamlı sorgu/rapor ekranı bulunmalıdır.

## 13. Tasarım ve kapsam notları

- Bu projede görsel gösterişten önce veri modelinin doğruluğu önemlidir.
- Raporlarda sadece ham tablo listelemek yerine karar vermeyi destekleyen özetler tercih edilmelidir.
