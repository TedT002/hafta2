// Pozisyon arama, şehir listesi ve detay uç noktaları (API belgesi Bölüm 3; AK-31..AK-34).
// Gerçek PostgreSQL ve Supertest. Veri seed'e değil fixture'lara bağlıdır; F-1..F-4 senaryolarının
// fixture karşılıkları burada kurulur.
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
import { govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  firmaEkle,
  koordinatorEkle,
  kategoriEkle,
  pozisyonEkle,
  pozisyonYetkinlikEkle,
  sektorEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';

const YOL = '/api/v1/pozisyonlar';

interface OzetYanit {
  pozisyon_id: number;
  baslik: string;
  pozisyon_turu: string;
  calisma_sekli: string;
  sehir: string | null;
  olusturma_tarihi: string;
  firma: { firma_id: number; ad: string };
  sektor: { sektor_id: number; ad: string };
  yetkinlikler: { yetkinlik_id: number; ad: string; onem: string }[];
}

interface ListeYaniti {
  veri: OzetYanit[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

interface DetayYaniti {
  pozisyon_id: number;
  baslik: string;
  aciklama: string | null;
  firma: { firma_id: number; ad: string; sehir: string | null };
  sektor: { sektor_id: number; ad: string };
  beklentiler: {
    yetkinlik_id: number;
    yetkinlik: string;
    kategori: string;
    min_seviye_id: number;
    min_seviye: string;
    min_onay_duzeyi_id: number;
    min_onay_duzeyi: string;
    onem: string;
  }[];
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

async function listele(sorgu: string): Promise<ListeYaniti> {
  const yanit = await koordinator.get(`${YOL}${sorgu}`).expect(200);
  return govdeOku<ListeYaniti>(yanit);
}

function basliklar(liste: ListeYaniti): string[] {
  return liste.veri.map((p) => p.baslik);
}

describe('GET /pozisyonlar — filtre senaryoları (F-1..F-4)', () => {
  it('F-1: sektör filtresi yalnızca o sektörün aktif pozisyonlarını döner; pasif pozisyon ve pasif firma yoktur', async () => {
    const yazilim = await sektorEkle(havuz, 'Yazılım Test');
    const saglik = await sektorEkle(havuz, 'Sağlık Test');
    const aktifFirma = await firmaEkle(havuz, { sektorId: yazilim });
    const pasifFirma = await firmaEkle(havuz, { sektorId: yazilim, aktif: false });
    const saglikFirma = await firmaEkle(havuz, { sektorId: saglik });
    await pozisyonEkle(havuz, { firmaId: aktifFirma.firmaId, baslik: 'Aktif Yazılım' });
    await pozisyonEkle(havuz, { firmaId: aktifFirma.firmaId, baslik: 'Pasif İlan', aktif: false });
    await pozisyonEkle(havuz, { firmaId: pasifFirma.firmaId, baslik: 'Pasif Firma İlanı' });
    await pozisyonEkle(havuz, { firmaId: saglikFirma.firmaId, baslik: 'Sağlık İlanı' });

    const liste = await listele(`?sektor_id=${String(yazilim)}`);

    expect(basliklar(liste)).toEqual(['Aktif Yazılım']);
    expect(liste.sayfalama.toplam).toBe(1);
    expect(liste.veri[0]?.sektor).toEqual({ sektor_id: yazilim, ad: 'Yazılım Test' });
  });

  it('F-2: yetkinlik + seviye — eşit seviye dahil, üst seviye bekleyen pozisyon hariç', async () => {
    const kategori = await kategoriEkle(havuz);
    const python = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Python' });
    const firma = await firmaEkle(havuz);
    const baslangic = await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Python Başlangıç',
    });
    const orta = await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Python Orta' });
    const ileri = await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Python İleri' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Beklentisiz' });
    // Karışık beklenti: Python İleri (3) + Java Başlangıç (1). "Python + seviye 1" sorgusunda bu
    // pozisyon DÖNMEMELİ: yetkinlik ve seviye AYNI beklenti satırında aranır; satırlar arası
    // çapraz eşleşme (Python var, seviye 1 de başka satırda var) yanlış pozitif üretirdi.
    const java = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Java' });
    const karisik = await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Karışık' });
    await pozisyonYetkinlikEkle(havuz, {
      pozisyonId: karisik,
      yetkinlikId: python,
      minSeviyeId: 3,
    });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId: karisik, yetkinlikId: java, minSeviyeId: 1 });
    for (const [pozisyonId, minSeviyeId] of [
      [baslangic, 1],
      [orta, 2],
      [ileri, 3],
    ] as const) {
      await pozisyonYetkinlikEkle(havuz, { pozisyonId, yetkinlikId: python, minSeviyeId });
    }

    const orta2 = await listele(`?yetkinlik_id=${String(python)}&seviye_id=2`);
    expect(basliklar(orta2).sort()).toEqual(['Python Başlangıç', 'Python Orta']);

    const ileri3 = await listele(`?yetkinlik_id=${String(python)}&seviye_id=3`);
    expect(basliklar(ileri3).sort()).toEqual(
      ['Karışık', 'Python Başlangıç', 'Python İleri', 'Python Orta'].sort(),
    );

    const baslangic1 = await listele(`?yetkinlik_id=${String(python)}&seviye_id=1`);
    expect(basliklar(baslangic1)).toEqual(['Python Başlangıç']);

    // Java için seviye 1 yeterlidir: karışık pozisyon yalnızca burada dönmelidir.
    const java1 = await listele(`?yetkinlik_id=${String(java)}&seviye_id=1`);
    expect(basliklar(java1)).toEqual(['Karışık']);

    // Seviye verilmezse yalnızca yetkinliğin var olması aranır.
    const seviyesiz = await listele(`?yetkinlik_id=${String(python)}`);
    expect(seviyesiz.sayfalama.toplam).toBe(4);
  });

  it('F-3: firma + çalışma şekli + şehir birlikte (AND) uygulanır', async () => {
    const firma = await firmaEkle(havuz);
    const diger = await firmaEkle(havuz);
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Go',
      calismaSekli: 'hibrit',
      sehir: 'İstanbul',
    });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Node',
      calismaSekli: 'hibrit',
      sehir: 'İstanbul',
    });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Uzaktan',
      calismaSekli: 'uzaktan',
      sehir: null,
    });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Ankara Hibrit',
      calismaSekli: 'hibrit',
      sehir: 'Ankara',
    });
    await pozisyonEkle(havuz, {
      firmaId: diger.firmaId,
      baslik: 'Başka Firma',
      calismaSekli: 'hibrit',
      sehir: 'İstanbul',
    });

    const liste = await listele(
      `?firma_id=${String(firma.firmaId)}&calisma_sekli=hibrit&sehir=${encodeURIComponent('İstanbul')}`,
    );

    expect(basliklar(liste).sort()).toEqual(['Go', 'Node']);
    expect(liste.sayfalama.toplam).toBe(2);
  });

  it('F-4: eşleşme yoksa boş liste ve toplam 0 (hata değil)', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, calismaSekli: 'hibrit' });

    const liste = await listele(
      `?sektor_id=${String(firma.sektorId)}&calisma_sekli=uzaktan&pozisyon_turu=giris_seviyesi`,
    );

    expect(liste.veri).toEqual([]);
    expect(liste.sayfalama).toEqual({ limit: 20, offset: 0, toplam: 0 });
  });

  it('var olmayan sektör, firma ve yetkinlik boş liste döner (422 değil)', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId });

    expect((await listele('?sektor_id=30000')).veri).toEqual([]);
    expect((await listele('?firma_id=2000000')).veri).toEqual([]);
    expect((await listele('?yetkinlik_id=30000&seviye_id=1')).veri).toEqual([]);
  });

  it('pozisyon türü filtresi çalışır', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Staj', pozisyonTuru: 'staj' });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Giriş',
      pozisyonTuru: 'giris_seviyesi',
    });

    expect(basliklar(await listele('?pozisyon_turu=giris_seviyesi'))).toEqual(['Giriş']);
  });
});

