# 01 — P2-13 Veri Bütünlüğü Test Kayıtları

| Alan | Değer |
|---|---|
| Belge sürümü | v1.0 |
| Hazırlayan | Nilay Sezin Yalçın (Test/Kalite) |
| Tarih | 01.12.2026 |
| İlgili görev | P2-13 (#13) — Veri bütünlüğü ve negatif testler |
| Kaynak koşu | 01.12.2026, temel commit `066862d` (test dosyaları henüz birleştirilmemiş çalışma kopyası) |
| Sonuç kaynağı | `test-results/vitest-junit.xml` (Vitest, 36 dosya, 1154/1154 geçti) ve `test-results/tc-sonuclari.md` (`npm run test:ozet` çıktısı) |

İlgili belgeler: [Test planı](00-test-plani.md) · [Güvenli sorgu ve veri minimizasyonu notu](02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md) · [Entegrasyon turu raporu](03-p2-15-entegrasyon-turu-raporu.md) · [Hata kayıtları](04-hata-kayitlari.md) · [Test sonuç özeti](05-test-sonuc-ozeti.md) · [İzlenebilirlik matrisi](../09-izlenebilirlik.md)

---

## 1. Amaç ve kapsam

Bu belge, `db/schema.sql` içindeki veri bütünlüğü kurallarının (yabancı anahtar, zorunlu alan, benzersizlik, birincil anahtar, CHECK, iş kuralı trigger'ları ve silme davranışları) gerçek bir PostgreSQL 16 veri tabanına karşı çalıştırılan pozitif ve negatif testlerle doğrulandığını kayıt altına alır. Testler Vitest ile yazılmıştır ve `apps/api/test/butunluk/` dizinindedir; sonuçlar elle yazılmamış, JUnit çıktısından alınmıştır.

Kapsam:

- Şemadaki **101 veri tabanı nesnesinin** tamamı: 25 yabancı anahtar, 16 birincil anahtar, 15 UNIQUE kısıtı, 3 kısıt olmayan benzersiz indeks, 26 CHECK kısıtı ve 16 iş kuralı trigger'ı.
- Şemadaki NOT NULL sütunlar (50'si doğrudan, 10'u gerekçeli istisna olarak; bkz. Bölüm 6.2).
- Silme davranışları (RESTRICT, CASCADE) ve pasifleştirme ilkesi (NFR-06).
- İş kurallarına bağlı FR testleri (hesap/rol, firma sektörü, talepler, öğrenci yetkinliği, başvuru ve staj yaşam döngüsü) ve rapor sorguları (FR-27, FR-30).

Kapsam dışı: HTTP katmanı (bkz. [03](03-p2-15-entegrasyon-turu-raporu.md)), güvenlik testleri (bkz. [02](02-p2-14-guvenli-sorgu-ve-veri-minimizasyonu.md)) ve eşzamanlı yazma yarışları (bu pakette yoktur; mevcut `transaction.integration.test.ts` ve `lock-timeout.integration.test.ts` testleri ayrı bir katmandadır).

### 1.1 Görev ölçütünün eşlenmesi

| Eylem planı ölçütü | Bu belgede |
|---|---|
| Geçersiz FK | Bölüm 6.1 (TC-N04.101 – 125) ve Bölüm 6.7 (TC-N06.x) |
| Boş zorunlu alan | Bölüm 6.2 (TC-N04.201 – 249) |
| Tekrar veri | Bölüm 6.3 ve 6.4 (TC-N04.301 – 346) |
| (ek) CHECK ve iş kuralları | Bölüm 6.5, 6.6 ve 6.8 |

## 2. Test ortamı

| Bileşen | Değer |
|---|---|
| Veri tabanı | PostgreSQL 16.16 (Docker, `postgres:16.16-alpine`, ICU `tr-TR` yerel ayarı) |
| Çalışma zamanı | Node.js 24 |
| Test aracı | Vitest 4.1.12, node-postgres; HTTP katmanı bu pakette kullanılmaz |
| Test veri tabanı | `…_test` ile biten ayrı veri tabanı; her koşuda yalnızca şema kurulur, geliştirme veri tabanına dokunulmaz |
| Çalıştırma | `npm run test:butunluk` (komutlar için bkz. Bölüm 9) |

Test veri tabanı kapısı: ad `_test` ile bitmeli, sunucu yerel olmalı ve geliştirme veri tabanıyla aynı olmamalıdır; aksi halde hiçbir işlem yapılmadan durulur.

## 3. Yöntem

1. **Gerçek veri tabanı, taklit yok.** Kısıtlar ve trigger'lar PostgreSQL'in kendisinde sınanır; veri tabanı mock'lanmaz.
2. **Her negatif test yalnızca "hata oluştu" demez.** Test, hatanın **SQLSTATE kodunu** ve **ihlal edilen kuralın kimliğini** doğrular:
   - FK: `23503` + kısıt adı (`fk_…`)
   - UNIQUE / PK: `23505` + kısıt veya indeks adı (`uq_…`, `pk_…`)
   - CHECK: `23514` + kısıt adı (`ck_…`)
   - NOT NULL: `23502` + tablo ve sütun adı (bu hatada kısıt adı boştur)
   - İş kuralı trigger'ı: `23514` + mesajın `İK-xx:` öneki (İK-06 için `23001`)

   Böylece bir kısıt silinirse ya da başka bir kural onu gölgelerse test, yanlış nedenle geçmek yerine kırılır. İşlem hiç reddedilmezse testin kendisi de başarısız olur.
3. **Her negatifin pozitif eşi vardır.** Aynı satır geçerli veriyle eklenir ve kabul edilir; bu, kuralın aşırı katı olmadığını ve negatif testin yalnızca hedef kuralı ihlal ettiğini gösterir. (Yalnızca `[N]` içeren az sayıdaki TC tasarım gereği tek yönlüdür; bkz. [05](05-test-sonuc-ozeti.md).)
4. **Tek-kural ilkesi.** Her negatif test, tek bir kuralı ihlal eden veriyle kurulur; diğer tüm sütunlar geçerli tutulur. Aksi halde hata, başka bir kısıttan gelebilir ve test yanlış kanıt üretirdi.
5. **Yalıtım.** Her test kendi minimum verisini bir işlem içinde kurar ve işlemi geri alır (ROLLBACK); testler birbirini etkilemez, sıra bağımlılığı yoktur. İK-22 gibi COMMIT anında denetlenen kurallarda gerçek COMMIT yapılır ve veri tabanı test sonunda temizlenir.
6. **Gölgelenmeler** (bir trigger'ın, bir kısıta ulaşılmadan önce işlemi durdurması) tespit edilip belgelenir; gerektiğinde trigger, geri alınan işlem içinde devre dışı bırakılarak alttaki kısıt ayrıca sınanır (Bölüm 7).
7. **Kapsam meta-testi.** Veri tabanı katalogları (`pg_constraint`, `pg_index`, `pg_trigger`, `information_schema.columns`) okunur ve `kapsam-kaydi.ts` / `not-null-kaydi.ts` ile **iki yönlü** karşılaştırılır: şemadaki her nesne en az bir TC ile eşlenmiş olmalı, kayıttaki her ad şemada bulunmalı (bayat kayıt olmamalı), kayıttaki her TC başlıkta geçmeli ve atlanmış/beklenen-hata işaretli olmamalıdır. Yeni bir kısıt eklenip testi unutulursa ya da kısıt silinip kayıt bayat kalırsa meta-test kırılır.

## 4. Sonuç özeti

Koşu sonucu: **227 TC, 400 test, tamamı geçti; kalan 0.** (Vitest'in tamamı: 1154/1154 geçti; bu belgenin kapsamı `test/butunluk/` altındaki 10 dosyadır.)

| Kategori | TC aralığı | TC sayısı | Test sayısı | Geçen | Kalan |
|---|---|---|---|---|---|
| Yabancı anahtar (FK) | TC-N04.101 – 125 | 25 | 52 | 25 | 0 |
| NOT NULL | TC-N04.201 – 249 | 49 | 99 | 49 | 0 |
| UNIQUE ve bilinen sınır kayıtları | TC-N04.301 – 320 | 19 | 36 | 19 | 0 |
| Birincil anahtar (PK) | TC-N04.331 – 346 | 16 | 33 | 16 | 0 |
| CHECK | TC-N04.401 – 426 | 26 | 52 | 26 | 0 |
| İş kuralı trigger'ları ve FR'ye izlenen DB testleri | TC-02 … TC-41 | 57 | 80 | 57 | 0 |
| Silme davranışı (RESTRICT / CASCADE / pasifleştirme) | TC-N06.1 – 14 | 13 | 24 | 13 | 0 |
| Rapor sorguları (FR-27, FR-30) | TC-27.x, TC-30.x | 17 | 18 | 17 | 0 |
| Kapsam meta-testi | TC-N04.701 – 705 | 5 | 6 | 5 | 0 |
| **Toplam** | | **227** | **400** | **227** | **0** |

Bilinen hata (`Kaldı (bilinen hata)`) ve gerekçesiz atlanan test yoktur. Bu paketin hiçbir testi `.skip`, `.todo` veya `.fails` ile işaretli değildir; bu, TC-N04.703 ile otomatik denetlenir.

### 4.1 Şema nesnelerinin kapsamı (TC-N04.701 / 702)

| Nesne türü | Şemadaki sayı | Eşlenen | Eşlenmeyen |
|---|---|---|---|
| Yabancı anahtar | 25 | 25 | 0 |
| Birincil anahtar | 16 | 16 | 0 |
| UNIQUE kısıtı | 15 | 15 | 0 |
| Benzersiz indeks (kısıt olmayan) | 3 | 3 | 0 |
| CHECK | 26 | 26 | 0 |
| Trigger | 16 | 16 | 0 |
| EXCLUDE (TC-N04.705) | 0 | — | — |
| **Toplam** | **101** | **101** | **0** |

Not: `uq_basvuru_etkin` (kısmi benzersiz indeks) ve `fk_ogrenci_yetkinlik_ogrenci` (CASCADE) için ayrı TC yazılmamış, sırasıyla TC-20.1 / 20.2 ve TC-08.5 ile eşlenmiştir; katalogdaki TC-N04.318 ve TC-N06.13 bu nedenle yoktur.

### 4.2 İş kuralı trigger'ları ve kanıt TC'leri

| Trigger | İş kuralı | Kural | Kanıt TC |
|---|---|---|---|
| `trg_koordinator_ik28_rol` | İK-28 | Profil, hesabın rolüyle uyumlu olmalı; profili olan hesabın rolü değişmez | TC-02.2 |
| `trg_ogrenci_ik28_rol` | İK-28 | Profil, hesabın rolüyle uyumlu olmalı; profili olan hesabın rolü değişmez | TC-02.1 |
| `trg_firma_ik28_rol` | İK-28 | Profil, hesabın rolüyle uyumlu olmalı; profili olan hesabın rolü değişmez | TC-02.3 |
| `trg_kullanici_ik28_rol_degisikligi` | İK-28 | Profil, hesabın rolüyle uyumlu olmalı; profili olan hesabın rolü değişmez | TC-02.4 |
| `trg_pozisyon_ik39_firma_sektor` | İK-39 | Sektörü olmayan firma pozisyon açamaz; aktif pozisyonu olan firmanın sektörü kaldırılamaz | TC-17.1 |
| `trg_firma_ik39_sektor_kaldirma` | İK-39 | Sektörü olmayan firma pozisyon açamaz; aktif pozisyonu olan firmanın sektörü kaldırılamaz | TC-17.2 |
| `trg_ogrenci_yetkinlik_ik04_seviye` | İK-04 | Yetkinlik seviyesi yalnızca artar (düşük veya eşit seviye eklenemez) | TC-07.2, TC-07.3, TC-07.5, TC-07.6 |
| `trg_ogrenci_yetkinlik_ik06_silme` | İK-06 | Onaylı yetkinlik kaydı silinemez | TC-08.2, TC-08.3 |
| `trg_ogrenci_yetkinlik_ik11_firma_karar` | İK-11 | Firma kararı yalnızca kendi stajyerinin kaydına verilebilir | TC-13.2, TC-41.1, TC-N04.122 |
| `trg_basvuru_ik18_aktif_pozisyon` | İK-18 | Pasif pozisyona başvuru yapılamaz | TC-18.2, TC-20.3 |
| `trg_staj_ik23_kabul_basvuru` | İK-23 | Staj yalnızca kabul edilmiş başvurudan doğar; stajı olan kabul geri alınamaz | TC-21.1 |
| `trg_basvuru_ik23_kabul_geri_alma` | İK-23 | Staj yalnızca kabul edilmiş başvurudan doğar; stajı olan kabul geri alınamaz | TC-21.4 |
| `trg_staj_ik51_basvuru_kapat` | İK-51 | Başvuru yalnızca sonlanmış stajdan kapanır | TC-22.2 |
| `trg_basvuru_ik51_kapanma` | İK-51 | Başvuru yalnızca sonlanmış stajdan kapanır | TC-22.4 |
| `trg_staj_ik52_sonlanmis` | İK-52 | Sonlanmış staj başka duruma geçemez | TC-22.3 |
| `trg_basvuru_ik22_kabul_staj` | İK-22 | Kabul edilen başvurunun stajı aynı işlemde oluşmalıdır | TC-21.2 |

## 5. Görev tamamlanma ölçütünün karşılanması

Eylem planındaki ölçüt: **"Geçersiz FK, boş zorunlu alan ve tekrar veri kontrol edilmiş."** Üç alt ölçüt de otomatik testlerle, her biri kısıt adı düzeyinde karşılanmıştır:

| Ölçüt | Karşılığı | Kanıt | Sonuç |
|---|---|---|---|
| Geçersiz FK | 25 yabancı anahtarın her biri için var olmayan (veya sabit ölçek dışı) referansla ekleme denenir; `23503` ve kısıt adı doğrulanır. Silme tarafında 11 RESTRICT senaryosu bağlı kaydı olan ana kaydın silinemediğini gösterir. | TC-N04.101 – 125, TC-N06.1 – 11 (36 TC) | Geçti |
| Boş zorunlu alan | Şemadaki zorunlu alanların 50'si için NULL ile ekleme denenir; `23502`, tablo ve sütun adı doğrulanır. Kapsam meta-testi (TC-N04.704) bu listeyi şemadaki NOT NULL sütunlarıyla iki yönlü karşılaştırır; kapsam dışı kalan 10 sütun gerekçelidir (Bölüm 6.2). | TC-N04.201 – 249, TC-N04.704 (50 TC) | Geçti |
| Tekrar veri | 15 UNIQUE kısıtı, 3 benzersiz indeks (büyük/küçük harf duyarsızlık dahil) ve 16 birincil anahtar için ikinci kayıt denenir; `23505` ve kısıt/indeks adı doğrulanır. | TC-N04.301 – 346 (35 TC), TC-20.1 – 20.2 | Geçti |

Ölçütün ötesinde 26 CHECK kısıtı, 16 iş kuralı trigger'ı ve silme davranışları da aynı yöntemle sınanmış, tüm şema nesnelerinin eşlendiği kapsam meta-testiyle kanıtlanmıştır.

## 6. Test kayıtları

Sütunlar: **Test ID** (başlıkta aynen geçen kimlik) · **Gereksinim** (ilgili FR/NFR; ayrıca testin başlığında anılan AC/İK) · **Tür** (N: negatif, P: pozitif; "N, P" negatif ve pozitif eşi) · **Amaç** (test başlığı) · **Adım** · **Beklenen** (SQLSTATE ve ayırt edici kimlik) · **Gerçekleşen** · **Sonuç**. "Gerçekleşen" sütunu, testin geçmesiyle kanıtlanan gözlemi özetler; testler beklenen kodu ve kimliği birebir karşılaştırdığı için bu, JUnit sonucuyla aynıdır.

### 6.1 Yabancı anahtar (FK) — 25 TC

Dosya: `apps/api/test/butunluk/fk.test.ts`. Her tablo-sütun çifti için tek bir sütun var olmayan değere çevrilir, diğerleri geçerli kalır.

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-N04.101 | NFR-04; İK-28 | N, P | koordinator.kullanici_id var olmayan kullanıcıya bağlanamaz (İK-28 trigger kaydı bulamayınca FK'ye bırakır) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_koordinator_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.102 | NFR-04 | N, P | ogrenci.kullanici_id var olmayan kullanıcıya bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_ogrenci_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.103 | NFR-04 | N, P | ogrenci.koordinator_id var olmayan koordinatöre bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_ogrenci_koordinator` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.104 | NFR-04 | N, P | firma.kullanici_id var olmayan kullanıcıya bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_firma_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.105 | NFR-04 | N, P | firma.sektor_id var olmayan sektöre bağlanamaz (INSERT) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_firma_sektor` (INSERT ve UPDATE) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.106 | NFR-04 | N, P | yetkinlik.kategori_id var olmayan kategoriye bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_yetkinlik_kategori` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.107 | NFR-04 | N, P | yetkinlik_talebi.firma_id var olmayan firmaya bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_yetkinlik_talebi_firma` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.108 | NFR-04 | N, P | yetkinlik_talebi.kategori_id var olmayan kategoriye bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_yetkinlik_talebi_kategori` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.109 | NFR-04 | N, P | yetkinlik_talebi.karar_veren_koordinator_id var olmayan koordinatöre bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_yetkinlik_talebi_koordinator` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.110 | NFR-04 | N, P | yetkinlik_talebi.olusturulan_yetkinlik_id var olmayan yetkinliğe bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_yetkinlik_talebi_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.111 | NFR-04 | N, P | sektor_talebi.firma_id var olmayan firmaya bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_sektor_talebi_firma` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.112 | NFR-04 | N, P | sektor_talebi.karar_veren_koordinator_id var olmayan koordinatöre bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_sektor_talebi_koordinator` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.113 | NFR-04 | N, P | sektor_talebi.olusturulan_sektor_id var olmayan sektöre bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_sektor_talebi_sektor` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.114 | NFR-04; İK-39 | N, P | pozisyon.firma_id var olmayan firmaya bağlanamaz (İK-39 trigger kaydı bulamayınca FK'ye bırakır) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_pozisyon_firma` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.115 | NFR-04 | N, P | pozisyon_yetkinlik.pozisyon_id var olmayan pozisyona bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_pozisyon_yetkinlik_pozisyon` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.116 | NFR-04 | N, P | pozisyon_yetkinlik.yetkinlik_id var olmayan yetkinliğe bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_pozisyon_yetkinlik_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.117 | NFR-04; İK-01 | N, P | pozisyon_yetkinlik.min_seviye_id 4 (sabit ölçek dışı) olamaz (İK-01) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_pozisyon_yetkinlik_seviye` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.118 | NFR-04 | N, P | pozisyon_yetkinlik.min_onay_duzeyi_id 4 (sabit ölçek dışı) olamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_pozisyon_yetkinlik_onay_duzeyi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.119 | NFR-04 | N, P | ogrenci_yetkinlik.ogrenci_id var olmayan öğrenciye bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_ogrenci_yetkinlik_ogrenci` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.120 | NFR-04; İK-02 | N, P | ogrenci_yetkinlik.yetkinlik_id var olmayan yetkinliğe bağlanamaz (İK-02: serbest metin yok) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_ogrenci_yetkinlik_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.121 | NFR-04; İK-01 | N, P | ogrenci_yetkinlik.seviye_id 4 (sabit ölçek dışı) olamaz (İK-01) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_ogrenci_yetkinlik_seviye` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.122 | NFR-04; İK-11 | N, P | var olmayan firma için firma kararı, trigger AÇIKKEN İK-11 ile durdurulur (FK gölgelenir) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | Trigger açıkken `İK-11:` önekli 23514 (`trg_ogrenci_yetkinlik_ik11_firma_karar`); trigger kapalıyken 23503 `fk_ogrenci_yetkinlik_firma` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.123 | NFR-04 | N, P | basvuru.ogrenci_id var olmayan öğrenciye bağlanamaz | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_basvuru_ogrenci` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.124 | NFR-04; İK-18 | N, P | basvuru.pozisyon_id var olmayan pozisyona bağlanamaz (İK-18 trigger kaydı bulamayınca FK'ye bırakır) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_basvuru_pozisyon` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.125 | NFR-04; İK-23 | N, P | staj.basvuru_id var olmayan başvuruya bağlanamaz (İK-23 trigger kaydı bulamayınca FK'ye bırakır) | Var olmayan (veya ölçek dışı) referansla INSERT (N); aynı satır geçerli referansla INSERT (P) | 23503 `fk_staj_basvuru` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |

### 6.2 NOT NULL — 49 TC

Dosya: `apps/api/test/butunluk/not-null.test.ts`; liste `not-null-kaydi.ts` içindedir. Sınanan sütun sayısı 50'dir (TC-N04.224 iki sütunu birlikte sınar).

Sınanmayan 10 NOT NULL sütun gerekçelidir: bunlarda NULL'ı reddeden şey kullanıcı verisi değil varsayılan değer mekanizmasıdır (sütun hiç yazılmazsa `DEFAULT` devreye girer; hata oluşmaz). Bunlar `kullanici.sifre_degistirilmeli`, `kullanici.olusturma_tarihi`, `yetkinlik_talebi.talep_tarihi`, `sektor_talebi.talep_tarihi`, `pozisyon.olusturma_tarihi`, `pozisyon_yetkinlik.min_onay_duzeyi_id`, `pozisyon_yetkinlik.onem`, `ogrenci_yetkinlik.eklenme_tarihi`, `basvuru.basvuru_tarihi` ve `staj.durum` sütunlarıdır; bunlardan `min_onay_duzeyi_id`, `onem` ve `staj.durum` için değer kümesi ayrıca FK/CHECK testleriyle sınanır (TC-N04.118, 416, 426). Kimlik (IDENTITY) ve birincil anahtar sütunları otomatik muaftır; bütünlükleri PK testleriyle sınanır.

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-N04.201 | NFR-04 | N, P | kullanici.kullanici_adi boş (NULL) bırakılamaz | `kullanici.kullanici_adi` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `kullanici.kullanici_adi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.202 | NFR-04 | N, P | kullanici.eposta boş (NULL) bırakılamaz | `kullanici.eposta` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `kullanici.eposta` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.203 | NFR-04 | N, P | kullanici.sifre_hash boş (NULL) bırakılamaz | `kullanici.sifre_hash` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `kullanici.sifre_hash` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.204 | NFR-04 | N, P | kullanici.rol boş (NULL) bırakılamaz | `kullanici.rol` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `kullanici.rol` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.205 | NFR-04 | N, P | kullanici.aktif_mi boş (NULL) bırakılamaz | `kullanici.aktif_mi` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `kullanici.aktif_mi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.206 | NFR-04 | N, P | koordinator.kullanici_id boş (NULL) bırakılamaz | `koordinator.kullanici_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `koordinator.kullanici_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.207 | NFR-04 | N, P | koordinator.ad boş (NULL) bırakılamaz | `koordinator.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `koordinator.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.208 | NFR-04 | N, P | koordinator.soyad boş (NULL) bırakılamaz | `koordinator.soyad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `koordinator.soyad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.209 | NFR-04 | N, P | koordinator.bolum boş (NULL) bırakılamaz | `koordinator.bolum` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `koordinator.bolum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.210 | NFR-04 | N, P | ogrenci.kullanici_id boş (NULL) bırakılamaz | `ogrenci.kullanici_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci.kullanici_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.211 | NFR-04 | N, P | ogrenci.koordinator_id boş (NULL) bırakılamaz | `ogrenci.koordinator_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci.koordinator_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.212 | NFR-04 | N, P | ogrenci.ogrenci_no boş (NULL) bırakılamaz | `ogrenci.ogrenci_no` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci.ogrenci_no` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.213 | NFR-04 | N, P | ogrenci.ad boş (NULL) bırakılamaz | `ogrenci.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.214 | NFR-04 | N, P | ogrenci.soyad boş (NULL) bırakılamaz | `ogrenci.soyad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci.soyad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.215 | NFR-04 | N, P | ogrenci.bolum boş (NULL) bırakılamaz | `ogrenci.bolum` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci.bolum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.216 | NFR-04 | N, P | ogrenci.sinif boş (NULL) bırakılamaz | `ogrenci.sinif` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci.sinif` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.217 | NFR-04 | N, P | sektor.ad boş (NULL) bırakılamaz | `sektor.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `sektor.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.218 | NFR-04 | N, P | firma.kullanici_id boş (NULL) bırakılamaz | `firma.kullanici_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `firma.kullanici_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.219 | NFR-04 | N, P | firma.ad boş (NULL) bırakılamaz | `firma.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `firma.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.220 | NFR-04 | N, P | yetkinlik_kategori.ad boş (NULL) bırakılamaz | `yetkinlik_kategori.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `yetkinlik_kategori.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.221 | NFR-04 | N, P | yetkinlik.kategori_id boş (NULL) bırakılamaz | `yetkinlik.kategori_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `yetkinlik.kategori_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.222 | NFR-04 | N, P | yetkinlik.ad boş (NULL) bırakılamaz | `yetkinlik.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `yetkinlik.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.223 | NFR-04 | N, P | seviye.ad boş (NULL) bırakılamaz | `seviye.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `seviye.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.224 | NFR-04 | N, P | seviye.tanim ve onay_duzeyi.ad boş (NULL) bırakılamaz | `seviye.tanim / onay_duzeyi.ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `seviye.tanim` ve `onay_duzeyi.ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.225 | NFR-04 | N, P | yetkinlik_talebi.firma_id boş (NULL) bırakılamaz | `yetkinlik_talebi.firma_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `yetkinlik_talebi.firma_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.226 | NFR-04 | N, P | yetkinlik_talebi.onerilen_ad boş (NULL) bırakılamaz | `yetkinlik_talebi.onerilen_ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `yetkinlik_talebi.onerilen_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.227 | NFR-04 | N, P | yetkinlik_talebi.kategori_id boş (NULL) bırakılamaz | `yetkinlik_talebi.kategori_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `yetkinlik_talebi.kategori_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.228 | NFR-04 | N, P | yetkinlik_talebi.durum boş (NULL) bırakılamaz | `yetkinlik_talebi.durum` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `yetkinlik_talebi.durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.229 | NFR-04 | N, P | sektor_talebi.firma_id boş (NULL) bırakılamaz | `sektor_talebi.firma_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `sektor_talebi.firma_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.230 | NFR-04 | N, P | sektor_talebi.onerilen_ad boş (NULL) bırakılamaz | `sektor_talebi.onerilen_ad` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `sektor_talebi.onerilen_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.231 | NFR-04 | N, P | pozisyon.firma_id boş (NULL) bırakılamaz | `pozisyon.firma_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon.firma_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.232 | NFR-04 | N, P | pozisyon.baslik boş (NULL) bırakılamaz | `pozisyon.baslik` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon.baslik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.233 | NFR-04 | N, P | pozisyon.pozisyon_turu boş (NULL) bırakılamaz | `pozisyon.pozisyon_turu` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon.pozisyon_turu` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.234 | NFR-04 | N, P | pozisyon.calisma_sekli boş (NULL) bırakılamaz | `pozisyon.calisma_sekli` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon.calisma_sekli` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.235 | NFR-04 | N, P | pozisyon.aktif_mi boş (NULL) bırakılamaz | `pozisyon.aktif_mi` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon.aktif_mi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.236 | NFR-04 | N, P | pozisyon_yetkinlik.pozisyon_id boş (NULL) bırakılamaz | `pozisyon_yetkinlik.pozisyon_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon_yetkinlik.pozisyon_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.237 | NFR-04 | N, P | pozisyon_yetkinlik.yetkinlik_id boş (NULL) bırakılamaz | `pozisyon_yetkinlik.yetkinlik_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon_yetkinlik.yetkinlik_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.238 | NFR-04 | N, P | pozisyon_yetkinlik.min_seviye_id boş (NULL) bırakılamaz | `pozisyon_yetkinlik.min_seviye_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `pozisyon_yetkinlik.min_seviye_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.239 | NFR-04 | N, P | ogrenci_yetkinlik.ogrenci_id boş (NULL) bırakılamaz | `ogrenci_yetkinlik.ogrenci_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci_yetkinlik.ogrenci_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.240 | NFR-04 | N, P | ogrenci_yetkinlik.yetkinlik_id boş (NULL) bırakılamaz | `ogrenci_yetkinlik.yetkinlik_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci_yetkinlik.yetkinlik_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.241 | NFR-04 | N, P | ogrenci_yetkinlik.seviye_id boş (NULL) bırakılamaz | `ogrenci_yetkinlik.seviye_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci_yetkinlik.seviye_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.242 | NFR-04 | N, P | ogrenci_yetkinlik.koordinator_durum boş (NULL) bırakılamaz | `ogrenci_yetkinlik.koordinator_durum` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci_yetkinlik.koordinator_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.243 | NFR-04 | N, P | ogrenci_yetkinlik.firma_durum boş (NULL) bırakılamaz | `ogrenci_yetkinlik.firma_durum` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `ogrenci_yetkinlik.firma_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.244 | NFR-04 | N, P | basvuru.ogrenci_id boş (NULL) bırakılamaz | `basvuru.ogrenci_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `basvuru.ogrenci_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.245 | NFR-04 | N, P | basvuru.pozisyon_id boş (NULL) bırakılamaz | `basvuru.pozisyon_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `basvuru.pozisyon_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.246 | NFR-04 | N, P | basvuru.durum boş (NULL) bırakılamaz | `basvuru.durum` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `basvuru.durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.247 | NFR-04 | N, P | staj.basvuru_id boş (NULL) bırakılamaz | `staj.basvuru_id` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `staj.basvuru_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.248 | NFR-04 | N, P | staj.baslangic_tarihi boş (NULL) bırakılamaz | `staj.baslangic_tarihi` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `staj.baslangic_tarihi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.249 | NFR-04 | N, P | sektor_talebi.durum boş (NULL) bırakılamaz | `sektor_talebi.durum` NULL bırakılarak INSERT (N); değer verilerek INSERT (P) | 23502, `sektor_talebi.durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |

### 6.3 UNIQUE ve bilinen sınır kayıtları — 19 TC

Dosya: `apps/api/test/butunluk/benzersizlik.test.ts`. TC-N04.319 ve 320 hata değil, bilinen sınırın **davranış kaydıdır** (yalnızca `[P]`; bkz. Bölüm 7.2).

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-N04.301 | NFR-04; İK-30; AC-25.3 | N, P | "ali" varken "ALI" ve "Ali" kullanıcı adı eklenemez (İK-30, AC-25.3) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_kullanici_kullanici_adi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.302 | NFR-04; AC-25.3 | N, P | "a@ornek.example" varken "A@ORNEK.EXAMPLE" e-postası eklenemez (AC-25.3) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_kullanici_eposta` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.303 | NFR-04 | N, P | aynı kullanıcıya ikinci koordinatör profili (1:0..1) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_koordinator_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.304 | NFR-04 | N, P | aynı kullanıcıya ikinci öğrenci profili | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_ogrenci_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.305 | NFR-04; AC-25.3 | N, P | aynı öğrenci numarası ikinci kez kullanılamaz (AC-25.3) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_ogrenci_ogrenci_no` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.306 | NFR-04 | N, P | aynı kullanıcıya ikinci firma profili | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_firma_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.307 | NFR-04; AC-14.3 | N, P | aynı firma adı ikinci kez kullanılamaz (AC-14.3) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_firma_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.308 | NFR-04; AC-11.2 | N, P | aynı sektör adı ikinci kez eklenemez (AC-11.2) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_sektor_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.309 | NFR-04 | N, P | aynı yetkinlik kategorisi adı ikinci kez eklenemez | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_yetkinlik_kategori_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.310 | NFR-04; AC-11.2 | N, P | aynı yetkinlik adı ikinci kez eklenemez (AC-11.2) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_yetkinlik_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.311 | NFR-04; İK-01 | N, P | seviye adı "Orta" başka bir seviyeye verilemez (İK-01) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_seviye_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.312 | NFR-04 | N, P | onay düzeyi adı "Beyan" başka bir düzeye verilemez | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_onay_duzeyi_ad` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.313 | NFR-04; İK-17 | N, P | iki onaylı yetkinlik talebi aynı yetkinliğe bağlanamaz (İK-17) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_yetkinlik_talebi_olusturulan_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.314 | NFR-04; İK-40 | N, P | iki onaylı sektör talebi aynı sektöre bağlanamaz (İK-40) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_sektor_talebi_olusturulan_sektor` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.315 | NFR-04 | N, P | aynı firmada aynı başlıkla ikinci pozisyon açılamaz | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_pozisyon_firma_baslik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.316 | NFR-04 | N, P | reddedilmiş kaydın aynı seviyesi tekrar eklenemez (trigger geçer, UNIQUE keser) | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_ogrenci_yetkinlik_seviye` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.317 | NFR-04 | N, P | aynı başvuruya ikinci staj eklenemez | Aynı değerle ikinci kayıt (N); farklı değerle kayıt (P) | 23505 `uq_staj_basvuru` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.319 | NFR-04 | P | bilinen sınır: uq_firma_ad, uq_yetkinlik_ad, uq_sektor_ad harf duyarlıdır ("Python" varken "python" eklenebilir) | Harf farkıyla ikinci kayıt eklenir (davranış kaydı) | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-N04.320 | NFR-04 | P | bilinen sınır: uq_kullanici_kullanici_adi ICU kökünde "İrem" ile "irem" ayrı sayılır | Harf farkıyla ikinci kayıt eklenir (davranış kaydı) | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |

### 6.4 Birincil anahtar (PK) — 16 TC

Dosya: `apps/api/test/butunluk/benzersizlik.test.ts`. Kimlik sütunlu tablolarda mevcut kimlik `OVERRIDING SYSTEM VALUE` ile tekrar yazılır; `seviye`, `onay_duzeyi` ve bileşik anahtarlı `pozisyon_yetkinlik` için doğrudan tekrar denenir. TC-N04.331 tablo listesinin `pg_tables` ile aynı olduğunu doğrular (yeni tablo eklenip PK testi unutulamaz).

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-N04.331 | NFR-04 | N, P | pk_kullanici mevcut kimlik/anahtar tekrar kullanılamaz | Tablo listesi pg_tables ile karşılaştırılır (P); mevcut anahtarla INSERT (N) | 23505 `pk_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.332 | NFR-04 | N, P | pk_koordinator mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_koordinator` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.333 | NFR-04 | N, P | pk_ogrenci mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_ogrenci` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.334 | NFR-04 | N, P | pk_sektor mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_sektor` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.335 | NFR-04 | N, P | pk_firma mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_firma` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.336 | NFR-04 | N, P | pk_yetkinlik_kategori mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_yetkinlik_kategori` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.337 | NFR-04 | N, P | pk_yetkinlik mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.338 | NFR-04 | N, P | pk_seviye mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_seviye` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.339 | NFR-04 | N, P | pk_onay_duzeyi mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_onay_duzeyi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.340 | NFR-04 | N, P | pk_yetkinlik_talebi mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_yetkinlik_talebi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.341 | NFR-04 | N, P | pk_sektor_talebi mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_sektor_talebi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.342 | NFR-04 | N, P | pk_pozisyon mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_pozisyon` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.343 | NFR-04; AC-15.3 | N, P | pk_pozisyon_yetkinlik (bileşik anahtar, AC-15.3) mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_pozisyon_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.344 | NFR-04 | N, P | pk_ogrenci_yetkinlik mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_ogrenci_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.345 | NFR-04 | N, P | pk_basvuru mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_basvuru` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.346 | NFR-04 | N, P | pk_staj mevcut kimlik/anahtar tekrar kullanılamaz | Mevcut anahtarla ikinci INSERT (N); yeni anahtarla INSERT (P) | 23505 `pk_staj` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |

### 6.5 CHECK — 26 TC

Dosya: `apps/api/test/butunluk/check.test.ts`. Pozitif eş, kuralın sınır değerini (ör. `sinif` 1 ve 4, `hakkimda` 2000 karakter) kabul eder.

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-N04.401 | NFR-04 | N, P | ck_kullanici_rol ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_kullanici_rol` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.402 | NFR-04 | N, P | ck_ogrenci_sinif ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_sinif` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.403 | NFR-04 | N, P | ck_ogrenci_hakkimda ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_hakkimda` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.404 | NFR-04 | N, P | ck_seviye_id ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_seviye_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.405 | NFR-04 | N, P | ck_onay_duzeyi_id ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_onay_duzeyi_id` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.406 | NFR-04 | N, P | ck_yetkinlik_talebi_durum ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_yetkinlik_talebi_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.407 | NFR-04 | N, P | ck_yetkinlik_talebi_karar_alanlari ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_yetkinlik_talebi_karar_alanlari` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.408 | NFR-04 | N, P | ck_yetkinlik_talebi_olusturulan ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_yetkinlik_talebi_olusturulan` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.409 | NFR-04 | N, P | ck_yetkinlik_talebi_ret_gerekcesi ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_yetkinlik_talebi_ret_gerekcesi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.410 | NFR-04 | N, P | ck_sektor_talebi_durum ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_sektor_talebi_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.411 | NFR-04 | N, P | ck_sektor_talebi_karar_alanlari ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_sektor_talebi_karar_alanlari` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.412 | NFR-04 | N, P | ck_sektor_talebi_olusturulan ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_sektor_talebi_olusturulan` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.413 | NFR-04 | N, P | ck_sektor_talebi_ret_gerekcesi ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_sektor_talebi_ret_gerekcesi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.414 | NFR-04 | N, P | ck_pozisyon_pozisyon_turu ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_pozisyon_pozisyon_turu` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.415 | NFR-04 | N, P | ck_pozisyon_calisma_sekli ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_pozisyon_calisma_sekli` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.416 | NFR-04 | N, P | ck_pozisyon_yetkinlik_onem ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_pozisyon_yetkinlik_onem` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.417 | NFR-04 | N, P | ck_ogrenci_yetkinlik_koordinator_durum ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_yetkinlik_koordinator_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.418 | NFR-04 | N, P | ck_ogrenci_yetkinlik_firma_durum ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_yetkinlik_firma_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.419 | NFR-04 | N, P | ck_ogrenci_yetkinlik_koordinator_karar ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_yetkinlik_koordinator_karar` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.420 | NFR-04 | N, P | ck_ogrenci_yetkinlik_firma_karar ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_yetkinlik_firma_karar` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.421 | NFR-04 | N, P | ck_ogrenci_yetkinlik_koordinator_ret ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_yetkinlik_koordinator_ret` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.422 | NFR-04 | N, P | ck_ogrenci_yetkinlik_firma_ret ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_ogrenci_yetkinlik_firma_ret` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.423 | NFR-04 | N, P | ck_basvuru_durum ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_basvuru_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.424 | NFR-04 | N, P | ck_basvuru_karar_tarihi ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_basvuru_karar_tarihi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.425 | NFR-04 | N, P | ck_staj_bitis_tarihi ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_staj_bitis_tarihi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N04.426 | NFR-04 | N, P | ck_staj_durum ihlal eden değer reddedilir | Kuralı ihlal eden değerle INSERT/UPDATE (N); sınırdaki geçerli değerle (P) | 23514 `ck_staj_durum` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |

### 6.6 İş kuralı trigger'ları ve FR'ye izlenen DB testleri — 57 TC

Dosyalar: `hesap-firma.test.ts`, `ogrenci-yetkinlik.test.ts`, `basvuru-staj.test.ts`. Trigger hatalarında `err.constraint` boştur; kimlik, mesajın `İK-xx:` önekidir. Yalnızca `[N]` içeren TC'ler (ör. TC-07.2, TC-08.2) tasarım gereği tek yönlüdür; pozitif eşleri aynı kuralı sınayan komşu TC'lerdedir (ör. TC-07.1, TC-08.1).

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-02.1 | FR-02 | N, P | rolü firma olan kullanıcıya öğrenci profili bağlanamaz (trg_ogrenci_ik28_rol) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-28:` önekli 23514 (`trg_ogrenci_ik28_rol`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-02.2 | FR-02 | N, P | rolü öğrenci olan kullanıcıya koordinatör profili bağlanamaz (trg_koordinator_ik28_rol) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-28:` önekli 23514 (`trg_koordinator_ik28_rol`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-02.3 | FR-02 | N, P | rolü koordinatör olan kullanıcıya firma profili bağlanamaz; mevcut firma da başka role taşınamaz (trg_firma_ik28_rol) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-28:` önekli 23514 (`trg_firma_ik28_rol`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-02.4 | FR-02 | N, P | profili olan kullanıcının rolü değiştirilemez (trg_kullanici_ik28_rol_degisikligi) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-28:` önekli 23514 (`trg_kullanici_ik28_rol_degisikligi`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-05.1 | FR-05 | N, P | 2001 karakterlik hakkımda INSERT ve UPDATE ile reddedilir (ck_ogrenci_hakkimda) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23514 `ck_ogrenci_hakkimda` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-06.1 | FR-06 | P | yalnızca öğrenci/yetkinlik/seviye verilince varsayılanlar: beyan, yok, tarihler NULL, eklenme tarihi dolu | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-06.2 | FR-06; İK-02 | N, P | havuzda olmayan yetkinlik kaydedilemez; serbest metin yoktur (fk_ogrenci_yetkinlik_yetkinlik, İK-02) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23503 `fk_ogrenci_yetkinlik_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-06.3 | FR-06; İK-01 | N, P | ölçek dışı seviye (4 ve 0) kaydedilemez (fk_ogrenci_yetkinlik_seviye, İK-01) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23503 `fk_ogrenci_yetkinlik_seviye` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-06.4 | FR-06; AC-04.4; İK-07 | P | kanıt alanı isteğe bağlıdır: NULL ile kaydedilir (AC-04.4, İK-07) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-06.5 | FR-06; AC-04.2 | P | seviye sözlüğü: 1 Başlangıç, 2 Orta, 3 İleri; tanımlar boş değil (AC-04.2) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-07.1 | FR-07; İK-04 | P | Orta (koordinatör onaylı) varken İleri eklenir; eski kaydın onayı değişmez (İK-04/05) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-07.2 | FR-07; AC-05.2; İK-04 | N | İleri varken Orta eklenemez (AC-05.2, İK-04) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-04:` önekli 23514 (`trg_ogrenci_yetkinlik_ik04_seviye`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-07.3 | FR-07; AC-05.3 | N | Orta varken tekrar Orta eklenemez; hata UNIQUE'ten önce trigger'dan gelir (AC-05.3) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-04:` önekli 23514 (`trg_ogrenci_yetkinlik_ik04_seviye`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-07.4 | FR-07; AC-05.5 | P | koordinatörün reddettiği İleri varken Orta eklenebilir (AC-05.5) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-07.5 | FR-07; İK-47; İK-04 | N, P | firma onaylı İleri varken Orta eklenemez (İK-04, İK-47) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-04:` önekli 23514 (`trg_ogrenci_yetkinlik_ik04_seviye`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-07.6 | FR-07; İK-04 | N, P | UPDATE ile seviye çekilerek kural atlatılamaz: Başlangıç kaydı Orta'ya çekilemez, İleri varken (İK-04) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-04:` önekli 23514 (`trg_ogrenci_yetkinlik_ik04_seviye`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-07.7 | FR-07; İK-46 | N | reddedilmiş Orta varken tekrar Orta: UNIQUE keser, öğrenci önce silmelidir (İK-46) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23505 `uq_ogrenci_yetkinlik_seviye` | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-08.1 | FR-08; AC-06.1 | P | beyan, bekliyor ve reddedilmiş kayıtlar silinebilir (AC-06.1) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-08.2 | FR-08; AC-06.2 | N | koordinatör onaylı kayıt silinemez; hata 23001, satır yerinde kalır (AC-06.2) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-06:` önekli 23001 (`trg_ogrenci_yetkinlik_ik06_silme`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-08.3 | FR-08 | N | firma onaylı kayıt silinemez (23001) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-06:` önekli 23001 (`trg_ogrenci_yetkinlik_ik06_silme`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-08.4 | FR-08; AC-06.3; İK-47 | P | koordinatör onaylı ama firmanın reddettiği kayıt silinebilir (AC-06.3, İK-47) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-08.5 | FR-08; İK-06 | P | başvurusu olmayan öğrenci silinince onaylı kayıtları CASCADE ile silinir (İK-06 istisnası) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-09.1 | FR-09 | N, P | bekliyor durumunda karar tarihi yazılamaz (ck_ogrenci_yetkinlik_koordinator_karar) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23514 `ck_ogrenci_yetkinlik_koordinator_karar` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-11.1 | FR-11; AC-09.1; İK-13 | N, P | karar tarihi olmadan onay yazılamaz (ck_ogrenci_yetkinlik_koordinator_karar) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23514 `ck_ogrenci_yetkinlik_koordinator_karar` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-11.2 | FR-11; AC-09.2; İK-14 | N, P | gerekçesiz ret (NULL, boş, yalnız boşluk) yazılamaz (AC-09.2, İK-14, ck_ogrenci_yetkinlik_koordinator_ret) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23514 `ck_ogrenci_yetkinlik_koordinator_ret` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-13.1 | FR-13; AC-10.1 | P | firmada devam eden veya tamamlanan stajı olan öğrencinin kaydına firma onayı verilir (AC-10.1) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-13.2 | FR-13; AC-10.2; İK-11 | N | stajı olmayan, yalnız planlanan veya başka firmada stajı olan öğrencinin kaydına firma karar veremez (AC-10.2, İK-11) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-11:` önekli 23514 (`trg_ogrenci_yetkinlik_ik11_firma_karar`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-13.3 | FR-13; AC-10.3 | N | firma, gerekçe vermeden reddedemez (AC-10.3, ck_ogrenci_yetkinlik_firma_ret) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23514 `ck_ogrenci_yetkinlik_firma_ret` | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-15.1 | FR-15 | P | talep varsayılanları: durum beklemede, talep tarihi dolu, karar alanları NULL (yetkinlik ve sektör talebi) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-16.1 | FR-16 | N, P | reddedilen yetkinlik talebi bir yetkinliğe bağlanamaz (ck_yetkinlik_talebi_olusturulan) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23514 `ck_yetkinlik_talebi_olusturulan`; 23514 `ck_sektor_talebi_olusturulan` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-17.1 | FR-17 | N, P | sektörü NULL firma pozisyon ekleyemez; pasif pozisyonu aktifleştiremez; pozisyonu sektörsüz firmaya taşıyamaz (trg_pozisyon_ik39_firma_sektor) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-39:` önekli 23514 (`trg_pozisyon_ik39_firma_sektor`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-17.2 | FR-17 | N, P | aktif pozisyonu olan firmanın sektörü NULL yapılamaz (trg_firma_ik39_sektor_kaldirma) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-39:` önekli 23514 (`trg_firma_ik39_sektor_kaldirma`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-18.1 | FR-18; AC-15.1 | P | pozisyon varsayılanları: aktif_mi TRUE, oluşturma tarihi dolu (AC-15.1) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-18.2 | FR-18; AC-15.4; İK-18 | N, P | pasif pozisyona başvuru yapılamaz (AC-15.4, İK-18) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-18:` önekli 23514 (`trg_basvuru_ik18_aktif_pozisyon`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-19.1 | FR-19; AC-15.3 | N, P | aynı pozisyona aynı yetkinlik ikinci kez eklenemez (AC-15.3, pk_pozisyon_yetkinlik) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23505 `pk_pozisyon_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-19.2 | FR-19; AC-15.2 | P | beklenti varsayılanları: min_onay_duzeyi_id 1 (Beyan), onem zorunlu (AC-15.2) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-20.1 | FR-20; AC-16.2; İK-19 | N | beklemede başvuru varken aynı çifte yeni başvuru yapılamaz (AC-16.2, İK-19, uq_basvuru_etkin) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23505 `uq_basvuru_etkin` | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-20.2 | FR-20; AC-16.2 | N | kabul edilmiş (stajlı) başvuru varken yeni başvuru yapılamaz (AC-16.2, uq_basvuru_etkin) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23505 `uq_basvuru_etkin` | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-20.3 | FR-20; AC-16.3; İK-18 | N | pasif pozisyona başvuru eklenemez; başvuru UPDATE ile pasif pozisyona taşınamaz (AC-16.3, İK-18) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-18:` önekli 23514 (`trg_basvuru_ik18_aktif_pozisyon`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-20.4 | FR-20; AC-16.6 | P | ret sonrası aynı pozisyona yeniden başvurulabilir; iki satır saklanır (AC-16.6) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-20.5 | FR-20; AC-16.6 | P | geri çekilen başvurudan sonra yeniden başvurulabilir (AC-16.6) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-20.6 | FR-20; AC-16.6; İK-51 | P | staj tamamlanınca başvuru kapanır ve aynı pozisyona yeniden başvurulabilir (AC-16.6, İK-51) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-20.7 | FR-20; AC-16.1 | P | başvuru varsayılanı: durum beklemede, karar tarihi NULL (AC-16.1) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-21.1 | FR-21; İK-23 | N | beklemede veya reddedilmiş başvurudan staj oluşturulamaz (trg_staj_ik23_kabul_basvuru, İK-23) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-23:` önekli 23514 (`trg_staj_ik23_kabul_basvuru`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-21.2 | FR-21; İK-22 | N, P | kabul edilen başvurunun stajı aynı işlemde yoksa COMMIT reddedilir; başvuru beklemede kalır (İK-22) | Kabul edilen başvuru stajsız bırakılıp gerçek COMMIT denenir (N); staj aynı işlemde eklenir (P) | `İK-22:` önekli 23514 (`trg_basvuru_ik22_kabul_staj`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-21.3 | FR-21; İK-24 | N | aynı başvuruya ikinci staj oluşturulamaz (İK-24, uq_staj_basvuru) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23505 `uq_staj_basvuru` | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-21.4 | FR-21; İK-23 | N | stajı oluşmuş kabul başvurusu ret veya beklemede'ye çevrilemez (trg_basvuru_ik23_kabul_geri_alma, İK-23) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-23:` önekli 23514 (`trg_basvuru_ik23_kabul_geri_alma`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-21.5 | FR-21; AC-17.2 | P | ret: karar tarihi ve gerekçe yazılır, staj oluşmaz (AC-17.2) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-22.1 | FR-22; AC-18.3 | N, P | bitiş tarihi başlangıçtan önce olamaz: INSERT ve UPDATE (AC-18.3, ck_staj_bitis_tarihi) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | 23514 `ck_staj_bitis_tarihi` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-22.2 | FR-22; AC-18.5; İK-51 | P | staj tamamlanınca (veya planlandi → iptal) başvuru kapanır; karar tarihi ve açıklama korunur (AC-18.5, İK-51) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-22.3 | FR-22; İK-52 | N, P | sonlanmış staj başka duruma geçemez: tamamlandi → devam_ediyor, iptal → planlandi (trg_staj_ik52_sonlanmis, İK-52) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-52:` önekli 23514 (`trg_staj_ik52_sonlanmis`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-22.4 | FR-22; İK-51 | N | başvuru kapanışı yalnız sonlanmış stajdan gelir: doğrudan kapandi, stajı sürerken kapandi ve kapandi → beklemede reddedilir (trg_basvuru_ik51_kapanma, İK-51) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-51:` önekli 23514 (`trg_basvuru_ik51_kapanma`) | Beklenen hata ve ayırt edici kimlik alındı | Geçti |
| TC-31.1 | FR-31; AC-28.1 | P | aynı çift için ret ve yeni beklemede başvuru birlikte saklanır; geçmiş korunur (AC-28.1) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-32.1 | FR-32; İK-12 | P | koordinatör onayı ve firma reddi aynı satırda bağımsız tutulur; firma adına JOIN ile ulaşılır (İK-12) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-37.1 | FR-37 | P | kullanici.sifre_degistirilmeli varsayılanı FALSE'tur | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-40.1 | FR-40; İK-36 | P | koordinatör kararı geri alınır: bekliyor, tarih ve açıklama NULL (İK-36) | Geçerli veriyle işlem yapılır; sonuç satırı okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-41.1 | FR-41; AC-38.2; İK-37 | N, P | başka firmanın verdiği karar değiştirilemez (AC-38.2, İK-37) | Kuralı ihlal eden işlem, işlem içinde denenir ve geri alınır (N); geçerli eşi (P) | `İK-11:` önekli 23514 (`trg_ogrenci_yetkinlik_ik11_firma_karar`) | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |

### 6.7 Silme davranışı ve pasifleştirme (NFR-06) — 13 TC

Dosya: `apps/api/test/butunluk/silme-davranisi.test.ts`. Bağlı kaydı olan ana kayıt silinemez (RESTRICT, `23503`); yalnız bağımlı satırlar CASCADE ile silinir (başvurusuz pozisyonun beklentileri, başvurusuz öğrencinin yetkinlik kayıtları). Pasifleştirmede geçmiş korunur (TC-N06.14).

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-N06.1 | NFR-06 | N, P | profili olan kullanıcı silinemez: firma, öğrenci, koordinatör (fk_*_kullanici) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_koordinator_kullanici`; 23503 `fk_ogrenci_kullanici`; 23503 `fk_firma_kullanici` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.2 | NFR-06 | N, P | öğrencisi olan koordinatör silinemez (fk_ogrenci_koordinator) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_ogrenci_koordinator` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.3 | NFR-06 | N, P | bir firmaca kullanılan sektör silinemez (fk_firma_sektor) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_firma_sektor` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.4 | NFR-06 | N, P | yetkinliği olan kategori silinemez (fk_yetkinlik_kategori) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_yetkinlik_kategori` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.5 | NFR-06 | N, P | pozisyonu olan firma silinemez; geçmiş korunur (fk_pozisyon_firma) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_pozisyon_firma` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.6 | NFR-06 | N, P | başvurusu olan öğrenci silinemez (fk_basvuru_ogrenci) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_basvuru_ogrenci` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.7 | NFR-06 | N, P | başvurusu olan pozisyon silinemez (fk_basvuru_pozisyon) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_basvuru_pozisyon` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.8 | NFR-06 | N, P | stajı olan başvuru silinemez (fk_staj_basvuru) | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_staj_basvuru` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.9 | NFR-06 | N, P | pozisyon, öğrenci kaydı veya talep tarafından kullanılan yetkinlik silinemez | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_yetkinlik_talebi_yetkinlik`; 23503 `fk_pozisyon_yetkinlik_yetkinlik`; 23503 `fk_ogrenci_yetkinlik_yetkinlik` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.10 | NFR-06 | N, P | kullanılan seviye ve onay düzeyi sözlük satırı silinemez | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_pozisyon_yetkinlik_seviye`; 23503 `fk_pozisyon_yetkinlik_onay_duzeyi`; 23503 `fk_ogrenci_yetkinlik_seviye` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.11 | NFR-06 | N, P | talebi veya kararı olan (pozisyonsuz) firma silinemez | Bağlı kayıt varken ana kaydı DELETE (N); bağlı kayıt yokken DELETE (P) | 23503 `fk_yetkinlik_talebi_firma`; 23503 `fk_sektor_talebi_firma`; 23503 `fk_ogrenci_yetkinlik_firma` | Beklenen hata ve ayırt edici kimlik alındı; pozitif eş kabul edildi | Geçti |
| TC-N06.12 | NFR-06 | P | başvurusuz pozisyon silinince beklentileri de silinir (fk_pozisyon_yetkinlik_pozisyon CASCADE) | Geçerli işlem yapılır, etkilenen satırlar okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |
| TC-N06.14 | NFR-06 | P | öğrenci hesabı pasifleştirilince başvuru, staj ve yetkinlik satırları korunur | Geçerli işlem yapılır, etkilenen satırlar okunur | Amaçta belirtilen davranış gözlenir (hata üretilmez) | Beklenen davranış gözlendi | Geçti |

### 6.8 Rapor sorguları (FR-27, FR-30) — 17 TC

Dosya: `apps/api/test/butunluk/rapor-sorgulari.test.ts`. `db/queries/*.sql` dosyaları değiştirilmeden çalıştırılır; sonuçlar kabul ölçütleriyle karşılaştırılır (İK-41 %30 eşiğinin sınırı, İK-42 en sık minimum seviye, İK-43 karşılaştırma durumları, İK-44 boş sektör).

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-27.1 | FR-27; AC-23.1 | P | sonuç pozisyon sayısına göre azalan; eşitlikte yetkinlik adına göre sıralanır (AC-23.1) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-27.2 | FR-27; AC-23.2 | P | sektör filtresi yalnızca o sektörün pozisyonlarını sayar; oran o sektörün toplamına göredir (AC-23.2) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-27.3 | FR-27; AC-23.3; İK-42 | P | en sık minimum seviye bulunur; eşitlikte düşük seviye seçilir (AC-23.3, İK-42) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-27.4 | FR-27; AC-23.4; İK-41 | P | pasif pozisyonun beklentileri sayılmaz (AC-23.4, İK-41) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-27.5 | FR-27; İK-49 | P | hesabı pasif firmanın aktif pozisyonu sayılmaz (İK-49 ikinci güvence) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-27.6 | FR-27 | P | kapsamda aktif pozisyon yoksa sonuç boştur (tüm sektörler ve tek sektör) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-27.7 | FR-27 | P | tip sözleşmesi: pozisyon_sayisi ve oran JavaScript number olarak gelir | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.1 | FR-30; AC-27.1 | P | %30 ve üzeri yetkinlikler beklentidir; beklenen seviye çoğunluğa göredir; Kotlin (%20) yoktur (AC-27.1) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.2 | FR-30; AC-27.2; İK-43 | P | öğrenci Git Orta (beyan) → Karşılanıyor + onay düzeyi Beyan; Docker kaydı yok → Eksik (AC-27.2, İK-43) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.3 | FR-30 | P | öğrenci Git'te yalnızca Başlangıç ise Seviye yetersiz çıkar | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.4 | FR-30; AC-27.3 | P | 5 pozisyon pasifleştirilince oranlar yalnızca aktif pozisyonlara göre hesaplanır (AC-27.3) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.5 | FR-30; AC-27.4; İK-44 | P | aktif pozisyonu olmayan sektör: karşılaştırma ve beklenti boş, sayı sorgusu tek satır 0 (AC-27.4, İK-44) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.6 | FR-30; İK-41 | P | eşik sınırı: 3/7 (%42,9) dahil, 2/7 (%28,6) hariç; 10 pozisyonda 3/10 tam %30 dahil (İK-41) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.7 | FR-30; İK-47 | P | koordinatör onaylı ama firmanın reddettiği tek Git kaydı sayılmaz → Eksik (İK-47) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.8 | FR-30 | P | koordinatörün reddettiği İleri sayılmaz; en yüksek SAYILAN seviye (Başlangıç) kullanılır (Bölüm 3.5) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.9 | FR-30 | P | tutarlılık: karşılaştırma sorgusu, sektör beklentisiyle aynı yetkinlik kümesini ve oranları döner | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |
| TC-30.10 | FR-30 | P | tip sözleşmesi: pozisyon_orani JavaScript number olarak gelir (iki sorgu) | Sorgu dosyası değiştirilmeden, kurulan veriyle çalıştırılır; sonuç kabul ölçütüyle karşılaştırılır | Sorgu sonucu amaçta belirtilen kabul ölçütüyle eşleşir | Beklenen davranış gözlendi | Geçti |

### 6.9 Kapsam meta-testi — 5 TC

Dosya: `apps/api/test/butunluk/kapsam.test.ts`.

| Test ID | Gereksinim | Tür | Amaç | Adım | Beklenen | Gerçekleşen | Sonuç |
|---|---|---|---|---|---|---|---|
| TC-N04.701 | NFR-04 | P | şemadaki her kısıt, benzersiz indeks ve trigger kapsam kaydında en az bir TC ile eşlenmiştir | Katalog okunur ve kapsam kaydıyla karşılaştırılır | Boşluk veya bayat kayıt yok | Beklenen davranış gözlendi | Geçti |
| TC-N04.702 | NFR-04 | P | kapsam kaydındaki her ad şemada vardır (bayat kayıt yok) ve nesne sayıları beklenenle eşittir | Katalog okunur ve kapsam kaydıyla karşılaştırılır | Boşluk veya bayat kayıt yok | Beklenen davranış gözlendi | Geçti |
| TC-N04.703 | NFR-04 | N, P | denetimin kendisi: .skip/.fails ile işaretli veya nesneyi anmayan başlık yakalanır (ATLAMA_ISARETI) | Katalog okunur ve kapsam kaydıyla karşılaştırılır | Boşluk veya bayat kayıt yok | Beklenen davranış gözlendi | Geçti |
| TC-N04.704 | NFR-04 | P | şemadaki her NOT NULL sütun not-null kaydında ya da gerekçeli istisnada vardır; kayıttaki her sütun şemada NOT NULL'dır (iki yönlü) | Katalog okunur ve kapsam kaydıyla karşılaştırılır | Boşluk veya bayat kayıt yok | Beklenen davranış gözlendi | Geçti |
| TC-N04.705 | NFR-04 | P | şemada EXCLUDE kısıtı yoktur (sıfır); olsaydı kapsam kaydı zorunlu olurdu | Katalog okunur ve kapsam kaydıyla karşılaştırılır | Boşluk veya bayat kayıt yok | Beklenen davranış gözlendi | Geçti |

Meta-testin ilk koşusunda NOT NULL denetimi (TC-N04.704) katalogda bulunmayan bir sütunu ortaya çıkarmıştır: `sektor_talebi.durum`. Bu boşluk için TC-N04.249 eklenmiştir; ekleme sonrası kayıt şema ile birebir eşleşmektedir.

## 7. Gölgelenmeler ve bilinen sınırlar

### 7.1 Tespit edilen gölgelenmeler

| Konu | Bulgu | Testteki karşılığı |
|---|---|---|
| İK-11 → `fk_ogrenci_yetkinlik_firma` | Var olmayan firma kimliğiyle firma kararı girildiğinde, trigger FK'ye ulaşılmadan işlemi `İK-11:` ile durdurur; FK, trigger açıkken sınanamaz. | TC-N04.122: trigger **açıkken** `İK-11` beklenir; trigger geri alınan işlem içinde **kapatılınca** `23503 fk_ogrenci_yetkinlik_firma` beklenir; kapalıyken geçerli firma kararı kabul edilir (FK yalnızca geçersiz firmayı keser). |
| İK-04 → `uq_ogrenci_yetkinlik_seviye` | Aynı seviye, trigger'ın saydığı bir kayıtla tekrarlanırsa hata UNIQUE'ten önce trigger'dan (`İK-04`) gelir. Reddedilmiş bir kaydın seviyesi tekrarlanırsa trigger geçer ve UNIQUE keser. | TC-07.3 (trigger), TC-N04.316 ve TC-07.7 (UNIQUE). |
| Kaydı bulamayan trigger'lar | İK-28, İK-39, İK-18 ve İK-23 trigger'ları ilgili üst kaydı bulamazsa hatayı FK'ye bırakır; bu davranış FK testlerinin geçerliliği için gereklidir. | TC-N04.101, 114, 124, 125. |
| `ck_pozisyon_yetkinlik_onem` → 22001 | `onem` sütunu `VARCHAR(8)` olduğundan 9 karakterlik geçersiz değer (`opsiyonel`) CHECK'ten önce `22001` (değer çok uzun) üretir. | TC-N04.416: CHECK'i sınamak için sığan geçersiz değer (`opsiyon`, 8 karakter) kullanılır; 22001 davranışı bilinçli olarak testin dışında bırakılmıştır. |

Tüm bu durumlarda test, hatanın yalnızca doğru kuraldan geldiğini doğrular; gölgelenme bir kısıtın sınanmamış kalmasına yol açmaz.

### 7.2 Bilinen sınırlar (hata değil)

| Sınır | Açıklama | Kayıt | Öneri |
|---|---|---|---|
| Firma, yetkinlik ve sektör adlarında harf duyarlı benzersizlik | `uq_firma_ad`, `uq_yetkinlik_ad`, `uq_sektor_ad` düz UNIQUE kısıtıdır; "Python" varken "python" eklenebilir. Kullanıcı adı ve e-postada ise `lower()` tabanlı indeks vardır. Bu, API sözleşmesinde (§10.1, madde 2) bilinçli karar olarak yazılmıştır. | TC-N04.319 `[P]` (davranış kaydı) | Şema sahibi kararıyla `lower(ad)` üzerinde benzersiz indeks eklenebilir; eklendiğinde TC-N04.319 `[N]`'ye çevrilmelidir. |
| `uq_kullanici_kullanici_adi` ve ICU Türkçe karşılaştırma | İndeks `lower()` kullanır; "İrem" ile "irem" ICU kökünde ayrı sayılır. API kullanıcı adını yalnızca küçük harf kabul ettiği için pratikte erişilmez. | TC-N04.320 `[P]` | Gerekirse `lower()` yerine yerel ayardan bağımsız katlama düşünülebilir. |
| NOT NULL ihlalinin API'deki davranışı | Zod şeması boş alanı normalde 422 ile yakalar. Zod'un kaçırdığı NOT NULL ihlali (`23502`) bir **kod hatası** sayılır: API 500 `SUNUCU_HATASI` döner ve olay `WARN` olarak günlüğe yazılır (sözleşme §5.4). Bu bilinçli bir karardır; ham mesaj yanıta girmez. | `pg-error-map.test.ts` (mevcut birim testi) | NOT NULL negatif testleri bu yüzden yalnızca veri tabanı katmanındadır; API'de 422 beklenmez. |
| NOT NULL istisnaları | 10 sütun DEFAULT'lu olduğu için doğrudan sınanmaz (Bölüm 6.2). | TC-N04.704 gerekçeli istisna listesi | Yeni DEFAULT'suz NOT NULL sütun eklenirse TC-N04.704 kırılır ve test yazılmasını zorunlu kılar. |
| Eşzamanlılık | Aynı anda iki işlemin aynı benzersiz değeri yazması bu pakette sınanmaz; kısıtlar zaten veri tabanı düzeyinde atomiktir. | — | Mevcut `transaction.integration.test.ts` ve `lock-timeout.integration.test.ts` farklı bir katmanı (API işlem davranışı) sınar. |
| Kapsam meta-testinin sınırı | Meta-test, her nesnenin bir TC'ye eşlendiğini ve o TC'nin başlıkta geçtiğini kanıtlar; eşlenen testin içeriğinin doğruluğunu kanıtlamaz. Bu doğruluğu, SQLSTATE ve kısıt adı karşılaştırmaları ile pozitif eşler sağlar. | TC-N04.701 – 705 | — |

## 8. Transaction bütünlüğü (NFR-05) ile ilişki

Şema kurulumunun atomikliği (`schema.sql` tek işlemde uygulanır, hata halinde yarım şema kalmaz) bu paketin değil kurulum paketinin konusudur: TC-N10.3, `BEGIN;`/`COMMIT;` sınırını statik olarak, çakışan tabloya karşı uygulanan şemanın `42P07` ile durup hiçbir tablo bırakmamasını çalışma zamanında doğrular; CI ayrıca `psql` ile aynı negatif atomiklik denemesini yapar. İK-22 (kabul edilen başvurunun stajı aynı işlemde oluşmalı) bu pakette TC-21.2 ile sınanır. API tarafındaki işlem davranışı mevcut geliştirici testleriyle (`firma.api.test.ts` AK-02/AK-04, `transaction.integration.test.ts`) kayıtlıdır. Ayrıntı için bkz. [05](05-test-sonuc-ozeti.md).

## 9. Çalıştırma komutları

Ön koşul: Docker'da PostgreSQL 16 çalışıyor (`docker compose up -d`), kök dizinde `.env` hazır ve `npm ci` tamamlanmış olmalıdır. Bağlantı bilgileri yalnızca git dışındaki `.env` dosyasında tutulur; `TEST_DATABASE_URL` ad olarak `_test` ile bitmelidir.

| Amaç | Komut |
|---|---|
| Yalnızca bu paket (bütünlük) | `npm run test:butunluk` |
| Güvenlik paketi | `npm run test:guvenlik` |
| Kurulum ve performans paketi | `npm run test:kurulum` |
| Tüm Vitest takımı + JUnit çıktısı (`test-results/vitest-junit.xml`) | `npm run test:ci` |
| TC bazlı özet (`test-results/tc-sonuclari.md`) | `npm run test:ozet` |
| Tek dosya | `cd apps/api && npx vitest run test/butunluk/fk.test.ts` |
| Tek TC | `cd apps/api && npx vitest run test/butunluk -t "TC-N04.122"` |

Testler sıralı koşar, yeniden deneme (retry) yoktur; bir test başarısız olursa hata gizlenmez.
