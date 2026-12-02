// Yetkinlik ve kategori uç noktaları (sözleşme 4.2; AK-07, AK-08, AK-09). Gerçek PostgreSQL.
import type { Express } from 'express';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import {
  koordinatorOturumu,
  oturumlu,
  type OturumluIstemci,
  type TestOturumu,
} from '../helpers/oturum.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { expectTemizHataYaniti, govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  firmaEkle,
  koordinatorEkle,
  kategoriEkle,
  ogrenciEkle,
  ogrenciYetkinlikEkle,
  onaylanmisTalepEkle,
  pozisyonEkle,
  pozisyonYetkinlikEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';

const YOL = '/api/v1/yetkinlikler';

interface YetkinlikYanit {
  yetkinlik_id: number;
  kategori_id: number;
  kategori_ad: string;
  ad: string;
  aciklama: string | null;
}

interface ListeYaniti {
  veri: YetkinlikYanit[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

let havuz: pg.Pool;
let app: Express;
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

// Arama testleri için sabit bir veri kümesi: joker karakter ve Türkçe harf senaryolarını kapsar.
async function aramaVerisiKur(): Promise<{ kategoriId: number }> {
  const kategoriId = await kategoriEkle(havuz, 'Test Kategorisi');
  for (const ad of [
    'Python',
    'Node_JS',
    'NodeJS',
    'Oran%Hesabı',
    'React',
    'İletişim Becerisi',
    'CI/CD',
    'Ağ Güvenliği',
  ]) {
    await yetkinlikEkle(havuz, { kategoriId, ad });
  }
  return { kategoriId };
}

async function adlar(yol: string): Promise<string[]> {
  const yanit = await koordinator.get(yol);
  return govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad);
}

describe('GET /api/v1/yetkinlik-kategorileri', () => {
  it('kategorileri ad sırasıyla { veri } zarfında döner; sayfalanmaz', async () => {
    await kategoriEkle(havuz, 'Veri Tabanı Test');
    await kategoriEkle(havuz, 'Programlama Dili Test');

    const yanit = await koordinator.get('/api/v1/yetkinlik-kategorileri');

    expect(yanit.status).toBe(200);
    expect(Object.keys(govdeOku<object>(yanit))).toEqual(['veri']);
    expect(govdeOku<{ veri: { ad: string }[] }>(yanit).veri.map((k) => k.ad)).toEqual([
      'Programlama Dili Test',
      'Veri Tabanı Test',
    ]);
  });
});

describe('GET /api/v1/yetkinlikler (liste ve arama)', () => {
  it('varsayılan sayfalama ile ad sırasına göre listeler (ad ASC, yetkinlik_id ASC)', async () => {
    await aramaVerisiKur();

    const yanit = await koordinator.get(YOL);

    expect(yanit.status).toBe(200);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama).toEqual({ limit: 20, offset: 0, toplam: 8 });
    const liste = govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad);
    expect(liste[0]).toBe('Ağ Güvenliği');
    expect(liste).toEqual([...liste].sort((a, b) => a.localeCompare(b, 'tr-TR')));
  });

  it('ara parametresi büyük/küçük harf duyarsız eşleşir', async () => {
    await aramaVerisiKur();

    expect(await adlar(`${YOL}?ara=python`)).toEqual(['Python']);
  });

