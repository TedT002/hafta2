// P2-13 — Rapor ve sektör karşılaştırma sorguları, SQL katmanı (FR-27, FR-30; İK-41 – İK-44, İK-47, İK-49).
// Seviye: SQL (db/queries/*.sql dosyaları OLDUĞU GİBİ okunur ve parametreyle çalıştırılır; dosya değişmez).
//
// Veri her testte işlem içinde kurulur ve geri alınır; sayılar deterministiktir (rastgelelik yok).
// "temel" yalnızca koordinatör + kategori + öğrenci kurar; firma/pozisyon testin kendi sektörüne aittir,
// böylece "tüm sektörler" (NULL) sorgusunun payda/paydası başka testlerin verisiyle kirlenmez.
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { stajliBasvuruIslemde, yetkinlikKaydiEkle } from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { geriAlinanIslem } from '../helpers/islem.js';
import { SORGU_DIZINI, dosyaOku } from '../helpers/seedli-veritabani.js';
import {
  firmaEkle,
  kategoriEkle,
  koordinatorEkle,
  ogrenciEkle,
  pozisyonEkle,
  sektorEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';

let havuz: Pool;

beforeAll(() => {
  havuz = createTestPool();
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

const BASLANGIC = 1;
const ORTA = 2;
const ILERI = 3;

function sorguCalistir<T>(c: PoolClient, dosya: string, params: unknown[]): Promise<T[]> {
  return dosyaOku(join(SORGU_DIZINI, dosya)).then((metin) => query<T>(c, metin, params));
}

interface RaporSatiri {
  yetkinlik_id: number;
  yetkinlik: string;
  kategori: string;
  pozisyon_sayisi: number;
  oran: number;
  en_sik_min_seviye_id: number;
  en_sik_min_seviye: string;
}
interface BeklentiSatiri {
  yetkinlik_id: number;
  yetkinlik: string;
  pozisyon_sayisi: number;
  pozisyon_orani: number;
  beklenen_seviye_id: number;
  beklenen_seviye: string;
}
interface KarsilastirmaSatiri {
  yetkinlik_id: number;
  yetkinlik: string;
  pozisyon_orani: number;
  beklenen_seviye: string;
  ogrenci_seviyesi: string | null;
  onay_duzeyi: string | null;
  sonuc: string;
}

const rapor = (c: PoolClient, sektorId: number | null) =>
  sorguCalistir<RaporSatiri>(c, 'rapor-en-cok-talep-edilen-yetkinlikler.sql', [sektorId]);
const beklenti = (c: PoolClient, sektorId: number) =>
  sorguCalistir<BeklentiSatiri>(c, 'sektor-beklentisi.sql', [sektorId]);
const karsilastirma = (c: PoolClient, ogrenciId: number, sektorId: number) =>
  sorguCalistir<KarsilastirmaSatiri>(c, 'ogrenci-sektor-karsilastirma.sql', [ogrenciId, sektorId]);

async function temel(c: PoolClient) {
  const koordinatorId = await koordinatorEkle(c);
  const kategoriId = await kategoriEkle(c);
  const ogrenciId = await ogrenciEkle(c, { koordinatorId });
  return { koordinatorId, kategoriId, ogrenciId };
}

type Beklentiler = [yetkinlikId: number, minSeviye: number][];

// adet pozisyon açar; i. pozisyonun beklentilerini beklentiler(i) belirler.
async function pozisyonlarKur(
  c: PoolClient,
  firmaId: number,
  adet: number,
  beklentiler: (i: number) => Beklentiler,
): Promise<number[]> {
  const kimlikler: number[] = [];
  for (let i = 0; i < adet; i++) {
    const pozisyonId = await pozisyonEkle(c, { firmaId, baslik: `Pozisyon ${String(i)}` });
    for (const [yetkinlikId, minSeviye] of beklentiler(i)) {
      await query(
        c,
        'INSERT INTO pozisyon_yetkinlik (pozisyon_id, yetkinlik_id, min_seviye_id) VALUES ($1, $2, $3)',
        [pozisyonId, yetkinlikId, minSeviye],
      );
    }
    kimlikler.push(pozisyonId);
  }
  return kimlikler;
}

// ---------------------------------------------------------------------------
describe('TC-27.x: en çok talep edilen yetkinlikler raporu (FR-27, AC-23.x)', () => {
  it('TC-27.1 [P] sonuç pozisyon sayısına göre azalan; eşitlikte yetkinlik adına göre sıralanır (AC-23.1)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const { kategoriId } = await temel(c);
      const sektorId = await sektorEkle(c);
      const firma = await firmaEkle(c, { sektorId });
      // Oluşturma sırası bilerek ad sırasının tersidir: Zeta, Beta eşit sayıda; sıralamayı ad belirler.
      const alfa = await yetkinlikEkle(c, { kategoriId, ad: 'Alfa' });
      const zeta = await yetkinlikEkle(c, { kategoriId, ad: 'Zeta' });
      const beta = await yetkinlikEkle(c, { kategoriId, ad: 'Beta' });
      const delta = await yetkinlikEkle(c, { kategoriId, ad: 'Delta' });
      await pozisyonlarKur(
        c,
        firma.firmaId,
        3,
        (i) =>
          [
            [alfa, ORTA],
            ...(i < 2 ? [[zeta, ORTA]] : []),
            ...(i < 2 ? [[beta, ORTA]] : []),
            ...(i < 1 ? [[delta, ORTA]] : []),
          ] as Beklentiler,
      );

      const satirlar = await rapor(c, null);

      expect(satirlar.map((s) => [s.yetkinlik, s.pozisyon_sayisi])).toEqual([
        ['Alfa', 3],
        ['Beta', 2],
        ['Zeta', 2],
        ['Delta', 1],
      ]);
      expect(satirlar.map((s) => s.oran)).toEqual([100, 66.7, 66.7, 33.3]);
    });
  });

  it('TC-27.2 [P] sektör filtresi yalnızca o sektörün pozisyonlarını sayar; oran o sektörün toplamına göredir (AC-23.2)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const { kategoriId } = await temel(c);
      const python = await yetkinlikEkle(c, { kategoriId, ad: 'Python' });
      const java = await yetkinlikEkle(c, { kategoriId, ad: 'Java' });
      const sektorA = await sektorEkle(c);
      const sektorB = await sektorEkle(c);
      const firmaA = await firmaEkle(c, { sektorId: sektorA });
      const firmaB = await firmaEkle(c, { sektorId: sektorB });
      await pozisyonlarKur(c, firmaA.firmaId, 2, (i) => [
        [python, ORTA],
        ...(i === 0 ? ([[java, ORTA]] as Beklentiler) : []),
      ]);
      await pozisyonlarKur(c, firmaB.firmaId, 4, (i) => (i === 0 ? [[python, ORTA]] : []));

      const satirlar = await rapor(c, sektorA);

      expect(satirlar.map((s) => [s.yetkinlik, s.pozisyon_sayisi, s.oran])).toEqual([
        ['Python', 2, 100],
        ['Java', 1, 50],
      ]);
    });
  });

  it('TC-27.3 [P] en sık minimum seviye bulunur; eşitlikte düşük seviye seçilir (AC-23.3, İK-42)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const { kategoriId } = await temel(c);
      const sektorId = await sektorEkle(c);
      const firma = await firmaEkle(c, { sektorId });
      const cogunluk = await yetkinlikEkle(c, { kategoriId, ad: 'Cogunluk' });
      const esitlik = await yetkinlikEkle(c, { kategoriId, ad: 'Esitlik' });
      // cogunluk: {2,2,1} → 2 ; esitlik: {1,3} → eşitlik, düşük olan 1
      await pozisyonlarKur(
        c,
        firma.firmaId,
        3,
        (i) =>
          [
            [cogunluk, i === 2 ? BASLANGIC : ORTA],
            ...(i === 0 ? [[esitlik, BASLANGIC]] : []),
            ...(i === 1 ? [[esitlik, ILERI]] : []),
          ] as Beklentiler,
      );

      const satirlar = await rapor(c, sektorId);
      const bul = (ad: string) => satirlar.find((s) => s.yetkinlik === ad);

      expect(bul('Cogunluk')).toMatchObject({
        en_sik_min_seviye_id: ORTA,
        en_sik_min_seviye: 'Orta',
      });
      expect(bul('Esitlik')).toMatchObject({
        en_sik_min_seviye_id: BASLANGIC,
        en_sik_min_seviye: 'Başlangıç',
      });
    });
  });

  it('TC-27.4 [P] pasif pozisyonun beklentileri sayılmaz (AC-23.4, İK-41)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const { kategoriId } = await temel(c);
      const sektorId = await sektorEkle(c);
      const firma = await firmaEkle(c, { sektorId });
      const python = await yetkinlikEkle(c, { kategoriId, ad: 'Python' });
      const java = await yetkinlikEkle(c, { kategoriId, ad: 'Java' });
      const [aktif, pasif] = await pozisyonlarKur(c, firma.firmaId, 2, (i) =>
        i === 0
          ? [[python, ORTA]]
          : [
              [python, ORTA],
              [java, ORTA],
            ],
      );
      await query(c, 'UPDATE pozisyon SET aktif_mi = FALSE WHERE pozisyon_id = $1', [pasif]);
      expect(aktif).toBeTypeOf('number');

      const satirlar = await rapor(c, sektorId);

      expect(satirlar.map((s) => [s.yetkinlik, s.pozisyon_sayisi, s.oran])).toEqual([
        ['Python', 1, 100],
      ]);
    });
  });

  it('TC-27.5 [P] hesabı pasif firmanın aktif pozisyonu sayılmaz (İK-49 ikinci güvence)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const { kategoriId } = await temel(c);
      const sektorId = await sektorEkle(c);
      // Doğrudan SQL: API pasifleştirmede pozisyonları da kapatır; burada tutarsız veri bilerek kurulur.
      const pasifFirma = await firmaEkle(c, { sektorId, aktif: false });
      const python = await yetkinlikEkle(c, { kategoriId, ad: 'Python' });
      await pozisyonlarKur(c, pasifFirma.firmaId, 1, () => [[python, ORTA]]);

      expect(await rapor(c, sektorId)).toEqual([]);
    });
  });

  it('TC-27.6 [P] kapsamda aktif pozisyon yoksa sonuç boştur (tüm sektörler ve tek sektör)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      await temel(c);
      const sektorId = await sektorEkle(c);
      expect(await rapor(c, null)).toEqual([]);
      expect(await rapor(c, sektorId)).toEqual([]);
    });
  });

  it('TC-27.7 [P] tip sözleşmesi: pozisyon_sayisi ve oran JavaScript number olarak gelir', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const { kategoriId } = await temel(c);
      const sektorId = await sektorEkle(c);
      const firma = await firmaEkle(c, { sektorId });
      const python = await yetkinlikEkle(c, { kategoriId, ad: 'Python' });
      await pozisyonlarKur(c, firma.firmaId, 1, () => [[python, ORTA]]);

      const satirlar = await rapor(c, sektorId);

      expect(satirlar).toHaveLength(1);
      expect(typeof satirlar[0]?.pozisyon_sayisi).toBe('number');
      expect(typeof satirlar[0]?.oran).toBe('number');
    });
  });
});

