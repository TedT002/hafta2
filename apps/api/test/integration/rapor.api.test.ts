// Rapor uçları (API belgesi Bölüm 5; AK-35 … AK-39). Gerçek PostgreSQL ve Supertest.
// Veri seed'e bağlı değildir; her senaryo fixture ile kurulur (sözleşme 8).
import type { Express } from 'express';
import request from 'supertest';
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
import { govdeOku, hataGovdesi } from '../helpers/http.js';
import { MESAJ } from '../../src/errors/messages.js';
import { tutarliOkumaBaslat } from '../../src/modules/rapor/rapor.repository.js';
import {
  firmaEkle,
  kategoriEkle,
  koordinatorEkle,
  ogrenciEkle,
  ogrenciYetkinlikEkle,
  pozisyonEkle,
  pozisyonYetkinlikEkle,
  sektorEkle,
  stajliBasvuruEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';

interface Bilgi {
  kod: string;
  mesaj: string;
}
interface BeklentiYaniti {
  sektor: { sektor_id: number; ad: string };
  aktif_pozisyon_sayisi: number;
  esik_yuzde: number;
  veri: {
    yetkinlik_id: number;
    yetkinlik: string;
    pozisyon_sayisi: number;
    pozisyon_orani: number;
    beklenen_seviye_id: number;
    beklenen_seviye: string;
  }[];
  bilgi: Bilgi | null;
}
interface KarsilastirmaYaniti {
  ogrenci: Record<string, unknown>;
  sektor: { sektor_id: number; ad: string };
  aktif_pozisyon_sayisi: number;
  esik_yuzde: number;
  ozet: { toplam: number; karsilanan: number; seviye_yetersiz: number; eksik: number };
  veri: {
    yetkinlik_id: number;
    yetkinlik: string;
    pozisyon_orani: number;
    beklenen_seviye: string;
    ogrenci_seviyesi: string | null;
    onay_duzeyi: string | null;
    sonuc: string;
  }[];
  bilgi: Bilgi | null;
}
interface TalepYaniti {
  kapsam: { sektor: { sektor_id: number; ad: string } | null; aktif_pozisyon_sayisi: number };
  veri: {
    yetkinlik_id: number;
    yetkinlik: string;
    kategori: string;
    pozisyon_sayisi: number;
    oran: number;
    en_sik_min_seviye_id: number;
    en_sik_min_seviye: string;
  }[];
  bilgi: Bilgi | null;
}

let havuz: pg.Pool;
let app: Express;
// Karşılaştırma kapsamı: koordinatör bağlı öğrencisini görür; son kurulan koordinatör oturum sahibidir.
let koordinatorOturum: TestOturumu;
let koordinatorIst: OturumluIstemci;

async function koordinatorKur(): Promise<number> {
  const id = await koordinatorEkle(havuz);
  koordinatorOturum = await koordinatorOturumu(havuz, id);
  return id;
}
let kategori: number;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
  koordinatorIst = oturumlu(app, () => koordinatorOturum);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  await koordinatorKur();
  kategori = await kategoriEkle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

const beklentiYolu = (sektorId: number | string): string =>
  `/api/v1/sektorler/${String(sektorId)}/beklenti`;
const karsilastirmaYolu = (o: number | string, s: number | string): string =>
  `/api/v1/ogrenciler/${String(o)}/sektorler/${String(s)}/karsilastirma`;
const TALEP = '/api/v1/raporlar/en-cok-talep-edilen-yetkinlikler';

function yetkinlik(ad: string): Promise<number> {
  return yetkinlikEkle(havuz, { kategoriId: kategori, ad });
}

interface Beklenti {
  yetkinlikId: number;
  minSeviyeId?: number;
  onem?: 'zorunlu' | 'tercih';
}

// Bir firmaya, her biri verilen beklentilere sahip aktif pozisyonlar ekler.
async function pozisyonlarEkle(
  firmaId: number,
  beklentiler: readonly (readonly Beklenti[])[],
  aktif = true,
): Promise<number[]> {
  const idler: number[] = [];
  for (const liste of beklentiler) {
    const id = await pozisyonEkle(havuz, { firmaId, aktif });
    for (const b of liste) {
      await pozisyonYetkinlikEkle(havuz, {
        pozisyonId: id,
        yetkinlikId: b.yetkinlikId,
        minSeviyeId: b.minSeviyeId,
        onem: b.onem,
      });
    }
    idler.push(id);
  }
  return idler;
}

// İK-11: firma kararı için o firmada devam eden staj gerekir.
async function firmaKararliKurulum(ogrenciId: number): Promise<number> {
  const firma = await firmaEkle(havuz);
  const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
  await stajliBasvuruEkle(havuz, { ogrenciId, pozisyonId: poz, stajDurumu: 'devam_ediyor' });
  return firma.firmaId;
}

describe('GET /sektorler/:id/beklenti', () => {
  it('%30 eşiği tam sınırda dahildir (3/10), altında hariçtir (2/10); oran sayıdır', async () => {
    const sektor = await sektorEkle(havuz, 'Yazılım');
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    const sinirda = await yetkinlik('Sinirda');
    const altinda = await yetkinlik('Altinda');
    // 10 pozisyon: ilk 3'ünde "sinirda", ilk 2'sinde "altinda".
    await pozisyonlarEkle(firma.firmaId, [
      [{ yetkinlikId: sinirda }, { yetkinlikId: altinda }],
      [{ yetkinlikId: sinirda }, { yetkinlikId: altinda }],
      [{ yetkinlikId: sinirda }],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
    ]);

    const yanit = await koordinatorIst.get(beklentiYolu(sektor)).expect(200);
    const govde = govdeOku<BeklentiYaniti>(yanit);

    expect(govde.sektor).toEqual({ sektor_id: sektor, ad: 'Yazılım' });
    expect(govde.aktif_pozisyon_sayisi).toBe(10);
    expect(govde.esik_yuzde).toBe(30);
    expect(govde.bilgi).toBeNull();
    expect(govde.veri).toEqual([
      {
        yetkinlik_id: sinirda,
        yetkinlik: 'Sinirda',
        pozisyon_sayisi: 3,
        pozisyon_orani: 30,
        beklenen_seviye_id: 1,
        beklenen_seviye: 'Başlangıç',
      },
    ]);
  });

  it('İK-42: seviye eşitliğinde düşük seviye seçilir', async () => {
    const sektor = await sektorEkle(havuz);
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    const y = await yetkinlik('Esit');
    await pozisyonlarEkle(firma.firmaId, [
      [{ yetkinlikId: y, minSeviyeId: 2 }],
      [{ yetkinlikId: y, minSeviyeId: 2 }],
      [{ yetkinlikId: y, minSeviyeId: 1 }],
      [{ yetkinlikId: y, minSeviyeId: 1 }],
    ]);

    const govde = govdeOku<BeklentiYaniti>(
      await koordinatorIst.get(beklentiYolu(sektor)).expect(200),
    );

    expect(govde.veri[0]).toMatchObject({ pozisyon_sayisi: 4, pozisyon_orani: 100 });
    expect(govde.veri[0]?.beklenen_seviye_id).toBe(1);
    expect(govde.veri[0]?.beklenen_seviye).toBe('Başlangıç');
  });

  it('en sık seviye eşitlikte değilse çoğunluk kazanır (İK-42)', async () => {
    const sektor = await sektorEkle(havuz);
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    const y = await yetkinlik('Cogunluk');
    await pozisyonlarEkle(firma.firmaId, [
      [{ yetkinlikId: y, minSeviyeId: 3 }],
      [{ yetkinlikId: y, minSeviyeId: 3 }],
      [{ yetkinlikId: y, minSeviyeId: 1 }],
    ]);

    const govde = govdeOku<BeklentiYaniti>(
      await koordinatorIst.get(beklentiYolu(sektor)).expect(200),
    );

    expect(govde.veri[0]?.beklenen_seviye_id).toBe(3);
  });

  it('pasif pozisyon ve pasif firmanın pozisyonu sayılmaz (AC-27.3)', async () => {
    const sektor = await sektorEkle(havuz);
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    const pasifFirma = await firmaEkle(havuz, { sektorId: sektor, aktif: false });
    const y = await yetkinlik('Sayilmaz');
    await pozisyonlarEkle(firma.firmaId, [[{ yetkinlikId: y }], []]);
    await pozisyonlarEkle(firma.firmaId, [[{ yetkinlikId: y }]], false);
    await pozisyonlarEkle(pasifFirma.firmaId, [[{ yetkinlikId: y }]]);

    const govde = govdeOku<BeklentiYaniti>(
      await koordinatorIst.get(beklentiYolu(sektor)).expect(200),
    );

    expect(govde.aktif_pozisyon_sayisi).toBe(2);
    expect(govde.veri).toHaveLength(1);
    expect(govde.veri[0]).toMatchObject({ pozisyon_sayisi: 1, pozisyon_orani: 50 });
  });

  it('aktif pozisyonu olmayan sektör → 200 + AKTIF_POZISYON_YOK', async () => {
    const sektor = await sektorEkle(havuz);
    const yanit = await koordinatorIst.get(beklentiYolu(sektor)).expect(200);
    const govde = govdeOku<BeklentiYaniti>(yanit);

    expect(govde.aktif_pozisyon_sayisi).toBe(0);
    expect(govde.veri).toEqual([]);
    expect(govde.bilgi).toEqual({
      kod: 'AKTIF_POZISYON_YOK',
      mesaj: MESAJ.rapor.aktifPozisyonYokSektor,
    });
  });

  it('aktif pozisyon var ama eşiği geçen yetkinlik yok → 200 + ESIK_GECEN_YETKINLIK_YOK', async () => {
    const sektor = await sektorEkle(havuz);
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    // 10 pozisyon, her birinde farklı yetkinlik: hepsi %10.
    const listeler: Beklenti[][] = [];
    for (let i = 0; i < 10; i += 1) {
      listeler.push([{ yetkinlikId: await yetkinlik(`Tekil ${String(i)}`) }]);
    }
    await pozisyonlarEkle(firma.firmaId, listeler);

    const govde = govdeOku<BeklentiYaniti>(
      await koordinatorIst.get(beklentiYolu(sektor)).expect(200),
    );

    expect(govde.aktif_pozisyon_sayisi).toBe(10);
    expect(govde.veri).toEqual([]);
    expect(govde.bilgi).toEqual({
      kod: 'ESIK_GECEN_YETKINLIK_YOK',
      mesaj: MESAJ.rapor.esikGecenYetkinlikYok,
    });
  });

  it('sektör yok → 404; aralık dışı → 404; biçim hatası → 400', async () => {
    const yok = await koordinatorIst.get(beklentiYolu(9999)).expect(404);
    expect(hataGovdesi(yok).hata).toMatchObject({
      kod: 'KAYIT_BULUNAMADI',
      mesaj: 'Sektör bulunamadı',
    });
    await koordinatorIst.get(beklentiYolu(40000)).expect(404);
    const bozuk = await koordinatorIst.get(beklentiYolu('abc')).expect(400);
    expect(hataGovdesi(bozuk).hata.kod).toBe('GECERSIZ_ISTEK');
    await koordinatorIst.get(beklentiYolu(0)).expect(400);
  });

  it('POST → 405 ve Allow: GET', async () => {
    const yanit = await request(app).post(beklentiYolu(1)).send({}).expect(405);
    expect(yanit.headers.allow).toBe('GET');
    expect(hataGovdesi(yanit).hata.kod).toBe('YONTEM_DESTEKLENMIYOR');
  });
});

describe('GET /ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma', () => {
  // Sektörde tek aktif pozisyon: her beklenti %100 → hepsi eşiği geçer.
  // Beklentiler: Git (min 1), Python (min 2), Docker (min 1).
  async function kurulum(): Promise<{
    sektor: number;
    koordinator: number;
    git: number;
    python: number;
    docker: number;
  }> {
    const sektor = await sektorEkle(havuz, 'Yazılım');
    const koordinator = await koordinatorKur();
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    const git = await yetkinlik('Git');
    const python = await yetkinlik('Python');
    const docker = await yetkinlik('Docker');
    await pozisyonlarEkle(firma.firmaId, [
      [
        { yetkinlikId: git, minSeviyeId: 1 },
        { yetkinlikId: python, minSeviyeId: 2 },
        { yetkinlikId: docker, minSeviyeId: 1 },
      ],
    ]);
    return { sektor, koordinator, git, python, docker };
  }

  it('üç sonuç türü birlikte üretilir; ozet satırlardan hesaplanır (AK-35)', async () => {
    const k = await kurulum();
    const ogrenci = await ogrenciEkle(havuz, {
      koordinatorId: k.koordinator,
      ad: 'Ece',
      soyad: 'Yalçınkaya',
    });
    const firmaId = await firmaKararliKurulum(ogrenci);
    // Git: İleri + firma onaylı → Karşılanıyor. Python: Başlangıç < Orta → Seviye yetersiz.
    // Docker: kayıt yok → Eksik.
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: ogrenci,
      yetkinlikId: k.git,
      seviyeId: 3,
      koordinatorDurum: 'onaylandi',
      firmaDurum: 'onaylandi',
      onaylayanFirmaId: firmaId,
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: ogrenci,
      yetkinlikId: k.python,
      seviyeId: 1,
    });

    const yanit = await koordinatorIst.get(karsilastirmaYolu(ogrenci, k.sektor)).expect(200);
    const govde = govdeOku<KarsilastirmaYaniti>(yanit);

    expect(govde.ogrenci).toMatchObject({
      ogrenci_id: ogrenci,
      ad: 'Ece',
      soyad: 'Yalçınkaya',
      sinif: 2,
      aktif_mi: true,
    });
    expect(govde.sektor).toEqual({ sektor_id: k.sektor, ad: 'Yazılım' });
    expect(govde.aktif_pozisyon_sayisi).toBe(1);
    expect(govde.esik_yuzde).toBe(30);
    expect(govde.bilgi).toBeNull();
    expect(govde.ozet).toEqual({ toplam: 3, karsilanan: 1, seviye_yetersiz: 1, eksik: 1 });
    // Oran eşit (100) → yetkinlik adına göre: Docker, Git, Python.
    expect(govde.veri.map((s) => [s.yetkinlik, s.sonuc])).toEqual([
      ['Docker', 'Eksik'],
      ['Git', 'Karşılanıyor'],
      ['Python', 'Seviye yetersiz'],
    ]);
    const git = govde.veri.find((s) => s.yetkinlik === 'Git');
    expect(git).toMatchObject({
      pozisyon_orani: 100,
      beklenen_seviye: 'Başlangıç',
      ogrenci_seviyesi: 'İleri',
      onay_duzeyi: 'Firma onaylı',
    });
    const docker = govde.veri.find((s) => s.yetkinlik === 'Docker');
    expect(docker).toMatchObject({ ogrenci_seviyesi: null, onay_duzeyi: null });
  });

  it('İK-47: firmanın reddettiği (koordinatör onaylı) kayıt sayılmaz → Eksik', async () => {
    const k = await kurulum();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: k.koordinator });
    const firmaId = await firmaKararliKurulum(ogrenci);
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: ogrenci,
      yetkinlikId: k.docker,
      seviyeId: 3,
      koordinatorDurum: 'onaylandi',
      firmaDurum: 'reddedildi',
      onaylayanFirmaId: firmaId,
    });

    const govde = govdeOku<KarsilastirmaYaniti>(
      await koordinatorIst.get(karsilastirmaYolu(ogrenci, k.sektor)).expect(200),
    );

    expect(govde.veri.find((s) => s.yetkinlik === 'Docker')?.sonuc).toBe('Eksik');
    expect(govde.ozet.eksik).toBe(3);
  });

  it('reddedilmiş üst seviye kaydı sayılmaz; sayılan düşük seviye karşılaştırılır (İK-43)', async () => {
    const k = await kurulum();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: k.koordinator });
    // Python: İleri (koordinatör reddetti, sayılmaz) + Orta (beyan, sayılır) → Orta ≥ Orta.
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: ogrenci,
      yetkinlikId: k.python,
      seviyeId: 3,
      koordinatorDurum: 'reddedildi',
    });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: ogrenci, yetkinlikId: k.python, seviyeId: 2 });

    const govde = govdeOku<KarsilastirmaYaniti>(
      await koordinatorIst.get(karsilastirmaYolu(ogrenci, k.sektor)).expect(200),
    );

    expect(govde.veri.find((s) => s.yetkinlik === 'Python')).toMatchObject({
      sonuc: 'Karşılanıyor',
      ogrenci_seviyesi: 'Orta',
      onay_duzeyi: 'Beyan',
    });
  });

  it('hiç sayılan kaydı olmayan öğrencide tüm satırlar Eksik (özel durum değil)', async () => {
    const k = await kurulum();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: k.koordinator });

    const govde = govdeOku<KarsilastirmaYaniti>(
      await koordinatorIst.get(karsilastirmaYolu(ogrenci, k.sektor)).expect(200),
    );

    expect(govde.bilgi).toBeNull();
    expect(govde.veri.every((s) => s.sonuc === 'Eksik')).toBe(true);
    expect(govde.ozet).toEqual({ toplam: 3, karsilanan: 0, seviye_yetersiz: 0, eksik: 3 });
  });

  it('pasif hesaplı öğrenci için de karşılaştırma yapılır (aktif_mi: false)', async () => {
    const k = await kurulum();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: k.koordinator, aktif: false });

    const govde = govdeOku<KarsilastirmaYaniti>(
      await koordinatorIst.get(karsilastirmaYolu(ogrenci, k.sektor)).expect(200),
    );

    expect(govde.ogrenci.aktif_mi).toBe(false);
    expect(govde.veri).toHaveLength(3);
  });

  it('yanıtta kişisel alanlar (eposta, kullanici_adi) yoktur (NFR-09)', async () => {
    const k = await kurulum();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: k.koordinator });

    const yanit = await koordinatorIst.get(karsilastirmaYolu(ogrenci, k.sektor)).expect(200);

    expect(Object.keys(govdeOku<KarsilastirmaYaniti>(yanit).ogrenci).sort()).toEqual([
      'ad',
      'aktif_mi',
      'bolum',
      'ogrenci_id',
      'ogrenci_no',
      'sinif',
      'soyad',
    ]);
  });

  it('aktif pozisyonu olmayan sektör → 200, veri [], AKTIF_POZISYON_YOK (AC-27.4)', async () => {
    const koordinator = await koordinatorKur();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: koordinator });
    const bos = await sektorEkle(havuz, 'Telekomünikasyon');
    // Pasif pozisyon sayılmaz: sektör yine "aktif pozisyon yok".
    const firma = await firmaEkle(havuz, { sektorId: bos });
    await pozisyonlarEkle(firma.firmaId, [[]], false);

    const govde = govdeOku<KarsilastirmaYaniti>(
      await koordinatorIst.get(karsilastirmaYolu(ogrenci, bos)).expect(200),
    );

    expect(govde.aktif_pozisyon_sayisi).toBe(0);
    expect(govde.veri).toEqual([]);
    expect(govde.ozet).toEqual({ toplam: 0, karsilanan: 0, seviye_yetersiz: 0, eksik: 0 });
    expect(govde.bilgi).toEqual({
      kod: 'AKTIF_POZISYON_YOK',
      mesaj: 'Bu sektörde aktif pozisyon bulunmuyor.',
    });
  });

  it('aktif pozisyon var ama eşiği geçen yok → ESIK_GECEN_YETKINLIK_YOK', async () => {
    const koordinator = await koordinatorKur();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: koordinator });
    const sektor = await sektorEkle(havuz);
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    // Beklentisi olmayan tek pozisyon: sayı 1, sonuç boş.
    await pozisyonlarEkle(firma.firmaId, [[]]);

    const govde = govdeOku<KarsilastirmaYaniti>(
      await koordinatorIst.get(karsilastirmaYolu(ogrenci, sektor)).expect(200),
    );

    expect(govde.aktif_pozisyon_sayisi).toBe(1);
    expect(govde.veri).toEqual([]);
    expect(govde.bilgi?.kod).toBe('ESIK_GECEN_YETKINLIK_YOK');
    expect(govde.bilgi?.mesaj).toBe(MESAJ.rapor.esikGecenYetkinlikYok);
  });

  it('404 önceliği: öğrenci yok → öğrenci mesajı; sektör yok → sektör mesajı; ikisi de yok → öğrenci', async () => {
    const koordinator = await koordinatorKur();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: koordinator });
    const sektor = await sektorEkle(havuz);

    const ogrenciYok = await koordinatorIst.get(karsilastirmaYolu(9999, sektor)).expect(404);
    expect(hataGovdesi(ogrenciYok).hata).toMatchObject({
      kod: 'KAYIT_BULUNAMADI',
      mesaj: 'Öğrenci bulunamadı',
    });

    const sektorYok = await koordinatorIst.get(karsilastirmaYolu(ogrenci, 9999)).expect(404);
    expect(hataGovdesi(sektorYok).hata.mesaj).toBe('Sektör bulunamadı');

    const ikisiDeYok = await koordinatorIst.get(karsilastirmaYolu(9999, 9999)).expect(404);
    expect(hataGovdesi(ikisiDeYok).hata.mesaj).toBe('Öğrenci bulunamadı');

    // Aralık dışı sektör (SMALLINT taşması) varlıkta olmayan öğrenciyle birlikte de öğrenci mesajı verir.
    const ikisiAralikDisi = await koordinatorIst.get(karsilastirmaYolu(9999, 40000)).expect(404);
    expect(hataGovdesi(ikisiAralikDisi).hata.mesaj).toBe('Öğrenci bulunamadı');
    const sektorAralikDisi = await koordinatorIst
      .get(karsilastirmaYolu(ogrenci, 40000))
      .expect(404);
    expect(hataGovdesi(sektorAralikDisi).hata.mesaj).toBe('Sektör bulunamadı');
    const ogrenciAralikDisi = await koordinatorIst
      .get(karsilastirmaYolu(3000000000, sektor))
      .expect(404);
    expect(hataGovdesi(ogrenciAralikDisi).hata.mesaj).toBe('Öğrenci bulunamadı');
  });

  it('kimlik biçimi geçersiz → 400', async () => {
    await koordinatorIst.get(karsilastirmaYolu('abc', 1)).expect(400);
    await koordinatorIst.get(karsilastirmaYolu(1, 'abc')).expect(400);
    await koordinatorIst.get(karsilastirmaYolu(0, 1)).expect(400);
    await koordinatorIst.get(karsilastirmaYolu(1, -1)).expect(400);
  });

  it('sektorId 11+ haneli → 400 (biçim sınırı); 10 hane biçimce geçerli → 404', async () => {
    await koordinatorIst.get(karsilastirmaYolu(1, '12345678901')).expect(400);
    await koordinatorIst.get(karsilastirmaYolu(1, '1'.repeat(40))).expect(400);
    await koordinatorIst.get(karsilastirmaYolu(9999, '3000000000')).expect(404);
  });

  it('POST → 405 ve Allow: GET', async () => {
    const yanit = await request(app).post(karsilastirmaYolu(1, 1)).send({}).expect(405);
    expect(yanit.headers.allow).toBe('GET');
  });
});

