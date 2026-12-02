// Öğrenci filtreleme uç noktası (API belgesi Bölüm 4; AK-31, AK-32). Gerçek PostgreSQL ve Supertest.
// F-5 ve F-6 senaryolarının fixture karşılıkları burada kurulur.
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
import { findOgrenciOzetById } from '../../src/modules/ogrenci/ogrenci.repository.js';

const YOL = '/api/v1/ogrenciler';

interface EslesenKayit {
  yetkinlik_id: number;
  yetkinlik: string;
  seviye_id: number;
  seviye: string;
  onay_duzeyi_id: number;
  onay_duzeyi: string;
}

interface OgrenciYanit {
  ogrenci_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  koordinator: { koordinator_id: number; ad: string; soyad: string };
  eslesen_kayit: EslesenKayit | null;
}

interface ListeYaniti {
  veri: OgrenciYanit[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

let havuz: pg.Pool;
let app: Express;
// Liste ucu koordinatörün KENDİ öğrencilerini döner: son kurulan koordinatör oturum sahibidir.
let koordinatorOturum: TestOturumu;
let koordinator: OturumluIstemci;

async function koordinatorKur(): Promise<number> {
  const id = await koordinatorEkle(havuz);
  koordinatorOturum = await koordinatorOturumu(havuz, id);
  return id;
}

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
  koordinator = oturumlu(app, () => koordinatorOturum);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  await koordinatorKur();
});

afterAll(async () => {
  await havuz.end();
});

async function listele(sorgu: string): Promise<ListeYaniti> {
  const yanit = await koordinator.get(`${YOL}${sorgu}`).expect(200);
  return govdeOku<ListeYaniti>(yanit);
}

function idler(liste: ListeYaniti): number[] {
  return liste.veri.map((o) => o.ogrenci_id).sort((a, b) => a - b);
}

// Firma kararı İK-11 gereği o firmada devam eden staj ister; tek çağrıda kurar.
async function firmaKararliKurulum(ogrenciId: number): Promise<number> {
  const firma = await firmaEkle(havuz);
  const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
  await stajliBasvuruEkle(havuz, { ogrenciId, pozisyonId: poz, stajDurumu: 'devam_ediyor' });
  return firma.firmaId;
}

