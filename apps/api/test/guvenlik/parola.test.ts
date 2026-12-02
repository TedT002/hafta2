// P2-14 / NFR-01 — Parola saklama ve gizliliği (TC-N01.1 – TC-N01.4).
// Seviye: API + veri tabanı (Supertest, gerçek bcrypt) ve seed veri tabanı taraması.
import bcrypt from 'bcrypt';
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

const API = '/api/v1/firmalar';
// Yalnızca bu testte kullanılan, gerçek olmayan deneme parolası.
const DENEME_PAROLASI = 'DenemeParola-2026';
const KAYIT = {
  kullanici_adi: 'parola.deneme',
  eposta: 'parola@ornek.example',
  sifre: DENEME_PAROLASI,
  ad: 'Parola Deneme A.Ş.',
};

let havuz: Pool;
let app: Express;
// Firma kaydı oturumsuzdur (HERKESE_ACIK); okuma/güncelleme/pasifleştirme koordinatör oturumuyla yapılır.
let koordinatorOturum: TestOturumu;
let koordinator: OturumluIstemci;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
  koordinator = oturumlu(app, () => koordinatorOturum);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  koordinatorOturum = await koordinatorOturumu(havuz, await koordinatorEkle(havuz));
});

afterAll(async () => {
  await havuz.end();
});

// Yanıt gövdesinde (derinlemesine) verilen anahtarlardan biri var mı?
function anahtarVarMi(deger: unknown, yasak: ReadonlySet<string>): boolean {
  if (Array.isArray(deger)) return deger.some((oge) => anahtarVarMi(oge, yasak));
  if (typeof deger !== 'object' || deger === null) return false;
  return Object.entries(deger).some(([k, v]) => yasak.has(k) || anahtarVarMi(v, yasak));
}

describe('TC-N01.1: parola bcrypt ile saklanır', () => {
  it('TC-N01.1 [P] kayıt sonrası sifre_hash bcrypt (maliyet 10) biçimindedir, düz parolayı içermez, compare doğru/yanlış ayırır', async () => {
    const yanit = await request(app).post(API).send(KAYIT);
    expect(yanit.status).toBe(201);
    const kullaniciId = govdeOku<{ kullanici_id: number }>(yanit).kullanici_id;

    const satirlar = await query<{ sifre_hash: string }>(
      havuz,
      'SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1',
      [kullaniciId],
    );
    const hash = satirlar[0]?.sifre_hash ?? '';

    expect(hash).toMatch(/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/);
    expect(hash).not.toContain(DENEME_PAROLASI);
    expect(await bcrypt.compare(DENEME_PAROLASI, hash)).toBe(true);
    expect(await bcrypt.compare(DENEME_PAROLASI + 'x', hash)).toBe(false);
  });

  it('TC-N01.1 [P] aynı parolayla iki kayıt farklı hash üretir (kayıt başına rastgele tuz)', async () => {
    await request(app).post(API).send(KAYIT);
    await request(app)
      .post(API)
      .send({
        ...KAYIT,
        kullanici_adi: 'parola.iki',
        eposta: 'iki@ornek.example',
        ad: 'İkinci A.Ş.',
      });

    // Yalnızca kayıtla oluşan firma hesapları (testin oturum için kurduğu koordinatör hariç).
    const satirlar = await query<{ sifre_hash: string }>(
      havuz,
      "SELECT sifre_hash FROM kullanici WHERE rol = 'firma'",
    );

    expect(satirlar).toHaveLength(2);
    expect(satirlar[0]?.sifre_hash).not.toBe(satirlar[1]?.sifre_hash);
  });
});

describe('TC-N01.2: seed hesapları', () => {
  let seedDb: GeciciVeritabani;

  beforeAll(async () => {
    seedDb = await seedliVeritabaniKur('parola');
  }, 120_000);

  afterAll(async () => {
    await seedDb.kaldir();
  }, 60_000);

  it('TC-N01.2 [P] seed: tüm sifre_hash değerleri bcrypt biçimindedir; hiçbiri düz parola değildir', async () => {
    const satirlar = await query<{ sifre_hash: string }>(
      seedDb.havuz,
      'SELECT sifre_hash FROM kullanici',
    );

    expect(satirlar.length).toBeGreaterThan(200);
    for (const { sifre_hash } of satirlar) {
      expect(sifre_hash).toMatch(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/);
      expect(sifre_hash).not.toBe('StajDemo2026!');
    }
  });
});

describe('TC-N01.3 / TC-N01.4: parola alanı hiçbir yerde açığa çıkmaz', () => {
  const YASAK = new Set(['sifre', 'sifre_hash']);

  it('TC-N01.3 [P] POST, GET liste, GET tekil, PATCH ve DELETE firma yanıtlarında sifre/sifre_hash anahtarı yoktur', async () => {
    const olustur = await request(app).post(API).send(KAYIT);
    const firmaId = govdeOku<{ firma_id: number }>(olustur).firma_id;

    const yanitlar = [
      olustur,
      await koordinator.get(API),
      await koordinator.get(`${API}/${String(firmaId)}`),
      await koordinator.patch(`${API}/${String(firmaId)}`).send({ sehir: 'Ankara' }),
      await koordinator.delete(`${API}/${String(firmaId)}`),
    ];

    expect(yanitlar.map((y) => y.status)).toEqual([201, 200, 200, 200, 200]);
    for (const yanit of yanitlar) {
      expect(anahtarVarMi(yanit.body, YASAK)).toBe(false);
      expect(JSON.stringify(yanit.body)).not.toContain(DENEME_PAROLASI);
    }
  });

  it('TC-N01.4 [P] şemada sifre_hash dışında parola benzeri sütun yoktur (sifre_degistirilmeli bir durum bayrağıdır)', async () => {
    const sutunlar = await query<{ column_name: string }>(
      havuz,
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public'
          AND column_name ~* '(sifre|parola|password)'
        ORDER BY column_name`,
    );

    expect(sutunlar.map((s) => s.column_name)).toEqual(['sifre_degistirilmeli', 'sifre_hash']);
  });
});
