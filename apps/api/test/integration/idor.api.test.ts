// #22 PR-3 — Nesne düzeyinde sahiplik (IDOR) negatifleri (docs/api/kimlik-ve-yetki-api.md 6.1, 6.5, 6.6).
//
// Her sahiplik kuralı için "başka öğrencinin / firmanın / koordinatörün kaynağı" denenir. İki şey kanıtlanır:
//  1) Kapsam dışı kaynak 404 alır (yetki 403 değil; varlık sızdırmama) ve yanıt gövdesi, HİÇ OLMAYAN bir
//     kimlikle yapılan aynı isteğin gövdesiyle birebir aynıdır (var/yok ayırt edilemez).
//  2) Saldırı veriyi değiştirmez (yazma uçlarında satırlar önceki hâlinde kalır).
import type { Express } from 'express';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  firmaOturumu,
  koordinatorOturumu,
  ogrenciOturumu,
  oturumlu,
  type OturumluIstemci,
} from '../helpers/oturum.js';
import {
  basvuruEkle,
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

const API = '/api/v1';
const YOK = 999999;

let havuz: Pool;
let app: Express;

interface Dunya {
  // K1: o1, o2; K2: o3. F1: p1 (+ pasif pp1); F2: p2.
  k1: number;
  k2: number;
  o1: number;
  o2: number;
  o3: number;
  f1: number;
  f2: number;
  p1: number;
  pp1: number;
  p2: number;
  yetkinlik: number;
  beklenti: number;
  basvuru1: number; // o1 → p1 (beklemede)
  basvuru3: number; // o3 → p2 (beklemede)
  kabulBasvuru1: number; // o2 → p1 (kabul + staj)
  kabulBasvuru3: number; // o3 → p3 (kabul + staj)
  staj1: number;
  staj2: number;
  oy1: number; // o1'in beyan kaydı
  oy3: number; // o3'ün bekleyen kaydı
  istemci: Record<'o1' | 'o3' | 'f1' | 'f2' | 'k1' | 'k2', OturumluIstemci>;
}

let d: Dunya;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
});
afterAll(async () => {
  await havuz.end();
});

async function tekDeger(metin: string, params: unknown[] = []): Promise<number> {
  const sonuc = await havuz.query<{ n: number }>(metin, params);
  return sonuc.rows[0]?.n ?? -1;
}

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  const k1 = await koordinatorEkle(havuz);
  const k2 = await koordinatorEkle(havuz);
  const o1 = await ogrenciEkle(havuz, { koordinatorId: k1 });
  const o2 = await ogrenciEkle(havuz, { koordinatorId: k1 });
  const o3 = await ogrenciEkle(havuz, { koordinatorId: k2 });
  const sektor = await sektorEkle(havuz);
  const f1 = (await firmaEkle(havuz, { sektorId: sektor })).firmaId;
  const f2 = (await firmaEkle(havuz, { sektorId: sektor })).firmaId;
  const p1 = await pozisyonEkle(havuz, { firmaId: f1, baslik: 'P1' });
  const pp1 = await pozisyonEkle(havuz, { firmaId: f1, baslik: 'PP1', aktif: false });
  const p2 = await pozisyonEkle(havuz, { firmaId: f2, baslik: 'P2' });
  const p3 = await pozisyonEkle(havuz, { firmaId: f2, baslik: 'P3' });
  const kategori = await kategoriEkle(havuz);
  const yetkinlik = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Docker' });
  const yetkinlik2 = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Git' });
  await pozisyonYetkinlikEkle(havuz, { pozisyonId: p1, yetkinlikId: yetkinlik });
  const basvuru1 = await basvuruEkle(havuz, { ogrenciId: o1, pozisyonId: p1 });
  const basvuru3 = await basvuruEkle(havuz, { ogrenciId: o3, pozisyonId: p2 });
  const k1Staj = await stajliBasvuruEkle(havuz, { ogrenciId: o2, pozisyonId: p1 });
  const k2Staj = await stajliBasvuruEkle(havuz, { ogrenciId: o3, pozisyonId: p3 });
  await ogrenciYetkinlikEkle(havuz, { ogrenciId: o1, yetkinlikId: yetkinlik });
  await ogrenciYetkinlikEkle(havuz, {
    ogrenciId: o3,
    yetkinlikId: yetkinlik2,
    koordinatorDurum: 'bekliyor',
  });
  const oy = await havuz.query<{ ogrenci_id: number; id: number }>(
    'SELECT ogrenci_id, ogrenci_yetkinlik_id AS id FROM ogrenci_yetkinlik',
  );
  const oy1 = oy.rows.find((r) => r.ogrenci_id === o1)?.id ?? 0;
  const oy3 = oy.rows.find((r) => r.ogrenci_id === o3)?.id ?? 0;
  d = {
    k1,
    k2,
    o1,
    o2,
    o3,
    f1,
    f2,
    p1,
    pp1,
    p2,
    yetkinlik,
    beklenti: yetkinlik,
    basvuru1,
    basvuru3,
    kabulBasvuru1: k1Staj.basvuruId,
    kabulBasvuru3: k2Staj.basvuruId,
    staj1: k1Staj.stajId,
    staj2: k2Staj.stajId,
    oy1,
    oy3,
    istemci: {
      o1: oturumlu(app, await ogrenciOturumu(havuz, o1)),
      o3: oturumlu(app, await ogrenciOturumu(havuz, o3)),
      f1: oturumlu(app, await firmaOturumu(havuz, f1)),
      f2: oturumlu(app, await firmaOturumu(havuz, f2)),
      k1: oturumlu(app, await koordinatorOturumu(havuz, k1)),
      k2: oturumlu(app, await koordinatorOturumu(havuz, k2)),
    },
  };
});

