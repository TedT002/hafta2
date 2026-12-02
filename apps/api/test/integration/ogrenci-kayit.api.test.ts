// Öğrenci kaydı (docs/api/basvuru-ve-kayit-api.md 7; FR-04, AC-25.1, AC-25.3, AC-25.4, İK-33).
// Gerçek PostgreSQL ve Supertest.
import type { Express } from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import { koordinatorOturumu, oturumlu } from '../helpers/oturum.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { govdeOku, hataGovdesi } from '../helpers/http.js';
import { firmaEkle, koordinatorEkle, ogrenciEkle } from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';
import { loadTestConfig } from '../../src/config/env.js';

const YOL = '/api/v1/ogrenciler';

interface KayitYaniti {
  ogrenci_id: number;
  kullanici_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  koordinator: { koordinator_id: number; ad: string; soyad: string };
}

const KAYIT_DTO_ANAHTARLARI = [
  'ad',
  'bolum',
  'koordinator',
  'kullanici_id',
  'ogrenci_id',
  'ogrenci_no',
  'sinif',
  'soyad',
];

let havuz: pg.Pool;
let app: Express;
let sayac = 0;

beforeAll(() => {
  // lock_timeout yükseltilir (8 sn): kilit testleri beklemeyi 4 sn'ye kadar yoklar.
  havuz = createTestPool(8_000);
  app = createTestApp(havuz);
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  sayac = 0;
});

afterAll(async () => {
  await havuz.end();
});

// Her çağrıda benzersiz kullanıcı adı, e-posta ve öğrenci numarası üretir; testler yalnızca
// ilgilendikleri alanı ezer.
function gecerliGovde(ek: Record<string, unknown> = {}): Record<string, unknown> {
  sayac += 1;
  return {
    kullanici_adi: `ogrenci.${String(sayac)}`,
    eposta: `ogrenci${String(sayac)}@ornek.example`,
    sifre: 'GucluSifre1',
    ogrenci_no: `2026${String(sayac).padStart(4, '0')}`,
    ad: 'Deniz',
    soyad: 'Kaya',
    bolum: 'Bilgisayar Mühendisliği',
    sinif: 2,
    ...ek,
  };
}

function kaydol(govde: Record<string, unknown>): request.Test {
  return request(app).post(YOL).send(govde);
}

async function sayi(metin: string, params: unknown[] = []): Promise<number> {
  const sonuc = await havuz.query<{ n: number }>(metin, params);
  return sonuc.rows[0]?.n ?? -1;
}

async function koordinatorPasifYap(koordinatorId: number): Promise<void> {
  await havuz.query(
    `UPDATE kullanici SET aktif_mi = FALSE
      WHERE kullanici_id = (SELECT kullanici_id FROM koordinator WHERE koordinator_id = $1)`,
    [koordinatorId],
  );
}

// Koordinatörün ogrenci sayısı (aktif/pasif ayrımı olmadan) — dağılım testlerinde kullanılır.
async function ogrenciSayisi(koordinatorId: number): Promise<number> {
  return sayi('SELECT count(*)::int AS n FROM ogrenci WHERE koordinator_id = $1', [koordinatorId]);
}

function atananKoordinator(yanit: request.Response): number {
  expect(yanit.status).toBe(201);
  return govdeOku<KayitYaniti>(yanit).koordinator.koordinator_id;
}

