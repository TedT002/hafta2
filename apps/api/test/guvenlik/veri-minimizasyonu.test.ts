// P2-14 / NFR-09 — Veri minimizasyonu ve sentetik veri (TC-N09.1 – TC-N09.6).
// Seviye: şema + seed + API yanıtı + test verisi taraması.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import request from 'supertest';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { createTestApp } from '../helpers/app.js';
import {
  koordinatorOturumu,
  oturumlu,
  type OturumluIstemci,
  type TestOturumu,
} from '../helpers/oturum.js';
import { koordinatorEkle } from '../setup/fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { govdeOku } from '../helpers/http.js';
import { seedliVeritabaniKur, type GeciciVeritabani } from '../helpers/seedli-veritabani.js';
import { tanimlayici } from '../helpers/tanimlayici.js';

const API = '/api/v1/firmalar';
const KOK = fileURLToPath(new URL('../../../../', import.meta.url));

let havuz: Pool;
let app: Express;
// Firma kaydı oturumsuzdur (HERKESE_ACIK); okuma/güncelleme/pasifleştirme koordinatör oturumuyla yapılır.
let koordinatorOturum: TestOturumu;
let koordinator: OturumluIstemci;
let seedDb: GeciciVeritabani;

beforeAll(async () => {
  havuz = createTestPool();
  app = createTestApp(havuz);
  koordinator = oturumlu(app, () => koordinatorOturum);
  seedDb = await seedliVeritabaniKur('verimin');
}, 120_000);

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  koordinatorOturum = await koordinatorOturumu(havuz, await koordinatorEkle(havuz));
});

afterAll(async () => {
  await havuz.end();
  await seedDb.kaldir();
}, 60_000);

describe('TC-N09.1: şemada kişisel veri sütunu yoktur', () => {
  // Yasak adlar alt dize olarak, harf duyarsız aranır: gelecekte "telefon_no" gibi türevler de yakalanır.
  const YASAK_ADLAR = [
    'tc',
    'tckn',
    'tc_kimlik',
    'kimlik_no',
    'telefon',
    'tel',
    'gsm',
    'cep',
    'adres',
    'dogum_tarihi',
    'cinsiyet',
    'iban',
  ];

  it('TC-N09.1 [P] hiçbir public sütun adı yasak listedeki bir ifadeyi içermez', async () => {
    const sutunlar = await query<{ table_name: string; column_name: string }>(
      havuz,
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`,
    );

    const eslesenler = sutunlar
      .filter((s) => YASAK_ADLAR.some((y) => s.column_name.toLowerCase().includes(y)))
      .map((s) => `${s.table_name}.${s.column_name}`);

    expect(sutunlar.length).toBeGreaterThan(50);
    expect(eslesenler).toEqual([]);
  });
});

describe('TC-N09.2 – TC-N09.4: seed verisi sentetiktir', () => {
  it('TC-N09.2 [P] seed: tüm e-postalar @ornek-universite.example veya *.example / *.example.com alan adlıdır (RFC 2606)', async () => {
    const satirlar = await query<{ eposta: string }>(seedDb.havuz, 'SELECT eposta FROM kullanici');

    expect(satirlar.length).toBeGreaterThan(200);
    for (const { eposta } of satirlar) {
      expect(eposta, eposta).toMatch(/@[a-z0-9-]+(\.[a-z0-9-]+)*\.example(\.com)?$/);
    }
  });

  it('TC-N09.3 [P] seed: dolu firma web siteleri .example / .example.com alan adlıdır', async () => {
    const satirlar = await query<{ web_sitesi: string }>(
      seedDb.havuz,
      'SELECT web_sitesi FROM firma WHERE web_sitesi IS NOT NULL',
    );

    expect(satirlar.length).toBeGreaterThan(0);
    for (const { web_sitesi } of satirlar) {
      const sunucu = new URL(web_sitesi).hostname;
      expect(sunucu, web_sitesi).toMatch(/\.example(\.com)?$/);
    }
  });

  // Hariç tutulanlar (gerekçeli): ogrenci.ogrenci_no sentetik numaradır ve 11 hane olabilir;
  // kullanici.sifre_hash base64 benzeri rastgele karakterdir, rakam dizileri tesadüfen eşleşebilir.
  it('TC-N09.4 [P] seed: hiçbir metin sütununda 11 haneli TC kimlik veya cep telefonu deseni yoktur', async () => {
    const sutunlar = await query<{ table_name: string; column_name: string }>(
      seedDb.havuz,
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public'
          AND data_type IN ('character varying', 'text', 'character')
          AND NOT (table_name = 'ogrenci' AND column_name = 'ogrenci_no')
          AND NOT (table_name = 'kullanici' AND column_name = 'sifre_hash')`,
    );
    expect(sutunlar.length).toBeGreaterThan(30);

    const TC = '(^|[^0-9])[1-9][0-9]{10}([^0-9]|$)';
    const TELEFON = '(^|[^0-9])(\\+90|0)?5[0-9]{9}([^0-9]|$)';
    const ihlaller: string[] = [];
    for (const { table_name, column_name } of sutunlar) {
      // Tanımlayıcılar information_schema'dan gelir; quote_ident ile kaçırılır (enjeksiyon yok).
      const sonuc = await query<{ ad: string; sutun: string }>(
        seedDb.havuz,
        `SELECT quote_ident($1) AS ad, quote_ident($2) AS sutun`,
        [table_name, column_name],
      );
      const { ad, sutun } = sonuc[0] ?? { ad: '', sutun: '' };
      // quote_ident sonucu yine de kalıpla doğrulanır: katalogdan gelen ad bile ifade sınırını aşamaz.
      tanimlayici(table_name);
      tanimlayici(column_name);
      const adet = await query<{ n: number }>(
        seedDb.havuz,
        `SELECT count(*)::int AS n FROM public.${ad} WHERE ${sutun}::text ~ $1 OR ${sutun}::text ~ $2`,
        [TC, TELEFON],
      );
      if ((adet[0]?.n ?? 0) > 0) ihlaller.push(`${table_name}.${column_name}`);
    }

    expect(ihlaller).toEqual([]);
  });
});

