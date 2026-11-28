# 4 Haftalık SDLC Eylem Planı

> Kaynak: Öğretim elemanı tarafından verilen resmî proje belgesi. Bu sürüm, okunabilirlik için Markdown'a dönüştürülmüştür; içerik değiştirilmemiştir.

*Proje 2 — Staj ve Sektör Yetkinlik Haritası | 4 hafta • 6 grup şablonu • ara teslim yok*

## 1. Amaç ve uygulama ilkeleri

Amaç; gerçek bir staj ve sektör yetkinlik senaryosunu gereksinim analizinden ilişkisel veri modeli, web geliştirme, SQL sorguları, test ve teslime kadar yönetmektir. Veri tabanı zorunlu, teknoloji seçimi serbesttir. Haftalık çıktılar ekip içinde tutulur; notlandırılmış ara teslim yoktur. Dördüncü hafta GitHub ve LMS üzerinden tek nihai teslim alınır.

## 2. Temel proje kapsamı ve asgari kabul koşulları

- En az öğrenci, firma, staj, sektör, yetkinlik ve öğrenci–yetkinlik ilişkisinden oluşan veri modeli.
- Normalizasyon (en az üçüncü normal forma kadar) değerlendirmesi; anlamlı PK/FK ve kısıtlar.
- Staj, firma ve yetkinlik bilgileri için çalışan temel CRUD; arama/filtre ve raporlama.
- Öğrencinin yetkinlikleri ile sektörün talep ettiği yetkinliklerin karşılaştırılması.
- En az üç JOIN sorgusu, örnek veri seti, güvenli SQL erişimi ve bütünlük testleri.
- Gerçek kişilere ait özel veri yerine sentetik/anonymize test verisi kullanımı.

## 3. Öğrenci rolleri

| Rol | Ana sorumluluk | Ortak ilke |
|---|---|---|
| Lider | Kapsam, issue/PR, koordinasyon ve teslim | Aynı zamanda geliştirici |
| Analist | Paydaş, gereksinim, veri sözlüğü ve kabul kriterleri | Aynı zamanda geliştirici |
| Test/Kalite | Test planı, veri bütünlüğü, negatif testler | Aynı zamanda geliştirici |
| Dokümantasyon/Sunum | ER, kurulum kılavuzu, rapor ve demo | Aynı zamanda geliştirici |

Üç kişilik grupta analist rolü liderle, dokümantasyon/test işlerinin bir bölümü diğer üyelerle paylaşılır. Beş kişilik grupta ek geliştirici, sorgu/raporlama veya veri kalitesi alt sorumluluğunu alır. Herkes kod/SQL katkısı üretir.

## 4. Haftalık faaliyetler

### 1. Hafta — Gereksinim analizi ve kavramsal veri modeli

Öğretim elemanı oturumu: soru-cevap, teknik engeller, tasarım kararları. Bu haftanın çıktıları yalnızca çalışma kanıtıdır; resmî ara teslim değildir.

#### P2-01 — Paydaş ve kullanım senaryolarını belirle

| Alan | Değer |
|---|---|
| SDLC | Gereksinim analizi |
| Öncelikli rol | Analist |
| Beklenen çıktı | Öğrenci, firma, staj, sektör yetkinliği kullanıcı senaryoları |
| Tamamlanma ölçütü | En az üç persona ve beş kullanıcı hikâyesi; ilgili işlevlere bağlanmış |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-02 — Fonksiyonel/fonksiyonel olmayan gereksinimleri oluştur

| Alan | Değer |
|---|---|
| SDLC | Gereksinim analizi |
| Öncelikli rol | Analist |
| Beklenen çıktı | FR/NFR listesi ve kabul kriterleri |
| Tamamlanma ölçütü | En az 10 FR, 4 NFR; her FR için gözlenebilir kabul kriteri |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-03 — Varlıkları ve veri sözlüğünü çıkar