describe('GET /raporlar/en-cok-talep-edilen-yetkinlikler', () => {
  it('pozisyon sayısına göre azalan, eşitlikte ada göre sıralar; oran ve en sık seviye döner (AC-23.1, 23.3)', async () => {
    const sektor = await sektorEkle(havuz, 'Yazılım');
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    const ccc = await yetkinlik('Ccc');
    const aaa = await yetkinlik('Aaa');
    const bbb = await yetkinlik('Bbb');
    await pozisyonlarEkle(firma.firmaId, [
      [
        { yetkinlikId: ccc, minSeviyeId: 3 },
        { yetkinlikId: aaa, minSeviyeId: 2 },
        { yetkinlikId: bbb, minSeviyeId: 1, onem: 'tercih' },
      ],
      [
        { yetkinlikId: ccc, minSeviyeId: 3 },
        { yetkinlikId: aaa, minSeviyeId: 2 },
      ],
      [{ yetkinlikId: ccc, minSeviyeId: 1 }],
      [],
    ]);

    const yanit = await koordinatorIst.get(`${TALEP}?sektor_id=${String(sektor)}`).expect(200);
    const govde = govdeOku<TalepYaniti>(yanit);

    expect(govde.kapsam).toEqual({
      sektor: { sektor_id: sektor, ad: 'Yazılım' },
      aktif_pozisyon_sayisi: 4,
    });
    expect(govde.bilgi).toBeNull();
    expect(govde.veri.map((s) => [s.yetkinlik, s.pozisyon_sayisi, s.oran])).toEqual([
      ['Ccc', 3, 75],
      ['Aaa', 2, 50],
      ['Bbb', 1, 25],
    ]);
    expect(govde.veri[0]).toMatchObject({
      kategori: expect.any(String) as string,
      en_sik_min_seviye_id: 3,
      en_sik_min_seviye: 'İleri',
    });
    expect(govde.veri[2]?.en_sik_min_seviye_id).toBe(1);
  });

  it('sektor_id filtresi diğer sektörleri dışarıda bırakır; pasif pozisyon sayılmaz (AC-23.4)', async () => {
    const s1 = await sektorEkle(havuz, 'Bir');
    const s2 = await sektorEkle(havuz, 'İki');
    const f1 = await firmaEkle(havuz, { sektorId: s1 });
    const f2 = await firmaEkle(havuz, { sektorId: s2 });
    const y1 = await yetkinlik('Birde');
    const y2 = await yetkinlik('Ikide');
    const yPasif = await yetkinlik('Pasifte');
    await pozisyonlarEkle(f1.firmaId, [[{ yetkinlikId: y1 }]]);
    await pozisyonlarEkle(f1.firmaId, [[{ yetkinlikId: yPasif }]], false);
    await pozisyonlarEkle(f2.firmaId, [[{ yetkinlikId: y2 }]]);

    const govde = govdeOku<TalepYaniti>(
      await koordinatorIst.get(`${TALEP}?sektor_id=${String(s1)}`).expect(200),
    );

    expect(govde.kapsam.aktif_pozisyon_sayisi).toBe(1);
    expect(govde.veri.map((s) => s.yetkinlik)).toEqual(['Birde']);
  });

  it('sektor_id verilmezse tüm sektörler: kapsam.sektor null, sayı tüm aktif pozisyonlar', async () => {
    const s1 = await sektorEkle(havuz);
    const s2 = await sektorEkle(havuz);
    const f1 = await firmaEkle(havuz, { sektorId: s1 });
    const f2 = await firmaEkle(havuz, { sektorId: s2 });
    const pasifFirma = await firmaEkle(havuz, { sektorId: s2, aktif: false });
    const ortak = await yetkinlik('Ortak');
    await pozisyonlarEkle(f1.firmaId, [[{ yetkinlikId: ortak }], []]);
    await pozisyonlarEkle(f2.firmaId, [[{ yetkinlikId: ortak }]]);
    await pozisyonlarEkle(f2.firmaId, [[{ yetkinlikId: ortak }]], false);
    await pozisyonlarEkle(pasifFirma.firmaId, [[{ yetkinlikId: ortak }]]);

    const govde = govdeOku<TalepYaniti>(await koordinatorIst.get(TALEP).expect(200));

    expect(govde.kapsam).toEqual({ sektor: null, aktif_pozisyon_sayisi: 3 });
    expect(govde.veri).toHaveLength(1);
    expect(govde.veri[0]).toMatchObject({ yetkinlik: 'Ortak', pozisyon_sayisi: 2 });
    expect(govde.veri[0]?.oran).toBeCloseTo(66.7, 1);
  });

  it('sektor_id biçim/aralık hatası → 422; var olmayan sektör → 422 sektor_id', async () => {
    for (const sorgu of ['abc', '0', '40000', '1.5', '']) {
      const yanit = await koordinatorIst.get(`${TALEP}?sektor_id=${sorgu}`).expect(422);
      expect(hataGovdesi(yanit).hata.kod).toBe('DOGRULAMA_HATASI');
      expect(Object.keys(hataGovdesi(yanit).hata.alanlar)).toEqual(['sektor_id']);
    }
    const yok = await koordinatorIst.get(`${TALEP}?sektor_id=9999`).expect(422);
    expect(hataGovdesi(yok).hata).toMatchObject({
      kod: 'DOGRULAMA_HATASI',
      alanlar: { sektor_id: 'Seçilen sektör bulunamadı' },
    });
  });

  it('kapsamda aktif pozisyon yok → AKTIF_POZISYON_YOK (genel ve sektör mesajı ayrı)', async () => {
    const genel = govdeOku<TalepYaniti>(await koordinatorIst.get(TALEP).expect(200));
    expect(genel.kapsam).toEqual({ sektor: null, aktif_pozisyon_sayisi: 0 });
    expect(genel.veri).toEqual([]);
    expect(genel.bilgi).toEqual({
      kod: 'AKTIF_POZISYON_YOK',
      mesaj: 'Sistemde aktif pozisyon bulunmuyor.',
    });

    const sektor = await sektorEkle(havuz);
    const sektorlu = govdeOku<TalepYaniti>(
      await koordinatorIst.get(`${TALEP}?sektor_id=${String(sektor)}`).expect(200),
    );
    expect(sektorlu.bilgi?.mesaj).toBe('Bu sektörde aktif pozisyon bulunmuyor.');
  });

  it('aktif pozisyon var ama hiç beklenti yok → YETKINLIK_BEKLENTISI_YOK', async () => {
    const sektor = await sektorEkle(havuz);
    const firma = await firmaEkle(havuz, { sektorId: sektor });
    await pozisyonlarEkle(firma.firmaId, [[]]);

    const govde = govdeOku<TalepYaniti>(await koordinatorIst.get(TALEP).expect(200));

    expect(govde.kapsam.aktif_pozisyon_sayisi).toBe(1);
    expect(govde.veri).toEqual([]);
    expect(govde.bilgi).toEqual({
      kod: 'YETKINLIK_BEKLENTISI_YOK',
      mesaj: MESAJ.rapor.yetkinlikBeklentisiYok,
    });
  });

  it('POST → 405 ve Allow: GET', async () => {
    const yanit = await request(app).post(TALEP).send({}).expect(405);
    expect(yanit.headers.allow).toBe('GET');
  });
});

