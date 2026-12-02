// Öğrenci yetkinlik kayıtları ve koordinatör onayı (docs/api/ogrenci-yetkinlik-api.md; EKS-01, EKS-02).
// Gerçek PostgreSQL ve Supertest. Her kabul ölçütü ve hata yolu ayrı testle kanıtlanır.
import type { Express } from 'express';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import {
  koordinatorOturumu,
  ogrenciOturumu,
  oturumlu,
  type OturumluIstemci,
  type TestOturumu,
} from '../helpers/oturum.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  firmaEkle,
  kategoriEkle,
  koordinatorEkle,
  ogrenciEkle,
  ogrenciYetkinlikEkle,
  pozisyonEkle,
  stajliBasvuruEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';

const API = '/api/v1';
const kayitlarYolu = (ogrenci: number | string): string =>
  `${API}/ogrenciler/${String(ogrenci)}/yetkinlikler`;
const tekKayitYolu = (ogrenci: number, id: number | string): string =>
  `${kayitlarYolu(ogrenci)}/${String(id)}`;
const kararYolu = (id: number | string, islem: string): string =>
  `${API}/ogrenci-yetkinlikleri/${String(id)}/${islem}`;
const bekleyenYolu = (koordinator: number | string): string =>
  `${API}/koordinatorler/${String(koordinator)}/bekleyen-onaylar`;

interface KayitYanit {
  ogrenci_yetkinlik_id: number;
  ogrenci_id: number;
  yetkinlik: { yetkinlik_id: number; ad: string; kategori_id: number; kategori_ad: string };
  seviye: { seviye_id: number; ad: string };
  kanit: string | null;
  eklenme_tarihi: string;
  koordinator: { durum: string; karar_tarihi: string | null; aciklama: string | null };
  firma: {
    durum: string;
    karar_veren: { firma_id: number; ad: string } | null;
    karar_tarihi: string | null;
    aciklama: string | null;
  };
}

