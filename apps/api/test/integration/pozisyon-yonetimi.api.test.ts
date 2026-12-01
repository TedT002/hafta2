// Pozisyon yönetimi uçları (docs/api/pozisyon-yonetimi-api.md; EKS-03 / EKS-04).
// Gerçek PostgreSQL + Supertest. Her kabul ölçütü ve hata yolu ayrı testtir.
import type { Express } from 'express';
import request from 'supertest';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  basvuruEkle,
  firmaEkle,
  kategoriEkle,
  koordinatorEkle,
  ogrenciEkle,
  pozisyonEkle,
  pozisyonYetkinlikEkle,
  stajliBasvuruEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';

const YOL = '/api/v1/pozisyonlar';

interface PozisyonYaniti {
  pozisyon_id: number;
  firma_id: number;
  baslik: string;
  aciklama: string | null;
  pozisyon_turu: string;
  calisma_sekli: string;
  sehir: string | null;
  aktif_mi: boolean;
  olusturma_tarihi: string;
}

interface BeklentiYaniti {
  yetkinlik_id: number;
  yetkinlik: string;
  kategori: string;
  min_seviye_id: number;
  min_seviye: string;
  min_onay_duzeyi_id: number;
  min_onay_duzeyi: string;
  onem: string;
}

interface DetayYaniti {
  beklentiler: BeklentiYaniti[];
}

interface ListeYaniti {
  veri: { pozisyon_id: number }[];
  sayfalama: { toplam: number };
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

const GECERLI = {
  baslik: 'Backend Stajyeri',
  pozisyon_turu: 'staj',
  calisma_sekli: 'hibrit',
};

async function aramaIdleri(): Promise<number[]> {
  const yanit = await request(app).get(`${YOL}?limit=100`).expect(200);
  return govdeOku<ListeYaniti>(yanit).veri.map((p) => p.pozisyon_id);
}

async function basvuruDurumu(
  id: number,
): Promise<{ durum: string; karar_aciklama: string | null; karar_tarihi: string | null }> {
  const sonuc = await havuz.query<{
    durum: string;
    karar_aciklama: string | null;
    karar_tarihi: string | null;
  }>('SELECT durum, karar_aciklama, karar_tarihi FROM basvuru WHERE basvuru_id = $1', [id]);
  const satir = sonuc.rows[0];
  if (satir === undefined) throw new Error('başvuru yok');
  return satir;
}

describe('POST /pozisyonlar (AC-15.1, İK-39)', () => {
  it('başlık, tür ve çalışma şekliyle oluşturulur, 201 + Location, aktif listelenir', async () => {
    const firma = await firmaEkle(havuz);
    const yanit = await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: firma.firmaId })
      .expect(201);
    const poz = govdeOku<PozisyonYaniti>(yanit);

    expect(poz).toMatchObject({
      firma_id: firma.firmaId,
      baslik: 'Backend Stajyeri',
      pozisyon_turu: 'staj',
      calisma_sekli: 'hibrit',
      aciklama: null,
      sehir: null,
      aktif_mi: true,
    });
    expect(yanit.headers.location).toBe(`${YOL}/${String(poz.pozisyon_id)}`);
    expect(await aramaIdleri()).toContain(poz.pozisyon_id);
    await request(app)
      .get(`${YOL}/${String(poz.pozisyon_id)}`)
      .expect(200);
  });