describe('GET /pozisyonlar — aktiflik, sıralama, sayfalama ve yetkinlikler', () => {
  it('pasif pozisyon ve pasif firmanın pozisyonu hiçbir filtre kombinasyonunda dönmez', async () => {
    const kategori = await kategoriEkle(havuz);
    const yetkinlik = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const pasifFirma = await firmaEkle(havuz, { aktif: false });
    const firma = await firmaEkle(havuz);
    const aktifBaslik = 'Görünür Test İlanı';
    const aktifPoz = await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: aktifBaslik });
    const pasifFirmaPoz = await pozisyonEkle(havuz, {
      firmaId: pasifFirma.firmaId,
      baslik: 'Pasif Firma Pozisyonu',
    });
    const pasifPoz = await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Pasif Pozisyon',
      aktif: false,
    });
    for (const pozisyonId of [aktifPoz, pasifFirmaPoz, pasifPoz]) {
      await pozisyonYetkinlikEkle(havuz, { pozisyonId, yetkinlikId: yetkinlik });
    }

    // Pozitif kontrol: her kombinasyonda YALNIZCA aktif pozisyon döner. Sorgu her koşulda boş
    // dönseydi "boş liste" beklentisi yanlışlıkla geçerdi; toEqual([aktifBaslik]) bunu yakalar.
    const beklenen = [aktifBaslik];
    expect(basliklar(await listele(''))).toEqual(beklenen);
    expect(basliklar(await listele(`?firma_id=${String(firma.firmaId)}`))).toEqual(beklenen);
    expect(basliklar(await listele(`?yetkinlik_id=${String(yetkinlik)}`))).toEqual(beklenen);
    expect(basliklar(await listele('?ara=Görünür'))).toEqual(beklenen);
    // Pasif firma/pozisyon doğrudan hedeflendiğinde de görünmez.
    expect((await listele(`?firma_id=${String(pasifFirma.firmaId)}`)).veri).toEqual([]);
    expect((await listele('?ara=Pasif')).veri).toEqual([]);
  });

  it('en yeni ilan önce gelir; eşit tarihte pozisyon_id azalan', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Eski',
      olusturmaTarihi: '2026-01-01T00:00:00Z',
    });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Yeni',
      olusturmaTarihi: '2026-03-01T00:00:00Z',
    });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Aynı A',
      olusturmaTarihi: '2026-02-01T00:00:00Z',
    });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Aynı B',
      olusturmaTarihi: '2026-02-01T00:00:00Z',
    });

    expect(basliklar(await listele(''))).toEqual(['Yeni', 'Aynı B', 'Aynı A', 'Eski']);
  });

  it('toplam filtreli sayıdır; limit/offset sayfalar', async () => {
    const firma = await firmaEkle(havuz);
    for (let i = 1; i <= 5; i++) {
      await pozisyonEkle(havuz, {
        firmaId: firma.firmaId,
        baslik: `İlan ${String(i)}`,
        olusturmaTarihi: `2026-02-0${String(i)}T00:00:00Z`,
      });
    }

    const ilk = await listele('?limit=2&offset=0');
    const ikinci = await listele('?limit=2&offset=2');
    expect(basliklar(ilk)).toEqual(['İlan 5', 'İlan 4']);
    expect(basliklar(ikinci)).toEqual(['İlan 3', 'İlan 2']);
    expect(ilk.sayfalama).toEqual({ limit: 2, offset: 0, toplam: 5 });
    expect((await listele('?limit=2&offset=10')).veri).toEqual([]);
  });

  it('yetkinlikler önce zorunlu sonra tercih, her grupta ada göre; beklentisiz pozisyonda boş dizi', async () => {
    const kategori = await kategoriEkle(havuz);
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Beklentili' });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Beklentisiz',
      olusturmaTarihi: '2020-01-01T00:00:00Z',
    });
    const adlar: [string, 'zorunlu' | 'tercih'][] = [
      ['Zeta', 'zorunlu'],
      ['Alfa', 'tercih'],
      ['Beta', 'zorunlu'],
      ['Gama', 'tercih'],
    ];
    for (const [ad, onem] of adlar) {
      const yetkinlikId = await yetkinlikEkle(havuz, { kategoriId: kategori, ad });
      await pozisyonYetkinlikEkle(havuz, { pozisyonId: poz, yetkinlikId, onem });
    }

    const liste = await listele('');
    const beklentili = liste.veri.find((p) => p.baslik === 'Beklentili');
    expect(beklentili?.yetkinlikler.map((y) => `${y.ad}:${y.onem}`)).toEqual([
      'Beta:zorunlu',
      'Zeta:zorunlu',
      'Alfa:tercih',
      'Gama:tercih',
    ]);
    expect(liste.veri.find((p) => p.baslik === 'Beklentisiz')?.yetkinlikler).toEqual([]);
  });

  it('yetkinlik filtresi açıkken de pozisyonun TÜM yetkinlikleri döner (filtre yalnızca eleme yapar)', async () => {
    const kategori = await kategoriEkle(havuz);
    const a = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'A-Beceri' });
    const b = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'B-Beceri' });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId: poz, yetkinlikId: a });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId: poz, yetkinlikId: b });

    const liste = await listele(`?yetkinlik_id=${String(a)}`);
    expect(liste.veri[0]?.yetkinlikler.map((y) => y.ad)).toEqual(['A-Beceri', 'B-Beceri']);
  });

  it('DTO alanları sözleşmeyle aynıdır (firma/sektor iç içe, ISO tarih, uzaktanda sehir null)', async () => {
    const firma = await firmaEkle(havuz, { ad: 'Test Firma A.Ş.' });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Uzaktan İlan',
      calismaSekli: 'uzaktan',
      sehir: null,
      olusturmaTarihi: '2026-02-26T06:00:00Z',
    });

    const [poz] = (await listele('')).veri;
    expect(poz).toMatchObject({
      baslik: 'Uzaktan İlan',
      pozisyon_turu: 'staj',
      calisma_sekli: 'uzaktan',
      sehir: null,
      olusturma_tarihi: '2026-02-26T06:00:00.000Z',
      firma: { firma_id: firma.firmaId, ad: 'Test Firma A.Ş.' },
    });
    expect(Object.keys(poz ?? {}).sort()).toEqual(
      [
        'baslik',
        'calisma_sekli',
        'firma',
        'olusturma_tarihi',
        'pozisyon_id',
        'pozisyon_turu',
        'sehir',
        'sektor',
        'yetkinlikler',
      ].sort(),
    );
  });
});