interface ListeYanit<T> {
  veri: T[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

interface BekleyenYanit extends KayitYanit {
  ogrenci: { ogrenci_id: number; ogrenci_no: string; ad: string; soyad: string };
}

interface SatirDurumu {
  ogrenci_yetkinlik_id: number;
  seviye_id: number;
  koordinator_durum: string;
  koordinator_karar_tarihi: string | null;
  koordinator_aciklama: string | null;
}

let havuz: pg.Pool;
let app: Express;
// ogr: öğrencinin kendi oturumu (kayıt işlemleri), koord: öğrencinin koordinatörü (kararlar, bekleyenler).
// dunyaKur oturumları üretir; veri tabanı her testte temizlendiği için istemciler oturumu çağrı anında okur.
let ogrenciOturum: TestOturumu;
let koordinatorOturum: TestOturumu;
let ogr: OturumluIstemci;
let koord: OturumluIstemci;

beforeAll(() => {
  havuz = createTestPool(8_000);
  app = createTestApp(havuz);
  ogr = oturumlu(app, () => ogrenciOturum);
  koord = oturumlu(app, () => koordinatorOturum);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  // Varsayılan aktörler: fixture'sız testler (olmayan kayıt, biçim hatası) de oturumlu çalışır; dunyaKur ezer.
  const varsayilanKoordinator = await koordinatorEkle(havuz);
  koordinatorOturum = await koordinatorOturumu(havuz, varsayilanKoordinator);
  ogrenciOturum = await ogrenciOturumu(
    havuz,
    await ogrenciEkle(havuz, { koordinatorId: varsayilanKoordinator }),
  );
});

afterAll(async () => {
  await havuz.end();
});

interface Dunya {
  koordinatorId: number;
  ogrenciId: number;
  kategoriId: number;
  yetkinlikler: number[];
}

// Bir koordinatör, ona bağlı bir öğrenci ve 8 yetkinlik. Yetkinlik sayısı, aynı öğrenciye
// (öğrenci, yetkinlik, seviye) tekrarı olmadan çok kayıt eklemeye yeter.
async function dunyaKur(): Promise<Dunya> {
  const koordinatorId = await koordinatorEkle(havuz);
  const ogrenciId = await ogrenciEkle(havuz, { koordinatorId });
  const kategoriId = await kategoriEkle(havuz, 'Programlama');
  const yetkinlikler: number[] = [];
  for (let i = 1; i <= 8; i++) {
    yetkinlikler.push(await yetkinlikEkle(havuz, { kategoriId, ad: `Yetkinlik ${String(i)}` }));
  }
  ogrenciOturum = await ogrenciOturumu(havuz, ogrenciId);
  koordinatorOturum = await koordinatorOturumu(havuz, koordinatorId);
  return { koordinatorId, ogrenciId, kategoriId, yetkinlikler };
}

async function durumlar(ogrenciId: number): Promise<SatirDurumu[]> {
  const sonuc = await havuz.query<SatirDurumu>(
    `SELECT ogrenci_yetkinlik_id, seviye_id, koordinator_durum,
            koordinator_karar_tarihi, koordinator_aciklama
       FROM ogrenci_yetkinlik
      WHERE ogrenci_id = $1
      ORDER BY ogrenci_yetkinlik_id`,
    [ogrenciId],
  );
  return sonuc.rows;
}

// Fixture kayıt kimliği döndürmez; son eklenen kaydın kimliği okunur.
async function kayitEkleVeIdAl(
  d: Dunya,
  indeks: number,
  durum: 'beyan' | 'bekliyor' | 'onaylandi' | 'reddedildi',
  seviyeId = 1,
): Promise<number> {
  await ogrenciYetkinlikEkle(havuz, {
    ogrenciId: d.ogrenciId,
    yetkinlikId: d.yetkinlikler[indeks] ?? 0,
    seviyeId,
    koordinatorDurum: durum,
  });
  const sonuc = await havuz.query<{ id: number }>(
    'SELECT max(ogrenci_yetkinlik_id)::int AS id FROM ogrenci_yetkinlik',
  );
  return sonuc.rows[0]?.id ?? 0;
}

// ---------------------------------------------------------------------------------------------
// EKS-01
// ---------------------------------------------------------------------------------------------

describe('GET /seviyeler (AC-04.2)', () => {
  it('seviye tanımlarını seviye_id sırasıyla döner', async () => {
    const yanit = await ogr.get(`${API}/seviyeler`).expect(200);
    const govde = govdeOku<{ veri: { seviye_id: number; ad: string; tanim: string }[] }>(yanit);
    expect(govde.veri.map((s) => s.ad)).toEqual(['Başlangıç', 'Orta', 'İleri']);
    expect(govde.veri.every((s) => s.tanim.length > 0)).toBe(true);
  });

  it('POST 405 ve Allow: GET', async () => {
    const yanit = await ogr.post(`${API}/seviyeler`).send({}).expect(405);
    expect(yanit.headers.allow).toBe('GET');
  });
});

describe('POST /ogrenciler/:ogrenciId/yetkinlikler (AC-04.1, 04.3, 04.4, İK-04)', () => {
  it('kaydı beyan durumuyla ekler; 201, Location ve DTO döner; liste kaydı gösterir (AC-04.1)', async () => {
    const d = await dunyaKur();

    const yanit = await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .send({
        yetkinlik_id: d.yetkinlikler[0],
        seviye_id: 2,
        kanit: '  https://github.com/ornek/proje  ',
      })
      .expect(201);

    const kayit = govdeOku<KayitYanit>(yanit);
    expect(kayit.koordinator).toEqual({ durum: 'beyan', karar_tarihi: null, aciklama: null });
    expect(kayit.firma).toEqual({
      durum: 'yok',
      karar_veren: null,
      karar_tarihi: null,
      aciklama: null,
    });
    expect(kayit.seviye).toEqual({ seviye_id: 2, ad: 'Orta' });
    expect(kayit.yetkinlik.ad).toBe('Yetkinlik 1');
    expect(kayit.yetkinlik.kategori_ad).toBe('Programlama');
    // Metin alanı trim edilir (crud-api 4.0.1).
    expect(kayit.kanit).toBe('https://github.com/ornek/proje');
    expect(yanit.headers.location).toBe(tekKayitYolu(d.ogrenciId, kayit.ogrenci_yetkinlik_id));

    const liste = govdeOku<ListeYanit<KayitYanit>>(
      await ogr.get(kayitlarYolu(d.ogrenciId)).expect(200),
    );
    expect(liste.veri.map((k) => k.ogrenci_yetkinlik_id)).toEqual([kayit.ogrenci_yetkinlik_id]);
  });

  it('kanıt boş bırakılabilir (AC-04.4); boş metin null kaydedilir', async () => {
    const d = await dunyaKur();

    const kanitsiz = govdeOku<KayitYanit>(
      await ogr
        .post(kayitlarYolu(d.ogrenciId))
        .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: 1 })
        .expect(201),
    );
    const bos = govdeOku<KayitYanit>(
      await ogr
        .post(kayitlarYolu(d.ogrenciId))
        .send({ yetkinlik_id: d.yetkinlikler[1], seviye_id: 1, kanit: '   ' })
        .expect(201),
    );

    expect(kanitsiz.kanit).toBeNull();
    expect(bos.kanit).toBeNull();
  });

  it('serbest metin yetkinlik reddedilir (AC-04.3)', async () => {
    const d = await dunyaKur();

    const yanit = await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .send({ yetkinlik_id: 'Rust', seviye_id: 1 })
      .expect(422);

    expect(hataGovdesi(yanit).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(hataGovdesi(yanit).hata.alanlar.yetkinlik_id).toBe(MESAJ.alan.tamSayi);
    expect(await durumlar(d.ogrenciId)).toHaveLength(0);
  });

  it('havuzda olmayan yetkinlik 422 yetkinlik_id; kayıt oluşmaz', async () => {
    const d = await dunyaKur();

    const yanit = await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .send({ yetkinlik_id: 32000, seviye_id: 1 })
      .expect(422);

    expect(hataGovdesi(yanit).hata.alanlar.yetkinlik_id).toBe(
      MESAJ.ogrenciYetkinlik.yetkinlikBulunamadi,
    );
    expect(await durumlar(d.ogrenciId)).toHaveLength(0);
  });

  it.each([
    ['seviye 0', { seviye_id: 0 }, 'seviye_id'],
    ['seviye 4', { seviye_id: 4 }, 'seviye_id'],
    ['seviye metin', { seviye_id: 'orta' }, 'seviye_id'],
    ['yetkinlik eksik', { yetkinlik_id: undefined }, 'yetkinlik_id'],
    ['yetkinlik null', { yetkinlik_id: null }, 'yetkinlik_id'],
    ['kanıt çok uzun', { kanit: 'x'.repeat(1001) }, 'kanit'],
    ['durum alanı gönderimi', { koordinator_durum: 'onaylandi' }, 'koordinator_durum'],
    ['firma durumu gönderimi', { firma_durum: 'onaylandi' }, 'firma_durum'],
    ['ogrenci_id gönderimi', { ogrenci_id: 99 }, 'ogrenci_id'],
  ])('geçersiz gövde (%s) 422 ve ilgili alan', async (_ad, degisiklik, alan) => {
    const d = await dunyaKur();
    const govde = { yetkinlik_id: d.yetkinlikler[0], seviye_id: 1, ...degisiklik };

    const yanit = await ogr.post(kayitlarYolu(d.ogrenciId)).send(govde).expect(422);

    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty(alan);
    expect(await durumlar(d.ogrenciId)).toHaveLength(0);
  });

  it('seviye yükseltmesi eklenir; düşük veya eşit seviye İK-04 ile 422 seviye_id', async () => {
    const d = await dunyaKur();
    await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: 2 })
      .expect(201);

    for (const seviye of [1, 2]) {
      const yanit = await ogr
        .post(kayitlarYolu(d.ogrenciId))
        .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: seviye })
        .expect(422);
      expect(hataGovdesi(yanit).hata.kod).toBe('IS_KURALI_IHLALI');
      expect(hataGovdesi(yanit).hata.alanlar.seviye_id).toBe(MESAJ.ik.IK04);
    }
    await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: 3 })
      .expect(201);
    expect(await durumlar(d.ogrenciId)).toHaveLength(2);
  });

  it('reddedilmiş kayıtla aynı seviye 409 BENZERSIZ_CAKISMA; silinince yeniden eklenebilir (İK-46)', async () => {
    const d = await dunyaKur();
    const retId = await kayitEkleVeIdAl(d, 0, 'reddedildi', 1);

    const yanit = await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: 1 })
      .expect(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hataGovdesi(yanit).hata.alanlar.seviye_id).toBe(MESAJ.ogrenciYetkinlik.zatenVar);

    await ogr.delete(tekKayitYolu(d.ogrenciId, retId)).expect(204);
    const yeni = govdeOku<KayitYanit>(
      await ogr
        .post(kayitlarYolu(d.ogrenciId))
        .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: 1 })
        .expect(201),
    );
    // Yeni kayıt beyan olarak başlar (AC-29.3).
    expect(yeni.koordinator.durum).toBe('beyan');
  });

  it('olmayan öğrenci 404; bozuk kimlik 400; aralık dışı kimlik 404', async () => {
    const d = await dunyaKur();
    const govde = { yetkinlik_id: d.yetkinlikler[0], seviye_id: 1 };

    const yok = await ogr.post(kayitlarYolu(999999)).send(govde).expect(404);
    expect(hataGovdesi(yok).hata.mesaj).toBe(MESAJ.ogrenci.bulunamadi);
    await ogr.post(kayitlarYolu('abc')).send(govde).expect(400);
    await ogr.post(kayitlarYolu('0')).send(govde).expect(400);
    await ogr.post(kayitlarYolu('2147483648')).send(govde).expect(404);
  });

  it('JSON olmayan gövde 400', async () => {
    const d = await dunyaKur();
    const yanit = await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .set('Content-Type', 'text/plain')
      .send('merhaba')
      .expect(400);
    expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
  });

  it('eşzamanlı aynı yetkinlik ekleri: yalnızca biri geçer, diğeri İK-04 ile 422 (öğrenci kilidi)', async () => {
    const d = await dunyaKur();
    const govde = { yetkinlik_id: d.yetkinlikler[0], seviye_id: 2 };

    const yanitlar = await Promise.all(
      [1, 2, 3, 4].map(() => ogr.post(kayitlarYolu(d.ogrenciId)).send(govde)),
    );

    expect(yanitlar.filter((y) => y.status === 201)).toHaveLength(1);
    expect(yanitlar.filter((y) => y.status === 422)).toHaveLength(3);
    expect(await durumlar(d.ogrenciId)).toHaveLength(1);
  });
});