  it('ara=% düz karakter olarak aranır; joker gibi tüm kayıtları döndürmez (AK-07)', async () => {
    await aramaVerisiKur();

    const yanit = await koordinator.get(`${YOL}?ara=%25`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad)).toEqual(['Oran%Hesabı']);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama.toplam).toBe(1);
  });

  it('ara=_ düz karakter olarak aranır; tek karakter joker değildir (AK-07)', async () => {
    await aramaVerisiKur();

    expect(await adlar(`${YOL}?ara=_`)).toEqual(['Node_JS']);
  });

  it("SQL enjeksiyon denemesi (' OR '1'='1) 200 ile boş sonuç döner, hata üretmez (AK-07)", async () => {
    await aramaVerisiKur();

    const yanit = await koordinator.get(`${YOL}?ara=${encodeURIComponent("' OR '1'='1")}`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<ListeYaniti>(yanit).veri).toEqual([]);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama.toplam).toBe(0);
  });

  it('SQL enjeksiyon denemesi tabloyu değiştirmez (DROP ifadesi metin olarak aranır)', async () => {
    await aramaVerisiKur();

    await koordinator.get(`${YOL}?ara=${encodeURIComponent("'; DROP TABLE yetkinlik; --")}`);

    const sayi = await havuz.query<{ n: number }>('SELECT count(*)::int AS n FROM yetkinlik');
    expect(sayi.rows[0]?.n).toBe(8);
  });

  it('küçük harfli arama (iletişim) büyük İ ile başlayan kaydı bulur', async () => {
    await aramaVerisiKur();

    expect(await adlar(`${YOL}?ara=${encodeURIComponent('iletişim')}`)).toEqual([
      'İletişim Becerisi',
    ]);
  });

  it('eğik çizgi içeren adı (CI/CD) küçük harfle bulur (tr-TR I/ı sorunu yok)', async () => {
    await aramaVerisiKur();

    expect(await adlar(`${YOL}?ara=ci%2Fcd`)).toEqual(['CI/CD']);
  });

  it('kategori_id filtresi yalnızca o kategorinin yetkinliklerini döner', async () => {
    await aramaVerisiKur();
    const diger = await kategoriEkle(havuz, 'Diğer Kategori');
    await yetkinlikEkle(havuz, { kategoriId: diger, ad: 'Docker' });

    const yanit = await koordinator.get(`${YOL}?kategori_id=${String(diger)}`);

    expect(govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad)).toEqual(['Docker']);
  });

  it('eşleşmeyen kategori_id için boş liste döner', async () => {
    await aramaVerisiKur();

    const yanit = await koordinator.get(`${YOL}?kategori_id=32000`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<ListeYaniti>(yanit)).toEqual({
      veri: [],
      sayfalama: { limit: 20, offset: 0, toplam: 0 },
    });
  });

  it('ara ve kategori_id birlikte uygulanır (AND); toplam filtreli sayıdır', async () => {
    const { kategoriId } = await aramaVerisiKur();
    const diger = await kategoriEkle(havuz, 'Başka Kategori');
    await yetkinlikEkle(havuz, { kategoriId: diger, ad: 'Pythonic Test' });

    const yanit = await koordinator.get(
      `${YOL}?ara=python&kategori_id=${String(kategoriId)}&limit=1`,
    );

    expect(govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad)).toEqual(['Python']);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama.toplam).toBe(1);
  });

  it('ara 100 karakteri aşarsa veya yalnızca boşluksa 422 döner', async () => {
    const uzun = await koordinator.get(`${YOL}?ara=${'a'.repeat(101)}`);
    const bos = await koordinator.get(`${YOL}?ara=%20%20%20`);

    expect(uzun.status).toBe(422);
    expect(hataGovdesi(uzun).hata.alanlar).toHaveProperty('ara');
    expect(bos.status).toBe(422);
    expect(hataGovdesi(bos).hata.alanlar).toEqual({ ara: MESAJ.alan.bosOlamaz });
  });

  it('kategori_id 0 için 422 döner', async () => {
    const yanit = await koordinator.get(`${YOL}?kategori_id=0`);

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('kategori_id');
  });
});