describe('GET /pozisyonlar — metin araması ve güvenlik', () => {
  it('ara: büyük/küçük harf duyarsız, Türkçe ve ASCII karşılıklarını bulur', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'İletişim Uzmanı' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'CI/CD Mühendisi' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Backend Stajyeri' });

    expect(basliklar(await listele(`?ara=${encodeURIComponent('iletişim')}`))).toEqual([
      'İletişim Uzmanı',
    ]);
    expect(basliklar(await listele('?ara=ci%2Fcd'))).toEqual(['CI/CD Mühendisi']);
    expect(basliklar(await listele('?ara=BACKEND'))).toEqual(['Backend Stajyeri']);
  });

  it('ara içindeki % ve _ düz karakter olarak aranır', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Yüzde%Uzmanı' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Alt_Çizgi Uzmanı' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'AltXÇizgi Uzmanı' });

    expect(basliklar(await listele('?ara=%25'))).toEqual(['Yüzde%Uzmanı']);
    expect(basliklar(await listele('?ara=t_%C3%87'))).toEqual(['Alt_Çizgi Uzmanı']);
  });

  it('SQL enjeksiyon denemesi sonuçsuz ve hatasızdır (ara ve sehir)', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId });

    expect((await listele(`?ara=${encodeURIComponent("' OR '1'='1")}`)).veri).toEqual([]);
    expect((await listele(`?sehir=${encodeURIComponent("' OR '1'='1")}`)).veri).toEqual([]);
    expect(
      (await listele(`?ara=${encodeURIComponent("'; DROP TABLE pozisyon; --")}`)).veri,
    ).toEqual([]);
    // Tablo hâlâ yerinde.
    expect((await listele('')).sayfalama.toplam).toBe(1);
  });

  it('sehir tam eşleşmedir (alt dize değil)', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, sehir: 'İstanbul' });

    expect((await listele(`?sehir=${encodeURIComponent('İstanbul')}`)).veri).toHaveLength(1);
    expect((await listele(`?sehir=${encodeURIComponent('İstan')}`)).veri).toHaveLength(0);
  });
});