describe('GET /ogrenciler/:ogrenciId/yetkinlikler (liste, FR-32)', () => {
  it('yeni eklenen önce gelir; sayfalama ve koordinator_durum filtresi çalışır', async () => {
    const d = await dunyaKur();
    await kayitEkleVeIdAl(d, 0, 'beyan');
    await kayitEkleVeIdAl(d, 1, 'bekliyor');
    const sonId = await kayitEkleVeIdAl(d, 2, 'onaylandi');

    const tum = govdeOku<ListeYanit<KayitYanit>>(
      await ogr.get(kayitlarYolu(d.ogrenciId)).expect(200),
    );
    expect(tum.sayfalama).toEqual({ limit: 20, offset: 0, toplam: 3 });
    expect(tum.veri[0]?.ogrenci_yetkinlik_id).toBe(sonId);

    const sayfa = govdeOku<ListeYanit<KayitYanit>>(
      await ogr.get(`${kayitlarYolu(d.ogrenciId)}?limit=1&offset=1`).expect(200),
    );
    expect(sayfa.veri).toHaveLength(1);
    expect(sayfa.sayfalama).toEqual({ limit: 1, offset: 1, toplam: 3 });

    const bekleyen = govdeOku<ListeYanit<KayitYanit>>(
      await ogr.get(`${kayitlarYolu(d.ogrenciId)}?koordinator_durum=bekliyor`).expect(200),
    );
    expect(bekleyen.sayfalama.toplam).toBe(1);
    expect(bekleyen.veri[0]?.koordinator.durum).toBe('bekliyor');
  });

  it('başka öğrencinin kaydı listede görünmez', async () => {
    const d = await dunyaKur();
    const baskaOgrenci = await ogrenciEkle(havuz, { koordinatorId: d.koordinatorId });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: baskaOgrenci,
      yetkinlikId: d.yetkinlikler[0] ?? 0,
    });

    const liste = govdeOku<ListeYanit<KayitYanit>>(
      await ogr.get(kayitlarYolu(d.ogrenciId)).expect(200),
    );
    expect(liste.veri).toEqual([]);
  });

  it('firma kararı varsa karar veren firma adı ve ret gerekçesi görünür (AC-29.1, 29.2)', async () => {
    const d = await dunyaKur();
    const firma = await firmaEkle(havuz, { ad: 'Karar Firması A.Ş.' });
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Stajyer' });
    await stajliBasvuruEkle(havuz, {
      ogrenciId: d.ogrenciId,
      pozisyonId,
      stajDurumu: 'devam_ediyor',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: d.ogrenciId,
      yetkinlikId: d.yetkinlikler[0] ?? 0,
      koordinatorDurum: 'onaylandi',
      firmaDurum: 'reddedildi',
      onaylayanFirmaId: firma.firmaId,
    });

    const liste = govdeOku<ListeYanit<KayitYanit>>(
      await ogr.get(kayitlarYolu(d.ogrenciId)).expect(200),
    );

    expect(liste.veri[0]?.firma.durum).toBe('reddedildi');
    expect(liste.veri[0]?.firma.karar_veren).toEqual({
      firma_id: firma.firmaId,
      ad: 'Karar Firması A.Ş.',
    });
    expect(liste.veri[0]?.firma.aciklama).toBe('Test ret gerekçesi');
    expect(liste.veri[0]?.koordinator.durum).toBe('onaylandi');
  });

  it('geçersiz filtre 422; olmayan öğrenci 404; POST/GET dışı metot 405', async () => {
    const d = await dunyaKur();
    await ogr.get(`${kayitlarYolu(d.ogrenciId)}?koordinator_durum=yok`).expect(422);
    await ogr.get(`${kayitlarYolu(d.ogrenciId)}?limit=0`).expect(422);
    await ogr.get(kayitlarYolu(999999)).expect(404);
    const yanit = await ogr.put(kayitlarYolu(d.ogrenciId)).send({}).expect(405);
    expect(yanit.headers.allow).toBe('GET, POST');
  });
});

describe('GET /ogrenciler/:ogrenciId/yetkinlikler/:id', () => {
  it('kaydı döner; başka öğrencinin yolundan 404 (kaynak varlığı sızmaz)', async () => {
    const d = await dunyaKur();
    const baskaOgrenci = await ogrenciEkle(havuz, { koordinatorId: d.koordinatorId });
    const id = await kayitEkleVeIdAl(d, 0, 'beyan');

    const kayit = govdeOku<KayitYanit>(await ogr.get(tekKayitYolu(d.ogrenciId, id)).expect(200));
    expect(kayit.ogrenci_yetkinlik_id).toBe(id);

    // Koordinatör kapsamındaki başka öğrencinin yolundan kayıt aranırsa kaynak varlığı sızmaz.
    const yanit = await koord.get(tekKayitYolu(baskaOgrenci, id)).expect(404);
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.ogrenciYetkinlik.bulunamadi);
    // Öğrenci başkasının yoluna hiç giremez: kapsam dışı öğrenci = olmayan öğrenci.
    const baskasi = await ogr.get(tekKayitYolu(baskaOgrenci, id)).expect(404);
    expect(hataGovdesi(baskasi).hata.mesaj).toBe(MESAJ.ogrenci.bulunamadi);
    await ogr.get(tekKayitYolu(d.ogrenciId, 999999)).expect(404);
    await ogr.get(tekKayitYolu(d.ogrenciId, 'abc')).expect(400);
  });
});

