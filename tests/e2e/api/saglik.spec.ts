// Sağlık ucu: sunucunun schema + seed kurulu _e2e veri tabanıyla ayağa kalktığının kanıtı.
import { expect, test } from '../destek/test.js';

test('TC-N10.50 [P] GET /health 200 ve veritabani ok döner (sunucu schema+seed kurulu DB ile açıldı)', async ({
  request,
  veri,
}) => {
  const yanit = await request.get('/api/v1/health');

  expect(yanit.status()).toBe(200);
  expect(await yanit.json()).toEqual({ durum: 'ok', veritabani: 'ok' });

  // Seed gerçekten yüklenmiş mi? (DB kontrolü) Boş bir veri tabanı da "ok" döner;
  // sonraki senaryoların zemini olan seed verisinin varlığı burada ayrıca doğrulanır.
  const sayilar = await veri.tabloSayilari();
  expect(sayilar.firma).toBeGreaterThanOrEqual(19);
  expect(sayilar.staj).toBeGreaterThan(0);
});
