// Bloklu (uygulanmamış) gereksinimler için test.fixme TC'leri (SPEC §5.8, §7.2).
//
// Her biri bağımlılığı gelince yazılacak adımları yorum olarak taşır; şimdilik Playwright
// raporunda "skipped" görünür ve `bloklu` açıklamasıyla bağlı iş (issue) belirtilir.
// Bağımlılık gelince `test.fixme` → `test` yapılır ve gövde yazılır; böylece kapsam sessizce
// kaybolmaz (sonuç özeti bu TC'leri "Bloklu — #n" olarak raporlar).
//
// Not: fixme gövdesi hiç çalışmaz; ek açıklama bu yüzden gövdede değil, `details.annotation` içinde verilir.
import { test } from '../destek/test.js';

test.fixme(
  'TC-01.50 [B] giriş: doğru kullanıcı adı ve şifre rolüne ait ana sayfaya yönlendirir — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-01, AC-01.1
    // AC-01.1: Verilen kayıtlı ve aktif kullanıcı, doğru kullanıcı adı + şifre ile giriş yaparsa rolüne ait ana sayfa bilgisi döner.
    // Adımlar: POST giriş ucu (yol #22 ile belirlenecek) → 200 + oturum; yanıt rolü içerir; parola/sifre_hash yanıtta yok.
  },
);

test.fixme(
  'TC-01.51 [B] giriş: yanlış şifre genel hata mesajı verir (hangi alan olduğu belirtilmez) — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-01, AC-01.2
    // AC-01.2: Yanlış şifreyle giriş → 'Kullanıcı adı veya şifre hatalı' (alan ayrımı yok).
    // Adımlar: seed kullanıcısı + yanlış şifre → 401 KIMLIK_DOGRULANMADI; yanıtta kullanıcı adı/şifre ayrımı yok; olmayan kullanıcıyla aynı mesaj.
  },
);

test.fixme(
  'TC-01.52 [B] giriş: pasif hesap doğru bilgilerle reddedilir — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-01, AC-01.3
    // AC-01.3: Pasif (aktif_mi = FALSE) hesap doğru bilgilerle giriş denerse reddedilir.
    // Adımlar: seed'deki pasif firma hesabı (maviufuk) ile giriş → 401; mesaj genel (hesabın pasif olduğu sızdırılmaz).
  },
);

test.fixme(
  'TC-02.50 [B] rol dışı erişim: öğrenci koordinatör/firma kaynağına erişemez — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-02, AC-01.4
    // AC-01.4: Giriş yapmış öğrenci koordinatör veya firma kaynağına doğrudan giderse erişim engellenir.
    // Adımlar: öğrenci oturumuyla firma PATCH/DELETE ve koordinatör uçları → 403 YETKISIZ.
  },
);

test.fixme(
  'TC-02.51 [B] koordinatör başka koordinatöre bağlı öğrencinin kayıtlarına erişemez — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-02, AC-09.4
    // AC-09.4: Başka koordinatöre bağlı öğrencinin kayıtlarına erişim engellenir.
    // Adımlar: koordinatör A oturumu → koordinatör B'nin öğrencisinin kayıtları → 403.
  },
);

test.fixme(
  'TC-03.50 [B] şifre değiştirme: doğru/yanlış mevcut şifre, kısa şifre, hash saklama — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-03, AC-02.1–02.4
    // AC-02.1: doğru mevcut şifre + iki kez aynı yeni şifre → güncellenir. AC-02.2: yanlış mevcut şifre reddedilir.
    // AC-02.3: 8 karakterden kısa veya eşleşmeyen yeni şifre → açıklayıcı hata, şifre değişmez.
    // AC-02.4: (DB kontrolü) yeni şifre yalnızca bcrypt hash olarak saklanır.
  },
);