type Istek = (c: OturumluIstemci) => Promise<import('supertest').Response>;

// Kapsam dışı 404'ün gövdesi, olmayan kimlikle yapılan istekle AYNI olmalıdır.
async function ayniOlmayanlaKarsilastir(saldirgan: Istek, olmayan: Istek, c: OturumluIstemci) {
  const a = await saldirgan(c);
  const b = await olmayan(c);
  expect(a.status).toBe(404);
  expect(b.status).toBe(404);
  expect(a.body).toEqual(b.body);
  return a;
}

describe('firma kaydı: FIRMA_SAHIBI_VEYA_KOORDINATOR', () => {
  it('firma başka firmanın kaydını güncelleyemez, pasifleştiremez, aktifleştiremez (404, olmayanla aynı gövde)', async () => {
    const c = d.istemci.f2;
    for (const [metot, yol, govde] of [
      ['patch', `${API}/firmalar/${String(d.f1)}`, { sehir: 'Hack' }],
      ['delete', `${API}/firmalar/${String(d.f1)}`, undefined],
      ['post', `${API}/firmalar/${String(d.f1)}/aktiflestir`, undefined],
    ] as const) {
      const yok = yol.replace(`/firmalar/${String(d.f1)}`, `/firmalar/${String(YOK)}`);
      const yanit = await ayniOlmayanlaKarsilastir(
        (x) => x[metot](yol).send(govde ?? {}),
        (x) => x[metot](yok).send(govde ?? {}),
        c,
      );
      expect(hataGovdesi(yanit).hata.mesaj).toBe('Firma bulunamadı');
    }
    expect(await tekDeger("SELECT count(*)::int AS n FROM firma WHERE sehir = 'Hack'")).toBe(0);
    expect(
      await tekDeger(
        'SELECT count(*)::int AS n FROM kullanici k JOIN firma f USING (kullanici_id) WHERE f.firma_id = $1 AND k.aktif_mi',
        [d.f1],
      ),
    ).toBe(1);
  });

  it('firma kendi kaydını güncelleyebilir; koordinatör herhangi bir firmayı güncelleyebilir (pozitif kontrol)', async () => {
    await d.istemci.f1
      .patch(`${API}/firmalar/${String(d.f1)}`)
      .send({ sehir: 'İzmir' })
      .expect(200);
    await d.istemci.k2
      .patch(`${API}/firmalar/${String(d.f2)}`)
      .send({ sehir: 'Bursa' })
      .expect(200);
  });
});