| Alan | Değer |
|---|---|
| SDLC | Veri analizi |
| Öncelikli rol | Analist |
| Beklenen çıktı | Varlık listesi ve alan türleri |
| Tamamlanma ölçütü | Öğrenci, Firma, Staj, Yetkinlik, Sektör, ÖğrenciYetkinlik en azından modellenmiş |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-04 — Kavramsal ER diyagramını çiz

| Alan | Değer |
|---|---|
| SDLC | Veri tasarımı |
| Öncelikli rol | Geliştirici |
| Beklenen çıktı | ER diyagramı v1 |
| Tamamlanma ölçütü | Kardinaliteler, çoktan çoğa ilişkiler ve anahtar adayları belirtilmiş |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-05 — GitHub görev planını, iş yükünü ve araçları oluştur

| Alan | Değer |
|---|---|
| SDLC | Proje yönetimi |
| Öncelikli rol | Lider |
| Beklenen çıktı | README, issues ve görev listesi |
| Tamamlanma ölçütü | Her üyeye geliştirme işi atanmış; repository kurulmuş |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

### 2. Hafta — Mantıksal tasarım ve veri tabanı gerçekleştirme

Öğretim elemanı oturumu: soru-cevap, teknik engeller, tasarım kararları. Bu haftanın çıktıları yalnızca çalışma kanıtıdır; resmî ara teslim değildir.

#### P2-06 — İlişkisel şema, PK/FK ve kısıtları tasarla

| Alan | Değer |
|---|---|
| SDLC | Veri tasarımı |
| Öncelikli rol | Geliştirici |
| Beklenen çıktı | Şema v1; ilişki matrisi |
| Tamamlanma ölçütü | Bütün tablolar için PK; ilgili alanlarda FK/UNIQUE/NOT NULL tanımlanmış |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-07 — Normalizasyon analizi yap

| Alan | Değer |
|---|---|
| SDLC | Veri tasarımı |
| Öncelikli rol | Analist |
| Beklenen çıktı | 1NF–3NF gerekçe tablosu |
| Tamamlanma ölçütü | Tekrarlayan gruplar ve işlevsel bağımlılıklar açıklanmış |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-08 — SQL şema ve örnek veri betiklerini yaz

| Alan | Değer |
|---|---|
| SDLC | Gerçekleştirme |
| Öncelikli rol | Geliştirici |
| Beklenen çıktı | schema.sql, seed.sql |
| Tamamlanma ölçütü | Boş veri tabanında çalıştırılabilir ve örnek ilişkiler bütünlüğü bozulmaz |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-09 — Veritabanı erişimi ve temel CRUD geliştir

| Alan | Değer |
|---|---|
| SDLC | Gerçekleştirme |
| Öncelikli rol | Geliştirici |
| Beklenen çıktı | Çalışan veri erişim katmanı |
| Tamamlanma ölçütü | Staj, firma ve yetkinlik kayıtlarında oluştur/listele/güncelle/sil uygulanmış |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-10 — Temel web ekranlarını ve hata mesajlarını oluştur

| Alan | Değer |
|---|---|
| SDLC | Gerçekleştirme |
| Öncelikli rol | Dokümantasyon/Sunum |
| Beklenen çıktı | Ekranlar ve kullanım akışı |
| Tamamlanma ölçütü | Öğrenci en az bir temel senaryoyu uçtan uca tamamlayabiliyor |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

### 3. Hafta — Sorgulama, bütünlük ve bütünleştirme

Öğretim elemanı oturumu: soru-cevap, teknik engeller, tasarım kararları. Bu haftanın çıktıları yalnızca çalışma kanıtıdır; resmî ara teslim değildir.

#### P2-11 — Çoklu tablo sorguları ve filtreleme geliştir