describe('GET /api/v1/yetkinlikler/:id', () => {
  it('mevcut yetkinliği YetkinlikDTO olarak döner', async () => {
    const kategoriId = await kategoriEkle(havuz, 'Veri Tabanı Getir');
    const id = await yetkinlikEkle(havuz, { kategoriId, ad: 'PostgreSQL Getir' });

    const yanit = await koordinator.get(`${YOL}/${String(id)}`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<YetkinlikYanit>(yanit)).toEqual({
      yetkinlik_id: id,
      kategori_id: kategoriId,
      kategori_ad: 'Veri Tabanı Getir',
      ad: 'PostgreSQL Getir',
      aciklama: null,
    });
  });

  it('var olmayan yetkinlik için 404 "Yetkinlik bulunamadı" döner', async () => {
    const yanit = await koordinator.get(`${YOL}/999`);

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.kod).toBe('KAYIT_BULUNAMADI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.yetkinlik.bulunamadi);
    expectTemizHataYaniti(yanit);
  });

  it.each(['abc', '0', '-5'])('geçersiz kimlik "%s" için 400 döner', async (kimlik) => {
    const yanit = await koordinator.get(`${YOL}/${kimlik}`);

    expect(yanit.status).toBe(400);
  });

  it('SMALLINT aralığını aşan kimlik (40000) için 404 döner', async () => {
    const yanit = await koordinator.get(`${YOL}/40000`);

    expect(yanit.status).toBe(404);
  });
});

describe('POST /api/v1/yetkinlikler (AK-09)', () => {
  it('geçerli veriyle 201, Location başlığı ve kategori adıyla YetkinlikDTO döner', async () => {
    const kategoriId = await kategoriEkle(havuz, 'Framework Test');

    const yanit = await koordinator.post(YOL).send({ ad: 'Express', kategori_id: kategoriId });

    expect(yanit.status).toBe(201);
    const yetkinlik = govdeOku<YetkinlikYanit>(yanit);
    expect(yetkinlik).toMatchObject({
      ad: 'Express',
      kategori_id: kategoriId,
      kategori_ad: 'Framework Test',
    });
    expect(yanit.headers.location).toBe(`${YOL}/${String(yetkinlik.yetkinlik_id)}`);
  });

  it('ad trim edilir ve aciklama boşsa null kaydedilir', async () => {
    const kategoriId = await kategoriEkle(havuz);

    const yanit = await koordinator
      .post(YOL)
      .send({ ad: '  Redis  ', kategori_id: kategoriId, aciklama: '   ' });

    expect(govdeOku<YetkinlikYanit>(yanit)).toMatchObject({ ad: 'Redis', aciklama: null });
  });

  it('aynı adla ikinci kayıt 409 BENZERSIZ_CAKISMA ile ad alanını işaret eder (AK-09)', async () => {
    const kategoriId = await kategoriEkle(havuz);
    await koordinator.post(YOL).send({ ad: 'Kafka', kategori_id: kategoriId });

    const yanit = await koordinator.post(YOL).send({ ad: 'Kafka', kategori_id: kategoriId });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ad: MESAJ.yetkinlik.zatenMevcut });
    expectTemizHataYaniti(yanit);
  });

  it('büyük/küçük harf farklı aynı ad ayrı kayıt olarak kabul edilir (sözleşme 10.1 madde 2 bilinen sınır)', async () => {
    const kategoriId = await kategoriEkle(havuz);
    await koordinator.post(YOL).send({ ad: 'Kubernetes', kategori_id: kategoriId });

    const yanit = await koordinator.post(YOL).send({ ad: 'kubernetes', kategori_id: kategoriId });

    expect(yanit.status).toBe(201);
  });

  it('kategori_id eksikse 422 kategori_id "Bu alan zorunludur" döner (AK-09)', async () => {
    const yanit = await koordinator.post(YOL).send({ ad: 'Go' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ kategori_id: MESAJ.alan.zorunlu });
  });

  it('var olmayan kategori (aralık içinde) 422 kategori_id "Seçilen kategori bulunamadı" döner', async () => {
    const yanit = await koordinator.post(YOL).send({ ad: 'Go', kategori_id: 32000 });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      kategori_id: MESAJ.yetkinlik.kategoriBulunamadi,
    });
  });

  it('ad 100 karakteri aşarsa 422 döner', async () => {
    const kategoriId = await kategoriEkle(havuz);

    const yanit = await koordinator
      .post(YOL)
      .send({ ad: 'a'.repeat(101), kategori_id: kategoriId });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('ad');
  });

  it('bozuk JSON ile 400 döner', async () => {
    const yanit = await koordinator
      .post(YOL)
      .set('Content-Type', 'application/json')
      .send('{"ad":');

    expect(yanit.status).toBe(400);
  });
});

