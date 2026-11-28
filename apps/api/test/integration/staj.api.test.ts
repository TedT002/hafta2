// Staj uç noktaları (sözleşme 4.3; AK-10..AK-14). Gerçek PostgreSQL ve Supertest.
import type { Express } from 'express';
import request from 'supertest';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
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

const YOL = '/api/v1/stajlar';

interface StajYanit {
  staj_id: number;
  durum: string;
  baslangic_tarihi: string;
  bitis_tarihi: string | null;
  basvuru: { basvuru_id: number; karar_tarihi: string | null };
  ogrenci: { ogrenci_id: number; ad: string; soyad: string; ogrenci_no: string };
  pozisyon: { pozisyon_id: number; baslik: string };
  firma: { firma_id: number; ad: string };
}

interface ListeYaniti {
  veri: StajYanit[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

let havuz: pg.Pool;
let app: Express;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

// Ortak kurulum: bir koordinatör, bir öğrenci, bir firma ve aktif bir pozisyon.
async function temelKur(): Promise<{ ogrenciId: number; pozisyonId: number; firmaId: number }> {
  const koordinatorId = await koordinatorEkle(havuz);
  const ogrenciId = await ogrenciEkle(havuz, {
    koordinatorId,
    ad: 'Elif',
    soyad: 'Yılmaz',
    ogrenciNo: '2021001',
  });
  const firma = await firmaEkle(havuz, { ad: 'Staj Firma A.Ş.' });
  const pozisyonId = await pozisyonEkle(havuz, {
    firmaId: firma.firmaId,
    baslik: 'Backend Stajyeri',
  });
  return { ogrenciId, pozisyonId, firmaId: firma.firmaId };
}

async function bekleyenBasvuru(): Promise<{
  basvuruId: number;
  ogrenciId: number;
  pozisyonId: number;
  firmaId: number;
}> {
  const temel = await temelKur();
  const basvuruId = await basvuruEkle(havuz, {
    ogrenciId: temel.ogrenciId,
    pozisyonId: temel.pozisyonId,
  });
  return { basvuruId, ...temel };
}

async function sayi(metin: string, params: unknown[] = []): Promise<number> {
  const sonuc = await havuz.query<{ n: number }>(metin, params);
  return sonuc.rows[0]?.n ?? -1;
}

describe('POST /api/v1/stajlar (başvuru kabulü, AK-10)', () => {
  it('beklemedeki başvuruyu kabul eder ve planlandi durumunda staj oluşturur; 201 ve Location döner', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    const yanit = await request(app).post(YOL).send({
      basvuru_id: basvuruId,
      baslangic_tarihi: '2027-02-01',
      karar_aciklama: 'Mülakat iyiydi',
    });

    expect(yanit.status).toBe(201);
    const staj = govdeOku<StajYanit>(yanit);
    expect(staj.durum).toBe('planlandi');
    expect(staj.baslangic_tarihi).toBe('2027-02-01');
    expect(staj.bitis_tarihi).toBeNull();
    expect(yanit.headers.location).toBe(`${YOL}/${String(staj.staj_id)}`);
  });

  it('veri tabanında başvuru kabul, staj planlandi ve karar_aciklama kalıcıdır (AK-10)', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    const yanit = await request(app).post(YOL).send({
      basvuru_id: basvuruId,
      baslangic_tarihi: '2027-02-01',
      karar_aciklama: 'Mülakat iyiydi',
    });

    const basvuru = await havuz.query<{
      durum: string;
      karar_tarihi: Date | null;
      karar_aciklama: string;
    }>('SELECT durum, karar_tarihi, karar_aciklama FROM basvuru WHERE basvuru_id = $1', [
      basvuruId,
    ]);
    expect(basvuru.rows[0]).toMatchObject({ durum: 'kabul', karar_aciklama: 'Mülakat iyiydi' });
    expect(basvuru.rows[0]?.karar_tarihi).not.toBeNull();
    expect(
      await sayi('SELECT count(*)::int AS n FROM staj WHERE staj_id = $1', [
        govdeOku<StajYanit>(yanit).staj_id,
      ]),
    ).toBe(1);
  });

  it('yanıt FR-21 zinciri ile öğrenci, pozisyon ve firma bilgisini JOIN ile içerir', async () => {
    const { basvuruId, ogrenciId, pozisyonId, firmaId } = await bekleyenBasvuru();

    const yanit = await request(app)
      .post(YOL)
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' });

    expect(govdeOku<StajYanit>(yanit)).toMatchObject({
      basvuru: { basvuru_id: basvuruId },
      ogrenci: { ogrenci_id: ogrenciId, ad: 'Elif', soyad: 'Yılmaz', ogrenci_no: '2021001' },
      pozisyon: { pozisyon_id: pozisyonId, baslik: 'Backend Stajyeri' },
      firma: { firma_id: firmaId, ad: 'Staj Firma A.Ş.' },
    });
    expect(govdeOku<StajYanit>(yanit).basvuru.karar_tarihi).toMatch(
      /^\d{4}-\d{2}-\d{2}T.*Z$|^\d{4}-\d{2}-\d{2}T/,
    );
  });

  it('bitis_tarihi başlangıçla aynı olabilir ve kaydedilir', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    const yanit = await request(app)
      .post(YOL)
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01', bitis_tarihi: '2027-02-01' });

    expect(yanit.status).toBe(201);
    expect(govdeOku<StajYanit>(yanit).bitis_tarihi).toBe('2027-02-01');
  });