test.fixme(
  'TC-04.58 [B] öğrenci kaydı: en az öğrencili koordinatöre otomatik atama; aktif koordinatör yoksa kayıt alınamaz (İK-33) — Bloklu: #22 (kimlik doğrulama) ve öğrenci kayıt ucu yok',
  {
    annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama) ve öğrenci kayıt ucu yok' },
  },
  () => {
    // İzlenen: FR-04, AC-25.1, AC-25.4
    // AC-25.1: öğrenci rolüyle kayıt → hesap + öğrenci profili oluşur, en az aktif öğrencisi olan koordinatöre atanır (İK-33).
    // AC-25.4: aktif koordinatör yoksa 'Şu anda öğrenci kaydı alınamıyor' ve kayıt tamamlanmaz (kullanıcı satırı da kalmaz).
  },
);

test.fixme(
  'TC-37.50 [B] koordinatör hesabı oluşturma ve geçici şifre akışı — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-37, AC-34.1–34.3
    // AC-34.1: koordinatör ad, soyad, bölüm, kullanıcı adı, e-posta ve geçici şifreyle yeni koordinatör hesabı ve profilini tek işlemde oluşturur.
    // AC-34.2: yeni koordinatör ilk girişte şifre değiştirme ekranına yönlenir. AC-34.3: yeni öğrenci otomatik atamada öncelik alır.
  },
);

test.fixme(
  'TC-09.50 [B] öğrenci yetkinlik kayıtlarını onaya gönderir — Bloklu: uç nokta yok (P2-15 turunda issue açılacak)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (P2-15 turunda issue açılacak)' } },
  () => {
    // İzlenen: FR-09, AC-07.1–07.4
    // AC-07.1: beyan durumundaki 3 kayıt 'Onaya gönder' ile bekliyor olur. AC-07.2: onaylı/reddedilmiş kayıtlar değişmez.
    // AC-07.3: gönderilecek kayıt yoksa 'Onaya gönderilecek yeni kayıt yok'. AC-07.4: koordinatör bekleyen onaylar listesinde görür.
  },
);

test.fixme(
  'TC-12.50 [B] koordinatör "Tümünü onayla" ile bekleyen tüm kayıtları onaylar — Bloklu: uç nokta yok (P2-15 turunda issue açılacak)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (P2-15 turunda issue açılacak)' } },
  () => {
    // İzlenen: FR-12, AC-09.3
    // AC-09.3: öğrencinin bekleyen 5 kaydı 'Tümünü onayla' ile tamamen onaylandi olur.
  },
);

test.fixme(
  'TC-34.50 [B] koordinatör bağlı öğrencinin tam profilini görür; başkasınınkini göremez — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-34, AC-31.1–31.2
    // AC-31.1: bekleyen onaylardan öğrenci seçilince tam profil (kişisel bilgiler, CV, yetkinlik kayıtları, başvuru ve staj geçmişi) görünür.
    // AC-31.2: başka koordinatöre bağlı öğrencinin tam profili açılmaz (403).
  },
);

test.fixme(
  'TC-36.50 [B] firma yalnızca kendi pozisyonuna başvuran öğrencinin profilini görür — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: FR-36, AC-33.1–33.2
    // AC-33.1: başvuran öğrencinin profili (hakkımda, CV, yetkinlik kayıtları, onay durumları) açılır.
    // AC-33.2: firmanın hiçbir pozisyonuna başvurmamış öğrencinin profiline erişim engellenir (403).
  },
);

test.fixme(
  'TC-29.50 [B] öğrenci yetkinlik profili özeti — Bloklu: #12 (P2-12)',
  { annotation: { type: 'bloklu', description: '#12 (P2-12)' } },
  () => {
    // İzlenen: FR-29, AC-26.1–26.3
    // AC-26.1: Python Orta (onaylı) + Python İleri (beyan) → güncel seviye İleri, onay düzeyi beyan.
    // AC-26.2: kategori bazında sayılar ve onay durumu dağılımı. AC-26.3: yalnızca reddedilmiş kaydı olan yetkinlik özette yer almaz.
  },
);