describe('POST /api/v1/ogrenciler — başarılı kayıt (AC-25.1)', () => {
  it('hesap ve öğrenci profilini oluşturur; 201 ve yalnızca sözleşmedeki alanlar döner', async () => {
    const k1 = await koordinatorEkle(havuz);
    const govde = gecerliGovde({ ad: '  Deniz ', ogrenci_no: ' 20260101 ' });

    const yanit = await kaydol(govde);

    expect(yanit.status).toBe(201);
    const ogrenci = govdeOku<KayitYaniti>(yanit);
    expect(Object.keys(ogrenci).sort()).toEqual(KAYIT_DTO_ANAHTARLARI);
    expect(ogrenci.ad).toBe('Deniz');
    expect(ogrenci.ogrenci_no).toBe('20260101');
    expect(ogrenci.sinif).toBe(2);
    expect(ogrenci.koordinator).toEqual({
      koordinator_id: k1,
      ad: 'Test',
      soyad: 'Koordinatör',
    });
    // Hesap bilgisi yanıta sızmaz (NFR-09).
    const metin = JSON.stringify(yanit.body);
    expect(metin).not.toContain('GucluSifre1');
    expect(metin).not.toContain('sifre');
    expect(metin).not.toContain(String(govde.eposta));
    expect(metin).not.toContain(String(govde.kullanici_adi));
    // Location bilinçli olarak yoktur (tekil okuma ucu tanımlı değil).
    expect(yanit.headers.location).toBeUndefined();
  });

  it('kullanıcı satırı rol=ogrenci, aktif, geçici şifre bayrağı kapalı ve bcrypt hash ile yazılır', async () => {
    await koordinatorEkle(havuz);
    const govde = gecerliGovde();

    const yanit = await kaydol(govde);

    const kullaniciId = govdeOku<KayitYaniti>(yanit).kullanici_id;
    const satir = await havuz.query<{
      rol: string;
      aktif_mi: boolean;
      sifre_degistirilmeli: boolean;
      sifre_hash: string;
      kullanici_adi: string;
    }>(
      `SELECT rol, aktif_mi, sifre_degistirilmeli, sifre_hash, kullanici_adi
         FROM kullanici WHERE kullanici_id = $1`,
      [kullaniciId],
    );
    const k = satir.rows[0];
    expect(k?.rol).toBe('ogrenci');
    expect(k?.aktif_mi).toBe(true);
    expect(k?.sifre_degistirilmeli).toBe(false);
    expect(k?.kullanici_adi).toBe(govde.kullanici_adi);
    expect(k?.sifre_hash).not.toBe('GucluSifre1');
    expect(k?.sifre_hash).toMatch(/^\$2[aby]\$10\$/);
    expect(await bcrypt.compare('GucluSifre1', k?.sifre_hash ?? '')).toBe(true);
    expect(await sayi('SELECT count(*)::int AS n FROM ogrenci')).toBe(1);
  });

  it("parola baştaki/sondaki boşlukla birlikte hash'lenir (trim edilmez)", async () => {
    await koordinatorEkle(havuz);

    const yanit = await kaydol(gecerliGovde({ sifre: '  bosluklu sifre  ' }));

    expect(yanit.status).toBe(201);
    const sonuc = await havuz.query<{ sifre_hash: string }>(
      'SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1',
      [govdeOku<KayitYaniti>(yanit).kullanici_id],
    );
    const hash = sonuc.rows[0]?.sifre_hash ?? '';
    expect(await bcrypt.compare('  bosluklu sifre  ', hash)).toBe(true);
    expect(await bcrypt.compare('bosluklu sifre', hash)).toBe(false);
  });
});