  it('karar_aciklama boş gönderilirse null kaydedilir', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    await request(app)
      .post(YOL)
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01', karar_aciklama: '   ' });

    const satir = await havuz.query<{ karar_aciklama: string | null }>(
      'SELECT karar_aciklama FROM basvuru WHERE basvuru_id = $1',
      [basvuruId],
    );
    expect(satir.rows[0]?.karar_aciklama).toBeNull();
  });

  it.each([
    ['ret', 'ret'],
    ['geri_cekildi', 'geri_cekildi'],
  ] as const)(
    'başvuru durumu %s iken 409 DURUM_CAKISMASI döner ve staj eklenmez',
    async (durum, beklenen) => {
      const temel = await temelKur();
      const basvuruId = await basvuruEkle(havuz, {
        ...temel,
        ogrenciId: temel.ogrenciId,
        durum: durum === 'ret' ? 'ret' : 'geri_cekildi',
      });

      const yanit = await request(app)
        .post(YOL)
        .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' });

      expect(yanit.status).toBe(409);
      expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
      expect(hataGovdesi(yanit).hata.mesaj).toBe(
        `Yalnızca beklemedeki başvuru kabul edilebilir (başvurunun durumu: ${beklenen}).`,
      );
      expect(await sayi('SELECT count(*)::int AS n FROM staj')).toBe(0);
      expectTemizHataYaniti(yanit);
    },
  );

  it('zaten kabul edilmiş başvuru için ikinci kabul 409 DURUM_CAKISMASI döner (mevcut staj)', async () => {
    const { basvuruId } = await bekleyenBasvuru();
    await request(app).post(YOL).send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' });

    const ikinci = await request(app)
      .post(YOL)
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-03-01' });

    expect(ikinci.status).toBe(409);
    expect(hataGovdesi(ikinci).hata.mesaj).toContain('başvurunun durumu: kabul');
    expect(
      await sayi('SELECT count(*)::int AS n FROM staj WHERE basvuru_id = $1', [basvuruId]),
    ).toBe(1);
  });

  it('eşzamanlı iki kabul isteğinden yalnızca biri başarılı olur; diğeri 409 alır (yarış koşulu)', async () => {
    const { basvuruId } = await bekleyenBasvuru();
    const govde = { basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' };

    const [a, b] = await Promise.all([
      request(app).post(YOL).send(govde),
      request(app).post(YOL).send(govde),
    ]);

    const durumlar = [a.status, b.status].sort();
    expect(durumlar).toEqual([201, 409]);
    const basarisiz = a.status === 409 ? a : b;
    expect(hataGovdesi(basarisiz).hata.kod).toBe('DURUM_CAKISMASI');
    expect(
      await sayi('SELECT count(*)::int AS n FROM staj WHERE basvuru_id = $1', [basvuruId]),
    ).toBe(1);
  });

  it('var olmayan basvuru_id için 422 basvuru_id "Seçilen başvuru bulunamadı" döner (404 değil)', async () => {
    const yanit = await request(app)
      .post(YOL)
      .send({ basvuru_id: 999999, baslangic_tarihi: '2027-02-01' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ basvuru_id: MESAJ.staj.basvuruBulunamadi });
  });

  it('bitis_tarihi başlangıçtan önceyse 422 ile reddedilir ve başvuru beklemede kalır (AK-11)', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    const yanit = await request(app)
      .post(YOL)
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01', bitis_tarihi: '2027-01-31' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce,
    });
    const durum = await havuz.query<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [basvuruId],
    );
    expect(durum.rows[0]?.durum).toBe('beklemede');
    expect(await sayi('SELECT count(*)::int AS n FROM staj')).toBe(0);
  });

  it('takvimde olmayan tarih (2026-02-30) 422 baslangic_tarihi ile reddedilir', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    const yanit = await request(app)
      .post(YOL)
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2026-02-30' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ baslangic_tarihi: MESAJ.alan.tarih });
  });

  it('basvuru_id 0, metin veya eksikse 422 döner', async () => {
    const sifir = await request(app)
      .post(YOL)
      .send({ basvuru_id: 0, baslangic_tarihi: '2027-02-01' });
    const metin = await request(app)
      .post(YOL)
      .send({ basvuru_id: '1', baslangic_tarihi: '2027-02-01' });
    const eksik = await request(app).post(YOL).send({ baslangic_tarihi: '2027-02-01' });

    expect(sifir.status).toBe(422);
    expect(metin.status).toBe(422);
    expect(hataGovdesi(metin).hata.alanlar).toEqual({ basvuru_id: MESAJ.alan.tamSayi });
    expect(hataGovdesi(eksik).hata.alanlar).toEqual({ basvuru_id: MESAJ.alan.zorunlu });
  });

  it('durum gönderilemez (422 bilinmeyen alan); staj her zaman planlandi başlar', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    const yanit = await request(app)
      .post(YOL)
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01', durum: 'tamamlandi' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ durum: MESAJ.alan.kabulEdilmez });
  });

  it('karar_aciklama 2000 karakteri aşarsa 422 döner', async () => {
    const { basvuruId } = await bekleyenBasvuru();

    const yanit = await request(app)
      .post(YOL)
      .send({
        basvuru_id: basvuruId,
        baslangic_tarihi: '2027-02-01',
        karar_aciklama: 'a'.repeat(2001),
      });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('karar_aciklama');
  });
});