test.fixme(
  'TC-24.50 [B] pozisyon boşluk analizi uç noktası — Bloklu: #12 (P2-12)',
  { annotation: { type: 'bloklu', description: '#12 (P2-12)' } },
  () => {
    // İzlenen: FR-24, AC-20.1–20.4
    // AC-20.1: örnek veride SQL Karşılanıyor, Python Onay yetersiz, Git Seviye yetersiz, Docker Eksik.
    // AC-20.2: reddedilmiş kayıt hesaba katılmaz. AC-20.3: tercih beklentisi 'Tercih sebebi' bölümünde. AC-20.4: zorunlu beklenti özeti.
  },
);

test.fixme(
  'TC-28.50 [B] koordinatör pozisyon/sektör raporu (karşılayan öğrenci sayısı) — Bloklu: #12 (P2-12)',
  { annotation: { type: 'bloklu', description: '#12 (P2-12)' } },
  () => {
    // İzlenen: FR-28, AC-24.1–24.4
    // AC-24.1: her zorunlu yetkinlik için 'karşılayan öğrenci / toplam öğrenci'. AC-24.2: en çok eksik olan en üstte.
    // AC-24.3: yetkinliğe tıklayınca eksik öğrenci listesi. AC-24.4: sektör seçilirse İK-41 beklenen yetkinlikleri için aynı özet.
  },
);

test.fixme(
  'TC-27.50 [B] en çok talep edilen yetkinlikler raporu (API/ekran katmanı; SQL katmanı TC-27.x ile DB katmanında koşuyor) — Bloklu: #12 (P2-12)',
  { annotation: { type: 'bloklu', description: '#12 (P2-12)' } },
  () => {
    // İzlenen: FR-27, AC-23.1–23.4
    // AC-23.1: yetkinlikler pozisyon sayısına göre azalan. AC-23.2: sektör filtresi. AC-23.3: pozisyon sayısı ve en sık minimum seviye.
    // AC-23.4: pasif pozisyonlar hesaba katılmaz.
  },
);

test.fixme(
  'TC-30.50 [B] sektör karşılaştırma (API/ekran katmanı; SQL katmanı TC-30.x ile DB katmanında koşuyor) — Bloklu: #12 (P2-12)',
  { annotation: { type: 'bloklu', description: '#12 (P2-12)' } },
  () => {
    // İzlenen: FR-30, AC-27.1–27.4
    // AC-27.1: Yazılım sektörü → Git (%70, Orta) ve Docker (%30, Başlangıç); Kotlin (%20) listelenmez.
    // AC-27.2: Git Karşılanıyor, Docker Eksik. AC-27.3: pasif pozisyonlar sayılmaz. AC-27.4: aktif pozisyonu olmayan sektör mesajı.
  },
);

test.fixme(
  'TC-25.50 [B] pozisyon arama ve filtreleme — Bloklu: #11 (P2-11)',
  { annotation: { type: 'bloklu', description: '#11 (P2-11)' } },
  () => {
    // İzlenen: FR-25, AC-21.1–21.4
    // AC-21.1: sektör Yazılım → yalnızca o sektör. AC-21.2: Python + Orta → en fazla Orta bekleyenler.
    // AC-21.3: firma + çalışma şekli + şehir birlikte (AND). AC-21.4: eşleşme yoksa 'Sonuç bulunamadı'.
  },
);

test.fixme(
  'TC-26.50 [B] koordinatör öğrenci filtreleme — Bloklu: #11 (P2-11)',
  { annotation: { type: 'bloklu', description: '#11 (P2-11)' } },
  () => {
    // İzlenen: FR-26, AC-22.1–22.2
    // AC-22.1: 'SQL – en az Orta – koordinatör onaylı' filtresini sağlayan öğrenciler. AC-22.2: yalnızca kendisine bağlı öğrenciler.
  },
);

test.fixme(
  'TC-31.50 [B] öğrenci başvurularım listesi — Bloklu: #11 (P2-11)',
  { annotation: { type: 'bloklu', description: '#11 (P2-11)' } },
  () => {
    // İzlenen: FR-31, AC-28.1–28.3
    // AC-28.1: tüm başvurular pozisyon, firma, tarih, durumla. AC-28.2: reddedilmiş başvuruda firma açıklaması.
    // AC-28.3: kabul edilmiş başvuruda staj durumu ve tarihleri.
  },
);