describe('yol çakışmaları ve mevcut uçların bozulmaması', () => {
  it('GET /sektorler hâlâ 200 (liste)', async () => {
    await sektorEkle(havuz, 'Yazılım');
    const yanit = await koordinatorIst.get('/api/v1/sektorler').expect(200);
    expect(JSON.stringify(yanit.body)).toContain('Yazılım');
  });

  it('POST /sektorler/1/beklenti → 405 (rapor router yakalar), POST /sektorler → 405', async () => {
    const yanit = await request(app).post('/api/v1/sektorler/1/beklenti').send({}).expect(405);
    expect(yanit.headers.allow).toBe('GET');
    await request(app).post('/api/v1/sektorler').send({}).expect(405);
  });

  it('GET /ogrenciler (liste) bozulmadı; /ogrenciler/:id ve /sektorler/:id hâlâ 404 YOL_BULUNAMADI', async () => {
    const koordinator = await koordinatorKur();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: koordinator });
    const liste = await koordinatorIst.get('/api/v1/ogrenciler').expect(200);
    const govde = govdeOku<{ veri: { ogrenci_id: number }[] }>(liste);
    expect(govde.veri.map((o) => o.ogrenci_id)).toEqual([ogrenci]);

    for (const yol of [
      `/api/v1/ogrenciler/${String(ogrenci)}`,
      '/api/v1/sektorler/1',
      '/api/v1/raporlar',
      '/api/v1/ogrenciler/1/sektorler/1',
      '/api/v1/sektorler/1/beklenti/fazla',
    ]) {
      const yanit = await koordinatorIst.get(yol).expect(404);
      expect(hataGovdesi(yanit).hata.kod).toBe('YOL_BULUNAMADI');
    }
  });
});