describe('İK-33 otomatik atama kuralı', () => {
  it('en az aktif öğrencisi olan koordinatöre atanır', async () => {
    const k1 = await koordinatorEkle(havuz);
    const k2 = await koordinatorEkle(havuz);
    await ogrenciEkle(havuz, { koordinatorId: k1 });
    await ogrenciEkle(havuz, { koordinatorId: k1 });
    await ogrenciEkle(havuz, { koordinatorId: k2 });

    expect(atananKoordinator(await kaydol(gecerliGovde()))).toBe(k2);
  });

  it('eşitlikte belirlenimcidir: en küçük koordinator_id (en önce oluşturulan) seçilir', async () => {
    const k1 = await koordinatorEkle(havuz);
    const k2 = await koordinatorEkle(havuz);
    const k3 = await koordinatorEkle(havuz);
    for (const k of [k1, k2, k3]) await ogrenciEkle(havuz, { koordinatorId: k });

    // Her tekrar aynı sonucu verir: eşitlik kuralı rastgele değildir.
    expect(atananKoordinator(await kaydol(gecerliGovde()))).toBe(k1);
  });

  it('tüm koordinatörler boşken sıralı kayıtlar 1,2,3,1 sırasıyla dağılır', async () => {
    const [k1, k2, k3] = [
      await koordinatorEkle(havuz),
      await koordinatorEkle(havuz),
      await koordinatorEkle(havuz),
    ];

    const atamalar: number[] = [];
    for (let i = 0; i < 4; i++) atamalar.push(atananKoordinator(await kaydol(gecerliGovde())));

    expect(atamalar).toEqual([k1, k2, k3, k1]);
  });

  it('pasif öğrenciler sayılmaz: yalnızca pasif öğrencisi olan koordinatör 0 sayılır', async () => {
    const k1 = await koordinatorEkle(havuz);
    const k2 = await koordinatorEkle(havuz);
    for (let i = 0; i < 3; i++) await ogrenciEkle(havuz, { koordinatorId: k1, aktif: false });
    await ogrenciEkle(havuz, { koordinatorId: k2, aktif: true });

    // k1: 3 kayıt ama 0 aktif; k2: 1 aktif → k1.
    expect(atananKoordinator(await kaydol(gecerliGovde()))).toBe(k1);
  });

  it('pasif koordinatör, öğrencisi olmasa bile seçilmez', async () => {
    const k1 = await koordinatorEkle(havuz);
    const k2 = await koordinatorEkle(havuz);
    await koordinatorPasifYap(k1);
    for (let i = 0; i < 5; i++) await ogrenciEkle(havuz, { koordinatorId: k2 });

    expect(atananKoordinator(await kaydol(gecerliGovde()))).toBe(k2);
    expect(await ogrenciSayisi(k1)).toBe(0);
  });

  it('yeni eklenen (öğrencisiz) koordinatör öncelik alır (AC-34.3)', async () => {
    const k1 = await koordinatorEkle(havuz);
    for (let i = 0; i < 4; i++) await ogrenciEkle(havuz, { koordinatorId: k1 });
    const yeni = await koordinatorEkle(havuz);

    expect(atananKoordinator(await kaydol(gecerliGovde()))).toBe(yeni);
  });

  it('tek aktif koordinatör varsa öğrenci ona atanır', async () => {
    const k1 = await koordinatorEkle(havuz);
    const pasif = await koordinatorEkle(havuz);
    await koordinatorPasifYap(pasif);

    expect(atananKoordinator(await kaydol(gecerliGovde()))).toBe(k1);
  });
});

describe('Aktif koordinatör yok (AC-25.4, NFR-05)', () => {
  it('hiç koordinatör yokken 422 IS_KURALI_IHLALI döner; kullanıcı ve öğrenci satırı oluşmaz', async () => {
    const yanit = await kaydol(gecerliGovde());

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.kod).toBe('IS_KURALI_IHLALI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe('Şu anda öğrenci kaydı alınamıyor');
    expect(await sayi('SELECT count(*)::int AS n FROM kullanici')).toBe(0);
    expect(await sayi('SELECT count(*)::int AS n FROM ogrenci')).toBe(0);
  });

  it('yalnızca pasif koordinatörler varken de kayıt alınamaz ve kullanıcı satırı kalmaz', async () => {
    const k1 = await koordinatorEkle(havuz);
    await koordinatorPasifYap(k1);
    const kullaniciOnce = await sayi('SELECT count(*)::int AS n FROM kullanici');

    const yanit = await kaydol(gecerliGovde());

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.ogrenci.kayitAlinamiyor);
    expect(await sayi('SELECT count(*)::int AS n FROM kullanici')).toBe(kullaniciOnce);
    expect(await sayi('SELECT count(*)::int AS n FROM ogrenci')).toBe(0);
  });

  it('kullanıcı adı aynı istekte daha sonra tekrar denenebilir: önceki başarısız deneme ad tüketmez', async () => {
    const govde = gecerliGovde({ kullanici_adi: 'tekrar.deneme' });
    expect((await kaydol(govde)).status).toBe(422);
    await koordinatorEkle(havuz);

    expect((await kaydol(govde)).status).toBe(201);
  });
});