describe('PATCH /api/v1/yetkinlikler/:id', () => {
  it('adı günceller ve YetkinlikDTO döner', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId, ad: 'Eski Ad' });

    const yanit = await koordinator.patch(`${YOL}/${String(id)}`).send({ ad: 'Yeni Ad' });

    expect(yanit.status).toBe(200);
    expect(govdeOku<YetkinlikYanit>(yanit).ad).toBe('Yeni Ad');
  });

  it('kategori değişikliği kategori_ad alanına yansır', async () => {
    const eski = await kategoriEkle(havuz, 'Eski Kategori');
    const yeni = await kategoriEkle(havuz, 'Yeni Kategori');
    const id = await yetkinlikEkle(havuz, { kategoriId: eski });

    const yanit = await koordinator.patch(`${YOL}/${String(id)}`).send({ kategori_id: yeni });

    expect(govdeOku<YetkinlikYanit>(yanit)).toMatchObject({
      kategori_id: yeni,
      kategori_ad: 'Yeni Kategori',
    });
  });

  it('kullanımdaki yetkinliğin adı değiştirilebilir (kimlik değişmez, 4.2.5)', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId, ad: 'Kullanımda Ad' });
    const koordinatorId = await koordinatorEkle(havuz);
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId: poz, yetkinlikId: id });
    await onaylanmisTalepEkle(havuz, {
      firmaId: firma.firmaId,
      kategoriId,
      koordinatorId,
      yetkinlikId: id,
    });

    const yanit = await koordinator
      .patch(`${YOL}/${String(id)}`)
      .send({ ad: 'Kullanımda Yeni Ad' });

    expect(yanit.status).toBe(200);
    expect(govdeOku<YetkinlikYanit>(yanit).yetkinlik_id).toBe(id);
  });

  it('aciklama null gönderilirse temizlenir', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId });
    await koordinator.patch(`${YOL}/${String(id)}`).send({ aciklama: 'Bir açıklama' });

    const yanit = await koordinator.patch(`${YOL}/${String(id)}`).send({ aciklama: null });

    expect(govdeOku<YetkinlikYanit>(yanit).aciklama).toBeNull();
  });

  it('başka yetkinliğin adıyla çakışırsa 409 ad alanıyla döner', async () => {
    const kategoriId = await kategoriEkle(havuz);
    await yetkinlikEkle(havuz, { kategoriId, ad: 'Mevcut Yetkinlik' });
    const id = await yetkinlikEkle(havuz, { kategoriId, ad: 'Diğer Yetkinlik' });

    const yanit = await koordinator.patch(`${YOL}/${String(id)}`).send({ ad: 'Mevcut Yetkinlik' });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ad: MESAJ.yetkinlik.zatenMevcut });
  });

  it('var olmayan kategori için 422 kategori_id döner', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId });

    const yanit = await koordinator.patch(`${YOL}/${String(id)}`).send({ kategori_id: 32000 });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      kategori_id: MESAJ.yetkinlik.kategoriBulunamadi,
    });
  });

  it('boş gövde 422 _genel hatası döner; ad null ise "Bu alan boş olamaz"', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId });

    const bos = await koordinator.patch(`${YOL}/${String(id)}`).send({});
    const nul = await koordinator.patch(`${YOL}/${String(id)}`).send({ ad: null });

    expect(hataGovdesi(bos).hata.alanlar).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
    expect(hataGovdesi(nul).hata.alanlar).toEqual({ ad: MESAJ.alan.bosOlamaz });
  });

  it('var olmayan yetkinlik için 404 döner; geçersiz kimlik için 400', async () => {
    const bulunamadi = await koordinator.patch(`${YOL}/999`).send({ ad: 'X Yetkinlik' });
    const gecersiz = await koordinator.patch(`${YOL}/abc`).send({ ad: 'X Yetkinlik' });

    expect(bulunamadi.status).toBe(404);
    expect(gecersiz.status).toBe(400);
  });
});

