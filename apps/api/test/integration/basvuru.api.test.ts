// Başvuru uç noktaları (docs/api/basvuru-ve-kayit-api.md; AC-16.1–16.4, AC-17.2, FR-31).
// Gerçek PostgreSQL ve Supertest.
import type { Express } from 'express';
import request from 'supertest';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import {
  firmaOturumu,
  koordinatorOturumu,
  ogrenciOturumu,
  oturumlu,
  type OturumluIstemci,
  type TestOturumu,
} from '../helpers/oturum.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { expectTemizHataYaniti, govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  basvuruEkle,
  firmaEkle,
  koordinatorEkle,
  ogrenciEkle,
  pozisyonEkle,
  stajliBasvuruEkle,
} from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';
import { loadTestConfig } from '../../src/config/env.js';

const YOL = '/api/v1/basvurular';

interface BasvuruYanit {
  basvuru_id: number;
  durum: string;
  basvuru_tarihi: string;
  karar_tarihi: string | null;
  karar_aciklama: string | null;
  ogrenci: { ogrenci_id: number; ad: string; soyad: string; ogrenci_no: string };
  pozisyon: { pozisyon_id: number; baslik: string };
  firma: { firma_id: number; ad: string };
  staj: { staj_id: number; durum: string } | null;
}

