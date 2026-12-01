// Tüm spec dosyalarının tek giriş noktası: Playwright `test` + `veri` fixture'ı.
// Worker kapsamlıdır: havuz worker başına bir kez açılır, iş bitince kapatılır.
import { test as temel, expect } from '@playwright/test';
import { veriHavuzuOlustur, type Veri } from './veri.js';

export const test = temel.extend<object, { veri: Veri }>({
  veri: [
    // Playwright fixture bağımlılıklarını ilk argümanın destructuring desenine bakarak çözer;
    // `_` gibi bir ad kabul edilmez, boş desen zorunludur.
    // eslint-disable-next-line no-empty-pattern
    async ({}, kullan) => {
      const veri = await veriHavuzuOlustur();
      await kullan(veri);
      await veri.kapat();
    },
    { scope: 'worker' },
  ],
});

export { expect };