describe('Çakışmalar (AC-25.3)', () => {
  async function mevcutOgrenci(): Promise<Record<string, unknown>> {
    await koordinatorEkle(havuz);
    const govde = gecerliGovde({
      kullanici_adi: 'mevcut.ogrenci',
      eposta: 'mevcut@ornek.example',
      ogrenci_no: '20269999',
    });
    expect((await kaydol(govde)).status).toBe(201);
    return govde;
  }

  async function sayimlar(): Promise<{ kullanici: number; ogrenci: number }> {
    return {
      kullanici: await sayi('SELECT count(*)::int AS n FROM kullanici'),
      ogrenci: await sayi('SELECT count(*)::int AS n FROM ogrenci'),
    };
  }

  it('kullanılmış kullanıcı adı 409 ve alan kullanici_adi', async () => {
    await mevcutOgrenci();
    const once = await sayimlar();

    const yanit = await kaydol(gecerliGovde({ kullanici_adi: 'mevcut.ogrenci' }));

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      kullanici_adi: 'Bu kullanıcı adı zaten kullanılıyor',
    });
    expect(await sayimlar()).toEqual(once);
  });

  it('kullanılmış e-posta (büyük/küçük harf duyarsız) 409 ve alan eposta', async () => {
    await mevcutOgrenci();
    const once = await sayimlar();

    const yanit = await kaydol(gecerliGovde({ eposta: 'MEVCUT@Ornek.Example' }));

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      eposta: 'Bu e-posta adresi zaten kayıtlı',
    });
    expect(await sayimlar()).toEqual(once);
  });

  it('kullanılmış öğrenci numarası 409 ve alan ogrenci_no; oluşan kullanıcı satırı geri alınır', async () => {
    await mevcutOgrenci();
    const once = await sayimlar();

    const yanit = await kaydol(gecerliGovde({ ogrenci_no: '20269999' }));

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      ogrenci_no: 'Bu öğrenci numarası zaten kayıtlı',
    });
    // Kullanıcı insert'i öğrenci insert'inden ÖNCE yapılır; sayının değişmemesi ROLLBACK'in kanıtıdır.
    expect(await sayimlar()).toEqual(once);
  });

  it('başarısız kayıttan sonra aynı kullanıcı adı yeni (düzeltilmiş) kayıtta kullanılabilir', async () => {
    await mevcutOgrenci();
    const govde = gecerliGovde({ kullanici_adi: 'yeni.ad', ogrenci_no: '20269999' });
    expect((await kaydol(govde)).status).toBe(409);

    expect((await kaydol({ ...govde, ogrenci_no: '20268888' })).status).toBe(201);
  });

  it('kullanıcı adı, firma hesabıyla da çakışır (kullanici tablosu ortaktır) ve büyük harfli eski kayıtla çakışır', async () => {
    await koordinatorEkle(havuz);
    await havuz.query(
      `INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol)
       VALUES ('Eski.Firma', 'eski@ornek.example', 'x', 'firma')`,
    );
    await firmaEkle(havuz);

    const yanit = await kaydol(gecerliGovde({ kullanici_adi: 'eski.firma' }));

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('kullanici_adi');
  });

  it('aynı öğrenci numarası eşzamanlı iki kayıtta yalnızca birine verilir', async () => {
    await koordinatorEkle(havuz);
    await koordinatorEkle(havuz);

    const yanitlar = await Promise.all([
      kaydol(gecerliGovde({ ogrenci_no: '20261111' })),
      kaydol(gecerliGovde({ ogrenci_no: '20261111' })),
    ]);

    expect(yanitlar.map((y) => y.status).sort()).toEqual([201, 409]);
    expect(await sayi('SELECT count(*)::int AS n FROM ogrenci')).toBe(1);
    expect(await sayi(`SELECT count(*)::int AS n FROM kullanici WHERE rol = 'ogrenci'`)).toBe(1);
  });
});