describe('GET /pozisyonlar — doğrulama hataları', () => {
  async function hataAl(
    sorgu: string,
  ): Promise<{ durum: number; kod: string; alanlar: Record<string, string> }> {
    const yanit = await koordinator.get(`${YOL}${sorgu}`);
    const govde = hataGovdesi(yanit).hata;
    return { durum: yanit.status, kod: govde.kod, alanlar: govde.alanlar };
  }

  it('seviye_id yalnız verilirse 422 ve alan seviye_id', async () => {
    const sonuc = await hataAl('?seviye_id=2');
    expect(sonuc.durum).toBe(422);
    expect(sonuc.kod).toBe('DOGRULAMA_HATASI');
    expect(sonuc.alanlar).toEqual({ seviye_id: MESAJ.pozisyon.seviyeIcinYetkinlikGerekli });
  });

  it.each([
    ['calisma_sekli=bilinmeyen', 'calisma_sekli'],
    ['pozisyon_turu=tam_zamanli', 'pozisyon_turu'],
  ])('%s → 422 Geçersiz değer', async (sorgu, alan) => {
    const sonuc = await hataAl(`?${sorgu}`);
    expect(sonuc.durum).toBe(422);
    expect(sonuc.alanlar).toEqual({ [alan]: MESAJ.alan.gecersizDeger });
  });

  it.each([
    ['limit=101', 'limit'],
    ['limit=0', 'limit'],
    ['offset=-1', 'offset'],
    ['sektor_id=0', 'sektor_id'],
    ['sektor_id=32768', 'sektor_id'],
    ['sektor_id=1.5', 'sektor_id'],
    ['firma_id=abc', 'firma_id'],
    ['yetkinlik_id=1&seviye_id=4', 'seviye_id'],
    ['sehir=', 'sehir'],
    ['sehir=%20%20', 'sehir'],
    ['ara=', 'ara'],
    [`ara=${'a'.repeat(101)}`, 'ara'],
  ])('%s → 422 ve alan %s', async (sorgu, alan) => {
    const sonuc = await hataAl(`?${sorgu}`);
    expect(sonuc.durum).toBe(422);
    expect(Object.keys(sonuc.alanlar)).toContain(alan);
  });

  it('sehir 51 karakter → 422', async () => {
    expect((await hataAl(`?sehir=${'a'.repeat(51)}`)).durum).toBe(422);
  });

  it('tanımsız sorgu parametresi yok sayılır', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    expect((await listele('?bilinmeyen=1')).veri).toHaveLength(1);
  });
});