describe('GET /ogrenciler — F-5: koordinatör + yetkinlik + minimum seviye ve onay düzeyi', () => {
  it('yalnızca o koordinatörün, koşulu sağlayan öğrencileri döner; beyan düzeyindeki yoktur', async () => {
    const kategori = await kategoriEkle(havuz);
    const sql = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'SQL' });
    const k1 = await koordinatorKur();
    const k2 = await koordinatorKur();
    const uygun = await ogrenciEkle(havuz, { koordinatorId: k2, ad: 'Emre', soyad: 'Taşdelen' });
    const beyanli = await ogrenciEkle(havuz, { koordinatorId: k2, ad: 'Beyan', soyad: 'Düzeyi' });
    const dusukSeviye = await ogrenciEkle(havuz, {
      koordinatorId: k2,
      ad: 'Düşük',
      soyad: 'Seviye',
    });
    const baskaKoordinator = await ogrenciEkle(havuz, {
      koordinatorId: k1,
      ad: 'Başka',
      soyad: 'Koordinatör',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: uygun,
      yetkinlikId: sql,
      seviyeId: 2,
      koordinatorDurum: 'onaylandi',
    });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: beyanli, yetkinlikId: sql, seviyeId: 3 });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: dusukSeviye,
      yetkinlikId: sql,
      seviyeId: 1,
      koordinatorDurum: 'onaylandi',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: baskaKoordinator,
      yetkinlikId: sql,
      seviyeId: 2,
      koordinatorDurum: 'onaylandi',
    });

    const liste = await listele(
      `?yetkinlik_id=${String(sql)}&min_seviye_id=2&min_onay_duzeyi_id=2`,
    );

    expect(idler(liste)).toEqual([uygun]);
    expect(liste.sayfalama.toplam).toBe(1);
    expect(liste.veri.every((o) => o.koordinator.koordinator_id === k2)).toBe(true);
    expect(liste.veri[0]?.eslesen_kayit).toEqual({
      yetkinlik_id: sql,
      yetkinlik: 'SQL',
      seviye_id: 2,
      seviye: 'Orta',
      onay_duzeyi_id: 2,
      onay_duzeyi: 'Koordinatör onaylı',
    });
  });

  it('min_seviye_id ve min_onay_duzeyi_id sınırı dahildir (>=)', async () => {
    const kategori = await kategoriEkle(havuz);
    const y = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const k = await koordinatorKur();
    const orta = await ogrenciEkle(havuz, { koordinatorId: k });
    const ileri = await ogrenciEkle(havuz, { koordinatorId: k });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: orta, yetkinlikId: y, seviyeId: 2 });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: ileri, yetkinlikId: y, seviyeId: 3 });

    expect(idler(await listele(`?yetkinlik_id=${String(y)}&min_seviye_id=2`))).toEqual([
      orta,
      ileri,
    ]);
    expect(idler(await listele(`?yetkinlik_id=${String(y)}&min_seviye_id=3`))).toEqual([ileri]);
    expect(idler(await listele(`?yetkinlik_id=${String(y)}&min_onay_duzeyi_id=1`))).toEqual([
      orta,
      ileri,
    ]);
    expect(idler(await listele(`?yetkinlik_id=${String(y)}&min_onay_duzeyi_id=2`))).toEqual([]);
  });

  it('firma onayı onay düzeyi 3 sayılır ve min_onay_duzeyi_id=3 yalnızca onu bulur', async () => {
    const kategori = await kategoriEkle(havuz);
    const y = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const k = await koordinatorKur();
    const firmaOnayli = await ogrenciEkle(havuz, { koordinatorId: k });
    const koordOnayli = await ogrenciEkle(havuz, { koordinatorId: k });
    const firmaId = await firmaKararliKurulum(firmaOnayli);
    // Firma onayı koordinatör durumundan bağımsızdır: koordinatör kararı verilmemiş de olabilir.
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: firmaOnayli,
      yetkinlikId: y,
      firmaDurum: 'onaylandi',
      onaylayanFirmaId: firmaId,
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: koordOnayli,
      yetkinlikId: y,
      koordinatorDurum: 'onaylandi',
    });

    const liste = await listele(`?yetkinlik_id=${String(y)}&min_onay_duzeyi_id=3`);

    expect(idler(liste)).toEqual([firmaOnayli]);
    expect(liste.veri[0]?.eslesen_kayit?.onay_duzeyi).toBe('Firma onaylı');
  });
});