describe('Doğrulama (firma kaydıyla birebir parola/kullanıcı adı kuralları)', () => {
  async function hatayiAl(govde: Record<string, unknown>) {
    await koordinatorEkle(havuz);
    const yanit = await kaydol(govde);
    return { yanit, alanlar: hataGovdesi(yanit).hata.alanlar };
  }

  it.each([
    ['parola 7 karakter', { sifre: 'Kisa123' }, 'sifre', MESAJ.alan.sifreKisa],
    ['parola 73 bayt', { sifre: 'a'.repeat(73) }, 'sifre', MESAJ.alan.sifreUzun],
    [
      'parola çok baytlı 37 karakter (74 bayt)',
      { sifre: 'ş'.repeat(37) },
      'sifre',
      MESAJ.alan.sifreUzun,
    ],
    ['parola NUL', { sifre: 'abcdefg\u0000h' }, 'sifre', MESAJ.alan.gecersizKarakter],
    ['parola yok', { sifre: undefined }, 'sifre', MESAJ.alan.zorunlu],
    [
      'kullanıcı adı büyük harf',
      { kullanici_adi: 'Ogrenci1' },
      'kullanici_adi',
      MESAJ.alan.kullaniciAdiKarakter,
    ],
    [
      'kullanıcı adı noktayla başlar',
      { kullanici_adi: '.ali' },
      'kullanici_adi',
      MESAJ.alan.kullaniciAdiKarakter,
    ],
    [
      'kullanıcı adı ardışık nokta',
      { kullanici_adi: 'a..b' },
      'kullanici_adi',
      MESAJ.alan.kullaniciAdiKarakter,
    ],
    [
      'kullanıcı adı Türkçe harf',
      { kullanici_adi: 'şeyma' },
      'kullanici_adi',
      MESAJ.alan.kullaniciAdiKarakter,
    ],
    [
      'kullanıcı adı 2 karakter',
      { kullanici_adi: 'ab' },
      'kullanici_adi',
      'En az 3 karakter olmalıdır',
    ],
    [
      'kullanıcı adı 51 karakter',
      { kullanici_adi: 'a'.repeat(51) },
      'kullanici_adi',
      'En fazla 50 karakter olabilir',
    ],
    ['e-posta biçimi', { eposta: 'gecersiz' }, 'eposta', MESAJ.alan.eposta],
    ['e-posta yok', { eposta: undefined }, 'eposta', MESAJ.alan.zorunlu],
    ['öğrenci no boş', { ogrenci_no: '  ' }, 'ogrenci_no', MESAJ.alan.bosOlamaz],
    [
      'öğrenci no 21 karakter',
      { ogrenci_no: '1'.repeat(21) },
      'ogrenci_no',
      'En fazla 20 karakter olabilir',
    ],
    ['öğrenci no yok', { ogrenci_no: undefined }, 'ogrenci_no', MESAJ.alan.zorunlu],
    ['ad 51 karakter', { ad: 'a'.repeat(51) }, 'ad', 'En fazla 50 karakter olabilir'],
    ['ad boş', { ad: '' }, 'ad', MESAJ.alan.bosOlamaz],
    ['soyad 51 karakter', { soyad: 'a'.repeat(51) }, 'soyad', 'En fazla 50 karakter olabilir'],
    ['bölüm 101 karakter', { bolum: 'a'.repeat(101) }, 'bolum', 'En fazla 100 karakter olabilir'],
    ['ad görünmez karakter', { ad: 'De​niz' }, 'ad', MESAJ.alan.gecersizKarakter],
    ['sınıf 0', { sinif: 0 }, 'sinif', MESAJ.alan.sinif],
    ['sınıf 5', { sinif: 5 }, 'sinif', MESAJ.alan.sinif],
    ['sınıf ondalık', { sinif: 2.5 }, 'sinif', MESAJ.alan.sinif],
    ['sınıf metin', { sinif: '2' }, 'sinif', MESAJ.alan.sinif],
    ['sınıf null', { sinif: null }, 'sinif', MESAJ.alan.bosOlamaz],
    ['sınıf yok', { sinif: undefined }, 'sinif', MESAJ.alan.zorunlu],
    [
      'rol (kayıt formunda koordinatör rolü yok)',
      { rol: 'koordinator' },
      'rol',
      MESAJ.alan.kabulEdilmez,
    ],
    ['koordinator_id', { koordinator_id: 1 }, 'koordinator_id', MESAJ.alan.kabulEdilmez],
    ['aktif_mi', { aktif_mi: false }, 'aktif_mi', MESAJ.alan.kabulEdilmez],
    ['sifre_hash', { sifre_hash: 'x' }, 'sifre_hash', MESAJ.alan.kabulEdilmez],
    ['hakkimda', { hakkimda: 'x' }, 'hakkimda', MESAJ.alan.kabulEdilmez],
  ])('%s → 422 %s', async (_ad, ek, alan, mesaj) => {
    const { yanit, alanlar } = await hatayiAl(gecerliGovde(ek));

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(alanlar[alan]).toBe(mesaj);
    expect(await sayi('SELECT count(*)::int AS n FROM ogrenci')).toBe(0);
    expect(await sayi(`SELECT count(*)::int AS n FROM kullanici WHERE rol = 'ogrenci'`)).toBe(0);
  });

  it.each([
    ['72 baytlık parola', { sifre: 'a'.repeat(72) }],
    ['8 karakterlik parola', { sifre: 'abcdefgh' }],
    ['3 karakterlik kullanıcı adı', { kullanici_adi: 'abc' }],
    ['50 karakterlik kullanıcı adı', { kullanici_adi: 'a'.repeat(50) }],
    ['20 karakterlik öğrenci no', { ogrenci_no: '1'.repeat(20) }],
    ['sınıf 1', { sinif: 1 }],
    ['sınıf 4', { sinif: 4 }],
    ['50 karakterlik ad ve soyad', { ad: 'a'.repeat(50), soyad: 'b'.repeat(50) }],
    ['100 karakterlik bölüm', { bolum: 'b'.repeat(100) }],
  ])('sınır değeri kabul edilir: %s', async (_ad, ek) => {
    await koordinatorEkle(havuz);

    const yanit = await kaydol(gecerliGovde(ek));

    expect(yanit.status).toBe(201);
  });

  it('gövde yok → 422 ve tüm zorunlu alanlar raporlanır', async () => {
    const yanit = await request(app).post(YOL);

    expect(yanit.status).toBe(422);
    expect(Object.keys(hataGovdesi(yanit).hata.alanlar).sort()).toEqual(
      ['ad', 'bolum', 'eposta', 'kullanici_adi', 'ogrenci_no', 'sifre', 'sinif', 'soyad'].sort(),
    );
  });

  it('bozuk JSON 400 döner', async () => {
    const yanit = await request(app)
      .post(YOL)
      .set('Content-Type', 'application/json')
      .send('{"ad":');

    expect(yanit.status).toBe(400);
  });
});