test.fixme(
  'TC-33.50 [B] pozisyon detayı ve pasif pozisyonun aramalarda görünmemesi — Bloklu: #11 (P2-11)',
  { annotation: { type: 'bloklu', description: '#11 (P2-11)' } },
  () => {
    // İzlenen: FR-33, AC-30.1–30.2
    // AC-30.1: aktif pozisyon detayında açıklama, çalışma şekli, şehir, yetkinlik beklentileri, firma adı/sektörü/açıklaması.
    // AC-30.2: pasif pozisyon öğrenci aramalarında listelenmez.
  },
);

test.fixme(
  'TC-18.51 [B] pozisyon oluşturma/pasifleştirme uç noktaları — Bloklu: uç nokta yok (P2-15 turunda issue açılacak)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (P2-15 turunda issue açılacak)' } },
  () => {
    // İzlenen: FR-18, AC-15.1, 15.4, 15.5
    // AC-15.1: başlık, tür, çalışma şekli ile kaydedilen pozisyon aktif listelenir.
    // AC-15.4: pasifleştirilen pozisyon aramalarda görünmez, 'Pozisyon kapatıldı' ile beklemede başvuruları ret olur.
    // AC-15.5: başka firmanın pozisyonu düzenlenemez (yetkilendirme #22 ile birlikte).
  },
);

test.fixme(
  'TC-19.50 [B] pozisyon yetkinlik beklentisi ekleme uç noktası — Bloklu: uç nokta yok (P2-15 turunda issue açılacak)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (P2-15 turunda issue açılacak)' } },
  () => {
    // İzlenen: FR-19, AC-15.2–15.3
    // AC-15.2: 'Python – en az Orta – koordinatör onaylı – zorunlu' beklentisi pozisyon detayında görünür.
    // AC-15.3: aynı yetkinlik ikinci kez eklenemez (409).
  },
);

test.fixme(
  'TC-20.51 [B] başvuru oluşturma ve geri çekme uç noktaları — Bloklu: uç nokta yok (P2-15 turunda issue açılacak)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (P2-15 turunda issue açılacak)' } },
  () => {
    // İzlenen: FR-20, AC-16.1–16.4
    // AC-16.1: aktif pozisyona başvuru beklemede oluşur. AC-16.2: etkin başvuru varken tekrar başvuru reddedilir.
    // AC-16.3: pasif pozisyona başvuru reddedilir. AC-16.4: beklemede başvuru geri çekilir; karar verilmiş geri çekilemez.
  },
);

test.fixme(
  'TC-N03.50 [B] sunucu tarafı yetkilendirme: rol dışı doğrudan istekler reddedilir — Bloklu: #22 (kimlik doğrulama)',
  { annotation: { type: 'bloklu', description: '#22 (kimlik doğrulama)' } },
  () => {
    // İzlenen: NFR-03
    // NFR-03: arayüzde gizlenen işlemler doğrudan istekle de çalıştırılamamalı.
    // Adımlar: her rol için yetkisiz uçlara doğrudan istek → 403 (veya 401); yanıtlar TC-N08 hata sözleşmesine uyar.
  },
);

test.fixme(
  'TC-N11.50 [B] arayüz Chrome ve Firefox güncel sürümlerinde M senaryoları tamamlar — Bloklu: #10 (web arayüzü)',
  { annotation: { type: 'bloklu', description: '#10 (web arayüzü)' } },
  () => {
    // İzlenen: NFR-11
    // NFR-11: web arayüzü (apps/web) gelince 'ui' projesi açılır (playwright.config.ts şablonu); Chromium ve Firefox'ta M öncelikli senaryolar koşturulur.
    // Tarayıcı kurulumu: npx playwright install --with-deps chromium firefox.
  },
);