| Alan | Değer |
|---|---|
| SDLC | Gerçekleştirme |
| Öncelikli rol | Geliştirici |
| Beklenen çıktı | Sorgu örnekleri ve filtre ekranı |
| Tamamlanma ölçütü | En az 3 JOIN sorgusu ve 3 filtre senaryosu çalışıyor |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-12 — Yetkinlik eşleştirme ve rapor ekranı geliştir

| Alan | Değer |
|---|---|
| SDLC | Gerçekleştirme |
| Öncelikli rol | Geliştirici |
| Beklenen çıktı | Yetkinlik–sektör karşılaştırması |
| Tamamlanma ölçütü | Örnek öğrencinin yetkinliği ile sektör gereksinimleri karşılaştırılabiliyor |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-13 — Veri doğrulama ve referans bütünlüğünü sınama

| Alan | Değer |
|---|---|
| SDLC | Test ve kalite |
| Öncelikli rol | Test/Kalite |
| Beklenen çıktı | Pozitif/negatif test kayıtları |
| Tamamlanma ölçütü | Geçersiz FK, boş zorunlu alan ve tekrar veri kontrol edilmiş |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-14 — Güvenli sorgu ve hassas veri tedbirlerini uygula

| Alan | Değer |
|---|---|
| SDLC | Test ve kalite |
| Öncelikli rol | Test/Kalite |
| Beklenen çıktı | Parametreli sorgu ve veri minimizasyonu notu |
| Tamamlanma ölçütü | Kullanıcı verisi SQL metnine doğrudan birleştirilmiyor; gerçek kişi verisi kullanılmıyor |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-15 — Entegrasyon ve hata düzeltme turu yap

| Alan | Değer |
|---|---|
| SDLC | Test ve kalite |
| Öncelikli rol | Tüm Ekip |
| Beklenen çıktı | Issue listesi, PR/commit referansları |
| Tamamlanma ölçütü | En az 5 işlevsel test çalıştırılmış; kritik hatalar kapatılmış |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

### 4. Hafta — Doğrulama, dokümantasyon ve nihai teslim

Öğretim elemanı oturumu: soru-cevap, teknik engeller, tasarım kararları. Bu haftanın çıktıları yalnızca çalışma kanıtıdır; resmî ara teslim değildir.

#### P2-16 — Gereksinim–test izlenebilirlik tablosunu tamamla

| Alan | Değer |
|---|---|
| SDLC | Doğrulama |
| Öncelikli rol | Test/Kalite |
| Beklenen çıktı | FR–test–sonuç matrisi |
| Tamamlanma ölçütü | Her zorunlu FR en az bir test ile eşleştirilmiş |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-17 — Şema, sorgu ve kurulum belgelerini tamamla

| Alan | Değer |
|---|---|
| SDLC | Dokümantasyon |
| Öncelikli rol | Dokümantasyon/Sunum |
| Beklenen çıktı | ER, DDL, örnek sorgular, README |
| Tamamlanma ölçütü | Temiz ortamda şema/seed adımlarıyla uygulama kurulabiliyor |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-18 — Kullanıcı kılavuzu ve teknik rapor hazırla

| Alan | Değer |
|---|---|
| SDLC | Dokümantasyon |
| Öncelikli rol | Dokümantasyon/Sunum |
| Beklenen çıktı | PDF rapor, ekran görüntüleri, kılavuz |
| Tamamlanma ölçütü | Kullanıcı iş akışları, model tercihleri, test sonuçları mevcut |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-19 — Ekip sunumu ve canlı demo senaryosu hazırla

| Alan | Değer |
|---|---|
| SDLC | Doğrulama |
| Öncelikli rol | Tüm Ekip |
| Beklenen çıktı | Sunum ve demo senaryo akışı |
| Tamamlanma ölçütü | Her üye kendi katkısını açıklar; canlı sorgu ve CRUD gösterilir |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

#### P2-20 — GitHub ve LMS nihai teslim kontrolünü yap