describe('TC-N09.5: API yanıtları hesap bilgisi sızdırmaz (sözleşme 4.0.4)', () => {
  it('TC-N09.5 [P] POST, GET liste/tekil, PATCH ve DELETE firma yanıtlarında kullanici_adi ve eposta yoktur', async () => {
    const olustur = await request(app).post(API).send({
      kullanici_adi: 'gizlilik.deneme',
      eposta: 'gizlilik@ornek.example',
      sifre: 'GucluSifre1',
      ad: 'Gizlilik Deneme A.Ş.',
    });
    const firmaId = govdeOku<{ firma_id: number }>(olustur).firma_id;

    const yanitlar = [
      olustur,
      await koordinator.get(API),
      await koordinator.get(`${API}/${String(firmaId)}`),
      await koordinator.patch(`${API}/${String(firmaId)}`).send({ sehir: 'İzmir' }),
      await koordinator.delete(`${API}/${String(firmaId)}`),
    ];

    for (const yanit of yanitlar) {
      const metin = JSON.stringify(yanit.body);
      expect(metin).not.toContain('"kullanici_adi"');
      expect(metin).not.toContain('"eposta"');
      expect(metin).not.toContain('gizlilik.deneme');
      expect(metin).not.toContain('gizlilik@ornek.example');
    }
  });
});

describe('TC-N09.6: test verisi gerçek e-posta içermez', () => {
  function dosyalar(dizin: string): string[] {
    return readdirSync(dizin).flatMap((ad) => {
      if (['node_modules', 'test-results', 'playwright-report', 'blob-report'].includes(ad)) {
        return [];
      }
      const yol = join(dizin, ad);
      if (statSync(yol).isDirectory()) return dosyalar(yol);
      return /\.(ts|json|sql)$/.test(ad) ? [yol] : [];
    });
  }

  it('TC-N09.6 [P] apps/api/test ve tests/e2e altındaki tüm e-posta desenleri .example alan adlıdır', () => {
    // tests/e2e P2-15 ile eklenir; henüz yoksa atlanır (apps/api/test her zaman taranır).
    const dizinler = [join(KOK, 'apps/api/test'), join(KOK, 'tests/e2e')].filter((d) =>
      existsSync(d),
    );
    const ihlaller: string[] = [];
    let taranan = 0;
    for (const dizin of dizinler) {
      for (const yol of dosyalar(dizin)) {
        taranan += 1;
        const metin = readFileSync(yol, 'utf8');
        for (const eslesme of metin.matchAll(
          /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g,
        )) {
          const alanAdi = (eslesme[1] ?? '').toLowerCase();
          if (!/\.example(\.com)?$/.test(alanAdi)) {
            ihlaller.push(`${relative(KOK, yol)}: ${eslesme[0]}`);
          }
        }
      }
    }

    expect(taranan).toBeGreaterThan(20);
    expect(ihlaller).toEqual([]);
  });
});
