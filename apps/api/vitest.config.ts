import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Yerel ortam dosyası (TEST_DATABASE_URL) varsa yüklenir. Yoksa değişkenler
// doğrudan ortamdan okunur. Yol bu dosyanın konumuna göre çözülür (apps/api → kök),
// çalışma dizinine göre DEĞİL: vitest kökten (npx vitest -r apps/api) çalıştırılsa da doğru .env bulunur.
try {
  process.loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url)));
} catch {
  // .env dosyası yoksa atlanır; eksik değişken config/env.ts tarafından raporlanır.
}

// Testler sıralı çalışır: tüm entegrasyon testleri aynı test veri tabanını paylaşır (sözleşme 8.4).
export default defineConfig({
  test: {
    fileParallelism: false,
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/setup/global-setup.ts'],
    // Her testten sonra üretilen hata yanıtlarını otomatik denetler (helpers/otomatik-hata-denetimi.ts).
    setupFiles: ['test/setup/otomatik-hata-denetimi.setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },
});