describe('DELETE /ogrenciler/:ogrenciId/yetkinlikler/:id (FR-08, AC-06.x, İK-06)', () => {
  it.each(['beyan', 'bekliyor', 'reddedildi'] as const)(
    '%s durumundaki kayıt silinir (AC-06.1)',
    async (durum) => {
      const d = await dunyaKur();
      const id = await kayitEkleVeIdAl(d, 0, durum);

      await ogr.delete(tekKayitYolu(d.ogrenciId, id)).expect(204);

      expect(await durumlar(d.ogrenciId)).toHaveLength(0);
    },
  );

  it('koordinatör onaylı kayıt silinemez: 409 KULLANIMDA, kayıt durur (AC-06.2)', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'onaylandi');

    const yanit = await ogr.delete(tekKayitYolu(d.ogrenciId, id)).expect(409);

    expect(hataGovdesi(yanit).hata.kod).toBe('KULLANIMDA');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.ik.IK06);
    expect(await durumlar(d.ogrenciId)).toHaveLength(1);
  });

  it('firma onaylı kayıt silinemez (AC-06.2)', async () => {
    const d = await dunyaKur();
    const firma = await firmaEkle(havuz);
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await stajliBasvuruEkle(havuz, {
      ogrenciId: d.ogrenciId,
      pozisyonId,
      stajDurumu: 'devam_ediyor',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: d.ogrenciId,
      yetkinlikId: d.yetkinlikler[0] ?? 0,
      koordinatorDurum: 'bekliyor',
      firmaDurum: 'onaylandi',
      onaylayanFirmaId: firma.firmaId,
    });
    const id = (await durumlar(d.ogrenciId))[0]?.ogrenci_yetkinlik_id ?? 0;

    await ogr.delete(tekKayitYolu(d.ogrenciId, id)).expect(409);

    expect(await durumlar(d.ogrenciId)).toHaveLength(1);
  });

  it('firmanın reddettiği koordinatör onaylı kayıt silinir ve aynı seviye yeniden eklenir (AC-06.3)', async () => {
    const d = await dunyaKur();
    const firma = await firmaEkle(havuz);
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await stajliBasvuruEkle(havuz, {
      ogrenciId: d.ogrenciId,
      pozisyonId,
      stajDurumu: 'devam_ediyor',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: d.ogrenciId,
      yetkinlikId: d.yetkinlikler[0] ?? 0,
      koordinatorDurum: 'onaylandi',
      firmaDurum: 'reddedildi',
      onaylayanFirmaId: firma.firmaId,
    });
    const id = (await durumlar(d.ogrenciId))[0]?.ogrenci_yetkinlik_id ?? 0;

    await ogr.delete(tekKayitYolu(d.ogrenciId, id)).expect(204);
    await ogr
      .post(kayitlarYolu(d.ogrenciId))
      .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: 1 })
      .expect(201);
  });

  it('başka öğrencinin kaydı bu yoldan silinemez: 404 ve kayıt durur', async () => {
    const d = await dunyaKur();
    const baskaOgrenci = await ogrenciEkle(havuz, { koordinatorId: d.koordinatorId });
    const id = await kayitEkleVeIdAl(d, 0, 'beyan');

    await ogr.delete(tekKayitYolu(baskaOgrenci, id)).expect(404);

    expect(await durumlar(d.ogrenciId)).toHaveLength(1);
  });

  it('olmayan kayıt 404; olmayan öğrenci 404; bozuk kimlik 400; PATCH 405 (İK-05: düzenleme yok)', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'beyan');
    await ogr.delete(tekKayitYolu(d.ogrenciId, 999999)).expect(404);
    await ogr.delete(tekKayitYolu(999999, id)).expect(404);
    await ogr.delete(tekKayitYolu(d.ogrenciId, 'abc')).expect(400);
    const yanit = await ogr.patch(tekKayitYolu(d.ogrenciId, id)).send({ seviye_id: 3 }).expect(405);
    expect(yanit.headers.allow).toBe('GET, DELETE');
  });

  it('geri alınmış eski onaylı kayıt silinebilir (AC-37.2, İK-38)', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'onaylandi');
    await ogr.delete(tekKayitYolu(d.ogrenciId, id)).expect(409);

    await koord.post(kararYolu(id, 'geri-al')).send({}).expect(200);
    await ogr.delete(tekKayitYolu(d.ogrenciId, id)).expect(204);

    expect(await durumlar(d.ogrenciId)).toHaveLength(0);
  });
});