  it('opsiyonel alanlar kaydedilir; boş metin null olur', async () => {
    const firma = await firmaEkle(havuz);
    const yanit = await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: firma.firmaId, aciklama: 'REST API', sehir: '  ' })
      .expect(201);
    expect(govdeOku<PozisyonYaniti>(yanit)).toMatchObject({ aciklama: 'REST API', sehir: null });
  });

  it('sektörü boş firma pozisyon oluşturamaz → 422 IS_KURALI_IHLALI (İK-39); kayıt oluşmaz', async () => {
    const firma = await firmaEkle(havuz, { sektorId: null });
    const yanit = await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: firma.firmaId })
      .expect(422);
    const hata = hataGovdesi(yanit).hata;
    expect(hata.kod).toBe('IS_KURALI_IHLALI');
    expect(hata.mesaj).toBe(MESAJ.ik.IK39Pozisyon);
    const sayim = await havuz.query<{ n: number }>('SELECT count(*)::int AS n FROM pozisyon');
    expect(sayim.rows[0]?.n).toBe(0);
  });

  it('olmayan firma → 422 (alanlar.firma_id)', async () => {
    const yanit = await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: 999999 })
      .expect(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ firma_id: MESAJ.pozisyon.firmaBulunamadi });
  });

  it('pasif hesaplı firma pozisyon açamaz → 409 DURUM_CAKISMASI', async () => {
    const firma = await firmaEkle(havuz, { aktif: false });
    const yanit = await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: firma.firmaId })
      .expect(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
  });

  it('aynı firmada aynı başlık → 409 BENZERSIZ_CAKISMA; başka firmada serbest', async () => {
    const firma = await firmaEkle(havuz);
    const diger = await firmaEkle(havuz);
    await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: firma.firmaId })
      .expect(201);
    const yanit = await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: firma.firmaId })
      .expect(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ baslik: MESAJ.pozisyon.baslikVar });
    await request(app)
      .post(YOL)
      .send({ ...GECERLI, firma_id: diger.firmaId })
      .expect(201);
  });

  it('gövde doğrulaması: eksik zorunlu, geçersiz enum, uzun başlık, bilinmeyen alan → 422', async () => {
    const firma = await firmaEkle(havuz);
    const yanit = await request(app)
      .post(YOL)
      .send({
        firma_id: firma.firmaId,
        baslik: 'x'.repeat(151),
        pozisyon_turu: 'tam_zamanli',
        aktif_mi: false,
      })
      .expect(422);
    const alanlar = hataGovdesi(yanit).hata.alanlar;
    expect(Object.keys(alanlar).sort()).toEqual(
      ['aktif_mi', 'baslik', 'calisma_sekli', 'pozisyon_turu'].sort(),
    );
    expect(alanlar.calisma_sekli).toBe(MESAJ.alan.zorunlu);
    expect(alanlar.pozisyon_turu).toBe(MESAJ.alan.gecersizDeger);
  });
});

describe('PATCH /pozisyonlar/:id', () => {
  it('verilen alanlar güncellenir, diğerleri korunur; null ile temizlenir', async () => {
    const firma = await firmaEkle(havuz);
    const id = await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Eski',
      aciklama: 'a',
      sehir: 'Ankara',
    });
    const yanit = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ baslik: 'Yeni', sehir: null, calisma_sekli: 'uzaktan' })
      .expect(200);
    expect(govdeOku<PozisyonYaniti>(yanit)).toMatchObject({
      baslik: 'Yeni',
      sehir: null,
      calisma_sekli: 'uzaktan',
      aciklama: 'a',
      pozisyon_turu: 'staj',
    });
  });

  it('boş gövde, firma_id/aktif_mi alanı → 422', async () => {
    const firma = await firmaEkle(havuz);
    const id = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const bos = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({})
      .expect(422);
    expect(hataGovdesi(bos).hata.alanlar).toBeDefined();
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ aktif_mi: true })
      .expect(422);
    await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ firma_id: 1 })
      .expect(422);
  });

  it('olmayan → 404; biçim hatası → 400; pasif pozisyon → 409; başlık çakışması → 409', async () => {
    const firma = await firmaEkle(havuz);
    const id = await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'A' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'B' });
    const pasif = await pozisyonEkle(havuz, { firmaId: firma.firmaId, aktif: false });

    await request(app).patch(`${YOL}/999999`).send({ baslik: 'X' }).expect(404);
    await request(app).patch(`${YOL}/abc`).send({ baslik: 'X' }).expect(400);
    const pasifYanit = await request(app)
      .patch(`${YOL}/${String(pasif)}`)
      .send({ baslik: 'X' })
      .expect(409);
    expect(hataGovdesi(pasifYanit).hata.kod).toBe('DURUM_CAKISMASI');
    const cakisma = await request(app)
      .patch(`${YOL}/${String(id)}`)
      .send({ baslik: 'B' })
      .expect(409);
    expect(hataGovdesi(cakisma).hata.kod).toBe('BENZERSIZ_CAKISMA');
  });
});