describe('pozisyon: FIRMA_SAHIBI (pozisyon.firma_id, kilit sonrası)', () => {
  it('başka firmanın pozisyonu ve beklentileri değiştirilemez, silinemez (404 "Pozisyon bulunamadı")', async () => {
    const c = d.istemci.f2;
    const p = String(d.p1);
    const y = String(d.beklenti);
    const istekler: [string, string, object][] = [
      ['patch', `${API}/pozisyonlar/${p}`, { baslik: 'Ele geçirildi' }],
      ['delete', `${API}/pozisyonlar/${p}`, {}],
      [
        'post',
        `${API}/pozisyonlar/${p}/yetkinlikler`,
        { yetkinlik_id: d.yetkinlik, min_seviye_id: 1 },
      ],
      ['patch', `${API}/pozisyonlar/${p}/yetkinlikler/${y}`, { onem: 'tercih' }],
      ['delete', `${API}/pozisyonlar/${p}/yetkinlikler/${y}`, {}],
    ];
    for (const [metot, yol, govde] of istekler) {
      const yanit = await ayniOlmayanlaKarsilastir(
        (x) => x[metot as 'patch'](yol).send(govde),
        (x) =>
          x[metot as 'patch'](yol.replace(`/pozisyonlar/${p}`, `/pozisyonlar/${String(YOK)}`)).send(
            govde,
          ),
        c,
      );
      expect(hataGovdesi(yanit).hata.mesaj).toBe('Pozisyon bulunamadı');
    }
    const p1 = await havuz.query<{ baslik: string; aktif_mi: boolean }>(
      'SELECT baslik, aktif_mi FROM pozisyon WHERE pozisyon_id = $1',
      [d.p1],
    );
    expect(p1.rows[0]).toEqual({ baslik: 'P1', aktif_mi: true });
    expect(
      await tekDeger('SELECT count(*)::int AS n FROM pozisyon_yetkinlik WHERE pozisyon_id = $1', [
        d.p1,
      ]),
    ).toBe(1);
  });

  it('başka firmanın PASİF pozisyonu 409 ile varlığını sızdırmaz: yine 404', async () => {
    await ayniOlmayanlaKarsilastir(
      (x) => x.patch(`${API}/pozisyonlar/${String(d.pp1)}`).send({ baslik: 'X' }),
      (x) => x.patch(`${API}/pozisyonlar/${String(YOK)}`).send({ baslik: 'X' }),
      d.istemci.f2,
    );
    // Sahibi için aynı istek 409 (pasif pozisyon değiştirilemez): fark yalnızca sahibe görünür.
    await d.istemci.f1
      .patch(`${API}/pozisyonlar/${String(d.pp1)}`)
      .send({ baslik: 'X' })
      .expect(409);
  });

  it('pozisyon her zaman oturumdaki firmaya açılır; gövdede firma_id 422', async () => {
    const yanit = await d.istemci.f2
      .post(`${API}/pozisyonlar`)
      .send({ baslik: 'Yeni', pozisyon_turu: 'staj', calisma_sekli: 'uzaktan' })
      .expect(201);
    expect(govdeOku<{ firma_id: number }>(yanit).firma_id).toBe(d.f2);
    await d.istemci.f2
      .post(`${API}/pozisyonlar`)
      .send({ baslik: 'Y2', pozisyon_turu: 'staj', calisma_sekli: 'uzaktan', firma_id: d.f1 })
      .expect(422);
  });
});