describe('POST /ogrenciler/:ogrenciId/yetkinlikler/onaya-gonder (FR-09, AC-07.x)', () => {
  it('3 beyan kaydı tek istekle bekliyor olur (AC-07.1)', async () => {
    const d = await dunyaKur();
    for (const i of [0, 1, 2]) await kayitEkleVeIdAl(d, i, 'beyan');

    const yanit = await ogr
      .post(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`)
      .send({})
      .expect(200);

    expect(govdeOku<{ gonderilen_sayisi: number }>(yanit)).toEqual({ gonderilen_sayisi: 3 });
    expect((await durumlar(d.ogrenciId)).map((s) => s.koordinator_durum)).toEqual([
      'bekliyor',
      'bekliyor',
      'bekliyor',
    ]);
  });

  it('gövdesiz istek de kabul edilir', async () => {
    const d = await dunyaKur();
    await kayitEkleVeIdAl(d, 0, 'beyan');
    const yanit = await ogr.post(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`).expect(200);
    expect(govdeOku<{ gonderilen_sayisi: number }>(yanit).gonderilen_sayisi).toBe(1);
  });

  it('onaylandi, reddedildi ve bekliyor kayıtlar değişmez (AC-07.2); karar alanları korunur', async () => {
    const d = await dunyaKur();
    await kayitEkleVeIdAl(d, 0, 'beyan');
    await kayitEkleVeIdAl(d, 1, 'bekliyor');
    await kayitEkleVeIdAl(d, 2, 'onaylandi');
    await kayitEkleVeIdAl(d, 3, 'reddedildi');
    const once = await durumlar(d.ogrenciId);

    const yanit = await ogr
      .post(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`)
      .send({})
      .expect(200);

    expect(govdeOku<{ gonderilen_sayisi: number }>(yanit).gonderilen_sayisi).toBe(1);
    const sonra = await durumlar(d.ogrenciId);
    expect(sonra.map((s) => s.koordinator_durum)).toEqual([
      'bekliyor',
      'bekliyor',
      'onaylandi',
      'reddedildi',
    ]);
    // Beyan olmayan üç satır birebir aynı (tarih ve gerekçe dahil).
    expect(sonra.slice(1)).toEqual(once.slice(1));
  });

  it('gönderilecek kayıt yoksa bilgi mesajı döner; hata değildir (AC-07.3)', async () => {
    const d = await dunyaKur();
    await kayitEkleVeIdAl(d, 0, 'onaylandi');

    const yanit = await ogr
      .post(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`)
      .send({})
      .expect(200);

    expect(govdeOku<unknown>(yanit)).toEqual({
      gonderilen_sayisi: 0,
      bilgi: { kod: 'GONDERILECEK_KAYIT_YOK', mesaj: 'Onaya gönderilecek yeni kayıt yok' },
    });
  });

  it('yalnızca o öğrencinin kayıtları gönderilir; başkasının beyan kaydı değişmez', async () => {
    const d = await dunyaKur();
    const baskaOgrenci = await ogrenciEkle(havuz, { koordinatorId: d.koordinatorId });
    await kayitEkleVeIdAl(d, 0, 'beyan');
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: baskaOgrenci,
      yetkinlikId: d.yetkinlikler[0] ?? 0,
    });

    await ogr
      .post(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`)
      .send({})
      .expect(200);

    expect((await durumlar(baskaOgrenci))[0]?.koordinator_durum).toBe('beyan');
  });

  it('gönderilen kayıtlar yalnızca öğrencinin koordinatörünün bekleyen listesinde görünür (AC-07.4)', async () => {
    const d = await dunyaKur();
    const digerKoordinator = await koordinatorEkle(havuz);
    await kayitEkleVeIdAl(d, 0, 'beyan');
    await kayitEkleVeIdAl(d, 1, 'beyan');

    const oncesi = govdeOku<ListeYanit<BekleyenYanit>>(
      await koord.get(bekleyenYolu(d.koordinatorId)).expect(200),
    );
    expect(oncesi.veri).toEqual([]);

    await ogr
      .post(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`)
      .send({})
      .expect(200);

    const sonrasi = govdeOku<ListeYanit<BekleyenYanit>>(
      await koord.get(bekleyenYolu(d.koordinatorId)).expect(200),
    );
    expect(sonrasi.sayfalama.toplam).toBe(2);
    expect(sonrasi.veri.every((k) => k.koordinator.durum === 'bekliyor')).toBe(true);
    expect(sonrasi.veri[0]?.ogrenci.ogrenci_id).toBe(d.ogrenciId);
    expect(sonrasi.veri[0]).not.toHaveProperty('ogrenci.eposta');

    // Başka koordinatörün kuyruğu yol kimliğiyle okunamaz (404); o koordinatör kendi kuyruğunda boş görür.
    const yabanci = await koord.get(bekleyenYolu(digerKoordinator)).expect(404);
    expect(hataGovdesi(yabanci).hata.mesaj).toBe(MESAJ.koordinator.bulunamadi);
    koordinatorOturum = await koordinatorOturumu(havuz, digerKoordinator);
    const baskasi = govdeOku<ListeYanit<BekleyenYanit>>(
      await koord.get(bekleyenYolu(digerKoordinator)).expect(200),
    );
    expect(baskasi.veri).toEqual([]);
  });

  it('olmayan öğrenci 404; gövdede alan varsa 422; GET 405 (sabit yol :id yoluna düşmez)', async () => {
    const d = await dunyaKur();
    await ogr
      .post(`${kayitlarYolu(999999)}/onaya-gonder`)
      .send({})
      .expect(404);
    await ogr
      .post(`${kayitlarYolu('abc')}/onaya-gonder`)
      .send({})
      .expect(400);
    const govdeli = await ogr
      .post(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`)
      .send({ koordinator_durum: 'onaylandi' })
      .expect(422);
    expect(hataGovdesi(govdeli).hata.alanlar.koordinator_durum).toBe(MESAJ.alan.kabulEdilmez);
    const yanit = await ogr.get(`${kayitlarYolu(d.ogrenciId)}/onaya-gonder`).expect(405);
    expect(yanit.headers.allow).toBe('POST');
  });
});

describe('GET /koordinatorler/:koordinatorId/bekleyen-onaylar', () => {
  it('en eski önce sıralar, sayfalar ve ogrenci_id ile süzer; yalnızca bekliyor görünür', async () => {
    const d = await dunyaKur();
    const ikinciOgrenci = await ogrenciEkle(havuz, { koordinatorId: d.koordinatorId });
    const ilk = await kayitEkleVeIdAl(d, 0, 'bekliyor');
    await kayitEkleVeIdAl(d, 1, 'beyan');
    await kayitEkleVeIdAl(d, 2, 'onaylandi');
    const ikinci = await kayitEkleVeIdAl(d, 3, 'bekliyor');
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: ikinciOgrenci,
      yetkinlikId: d.yetkinlikler[0] ?? 0,
      koordinatorDurum: 'bekliyor',
    });

    const tum = govdeOku<ListeYanit<BekleyenYanit>>(
      await koord.get(bekleyenYolu(d.koordinatorId)).expect(200),
    );
    expect(tum.sayfalama.toplam).toBe(3);
    expect(tum.veri.slice(0, 2).map((k) => k.ogrenci_yetkinlik_id)).toEqual([ilk, ikinci]);

    const sayfa = govdeOku<ListeYanit<BekleyenYanit>>(
      await koord.get(`${bekleyenYolu(d.koordinatorId)}?limit=1&offset=2`).expect(200),
    );
    expect(sayfa.veri).toHaveLength(1);
    expect(sayfa.sayfalama.toplam).toBe(3);

    const suzulmus = govdeOku<ListeYanit<BekleyenYanit>>(
      await koord
        .get(`${bekleyenYolu(d.koordinatorId)}?ogrenci_id=${String(ikinciOgrenci)}`)
        .expect(200),
    );
    expect(suzulmus.sayfalama.toplam).toBe(1);
    expect(suzulmus.veri[0]?.ogrenci.ogrenci_id).toBe(ikinciOgrenci);
  });

  it('olmayan koordinatör 404; bozuk kimlik 400; aralık dışı 404; geçersiz filtre 422; POST 405', async () => {
    const yok = await koord.get(bekleyenYolu(999)).expect(404);
    expect(hataGovdesi(yok).hata.mesaj).toBe(MESAJ.koordinator.bulunamadi);
    await koord.get(bekleyenYolu('abc')).expect(400);
    await koord.get(bekleyenYolu(40000)).expect(404);
    const d = await dunyaKur();
    await koord.get(`${bekleyenYolu(d.koordinatorId)}?ogrenci_id=abc`).expect(422);
    const yanit = await koord.post(bekleyenYolu(d.koordinatorId)).send({}).expect(405);
    expect(yanit.headers.allow).toBe('GET');
  });
});

// ---------------------------------------------------------------------------------------------
// EKS-02
// ---------------------------------------------------------------------------------------------

describe('POST /ogrenci-yetkinlikleri/:id/onayla (FR-11, AC-09.1, 09.5)', () => {
  it('bekleyen kaydı onaylar ve karar tarihini yazar (AC-09.1)', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'bekliyor', 2);

    const yanit = await koord.post(kararYolu(id, 'onayla')).send({}).expect(200);

    const kayit = govdeOku<KayitYanit>(yanit);
    expect(kayit.koordinator.durum).toBe('onaylandi');
    expect(kayit.koordinator.karar_tarihi).not.toBeNull();
    expect(kayit.koordinator.aciklama).toBeNull();
    const satir = (await durumlar(d.ogrenciId))[0];
    expect(satir?.koordinator_durum).toBe('onaylandi');
    expect(satir?.koordinator_karar_tarihi).not.toBeNull();
  });

  it('seviye onay işleminde değiştirilemez: seviye_id gönderimi 422, seviye aynı kalır (AC-09.5)', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'bekliyor', 1);

    for (const yol of ['onayla', 'reddet', 'geri-al']) {
      const yanit = await koord
        .post(kararYolu(id, yol))
        .send({ seviye_id: 3, aciklama: 'gerekçe' })
        .expect(422);
      expect(hataGovdesi(yanit).hata.alanlar.seviye_id).toBe(MESAJ.alan.kabulEdilmez);
    }

    const satir = (await durumlar(d.ogrenciId))[0];
    expect(satir?.seviye_id).toBe(1);
    expect(satir?.koordinator_durum).toBe('bekliyor');
  });

  it('onay yalnızca koordinatör alanlarını yazar; firma alanları ve seviye aynı kalır', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'bekliyor', 3);

    await koord.post(kararYolu(id, 'onayla')).send({}).expect(200);

    const sonuc = await havuz.query<{ seviye_id: number; firma_durum: string }>(
      'SELECT seviye_id, firma_durum FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
      [id],
    );
    expect(sonuc.rows[0]).toEqual({ seviye_id: 3, firma_durum: 'yok' });
  });

  it.each(['beyan', 'onaylandi', 'reddedildi'] as const)(
    '%s durumundaki kayıt onaylanamaz: 409 DURUM_CAKISMASI',
    async (durum) => {
      const d = await dunyaKur();
      const id = await kayitEkleVeIdAl(d, 0, durum);
      const once = await durumlar(d.ogrenciId);

      const yanit = await koord.post(kararYolu(id, 'onayla')).send({}).expect(409);

      expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
      expect(hataGovdesi(yanit).hata.mesaj).toContain(durum);
      expect(await durumlar(d.ogrenciId)).toEqual(once);
    },
  );

  it('olmayan kayıt 404; bozuk kimlik 400; GET 405', async () => {
    await koord.post(kararYolu(999999, 'onayla')).send({}).expect(404);
    await koord.post(kararYolu('abc', 'onayla')).send({}).expect(400);
    const yanit = await koord.get(kararYolu(1, 'onayla')).expect(405);
    expect(yanit.headers.allow).toBe('POST');
  });

  it('eşzamanlı çift onay: biri 200, diğeri 409 (kayıt kilidi)', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'bekliyor');

    const yanitlar = await Promise.all(
      [1, 2, 3].map(() => koord.post(kararYolu(id, 'onayla')).send({})),
    );

    expect(yanitlar.filter((y) => y.status === 200)).toHaveLength(1);
    expect(yanitlar.filter((y) => y.status === 409)).toHaveLength(2);
  });
});

describe('POST /ogrenci-yetkinlikleri/:id/reddet (AC-09.2, İK-14)', () => {
  it.each([
    ['gerekçe yok', {}],
    ['boş gerekçe', { aciklama: '' }],
    ['yalnızca boşluk', { aciklama: '   \n\t ' }],
    ['null gerekçe', { aciklama: null }],
  ])('gerekçesiz ret 422 ve kayıt değişmez (%s)', async (_ad, govde) => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'bekliyor');
    const once = await durumlar(d.ogrenciId);

    const yanit = await koord.post(kararYolu(id, 'reddet')).send(govde).expect(422);

    expect(hataGovdesi(yanit).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('aciklama');
    expect(await durumlar(d.ogrenciId)).toEqual(once);
  });

  it('gerekçeli ret durumu reddedildi yapar; gerekçe ve tarih yazılır', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'bekliyor');

    const yanit = await koord
      .post(kararYolu(id, 'reddet'))
      .send({ aciklama: '  Kanıt yetersiz  ' })
      .expect(200);

    const kayit = govdeOku<KayitYanit>(yanit);
    expect(kayit.koordinator.durum).toBe('reddedildi');
    expect(kayit.koordinator.aciklama).toBe('Kanıt yetersiz');
    expect(kayit.koordinator.karar_tarihi).not.toBeNull();
  });

  it('çok uzun gerekçe 422; bekleyen olmayan kayıt 409', async () => {
    const d = await dunyaKur();
    const bekleyen = await kayitEkleVeIdAl(d, 0, 'bekliyor');
    const beyan = await kayitEkleVeIdAl(d, 1, 'beyan');

    await koord
      .post(kararYolu(bekleyen, 'reddet'))
      .send({ aciklama: 'x'.repeat(2001) })
      .expect(422);
    const yanit = await koord
      .post(kararYolu(beyan, 'reddet'))
      .send({ aciklama: 'gerekçe' })
      .expect(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');
  });

  it('olmayan kayıt 404', async () => {
    await koord.post(kararYolu(999999, 'reddet')).send({ aciklama: 'x' }).expect(404);
  });
});

describe('POST /ogrenci-yetkinlikleri/:id/geri-al (FR-40, AC-37.1)', () => {
  it('onayı geri alır: bekliyor, tarih ve gerekçe temiz', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'onaylandi');

    const kayit = govdeOku<KayitYanit>(
      await koord.post(kararYolu(id, 'geri-al')).send({}).expect(200),
    );

    expect(kayit.koordinator).toEqual({ durum: 'bekliyor', karar_tarihi: null, aciklama: null });
  });

  it('reddi geri alır: gerekçe temizlenir; sonra yeniden onaylanabilir', async () => {
    const d = await dunyaKur();
    const id = await kayitEkleVeIdAl(d, 0, 'reddedildi');

    const kayit = govdeOku<KayitYanit>(
      await koord.post(kararYolu(id, 'geri-al')).send({}).expect(200),
    );
    expect(kayit.koordinator).toEqual({ durum: 'bekliyor', karar_tarihi: null, aciklama: null });

    await koord.post(kararYolu(id, 'onayla')).send({}).expect(200);
  });

  it('karar verilmemiş kayıtta 409; firma alanları geri almada korunur', async () => {
    const d = await dunyaKur();
    const bekleyen = await kayitEkleVeIdAl(d, 0, 'bekliyor');
    const yanit = await koord.post(kararYolu(bekleyen, 'geri-al')).send({}).expect(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('DURUM_CAKISMASI');

    const firma = await firmaEkle(havuz);
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await stajliBasvuruEkle(havuz, {
      ogrenciId: d.ogrenciId,
      pozisyonId,
      stajDurumu: 'devam_ediyor',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: d.ogrenciId,
      yetkinlikId: d.yetkinlikler[1] ?? 0,
      koordinatorDurum: 'onaylandi',
      firmaDurum: 'onaylandi',
      onaylayanFirmaId: firma.firmaId,
    });
    const firmaliId = (await durumlar(d.ogrenciId)).at(-1)?.ogrenci_yetkinlik_id ?? 0;

    const kayit = govdeOku<KayitYanit>(
      await koord.post(kararYolu(firmaliId, 'geri-al')).send({}).expect(200),
    );
    expect(kayit.koordinator.durum).toBe('bekliyor');
    expect(kayit.firma.durum).toBe('onaylandi');
    expect(kayit.firma.karar_veren?.firma_id).toBe(firma.firmaId);
  });

  it('reddi geri alma, aynı yetkinlikte sayılan başka kayıt varken 409 (İK-04); kayıt reddedildi kalır', async () => {
    const d = await dunyaKur();
    const reddedilen = await kayitEkleVeIdAl(d, 0, 'reddedildi', 3);
    // Reddedilen kayıt sayılmadığı için aynı yetkinliğe daha düşük seviye eklenebilir.
    await ogr
      .post(`${API}/ogrenciler/${String(d.ogrenciId)}/yetkinlikler`)
      .send({ yetkinlik_id: d.yetkinlikler[0], seviye_id: 2 })
      .expect(201);

    const yanit = await koord.post(kararYolu(reddedilen, 'geri-al')).send({}).expect(409);
    const hata = hataGovdesi(yanit).hata;
    expect(hata.kod).toBe('DURUM_CAKISMASI');
    expect(hata.mesaj).toContain('sayılan başka bir kayıt');
    const satir = (await durumlar(d.ogrenciId)).find((k) => k.ogrenci_yetkinlik_id === reddedilen);
    expect(satir?.koordinator_durum).toBe('reddedildi');
  });

  it('olmayan kayıt 404', async () => {
    await koord.post(kararYolu(999999, 'geri-al')).send({}).expect(404);
  });
});

describe('POST /ogrenciler/:ogrenciId/yetkinlikler/tumunu-onayla (FR-12, AC-09.3, NFR-05)', () => {
  it('bekleyen 5 kaydın tamamı tek işlemde onaylanır; ortak karar tarihi yazılır (AC-09.3)', async () => {
    const d = await dunyaKur();
    for (const i of [0, 1, 2, 3, 4]) await kayitEkleVeIdAl(d, i, 'bekliyor');

    const yanit = await koord
      .post(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`)
      .send({})
      .expect(200);

    expect(govdeOku<{ onaylanan_sayisi: number }>(yanit)).toEqual({ onaylanan_sayisi: 5 });
    const satirlar = await durumlar(d.ogrenciId);
    expect(satirlar.every((s) => s.koordinator_durum === 'onaylandi')).toBe(true);
    const tarihler = new Set(satirlar.map((s) => s.koordinator_karar_tarihi));
    expect(tarihler.size).toBe(1);
    expect([...tarihler][0]).not.toBeNull();
  });

  it('yalnızca bekleyenleri etkiler; beyan, onaylı ve reddedilmiş kayıtlar ile başka öğrenci değişmez', async () => {
    const d = await dunyaKur();
    const baskaOgrenci = await ogrenciEkle(havuz, { koordinatorId: d.koordinatorId });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: baskaOgrenci,
      yetkinlikId: d.yetkinlikler[0] ?? 0,
      koordinatorDurum: 'bekliyor',
    });
    await kayitEkleVeIdAl(d, 0, 'bekliyor');
    await kayitEkleVeIdAl(d, 1, 'beyan');
    await kayitEkleVeIdAl(d, 2, 'onaylandi');
    await kayitEkleVeIdAl(d, 3, 'reddedildi');
    const once = await durumlar(d.ogrenciId);
    const baskaOnce = await durumlar(baskaOgrenci);

    const yanit = await koord
      .post(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`)
      .send({})
      .expect(200);

    expect(govdeOku<{ onaylanan_sayisi: number }>(yanit).onaylanan_sayisi).toBe(1);
    const sonra = await durumlar(d.ogrenciId);
    expect(sonra[0]?.koordinator_durum).toBe('onaylandi');
    expect(sonra.slice(1)).toEqual(once.slice(1));
    expect(await durumlar(baskaOgrenci)).toEqual(baskaOnce);
  });

  it('bekleyen kayıt yoksa bilgi mesajı döner', async () => {
    const d = await dunyaKur();
    await kayitEkleVeIdAl(d, 0, 'beyan');

    const yanit = await koord
      .post(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`)
      .send({})
      .expect(200);

    expect(govdeOku<unknown>(yanit)).toEqual({
      onaylanan_sayisi: 0,
      bilgi: { kod: 'ONAYLANACAK_KAYIT_YOK', mesaj: 'Onaylanacak bekleyen kayıt yok' },
    });
  });

  it('işlem ortasında hata olursa hiçbir kayıt değişmez: tek transaction (NFR-05)', async () => {
    const d = await dunyaKur();
    for (const i of [0, 1, 2, 3, 4]) await kayitEkleVeIdAl(d, i, 'bekliyor');
    const idler = (await durumlar(d.ogrenciId)).map((s) => s.ogrenci_yetkinlik_id);
    // Hata enjeksiyonu (yalnızca bu testin veri tabanında): 4. kayıt onaylanırken trigger patlar.
    // Önceki üç satır aynı ifade içinde zaten güncellenmiş olur; geri alınmaları gerekir.
    await havuz.query(`
      CREATE FUNCTION test_toplu_onay_hatasi() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.koordinator_durum = 'onaylandi' AND NEW.ogrenci_yetkinlik_id = ${String(idler[3])} THEN
          RAISE EXCEPTION 'enjekte edilen hata';
        END IF;
        RETURN NEW;
      END $$`);
    await havuz.query(`
      CREATE TRIGGER trg_test_toplu_onay_hatasi
        BEFORE UPDATE ON ogrenci_yetkinlik
        FOR EACH ROW EXECUTE FUNCTION test_toplu_onay_hatasi()`);
    const once = await durumlar(d.ogrenciId);
    try {
      const yanit = await koord
        .post(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`)
        .send({})
        .expect(500);

      expect(hataGovdesi(yanit).hata.kod).toBe('SUNUCU_HATASI');
      expect(JSON.stringify(yanit.body)).not.toContain('enjekte');
      expect(await durumlar(d.ogrenciId)).toEqual(once);
      expect((await durumlar(d.ogrenciId)).every((s) => s.koordinator_durum === 'bekliyor')).toBe(
        true,
      );
    } finally {
      await havuz.query('DROP TRIGGER IF EXISTS trg_test_toplu_onay_hatasi ON ogrenci_yetkinlik');
      await havuz.query('DROP FUNCTION IF EXISTS test_toplu_onay_hatasi()');
    }

    // Hata giderilince aynı istek başarılı olur: bağlantı/kilit sızıntısı kalmamıştır.
    const yeniden = await koord
      .post(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`)
      .send({})
      .expect(200);
    expect(govdeOku<{ onaylanan_sayisi: number }>(yeniden).onaylanan_sayisi).toBe(5);
  });

  it('eşzamanlı iki toplu onay: kayıtlar bir kez onaylanır; toplam sayı kayıt sayısını aşmaz', async () => {
    const d = await dunyaKur();
    for (const i of [0, 1, 2, 3, 4]) await kayitEkleVeIdAl(d, i, 'bekliyor');

    const yanitlar = await Promise.all(
      [1, 2].map(() => koord.post(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`).send({})),
    );

    expect(yanitlar.every((y) => y.status === 200)).toBe(true);
    const toplam = yanitlar.reduce(
      (t, y) => t + govdeOku<{ onaylanan_sayisi: number }>(y).onaylanan_sayisi,
      0,
    );
    expect(toplam).toBe(5);
  });

  it('olmayan öğrenci 404; bozuk kimlik 400; gövdede alan 422; GET 405', async () => {
    const d = await dunyaKur();
    await koord
      .post(`${kayitlarYolu(999999)}/tumunu-onayla`)
      .send({})
      .expect(404);
    await koord
      .post(`${kayitlarYolu('abc')}/tumunu-onayla`)
      .send({})
      .expect(400);
    await koord
      .post(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`)
      .send({ seviye_id: 3 })
      .expect(422);
    const yanit = await koord.get(`${kayitlarYolu(d.ogrenciId)}/tumunu-onayla`).expect(405);
    expect(yanit.headers.allow).toBe('POST');
  });
});

// ---------------------------------------------------------------------------------------------
// Yol çakışması regresyonu (sözleşme Bölüm 4)
// ---------------------------------------------------------------------------------------------

describe('yol düzeni: mevcut uçlarla çakışma yok', () => {
  it('GET /ogrenciler (liste) aynen çalışır ve öğrenciyi içerir', async () => {
    const d = await dunyaKur();

    const yanit = await koord.get(`${API}/ogrenciler`).expect(200);

    const govde = govdeOku<ListeYanit<{ ogrenci_id: number }>>(yanit);
    expect(govde.veri.map((o) => o.ogrenci_id)).toContain(d.ogrenciId);
    expect(govde.sayfalama.toplam).toBe(1);
  });

  it('rapor uçları (karşılaştırma) yeni router sonrası da çalışır; 404 ve 405 davranışı değişmez', async () => {
    const d = await dunyaKur();
    const sektorId =
      (
        await havuz.query<{ sektor_id: number }>(
          "INSERT INTO sektor (ad) VALUES ('Test') RETURNING sektor_id",
        )
      ).rows[0]?.sektor_id ?? 0;
    const yol = (o: number | string, s: number | string): string =>
      `${API}/ogrenciler/${String(o)}/sektorler/${String(s)}/karsilastirma`;

    await ogr.get(yol(d.ogrenciId, sektorId)).expect(200);
    const yok = await ogr.get(yol(999999, sektorId)).expect(404);
    expect(hataGovdesi(yok).hata.kod).toBe('KAYIT_BULUNAMADI');
    expect(hataGovdesi(yok).hata.mesaj).toBe(MESAJ.ogrenci.bulunamadi);
    const yontem = await ogr.delete(yol(d.ogrenciId, sektorId)).expect(405);
    expect(yontem.headers.allow).toBe('GET');
  });

  it('tanımsız alt yollar 404 YOL_BULUNAMADI olmaya devam eder', async () => {
    const d = await dunyaKur();
    for (const yol of [
      `${API}/ogrenciler/${String(d.ogrenciId)}`,
      `${API}/ogrenciler/${String(d.ogrenciId)}/bilinmeyen`,
      `${API}/ogrenciler/${String(d.ogrenciId)}/yetkinlikler/1/fazla`,
      `${API}/ogrenci-yetkinlikleri/1`,
      `${API}/ogrenci-yetkinlikleri/1/bilinmeyen`,
      `${API}/koordinatorler/1`,
    ]) {
      const yanit = await ogr.get(yol).expect(404);
      expect(hataGovdesi(yanit).hata.kod).toBe('YOL_BULUNAMADI');
    }
  });

  it('GET /ogrenciler kök yolunda 405 davranışı korunur (metot tablosu)', async () => {
    const yanit = await koord.put(`${API}/ogrenciler`).send({}).expect(405);
    expect(yanit.headers.allow).toContain('GET');
  });

  it('sabit yollar kayıt kimliği sanılmaz: onaya-gonder ve tumunu-onayla için 400 değil 405 döner', async () => {
    const d = await dunyaKur();
    for (const alt of ['onaya-gonder', 'tumunu-onayla']) {
      const yanit = await ogr.delete(`${kayitlarYolu(d.ogrenciId)}/${alt}`).expect(405);
      expect(yanit.headers.allow).toBe('POST');
    }
  });
});