describe('DELETE /pozisyonlar/:id (pasifleştirme, AC-15.4)', () => {
  async function kurulum() {
    const firma = await firmaEkle(havuz);
    const koordinator = await koordinatorEkle(havuz);
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const digerPozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const ogrenciler = [
      await ogrenciEkle(havuz, { koordinatorId: koordinator }),
      await ogrenciEkle(havuz, { koordinatorId: koordinator }),
      await ogrenciEkle(havuz, { koordinatorId: koordinator }),
      await ogrenciEkle(havuz, { koordinatorId: koordinator }),
    ] as const;
    return { firma, pozisyonId, digerPozisyonId, ogrenciler };
  }

  it('pozisyonu kapatır, beklemedeki başvuruları "Pozisyon kapatıldı" ile reddeder; diğerlerine dokunmaz', async () => {
    const { pozisyonId, digerPozisyonId, ogrenciler } = await kurulum();
    const [o1, o2, o3, o4] = ogrenciler;
    const bekleyen1 = await basvuruEkle(havuz, { ogrenciId: o1, pozisyonId });
    const bekleyen2 = await basvuruEkle(havuz, { ogrenciId: o2, pozisyonId });
    const eskiRet = await basvuruEkle(havuz, { ogrenciId: o3, pozisyonId, durum: 'ret' });
    const geriCekilen = await basvuruEkle(havuz, {
      ogrenciId: o4,
      pozisyonId,
      durum: 'geri_cekildi',
    });
    const baskaPozisyon = await basvuruEkle(havuz, { ogrenciId: o1, pozisyonId: digerPozisyonId });

    const yanit = await request(app)
      .delete(`${YOL}/${String(pozisyonId)}`)
      .expect(200);
    const sonuc = govdeOku<{
      pozisyon: PozisyonYaniti;
      etkilenen: { basvuru_reddedilen: number };
    }>(yanit);
    expect(sonuc.pozisyon.aktif_mi).toBe(false);
    expect(sonuc.etkilenen.basvuru_reddedilen).toBe(2);

    for (const id of [bekleyen1, bekleyen2]) {
      const b = await basvuruDurumu(id);
      expect(b.durum).toBe('ret');
      expect(b.karar_aciklama).toBe('Pozisyon kapatıldı');
      expect(b.karar_tarihi).not.toBeNull();
    }
    expect((await basvuruDurumu(eskiRet)).karar_aciklama).toBe('Test ret gerekçesi');
    expect((await basvuruDurumu(geriCekilen)).durum).toBe('geri_cekildi');
    expect((await basvuruDurumu(baskaPozisyon)).durum).toBe('beklemede');
  });

  it('kabul edilmiş (stajlı) başvuruya dokunmaz', async () => {
    const { pozisyonId, ogrenciler } = await kurulum();
    const { basvuruId } = await stajliBasvuruEkle(havuz, {
      ogrenciId: ogrenciler[0],
      pozisyonId,
    });
    await request(app)
      .delete(`${YOL}/${String(pozisyonId)}`)
      .expect(200);
    expect((await basvuruDurumu(basvuruId)).durum).toBe('kabul');
  });

  it('pasif pozisyon aramada ve detayda görünmez, başvuru kabul etmez (İK-18)', async () => {
    const { pozisyonId, ogrenciler } = await kurulum();
    expect(await aramaIdleri()).toContain(pozisyonId);
    await request(app)
      .delete(`${YOL}/${String(pozisyonId)}`)
      .expect(200);

    expect(await aramaIdleri()).not.toContain(pozisyonId);
    await request(app)
      .get(`${YOL}/${String(pozisyonId)}`)
      .expect(404);
    await expect(basvuruEkle(havuz, { ogrenciId: ogrenciler[0], pozisyonId })).rejects.toThrow(
      /İK-18/,
    );
  });

  it('idempotent: ikinci çağrı 200 ve 0 ret; olmayan → 404; biçim → 400', async () => {
    const { pozisyonId } = await kurulum();
    await request(app)
      .delete(`${YOL}/${String(pozisyonId)}`)
      .expect(200);
    const ikinci = await request(app)
      .delete(`${YOL}/${String(pozisyonId)}`)
      .expect(200);
    expect(
      govdeOku<{ etkilenen: { basvuru_reddedilen: number } }>(ikinci).etkilenen.basvuru_reddedilen,
    ).toBe(0);
    await request(app).delete(`${YOL}/999999`).expect(404);
    await request(app).delete(`${YOL}/abc`).expect(400);
  });

  it('tek transaction: ret adımı başarısız olursa pozisyon da aktif kalır (geri alma)', async () => {
    const { pozisyonId, ogrenciler } = await kurulum();
    const bekleyen = await basvuruEkle(havuz, { ogrenciId: ogrenciler[0], pozisyonId });
    // Ret adımını zorla patlatan geçici tetikleyici (yalnızca bu test veri tabanında).
    await havuz.query(`
      CREATE FUNCTION fn_test_ret_patlat() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'test: ret adımı başarısız'; END; $$`);
    await havuz.query(`
      CREATE TRIGGER trg_test_ret_patlat BEFORE UPDATE OF durum ON basvuru
      FOR EACH ROW WHEN (NEW.durum = 'ret') EXECUTE FUNCTION fn_test_ret_patlat()`);
    try {
      await request(app)
        .delete(`${YOL}/${String(pozisyonId)}`)
        .expect(500);
    } finally {
      await havuz.query('DROP TRIGGER trg_test_ret_patlat ON basvuru');
      await havuz.query('DROP FUNCTION fn_test_ret_patlat()');
    }
    const poz = await havuz.query<{ aktif_mi: boolean }>(
      'SELECT aktif_mi FROM pozisyon WHERE pozisyon_id = $1',
      [pozisyonId],
    );
    expect(poz.rows[0]?.aktif_mi).toBe(true);
    expect((await basvuruDurumu(bekleyen)).durum).toBe('beklemede');
  });

  it('yarış: başvuru commit edilmeden pasifleştirme bekler ve o başvuruyu da reddeder', async () => {
    const { pozisyonId, ogrenciler } = await kurulum();
    const istemci = await havuz.connect();
    try {
      await istemci.query('BEGIN');
      // İK-18 tetikleyicisi pozisyonu FOR SHARE kilitler; pasifleştirme FOR UPDATE ile bekler.
      await istemci.query('INSERT INTO basvuru (ogrenci_id, pozisyon_id) VALUES ($1, $2)', [
        ogrenciler[0],
        pozisyonId,
      ]);
      const bekleyenIstek = request(app)
        .delete(`${YOL}/${String(pozisyonId)}`)
        .then((y) => y);
      await new Promise((coz) => setTimeout(coz, 300));
      await istemci.query('COMMIT');
      const yanit = await bekleyenIstek;
      expect(yanit.status).toBe(200);
      expect(
        govdeOku<{ etkilenen: { basvuru_reddedilen: number } }>(yanit).etkilenen.basvuru_reddedilen,
      ).toBe(1);
    } finally {
      istemci.release();
    }
    const sonuc = await havuz.query<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE pozisyon_id = $1',
      [pozisyonId],
    );
    expect(sonuc.rows.map((r) => r.durum)).toEqual(['ret']);
  });
});