describe('GET /ogrenciler — F-6 ve sayılan kayıt kuralı (İK-47)', () => {
  it('F-6: koordinatör onaylı ama firma tarafından reddedilmiş tek kayıt sayılmaz', async () => {
    const kategori = await kategoriEkle(havuz);
    const docker = await yetkinlikEkle(havuz, { kategoriId: kategori, ad: 'Docker' });
    const k = await koordinatorKur();
    const reddedilen = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Ece' });
    const normal = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Diğer' });
    const firmaId = await firmaKararliKurulum(reddedilen);
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: reddedilen,
      yetkinlikId: docker,
      koordinatorDurum: 'onaylandi',
      firmaDurum: 'reddedildi',
      onaylayanFirmaId: firmaId,
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: normal,
      yetkinlikId: docker,
      koordinatorDurum: 'onaylandi',
    });

    const liste = await listele(`?yetkinlik_id=${String(docker)}`);

    expect(idler(liste)).toEqual([normal]);
    expect(liste.sayfalama.toplam).toBe(1);
  });

  it('firma onaylı + koordinatör reddi: kayıt sayılır ve onay düzeyi 3 (firma onayı ağır basar)', async () => {
    // Şema bu kombinasyona izin verir (firma kararı koordinatörden bağımsızdır, İK-12).
    const kategori = await kategoriEkle(havuz);
    const y = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const k = await koordinatorKur();
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: k });
    const firmaId = await firmaKararliKurulum(ogrenci);
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: ogrenci,
      yetkinlikId: y,
      koordinatorDurum: 'reddedildi',
      firmaDurum: 'onaylandi',
      onaylayanFirmaId: firmaId,
    });

    const liste = await listele(`?yetkinlik_id=${String(y)}&min_onay_duzeyi_id=3`);

    expect(idler(liste)).toEqual([ogrenci]);
    expect(liste.veri[0]?.eslesen_kayit?.onay_duzeyi_id).toBe(3);
  });

  it('koordinatör reddi sayılmaz; beyan ve bekliyor onay düzeyi 1 olarak sayılır', async () => {
    const kategori = await kategoriEkle(havuz);
    const y = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const k = await koordinatorKur();
    const reddedilmis = await ogrenciEkle(havuz, { koordinatorId: k });
    const beyan = await ogrenciEkle(havuz, { koordinatorId: k });
    const bekliyor = await ogrenciEkle(havuz, { koordinatorId: k });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: reddedilmis,
      yetkinlikId: y,
      koordinatorDurum: 'reddedildi',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: beyan,
      yetkinlikId: y,
      koordinatorDurum: 'beyan',
    });
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: bekliyor,
      yetkinlikId: y,
      koordinatorDurum: 'bekliyor',
    });

    const liste = await listele(`?yetkinlik_id=${String(y)}`);

    expect(idler(liste)).toEqual([beyan, bekliyor]);
    expect(liste.veri.every((o) => o.eslesen_kayit?.onay_duzeyi_id === 1)).toBe(true);
  });

  it('eslesen_kayit: koşulu sağlayanlar arasında seviyesi, eşitlikte onay düzeyi en yüksek olan', async () => {
    const kategori = await kategoriEkle(havuz);
    const y = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const k = await koordinatorKur();
    const o = await ogrenciEkle(havuz, { koordinatorId: k });
    // İK-04: seviye yalnızca yükselir; bu yüzden artan sırada eklenir.
    await ogrenciYetkinlikEkle(havuz, {
      ogrenciId: o,
      yetkinlikId: y,
      seviyeId: 1,
      koordinatorDurum: 'onaylandi',
    });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: o, yetkinlikId: y, seviyeId: 2 });

    const enYuksek = await listele(`?yetkinlik_id=${String(y)}`);
    expect(enYuksek.veri).toHaveLength(1);
    expect(enYuksek.veri[0]?.eslesen_kayit).toMatchObject({ seviye_id: 2, onay_duzeyi_id: 1 });

    // Onay düzeyi 2 şartı koyulunca yalnızca Başlangıç + koordinatör onaylı kayıt koşulu sağlar.
    const onayli = await listele(`?yetkinlik_id=${String(y)}&min_onay_duzeyi_id=2`);
    expect(onayli.veri[0]?.eslesen_kayit).toMatchObject({ seviye_id: 1, onay_duzeyi_id: 2 });
  });

  it('öğrenci tek satır döner (birden çok kaydı olsa da) ve toplam öğrenci sayısıdır', async () => {
    const kategori = await kategoriEkle(havuz);
    const y = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const k = await koordinatorKur();
    const o = await ogrenciEkle(havuz, { koordinatorId: k });
    for (const seviyeId of [1, 2, 3]) {
      await ogrenciYetkinlikEkle(havuz, { ogrenciId: o, yetkinlikId: y, seviyeId });
    }

    const liste = await listele(`?yetkinlik_id=${String(y)}`);

    expect(liste.veri).toHaveLength(1);
    expect(liste.sayfalama.toplam).toBe(1);
  });

  it('yetkinlik verilmezse eslesen_kayit null; yalnızca aktif öğrenciler listelenir', async () => {
    const k = await koordinatorKur();
    const aktif = await ogrenciEkle(havuz, { koordinatorId: k });
    await ogrenciEkle(havuz, { koordinatorId: k, aktif: false });

    const liste = await listele('');

    expect(idler(liste)).toEqual([aktif]);
    expect(liste.veri[0]?.eslesen_kayit).toBeNull();
  });

  it('pasif öğrenci yetkinlik filtresinde de listelenmez', async () => {
    const kategori = await kategoriEkle(havuz);
    const y = await yetkinlikEkle(havuz, { kategoriId: kategori });
    const k = await koordinatorKur();
    const pasif = await ogrenciEkle(havuz, { koordinatorId: k, aktif: false });
    await ogrenciYetkinlikEkle(havuz, { ogrenciId: pasif, yetkinlikId: y });

    expect((await listele(`?yetkinlik_id=${String(y)}`)).veri).toEqual([]);
  });

  it('var olmayan yetkinlik_id boş liste döner', async () => {
    const k = await koordinatorKur();
    await ogrenciEkle(havuz, { koordinatorId: k });

    expect((await listele('?yetkinlik_id=30000')).veri).toEqual([]);
  });

  // Sözleşme 6.7: koordinator_id doğrulanır ama yok sayılır; liste her zaman oturumdaki koordinatörün öğrencileridir.
  it('?koordinator_id=<başka koordinatör> yok sayılır: yalnızca oturumdaki koordinatörün öğrencileri döner', async () => {
    const benim = await koordinatorKur();
    const baska = await koordinatorEkle(havuz);
    const kendi = await ogrenciEkle(havuz, { koordinatorId: benim });
    const yabanci = await ogrenciEkle(havuz, { koordinatorId: baska });

    for (const sorgu of [`?koordinator_id=${String(baska)}`, '?koordinator_id=30000', '']) {
      const liste = await listele(sorgu);
      expect(idler(liste)).toEqual([kendi]);
      expect(liste.sayfalama.toplam).toBe(1);
    }
    expect(yabanci).toBeGreaterThan(0);
  });
});