describe('Eşzamanlı kayıtlar ve koordinatör kilidi (İK-33 yarışı)', () => {
  it('9 eşzamanlı kayıt 3 koordinatöre tam eşit (3-3-3) dağılır; kilitsiz olsaydı yığılırdı', async () => {
    const koordinatorler = [
      await koordinatorEkle(havuz),
      await koordinatorEkle(havuz),
      await koordinatorEkle(havuz),
    ];

    const yanitlar = await Promise.all(Array.from({ length: 9 }, () => kaydol(gecerliGovde())));

    expect(yanitlar.map((y) => y.status)).toEqual(Array.from({ length: 9 }, () => 201));
    const dagilim = await Promise.all(koordinatorler.map((k) => ogrenciSayisi(k)));
    expect(dagilim).toEqual([3, 3, 3]);
  }, 30_000);

  it('dengesiz başlangıçta (0 ve 2 öğrenci) 6 eşzamanlı kayıt belirlenimci biçimde 4-4 sonuç verir', async () => {
    const k1 = await koordinatorEkle(havuz);
    const k2 = await koordinatorEkle(havuz);
    await ogrenciEkle(havuz, { koordinatorId: k2 });
    await ogrenciEkle(havuz, { koordinatorId: k2 });

    const yanitlar = await Promise.all(Array.from({ length: 6 }, () => kaydol(gecerliGovde())));

    expect(yanitlar.every((y) => y.status === 201)).toBe(true);
    expect([await ogrenciSayisi(k1), await ogrenciSayisi(k2)]).toEqual([4, 4]);
  }, 30_000);

  it("yarış deterministik zorlanır: ilk kayıt INSERT'te takılıyken ikinci kayıt sayımı kilitte bekler, sonuç 1-1 olur", async () => {
    // Senaryo: ogrenci tablosuna yazma dışarıdan kilitlenir. Kilit stratejisi YOKSA iki kayıt da
    // sayımı (0,0) görür, ikisi de en küçük id'li koordinatörü seçer ve sonuç 2-0 olur. Strateji
    // VARSA ikinci kayıt koordinatör kilidinde bekler, birincinin öğrencisini görür ve sonuç 1-1 olur.
    const k1 = await koordinatorEkle(havuz);
    const k2 = await koordinatorEkle(havuz);
    const kilitci = new pg.Client({
      connectionString: loadTestConfig().testDatabaseUrl,
      application_name: 'kilit-testi',
    });
    await kilitci.connect();
    let acik = false;
    try {
      await kilitci.query('BEGIN');
      acik = true;
      await kilitci.query('LOCK TABLE ogrenci IN SHARE ROW EXCLUSIVE MODE');

      const istekler = [kaydol(gecerliGovde()), kaydol(gecerliGovde())].map((i) =>
        i.then((y) => y),
      );

      // İki kayıt da bir kilitte beklemeli: biri ogrenci INSERT'inde, diğeri koordinatör kilidinde.
      const bitis = Date.now() + 4_000;
      let bekleyen = 0;
      while (Date.now() < bitis && bekleyen < 2) {
        bekleyen = await sayi(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND application_name = 'staj-api'
              AND wait_event_type = 'Lock'`,
        );
        if (bekleyen < 2) await new Promise((r) => setTimeout(r, 25));
      }
      expect(bekleyen).toBe(2);

      await kilitci.query('COMMIT');
      acik = false;

      const yanitlar = await Promise.all(istekler);
      expect(yanitlar.map((y) => y.status)).toEqual([201, 201]);
      expect([await ogrenciSayisi(k1), await ogrenciSayisi(k2)]).toEqual([1, 1]);
    } finally {
      if (acik) await kilitci.query('ROLLBACK');
      await kilitci.end();
    }
  }, 15_000);

  it('koordinatör satırı başka işlemde kilitliyken kayıt bekler, kilit kalkınca tamamlanır', async () => {
    const k1 = await koordinatorEkle(havuz);
    const kilitci = new pg.Client({
      connectionString: loadTestConfig().testDatabaseUrl,
      application_name: 'kilit-testi',
    });
    await kilitci.connect();
    let acik = false;
    try {
      await kilitci.query('BEGIN');
      acik = true;
      await kilitci.query('SELECT 1 FROM koordinator WHERE koordinator_id = $1 FOR UPDATE', [k1]);

      const istek = kaydol(gecerliGovde()).then((y) => y);

      // Kayıt isteğinin koordinatör kilidinde beklediği kanıtlanana kadar yoklanır.
      const bitis = Date.now() + 4_000;
      let bekleyen = 0;
      while (Date.now() < bitis && bekleyen < 1) {
        bekleyen = await sayi(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND application_name = 'staj-api'
              AND wait_event_type = 'Lock' AND query ILIKE '%NO KEY UPDATE OF c%'`,
        );
        if (bekleyen < 1) await new Promise((r) => setTimeout(r, 25));
      }
      expect(bekleyen).toBe(1);
      // Beklerken öğrenci satırı yazılmamıştır (kilit yazmayı engelliyor).
      expect(await sayi('SELECT count(*)::int AS n FROM ogrenci')).toBe(0);

      await kilitci.query('COMMIT');
      acik = false;

      const yanit = await istek;
      expect(yanit.status).toBe(201);
      expect(govdeOku<KayitYaniti>(yanit).koordinator.koordinator_id).toBe(k1);
    } finally {
      if (acik) await kilitci.query('ROLLBACK');
      await kilitci.end();
    }
  }, 15_000);

  it("kilit beklemesi lock_timeout'u aşarsa 409 ESZAMANLI_ISLEM döner ve kullanıcı satırı kalmaz", async () => {
    const k1 = await koordinatorEkle(havuz);
    const kisaHavuz = createTestPool(300);
    const kisaApp = createTestApp(kisaHavuz);
    const kilitci = new pg.Client({
      connectionString: loadTestConfig().testDatabaseUrl,
      application_name: 'kilit-testi',
    });
    await kilitci.connect();
    try {
      await kilitci.query('BEGIN');
      await kilitci.query('SELECT 1 FROM koordinator WHERE koordinator_id = $1 FOR UPDATE', [k1]);

      const yanit = await request(kisaApp).post(YOL).send(gecerliGovde());

      expect(yanit.status).toBe(409);
      expect(hataGovdesi(yanit).hata.kod).toBe('ESZAMANLI_ISLEM');
      expect(await sayi("SELECT count(*)::int AS n FROM kullanici WHERE rol = 'ogrenci'")).toBe(0);
    } finally {
      await kilitci.query('ROLLBACK');
      await kilitci.end();
      await kisaHavuz.end();
    }
  }, 15_000);
});