describe('POST /pozisyonlar/:id/yetkinlikler (AC-15.2, AC-15.3)', () => {
  async function kurulum() {
    const firma = await firmaEkle(havuz);
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const kategori = await kategoriEkle(havuz, 'Programlama Dili');
    const python = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Python' });
    return { pozisyonId, python, kategori };
  }

  it('"Python – en az Orta – koordinatör onaylı – zorunlu" eklenir ve detayda görünür', async () => {
    const { pozisyonId, python } = await kurulum();
    const yanit = await request(app)
      .post(`${YOL}/${String(pozisyonId)}/yetkinlikler`)
      .send({ yetkinlik_id: python, min_seviye_id: 2, min_onay_duzeyi_id: 2, onem: 'zorunlu' })
      .expect(201);
    expect(govdeOku<BeklentiYaniti>(yanit)).toEqual({
      yetkinlik_id: python,
      yetkinlik: 'Python',
      kategori: 'Programlama Dili',
      min_seviye_id: 2,
      min_seviye: 'Orta',
      min_onay_duzeyi_id: 2,
      min_onay_duzeyi: 'Koordinatör onaylı',
      onem: 'zorunlu',
    });
    expect(yanit.headers.location).toBe(
      `${YOL}/${String(pozisyonId)}/yetkinlikler/${String(python)}`,
    );

    const detay = await request(app)
      .get(`${YOL}/${String(pozisyonId)}`)
      .expect(200);
    expect(govdeOku<DetayYaniti>(detay).beklentiler).toEqual([govdeOku<BeklentiYaniti>(yanit)]);
  });

  it('onay düzeyi ve önem verilmezse varsayılanlar: Beyan, zorunlu', async () => {
    const { pozisyonId, python } = await kurulum();
    const yanit = await request(app)
      .post(`${YOL}/${String(pozisyonId)}/yetkinlikler`)
      .send({ yetkinlik_id: python, min_seviye_id: 1 })
      .expect(201);
    expect(govdeOku<BeklentiYaniti>(yanit)).toMatchObject({
      min_onay_duzeyi_id: 1,
      onem: 'zorunlu',
    });
  });

  it('aynı yetkinlik ikinci kez → 409 BENZERSIZ_CAKISMA; ilk beklenti değişmez', async () => {
    const { pozisyonId, python } = await kurulum();
    const adres = `${YOL}/${String(pozisyonId)}/yetkinlikler`;
    await request(app).post(adres).send({ yetkinlik_id: python, min_seviye_id: 2 }).expect(201);
    const yanit = await request(app)
      .post(adres)
      .send({ yetkinlik_id: python, min_seviye_id: 3, onem: 'tercih' })
      .expect(409);
    const hata = hataGovdesi(yanit).hata;
    expect(hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hata.alanlar).toEqual({ yetkinlik_id: MESAJ.pozisyon.beklentiVar });
    const detay = await request(app)
      .get(`${YOL}/${String(pozisyonId)}`)
      .expect(200);
    expect(govdeOku<DetayYaniti>(detay).beklentiler).toMatchObject([
      { min_seviye_id: 2, onem: 'zorunlu' },
    ]);
  });

  it('olmayan yetkinlik / seviye / onay düzeyi → 422 ve ilgili alan', async () => {
    const { pozisyonId, python } = await kurulum();
    const adres = `${YOL}/${String(pozisyonId)}/yetkinlikler`;
    const yetkinlik = await request(app)
      .post(adres)
      .send({ yetkinlik_id: 9999, min_seviye_id: 1 })
      .expect(422);
    expect(hataGovdesi(yetkinlik).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(hataGovdesi(yetkinlik).hata.alanlar).toEqual({
      yetkinlik_id: MESAJ.pozisyon.yetkinlikBulunamadi,
    });
    const seviye = await request(app)
      .post(adres)
      .send({ yetkinlik_id: python, min_seviye_id: 4 })
      .expect(422);
    expect(hataGovdesi(seviye).hata.alanlar).toEqual({
      min_seviye_id: MESAJ.pozisyon.seviyeBulunamadi,
    });
    const onay = await request(app)
      .post(adres)
      .send({ yetkinlik_id: python, min_seviye_id: 1, min_onay_duzeyi_id: 4 })
      .expect(422);
    expect(hataGovdesi(onay).hata.alanlar).toEqual({
      min_onay_duzeyi_id: MESAJ.pozisyon.onayDuzeyiBulunamadi,
    });
    const sayim = await havuz.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM pozisyon_yetkinlik',
    );
    expect(sayim.rows[0]?.n).toBe(0);
  });

  it('gövde doğrulaması: eksik alan, geçersiz önem, ondalık kimlik, bilinmeyen alan → 422', async () => {
    const { pozisyonId } = await kurulum();
    const yanit = await request(app)
      .post(`${YOL}/${String(pozisyonId)}/yetkinlikler`)
      .send({ yetkinlik_id: 1.5, onem: 'belki', fazla: 1 })
      .expect(422);
    expect(Object.keys(hataGovdesi(yanit).hata.alanlar).sort()).toEqual(
      ['fazla', 'min_seviye_id', 'onem', 'yetkinlik_id'].sort(),
    );
  });

  it('olmayan pozisyon → 404; pasif pozisyon → 409; biçim hatası → 400', async () => {
    const { python } = await kurulum();
    const firma = await firmaEkle(havuz);
    const pasif = await pozisyonEkle(havuz, { firmaId: firma.firmaId, aktif: false });
    const govde = { yetkinlik_id: python, min_seviye_id: 1 };
    await request(app).post(`${YOL}/999999/yetkinlikler`).send(govde).expect(404);
    await request(app).post(`${YOL}/abc/yetkinlikler`).send(govde).expect(400);
    const yanit = await request(app)
      .post(`${YOL}/${String(pasif)}/yetkinlikler`)
      .send(govde)
      .expect(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
  });
});

describe('PATCH/DELETE /pozisyonlar/:id/yetkinlikler/:yetkinlikId', () => {
  async function kurulum() {
    const firma = await firmaEkle(havuz);
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const kategori = await kategoriEkle(havuz);
    const yetkinlikId = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Docker' });
    const bos = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Git' });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId, yetkinlikId });
    return { pozisyonId, yetkinlikId, bos };
  }

  it('PATCH: verilen alanlar değişir, diğerleri korunur', async () => {
    const { pozisyonId, yetkinlikId } = await kurulum();
    const yanit = await request(app)
      .patch(`${YOL}/${String(pozisyonId)}/yetkinlikler/${String(yetkinlikId)}`)
      .send({ min_seviye_id: 3, onem: 'tercih' })
      .expect(200);
    expect(govdeOku<BeklentiYaniti>(yanit)).toMatchObject({
      yetkinlik: 'Docker',
      min_seviye_id: 3,
      min_seviye: 'İleri',
      min_onay_duzeyi_id: 1,
      onem: 'tercih',
    });
  });

  it('PATCH: olmayan beklenti → 404; geçersiz seviye → 422; boş gövde / yetkinlik_id → 422', async () => {
    const { pozisyonId, yetkinlikId, bos } = await kurulum();
    const adres = (y: number): string => `${YOL}/${String(pozisyonId)}/yetkinlikler/${String(y)}`;
    await request(app).patch(adres(bos)).send({ onem: 'tercih' }).expect(404);
    const seviye = await request(app)
      .patch(adres(yetkinlikId))
      .send({ min_seviye_id: 9 })
      .expect(422);
    expect(hataGovdesi(seviye).hata.alanlar).toEqual({
      min_seviye_id: MESAJ.pozisyon.seviyeBulunamadi,
    });
    await request(app).patch(adres(yetkinlikId)).send({}).expect(422);
    await request(app).patch(adres(yetkinlikId)).send({ yetkinlik_id: bos }).expect(422);
    await request(app)
      .patch(`${YOL}/999999/yetkinlikler/${String(yetkinlikId)}`)
      .send({ onem: 'tercih' })
      .expect(404);
    await request(app)
      .patch(`${YOL}/${String(pozisyonId)}/yetkinlikler/abc`)
      .send({ onem: 'tercih' })
      .expect(400);
  });

  it('DELETE: 204 ile siler, detaydan düşer; ikinci silme 404; pasif pozisyonda 409', async () => {
    const { pozisyonId, yetkinlikId } = await kurulum();
    const adres = `${YOL}/${String(pozisyonId)}/yetkinlikler/${String(yetkinlikId)}`;
    await request(app).delete(adres).expect(204);
    const detay = await request(app)
      .get(`${YOL}/${String(pozisyonId)}`)
      .expect(200);
    expect(govdeOku<DetayYaniti>(detay).beklentiler).toEqual([]);
    await request(app).delete(adres).expect(404);

    const firma = await firmaEkle(havuz);
    const pasif = await pozisyonEkle(havuz, { firmaId: firma.firmaId, aktif: false });
    await request(app)
      .delete(`${YOL}/${String(pasif)}/yetkinlikler/${String(yetkinlikId)}`)
      .expect(409);
  });
});

describe('yöntem denetimi (405)', () => {
  it('tanımsız yöntemler Allow başlığıyla 405 döner', async () => {
    const durumlar: [string, string, string][] = [
      ['put', YOL, 'GET, POST'],
      ['delete', YOL, 'GET, POST'],
      ['post', `${YOL}/1`, 'GET, PATCH, DELETE'],
      ['get', `${YOL}/1/yetkinlikler`, 'POST'],
      ['put', `${YOL}/1/yetkinlikler/1`, 'PATCH, DELETE'],
      ['get', `${YOL}/1/yetkinlikler/1`, 'PATCH, DELETE'],
    ];
    for (const [yontem, yol, izinli] of durumlar) {
      const agent = request(app) as unknown as Record<string, (y: string) => request.Test>;
      const yanit = await agent[yontem]?.(yol);
      expect(yanit?.status, `${yontem} ${yol}`).toBe(405);
      expect(yanit?.headers.allow).toBe(izinli);
    }
  });
});
