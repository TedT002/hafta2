// NFR-07 — Rapor sorgularının performansı, seed veri tabanında (TC-N07.1 – TC-N07.5).
// Ölçüt: her sorgu için EXPLAIN (ANALYZE) "Execution Time" < 2000 ms. Eşik gevşektir (NFR-07 değeri);
// ölçülen süreler console.info ile basılır ve rapora aktarılır. Tekrar deneme yoktur: aşım bulgudur.
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import {
  SORGU_DIZINI,
  dosyaOku,
  seedliVeritabaniKur,
  type GeciciVeritabani,
} from '../helpers/seedli-veritabani.js';

const ESIK_MS = 2000;

let db: GeciciVeritabani;
const olcumler: string[] = [];
let sektorler: number[] = [];
let ogrenciler: number[] = [];

beforeAll(async () => {
  db = await seedliVeritabaniKur('performans');
  sektorler = (
    await query<{ sektor_id: number }>(db.havuz, 'SELECT sektor_id FROM sektor ORDER BY 1')
  ).map((s) => s.sektor_id);
  ogrenciler = (
    await query<{ ogrenci_id: number }>(
      db.havuz,
      'SELECT ogrenci_id FROM ogrenci ORDER BY 1 LIMIT 5',
    )
  ).map((s) => s.ogrenci_id);
}, 120_000);

afterAll(async () => {
  await db.kaldir();
}, 60_000);

// EXPLAIN ANALYZE sorguyu gerçekten çalıştırır; JSON planı { "Execution Time": ms } içerir.
async function sureOlc(dosya: string, params: unknown[]): Promise<number> {
  // Dosya adı sabit listeden gelir; yine de kalıp doğrulanır (dizin gezinme ve ifade sızması yok).
  if (basename(dosya) !== dosya || !/^[a-z0-9-]+\.sql$/.test(dosya)) {
    throw new Error(`Geçersiz sorgu dosyası adı: ${dosya}`);
  }
  const metin = await dosyaOku(join(SORGU_DIZINI, dosya));
  const sonuc = await query<{ 'QUERY PLAN': { 'Execution Time': number }[] }>(
    db.havuz,
    `EXPLAIN (ANALYZE, FORMAT JSON) ${metin}`,
    params,
  );
  const sure = sonuc[0]?.['QUERY PLAN'][0]?.['Execution Time'];
  if (sure === undefined) throw new Error('Execution Time okunamadı');
  return sure;
}

function kaydet(ad: string, sure: number): void {
  olcumler.push(`${ad}: ${sure.toFixed(1)} ms`);
}

describe('TC-N07.x: sorgu süreleri (seed: ≥200 öğrenci, ≥50 pozisyon)', () => {
  it('TC-N07.1 [P] rapor-en-cok-talep-edilen-yetkinlikler.sql (NULL ve tek sektör) < 2000 ms', async () => {
    expect(sektorler.length).toBe(7);
    for (const param of [null, sektorler[0]]) {
      const sure = await sureOlc('rapor-en-cok-talep-edilen-yetkinlikler.sql', [param]);
      kaydet(`rapor(${String(param)})`, sure);
      expect(sure).toBeLessThan(ESIK_MS);
    }
  });

  it('TC-N07.2 [P] sektor-beklentisi.sql her sektör için < 2000 ms', async () => {
    for (const sektorId of sektorler) {
      const sure = await sureOlc('sektor-beklentisi.sql', [sektorId]);
      kaydet(`beklenti(${String(sektorId)})`, sure);
      expect(sure).toBeLessThan(ESIK_MS);
    }
  });

  it('TC-N07.3 [P] ogrenci-sektor-karsilastirma.sql 5 öğrenci × 3 sektör < 2000 ms', async () => {
    expect(ogrenciler).toHaveLength(5);
    for (const ogrenciId of ogrenciler) {
      for (const sektorId of sektorler.slice(0, 3)) {
        const sure = await sureOlc('ogrenci-sektor-karsilastirma.sql', [ogrenciId, sektorId]);
        kaydet(`karsilastirma(${String(ogrenciId)},${String(sektorId)})`, sure);
        expect(sure).toBeLessThan(ESIK_MS);
      }
    }
  });

  it('TC-N07.4 [P] sektor-aktif-pozisyon-sayisi.sql her sektör için < 2000 ms', async () => {
    for (const sektorId of sektorler) {
      const sure = await sureOlc('sektor-aktif-pozisyon-sayisi.sql', [sektorId]);
      kaydet(`sayi(${String(sektorId)})`, sure);
      expect(sure).toBeLessThan(ESIK_MS);
    }
  });

  // K6: bu test diğer testlerin doldurduğu `olcumler` dizisine BAĞIMLI DEĞİLDİR (tek başına
  // `-t TC-N07.5` ile koşabilir): her sorguyu kendisi bir kez ölçer ve özeti basar.
  it('TC-N07.5 [P] ölçüm kaydı: her rapor sorgusu bir kez ölçülür, süreler console.info ile basılır (rapora aktarılır)', async () => {
    const [sektorId] = (
      await query<{ sektor_id: number }>(
        db.havuz,
        'SELECT sektor_id FROM sektor ORDER BY 1 LIMIT 1',
      )
    ).map((s) => s.sektor_id);
    const [ogrenciId] = (
      await query<{ ogrenci_id: number }>(
        db.havuz,
        'SELECT ogrenci_id FROM ogrenci ORDER BY 1 LIMIT 1',
      )
    ).map((s) => s.ogrenci_id);
    const ornekler: [string, unknown[]][] = [
      ['rapor-en-cok-talep-edilen-yetkinlikler.sql', [null]],
      ['sektor-beklentisi.sql', [sektorId]],
      ['ogrenci-sektor-karsilastirma.sql', [ogrenciId, sektorId]],
      ['sektor-aktif-pozisyon-sayisi.sql', [sektorId]],
    ];
    const satirlar: string[] = [];
    for (const [dosya, params] of ornekler) {
      const sure = await sureOlc(dosya, params);
      satirlar.push(`${dosya}: ${sure.toFixed(1)} ms`);
      expect(Number.isFinite(sure)).toBe(true);
    }

    expect(satirlar).toHaveLength(4);
    console.info(`[TC-N07 ölçümleri]\n${[...olcumler, ...satirlar].join('\n')}`);
  });
});
