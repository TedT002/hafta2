// Performans (NFR-07): seed hacmi üzerinde liste uçları 2000 ms altında yanıt vermelidir.
// Ölçüm değerleri test ek açıklamasına yazılır (HTML raporda görünür). Eşik gevşektir (NFR-07);
// tekrar deneme yoktur: eşik aşılırsa bulgu olarak incelenir.
import { expect, test } from '../destek/test.js';

const ESIK_MS = 2000;
const UCLAR = [
  '/api/v1/firmalar?limit=100',
  '/api/v1/yetkinlikler?limit=100',
  '/api/v1/stajlar?limit=100',
] as const;

for (const uc of UCLAR) {
  test(`TC-N07.50 [P] GET ${uc} seed verisiyle ${String(ESIK_MS)} ms altında yanıt verir`, async ({
    koordinator,
  }) => {
    const baslangic = performance.now();
    const yanit = await koordinator.get(uc);
    // Gövde de okunur: ölçüm yalnızca başlıkları değil tam yanıt süresini kapsar.
    await yanit.body();
    const sureMs = Math.round(performance.now() - baslangic);

    test.info().annotations.push({ type: 'sure', description: `GET ${uc}: ${String(sureMs)} ms` });
    expect(yanit.status()).toBe(200);
    expect(sureMs, `${uc} süresi`).toBeLessThan(ESIK_MS);
  });
}