interface ListeYaniti {
  veri: BasvuruYanit[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

const BASVURU_DTO_ANAHTARLARI = [
  'basvuru_id',
  'basvuru_tarihi',
  'durum',
  'firma',
  'karar_aciklama',
  'karar_tarihi',
  'ogrenci',
  'pozisyon',
  'staj',
];

let havuz: pg.Pool;
let app: Express;
// Rol bazlı istemciler: oturumlar testin kurduğu fixture'dan (temelKur) seçilir; veri tabanı her testte temizlendiği için
// beforeEach/temelKur yeniden üretir. ogr: başvuran öğrenci, frm: pozisyonun firması, koord: öğrencinin koordinatörü.
let ogrenciOturum: TestOturumu;
let firmaOturum: TestOturumu;
let koordinatorOturum: TestOturumu;
let ogr: OturumluIstemci;
let frm: OturumluIstemci;
let koord: OturumluIstemci;

beforeAll(() => {
  // lock_timeout yükseltilir (8 sn): eşzamanlılık testleri kilitte beklemeyi 4 sn'ye kadar yoklar.
  havuz = createTestPool(8_000);
  app = createTestApp(havuz);
  ogr = oturumlu(app, () => ogrenciOturum);
  frm = oturumlu(app, () => firmaOturum);
  koord = oturumlu(app, () => koordinatorOturum);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

async function temelKur(): Promise<{
  ogrenciId: number;
  pozisyonId: number;
  firmaId: number;
  firmaKullaniciId: number;
}> {
  const koordinatorId = await koordinatorEkle(havuz);
  const ogrenciId = await ogrenciEkle(havuz, {
    koordinatorId,
    ad: 'Elif',
    soyad: 'Yılmaz',
    ogrenciNo: '2021001',
  });
  const firma = await firmaEkle(havuz, { ad: 'Başvuru Firma A.Ş.' });
  const pozisyonId = await pozisyonEkle(havuz, {
    firmaId: firma.firmaId,
    baslik: 'Backend Stajyeri',
  });
  ogrenciOturum = await ogrenciOturumu(havuz, ogrenciId);
  firmaOturum = await firmaOturumu(havuz, firma.firmaId);
  koordinatorOturum = await koordinatorOturumu(havuz, koordinatorId);
  return {
    ogrenciId,
    pozisyonId,
    firmaId: firma.firmaId,
    firmaKullaniciId: firma.kullaniciId,
  };
}

async function sayi(metin: string, params: unknown[] = []): Promise<number> {
  const sonuc = await havuz.query<{ n: number }>(metin, params);
  return sonuc.rows[0]?.n ?? -1;
}

function basvur(govde: unknown): request.Test {
  return ogr.post(YOL).send(govde as object);
}

async function durumOku(basvuruId: number): Promise<string> {
  const sonuc = await havuz.query<{ durum: string }>(
    'SELECT durum FROM basvuru WHERE basvuru_id = $1',
    [basvuruId],
  );
  return sonuc.rows[0]?.durum ?? 'yok';
}

// Kilitçi oturum: kilit testlerinde uygulama havuzu dışından satır tutar.
async function kilitciAc(): Promise<pg.Client> {
  const istemci = new pg.Client({
    connectionString: loadTestConfig().testDatabaseUrl,
    application_name: 'kilit-testi',
  });
  await istemci.connect();
  return istemci;
}

// Uygulama havuzunun (application_name 'staj-api') kilit bekleyen bağlantı sayısı.
async function kilitteBekleyenSayisi(): Promise<number> {
  return sayi(
    `SELECT count(*)::int AS n
       FROM pg_stat_activity
      WHERE datname = current_database()
        AND application_name = 'staj-api'
        AND wait_event_type = 'Lock'`,
  );
}

async function beklemeyiBekle(beklenen: number): Promise<void> {
  const bitis = Date.now() + 4_000;
  let son = 0;
  while (Date.now() < bitis) {
    son = await kilitteBekleyenSayisi();
    if (son >= beklenen) return;
    await new Promise((cozumle) => setTimeout(cozumle, 25));
  }
  throw new Error(
    `İstekler kilitte beklemedi (beklenen: ${String(beklenen)}, görülen: ${String(son)})`,
  );
}

describe('POST /api/v1/basvurular (AC-16.1, AC-16.2, AC-16.3)', () => {
  it('aktif pozisyona beklemede başvuru oluşturur; 201, Location ve tam BasvuruDTO döner (AC-16.1)', async () => {
    const { ogrenciId, pozisyonId, firmaId } = await temelKur();

    const yanit = await basvur({ pozisyon_id: pozisyonId });

    expect(yanit.status).toBe(201);
    const b = govdeOku<BasvuruYanit>(yanit);
    expect(Object.keys(b).sort()).toEqual(BASVURU_DTO_ANAHTARLARI);
    expect(b.durum).toBe('beklemede');
    expect(b.karar_tarihi).toBeNull();
    expect(b.karar_aciklama).toBeNull();
    expect(b.staj).toBeNull();
    expect(b.ogrenci).toEqual({
      ogrenci_id: ogrenciId,
      ad: 'Elif',
      soyad: 'Yılmaz',
      ogrenci_no: '2021001',
    });
    expect(b.pozisyon).toEqual({ pozisyon_id: pozisyonId, baslik: 'Backend Stajyeri' });
    expect(b.firma).toEqual({ firma_id: firmaId, ad: 'Başvuru Firma A.Ş.' });
    expect(yanit.headers.location).toBe(`${YOL}/${String(b.basvuru_id)}`);
    expect(await durumOku(b.basvuru_id)).toBe('beklemede');
  });

  it('beklemede başvuru varken aynı pozisyona tekrar başvuru 409 BENZERSIZ_CAKISMA döner (AC-16.2)', async () => {
    const { ogrenciId, pozisyonId } = await temelKur();
    await basvuruEkle(havuz, { ogrenciId, pozisyonId });

    const yanit = await basvur({ pozisyon_id: pozisyonId });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      pozisyon_id: 'Bu pozisyona etkin bir başvurunuz var',
    });
    expect(await sayi('SELECT count(*)::int AS n FROM basvuru')).toBe(1);
  });

  it('kabul edilmiş başvuru varken aynı pozisyona tekrar başvuru 409 döner (AC-16.2)', async () => {
    const { ogrenciId, pozisyonId } = await temelKur();
    await stajliBasvuruEkle(havuz, { ogrenciId, pozisyonId });

    const yanit = await basvur({ pozisyon_id: pozisyonId });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('pozisyon_id');
  });

  it.each(['ret', 'geri_cekildi'] as const)(
    '%s sonrası aynı pozisyona yeniden başvuru kabul edilir; eski kayıt geçmiş olarak kalır (İK-19)',
    async (eskiDurum) => {
      const { ogrenciId, pozisyonId } = await temelKur();
      const eskiId = await basvuruEkle(havuz, { ogrenciId, pozisyonId, durum: eskiDurum });

      const yanit = await basvur({ pozisyon_id: pozisyonId });

      expect(yanit.status).toBe(201);
      const yeni = govdeOku<BasvuruYanit>(yanit);
      expect(yeni.durum).toBe('beklemede');
      expect(yeni.basvuru_id).not.toBe(eskiId);
      expect(await durumOku(eskiId)).toBe(eskiDurum);
    },
  );

  it('stajı sonlanıp kapanan (kapandi) başvurudan sonra yeniden başvuru kabul edilir (İK-19, İK-51)', async () => {
    const { ogrenciId, pozisyonId } = await temelKur();
    const { basvuruId, stajId } = await stajliBasvuruEkle(havuz, { ogrenciId, pozisyonId });
    await havuz.query(`UPDATE staj SET durum = 'iptal' WHERE staj_id = $1`, [stajId]);
    expect(await durumOku(basvuruId)).toBe('kapandi');

    const yanit = await basvur({ pozisyon_id: pozisyonId });

    expect(yanit.status).toBe(201);
  });

  it('ret sonrası yeniden yapılan başvuru da beklemedeyken tekrar başvuru yine 409 alır', async () => {
    const { ogrenciId, pozisyonId } = await temelKur();
    await basvuruEkle(havuz, { ogrenciId, pozisyonId, durum: 'ret' });
    expect((await basvur({ pozisyon_id: pozisyonId })).status).toBe(201);

    const ucuncu = await basvur({ pozisyon_id: pozisyonId });

    expect(ucuncu.status).toBe(409);
  });

  it('farklı öğrenciler aynı pozisyona başvurabilir; aynı öğrenci farklı pozisyonlara başvurabilir', async () => {
    const { pozisyonId, firmaId } = await temelKur();
    const koordinatorId = await koordinatorEkle(havuz);
    const digerOgrenci = await ogrenciEkle(havuz, { koordinatorId });
    const digerPozisyon = await pozisyonEkle(havuz, { firmaId, baslik: 'Frontend Stajyeri' });

    expect((await basvur({ pozisyon_id: pozisyonId })).status).toBe(201);
    expect((await basvur({ pozisyon_id: digerPozisyon })).status).toBe(201);
    // İkinci öğrenci kendi oturumuyla aynı pozisyona başvurur.
    ogrenciOturum = await ogrenciOturumu(havuz, digerOgrenci);
    expect((await basvur({ pozisyon_id: pozisyonId })).status).toBe(201);
  });

  it('pasif pozisyona başvuru 422 IS_KURALI_IHLALI (İK-18) döner ve satır oluşmaz (AC-16.3)', async () => {
    const { firmaId } = await temelKur();
    const pasif = await pozisyonEkle(havuz, { firmaId, baslik: 'Kapalı İlan', aktif: false });

    const yanit = await basvur({ pozisyon_id: pasif });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.kod).toBe('IS_KURALI_IHLALI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.ik.IK18);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ pozisyon_id: MESAJ.ik.IK18 });
    expect(await sayi('SELECT count(*)::int AS n FROM basvuru')).toBe(0);
  });

  it('pasif firmanın (aktif işaretli) pozisyonuna başvuru 422 döner', async () => {
    await temelKur();
    const pasifFirma = await firmaEkle(havuz, { ad: 'Pasif Firma A.Ş.', aktif: false });
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: pasifFirma.firmaId });

    const yanit = await basvur({ pozisyon_id: pozisyonId });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.kod).toBe('IS_KURALI_IHLALI');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ pozisyon_id: MESAJ.basvuru.firmaPasif });
    expect(await sayi('SELECT count(*)::int AS n FROM basvuru')).toBe(0);
  });

  it('olmayan pozisyon 422 pozisyon_id alanı döner', async () => {
    await temelKur();

    const yok = await basvur({ pozisyon_id: 99999 });

    expect(yok.status).toBe(422);
    expect(hataGovdesi(yok).hata.alanlar).toEqual({
      pozisyon_id: 'Seçilen pozisyon bulunamadı',
    });
  });

  it('gövdede ogrenci_id gönderilirse 422 "kabul edilmez"; başvuran her zaman oturumdaki öğrencidir (sözleşme 6.7)', async () => {
    const { ogrenciId, pozisyonId } = await temelKur();
    const koordinatorId = await koordinatorEkle(havuz);
    const baskasi = await ogrenciEkle(havuz, { koordinatorId });

    for (const kimlik of [ogrenciId, baskasi, 99999]) {
      const yanit = await basvur({ ogrenci_id: kimlik, pozisyon_id: pozisyonId });
      expect(yanit.status).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ogrenci_id: MESAJ.alan.kabulEdilmez });
    }
    expect(await sayi('SELECT count(*)::int AS n FROM basvuru')).toBe(0);
  });

  it('başvuru oturumdaki öğrenci adına açılır', async () => {
    const { ogrenciId, pozisyonId } = await temelKur();
    const koordinatorId = await koordinatorEkle(havuz);
    const baskasi = await ogrenciEkle(havuz, { koordinatorId });

    const yanit = await basvur({ pozisyon_id: pozisyonId });

    expect(yanit.status).toBe(201);
    expect(govdeOku<BasvuruYanit>(yanit).ogrenci.ogrenci_id).toBe(ogrenciId);
    expect(
      await sayi('SELECT count(*)::int AS n FROM basvuru WHERE ogrenci_id = $1', [baskasi]),
    ).toBe(0);
  });

  it.each([
    ['gövde yok', {}, ['pozisyon_id']],
    ['gövdede ogrenci_id (aktör alanı)', { ogrenci_id: 1, pozisyon_id: 1 }, ['ogrenci_id']],
    ['durum alanı (mass assignment)', { pozisyon_id: 1, durum: 'kabul' }, ['durum']],
    ['karar_tarihi alanı', { pozisyon_id: 1, karar_tarihi: '2026-01-01' }, ['karar_tarihi']],
    ['metin kimlik', { pozisyon_id: '1' }, ['pozisyon_id']],
    ['ondalık kimlik', { pozisyon_id: 1.5 }, ['pozisyon_id']],
    ['sıfır kimlik', { pozisyon_id: 0 }, ['pozisyon_id']],
    ['aralık dışı kimlik', { pozisyon_id: 2147483648 }, ['pozisyon_id']],
    ['null kimlik', { pozisyon_id: null }, ['pozisyon_id']],
  ])('geçersiz gövde 422 döner: %s', async (_ad, govde, alanlar) => {
    await temelKur();
    const yanit = await basvur(govde);

    expect(yanit.status).toBe(422);
    expect(Object.keys(hataGovdesi(yanit).hata.alanlar).sort()).toEqual([...alanlar].sort());
    expect(await sayi('SELECT count(*)::int AS n FROM basvuru')).toBe(0);
  });

  it('bozuk JSON 400 döner', async () => {
    const yanit = await ogr
      .post(YOL)
      .set('Content-Type', 'application/json')
      .send('{"ogrenci_id":');

    expect(yanit.status).toBe(400);
    expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
  });

  it('aynı öğrencinin aynı pozisyona eşzamanlı 5 başvurusundan yalnızca biri 201, kalanı 409 alır', async () => {
    const { ogrenciId, pozisyonId } = await temelKur();

    const yanitlar = await Promise.all(
      Array.from({ length: 5 }, () => basvur({ pozisyon_id: pozisyonId })),
    );

    const durumlar = yanitlar.map((y) => y.status).sort();
    expect(durumlar).toEqual([201, 409, 409, 409, 409]);
    expect(
      await sayi('SELECT count(*)::int AS n FROM basvuru WHERE ogrenci_id = $1', [ogrenciId]),
    ).toBe(1);
  });

  it('pozisyon pasifleştirmesi bekleyen bir işlemdeyken gelen başvuru kilitte bekler, sonra İK-18 ile reddedilir', async () => {
    const { pozisyonId } = await temelKur();
    const kilitci = await kilitciAc();
    let acik = false;
    try {
      await kilitci.query('BEGIN');
      acik = true;
      // Pasifleştirme henüz commit edilmedi: pozisyon satırı güncellenmiş ve kilitli.
      await kilitci.query('UPDATE pozisyon SET aktif_mi = FALSE WHERE pozisyon_id = $1', [
        pozisyonId,
      ]);

      const istek = basvur({ pozisyon_id: pozisyonId }).then((y) => y);
      await beklemeyiBekle(1);
      expect(await sayi('SELECT count(*)::int AS n FROM basvuru')).toBe(0);

      await kilitci.query('COMMIT');
      acik = false;

      const yanit = await istek;
      expect(yanit.status).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar).toEqual({ pozisyon_id: MESAJ.ik.IK18 });
      expect(await sayi('SELECT count(*)::int AS n FROM basvuru')).toBe(0);
    } finally {
      if (acik) await kilitci.query('ROLLBACK');
      await kilitci.end();
    }
  }, 15_000);

  it('firma pasifleştirmesi ile eşzamanlı başvuru: beklemede başvuru pasif pozisyonda KALMAZ (tutarlılık)', async () => {
    // Her turda iki işlem yarışır. Hangisi önce olursa olsun değişmez kural: pasif pozisyonda
    // beklemede başvuru yoktur (ya başvuru reddedilir ya da toplu ret ile 'ret' olur).
    for (let tur = 0; tur < 6; tur++) {
      await veriTabaniniTemizle(havuz);
      const { pozisyonId, firmaId } = await temelKur();

      const [basvuruYaniti, pasifYaniti] = await Promise.all([
        basvur({ pozisyon_id: pozisyonId }),
        koord.delete(`/api/v1/firmalar/${String(firmaId)}`),
      ]);

      expect(pasifYaniti.status).toBe(200);
      expect([201, 422]).toContain(basvuruYaniti.status);
      expect(
        await sayi(
          `SELECT count(*)::int AS n
             FROM basvuru AS b JOIN pozisyon AS p ON p.pozisyon_id = b.pozisyon_id
            WHERE b.durum = 'beklemede' AND NOT p.aktif_mi`,
        ),
      ).toBe(0);
    }
  }, 30_000);
});

