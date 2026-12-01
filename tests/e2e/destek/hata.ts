// Hata yanıtı sözleşmesi denetimi (sözleşme 4.0.5 HataDTO, 5.1 NFR-08).
// Her hata yanıtı: zarf biçimi, Türkçe ve boş olmayan mesaj, yasaklı anahtar yok, ham SQL/ayrıntı sızıntısı yok.
import { expect, type APIResponse } from '@playwright/test';

export interface HataBeklentisi {
  durum: number;
  kod: string;
  /** Beklenen alan hatası: alan adı ve (isteğe bağlı) mesajın içermesi gereken metin. */
  alan?: { ad: string; mesaj?: string };
  /** Üst düzey mesajın içermesi gereken metin (ör. KULLANIMDA sayıları). */
  mesajIcerir?: string;
}

// Yanıtta hiçbir yerde görünmemesi gereken anahtarlar (veri tabanı ve parola sızıntısı).
// `alanlar` altındaki anahtarlar İSTEK alan adlarıdır (ör. kısa parola için `sifre`);
// bu yüzden yalnızca zarfın kendisi ve `alanlar` DIŞINDAKİ anahtarlar taranır.
const YASAKLI_ANAHTARLAR = [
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
];

// Ham veri tabanı/SQL ifadesi sızıntısı belirtileri (mesaj ve alan mesajlarında aranır).
const SIZINTI_DESENI = /violates|duplicate key|SELECT |INSERT |UPDATE |syntax error/;

// Kullanıcıya İngilizce/teknik metin gitmediğini yakalayan kaba ama kararlı denetim:
// mesajlar sözlükten (messages.ts) gelir; İngilizce varsayılan (zod/pg/express) görünürse bu desen yakalar.
const INGILIZCE_DESENI =
  /\b(the|is|are|not|error|invalid|failed|must|cannot|unexpected|required|expected|received)\b/i;

function anahtarlariTara(deger: unknown, yol: string, ihlaller: string[]): void {
  if (Array.isArray(deger)) {
    deger.forEach((oge, sira) => {
      anahtarlariTara(oge, `${yol}[${String(sira)}]`, ihlaller);
    });
    return;
  }
  if (typeof deger !== 'object' || deger === null) return;
  for (const [anahtar, alt] of Object.entries(deger)) {
    if (YASAKLI_ANAHTARLAR.includes(anahtar)) ihlaller.push(`${yol}.${anahtar}`);
    // alanlar'ın çocukları istek alan adlarıdır: anahtarları taranmaz.
    if (anahtar === 'alanlar') continue;
    anahtarlariTara(alt, `${yol}.${anahtar}`, ihlaller);
  }
}

/** Hata yanıtını sözleşmeye göre doğrular ve ayrıştırılmış gövdeyi döndürür. */
export async function expectTemizHata(
  yanit: APIResponse,
  beklenti: HataBeklentisi,
): Promise<{ kod: string; mesaj: string; alanlar: Record<string, string> }> {
  expect(yanit.status(), 'HTTP durum kodu').toBe(beklenti.durum);

  const govde = (await yanit.json()) as unknown;
  // Zarf tam olarak { hata: { kod, mesaj, alanlar } } olmalı: fazladan alan sızıntı demektir.
  expect(Object.keys(govde as object), 'zarf anahtarları').toEqual(['hata']);
  const hata = (govde as { hata: Record<string, unknown> }).hata;
  expect(Object.keys(hata).sort(), 'hata anahtarları').toEqual(['alanlar', 'kod', 'mesaj']);

  const kod = hata.kod as string;
  const mesaj = hata.mesaj as string;
  const alanlar = hata.alanlar as Record<string, string>;
  expect(kod).toBe(beklenti.kod);

  expect(typeof mesaj).toBe('string');
  expect(mesaj.trim().length, 'mesaj boş olmamalı').toBeGreaterThan(0);
  expect(mesaj, 'mesaj Türkçe olmalı (İngilizce varsayılan sızmamalı)').not.toMatch(
    INGILIZCE_DESENI,
  );
  expect(typeof alanlar, 'alanlar nesne olmalı').toBe('object');

  const ihlaller: string[] = [];
  anahtarlariTara(govde, 'govde', ihlaller);
  expect(ihlaller, 'yasaklı anahtar bulunmamalı').toEqual([]);

  const metinler = [mesaj, ...Object.values(alanlar)];
  for (const metin of metinler) {
    expect(metin, 'ham SQL/veri tabanı ayrıntısı sızmamalı').not.toMatch(SIZINTI_DESENI);
    expect(metin, 'alan mesajı Türkçe olmalı').not.toMatch(INGILIZCE_DESENI);
  }

  if (beklenti.mesajIcerir !== undefined) {
    expect(mesaj).toContain(beklenti.mesajIcerir);
  }
  if (beklenti.alan !== undefined) {
    expect(Object.keys(alanlar), 'alan hatası bu alanı içermeli').toContain(beklenti.alan.ad);
    if (beklenti.alan.mesaj !== undefined) {
      expect(alanlar[beklenti.alan.ad]).toContain(beklenti.alan.mesaj);
    }
  }
  return { kod, mesaj, alanlar };
}