describe('yönlendirme: mevcut uçlarla çakışma yok (404/405 regresyonu)', () => {
  it('GET /ogrenciler (koordinatör listesi) kayıt ucu eklendikten sonra da çalışır', async () => {
    const k1 = await koordinatorEkle(havuz);
    await kaydol(gecerliGovde());

    const koordinatorIstemci = oturumlu(app, await koordinatorOturumu(havuz, k1));

    const yanit = await koordinatorIstemci.get(`${YOL}?koordinator_id=${String(k1)}`);

    expect(yanit.status).toBe(200);
    const liste = govdeOku<{ veri: { ogrenci_no: string }[]; sayfalama: { toplam: number } }>(
      yanit,
    );
    expect(liste.sayfalama.toplam).toBe(1);
    // Listeye kayıt verisindeki hesap bilgisi sızmaz.
    expect(JSON.stringify(liste)).not.toContain('@ornek.example');
  });

  it('P2-12 yolu /ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma POST ile kayıt ucuna düşmez: 405', async () => {
    const yanit = await request(app)
      .post(`${YOL}/1/sektorler/1/karsilastirma`)
      .send(gecerliGovde());

    expect(yanit.status).toBe(405);
    expect(yanit.headers.allow).toBe('GET');
  });

  it('GET /ogrenciler/:id tanımsızdır: 404 YOL_BULUNAMADI; POST /ogrenciler/1 de 404', async () => {
    const get = await request(app).get(`${YOL}/1`);
    const post = await request(app).post(`${YOL}/1`).send(gecerliGovde());

    expect(get.status).toBe(404);
    expect(hataGovdesi(get).hata.kod).toBe('YOL_BULUNAMADI');
    expect(post.status).toBe(404);
    expect(hataGovdesi(post).hata.kod).toBe('YOL_BULUNAMADI');
  });

  it('/ogrenciler/kayit adı ayrı bir yol olarak tanımlı DEĞİLDİR (404)', async () => {
    const yanit = await request(app).post(`${YOL}/kayit`).send(gecerliGovde());

    expect(yanit.status).toBe(404);
  });
});