// ---------------------------------------------------------------------------
// "Yazılım" sektörü: 10 aktif pozisyon. Git 7 pozisyonda (4'ü Orta, 3'ü Başlangıç ister → çoğunluk Orta),
// Docker 3 pozisyonda (Başlangıç), Kotlin 2 pozisyonda (%20, eşik altı).
async function yazilimSektoru(c: PoolClient) {
  const t = await temel(c);
  const sektorId = await sektorEkle(c, 'Yazılım');
  const firma = await firmaEkle(c, { sektorId });
  const git = await yetkinlikEkle(c, { kategoriId: t.kategoriId, ad: 'Git' });
  const docker = await yetkinlikEkle(c, { kategoriId: t.kategoriId, ad: 'Docker' });
  const kotlin = await yetkinlikEkle(c, { kategoriId: t.kategoriId, ad: 'Kotlin' });
  const python = await yetkinlikEkle(c, { kategoriId: t.kategoriId, ad: 'Python' });
  const pozisyonlar = await pozisyonlarKur(c, firma.firmaId, 10, (i) => {
    const liste: Beklentiler = [];
    if (i <= 6) liste.push([git, i <= 3 ? ORTA : BASLANGIC]);
    if (i >= 7) liste.push([docker, BASLANGIC]);
    if (i <= 1) liste.push([kotlin, BASLANGIC]);
    return liste;
  });
  return { ...t, sektorId, firma, git, docker, kotlin, python, pozisyonlar };
}