describe('başvuru: okuma kapsamı, geri çekme (öğrenci), reddetme (firma)', () => {
  const idler = (yanit: import('supertest').Response): number[] =>
    govdeOku<{ veri: { basvuru_id: number }[] }>(yanit)
      .veri.map((b) => b.basvuru_id)
      .sort((a, b) => a - b);

  it('GET /basvurular: öğrenci yalnızca kendini, firma yalnızca kendi pozisyonlarına geleni, koordinatör yalnızca bağlı öğrencilerini görür', async () => {
    expect(idler(await d.istemci.o1.get(`${API}/basvurular`).expect(200))).toEqual([d.basvuru1]);
    expect(idler(await d.istemci.f1.get(`${API}/basvurular`).expect(200))).toEqual(
      [d.basvuru1, d.kabulBasvuru1].sort((a, b) => a - b),
    );
    expect(idler(await d.istemci.k2.get(`${API}/basvurular`).expect(200))).toEqual(
      [d.basvuru3, d.kabulBasvuru3].sort((a, b) => a - b),
    );
  });

  it('kapsam dışı kimlikle filtrelenen liste boş döner, hata vermez', async () => {
    const baskasi = await d.istemci.o1
      .get(`${API}/basvurular?ogrenci_id=${String(d.o3)}`)
      .expect(200);
    expect(idler(baskasi)).toEqual([]);
    const firma = await d.istemci.f1.get(`${API}/basvurular?firma_id=${String(d.f2)}`).expect(200);
    expect(idler(firma)).toEqual([]);
    const koord = await d.istemci.k1
      .get(`${API}/basvurular?ogrenci_id=${String(d.o3)}`)
      .expect(200);
    expect(idler(koord)).toEqual([]);
  });

  it('GET /basvurular/:id: kapsam dışı 404 ve olmayanla aynı gövde (öğrenci, firma, koordinatör)', async () => {
    const hedef = `${API}/basvurular/${String(d.basvuru3)}`;
    const yok = `${API}/basvurular/${String(YOK)}`;
    for (const c of [d.istemci.o1, d.istemci.f1, d.istemci.k1]) {
      await ayniOlmayanlaKarsilastir(
        (x) => x.get(hedef),
        (x) => x.get(yok),
        c,
      );
    }
    await d.istemci.o3.get(hedef).expect(200);
    await d.istemci.f2.get(hedef).expect(200);
    await d.istemci.k2.get(hedef).expect(200);
  });

  it('başka öğrencinin başvurusu geri çekilemez; durumu (kabul) 409 ile sızmaz', async () => {
    for (const hedef of [d.basvuru1, d.kabulBasvuru1]) {
      await ayniOlmayanlaKarsilastir(
        (x) => x.post(`${API}/basvurular/${String(hedef)}/geri-cek`).send({}),
        (x) => x.post(`${API}/basvurular/${String(YOK)}/geri-cek`).send({}),
        d.istemci.o3,
      );
    }
    expect(
      await tekDeger("SELECT count(*)::int AS n FROM basvuru WHERE durum = 'geri_cekildi'"),
    ).toBe(0);
  });

  it('başka firmanın pozisyonuna gelen başvuru reddedilemez; başvuru beklemede kalır', async () => {
    await ayniOlmayanlaKarsilastir(
      (x) => x.post(`${API}/basvurular/${String(d.basvuru1)}/reddet`).send({ karar_aciklama: 'x' }),
      (x) => x.post(`${API}/basvurular/${String(YOK)}/reddet`).send({ karar_aciklama: 'x' }),
      d.istemci.f2,
    );
    expect(await tekDeger("SELECT count(*)::int AS n FROM basvuru WHERE durum = 'ret'")).toBe(0);
  });

  it('başvuran her zaman oturumdaki öğrencidir; gövdede ogrenci_id 422', async () => {
    const yanit = await d.istemci.o1
      .post(`${API}/basvurular`)
      .send({ ogrenci_id: d.o3, pozisyon_id: d.p2 })
      .expect(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ogrenci_id: 'Bu alan kabul edilmez' });
    const olusan = await d.istemci.o1
      .post(`${API}/basvurular`)
      .send({ pozisyon_id: d.p2 })
      .expect(201);
    expect(govdeOku<{ ogrenci: { ogrenci_id: number } }>(olusan).ogrenci.ogrenci_id).toBe(d.o1);
  });
});