describe('GET /ogrenciler — arama, sıralama, sayfalama, gizlilik', () => {
  it('ara: ad, soyad ve öğrenci numarasında alt dize, büyük/küçük harf duyarsız', async () => {
    const k = await koordinatorKur();
    const ayse = await ogrenciEkle(havuz, {
      koordinatorId: k,
      ad: 'Ayşe',
      soyad: 'Kaya',
      ogrenciNo: '20220001',
    });
    const mehmet = await ogrenciEkle(havuz, {
      koordinatorId: k,
      ad: 'Mehmet',
      soyad: 'Aydın',
      ogrenciNo: '20230099',
    });
    await ogrenciEkle(havuz, {
      koordinatorId: k,
      ad: 'Zeynep',
      soyad: 'Çelik',
      ogrenciNo: '20240123',
    });

    expect(idler(await listele('?ara=kaya'))).toEqual([ayse]);
    expect(idler(await listele('?ara=MEHM'))).toEqual([mehmet]);
    expect(idler(await listele('?ara=2023009'))).toEqual([mehmet]);
    // 'ay' hem "Ayşe" adında hem "Aydın" soyadında geçer.
    expect(idler(await listele('?ara=ay'))).toEqual([ayse, mehmet]);
  });

  it('ara: küçük harfli "ismail" hem "İsmail" (tr-TR) hem "Ismail" (ICU) kaydını bulur', async () => {
    const k = await koordinatorKur();
    const turkce = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'İsmail', soyad: 'Kara' });
    const ingilizce = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Ismail', soyad: 'Demir' });

    // Tek collation yalnızca birini bulurdu: tr-TR lower('İ')='i' ama lower('I')='ı';
    // ICU kökünde lower('I')='i'. İki collation birlikte iki yazımı da kapsar.
    expect(idler(await listele('?ara=ismail'))).toEqual([turkce, ingilizce]);
    // Büyük harfli sorgu yazıldığı gibi eşleşir: "Ismail" ile "İsmail" farklı harflerdir (tr).
    expect(idler(await listele('?ara=Ismail'))).toEqual([ingilizce]);
    expect(idler(await listele(`?ara=${encodeURIComponent('İsmail')}`))).toEqual([turkce]);
  });

  it('ara içindeki % ve _ düz karakterdir; enjeksiyon denemesi sonuçsuz ve hatasızdır', async () => {
    const k = await koordinatorKur();
    await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Ali', soyad: 'Veli' });

    expect((await listele('?ara=%25')).veri).toEqual([]);
    expect((await listele('?ara=_')).veri).toEqual([]);
    expect((await listele(`?ara=${encodeURIComponent("' OR '1'='1")}`)).veri).toEqual([]);
    expect((await listele('')).sayfalama.toplam).toBe(1);
  });

  it('soyad, ad, ogrenci_id sırasıyla sıralar; limit/offset ve toplam doğrudur', async () => {
    const k = await koordinatorKur();
    const c = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Ece', soyad: 'Tan' });
    const a = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Ali', soyad: 'Tan' });
    const b = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Can', soyad: 'Acar' });
    const a2 = await ogrenciEkle(havuz, { koordinatorId: k, ad: 'Ali', soyad: 'Tan' });

    const tum = await listele('');
    expect(tum.veri.map((o) => o.ogrenci_id)).toEqual([b, a, a2, c]);

    const sayfa = await listele('?limit=2&offset=1');
    expect(sayfa.veri.map((o) => o.ogrenci_id)).toEqual([a, a2]);
    expect(sayfa.sayfalama).toEqual({ limit: 2, offset: 1, toplam: 4 });
  });

  it('yanıtta e-posta, kullanıcı adı, hakkımda ve CV alanı yoktur', async () => {
    const k = await koordinatorKur();
    await ogrenciEkle(havuz, { koordinatorId: k });

    const yanit = await koordinator.get(YOL).expect(200);
    const metin = JSON.stringify(yanit.body);

    for (const yasakli of [
      'eposta',
      'kullanici_adi',
      'hakkimda',
      'cv_dosya_yolu',
      'sifre',
      'ornek.example',
    ]) {
      expect(metin).not.toContain(yasakli);
    }
    const [o] = govdeOku<ListeYaniti>(yanit).veri;
    expect(Object.keys(o ?? {}).sort()).toEqual(
      [
        'ad',
        'bolum',
        'eslesen_kayit',
        'koordinator',
        'ogrenci_id',
        'ogrenci_no',
        'sinif',
        'soyad',
      ].sort(),
    );
  });
});