describe('TC-30.x: sektör beklentisi ve öğrenci karşılaştırması (FR-30, AC-27.x, İK-41 – İK-44)', () => {
  it('TC-30.1 [P] %30 ve üzeri yetkinlikler beklentidir; beklenen seviye çoğunluğa göredir; Kotlin (%20) yoktur (AC-27.1)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);

      const satirlar = await beklenti(c, s.sektorId);

      expect(satirlar.map((r) => [r.yetkinlik, r.pozisyon_orani, r.beklenen_seviye])).toEqual([
        ['Git', 70, 'Orta'],
        ['Docker', 30, 'Başlangıç'],
      ]);
    });
  });

  it('TC-30.2 [P] öğrenci Git Orta (beyan) → Karşılanıyor + onay düzeyi Beyan; Docker kaydı yok → Eksik (AC-27.2, İK-43)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);
      await yetkinlikKaydiEkle(c, { ogrenciId: s.ogrenciId, yetkinlikId: s.git, seviyeId: ORTA });
      await yetkinlikKaydiEkle(c, {
        ogrenciId: s.ogrenciId,
        yetkinlikId: s.python,
        seviyeId: BASLANGIC,
      });

      const satirlar = await karsilastirma(c, s.ogrenciId, s.sektorId);
      const bul = (ad: string) => satirlar.find((r) => r.yetkinlik === ad);

      expect(bul('Git')).toMatchObject({
        sonuc: 'Karşılanıyor',
        ogrenci_seviyesi: 'Orta',
        onay_duzeyi: 'Beyan',
      });
      expect(bul('Docker')).toMatchObject({
        sonuc: 'Eksik',
        ogrenci_seviyesi: null,
        onay_duzeyi: null,
      });
      // Python öğrencide var ama sektör beklentisi değil: karşılaştırmada yer almaz.
      expect(bul('Python')).toBeUndefined();
    });
  });

  it("TC-30.3 [P] öğrenci Git'te yalnızca Başlangıç ise Seviye yetersiz çıkar", async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);
      await yetkinlikKaydiEkle(c, {
        ogrenciId: s.ogrenciId,
        yetkinlikId: s.git,
        seviyeId: BASLANGIC,
      });

      const satirlar = await karsilastirma(c, s.ogrenciId, s.sektorId);

      expect(satirlar.find((r) => r.yetkinlik === 'Git')).toMatchObject({
        sonuc: 'Seviye yetersiz',
        ogrenci_seviyesi: 'Başlangıç',
      });
    });
  });

  it('TC-30.4 [P] 5 pozisyon pasifleştirilince oranlar yalnızca aktif pozisyonlara göre hesaplanır (AC-27.3)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);
      // 4–8 pasif; aktif kalanlar: 0–3 (Git, 0-1 Kotlin) ve 9 (Docker) → toplam 5.
      await query(c, 'UPDATE pozisyon SET aktif_mi = FALSE WHERE pozisyon_id = ANY($1::int[])', [
        s.pozisyonlar.slice(4, 9),
      ]);

      const satirlar = await beklenti(c, s.sektorId);

      // Git 4/5 = %80; Kotlin 2/5 = %40; Docker 1/5 = %20 (eşik altı → dışarıda).
      expect(satirlar.map((r) => [r.yetkinlik, r.pozisyon_orani])).toEqual([
        ['Git', 80],
        ['Kotlin', 40],
      ]);
    });
  });

  it('TC-30.5 [P] aktif pozisyonu olmayan sektör: karşılaştırma ve beklenti boş, sayı sorgusu tek satır 0 (AC-27.4, İK-44)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const t = await temel(c);
      const bosSektor = await sektorEkle(c);

      expect(await beklenti(c, bosSektor)).toEqual([]);
      expect(await karsilastirma(c, t.ogrenciId, bosSektor)).toEqual([]);
      const sayim = await sorguCalistir<{ aktif_pozisyon_sayisi: number }>(
        c,
        'sektor-aktif-pozisyon-sayisi.sql',
        [bosSektor],
      );
      expect(sayim).toEqual([{ aktif_pozisyon_sayisi: 0 }]);
    });
  });

  it('TC-30.5 [P] aktif pozisyonu olan sektörde sayı sorgusu pozisyon sayısını döner', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);
      const sayim = await sorguCalistir<{ aktif_pozisyon_sayisi: number }>(
        c,
        'sektor-aktif-pozisyon-sayisi.sql',
        [s.sektorId],
      );
      expect(sayim).toEqual([{ aktif_pozisyon_sayisi: 10 }]);
    });
  });

  it('TC-30.6 [P] eşik sınırı: 3/7 (%42,9) dahil, 2/7 (%28,6) hariç; 10 pozisyonda 3/10 tam %30 dahil (İK-41)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const { kategoriId } = await temel(c);
      const yedili = await sektorEkle(c);
      const onlu = await sektorEkle(c);
      const firmaYedi = await firmaEkle(c, { sektorId: yedili });
      const firmaOn = await firmaEkle(c, { sektorId: onlu });
      const ucte = await yetkinlikEkle(c, { kategoriId, ad: 'UcPozisyon' });
      const ikide = await yetkinlikEkle(c, { kategoriId, ad: 'IkiPozisyon' });
      const tamEsik = await yetkinlikEkle(c, { kategoriId, ad: 'TamEsik' });
      await pozisyonlarKur(
        c,
        firmaYedi.firmaId,
        7,
        (i) => [...(i < 3 ? [[ucte, ORTA]] : []), ...(i < 2 ? [[ikide, ORTA]] : [])] as Beklentiler,
      );
      await pozisyonlarKur(c, firmaOn.firmaId, 10, (i) => (i < 3 ? [[tamEsik, ORTA]] : []));

      const yediSonuc = await beklenti(c, yedili);
      const onSonuc = await beklenti(c, onlu);

      expect(yediSonuc.map((r) => [r.yetkinlik, r.pozisyon_orani])).toEqual([['UcPozisyon', 42.9]]);
      expect(onSonuc.map((r) => [r.yetkinlik, r.pozisyon_orani])).toEqual([['TamEsik', 30]]);
    });
  });

  it('TC-30.7 [P] koordinatör onaylı ama firmanın reddettiği tek Git kaydı sayılmaz → Eksik (İK-47)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);
      // İK-11: firma kararı için öğrencinin bu firmada devam eden stajı gerekir.
      await stajliBasvuruIslemde(c, {
        ogrenciId: s.ogrenciId,
        pozisyonId: s.pozisyonlar[9] ?? 0,
        stajDurumu: 'devam_ediyor',
      });
      await yetkinlikKaydiEkle(c, {
        ogrenciId: s.ogrenciId,
        yetkinlikId: s.git,
        seviyeId: ORTA,
        koordinatorDurum: 'onaylandi',
        firmaDurum: 'reddedildi',
        onaylayanFirmaId: s.firma.firmaId,
      });

      const satirlar = await karsilastirma(c, s.ogrenciId, s.sektorId);

      expect(satirlar.find((r) => r.yetkinlik === 'Git')).toMatchObject({
        sonuc: 'Eksik',
        ogrenci_seviyesi: null,
      });
    });
  });

  it('TC-30.8 [P] koordinatörün reddettiği İleri sayılmaz; en yüksek SAYILAN seviye (Başlangıç) kullanılır (Bölüm 3.5)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);
      await yetkinlikKaydiEkle(c, {
        ogrenciId: s.ogrenciId,
        yetkinlikId: s.git,
        seviyeId: ILERI,
        koordinatorDurum: 'reddedildi',
      });
      await yetkinlikKaydiEkle(c, {
        ogrenciId: s.ogrenciId,
        yetkinlikId: s.git,
        seviyeId: BASLANGIC,
      });

      const satirlar = await karsilastirma(c, s.ogrenciId, s.sektorId);

      expect(satirlar.find((r) => r.yetkinlik === 'Git')).toMatchObject({
        ogrenci_seviyesi: 'Başlangıç',
        sonuc: 'Seviye yetersiz',
      });
    });
  });

  it('TC-30.9 [P] tutarlılık: karşılaştırma sorgusu, sektör beklentisiyle aynı yetkinlik kümesini ve oranları döner', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);

      const beklentiler = await beklenti(c, s.sektorId);
      const karsilastirmalar = await karsilastirma(c, s.ogrenciId, s.sektorId);

      const ozet = (satirlar: { yetkinlik_id: number; pozisyon_orani: number }[]) =>
        satirlar.map((r) => [r.yetkinlik_id, r.pozisyon_orani]);
      expect(ozet(karsilastirmalar)).toEqual(ozet(beklentiler));
      expect(beklentiler.length).toBeGreaterThan(0);
    });
  });

  it('TC-30.10 [P] tip sözleşmesi: pozisyon_orani JavaScript number olarak gelir (iki sorgu)', async () => {
    await geriAlinanIslem(havuz, async (c) => {
      const s = await yazilimSektoru(c);

      const beklentiler = await beklenti(c, s.sektorId);
      const karsilastirmalar = await karsilastirma(c, s.ogrenciId, s.sektorId);

      for (const satir of [...beklentiler, ...karsilastirmalar]) {
        expect(typeof satir.pozisyon_orani).toBe('number');
      }
      expect(beklentiler.length + karsilastirmalar.length).toBeGreaterThan(0);
    });
  });
});