describe('POST /api/v1/basvurular/:id/geri-cek (AC-16.4)', () => {
  async function bekleyen(): Promise<{
    basvuruId: number;
    ogrenciId: number;
    pozisyonId: number;
  }> {
    const t = await temelKur();
    const basvuruId = await basvuruEkle(havuz, {
      ogrenciId: t.ogrenciId,
      pozisyonId: t.pozisyonId,
    });
    return { basvuruId, ogrenciId: t.ogrenciId, pozisyonId: t.pozisyonId };
  }

  it('beklemedeki başvuruyu geri çeker: durum geri_cekildi, karar alanları boş kalır', async () => {
    const { basvuruId } = await bekleyen();

    const yanit = await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`);

    expect(yanit.status).toBe(200);
    const b = govdeOku<BasvuruYanit>(yanit);
    expect(b.basvuru_id).toBe(basvuruId);
    expect(b.durum).toBe('geri_cekildi');
    expect(b.karar_tarihi).toBeNull();
    expect(b.karar_aciklama).toBeNull();
    expect(await durumOku(basvuruId)).toBe('geri_cekildi');
  });

  it('boş JSON nesnesi gövdesi kabul edilir', async () => {
    const { basvuruId } = await bekleyen();

    const yanit = await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`).send({});

    expect(yanit.status).toBe(200);
  });

  it('geri çekme sonrası aynı pozisyona yeniden başvuru yapılabilir (FR-20)', async () => {
    const { basvuruId, pozisyonId } = await bekleyen();
    await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`);

    const yeni = await basvur({ pozisyon_id: pozisyonId });

    expect(yeni.status).toBe(201);
    expect(govdeOku<BasvuruYanit>(yeni).basvuru_id).not.toBe(basvuruId);
  });

  it('kabul edilmiş başvuru geri çekilemez: 409 DURUM_CAKISMASI, başvuru ve staj değişmez', async () => {
    const t = await temelKur();
    const { basvuruId, stajId } = await stajliBasvuruEkle(havuz, {
      ogrenciId: t.ogrenciId,
      pozisyonId: t.pozisyonId,
    });

    const yanit = await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`);

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
    expect(hataGovdesi(yanit).hata.mesaj).toContain('(başvurunun durumu: kabul)');
    expect(await durumOku(basvuruId)).toBe('kabul');
    expect(await sayi('SELECT count(*)::int AS n FROM staj WHERE staj_id = $1', [stajId])).toBe(1);
  });

  it.each(['ret', 'geri_cekildi'] as const)(
    '%s durumundaki başvuru geri çekilemez: 409',
    async (durum) => {
      const t = await temelKur();
      const basvuruId = await basvuruEkle(havuz, {
        ogrenciId: t.ogrenciId,
        pozisyonId: t.pozisyonId,
        durum,
      });

      const yanit = await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`);

      expect(yanit.status).toBe(409);
      expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
      expect(await durumOku(basvuruId)).toBe(durum);
    },
  );

  it('kapandi durumundaki başvuru geri çekilemez: 409', async () => {
    const t = await temelKur();
    const { basvuruId, stajId } = await stajliBasvuruEkle(havuz, {
      ogrenciId: t.ogrenciId,
      pozisyonId: t.pozisyonId,
    });
    await havuz.query(`UPDATE staj SET durum = 'iptal' WHERE staj_id = $1`, [stajId]);

    const yanit = await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`);

    expect(yanit.status).toBe(409);
    expect(await durumOku(basvuruId)).toBe('kapandi');
  });

  it('olmayan başvuru 404; geçersiz kimlik 400; aralık dışı kimlik 404; dolu gövde 422', async () => {
    const { basvuruId } = await bekleyen();

    const yok = await ogr.post(`${YOL}/99999/geri-cek`);
    const bicim = await ogr.post(`${YOL}/abc/geri-cek`);
    const aralik = await ogr.post(`${YOL}/2147483648/geri-cek`);
    const govdeli = await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`).send({ durum: 'kabul' });

    expect(yok.status).toBe(404);
    expect(hataGovdesi(yok).hata.kod).toBe('KAYIT_BULUNAMADI');
    expect(hataGovdesi(yok).hata.mesaj).toBe('Başvuru bulunamadı');
    expect(bicim.status).toBe(400);
    expect(aralik.status).toBe(404);
    expect(govdeli.status).toBe(422);
    expect(hataGovdesi(govdeli).hata.alanlar).toEqual({ durum: MESAJ.alan.kabulEdilmez });
    expect(await durumOku(basvuruId)).toBe('beklemede');
  });

  it('geri çekme ile firma kabulü eşzamanlı gelirse yalnızca biri başarılı olur (tutarlı sonuç)', async () => {
    const { basvuruId } = await bekleyen();
    const kilitci = await kilitciAc();
    let acik = false;
    try {
      await kilitci.query('BEGIN');
      acik = true;
      await kilitci.query('SELECT 1 FROM basvuru WHERE basvuru_id = $1 FOR UPDATE', [basvuruId]);

      const geriCek = ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`).then((y) => y);
      const kabul = frm
        .post('/api/v1/stajlar')
        .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' })
        .then((y) => y);
      await beklemeyiBekle(2);
      await kilitci.query('ROLLBACK');
      acik = false;

      const [g, k] = await Promise.all([geriCek, kabul]);
      const durum = await durumOku(basvuruId);
      const stajSayisi = await sayi('SELECT count(*)::int AS n FROM staj WHERE basvuru_id = $1', [
        basvuruId,
      ]);

      // Hangisi kilidi önce alırsa kazanır; ikisi birden başarılı OLAMAZ.
      expect([g.status, k.status].filter((d) => d < 300)).toHaveLength(1);
      if (g.status === 200) {
        expect(k.status).toBe(409);
        expect(durum).toBe('geri_cekildi');
        expect(stajSayisi).toBe(0);
      } else {
        expect(k.status).toBe(201);
        expect(g.status).toBe(409);
        expect(durum).toBe('kabul');
        expect(stajSayisi).toBe(1);
      }
    } finally {
      if (acik) await kilitci.query('ROLLBACK');
      await kilitci.end();
    }
  }, 15_000);
});