describe('staj: okuma kapsamı, kabul ve güncelleme (firma)', () => {
  it('GET /stajlar/:id: kapsam dışı 404 ve olmayanla aynı gövde; liste kapsamlıdır', async () => {
    const hedef = `${API}/stajlar/${String(d.staj2)}`;
    const yok = `${API}/stajlar/${String(YOK)}`;
    for (const c of [d.istemci.f1, d.istemci.k1, d.istemci.o1]) {
      await ayniOlmayanlaKarsilastir(
        (x) => x.get(hedef),
        (x) => x.get(yok),
        c,
      );
    }
    const f1 = govdeOku<{ veri: { staj_id: number }[] }>(
      await d.istemci.f1.get(`${API}/stajlar`).expect(200),
    );
    expect(f1.veri.map((s) => s.staj_id)).toEqual([d.staj1]);
    const k2 = govdeOku<{ veri: { staj_id: number }[] }>(
      await d.istemci.k2.get(`${API}/stajlar`).expect(200),
    );
    expect(k2.veri.map((s) => s.staj_id)).toEqual([d.staj2]);
    const bos = govdeOku<{ veri: unknown[] }>(
      await d.istemci.k1.get(`${API}/stajlar?ogrenci_id=${String(d.o3)}`).expect(200),
    );
    expect(bos.veri).toEqual([]);
  });

  it('başka firmanın stajı güncellenemez (404); durumu 409 ile sızmaz', async () => {
    await ayniOlmayanlaKarsilastir(
      (x) => x.patch(`${API}/stajlar/${String(d.staj1)}`).send({ durum: 'iptal' }),
      (x) => x.patch(`${API}/stajlar/${String(YOK)}`).send({ durum: 'iptal' }),
      d.istemci.f2,
    );
    expect(await tekDeger("SELECT count(*)::int AS n FROM staj WHERE durum = 'iptal'")).toBe(0);
  });

  it('başka firmanın başvurusu kabul edilemez: var olmayan başvuruyla AYNI 422 yanıtı; başvuru beklemede kalır', async () => {
    const a = await d.istemci.f2
      .post(`${API}/stajlar`)
      .send({ basvuru_id: d.basvuru1, baslangic_tarihi: '2027-02-01' });
    const b = await d.istemci.f2
      .post(`${API}/stajlar`)
      .send({ basvuru_id: YOK, baslangic_tarihi: '2027-02-01' });
    expect(a.status).toBe(422);
    expect(a.body).toEqual(b.body);
    expect(await tekDeger("SELECT count(*)::int AS n FROM basvuru WHERE durum = 'kabul'")).toBe(2);
  });
});