describe('tutarlı okuma (sözleşme 2.6)', () => {
  it("tutarliOkumaBaslat transaction'ı REPEATABLE READ ve READ ONLY yapar", async () => {
    const client = await havuz.connect();
    try {
      await client.query('BEGIN');
      await tutarliOkumaBaslat(client);
      const izolasyon = await client.query<{ transaction_isolation: string }>(
        'SHOW transaction_isolation',
      );
      const salt = await client.query<{ transaction_read_only: string }>(
        'SHOW transaction_read_only',
      );
      expect(izolasyon.rows[0]?.transaction_isolation).toBe('repeatable read');
      expect(salt.rows[0]?.transaction_read_only).toBe('on');
      // Salt okunur transaction'da yazma 25006 ile reddedilir.
      await expect(
        client.query("INSERT INTO sektor (ad) VALUES ('Yazılamaz')"),
      ).rejects.toMatchObject({
        code: '25006',
      });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('uçlar sonrasında havuz bağlantıları serbest bırakılır (sızıntı yok)', async () => {
    const sektor = await sektorEkle(havuz);
    // Havuz max=10: sızıntı olsaydı 15 ardışık istek bağlantı zaman aşımına düşerdi.
    for (let i = 0; i < 15; i += 1) {
      await koordinatorIst.get(beklentiYolu(sektor)).expect(200);
      await koordinatorIst.get(beklentiYolu(9999)).expect(404);
    }
    expect(havuz.idleCount + havuz.waitingCount).toBeGreaterThanOrEqual(0);
    expect(havuz.totalCount - havuz.idleCount).toBe(0);
  });
});