describe('POST /api/v1/basvurular/:id/reddet (AC-17.2)', () => {
  async function bekleyen(): Promise<{ basvuruId: number; ogrenciId: number; pozisyonId: number }> {
    const t = await temelKur();
    const basvuruId = await basvuruEkle(havuz, {
      ogrenciId: t.ogrenciId,
      pozisyonId: t.pozisyonId,
    });
    return { basvuruId, ogrenciId: t.ogrenciId, pozisyonId: t.pozisyonId };
  }

  it('beklemedeki başvuruyu gerekçeyle reddeder: ret, karar_tarihi dolu, staj oluşmaz', async () => {
    const { basvuruId } = await bekleyen();

    const yanit = await frm
      .post(`${YOL}/${String(basvuruId)}/reddet`)
      .send({ karar_aciklama: '  Kontenjan doldu.\nBaşka dönemde bekleriz.  ' });

    expect(yanit.status).toBe(200);
    const b = govdeOku<BasvuruYanit>(yanit);
    expect(b.durum).toBe('ret');
    expect(b.karar_tarihi).not.toBeNull();
    expect(b.karar_aciklama).toBe('Kontenjan doldu.\nBaşka dönemde bekleriz.');
    expect(b.staj).toBeNull();
    expect(await durumOku(basvuruId)).toBe('ret');
    expect(await sayi('SELECT count(*)::int AS n FROM staj')).toBe(0);
  });

  it('ret sonrası firma kabul etmeye çalışırsa staj yine oluşmaz (409)', async () => {
    const { basvuruId } = await bekleyen();
    await frm.post(`${YOL}/${String(basvuruId)}/reddet`).send({ karar_aciklama: 'Uygun değil' });

    const kabul = await frm
      .post('/api/v1/stajlar')
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' });

    expect(kabul.status).toBe(409);
    expect(await sayi('SELECT count(*)::int AS n FROM staj')).toBe(0);
  });

  it('ret sonrası öğrenci aynı pozisyona yeniden başvurabilir (FR-20, İK-19)', async () => {
    const { basvuruId, pozisyonId } = await bekleyen();
    await frm.post(`${YOL}/${String(basvuruId)}/reddet`).send({ karar_aciklama: 'Uygun değil' });

    const yeni = await basvur({ pozisyon_id: pozisyonId });

    expect(yeni.status).toBe(201);
  });

  it('reddedilen başvuru artık geri çekilemez (409) ve ikinci kez reddedilemez (409)', async () => {
    const { basvuruId } = await bekleyen();
    await frm.post(`${YOL}/${String(basvuruId)}/reddet`).send({ karar_aciklama: 'Uygun değil' });

    const geriCek = await ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`);
    const tekrar = await frm
      .post(`${YOL}/${String(basvuruId)}/reddet`)
      .send({ karar_aciklama: 'Yine ret' });

    expect(geriCek.status).toBe(409);
    expect(tekrar.status).toBe(409);
    expect(hataGovdesi(tekrar).hata.kod).toBe('DURUM_CAKISMASI');
    expect(hataGovdesi(tekrar).hata.mesaj).toContain('(başvurunun durumu: ret)');
  });

  it.each(['kabul', 'geri_cekildi'] as const)(
    '%s durumundaki başvuru reddedilemez: 409 ve kayıt değişmez',
    async (durum) => {
      const t = await temelKur();
      const basvuruId =
        durum === 'kabul'
          ? (await stajliBasvuruEkle(havuz, { ogrenciId: t.ogrenciId, pozisyonId: t.pozisyonId }))
              .basvuruId
          : await basvuruEkle(havuz, {
              ogrenciId: t.ogrenciId,
              pozisyonId: t.pozisyonId,
              durum: 'geri_cekildi',
            });

      const yanit = await frm
        .post(`${YOL}/${String(basvuruId)}/reddet`)
        .send({ karar_aciklama: 'Uygun değil' });

      expect(yanit.status).toBe(409);
      expect(await durumOku(basvuruId)).toBe(durum);
    },
  );

  it.each([
    ['gerekçe yok', {}, 'Bu alan zorunludur'],
    ['boş gerekçe', { karar_aciklama: '' }, 'Bu alan boş olamaz'],
    ['yalnızca boşluk', { karar_aciklama: '   \t ' }, 'Bu alan boş olamaz'],
    ['null gerekçe', { karar_aciklama: null }, 'Bu alan boş olamaz'],
    ['sayı gerekçe', { karar_aciklama: 5 }, 'Bu alan metin olmalıdır'],
    ['2001 karakter', { karar_aciklama: 'a'.repeat(2001) }, 'En fazla 2000 karakter olabilir'],
    ['NUL karakter', { karar_aciklama: 'ab\u0000c' }, 'Geçersiz karakter içeriyor'],
    ['yön değiştirme karakteri', { karar_aciklama: 'ab‮c' }, 'Geçersiz karakter içeriyor'],
  ])('geçersiz gerekçe 422 döner ve başvuru beklemede kalır: %s', async (_ad, govde, mesaj) => {
    const { basvuruId } = await bekleyen();

    const yanit = await frm.post(`${YOL}/${String(basvuruId)}/reddet`).send(govde);

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ karar_aciklama: mesaj });
    expect(await durumOku(basvuruId)).toBe('beklemede');
  });

  it('2000 karakterlik gerekçe kabul edilir (sınır)', async () => {
    const { basvuruId } = await bekleyen();

    const yanit = await frm
      .post(`${YOL}/${String(basvuruId)}/reddet`)
      .send({ karar_aciklama: 'a'.repeat(2000) });

    expect(yanit.status).toBe(200);
  });

  it('bilinmeyen alan (durum, karar_tarihi) 422 ile reddedilir', async () => {
    const { basvuruId } = await bekleyen();

    const yanit = await frm
      .post(`${YOL}/${String(basvuruId)}/reddet`)
      .send({ karar_aciklama: 'x', durum: 'kabul', karar_tarihi: '2026-01-01' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      durum: MESAJ.alan.kabulEdilmez,
      karar_tarihi: MESAJ.alan.kabulEdilmez,
    });
  });

  it('olmayan başvuru 404; geçersiz kimlik 400', async () => {
    await temelKur();
    const yok = await frm.post(`${YOL}/99999/reddet`).send({ karar_aciklama: 'x' });
    const bicim = await frm.post(`${YOL}/0/reddet`).send({ karar_aciklama: 'x' });

    expect(yok.status).toBe(404);
    expect(bicim.status).toBe(400);
  });

  it('pasif hesaplı firmanın oturumu düşer (İK-45): reddetme 401 alır ve başvuru değişmez', async () => {
    const t = await temelKur();
    const basvuruId = await basvuruEkle(havuz, {
      ogrenciId: t.ogrenciId,
      pozisyonId: t.pozisyonId,
    });
    await havuz.query('UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [
      t.firmaKullaniciId,
    ]);

    const yanit = await frm
      .post(`${YOL}/${String(basvuruId)}/reddet`)
      .send({ karar_aciklama: 'Uygun değil' });

    expect(yanit.status).toBe(401);
    expect(await durumOku(basvuruId)).toBe('beklemede');
  });

  it('ret ve geri çekme eşzamanlı gelirse yalnızca biri başarılı olur', async () => {
    const { basvuruId } = await bekleyen();
    const kilitci = await kilitciAc();
    let acik = false;
    try {
      await kilitci.query('BEGIN');
      acik = true;
      await kilitci.query('SELECT 1 FROM basvuru WHERE basvuru_id = $1 FOR UPDATE', [basvuruId]);
      const ret = frm
        .post(`${YOL}/${String(basvuruId)}/reddet`)
        .send({ karar_aciklama: 'Uygun değil' })
        .then((y) => y);
      const geri = ogr.post(`${YOL}/${String(basvuruId)}/geri-cek`).then((y) => y);
      await beklemeyiBekle(2);
      await kilitci.query('ROLLBACK');
      acik = false;

      const [r, g] = await Promise.all([ret, geri]);

      expect([r.status, g.status].sort()).toEqual([200, 409]);
      expect(await durumOku(basvuruId)).toBe(r.status === 200 ? 'ret' : 'geri_cekildi');
    } finally {
      if (acik) await kilitci.query('ROLLBACK');
      await kilitci.end();
    }
  }, 15_000);
});

describe('GET /api/v1/basvurular ve /:id (FR-31)', () => {
  // Biçim (422/400) testleri için varsayılan koordinatör oturumu; veriKur kendi koordinatörüyle ezer.
  beforeEach(async () => {
    koordinatorOturum = await koordinatorOturumu(havuz, await koordinatorEkle(havuz));
  });

  // Üç başvuru: öğrenci A → P1 (ret), A → P2 (beklemede), B → P1 (kabul + staj).
  async function veriKur() {
    const koordinatorId = await koordinatorEkle(havuz);
    koordinatorOturum = await koordinatorOturumu(havuz, koordinatorId);
    const ogrA = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: 'A-1', ad: 'Ali' });
    const ogrB = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: 'B-1', ad: 'Bora' });
    const firma1 = await firmaEkle(havuz, { ad: 'Firma Bir' });
    const firma2 = await firmaEkle(havuz, { ad: 'Firma İki' });
    const p1 = await pozisyonEkle(havuz, { firmaId: firma1.firmaId, baslik: 'P1' });
    const p2 = await pozisyonEkle(havuz, { firmaId: firma2.firmaId, baslik: 'P2' });
    const b1 = await basvuruEkle(havuz, { ogrenciId: ogrA, pozisyonId: p1, durum: 'ret' });
    const b2 = await basvuruEkle(havuz, { ogrenciId: ogrA, pozisyonId: p2 });
    const { basvuruId: b3, stajId } = await stajliBasvuruEkle(havuz, {
      ogrenciId: ogrB,
      pozisyonId: p1,
    });
    return { ogrA, ogrB, firma1, firma2, p1, p2, b1, b2, b3, stajId };
  }

  it('geçmiş dahil tüm başvuruları en yeni önce listeler; ret gerekçesi ve staj durumu görünür', async () => {
    const v = await veriKur();

    const yanit = await koord.get(YOL);

    expect(yanit.status).toBe(200);
    const liste = govdeOku<ListeYaniti>(yanit);
    expect(liste.sayfalama).toEqual({ limit: 20, offset: 0, toplam: 3 });
    expect(liste.veri.map((b) => b.basvuru_id)).toEqual([v.b3, v.b2, v.b1]);
    expect(liste.veri[0]?.staj).toEqual({ staj_id: v.stajId, durum: 'planlandi' });
    expect(liste.veri[2]?.karar_aciklama).toBe('Test ret gerekçesi');
    expect(liste.veri[2]?.staj).toBeNull();
    for (const b of liste.veri) {
      expect(Object.keys(b).sort()).toEqual(BASVURU_DTO_ANAHTARLARI);
    }
  });

  it('ogrenci_id süzgeci öğrencinin başvurularını (geçmiş dahil) döndürür', async () => {
    const v = await veriKur();

    const liste = govdeOku<ListeYaniti>(await koord.get(`${YOL}?ogrenci_id=${String(v.ogrA)}`));

    expect(liste.veri.map((b) => b.basvuru_id)).toEqual([v.b2, v.b1]);
    expect(liste.sayfalama.toplam).toBe(2);
  });

  it('firma_id, pozisyon_id ve durum süzgeçleri AND ile birleşir', async () => {
    const v = await veriKur();

    const firma = govdeOku<ListeYaniti>(
      await koord.get(`${YOL}?firma_id=${String(v.firma1.firmaId)}`),
    );
    const bilesik = govdeOku<ListeYaniti>(
      await koord.get(`${YOL}?pozisyon_id=${String(v.p1)}&durum=ret`),
    );
    const bos = govdeOku<ListeYaniti>(await koord.get(`${YOL}?durum=kapandi`));

    expect(firma.veri.map((b) => b.basvuru_id)).toEqual([v.b3, v.b1]);
    expect(bilesik.veri.map((b) => b.basvuru_id)).toEqual([v.b1]);
    expect(bos.veri).toEqual([]);
    expect(bos.sayfalama.toplam).toBe(0);
  });

  it('sayfalama: limit/offset ve toplam doğru; sıra sabittir', async () => {
    const v = await veriKur();

    const ilk = govdeOku<ListeYaniti>(await koord.get(`${YOL}?limit=2&offset=0`));
    const ikinci = govdeOku<ListeYaniti>(await koord.get(`${YOL}?limit=2&offset=2`));

    expect(ilk.veri.map((b) => b.basvuru_id)).toEqual([v.b3, v.b2]);
    expect(ikinci.veri.map((b) => b.basvuru_id)).toEqual([v.b1]);
    expect(ikinci.sayfalama).toEqual({ limit: 2, offset: 2, toplam: 3 });
  });

  it.each([
    ['durum=gecersiz', 'durum'],
    ['ogrenci_id=abc', 'ogrenci_id'],
    ['firma_id=0', 'firma_id'],
    ['pozisyon_id=1.5', 'pozisyon_id'],
    ['limit=101', 'limit'],
  ])('geçersiz sorgu 422 döner: %s', async (sorgu, alan) => {
    const yanit = await koord.get(`${YOL}?${sorgu}`);

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty(alan);
  });

  it('tekil başvuru döner; olmayan 404, geçersiz kimlik 400', async () => {
    const v = await veriKur();

    const var1 = await koord.get(`${YOL}/${String(v.b3)}`);
    const yok = await koord.get(`${YOL}/99999`);
    const bicim = await koord.get(`${YOL}/abc`);

    expect(var1.status).toBe(200);
    expect(govdeOku<BasvuruYanit>(var1).staj?.staj_id).toBe(v.stajId);
    expect(yok.status).toBe(404);
    expect(bicim.status).toBe(400);
  });
});

describe('yönlendirme: 404 ve 405 regresyonu', () => {
  it.each([
    ['PUT', '/api/v1/basvurular', 'GET, POST'],
    ['DELETE', '/api/v1/basvurular', 'GET, POST'],
    ['PATCH', '/api/v1/basvurular/1', 'GET'],
    ['DELETE', '/api/v1/basvurular/1', 'GET'],
    ['PUT', '/api/v1/basvurular/1', 'GET'],
    ['GET', '/api/v1/basvurular/1/geri-cek', 'POST'],
    ['DELETE', '/api/v1/basvurular/1/geri-cek', 'POST'],
    ['GET', '/api/v1/basvurular/1/reddet', 'POST'],
    ['PATCH', '/api/v1/basvurular/1/reddet', 'POST'],
  ])('%s %s desteklenmez: 405 ve Allow: %s', async (metot, yol, izinli) => {
    const yanit = await request(app)[metot.toLowerCase() as 'put'](yol);

    expect(yanit.status).toBe(405);
    expect(yanit.headers.allow).toBe(izinli);
    expect(hataGovdesi(yanit).hata.kod).toBe('YONTEM_DESTEKLENMIYOR');
  });

  it('tanımsız alt yol 404 YOL_BULUNAMADI döner', async () => {
    const yanit = await request(app).post('/api/v1/basvurular/1/kabul-et');

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.kod).toBe('YOL_BULUNAMADI');
  });

  it('mevcut firma kabul akışı (POST /stajlar) bu uçlardan etkilenmez', async () => {
    const t = await temelKur();
    const basvuruId = await basvuruEkle(havuz, {
      ogrenciId: t.ogrenciId,
      pozisyonId: t.pozisyonId,
    });

    const kabul = await frm
      .post('/api/v1/stajlar')
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' });

    expect(kabul.status).toBe(201);
    const liste = govdeOku<ListeYaniti>(
      await koord.get(`${YOL}?durum=kabul&ogrenci_id=${String(t.ogrenciId)}`),
    );
    expect(liste.veri[0]?.staj?.durum).toBe('planlandi');
    expectTemizHataYaniti(await koord.get(`${YOL}/99999`));
  });
});
