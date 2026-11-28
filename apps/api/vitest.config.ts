import { defineConfig } from 'vitest/config';

// Yerel ortam dosyası (TEST_DATABASE_URL) varsa yüklenir. Yoksa değişkenler
// doğrudan ortamdan okunur. Yol, npm script'inin çalıştığı workspace dizinine göredir.
try {
  process.loadEnvFile('../../.env');
} catch {
  // .env dosyası yoksa atlanır; eksik değişken config/env.ts tarafından raporlanır.
}

// Testler sıralı çalışır: tüm entegrasyon testleri aynı test veri tabanını paylaşır (sözleşme 8.4).
export default defineConfig({
  test: {
    fileParallelism: false,
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/setup/global-setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },
});