| Alan | Değer |
|---|---|
| SDLC | Teslim |
| Öncelikli rol | Lider |
| Beklenen çıktı | Sürüm etiketi, GitHub URL, LMS dosyaları |
| Tamamlanma ölçütü | Tüm zorunlu dosyalar mevcut; GitHub geçmişi bireysel katkıyı gösteriyor |
| Kanıt | İlgili GitHub issue, commit/PR bağlantısı veya docs/ altındaki sürümlenmiş belge. |

## 5. Örnek gereksinimden teste izlenebilirlik

| Kimlik | Gereksinim / doğrulama | Kanıt |
|---|---|---|
| FR-07 | Danışman, seçilen sektörün talep ettiği yetkinliklerde öğrenci eksiklerini görebilmeli. | Eşleştirme ekranı |
| AC-07.1 | En az iki gerekli yetkinlik eksikse bunlar ayrı listelenmeli. | Kabul kriteri |
| TC-07.1 | Örnek sektör/öğrenci verisiyle eksik yetkinlik raporu üret; beklenen liste ile karşılaştır. | Test sonucu ve ekran görüntüsü |

## 6. Dönem sonu teslim listesi

- GitHub repository; kaynak kod, SQL şema/seed, anlamlı commit ve issue/PR geçmişi.
- README: bağımlılıklar, ortam yapılandırması, veri tabanı kurulum ve çalıştırma.
- Teknik rapor: paydaşlar, gereksinimler, ER diyagramı, normalizasyon, sorgular, tasarım kararları.
- Test belgeleri: FR–TC izlenebilirliği, pozitif/negatif testler, hata sonuçları.
- Kullanıcı dokümanı, sunum ve ortak çalışan demo.
- LMS: teknik rapor, sunum, kullanıcı kılavuzu, GitHub bağlantısı.
- Her öğrenciden kısa bireysel katkı özeti ve akran değerlendirmesi (önerilen uygulama).

## 7. Çalışma ve notlandırma ilkeleri

Grup ürünü %60; bireysel katkı %40. Bireysel değerlendirmede GitHub geçmişi zorunlu kanıttır. Commit sayısı tek başına kalite göstergesi değildir; issue bağlantıları, kod/SQL değişikliklerinin niteliği, rol çıktıları, sunum ve akran görüşleri birlikte incelenir.

## Ek — Grup 2 rol dağılımı

Bu ek, son onaylanan 25 öğrencilik listeye göre düzenlenmiştir. Tüm öğrenciler esas görevlerinin yanında geliştiricidir. Proje 2 Grup 6 beş kişiliktir. Diğer gruplar dörder kişiliktir.

Resmî belgedeki 25 öğrencilik dağılım listesi kişisel veri içerdiği için bu sürüme alınmamıştır. Grubumuzun rolleri:

| Ad Soyad | GitHub | Proje 2 esas rolü | Geliştirici |
|---|---|---|---|
| Tarık Kılıç | TedT002 | Lider | Evet |
| Tahir Taş | rumeyus | Analist | Evet |
| Nilay Sezin Yalçın | nilaysezinyalcin-collab | Test/Kalite | Evet |
| Kamil Kurt | lilahoshi | Dokümantasyon/Sunum | Evet |

### Grup rotasyonu ve kimlik doğrulama

- Proje 1’de aynı grupta olan iki öğrenci Proje 2’de aynı grupta bulunmaz.
- Her öğrenci Proje 1’deki esas rolünden farklı bir Proje 2 esas rolü üstlenir.
- Proje 1’in beş kişilik grubundaki beş öğrenci Proje 2’nin beş kişilik grubunda yer almaz.

### Uygulama ve değerlendirme ilkeleri

Her hafta soru–cevap destek oturumu yapılabilir ancak resmi ara teslim yoktur. Kod/SQL katkısı GitHub kayıtlarıyla kanıtlanır. Değerlendirme modeli aynen korunur: grup ürünü 60 puan, bireysel katkı 40 puan; haftalık sözlü soru puanları yardımcı kanıttır.
