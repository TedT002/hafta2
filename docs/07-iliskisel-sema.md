# 07 — İlişkisel Şema ve İlişki Matrisi

**Proje:** Staj ve Sektör Yetkinlik Haritası (Proje 2)
**Belge sürümü:** v1.4
**Hazırlayan:** Geliştirici — Tarık Kılıç
**Güncelleyen:** Dokümantasyon ve Sunum — Leyla Kurt (P2-17, #28)
**Tarih:** 02.12.2026
**İlgili görev:** P2-06 — İlişkisel şema, PK/FK ve kısıtları tasarla · P2-17 — Şema, sorgu ve kurulum belgelerini tamamla (#28)
**Kaynak:** `db/schema.sql` (PostgreSQL 16)

---

## 1. Genel bakış

Şema, veri sözlüğündeki 16 alan tablosuna ek olarak sunucu taraflı oturumlar için teknik `oturum` tablosuyla birlikte toplam **17 tablodan** oluşur: temel tablolar 5 (`kullanici`, `koordinator`, `ogrenci`, `firma`, `pozisyon`), sözlük tabloları 5 (`sektor`, `yetkinlik_kategori`, `yetkinlik`, `seviye`, `onay_duzeyi`), ilişki tabloları 3 (`pozisyon_yetkinlik`, `ogrenci_yetkinlik`, `basvuru`), süreç tabloları 3 (`yetkinlik_talebi`, `sektor_talebi`, `staj`) ve teknik oturum tablosu 1 (`oturum`). Toplamda **26 yabancı anahtar**, **28 CHECK kısıtı**, **15 UNIQUE kısıtı**, **10 açık indeks** (7 performans `ix_*` ve 3 benzersiz ifade/kısmi `uq_*`), **15 `fn_*` fonksiyonu** ve **17 trigger** tanımlıdır; tüm nesneler adlandırılmıştır (kurallar `db/schema.sql` başlığında).

Şema tek bir dosyadır ve tek transaction (`BEGIN` … `COMMIT`) içinde oluşturulur; herhangi bir adım başarısız olursa yarım şema kalmaz. Yerel ortamda `docker compose up -d` komutuyla, boş bir veri dizininde ilk açılışta `db/schema.sql` ve ardından `db/seed.sql` otomatik çalıştırılır. Kurulum ayrıntıları `docker-compose.yml` başlık açıklamasındadır.

---

## 2. Tablolar ve anahtarlar

Kısıt adları `db/schema.sql` içindeki gerçek adlardır. "(ifade)" ile işaretli indeks `lower()` üzerinde, "(kısmi)" ile işaretli indeks koşullu (WHERE) benzersiz indekstir.

| Tablo | PK | FK'ler (→ hedef) | Benzersiz kısıtlar |
|---|---|---|---|
| `kullanici` | `pk_kullanici` (`kullanici_id`) | — | `uq_kullanici_kullanici_adi` (ifade: `lower(kullanici_adi COLLATE "und-x-icu")`), `uq_kullanici_eposta` (ifade: `lower(eposta COLLATE "und-x-icu")`) |
| `oturum` | `pk_oturum` (`token_hash`) | `fk_oturum_kullanici` → `kullanici` | — |
| `koordinator` | `pk_koordinator` (`koordinator_id`) | `fk_koordinator_kullanici` → `kullanici` | `uq_koordinator_kullanici` (`kullanici_id`) |
| `ogrenci` | `pk_ogrenci` (`ogrenci_id`) | `fk_ogrenci_kullanici` → `kullanici`; `fk_ogrenci_koordinator` → `koordinator` | `uq_ogrenci_kullanici` (`kullanici_id`), `uq_ogrenci_ogrenci_no` (`ogrenci_no`) |
| `sektor` | `pk_sektor` (`sektor_id`) | — | `uq_sektor_ad` (`ad`) |
| `firma` | `pk_firma` (`firma_id`) | `fk_firma_kullanici` → `kullanici`; `fk_firma_sektor` → `sektor` | `uq_firma_kullanici` (`kullanici_id`), `uq_firma_ad` (`ad`) |
| `yetkinlik_kategori` | `pk_yetkinlik_kategori` (`kategori_id`) | — | `uq_yetkinlik_kategori_ad` (`ad`) |
| `yetkinlik` | `pk_yetkinlik` (`yetkinlik_id`) | `fk_yetkinlik_kategori` → `yetkinlik_kategori` | `uq_yetkinlik_ad` (`ad`) |
| `seviye` | `pk_seviye` (`seviye_id`) | — | `uq_seviye_ad` (`ad`) |
| `onay_duzeyi` | `pk_onay_duzeyi` (`onay_duzeyi_id`) | — | `uq_onay_duzeyi_ad` (`ad`) |
| `yetkinlik_talebi` | `pk_yetkinlik_talebi` (`talep_id`) | `fk_yetkinlik_talebi_firma` → `firma`; `fk_yetkinlik_talebi_kategori` → `yetkinlik_kategori`; `fk_yetkinlik_talebi_koordinator` → `koordinator`; `fk_yetkinlik_talebi_yetkinlik` → `yetkinlik` | `uq_yetkinlik_talebi_olusturulan_yetkinlik` (`olusturulan_yetkinlik_id`; NULL'lar hariç) |
| `sektor_talebi` | `pk_sektor_talebi` (`talep_id`) | `fk_sektor_talebi_firma` → `firma`; `fk_sektor_talebi_koordinator` → `koordinator`; `fk_sektor_talebi_sektor` → `sektor` | `uq_sektor_talebi_olusturulan_sektor` (`olusturulan_sektor_id`; NULL'lar hariç) |
| `pozisyon` | `pk_pozisyon` (`pozisyon_id`) | `fk_pozisyon_firma` → `firma` | `uq_pozisyon_firma_baslik` (`firma_id`, `baslik`) |
| `pozisyon_yetkinlik` | `pk_pozisyon_yetkinlik` (`pozisyon_id`, `yetkinlik_id`) | `fk_pozisyon_yetkinlik_pozisyon` → `pozisyon`; `fk_pozisyon_yetkinlik_yetkinlik` → `yetkinlik`; `fk_pozisyon_yetkinlik_seviye` → `seviye`; `fk_pozisyon_yetkinlik_onay_duzeyi` → `onay_duzeyi` | — |
| `ogrenci_yetkinlik` | `pk_ogrenci_yetkinlik` (`ogrenci_yetkinlik_id`) | `fk_ogrenci_yetkinlik_ogrenci` → `ogrenci`; `fk_ogrenci_yetkinlik_yetkinlik` → `yetkinlik`; `fk_ogrenci_yetkinlik_seviye` → `seviye`; `fk_ogrenci_yetkinlik_firma` → `firma` (`onaylayan_firma_id`) | `uq_ogrenci_yetkinlik_seviye` (`ogrenci_id`, `yetkinlik_id`, `seviye_id`) |
| `basvuru` | `pk_basvuru` (`basvuru_id`) | `fk_basvuru_ogrenci` → `ogrenci`; `fk_basvuru_pozisyon` → `pozisyon` | `uq_basvuru_etkin` (kısmi: `ogrenci_id`, `pozisyon_id` WHERE `durum IN ('beklemede','kabul')`) |
| `staj` | `pk_staj` (`staj_id`) | `fk_staj_basvuru` → `basvuru` | `uq_staj_basvuru` (`basvuru_id`) |

---

## 3. İlişki matrisi

### 3.1 Tam FK listesi

Kardinalite notasyonu `(A:B)` biçimindedir: **A** = hedef satır başına düşen kaynak satır sayısı, **B** = kaynak satır başına düşen hedef satır sayısı. Örneğin `(N:1)`: birçok öğrenci bir koordinatöre bağlanır, her öğrencinin tam bir koordinatörü vardır.

| Kaynak tablo | Hedef tablo | FK kolonu | Kardinalite | ON DELETE |
|---|---|---|---|---|
| koordinator | kullanici | kullanici_id | (0..1:1) | RESTRICT |
| ogrenci | kullanici | kullanici_id | (0..1:1) | RESTRICT |
| ogrenci | koordinator | koordinator_id | (N:1) | RESTRICT |
| firma | kullanici | kullanici_id | (0..1:1) | RESTRICT |
| firma | sektor | sektor_id | (N:0..1) | RESTRICT |
| yetkinlik | yetkinlik_kategori | kategori_id | (N:1) | RESTRICT |
| yetkinlik_talebi | firma | firma_id | (N:1) | RESTRICT |
| yetkinlik_talebi | yetkinlik_kategori | kategori_id | (N:1) | RESTRICT |
| yetkinlik_talebi | koordinator | karar_veren_koordinator_id | (N:0..1) | RESTRICT |
| yetkinlik_talebi | yetkinlik | olusturulan_yetkinlik_id | (0..1:0..1) | RESTRICT |
| sektor_talebi | firma | firma_id | (N:1) | RESTRICT |
| sektor_talebi | koordinator | karar_veren_koordinator_id | (N:0..1) | RESTRICT |
| sektor_talebi | sektor | olusturulan_sektor_id | (0..1:0..1) | RESTRICT |
| pozisyon | firma | firma_id | (N:1) | RESTRICT |
| pozisyon_yetkinlik | pozisyon | pozisyon_id | (N:1) | CASCADE |
| pozisyon_yetkinlik | yetkinlik | yetkinlik_id | (N:1) | RESTRICT |
| pozisyon_yetkinlik | seviye | min_seviye_id | (N:1) | RESTRICT |
| pozisyon_yetkinlik | onay_duzeyi | min_onay_duzeyi_id | (N:1) | RESTRICT |
| ogrenci_yetkinlik | ogrenci | ogrenci_id | (N:1) | CASCADE |
| ogrenci_yetkinlik | yetkinlik | yetkinlik_id | (N:1) | RESTRICT |
| ogrenci_yetkinlik | seviye | seviye_id | (N:1) | RESTRICT |
| ogrenci_yetkinlik | firma | onaylayan_firma_id | (N:0..1) | RESTRICT |
| basvuru | ogrenci | ogrenci_id | (N:1) | RESTRICT |
| basvuru | pozisyon | pozisyon_id | (N:1) | RESTRICT |
| staj | basvuru | basvuru_id | (0..1:1) | RESTRICT |
| oturum | kullanici | kullanici_id | (N:1) | CASCADE |

Toplam 26 yabancı anahtar. `(0..1:1)` ve `(0..1:0..1)` ile gösterilen ilişkiler UNIQUE kısıtlı FK'lerdir (birebir ilişki).

### 3.2 Kompakt matris

Matris, okunabilirliği korumak için iki parçaya bölünmüştür. Hücredeki değer, satırdaki tablonun sütundaki tabloya referansıdır: `FK kolonu (kardinalite)`. Boş hücre `—`. Her FK iki parçadan birinde tam bir hücre olarak yer alır (Parça A: 15, Parça B: 11).

**Parça A — Hesap, firma ve yetkinlik sözlüğü**

| Kaynak tablo | kullanici | koordinator | sektor | firma | yetkinlik_kategori | yetkinlik |
|---|---|---|---|---|---|---|
| koordinator | kullanici_id (0..1:1) | — | — | — | — | — |
| ogrenci | kullanici_id (0..1:1) | koordinator_id (N:1) | — | — | — | — |
| firma | kullanici_id (0..1:1) | — | sektor_id (N:0..1) | — | — | — |
| oturum | kullanici_id (N:1) | — | — | — | — | — |
| pozisyon | — | — | — | firma_id (N:1) | — | — |
| yetkinlik | — | — | — | — | kategori_id (N:1) | — |
| yetkinlik_talebi | — | karar_veren_koordinator_id (N:0..1) | — | firma_id (N:1) | kategori_id (N:1) | olusturulan_yetkinlik_id (0..1:0..1) |
| sektor_talebi | — | karar_veren_koordinator_id (N:0..1) | olusturulan_sektor_id (0..1:0..1) | firma_id (N:1) | — | — |

**Parça B — Pozisyon, yetkinlik beyanı ve başvuru**

| Kaynak tablo | pozisyon | yetkinlik | seviye | onay_duzeyi | firma | ogrenci | basvuru |
|---|---|---|---|---|---|---|---|
| pozisyon_yetkinlik | pozisyon_id (N:1) | yetkinlik_id (N:1) | min_seviye_id (N:1) | min_onay_duzeyi_id (N:1) | — | — | — |
| ogrenci_yetkinlik | — | yetkinlik_id (N:1) | seviye_id (N:1) | — | onaylayan_firma_id (N:0..1) | ogrenci_id (N:1) | — |
| basvuru | pozisyon_id (N:1) | — | — | — | — | ogrenci_id (N:1) | — |
| staj | — | — | — | — | — | — | basvuru_id (0..1:1) |

---

## 4. Kısıtlar (CHECK)

Aşağıda şemadaki 28 CHECK kısıtının tamamı listelenmiştir. Yalnızca `NOT NULL` ve `DEFAULT` tanımları bu listede yer almaz.

| Kısıt adı | Tablo | İş kuralı / amaç |
|---|---|---|
| `ck_kullanici_rol` | kullanici | Rol yalnızca `ogrenci`, `koordinator`, `firma` |
| `ck_ogrenci_sinif` | ogrenci | Sınıf 1–4 arası |
| `ck_ogrenci_hakkimda` | ogrenci | Hakkımda metni en fazla 2000 karakter |
| `ck_seviye_id` | seviye | Seviye kimliği 1–3 (Başlangıç, Orta, İleri) |
| `ck_onay_duzeyi_id` | onay_duzeyi | Onay düzeyi kimliği 1–3 (Beyan, Koordinatör onaylı, Firma onaylı) |
| `ck_yetkinlik_talebi_durum` | yetkinlik_talebi | Durum `beklemede`, `onaylandi`, `reddedildi` |
| `ck_yetkinlik_talebi_karar_alanlari` | yetkinlik_talebi | Beklemedeyken karar alanları boş; karar verildiyse koordinatör ve tarih dolu |
| `ck_yetkinlik_talebi_olusturulan` | yetkinlik_talebi | Yalnızca `onaylandi` talep bir yetkinliğe bağlanır (İK-17) |
| `ck_yetkinlik_talebi_ret_gerekcesi` | yetkinlik_talebi | Reddedilen talepte gerekçe zorunlu; boş veya yalnızca boşluk kabul edilmez |
| `ck_sektor_talebi_durum` | sektor_talebi | Durum `beklemede`, `onaylandi`, `reddedildi` |
| `ck_sektor_talebi_karar_alanlari` | sektor_talebi | Karar alanlarının durumla tutarlılığı (yetkinlik_talebi ile aynı) |
| `ck_sektor_talebi_olusturulan` | sektor_talebi | Yalnızca `onaylandi` talep bir sektöre bağlanır (İK-40) |
| `ck_sektor_talebi_ret_gerekcesi` | sektor_talebi | Reddedilen talepte gerekçe zorunlu; boş veya yalnızca boşluk kabul edilmez |
| `ck_pozisyon_pozisyon_turu` | pozisyon | Tür `staj` veya `giris_seviyesi` |
| `ck_pozisyon_calisma_sekli` | pozisyon | Çalışma şekli `yerinde`, `uzaktan`, `hibrit` |
| `ck_pozisyon_yetkinlik_onem` | pozisyon_yetkinlik | Önem `zorunlu` veya `tercih` |
| `ck_ogrenci_yetkinlik_koordinator_durum` | ogrenci_yetkinlik | Koordinatör durumu `beyan`, `bekliyor`, `onaylandi`, `reddedildi` |
| `ck_ogrenci_yetkinlik_firma_durum` | ogrenci_yetkinlik | Firma durumu `yok`, `onaylandi`, `reddedildi` |
| `ck_ogrenci_yetkinlik_koordinator_karar` | ogrenci_yetkinlik | Onay/ret varsa karar tarihi dolu, yoksa boş (İK-13) |
| `ck_ogrenci_yetkinlik_firma_karar` | ogrenci_yetkinlik | Firma kararı yoksa firma ve tarih boş; varsa ikisi dolu (İK-13) |
| `ck_ogrenci_yetkinlik_koordinator_ret` | ogrenci_yetkinlik | Koordinatör reddinde gerekçe zorunlu; boş veya yalnızca boşluk kabul edilmez (İK-14) |
| `ck_ogrenci_yetkinlik_firma_ret` | ogrenci_yetkinlik | Firma reddinde gerekçe zorunlu; boş veya yalnızca boşluk kabul edilmez (İK-14) |
| `ck_basvuru_durum` | basvuru | Durum `beklemede`, `kabul`, `ret`, `geri_cekildi`, `kapandi` |
| `ck_basvuru_karar_tarihi` | basvuru | `kabul`/`ret`/`kapandi` iken karar tarihi dolu; diğerlerinde boş |
| `ck_staj_bitis_tarihi` | staj | Bitiş tarihi boş olabilir; doluysa başlangıçtan sonra veya aynı gün (İK-26) |
| `ck_staj_durum` | staj | Durum `planlandi`, `devam_ediyor`, `tamamlandi`, `iptal` |
| `ck_oturum_token_hash` | oturum | Oturum özeti (SHA-256) tam 32 bayt olmalıdır |
| `ck_oturum_son_kullanma` | oturum | Son kullanma tarihi oluşturma tarihinden sonra olmalıdır |

---

## 5. İş kurallarının uygulandığı katman

Kural kodları `06-veri-sozlugu.md` Bölüm 3 ile eşleşir. Trigger hata kodları: kural ihlali `check_violation` (SQLSTATE 23514), onaylı kaydın silinmesi `restrict_violation` (23001).

### 5.1 Veri tabanı kısıtı

| İK | Şemadaki karşılık |
|---|---|
| İK-01 | `fk_ogrenci_yetkinlik_seviye`, `fk_pozisyon_yetkinlik_seviye`; `ck_seviye_id` |
| İK-02 | `fk_ogrenci_yetkinlik_yetkinlik` |
| İK-03 | `uq_ogrenci_yetkinlik_seviye` |
| İK-07 | `ogrenci_yetkinlik.kanit` NULL kabul eder |
| İK-12 | Ayrı alanlar: `koordinator_durum`, `firma_durum` |
| İK-13 | `ck_ogrenci_yetkinlik_koordinator_karar`, `ck_ogrenci_yetkinlik_firma_karar` |
| İK-14 | `ck_ogrenci_yetkinlik_koordinator_ret`, `ck_ogrenci_yetkinlik_firma_ret` |
| İK-17 (kısmen) | `ck_yetkinlik_talebi_olusturulan`, `ck_yetkinlik_talebi_ret_gerekcesi`, `uq_yetkinlik_talebi_olusturulan_yetkinlik`; havuza ekleme uygulamada tek işlemdedir |
| İK-19 | `uq_basvuru_etkin` |
| İK-24 | `uq_staj_basvuru` |
| İK-26 | `ck_staj_bitis_tarihi` |
| İK-40 (kısmen) | `ck_sektor_talebi_olusturulan`, `ck_sektor_talebi_ret_gerekcesi`, `uq_sektor_talebi_olusturulan_sektor`; sektörün firmaya atanması uygulamada tek işlemdedir |

### 5.2 Trigger

| İK | Fonksiyon | Trigger | Tablo / olay |
|---|---|---|---|
| İK-04 | `fn_ik04_seviye_artisi_kontrol` | `trg_ogrenci_yetkinlik_ik04_seviye` | ogrenci_yetkinlik / INSERT, UPDATE OF ogrenci_id, yetkinlik_id, seviye_id, koordinator_durum, firma_durum: kayıt sayılmayan durumdan sayılana geçerken (reddi geri alma) de aynı denetim çalışır |
| İK-06 | `fn_ik06_onayli_kayit_silme_kontrol` | `trg_ogrenci_yetkinlik_ik06_silme` | ogrenci_yetkinlik / DELETE: firma onaylı veya firma reddi olmayan koordinatör onaylı kayıt silinemez (öğrenci silinmesinden gelen CASCADE hariç) |
| İK-11, İK-37 (kısmen) | `fn_ik11_firma_karar_kontrol` | `trg_ogrenci_yetkinlik_ik11_firma_karar` | ogrenci_yetkinlik / INSERT, UPDATE OF firma_durum, onaylayan_firma_id, ogrenci_id (başka firmanın kararını doğrudan ezmek de reddedilir) |
| İK-22 | `fn_ik22_kabul_staj_kontrol` | `trg_basvuru_ik22_kabul_staj` | basvuru / AFTER INSERT, UPDATE OF durum — CONSTRAINT TRIGGER, `DEFERRABLE INITIALLY DEFERRED`: commit anında kabul edilen başvurunun stajı yoksa işlem geri alınır |
| İK-18 | `fn_ik18_aktif_pozisyon_kontrol` | `trg_basvuru_ik18_aktif_pozisyon` | basvuru / INSERT, UPDATE OF pozisyon_id |
| İK-23 | `fn_ik23_staj_basvuru_kontrol` | `trg_staj_ik23_kabul_basvuru` | staj / INSERT, UPDATE OF basvuru_id: UPDATE'te `basvuru_id` değişikliği doğrudan reddedilir (staj başka başvuruya taşınamaz; `check_violation`) |
| İK-23 | `fn_ik23_kabul_geri_alma_kontrol` | `trg_basvuru_ik23_kabul_geri_alma` | basvuru / UPDATE OF durum (kabulden çıkışta staj varsa; `kabul → kapandi` hariç, bkz. İK-51) |
| İK-51 | `fn_ik51_staj_sonu_basvuru_kapat` | `trg_staj_ik51_basvuru_kapat` | staj / AFTER INSERT, UPDATE OF durum: staj `tamamlandi`/`iptal` olunca başvuru `kabul → kapandi` |
| İK-51 | `fn_ik51_basvuru_kapanma_kontrol` | `trg_basvuru_ik51_kapanma` | basvuru / INSERT, UPDATE OF durum: `kapandi` yalnızca stajı sonlanmış kabulden oluşur ve geri alınamaz |
| İK-52 | `fn_ik52_sonlanmis_staj_kontrol` | `trg_staj_ik52_sonlanmis` | staj / UPDATE OF durum (sonlanmış staj başka duruma geçemez) |
| İK-28 | `fn_ik28_profil_rol_kontrol` | `trg_koordinator_ik28_rol`, `trg_ogrenci_ik28_rol`, `trg_firma_ik28_rol` | koordinator, ogrenci, firma / INSERT, UPDATE OF kullanici_id |
| İK-28 | `fn_ik28_rol_degisikligi_kontrol` | `trg_kullanici_ik28_rol_degisikligi` | kullanici / UPDATE OF rol (profili olan hesapta) |
| İK-39 | `fn_ik39_firma_sektor_kontrol` | `trg_pozisyon_ik39_firma_sektor` | pozisyon / INSERT, UPDATE OF firma_id, aktif_mi |
| İK-39 | `fn_ik39_sektor_kaldirma_kontrol` | `trg_firma_ik39_sektor_kaldirma` | firma / UPDATE OF sektor_id (aktif pozisyonu olan firmanın sektörü boşaltılamaz) |
| İK-45 | `fn_ik45_oturum_iptal` | `trg_kullanici_ik45_oturum_iptal` | kullanici / AFTER UPDATE OF aktif_mi: hesap pasifleşince (`TRUE → FALSE`) kullanıcının tüm açık oturumlarını siler |

### 5.3 Uygulama katmanı, transaction ve sorgu kuralları

| Katman | İK kodları | Not |
|---|---|---|
| Uygulama (APP) | İK-05, 08, 09, 10, 15, 16, 20, 21, 25, 27, 29–38, 45 (DB ayrıca pasifleşmede açık oturumları siler), 46 | Kullanıcıya anlaşılır mesaj için ön kontrol. İK-37 bkz. not 1 |
| Transaction | İK-22 (DB ayrıca commit anında denetler), 48, 49, 50 | Birlikte değişmesi gereken satırlar tek işlemde yazılır |
| Sorgu kuralı | İK-41–44, 47 | Sektör beklentisi ve onay düzeyi hesabı sorguda yapılır; tablo tutulmaz |

**Notlar**

1. İK-37: Hangi firmanın işlem yaptığını veri tabanı bilemediğinden "yalnızca kendi kararını geri alma" uygulama katmanındadır. Veri tabanı iki şeyi zorlar: karar geri alındığında alanların temizlenmesi (`ck_ogrenci_yetkinlik_firma_karar`) ve bir firmanın başka firmanın kararını önce geri almadan ezememesi (`fn_ik11_firma_karar_kontrol`).
2. İK-22: Başvurunun kabulü ve staj kaydı uygulama tarafından tek transaction'da yazılır; `trg_basvuru_ik22_kabul_staj` ertelenmiş trigger'ı commit anında stajı olmayan kabulü reddeder.


### 5.4 Uygulama rolü ve sütun düzeyi yetki

Uygulama rolü (`staj_app`, `db/roller.sql`) anahtar/FK sütunlarını değiştiremez; `UPDATE` yetkisi tablo düzeyinde değil, yalnızca uygulamanın gerçekten yazdığı sütunlarda verilir. Böylece SQL enjeksiyonu veya mantık hatası stajı başka başvuruya, pozisyonu başka firmaya taşıyamaz (İK-22/İK-23/İK-52 tutarlılığı). Trigger fonksiyonları `SECURITY INVOKER` olduğundan trigger içindeki yazımlar da bu yetkilerle çalışır (İK-51 → `basvuru.durum`, İK-45 → `oturum` silme).

| Tablo | `UPDATE` yetkisi olan sütunlar |
|---|---|
| `firma` | `ad`, `sehir`, `web_sitesi`, `aciklama`, `sektor_id` |
| `pozisyon` | `baslik`, `aciklama`, `pozisyon_turu`, `calisma_sekli`, `sehir`, `aktif_mi` |
| `pozisyon_yetkinlik` | `min_seviye_id`, `min_onay_duzeyi_id`, `onem` |
| `basvuru` | `durum`, `karar_tarihi`, `karar_aciklama` |
| `staj` | `durum`, `baslangic_tarihi`, `bitis_tarihi` |
| `yetkinlik` | `ad`, `kategori_id`, `aciklama` |
| `ogrenci_yetkinlik` | `koordinator_durum`, `koordinator_karar_tarihi`, `koordinator_aciklama` |
| `oturum` | `son_erisim` |
| `kullanici` | `aktif_mi`, `sifre_hash`, `sifre_degistirilmeli` |
| `ogrenci`, `koordinator` | yalnızca kimlik sütunu (satır kilidi için; fiilen yazma yetkisi doğmaz) |

Satır kilidi (`FOR UPDATE/SHARE/NO KEY UPDATE`) PostgreSQL'de tabloda en az bir sütunda `UPDATE` yetkisi ister; kilitlenen her tabloda bu yetki bulunur.

---

## 6. İndeksler

### 6.1 Açık indeksler

| İndeks | Tablo / kolon | Amaç |
|---|---|---|
| `ix_ogrenci_koordinator` | ogrenci (`koordinator_id`) | Koordinatörün öğrenci listesi; İK-33 otomatik atama sayımı |
| `ix_firma_sektor` | firma (`sektor_id`) | Sektöre göre firma filtresi; sektör karşılaştırması |
| `ix_pozisyon_yetkinlik_yetkinlik` | pozisyon_yetkinlik (`yetkinlik_id`) | Yetkinliğe göre pozisyon filtresi; en çok talep edilen yetkinlikler |
| `ix_ogrenci_yetkinlik_yetkinlik` | ogrenci_yetkinlik (`yetkinlik_id`) | Yetkinliğe göre öğrenci filtresi; grup boşluk raporu |
| `ix_basvuru_ogrenci` | basvuru (`ogrenci_id`) | Öğrencinin tüm başvuruları (geçmiş dahil) |
| `ix_basvuru_pozisyon` | basvuru (`pozisyon_id`) | Firmanın gelen başvuruları |
| `ix_oturum_kullanici` | oturum (`kullanici_id`) | Kullanıcının açık oturumları; İK-45 hesap pasifleştirmede toplu silme |
| `uq_kullanici_kullanici_adi` | kullanici (`lower(kullanici_adi COLLATE "und-x-icu")`) | Büyük/küçük harf duyarsız benzersiz kullanıcı adı |
| `uq_kullanici_eposta` | kullanici (`lower(eposta COLLATE "und-x-icu")`) | Büyük/küçük harf duyarsız benzersiz e-posta |
| `uq_basvuru_etkin` | basvuru (`ogrenci_id`, `pozisyon_id`) WHERE `durum IN ('beklemede','kabul')` | Kısmi benzersiz indeks; aynı çiftte en fazla bir etkin başvuru (İK-19). Ret, geri çekme veya staj sonlanması (`kapandi`, İK-51) sonrası yeniden başvuru mümkündür |

### 6.2 Benzersizlik ile oluşan indeksler

PK ve UNIQUE kısıtları PostgreSQL tarafından otomatik indeksle desteklenir (bkz. Bölüm 2). `uq_pozisyon_firma_baslik` ve `uq_ogrenci_yetkinlik_seviye` bileşik indeksleri, sütun sırası nedeniyle `firma_id` ve `ogrenci_id` ile yapılan aramaları da karşılar; bu yüzden `pozisyon (firma_id)` ve `ogrenci_yetkinlik (ogrenci_id)` için ayrı indeks eklenmemiştir.

---

## 7. Silme ve pasifleştirme ilkesi

Geçmişi olan kayıtlar (kullanıcı, öğrenci, firma, pozisyon, başvuru, staj) fiziksel olarak silinmez; bunlara başvuran yabancı anahtarlar çoğunlukla `ON DELETE RESTRICT` ile tanımlıdır ve silme veritabanında reddedilir. Hesap ve pozisyon pasifleştirmesi `kullanici.aktif_mi` ve `pozisyon.aktif_mi` ile yapılır. `ON DELETE CASCADE` yalnızca anlamını yitiren bağlantı satırlarında (`pozisyon_yetkinlik`, `ogrenci_yetkinlik`) ve hesaba bağlı geçici oturum kayıtlarında (`oturum`) kullanılır; öğrenci silinmesinin doğurduğu CASCADE, İK-06 korumasının bilinçli istisnasıdır.
