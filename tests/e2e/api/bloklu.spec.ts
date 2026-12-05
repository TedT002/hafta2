// Gerçekten bloklu (uç noktası/altyapısı henüz olmayan) gereksinimler için test.fixme TC'leri (SPEC §5.8, §7.2).
//
// Kimlik doğrulama (#53–#56), öğrenci yetkinlik/onay, pozisyon yönetimi, başvuru ve öğrenci kaydı
// uçları tamamlandı; bunların TC'leri konuya uygun spec dosyalarında (oturum, yetki, ogrenci-yetkinlik,
// pozisyon, basvuru, rapor, ogrenci-kayit) gerçek testlerdir. Burada yalnızca bağımlılığı HÂLÂ
// eksik 7 TC kalır; bağımlılık gelince `test.fixme` → `test` yapılır ve gövde yazılır.
// Sonuç özeti bu TC'leri "Bloklu — uç nokta yok (...)" olarak raporlar.
//
// Not: fixme gövdesi hiç çalışmaz; ek açıklama bu yüzden gövdede değil, `details.annotation` içinde verilir.
import { test } from '../destek/test.js';

test.fixme(
  'TC-37.50 [B] koordinatör hesabı oluşturma ve geçici şifre akışı — Bloklu: uç nokta yok (koordinatör hesabı oluşturma ucu yok (POST /koordinatorler tanımlı değil; İK-32 bayrağı ve şifre değiştirme akışı hazır))',
  {
    annotation: {
      type: 'bloklu',
      description:
        'uç nokta yok (koordinatör hesabı oluşturma ucu yok (POST /koordinatorler tanımlı değil; İK-32 bayrağı ve şifre değiştirme akışı hazır))',
    },
  },
  () => {
    // İzlenen: FR-37, AC-34.1–34.3
    // AC-34.1: koordinatör ad, soyad, bölüm, kullanıcı adı, e-posta ve geçici şifreyle yeni koordinatör hesabı ve profilini tek işlemde oluşturur.
    // AC-34.2: yeni koordinatör ilk girişte şifre değiştirme ekranına yönlenir. AC-34.3: yeni öğrenci otomatik atamada öncelik alır.
  },
);

test.fixme(
  'TC-34.50 [B] koordinatör bağlı öğrencinin tam profilini görür; başkasınınkini göremez — Bloklu: uç nokta yok (öğrenci tam profil ucu yok (GET /ogrenciler/:id tanımlı değil))',
  {
    annotation: {
      type: 'bloklu',
      description: 'uç nokta yok (öğrenci tam profil ucu yok (GET /ogrenciler/:id tanımlı değil))',
    },
  },
  () => {
    // İzlenen: FR-34, AC-31.1–31.2
    // AC-31.1: bekleyen onaylardan öğrenci seçilince tam profil (kişisel bilgiler, CV, yetkinlik kayıtları, başvuru ve staj geçmişi) görünür.
    // AC-31.2: başka koordinatöre bağlı öğrencinin tam profili açılmaz (kapsam dışı 404).
  },
);

test.fixme(
  'TC-36.50 [B] firma yalnızca kendi pozisyonuna başvuran öğrencinin profilini görür — Bloklu: uç nokta yok (firmanın başvuran öğrenci profili ucu yok)',
  {
    annotation: {
      type: 'bloklu',
      description: 'uç nokta yok (firmanın başvuran öğrenci profili ucu yok)',
    },
  },
  () => {
    // İzlenen: FR-36, AC-33.1–33.2
    // AC-33.1: başvuran öğrencinin profili (hakkımda, CV, yetkinlik kayıtları, onay durumları) açılır.
    // AC-33.2: firmanın hiçbir pozisyonuna başvurmamış öğrencinin profiline erişim engellenir.
  },
);

test.fixme(
  'TC-29.50 [B] öğrenci yetkinlik profili özeti — Bloklu: uç nokta yok (profil özeti ucu yok)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (profil özeti ucu yok)' } },
  () => {
    // İzlenen: FR-29, AC-26.1–26.3
    // AC-26.1: Python Orta (onaylı) + Python İleri (beyan) → güncel seviye İleri, onay düzeyi beyan.
    // AC-26.2: kategori bazında sayılar ve onay durumu dağılımı. AC-26.3: yalnızca reddedilmiş kaydı olan yetkinlik özette yer almaz.
  },
);

test.fixme(
  'TC-24.50 [B] pozisyon boşluk analizi uç noktası — Bloklu: uç nokta yok (pozisyon boşluk analizi ucu yok)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (pozisyon boşluk analizi ucu yok)' } },
  () => {
    // İzlenen: FR-24, AC-20.1–20.4
    // AC-20.1: örnek veride SQL Karşılanıyor, Python Onay yetersiz, Git Seviye yetersiz, Docker Eksik.
    // AC-20.2: reddedilmiş kayıt hesaba katılmaz. AC-20.3: tercih beklentisi 'Tercih sebebi' bölümünde. AC-20.4: zorunlu beklenti özeti.
  },
);

test.fixme(
  'TC-28.50 [B] koordinatör pozisyon/sektör raporu (karşılayan öğrenci sayısı) — Bloklu: uç nokta yok (koordinatör grup raporu ucu yok)',
  { annotation: { type: 'bloklu', description: 'uç nokta yok (koordinatör grup raporu ucu yok)' } },
  () => {
    // İzlenen: FR-28, AC-24.1–24.4
    // AC-24.1: her zorunlu yetkinlik için 'karşılayan öğrenci / toplam öğrenci'. AC-24.2: en çok eksik olan en üstte.
    // AC-24.3: yetkinliğe tıklayınca eksik öğrenci listesi. AC-24.4: sektör seçilirse İK-41 beklenen yetkinlikleri için aynı özet.
  },
);

test.fixme(
  'TC-N11.50 [B] arayüz Chrome ve Firefox güncel sürümlerinde M senaryoları tamamlar — Bloklu: uç nokta yok (Playwright ui projesi yok; web arayüzü yalnızca Vitest ile test ediliyor)',
  {
    annotation: {
      type: 'bloklu',
      description:
        'uç nokta yok (Playwright ui projesi yok; web arayüzü yalnızca Vitest ile test ediliyor)',
    },
  },
  () => {
    // İzlenen: NFR-11
    // NFR-11: 'ui' projesi açılınca (playwright.config.ts şablonu) Chromium ve Firefox'ta M öncelikli senaryolar koşturulur.
    // Tarayıcı kurulumu: npx playwright install --with-deps chromium firefox.
  },
);