describe('GET /api/v1/stajlar (liste, AK-14)', () => {
  it('boş listede toplam 0 döner', async () => {
    const yanit = await request(app).get(YOL);

    expect(yanit.body).toEqual({ veri: [], sayfalama: { limit: 20, offset: 0, toplam: 0 } });
  });

  it('kayıtları staj_id DESC (en yeni önce) sıralar', async () => {
    const temel = await temelKur();
    const s1 = await stajliBasvuruEkle(havuz, {
      ogrenciId: temel.ogrenciId,
      pozisyonId: temel.pozisyonId,
    });
    const kKoordinator = await koordinatorEkle(havuz);
    const o2 = await ogrenciEkle(havuz, { koordinatorId: kKoordinator, ogrenciNo: '20260300' });
    const s2 = await stajliBasvuruEkle(havuz, { ogrenciId: o2, pozisyonId: temel.pozisyonId });

    const yanit = await request(app).get(YOL);

    expect(govdeOku<ListeYaniti>(yanit).veri.map((s) => s.staj_id)).toEqual([s2.stajId, s1.stajId]);
  });

  it('yanıtta öğrenci, pozisyon ve firma bilgileri başvuru zincirinden gelir', async () => {
    const temel = await temelKur();
    await stajliBasvuruEkle(havuz, { ogrenciId: temel.ogrenciId, pozisyonId: temel.pozisyonId });

    const yanit = await request(app).get(YOL);
    const staj = govdeOku<ListeYaniti>(yanit).veri[0];

    expect(staj).toMatchObject({
      ogrenci: { ad: 'Elif', soyad: 'Yılmaz', ogrenci_no: '2021001' },
      pozisyon: { baslik: 'Backend Stajyeri' },
      firma: { firma_id: temel.firmaId, ad: 'Staj Firma A.Ş.' },
    });
  });

  it('durum filtresi yalnızca eşleşen stajları döner', async () => {
    const temel = await temelKur();
    await stajliBasvuruEkle(havuz, {
      ogrenciId: temel.ogrenciId,
      pozisyonId: temel.pozisyonId,
      stajDurumu: 'iptal',
    });
    const k = await koordinatorEkle(havuz);
    const o2 = await ogrenciEkle(havuz, { koordinatorId: k, ogrenciNo: '20260400' });
    await stajliBasvuruEkle(havuz, { ogrenciId: o2, pozisyonId: temel.pozisyonId });

    const iptaller = await request(app).get(`${YOL}?durum=iptal`);
    const planlananlar = await request(app).get(`${YOL}?durum=planlandi`);

    expect(govdeOku<ListeYaniti>(iptaller).veri.map((s) => s.durum)).toEqual(['iptal']);
    expect(govdeOku<ListeYaniti>(planlananlar).sayfalama.toplam).toBe(1);
  });

  it('firma_id filtresi pozisyon üzerinden süzer', async () => {
    const temel = await temelKur();
    await stajliBasvuruEkle(havuz, { ogrenciId: temel.ogrenciId, pozisyonId: temel.pozisyonId });
    const digerFirma = await firmaEkle(havuz);
    const digerPoz = await pozisyonEkle(havuz, { firmaId: digerFirma.firmaId });
    const k = await koordinatorEkle(havuz);
    const o2 = await ogrenciEkle(havuz, { koordinatorId: k, ogrenciNo: '20260500' });
    await stajliBasvuruEkle(havuz, { ogrenciId: o2, pozisyonId: digerPoz });

    const yanit = await request(app).get(`${YOL}?firma_id=${String(temel.firmaId)}`);

    expect(govdeOku<ListeYaniti>(yanit).veri.map((s) => s.firma.firma_id)).toEqual([temel.firmaId]);
  });

  it('ogrenci_id filtresi başvuru üzerinden süzer; üç filtre birlikte AND uygulanır', async () => {
    const temel = await temelKur();
    const hedefStaj = await stajliBasvuruEkle(havuz, {
      ogrenciId: temel.ogrenciId,
      pozisyonId: temel.pozisyonId,
      stajDurumu: 'devam_ediyor',
    });
    const k = await koordinatorEkle(havuz);
    const o2 = await ogrenciEkle(havuz, { koordinatorId: k, ogrenciNo: '20260600' });
    await stajliBasvuruEkle(havuz, {
      ogrenciId: o2,
      pozisyonId: temel.pozisyonId,
      stajDurumu: 'devam_ediyor',
    });

    const yanit = await request(app).get(
      `${YOL}?ogrenci_id=${String(temel.ogrenciId)}&durum=devam_ediyor&firma_id=${String(temel.firmaId)}`,
    );

    expect(govdeOku<ListeYaniti>(yanit).veri.map((s) => s.staj_id)).toEqual([hedefStaj.stajId]);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama.toplam).toBe(1);
  });

  it('sayfalama sonucu ve toplam filtreli sayıdır', async () => {
    const temel = await temelKur();
    for (let i = 0; i < 3; i += 1) {
      const k = await koordinatorEkle(havuz);
      const o = await ogrenciEkle(havuz, { koordinatorId: k, ogrenciNo: `2026070${String(i)}` });
      await stajliBasvuruEkle(havuz, { ogrenciId: o, pozisyonId: temel.pozisyonId });
    }

    const yanit = await request(app).get(`${YOL}?limit=2&offset=1`);

    expect(govdeOku<ListeYaniti>(yanit).veri).toHaveLength(2);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama).toEqual({ limit: 2, offset: 1, toplam: 3 });
  });

  it('geçersiz durum filtresi 422 alanlar.durum döner', async () => {
    const yanit = await request(app).get(`${YOL}?durum=sonlandi`);

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('durum');
  });

  it('firma_id ve ogrenci_id için 0 veya metin 422 döner', async () => {
    const f = await request(app).get(`${YOL}?firma_id=0`);
    const o = await request(app).get(`${YOL}?ogrenci_id=abc`);

    expect(f.status).toBe(422);
    expect(o.status).toBe(422);
  });
});

