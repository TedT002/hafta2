// Hata yanıtı sözleşmesi (NFR-08, AK-16/18/19, sözleşme 4.0): her hata yanıtı HataDTO zarfında,
// Türkçe, sızıntısız ve doğru durum koduyla dönmelidir. Hepsi `expectTemizHata` ile denetlenir.
import { expectTemizHata } from '../destek/hata.js';
import { expect, test } from '../destek/test.js';

test('TC-N08.50 [N] bozuk JSON gövde 400 GECERSIZ_ISTEK (AK-18)', async ({ request }) => {
  const yanit = await request.post('/api/v1/firmalar', {
    // Açık içerik türü + ham metin: Playwright gövdeyi olduğu gibi gönderir (JSON.stringify yapmaz).
    headers: { 'Content-Type': 'application/json' },
    data: '{"ad": bozuk',
  });

  await expectTemizHata(yanit, { durum: 400, kod: 'GECERSIZ_ISTEK' });
});

test('TC-N08.51 [N] 100 KB üstü gövde 413 ICERIK_COK_BUYUK', async ({ request }) => {
  const yanit = await request.post('/api/v1/yetkinlikler', {
    data: { ad: 'x'.repeat(110_000), kategori_id: 1 },
  });

  await expectTemizHata(yanit, { durum: 413, kod: 'ICERIK_COK_BUYUK' });
});

test.describe('TC-N08.52 tanımsız yöntem: 405 YONTEM_DESTEKLENMIYOR + Allow (AK-19)', () => {
  const durumlar = [
    { yontem: 'PUT', yol: '/api/v1/firmalar/1', allow: 'GET, PATCH, DELETE' },
    { yontem: 'POST', yol: '/api/v1/health', allow: 'GET' },
    { yontem: 'GET', yol: '/api/v1/firmalar/1/aktiflestir', allow: 'POST' },
  ] as const;

  for (const { yontem, yol, allow } of durumlar) {
    test(`TC-N08.52 [N] ${yontem} ${yol} → 405, Allow: ${allow}`, async ({ koordinator }) => {
      const yanit = await koordinator.fetch(yol, { method: yontem });

      await expectTemizHata(yanit, { durum: 405, kod: 'YONTEM_DESTEKLENMIYOR' });
      expect(yanit.headers().allow).toBe(allow);
    });
  }
});

test('TC-N08.53 [N] tanımsız yol 404 YOL_BULUNAMADI', async ({ koordinator }) => {
  const yanit = await koordinator.get('/api/v1/olmayan');

  await expectTemizHata(yanit, { durum: 404, kod: 'YOL_BULUNAMADI' });
});

test('TC-N08.54 [N] bilinmeyen gövde alanı 422, alan adıyla: Bu alan kabul edilmez', async ({
  koordinator,
}) => {
  const yanit = await koordinator.post('/api/v1/yetkinlikler', {
    data: { ad: 'Bilinmeyen Alan Denemesi', kategori_id: 1, bilinmeyen_alan: 'x' },
  });

  await expectTemizHata(yanit, {
    durum: 422,
    kod: 'DOGRULAMA_HATASI',
    alan: { ad: 'bilinmeyen_alan', mesaj: 'Bu alan kabul edilmez' },
  });
});

test.describe('TC-N08.55 geçersiz :id biçimi 400 GECERSIZ_ISTEK (sözleşme 4.0.1)', () => {
  for (const id of ['abc', '0', '-1', '1.5']) {
    test(`TC-N08.55 [N] GET /firmalar/${id} → 400`, async ({ koordinator }) => {
      const yanit = await koordinator.get(`/api/v1/firmalar/${encodeURIComponent(id)}`);

      await expectTemizHata(yanit, { durum: 400, kod: 'GECERSIZ_ISTEK' });
    });
  }
});

test('TC-N08.56 [N] biçimi geçerli ama SMALLINT aralığı dışında id 404 KAYIT_BULUNAMADI (sözleşme 4.0.1)', async ({
  koordinator,
}) => {
  const yanit = await koordinator.get('/api/v1/yetkinlikler/40000');

  await expectTemizHata(yanit, { durum: 404, kod: 'KAYIT_BULUNAMADI' });
});

test.describe('TC-N08.57 sayfalama sınırları 422 (AK-16)', () => {
  const durumlar = [
    { sorgu: 'limit=101', alan: 'limit' },
    { sorgu: 'limit=0', alan: 'limit' },
    { sorgu: 'offset=-1', alan: 'offset' },
  ] as const;

  for (const { sorgu, alan } of durumlar) {
    test(`TC-N08.57 [N] GET /firmalar?${sorgu} → 422 ${alan}`, async ({ koordinator }) => {
      const yanit = await koordinator.get(`/api/v1/firmalar?${sorgu}`);

      await expectTemizHata(yanit, { durum: 422, kod: 'DOGRULAMA_HATASI', alan: { ad: alan } });
    });
  }

  test('TC-N08.57 [P] sınır değeri limit=100 kabul edilir (200)', async ({ koordinator }) => {
    const yanit = await koordinator.get('/api/v1/firmalar?limit=100');
    expect(yanit.status()).toBe(200);
  });
});

test('TC-N08.58 [P] istemci X-Request-Id yansıtılmaz; sunucu kendi UUID değerini üretir (sözleşme 6.7)', async ({
  request,
}) => {
  const yanit = await request.get('/api/v1/health', { headers: { 'X-Request-Id': 'sahte' } });

  const kimlik = yanit.headers()['x-request-id'];
  expect(kimlik).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(kimlik).not.toBe('sahte');
});