describe('GET /pozisyonlar/sehirler', () => {
  it('aktif pozisyonlardaki şehirleri tekrarsız ve sıralı döner; pasif pozisyon/firma şehri, boş şehir yoktur', async () => {
    const firma = await firmaEkle(havuz);
    const pasifFirma = await firmaEkle(havuz, { aktif: false });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'A1', sehir: 'Konya' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'A2', sehir: 'Konya' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'A3', sehir: 'Ankara' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'A4', sehir: null });
    await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'A5',
      sehir: 'Bursa',
      aktif: false,
    });
    await pozisyonEkle(havuz, { firmaId: pasifFirma.firmaId, baslik: 'A6', sehir: 'İzmir' });

    const yanit = await koordinator.get(`${YOL}/sehirler`).expect(200);

    expect(govdeOku<{ veri: string[] }>(yanit)).toEqual({ veri: ['Ankara', 'Konya'] });
  });

  it('pozisyon yoksa boş liste; /:id ile çakışmaz (400 değil 200)', async () => {
    const yanit = await koordinator.get(`${YOL}/sehirler`).expect(200);
    expect(govdeOku<{ veri: string[] }>(yanit).veri).toEqual([]);
  });

  it('POST → 405 ve Allow: GET', async () => {
    const yanit = await koordinator.post(`${YOL}/sehirler`).expect(405);
    expect(yanit.headers.allow).toBe('GET');
  });
});

