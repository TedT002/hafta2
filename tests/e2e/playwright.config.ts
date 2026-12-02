// Playwright yapılandırması: API'ye dışarıdan (gerçek süreç + gerçek HTTP) uçtan uca testler.
//
// Supertest süreç içinde çalışır; burada ise derlenmiş API ayrı bir süreç olarak başlatılır.
// Böylece derleme çıktısı, ortam değişkeni okuma, gerçek ağ yığını ve başlatma korumaları da
// test edilmiş olur.
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { e2eAyarlariniAl } from './destek/ortam.js';

// Yerel .env (E2E_DATABASE_URL vb.) varsa yüklenir; CI'da değişkenler doğrudan ortamdan gelir.
// Yol bu dosyanın konumuna göre çözülür, çalışma dizinine göre DEĞİL.
try {
  process.loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url)));
} catch {
  // .env yoksa atlanır; eksik değişken e2eAyarlariniAl tarafından raporlanır.
}

// Kapı ihlalinde (ör. ad _e2e ile bitmiyor, uzak sunucu, DATABASE_URL ile aynı) burada hata
// fırlar ve hiçbir süreç başlamaz: dev veya _test veri tabanına dokunulması imkânsızdır.
const ayarlar = e2eAyarlariniAl();
const depoKoku = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  testDir: '.',
  // Tek paylaşılan veri tabanı: testler sıralı koşar, durum değiştiren testler kendi kaydını seçer.
  fullyParallel: false,
  workers: 1,
  // Tekrar deneme yok: flaky test gizlenmez, hata maskelenmez.
  retries: 0,
  forbidOnly: process.env.CI !== undefined && process.env.CI !== '',
  timeout: 30_000,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    // test-sonuc-ozeti.mjs bu dosyayı okur (TC bazlı sonuç tablosu).
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],
  use: {
    baseURL: `http://127.0.0.1:${String(ayarlar.port)}`,
    extraHTTPHeaders: { Accept: 'application/json' },
    // Bilerek KAPALI (varsayılan zaten off, ama açıkça yazılır): API testlerinde trace açılırsa istek
    // gövdeleri (şifreler dahil) artifact'e (CI'da 14 gün saklanan rapor) girer. Ekran görüntüsü/video
    // de aynı sızıntı yoluna sahiptir. UI projesi eklenince bile bu ayarlar gözden geçirilmeden
    // açılmamalı.
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    // Veri tabanı kapısı saf fonksiyon testleri: sunucu gerektirmez ama aynı koşuda çalışır.
    { name: 'kapi', testDir: './kapi' },
    { name: 'api', testDir: './api' },
    // Web arayüzü (#10) gelince açılacak şablon. Tarayıcı indirmesi gerekir:
    //   npx playwright install --with-deps chromium
    // {
    //   name: 'ui',
    //   testDir: './ui',
    //   use: { ...devices['Desktop Chrome'] },
    // },
  ],
  webServer: {
    // Hazırlık + derleme + başlatma tek bir Node betiğinde sıralıdır (kabuk söz diziminden bağımsız,
    // Windows'ta da çalışır). DATABASE_URL, E2E kapısı geçildikten SONRA betik içinde e2e adresine
    // atanır; webServer.env'e KONMAZ, çünkü kapı gerçek DATABASE_URL ile karşılaştırma yapar.
    // Ayrıntı: scripts/sunucu-baslat.ts
    command: 'npx tsx tests/e2e/scripts/sunucu-baslat.ts',
    cwd: depoKoku,
    url: `http://127.0.0.1:${String(ayarlar.port)}/api/v1/health`,
    timeout: 120_000,
    // Her koşu temiz veri tabanıyla başlamalı; çalışan bir sunucu yeniden kullanılırsa veri belirsizleşir.
    reuseExistingServer: false,
    // Sunucu .env OKUMAZ: başlatıcıdaki DATABASE_URL ataması sunucuyu _e2e veri tabanına bağlar,
    // geliştirme veri tabanına asla bağlanılmaz.
    env: {
      PORT: String(ayarlar.port),
      HOST: '127.0.0.1',
      NODE_ENV: 'test',
      BCRYPT_ROUNDS: '10',
      LOG_LEVEL: 'warn',
      LOCK_TIMEOUT_MS: '5000',
      // E2E aynı IP'den çok sayıda firma/öğrenci kaydı yapar; varsayılan sınırlar (5/saat) uçtan uca koşuyu kırardı.
      GIRIS_HIZ_SINIRI: '100000',
      KAYIT_HIZ_SINIRI: '100000',
      // Başlatıcı betik (kapı + hazırlık + DATABASE_URL ataması) bunu okur.
      E2E_DATABASE_URL: ayarlar.e2eDatabaseUrl,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