describe('GET /api/v1/stajlar/:id', () => {
  it('mevcut stajı StajDTO olarak döner', async () => {
    const temel = await temelKur();
    const staj = await stajliBasvuruEkle(havuz, {
      ogrenciId: temel.ogrenciId,
      pozisyonId: temel.pozisyonId,
    });

    const yanit = await request(app).get(`${YOL}/${String(staj.stajId)}`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<StajYanit>(yanit).staj_id).toBe(staj.stajId);
  });

  it('var olmayan staj için 404 "Staj bulunamadı" döner', async () => {
    const yanit = await request(app).get(`${YOL}/999`);

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.kod).toBe('KAYIT_BULUNAMADI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.staj.bulunamadi);
  });

  it('geçersiz kimlik için 400; INTEGER aralığı dışı için 404 döner', async () => {
    const gecersiz = await request(app).get(`${YOL}/abc`);
    const asiri = await request(app).get(`${YOL}/2147483648`);

    expect(gecersiz.status).toBe(400);
    expect(asiri.status).toBe(404);
  });
});

describe('PATCH /api/v1/stajlar/:id (durum ve tarih, AK-11, AK-12)', () => {
  async function planlandiStaj(): Promise<number> {
    const temel = await temelKur();
    const staj = await stajliBasvuruEkle(havuz, {
      ogrenciId: temel.ogrenciId,
      pozisyonId: temel.pozisyonId,
    });
    return staj.stajId;
  }

  it('planlandi → devam_ediyor geçişini kabul eder', async () => {
    const id = await planlandiStaj();

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'devam_ediyor' });

    expect(yanit.status).toBe(200);
    expect(govdeOku<StajYanit>(yanit).durum).toBe('devam_ediyor');
  });

  it('devam_ediyor → tamamlandi geçişi bitiş tarihiyle kabul edilir ve kalıcıdır', async () => {
    const id = await planlandiStaj();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'devam_ediyor' });

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'tamamlandi', bitis_tarihi: '2027-07-31' });

    expect(yanit.status).toBe(200);
    expect(govdeOku<StajYanit>(yanit)).toMatchObject({
      durum: 'tamamlandi',
      bitis_tarihi: '2027-07-31',
    });
  });

  it.each([
    ['planlandi', 'iptal'],
    ['devam_ediyor', 'iptal'],
  ])('%s → %s geçişi kabul edilir', async (eski, yeni) => {
    const id = await planlandiStaj();
    if (eski === 'devam_ediyor') {
      await request(app)
        .patch(`${YOL}/${String(id)}`)
        .send({ durum: 'devam_ediyor' });
    }

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: yeni });

    expect(yanit.status).toBe(200);
    expect(govdeOku<StajYanit>(yanit).durum).toBe(yeni);
  });

  it('geçersiz geçiş planlandi → tamamlandi 409 DURUM_CAKISMASI döner ve kayıt değişmez', async () => {
    const id = await planlandiStaj();

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'tamamlandi', bitis_tarihi: '2027-07-31' });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe('Geçersiz durum geçişi: planlandi → tamamlandi.');
    expect(
      await sayi('SELECT count(*)::int AS n FROM staj WHERE staj_id = $1 AND durum = $2', [
        id,
        'planlandi',
      ]),
    ).toBe(1);
  });

  it('geriye geçiş devam_ediyor → planlandi 409 döner', async () => {
    const id = await planlandiStaj();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'devam_ediyor' });

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'planlandi' });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.mesaj).toBe('Geçersiz durum geçişi: devam_ediyor → planlandi.');
  });

  it('aynı durumu göndermek no-op kabul edilir (200)', async () => {
    const id = await planlandiStaj();

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'planlandi' });

    expect(yanit.status).toBe(200);
  });

  it('tamamlandi için bitiş tarihi yoksa 422 bitis_tarihi döner ve durum değişmez (AC-18.2)', async () => {
    const id = await planlandiStaj();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'devam_ediyor' });

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'tamamlandi' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      bitis_tarihi: MESAJ.alan.tamamlananBitisZorunlu,
    });
    expect(
      await sayi('SELECT count(*)::int AS n FROM staj WHERE staj_id = $1 AND durum = $2', [
        id,
        'devam_ediyor',
      ]),
    ).toBe(1);
  });

  it('bitis_tarihi başlangıçtan önce ise 422 döner (AC-18.3)', async () => {
    const id = await planlandiStaj();

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ bitis_tarihi: '2027-01-15' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce,
    });
  });

  it('başlangıç tarihi mevcut bitişten sonraya alınırsa 422 döner', async () => {
    const id = await planlandiStaj();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ bitis_tarihi: '2027-03-01' });

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ baslangic_tarihi: '2027-04-01' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce,
    });
  });

  it('bitis_tarihi null ile temizlenebilir (planlandi iken)', async () => {
    const id = await planlandiStaj();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ bitis_tarihi: '2027-03-01' });

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ bitis_tarihi: null });

    expect(yanit.status).toBe(200);
    expect(govdeOku<StajYanit>(yanit).bitis_tarihi).toBeNull();
  });

  it('tamamlanmış staj güncellenemez: 409 DURUM_CAKISMASI "Sonlanmış staj güncellenemez."', async () => {
    const id = await planlandiStaj();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'devam_ediyor' });
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'tamamlandi', bitis_tarihi: '2027-07-31' });

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ bitis_tarihi: '2027-08-31' });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.staj.sonlanmis);
  });

  it('iptal edilmiş staj güncellenemez (409)', async () => {
    const id = await planlandiStaj();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'iptal' });

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'devam_ediyor' });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
  });

  it('boş gövde 422 _genel hatası döner', async () => {
    const id = await planlandiStaj();

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({});

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
  });

  it('basvuru_id değiştirilemez (422 bilinmeyen alan)', async () => {
    const id = await planlandiStaj();

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ basvuru_id: 1 });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ basvuru_id: MESAJ.alan.kabulEdilmez });
  });

  it('bilinmeyen durum değeri 422 döner', async () => {
    const id = await planlandiStaj();

    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ durum: 'bilinmez' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('durum');
  });

  it('var olmayan staj için 404; geçersiz kimlik için 400 döner', async () => {
    const bulunamadi = await request(app).patch(`${YOL}/999`).send({ durum: 'iptal' });
    const gecersiz = await request(app).patch(`${YOL}/abc`).send({ durum: 'iptal' });

    expect(bulunamadi.status).toBe(404);
    expect(hataGovdesi(bulunamadi).hata.mesaj).toBe(MESAJ.staj.bulunamadi);
    expect(gecersiz.status).toBe(400);
  });
});