describe('DELETE /api/v1/yetkinlikler/:id (AK-08)', () => {
  it('kullanılmayan yetkinliği 204 gövdesiz siler; sonraki GET 404 döner', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId });

    const yanit = await koordinator.delete(`${YOL}/${String(id)}`);
    const sonra = await koordinator.get(`${YOL}/${String(id)}`);

    expect(yanit.status).toBe(204);
    expect(yanit.text).toBe('');
    expect(sonra.status).toBe(404);
  });

  it('pozisyonda kullanılan yetkinlik silinmez; 409 KULLANIMDA ve pozisyon sayısı mesajda', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId, ad: 'Pozisyonda' });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId: poz, yetkinlikId: id });

    const yanit = await koordinator.delete(`${YOL}/${String(id)}`);

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('KULLANIMDA');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(
      'Bu yetkinlik kullanımda olduğu için silinemez (pozisyon: 1).',
    );
    const hala = await koordinator.get(`${YOL}/${String(id)}`);
    expect(hala.status).toBe(200);
    expectTemizHataYaniti(yanit);
  });

  it('öğrenci kaydında kullanılan yetkinlik için mesaj öğrenci kaydı sayısını gösterir', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId });
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: ogrenci, yetkinlikId: id });

    const yanit = await koordinator.delete(`${YOL}/${String(id)}`);

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.mesaj).toBe(
      'Bu yetkinlik kullanımda olduğu için silinemez (öğrenci kaydı: 1).',
    );
  });

  it('talepte kullanılan yetkinlik için mesaj talep sayısını gösterir', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId });
    const koordinatorId = await koordinatorEkle(havuz);
    const firma = await firmaEkle(havuz);
    await onaylanmisTalepEkle(havuz, {
      firmaId: firma.firmaId,
      kategoriId,
      koordinatorId,
      yetkinlikId: id,
    });

    const yanit = await koordinator.delete(`${YOL}/${String(id)}`);

    expect(hataGovdesi(yanit).hata.mesaj).toBe(
      'Bu yetkinlik kullanımda olduğu için silinemez (talep: 1).',
    );
  });

  it('birden fazla kullanım türünde sayılar hepsi gösterilir; sıfır olanlar gösterilmez', async () => {
    const kategoriId = await kategoriEkle(havuz);
    const id = await yetkinlikEkle(havuz, { kategoriId });
    const koordinatorId = await koordinatorEkle(havuz);
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId: poz, yetkinlikId: id });
    const o1 = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: '20260101' });
    const o2 = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: '20260102' });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: o1, yetkinlikId: id });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: o2, yetkinlikId: id, seviyeId: 2 });

    const yanit = await koordinator.delete(`${YOL}/${String(id)}`);

    expect(hataGovdesi(yanit).hata.mesaj).toBe(
      'Bu yetkinlik kullanımda olduğu için silinemez (pozisyon: 1, öğrenci kaydı: 2).',
    );
  });

  it('var olmayan yetkinlik için 404 döner', async () => {
    const yanit = await koordinator.delete(`${YOL}/999`);

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.yetkinlik.bulunamadi);
  });

  it('geçersiz kimlik için 400 döner', async () => {
    const yanit = await koordinator.delete(`${YOL}/abc`);

    expect(yanit.status).toBe(400);
  });
});
