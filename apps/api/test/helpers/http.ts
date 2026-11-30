// HTTP yanıtı yardımcıları: hata biçimi ve gizlilik (NFR-08) denetimi.
import { expect } from 'vitest';
import type { Response } from 'supertest';

export interface HataGovdesi {
  hata: { kod: string; mesaj: string; alanlar: Record<string, string> };
}

// Supertest gövdesi any tipindedir; testte tipli okuma için tek noktada daraltılır.
// T yalnızca dönüş tipini belirler; çağıran her okumada beklenen şekli açıkça yazar.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export function govdeOku<T>(yanit: Response): T {
  return yanit.body as T;
}

export function hataGovdesi(yanit: Response): HataGovdesi {
  return yanit.body as HataGovdesi;
}

// Ham veri tabanı ve yığın izi alanları hiçbir yanıtta bulunmamalıdır (sözleşme 5.1, NFR-08).
const YASAKLI_ANAHTARLAR = new Set([
  'stack',
  'detail',
  'hint',
  'constraint',
  'table',
  'column',
  'where',
  'schema',
  'routine',
  'severity',
  'sifre',
  'sifre_hash',
]);

// Yanıt gövdesinde yasaklı anahtar olup olmadığını derinlemesine tarar.
// İstisna: hata.alanlar bir ALAN ADI sözlüğüdür; "sifre" orada yalnızca doğrulama hatası verilen
// alanın adıdır (ör. { sifre: "Parola en az 8 karakter olmalıdır" }), parola değeri değildir.
// alanlar içinde diğer yasaklı anahtarlar yine yakalanır.
export function yasakliAnahtarlar(deger: unknown, yol = 'kok'): string[] {
  if (Array.isArray(deger)) {
    return deger.flatMap((oge, indeks) => yasakliAnahtarlar(oge, `${yol}[${String(indeks)}]`));
  }
  if (typeof deger !== 'object' || deger === null) return [];
  const alanAdlari = yol === 'kok.hata.alanlar';
  const bulunanlar: string[] = [];
  for (const [anahtar, alt] of Object.entries(deger)) {
    if (YASAKLI_ANAHTARLAR.has(anahtar) && !(alanAdlari && anahtar === 'sifre')) {
      bulunanlar.push(`${yol}.${anahtar}`);
    }
    bulunanlar.push(...yasakliAnahtarlar(alt, `${yol}.${anahtar}`));
  }
  return bulunanlar;
}

// Hata gövdesi için ortak denetim: biçim, yasaklı alan yok, yığın izi veya SQL metni yok.
// Hem açık çağrı (expectTemizHataYaniti) hem de otomatik denetim (helpers/otomatik-hata-denetimi.ts)
// bu fonksiyonu kullanır; kural tek yerde durur.
//
// zarfOlmali=false: sağlık ucu (503 { durum: 'hata', ... }) sözleşmede kendi gövdesini döner;
// bu durumda hata zarfı biçimi aranmaz, ama sızıntı denetimi (yasaklı alan, SQL, yığın izi) yine uygulanır.
export function expectTemizHataGovdesi(body: unknown, zarfOlmali = true): void {
  if (zarfOlmali) {
    const govde = body as HataGovdesi;
    expect(govde).toHaveProperty('hata');
    expect(typeof govde.hata.kod).toBe('string');
    expect(typeof govde.hata.mesaj).toBe('string');
    expect(govde.hata.alanlar).toBeTypeOf('object');
  }
  expect(yasakliAnahtarlar(body)).toEqual([]);
  const metin = JSON.stringify(body);
  expect(metin).not.toMatch(/\n\s+at /);
  expect(metin).not.toMatch(/node_modules/);
  expect(metin).not.toMatch(
    /duplicate key|violates|null value in column|syntax error|SELECT |INSERT |UPDATE /i,
  );
}

// Her hata yanıtı createTestApp ile OTOMATİK denetlenir; bu çağrı yalnızca açık niyet belirtmek
// için (veya createTestApp kullanmayan testlerde) kullanılabilir.
export function expectTemizHataYaniti(yanit: Response): void {
  expectTemizHataGovdesi(yanit.body);
}