describe('DELETE /api/v1/stajlar/:id (silme yok, AK-13)', () => {
  it('405 döner, Allow: GET, PATCH başlığı ve silinemez mesajı içerir', async () => {
    const temel = await temelKur();
    const staj = await stajliBasvuruEkle(havuz, {
      ogrenciId: temel.ogrenciId,
      pozisyonId: temel.pozisyonId,
    });

    const yanit = await request(app).delete(`${YOL}/${String(staj.stajId)}`);

    expect(yanit.status).toBe(405);
    expect(yanit.headers.allow).toBe('GET, PATCH');
    expect(hataGovdesi(yanit).hata.kod).toBe('YONTEM_DESTEKLENMIYOR');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.staj.silinemez);
    expectTemizHataYaniti(yanit);
  });

  it('405 yanıtından sonra kayıt veri tabanında değişmeden kalır', async () => {
    const temel = await temelKur();
    const staj = await stajliBasvuruEkle(havuz, {
      ogrenciId: temel.ogrenciId,
      pozisyonId: temel.pozisyonId,
      stajDurumu: 'devam_ediyor',
    });

    await request(app).delete(`${YOL}/${String(staj.stajId)}`);

    expect(
      await sayi('SELECT count(*)::int AS n FROM staj WHERE staj_id = $1 AND durum = $2', [
        staj.stajId,
        'devam_ediyor',
      ]),
    ).toBe(1);
  });

  it('koleksiyon yolunda DELETE 405 ve Allow: GET, POST döner', async () => {
    const yanit = await request(app).delete(YOL);

    expect(yanit.status).toBe(405);
    expect(yanit.headers.allow).toBe('GET, POST');
  });
});