describe('GET /ogrenciler — doğrulama ve yöntem', () => {
  async function hataAl(sorgu: string) {
    const yanit = await koordinator.get(`${YOL}${sorgu}`);
    return {
      durum: yanit.status,
      kod: hataGovdesi(yanit).hata.kod,
      alanlar: hataGovdesi(yanit).hata.alanlar,
    };
  }

  it('min_seviye_id yalnız verilirse 422 ve alan min_seviye_id', async () => {
    const sonuc = await hataAl('?min_seviye_id=2');
    expect(sonuc.durum).toBe(422);
    expect(sonuc.kod).toBe('DOGRULAMA_HATASI');
    expect(sonuc.alanlar).toEqual({ min_seviye_id: MESAJ.ogrenci.filtreIcinYetkinlikGerekli });
  });

  it('min_onay_duzeyi_id yalnız verilirse 422 ve alan min_onay_duzeyi_id', async () => {
    const sonuc = await hataAl('?min_onay_duzeyi_id=2');
    expect(sonuc.durum).toBe(422);
    expect(sonuc.alanlar).toEqual({ min_onay_duzeyi_id: MESAJ.ogrenci.filtreIcinYetkinlikGerekli });
  });

  it.each([
    ['limit=101', 'limit'],
    ['offset=-1', 'offset'],
    ['koordinator_id=0', 'koordinator_id'],
    ['koordinator_id=32768', 'koordinator_id'],
    ['yetkinlik_id=abc', 'yetkinlik_id'],
    ['yetkinlik_id=1&min_seviye_id=4', 'min_seviye_id'],
    ['yetkinlik_id=1&min_onay_duzeyi_id=0', 'min_onay_duzeyi_id'],
    ['ara=', 'ara'],
    ['ara=%20', 'ara'],
    [`ara=${'a'.repeat(101)}`, 'ara'],
  ])('%s → 422 ve alan %s', async (sorgu, alan) => {
    const sonuc = await hataAl(`?${sorgu}`);
    expect(sonuc.durum).toBe(422);
    expect(Object.keys(sonuc.alanlar)).toContain(alan);
  });

  // POST artık öğrenci kaydıdır (docs/api/basvuru-ve-kayit-api.md 7); kökte tanımsız yöntem PUT/DELETE'tir.
  it.each(['put', 'delete', 'patch'] as const)(
    '%s /ogrenciler → 405 ve Allow: GET, POST',
    async (metot) => {
      const yanit = await request(app)[metot](YOL).send({}).expect(405);
      expect(yanit.headers.allow).toBe('GET, POST');
      expect(hataGovdesi(yanit).hata.kod).toBe('YONTEM_DESTEKLENMIYOR');
    },
  );

  it('/ogrenciler/:id yolu bu router tarafından yutulmaz: 404 YOL_BULUNAMADI', async () => {
    const yanit = await request(app).get(`${YOL}/1`).expect(404);
    expect(hataGovdesi(yanit).hata.kod).toBe('YOL_BULUNAMADI');
  });
});