describe('GET /pozisyonlar/:id', () => {
  it('aktif pozisyon: başlık, firma, sektör ve beklentiler (zorunlu önce, ada göre) ile 200', async () => {
    const kategoriA = await kategoriEkle(havuz, 'Dil Test');
    const kategoriB = await kategoriEkle(havuz, 'Veri Test');
    const python = await yetkinlikEkle(havuz, { kategoriId: kategoriA, ad: 'Python' });
    const redis = await yetkinlikEkle(havuz, { kategoriId: kategoriB, ad: 'Redis' });
    const sql = await yetkinlikEkle(havuz, { kategoriId: kategoriB, ad: 'SQL' });
    const firma = await firmaEkle(havuz, { ad: 'Detay Firma A.Ş.' });
    const poz = await pozisyonEkle(havuz, {
      firmaId: firma.firmaId,
      baslik: 'Detaylı İlan',
      aciklama: 'Açıklama metni',
    });
    await pozisyonYetkinlikEkle(havuz, { pozisyonId: poz, yetkinlikId: redis, onem: 'tercih' });
    await pozisyonYetkinlikEkle(havuz, {
      pozisyonId: poz,
      yetkinlikId: sql,
      minSeviyeId: 2,
      minOnayDuzeyiId: 2,
      onem: 'zorunlu',
    });
    await pozisyonYetkinlikEkle(havuz, {
      pozisyonId: poz,
      yetkinlikId: python,
      minSeviyeId: 3,
      minOnayDuzeyiId: 3,
      onem: 'zorunlu',
    });

    const yanit = await koordinator.get(`${YOL}/${String(poz)}`).expect(200);
    const detay = govdeOku<DetayYaniti>(yanit);

    expect(detay).toMatchObject({
      pozisyon_id: poz,
      baslik: 'Detaylı İlan',
      aciklama: 'Açıklama metni',
      firma: { firma_id: firma.firmaId, ad: 'Detay Firma A.Ş.', sehir: 'Ankara' },
    });
    expect(detay.sektor.sektor_id).toBe(firma.sektorId);
    expect(detay.beklentiler.map((b) => `${b.yetkinlik}:${b.onem}`)).toEqual([
      'Python:zorunlu',
      'SQL:zorunlu',
      'Redis:tercih',
    ]);
    expect(detay.beklentiler[0]).toEqual({
      yetkinlik_id: python,
      yetkinlik: 'Python',
      kategori: 'Dil Test',
      min_seviye_id: 3,
      min_seviye: 'İleri',
      min_onay_duzeyi_id: 3,
      min_onay_duzeyi: 'Firma onaylı',
      onem: 'zorunlu',
    });
    expect(detay.beklentiler[2]?.min_onay_duzeyi).toBe('Beyan');
  });

  it('beklentisiz aktif pozisyon boş beklentiler dizisiyle 200 döner', async () => {
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const yanit = await koordinator.get(`${YOL}/${String(poz)}`).expect(200);
    expect(govdeOku<DetayYaniti>(yanit).beklentiler).toEqual([]);
  });

  it('pasif pozisyon → 404 "Pozisyon bulunamadı"', async () => {
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId, aktif: false });
    const yanit = await koordinator.get(`${YOL}/${String(poz)}`).expect(404);
    expect(hataGovdesi(yanit).hata).toMatchObject({
      kod: 'KAYIT_BULUNAMADI',
      mesaj: MESAJ.pozisyon.bulunamadi,
    });
  });

  it('pasif firmanın aktif pozisyonu → 404', async () => {
    const firma = await firmaEkle(havuz, { aktif: false });
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await koordinator.get(`${YOL}/${String(poz)}`).expect(404);
  });

  it('olmayan kimlik → 404; INTEGER üstü → 404; biçim hatası (abc, 0, 1.5) → 400', async () => {
    await koordinator.get(`${YOL}/999999`).expect(404);
    await koordinator.get(`${YOL}/2147483648`).expect(404);
    for (const gecersiz of ['abc', '0', '1.5', '-1']) {
      const yanit = await koordinator.get(`${YOL}/${gecersiz}`).expect(400);
      expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
    }
  });

  it('PUT /pozisyonlar → 405 ve Allow: GET, POST; POST /pozisyonlar/:id → 405 (yazma uçları pozisyon yönetimi sözleşmesinde tanımlıdır)', async () => {
    const ilk = await koordinator.put(YOL).send({}).expect(405);
    expect(ilk.headers.allow).toBe('GET, POST');
    expect(hataGovdesi(ilk).hata.kod).toBe('YONTEM_DESTEKLENMIYOR');
    const ikinci = await koordinator.post(`${YOL}/1`).send({}).expect(405);
    expect(ikinci.headers.allow).toBe('GET, PATCH, DELETE');
  });
});