describe('öğrenci yetkinlik kayıtları: öğrenci kendisi / bağlı koordinatör', () => {
  const kayitlar = (o: number): string => `${API}/ogrenciler/${String(o)}/yetkinlikler`;

  it('başka öğrencinin kayıtları listelenemez/okunamaz (öğrenci ve başka koordinatör): 404 "Öğrenci bulunamadı"', async () => {
    for (const c of [d.istemci.o1, d.istemci.k2]) {
      const yanit = await ayniOlmayanlaKarsilastir(
        (x) => x.get(kayitlar(c === d.istemci.o1 ? d.o3 : d.o1)),
        (x) => x.get(kayitlar(YOK)),
        c,
      );
      expect(hataGovdesi(yanit).hata.mesaj).toBe('Öğrenci bulunamadı');
    }
    await ayniOlmayanlaKarsilastir(
      (x) => x.get(`${kayitlar(d.o3)}/${String(d.oy3)}`),
      (x) => x.get(`${kayitlar(YOK)}/${String(d.oy3)}`),
      d.istemci.o1,
    );
  });

  it('başka öğrenci adına kayıt eklenemez, silinemez, onaya gönderilemez; kayıtlar değişmez', async () => {
    const once = await tekDeger('SELECT count(*)::int AS n FROM ogrenci_yetkinlik');
    for (const [metot, yol, govde] of [
      ['post', kayitlar(d.o3), { yetkinlik_id: d.yetkinlik, seviye_id: 1 }],
      ['delete', `${kayitlar(d.o3)}/${String(d.oy3)}`, {}],
      ['post', `${kayitlar(d.o3)}/onaya-gonder`, {}],
    ] as const) {
      const yanit = await d.istemci.o1[metot](yol).send(govde).expect(404);
      expect(hataGovdesi(yanit).hata.mesaj).toBe('Öğrenci bulunamadı');
    }
    expect(await tekDeger('SELECT count(*)::int AS n FROM ogrenci_yetkinlik')).toBe(once);
    expect(
      await tekDeger(
        "SELECT count(*)::int AS n FROM ogrenci_yetkinlik WHERE koordinator_durum = 'bekliyor'",
      ),
    ).toBe(1);
  });

  it('koordinatör bağlı olmadığı öğrencinin kayıtlarını toplu onaylayamaz; bekleyen kuyruğunu okuyamaz', async () => {
    await ayniOlmayanlaKarsilastir(
      (x) => x.post(`${kayitlar(d.o3)}/tumunu-onayla`).send({}),
      (x) => x.post(`${kayitlar(YOK)}/tumunu-onayla`).send({}),
      d.istemci.k1,
    );
    expect(
      await tekDeger(
        "SELECT count(*)::int AS n FROM ogrenci_yetkinlik WHERE koordinator_durum = 'onaylandi'",
      ),
    ).toBe(0);
    const yanit = await ayniOlmayanlaKarsilastir(
      (x) => x.get(`${API}/koordinatorler/${String(d.k2)}/bekleyen-onaylar`),
      (x) => x.get(`${API}/koordinatorler/${String(YOK)}/bekleyen-onaylar`),
      d.istemci.k1,
    );
    expect(hataGovdesi(yanit).hata.mesaj).toBe('Koordinatör bulunamadı');
  });

  it('başka koordinatörün öğrencisinin kaydı onaylanamaz, reddedilemez, geri alınamaz (404, kayıt değişmez)', async () => {
    for (const islem of ['onayla', 'reddet', 'geri-al']) {
      await ayniOlmayanlaKarsilastir(
        (x) =>
          x
            .post(`${API}/ogrenci-yetkinlikleri/${String(d.oy3)}/${islem}`)
            .send(islem === 'reddet' ? { aciklama: 'x' } : {}),
        (x) =>
          x
            .post(`${API}/ogrenci-yetkinlikleri/${String(YOK)}/${islem}`)
            .send(islem === 'reddet' ? { aciklama: 'x' } : {}),
        d.istemci.k1,
      );
    }
    const durum = await havuz.query<{ koordinator_durum: string }>(
      'SELECT koordinator_durum FROM ogrenci_yetkinlik WHERE ogrenci_yetkinlik_id = $1',
      [d.oy3],
    );
    expect(durum.rows[0]?.koordinator_durum).toBe('bekliyor');
    await d.istemci.k2
      .post(`${API}/ogrenci-yetkinlikleri/${String(d.oy3)}/onayla`)
      .send({})
      .expect(200);
  });
});

describe('rapor ve öğrenci listesi', () => {
  it('karşılaştırma: başka öğrenci (öğrenci rolü) ve bağlı olmayan öğrenci (koordinatör) 404 "Öğrenci bulunamadı"', async () => {
    const sektor = await havuz.query<{ sektor_id: number }>('SELECT sektor_id FROM sektor LIMIT 1');
    const s = String(sektor.rows[0]?.sektor_id ?? 1);
    const yol = (o: number): string =>
      `${API}/ogrenciler/${String(o)}/sektorler/${s}/karsilastirma`;
    await ayniOlmayanlaKarsilastir(
      (x) => x.get(yol(d.o3)),
      (x) => x.get(yol(YOK)),
      d.istemci.o1,
    );
    await ayniOlmayanlaKarsilastir(
      (x) => x.get(yol(d.o3)),
      (x) => x.get(yol(YOK)),
      d.istemci.k1,
    );
    await d.istemci.o1.get(yol(d.o1)).expect(200);
    await d.istemci.k2.get(yol(d.o3)).expect(200);
  });

  it('GET /ogrenciler?koordinator_id=<başka> yok sayılır (regresyon): yalnızca oturumdaki koordinatörün öğrencileri', async () => {
    const yanit = await d.istemci.k1
      .get(`${API}/ogrenciler?koordinator_id=${String(d.k2)}`)
      .expect(200);
    const idler = govdeOku<{ veri: { ogrenci_id: number }[] }>(yanit)
      .veri.map((o) => o.ogrenci_id)
      .sort((a, b) => a - b);
    expect(idler).toEqual([d.o1, d.o2]);
  });
});