describe('findOgrenciOzetById (rapor modülü için paylaşılan sorgu)', () => {
  it('aktif ve pasif öğrenciyi aktif_mi ile döner; kişisel alan içermez; olmayan kimlik null', async () => {
    const k = await koordinatorKur();
    const aktif = await ogrenciEkle(havuz, {
      koordinatorId: k,
      ad: 'Ece',
      soyad: 'Yalçın',
      ogrenciNo: '20220001',
    });
    const pasif = await ogrenciEkle(havuz, { koordinatorId: k, aktif: false });
    const kapsam = { ogrenci_id: null, koordinator_id: k };

    const aktifOzet = await findOgrenciOzetById(havuz, aktif, kapsam);
    expect(aktifOzet).toEqual({
      ogrenci_id: aktif,
      ogrenci_no: '20220001',
      ad: 'Ece',
      soyad: 'Yalçın',
      bolum: 'Bilgisayar Mühendisliği',
      sinif: 2,
      aktif_mi: true,
    });
    expect((await findOgrenciOzetById(havuz, pasif, kapsam))?.aktif_mi).toBe(false);
    expect(await findOgrenciOzetById(havuz, 999999, kapsam)).toBeNull();
  });

  it('kapsam aynı sorgudadır: başka koordinatörün öğrencisi null; öğrenci yalnızca kendini görür; kapsamsız çağrı hiçbir şey görmez', async () => {
    const k = await koordinatorEkle(havuz);
    const baska = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId: k });
    const digerOgrenci = await ogrenciEkle(havuz, { koordinatorId: k });

    expect(
      await findOgrenciOzetById(havuz, ogrenci, { ogrenci_id: null, koordinator_id: baska }),
    ).toBeNull();
    expect(
      (await findOgrenciOzetById(havuz, ogrenci, { ogrenci_id: ogrenci, koordinator_id: null }))
        ?.ogrenci_id,
    ).toBe(ogrenci);
    expect(
      await findOgrenciOzetById(havuz, digerOgrenci, { ogrenci_id: ogrenci, koordinator_id: null }),
    ).toBeNull();
    expect(
      await findOgrenciOzetById(havuz, ogrenci, { ogrenci_id: null, koordinator_id: null }),
    ).toBeNull();
  });
});
