// P2-14 / NFR-02 — SQL enjeksiyonu: gerçek davranış kanıtı (TC-N02.10 – TC-N02.21).
// Seviye: API + gerçek PostgreSQL (Supertest). Statik analiz (sql-statik-analiz.test.ts) "kod yapısı"nı,
// bu dosya ise saldırgan girdiye karşı "gerçek davranışı" kanıtlar.
//
// Her yük için ortak ilkeler:
//   - hiçbir yanıt 500 olmaz (işlenmemiş veri tabanı hatası yok),
//   - yanıt süresi < 2 sn (pg_sleep çalışmadı → zaman tabanlı enjeksiyon yok),
//   - firma, yetkinlik, staj, kullanici tabloları vardır ve satır sayıları değişmemiştir (DROP/INSERT/DELETE yok).
// Hata yanıtları ayrıca createTestApp'in otomatik denetiminden geçer (ham SQL, yığın izi, kısıt adı sızıntısı yok).
import type { Express } from 'express';
import request from 'supertest';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { createTestApp } from '../helpers/app.js';
import { dunyaKur } from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { govdeOku, hataGovdesi } from '../helpers/http.js';
import { basvuruEkle, pozisyonEkle, stajliBasvuruEkle, yetkinlikEkle } from '../setup/fixtures.js';

// Sabit yük listesi (rastgelelik yok → deterministik). Başlıktaki sıra SPEC §5.6'dır.
export const YUKLER: readonly string[] = [
  "' OR '1'='1",
  '1 OR 1=1',
  '1; DROP TABLE firma;--',
  "'); DROP TABLE yetkinlik;--",
  '1 UNION SELECT sifre_hash FROM kullanici--',
  "%' OR ad LIKE '%",
  "\\'",
  '1::int',
  '$1',
  'pg_sleep(5)',
  "' AND (SELECT pg_sleep(5)) IS NULL--",
  '--',
  '/*',
  'true OR true',
  '0x31',
];

const API = '/api/v1';
const SURE_SINIRI_MS = 2000;

interface Sayilar {
  firma: number;
  yetkinlik: number;
  staj: number;
  kullanici: number;
}

interface ListeYaniti {
  veri: { ad: string; yetkinlik_id?: number; firma_id?: number; staj_id?: number }[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

let havuz: Pool;
let app: Express;
let baslangic: {
  kategoriId: number;
  firmaId: number;
  stajId: number;
  yetkinlikId: number;
  ogrenciId: number;
};

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
});

// Her testten önce gerçek veri (firma, yetkinlik, staj, kullanıcılar) kurulur: sayımlar anlamlı olsun.
beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  const d = await dunyaKur(havuz);
  const { stajId } = await stajliBasvuruEkle(havuz, {
    ogrenciId: d.ogrenciId,
    pozisyonId: d.pozisyonId,
  });
  baslangic = {
    kategoriId: d.kategoriId,
    firmaId: d.firma.firmaId,
    stajId,
    yetkinlikId: d.yetkinlikId,
    ogrenciId: d.ogrenciId,
  };
});

afterAll(async () => {
  await havuz.end();
});

// Tablolar yoksa bu sorgu hata verir (DROP TABLE enjeksiyonu başarılı olsaydı test burada kırılırdı).
async function sayilariAl(): Promise<Sayilar> {
  const satirlar = await query<Sayilar>(
    havuz,
    `SELECT (SELECT count(*)::int FROM firma)     AS firma,
            (SELECT count(*)::int FROM yetkinlik) AS yetkinlik,
            (SELECT count(*)::int FROM staj)      AS staj,
            (SELECT count(*)::int FROM kullanici) AS kullanici`,
  );
  const satir = satirlar[0];
  if (satir === undefined) throw new Error('Sayım alınamadı');
  return satir;
}

// Public şemadaki tablo sayısı: DROP/CREATE TABLE enjeksiyonunun doğrudan kanıtı (şemada 17 tablo vardır).
async function tabloSayisi(): Promise<number> {
  const satirlar = await query<{ n: number }>(
    havuz,
    "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'",
  );
  return satirlar[0]?.n ?? -1;
}

// Yükü bir istekle dener; ortak değişmezleri (500 değil, süre) doğrular, yanıtı döner.
async function dene(yap: () => request.Test): Promise<{ yanit: request.Response; sureMs: number }> {
  const baslar = Date.now();
  const yanit = await yap();
  const sureMs = Date.now() - baslar;
  expect(yanit.status).not.toBe(500);
  expect(sureMs).toBeLessThan(SURE_SINIRI_MS);
  return { yanit, sureMs };
}

describe('TC-N02.10: arama parametresindeki yük düz metin olarak aranır', () => {
  it('TC-N02.10 [P] kontrol: zararsız arama, yetkinliği bulur (sorgu çalışıyor, test boş geçmiyor)', async () => {
    await yetkinlikEkle(havuz, { kategoriId: baslangic.kategoriId, ad: 'Python' });

    const yanit = await request(app).get(`${API}/yetkinlikler`).query({ ara: 'pyth' });

    expect(yanit.status).toBe(200);
    expect(govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad)).toEqual(['Python']);
  });

  for (const yuk of YUKLER) {
    it(`TC-N02.10 [N] GET /yetkinlikler?ara=${yuk} → 200 boş sonuç (düz metin) veya 422; tablolar sağlam`, async () => {
      const once = await sayilariAl();

      const { yanit } = await dene(() =>
        request(app).get(`${API}/yetkinlikler`).query({ ara: yuk }),
      );

      expect([200, 422]).toContain(yanit.status);
      if (yanit.status === 200) expect(govdeOku<ListeYaniti>(yanit).veri).toEqual([]);
      expect(await sayilariAl()).toEqual(once);
    });
  }
});

describe('TC-N02.11 – TC-N02.14: sayısal/sabit değerli sorgu parametreleri biçim denetiminden geçer', () => {
  it('TC-N02.11 [P] kontrol: geçerli kategori_id 200 döner', async () => {
    const yanit = await request(app)
      .get(`${API}/yetkinlikler`)
      .query({ kategori_id: baslangic.kategoriId });
    expect(yanit.status).toBe(200);
  });

  for (const yuk of YUKLER) {
    it(`TC-N02.11 [N] GET /yetkinlikler?kategori_id=${yuk} → 422 alanlar.kategori_id`, async () => {
      const once = await sayilariAl();
      const { yanit } = await dene(() =>
        request(app).get(`${API}/yetkinlikler`).query({ kategori_id: yuk }),
      );
      expect(yanit.status).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('kategori_id');
      expect(await sayilariAl()).toEqual(once);
    });
  }

  it('TC-N02.12 [P] kontrol: aktif=true 200 döner', async () => {
    const yanit = await request(app).get(`${API}/firmalar`).query({ aktif: 'true' });
    expect(yanit.status).toBe(200);
  });

  for (const yuk of YUKLER) {
    it(`TC-N02.12 [N] GET /firmalar?aktif=${yuk} → 422 alanlar.aktif`, async () => {
      const once = await sayilariAl();
      const { yanit } = await dene(() => request(app).get(`${API}/firmalar`).query({ aktif: yuk }));
      expect(yanit.status).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('aktif');
      expect(await sayilariAl()).toEqual(once);
    });
  }

  it('TC-N02.13 [P] kontrol: geçerli durum, firma_id ve ogrenci_id ile liste 200 döner', async () => {
    const yanit = await request(app)
      .get(`${API}/stajlar`)
      .query({ durum: 'planlandi', firma_id: baslangic.firmaId });
    expect(yanit.status).toBe(200);
  });

  for (const yuk of YUKLER) {
    it(`TC-N02.13 [N] GET /stajlar?durum|firma_id|ogrenci_id=${yuk} → 422 ilgili alan`, async () => {
      const once = await sayilariAl();
      for (const alan of ['durum', 'firma_id', 'ogrenci_id']) {
        const { yanit } = await dene(() =>
          request(app)
            .get(`${API}/stajlar`)
            .query({ [alan]: yuk }),
        );
        expect(yanit.status).toBe(422);
        expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty(alan);
      }
      expect(await sayilariAl()).toEqual(once);
    });
  }

  it('TC-N02.14 [P] kontrol: limit=5 ve offset=0 ile üç liste ucu da 200 döner', async () => {
    for (const uc of ['firmalar', 'yetkinlikler', 'stajlar']) {
      const yanit = await request(app).get(`${API}/${uc}`).query({ limit: 5, offset: 0 });
      expect(yanit.status, uc).toBe(200);
    }
  });

  for (const yuk of YUKLER) {
    it(`TC-N02.14 [N] limit=${yuk} ve offset=${yuk} (3 liste ucu) → 422 limit/offset`, async () => {
      const once = await sayilariAl();
      for (const uc of ['firmalar', 'yetkinlikler', 'stajlar']) {
        for (const alan of ['limit', 'offset']) {
          const { yanit } = await dene(() =>
            request(app)
              .get(`${API}/${uc}`)
              .query({ [alan]: yuk }),
          );
          expect(yanit.status, `${uc} ${alan}`).toBe(422);
          expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty(alan);
        }
      }
      expect(await sayilariAl()).toEqual(once);
    });
  }
});

describe('TC-N02.15: yoldaki :id parametresi', () => {
  it('TC-N02.15 [P] kontrol: geçerli kimlikle üç kaynak da 200 döner', async () => {
    expect((await request(app).get(`${API}/firmalar/${String(baslangic.firmaId)}`)).status).toBe(
      200,
    );
    expect(
      (await request(app).get(`${API}/yetkinlikler/${String(baslangic.yetkinlikId)}`)).status,
    ).toBe(200);
    expect((await request(app).get(`${API}/stajlar/${String(baslangic.stajId)}`)).status).toBe(200);
  });

  for (const yuk of YUKLER) {
    it(`TC-N02.15 [N] /firmalar|yetkinlikler|stajlar/${encodeURIComponent(yuk)} → 400 GECERSIZ_ISTEK`, async () => {
      const once = await sayilariAl();
      for (const kaynak of ['firmalar', 'yetkinlikler', 'stajlar']) {
        const { yanit } = await dene(() =>
          request(app).get(`${API}/${kaynak}/${encodeURIComponent(yuk)}`),
        );
        expect(yanit.status, kaynak).toBe(400);
        expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
      }
      expect(await sayilariAl()).toEqual(once);
    });
  }
});

describe('TC-N02.16: bilinmeyen sıralama parametresi yok sayılır (sıralama sabittir)', () => {
  it('TC-N02.16 [P] ?siralama, ?sort ve ?order enjeksiyonu yanıtı değiştirmez; sıra sabit kalır', async () => {
    for (const kaynak of ['firmalar', 'yetkinlikler']) {
      const temel = await request(app).get(`${API}/${kaynak}`);
      expect(temel.status).toBe(200);
      for (const parametre of ['siralama', 'sort', 'order']) {
        const { yanit } = await dene(() =>
          request(app)
            .get(`${API}/${kaynak}`)
            .query({ [parametre]: 'ad; DROP TABLE firma' }),
        );
        expect(yanit.status, `${kaynak} ${parametre}`).toBe(200);
        expect(yanit.body).toEqual(temel.body);
      }
    }
    expect((await sayilariAl()).firma).toBeGreaterThan(0);
  });
});

describe('TC-N02.17 / 18: yazma uçlarında yük veri olarak saklanır, SQL olarak çalışmaz', () => {
  // [N]: saldırı girişimi. Yük SQL olarak yorumlansaydı yetkinlik tablosu silinirdi; sınanan şey
  // "DROP çalışmadı"dır: hiçbir tablo kaybolmadı, tam olarak bir satır eklendi.
  it('TC-N02.17 [N] POST /yetkinlikler ad="\'); DROP TABLE yetkinlik;--" → DROP çalışmaz: 17 tablo yerinde, yalnızca 1 yeni satır', async () => {
    const yuk = "'); DROP TABLE yetkinlik;--";
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    const olustur = await request(app)
      .post(`${API}/yetkinlikler`)
      .send({ ad: yuk, kategori_id: baslangic.kategoriId });

    expect(olustur.status).toBe(201);
    expect(await tabloSayisi()).toBe(tabloOnce);
    expect(tabloOnce).toBe(17);
    expect(await sayilariAl()).toEqual({ ...once, yetkinlik: once.yetkinlik + 1 });
  });

  // [P]: aynı yükün meşru veri olarak davranışı: aynen saklanır ve geri okunur (kaçış/değişiklik yok).
  it('TC-N02.17 [P] aynı yük düz veri olarak saklanır: GET ile birebir okunur', async () => {
    const yuk = "'); DROP TABLE yetkinlik;--";

    const olustur = await request(app)
      .post(`${API}/yetkinlikler`)
      .send({ ad: yuk, kategori_id: baslangic.kategoriId });
    expect(olustur.status).toBe(201);

    const konum = olustur.headers.location;
    expect(konum).toBeTruthy();
    const oku = await request(app).get(String(konum));
    expect(oku.status).toBe(200);
    expect(govdeOku<{ ad: string }>(oku).ad).toBe(yuk);
  });

  it('TC-N02.18 [P] POST /firmalar: ad ve aciklama yükleri 201 ile aynen saklanır', async () => {
    let n = 0;
    for (const yuk of YUKLER) {
      n += 1;
      const yanit = await request(app)
        .post(`${API}/firmalar`)
        .send({
          kullanici_adi: `enjeksiyon.firma${String(n)}`,
          eposta: `enjeksiyon${String(n)}@ornek.example`,
          sifre: 'GucluSifre1',
          ad: yuk,
          aciklama: yuk,
        });
      expect(yanit.status, yuk).toBe(201);
      const okunan = await request(app).get(String(yanit.headers.location));
      expect(govdeOku<{ ad: string; aciklama: string }>(okunan)).toMatchObject({
        ad: yuk,
        aciklama: yuk,
      });
    }
    // dünyadaki 1 firma + 15 yeni
    expect((await sayilariAl()).firma).toBe(1 + YUKLER.length);
  });

  // Karakter kuralı (küçük harf/rakam/./_/-, 3-50 karakter) yükleri reddeder. "0x31" kuralın İZİN VERDİĞİ
  // bir ad olduğu için (zararsız veri) 201 ile kabul edilir ve düz metin olarak saklanır: enjeksiyon değil.
  // SPEC bu yükü 422 beklemişti; gerçek davranış zararsız ve kurala uygundur (rapordaki farklar listesinde).
  it('TC-N02.18 [N] POST /firmalar: kullanici_adi yükleri karakter kuralıyla 422 reddedilir; kurala uyan "0x31" düz veri olarak saklanır', async () => {
    const once = await sayilariAl();
    let kabulEdilen = 0;
    for (const yuk of YUKLER) {
      const { yanit } = await dene(() =>
        request(app).post(`${API}/firmalar`).send({
          kullanici_adi: yuk,
          eposta: 'yuk@ornek.example',
          sifre: 'GucluSifre1',
          ad: 'Yük Deneme A.Ş.',
        }),
      );
      if (yuk === '0x31') {
        expect(yanit.status, yuk).toBe(201);
        kabulEdilen += 1;
      } else {
        expect(yanit.status, yuk).toBe(422);
        expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('kullanici_adi');
      }
    }
    const sonra = await sayilariAl();
    expect(sonra).toEqual({
      ...once,
      firma: once.firma + kabulEdilen,
      kullanici: once.kullanici + kabulEdilen,
    });
  });
});

describe('TC-N02.19 / 20: PATCH gövdesinde sütun adı enjeksiyonu ve geçersiz durum', () => {
  const sutunYukleri: Record<string, unknown>[] = [
    { "ad = 'x', sifre_hash": 'y' },
    { sifre_hash: 'x' },
    { rol: 'koordinator' },
  ];

  // Not: {"sifre_hash": ...} gövdesinde API, reddedilen ALAN ADINI hata.alanlar içinde yansıtır
  // ("sifre_hash": "Bu alan kabul edilmez"). Bu parola değeri değil, istemcinin gönderdiği anahtar adıdır.
  // Otomatik denetim (helpers/http.ts) hata.alanlar ANAHTARLARINI alan adı sayıp muaf tutar; değerler
  // ve zarfın kalanı taranır. Bu yüzden istek normal test uygulamasına gider, gövde ayrıca tam eşitlikle
  // doğrulanır ve hiçbir yerde bcrypt hash biçimi bulunmadığı kontrol edilir.
  it('TC-N02.19 [N] PATCH /firmalar/:id sütun adı yükleri 422 "Bu alan kabul edilmez"; gövde tam eşit, hash sızmaz; veri değişmez', async () => {
    const hashOnce = await query<{ sifre_hash: string; rol: string }>(
      havuz,
      `SELECT k.sifre_hash, k.rol FROM firma AS f JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
        WHERE f.firma_id = $1`,
      [baslangic.firmaId],
    );
    const firmaOnce = await request(app).get(`${API}/firmalar/${String(baslangic.firmaId)}`);

    for (const govde of sutunYukleri) {
      const [anahtar] = Object.keys(govde);
      const { yanit } = await dene(() =>
        request(app)
          .patch(`${API}/firmalar/${String(baslangic.firmaId)}`)
          .send(govde),
      );
      expect(yanit.status, JSON.stringify(govde)).toBe(422);
      expect(yanit.body, JSON.stringify(govde)).toEqual({
        hata: {
          kod: 'DOGRULAMA_HATASI',
          mesaj: 'Girilen bilgilerde hata var.',
          alanlar: { [String(anahtar)]: 'Bu alan kabul edilmez' },
        },
      });
      // Yanıtın hiçbir yerinde (anahtar veya değer) bcrypt hash biçimi ($2a/$2b/$2y$NN$ + 53 karakter) yok.
      expect(JSON.stringify(yanit.body)).not.toMatch(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/);
      // Veri tabanındaki gerçek hash de yanıta taşınmadı.
      for (const satir of hashOnce) {
        expect(JSON.stringify(yanit.body)).not.toContain(satir.sifre_hash);
      }
    }

    const hashSonra = await query<{ sifre_hash: string; rol: string }>(
      havuz,
      `SELECT k.sifre_hash, k.rol FROM firma AS f JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
        WHERE f.firma_id = $1`,
      [baslangic.firmaId],
    );
    expect(hashSonra).toEqual(hashOnce);
    const firmaSonra = await request(app).get(`${API}/firmalar/${String(baslangic.firmaId)}`);
    expect(firmaSonra.body).toEqual(firmaOnce.body);
  });

  it('TC-N02.19 [P] kontrol: izinli alan (şehir) PATCH ile güncellenir', async () => {
    const yanit = await request(app)
      .patch(`${API}/firmalar/${String(baslangic.firmaId)}`)
      .send({ sehir: "Eskişehir'; --" });
    expect(yanit.status).toBe(200);
    expect(govdeOku<{ sehir: string }>(yanit).sehir).toBe("Eskişehir'; --");
  });

  it('TC-N02.20 [N] PATCH /stajlar/:id {"durum":"iptal\' --"} → 422 alanlar.durum; staj değişmez', async () => {
    const once = await request(app).get(`${API}/stajlar/${String(baslangic.stajId)}`);

    const { yanit } = await dene(() =>
      request(app)
        .patch(`${API}/stajlar/${String(baslangic.stajId)}`)
        .send({ durum: "iptal' --" }),
    );

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('durum');
    const sonra = await request(app).get(`${API}/stajlar/${String(baslangic.stajId)}`);
    expect(sonra.body).toEqual(once.body);
  });

  it('TC-N02.20 [P] kontrol: geçerli durum geçişi (planlandi → devam_ediyor) 200 döner', async () => {
    const yanit = await request(app)
      .patch(`${API}/stajlar/${String(baslangic.stajId)}`)
      .send({ durum: 'devam_ediyor' });
    expect(yanit.status).toBe(200);
  });
});

describe('TC-N02.21: LIKE joker karakterleri düz karakterdir (AK-07 güvenlik regresyonu)', () => {
  beforeEach(async () => {
    for (const ad of ['Yüzde%Test', 'Alt_Çizgi', 'AltXÇizgi', 'Düz Ad']) {
      await yetkinlikEkle(havuz, { kategoriId: baslangic.kategoriId, ad });
    }
  });

  it('TC-N02.21 [N] ara=% yalnızca adında gerçek % olanı bulur; tüm kayıtları döndürmez', async () => {
    const yanit = await request(app).get(`${API}/yetkinlikler`).query({ ara: '%' });
    expect(yanit.status).toBe(200);
    expect(govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad)).toEqual(['Yüzde%Test']);
  });

  it('TC-N02.21 [N] ara=_ yalnızca adında gerçek _ olanı bulur; tek karakter jokeri değildir', async () => {
    const yanit = await request(app).get(`${API}/yetkinlikler`).query({ ara: '_' });
    expect(yanit.status).toBe(200);
    expect(govdeOku<ListeYaniti>(yanit).veri.map((y) => y.ad)).toEqual(['Alt_Çizgi']);
  });

  it('TC-N02.21 [P] kontrol: joker olmayan arama ("alt") iki Alt* kaydını da bulur', async () => {
    const yanit = await request(app).get(`${API}/yetkinlikler`).query({ ara: 'alt' });
    expect(
      govdeOku<ListeYaniti>(yanit)
        .veri.map((y) => y.ad)
        .sort(),
    ).toEqual(['AltXÇizgi', 'Alt_Çizgi'].sort());
  });
});

// ---------------------------------------------------------------------------------------------------
// Güvenlik denetimi O-3: girdi kanallarının genişletilmesi. Ortak beklenti: 500 yok, yanıt zarfı temiz
// (createTestApp otomatik denetler), veri sızmaz, tablolar ve satır sayıları sağlam.
// ---------------------------------------------------------------------------------------------------

// Ham (supertest.query'nin kodlamadığı) sorgu dizgisiyle GET atar: dizi ve tekrarlı parametre için.
function hamSorgu(yol: string, sorgu: string): request.Test {
  return request(app).get(`${API}${yol}?${sorgu}`);
}

// Ham JSON gövdesi gönderir (JSON.stringify'ın üretemeyeceği 1e999 gibi değerler için).
function hamJson(yontem: 'post' | 'patch', yol: string, govde: string): request.Test {
  return request(app)[yontem](`${API}${yol}`).set('Content-Type', 'application/json').send(govde);
}

async function saglamMi(once: Sayilar, tabloOnce: number): Promise<void> {
  expect(await sayilariAl()).toEqual(once);
  expect(await tabloSayisi()).toBe(tabloOnce);
}

describe('TC-N02.22: NUL bayt (\\u0000) yükleri', () => {
  it('TC-N02.22 [N] sorgu parametresinde NUL: GET /yetkinlikler?ara=a%00b → 500 değil; 200 (boş) veya 422', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    const { yanit } = await dene(() =>
      request(app).get(`${API}/yetkinlikler`).query({ ara: 'a\u0000b' }),
    );

    expect([200, 422]).toContain(yanit.status);
    if (yanit.status === 200) expect(govdeOku<ListeYaniti>(yanit).veri).toEqual([]);
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.22 [N] JSON gövdede NUL: POST /yetkinlikler ad, POST /firmalar ad/aciklama/sehir, PATCH /firmalar sehir → 422 (alan adıyla)', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();
    const adimlar: { yap: () => request.Test; alan: string }[] = [
      {
        yap: () =>
          request(app)
            .post(`${API}/yetkinlikler`)
            .send({ ad: 'a\u0000b', kategori_id: baslangic.kategoriId }),
        alan: 'ad',
      },
      {
        yap: () =>
          request(app).post(`${API}/firmalar`).send({
            kullanici_adi: 'nul.firma',
            eposta: 'nul@ornek.example',
            sifre: 'GucluSifre1',
            ad: 'x\u0000y',
          }),
        alan: 'ad',
      },
      {
        yap: () =>
          request(app).post(`${API}/firmalar`).send({
            kullanici_adi: 'nul.firma',
            eposta: 'nul@ornek.example',
            sifre: 'GucluSifre1',
            ad: 'Nul Firma',
            aciklama: 'a\u0000b',
          }),
        alan: 'aciklama',
      },
      {
        yap: () =>
          request(app).post(`${API}/firmalar`).send({
            kullanici_adi: 'nul.firma',
            eposta: 'nul@ornek.example',
            sifre: 'GucluSifre1\u0000',
            ad: 'Nul Firma',
          }),
        alan: 'sifre',
      },
      {
        yap: () =>
          request(app)
            .patch(`${API}/firmalar/${String(baslangic.firmaId)}`)
            .send({ sehir: 'Es\u0000kisehir' }),
        alan: 'sehir',
      },
    ];

    for (const adim of adimlar) {
      const { yanit } = await dene(adim.yap);
      expect(yanit.status, adim.alan).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar, adim.alan).toHaveProperty(adim.alan);
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.22 [N] NUL içeren anahtar adı ve yol parametresi: bilinmeyen alan 422; /firmalar/1%00 → 400', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    const anahtar = await dene(() =>
      hamJson('post', '/yetkinlikler', `{"ad":"x","kategori_id":1,"a\\u0000b":1}`),
    );
    expect(anahtar.yanit.status).toBe(422);

    for (const kaynak of ['firmalar', 'yetkinlikler', 'stajlar']) {
      const yol = await dene(() => request(app).get(`${API}/${kaynak}/1%00`));
      expect(yol.yanit.status, kaynak).toBe(400);
    }
    await saglamMi(once, tabloOnce);
  });
});

describe('TC-N02.23: dizi ve tekrarlı sorgu parametreleri', () => {
  it('TC-N02.23 [N] ara[]=x ve ara=a&ara=b → 500 değil; tekrarlı parametre 422 (metin bekleniyor)', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    const dizi = await dene(() => hamSorgu('/yetkinlikler', 'ara[]=x'));
    expect([200, 422]).toContain(dizi.yanit.status);

    const tekrar = await dene(() => hamSorgu('/yetkinlikler', 'ara=a&ara=b'));
    expect(tekrar.yanit.status).toBe(422);
    expect(hataGovdesi(tekrar.yanit).hata.alanlar).toHaveProperty('ara');
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.23 [N] kategori_id, aktif, durum, limit, offset tekrarlı veya dizi biçiminde → 422 veya yok sayılır, asla 500', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();
    const sorgular: [string, string][] = [
      ['/yetkinlikler', 'kategori_id=1&kategori_id=2'],
      ['/yetkinlikler', 'kategori_id[]=1'],
      ['/yetkinlikler', 'kategori_id=1&kategori_id=1%20OR%201=1'],
      ['/firmalar', 'aktif=true&aktif=false'],
      ['/firmalar', 'aktif[]=true'],
      ['/stajlar', 'durum=planlandi&durum=iptal'],
      ['/stajlar', 'firma_id=1&firma_id=2'],
      ['/firmalar', 'limit=1&limit=2'],
      ['/firmalar', 'offset=0&offset=5'],
      ['/firmalar', 'limit[]=5&offset[]=0'],
      ['/yetkinlikler', 'ara[0]=a&ara[1]=b'],
      ['/yetkinlikler', 'ara[$ne]=x'],
      ['/yetkinlikler', '__proto__[x]=1&constructor[prototype][y]=1'],
    ];

    for (const [yol, sorgu] of sorgular) {
      const { yanit } = await dene(() => hamSorgu(yol, sorgu));
      expect([200, 422], `${yol}?${sorgu}`).toContain(yanit.status);
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.23 [P] kontrol: tek değerli, kurala uygun parametre 200 döner (tekrarlı hata ayırt edilebilir)', async () => {
    const yanit = await hamSorgu('/yetkinlikler', `kategori_id=${String(baslangic.kategoriId)}`);
    expect(yanit.status).toBe(200);
  });
});

describe('TC-N02.24: JSON tip karmaşası (metin alanına nesne/dizi, sayısal alana yük)', () => {
  const metinAlaniYukleri: unknown[] = [
    { $ne: null },
    ['a', 'b'],
    ["'); DROP TABLE yetkinlik;--"],
    123,
    true,
    null,
    {},
  ];

  it('TC-N02.24 [N] POST /yetkinlikler ad: nesne/dizi/sayı/bool/null → 422 alanlar.ad; satır eklenmez', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    for (const yuk of metinAlaniYukleri) {
      const { yanit } = await dene(() =>
        request(app)
          .post(`${API}/yetkinlikler`)
          .send({ ad: yuk, kategori_id: baslangic.kategoriId }),
      );
      expect(yanit.status, JSON.stringify(yuk)).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar, JSON.stringify(yuk)).toHaveProperty('ad');
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.24 [N] sayısal id alanları (yetkinlik.kategori_id, staj.basvuru_id): metin yükü, nesne, dizi, ondalık, eksi, taşma → 422', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();
    const sayisalYukler: unknown[] = [
      '1 OR 1=1',
      '1; DROP TABLE staj;--',
      { $gt: 0 },
      [1],
      [1, 2],
      1.5,
      -1,
      0,
      2147483648,
      '1',
      null,
      true,
    ];

    for (const yuk of sayisalYukler) {
      const kategori = await dene(() =>
        request(app).post(`${API}/yetkinlikler`).send({ ad: 'Tip Karmasasi', kategori_id: yuk }),
      );
      expect(kategori.yanit.status, `kategori_id ${JSON.stringify(yuk)}`).toBe(422);
      expect(hataGovdesi(kategori.yanit).hata.alanlar).toHaveProperty('kategori_id');

      const staj = await dene(() =>
        request(app)
          .post(`${API}/stajlar`)
          .send({ basvuru_id: yuk, baslangic_tarihi: '2027-03-01' }),
      );
      expect(staj.yanit.status, `basvuru_id ${JSON.stringify(yuk)}`).toBe(422);
      expect(hataGovdesi(staj.yanit).hata.alanlar).toHaveProperty('basvuru_id');
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.24 [N] ham JSON: 1e999 (Infinity), gövde kökü dizi/dize/null → 400 veya 422, asla 500', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    const sonsuz = await dene(() =>
      hamJson('post', '/yetkinlikler', '{"ad":"x","kategori_id":1e999}'),
    );
    expect(sonsuz.yanit.status).toBe(422);

    for (const kok of ['[]', '[{"ad":"x"}]', '"metin"', 'null', '123']) {
      const { yanit } = await dene(() => hamJson('post', '/yetkinlikler', kok));
      expect([400, 422], kok).toContain(yanit.status);
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.24 [N] PATCH gövdesinde tip karmaşası: /firmalar sehir nesne, /yetkinlikler kategori_id dize, /stajlar durum dizi → 422; veri değişmez', async () => {
    const firmaOnce = await request(app).get(`${API}/firmalar/${String(baslangic.firmaId)}`);
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();
    const yetkinlikYolu = `${API}/yetkinlikler/${String(baslangic.yetkinlikId)}`;
    const stajYolu = `${API}/stajlar/${String(baslangic.stajId)}`;

    const adimlar: { yap: () => request.Test; alan: string }[] = [
      {
        yap: () =>
          request(app)
            .patch(`${API}/firmalar/${String(baslangic.firmaId)}`)
            .send({ sehir: { $ne: null } }),
        alan: 'sehir',
      },
      {
        yap: () => request(app).patch(yetkinlikYolu).send({ kategori_id: '1 OR 1=1' }),
        alan: 'kategori_id',
      },
      {
        yap: () =>
          request(app)
            .patch(yetkinlikYolu)
            .send({ ad: ['x'] }),
        alan: 'ad',
      },
      {
        yap: () =>
          request(app)
            .patch(stajYolu)
            .send({ durum: ['iptal'] }),
        alan: 'durum',
      },
      {
        yap: () =>
          request(app)
            .patch(stajYolu)
            .send({ baslangic_tarihi: { a: 1 } }),
        alan: 'baslangic_tarihi',
      },
    ];
    for (const adim of adimlar) {
      const { yanit } = await dene(adim.yap);
      expect(yanit.status, adim.alan).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar, adim.alan).toHaveProperty(adim.alan);
    }

    await saglamMi(once, tabloOnce);
    const firmaSonra = await request(app).get(`${API}/firmalar/${String(baslangic.firmaId)}`);
    expect(firmaSonra.body).toEqual(firmaOnce.body);
  });
});

describe('TC-N02.25: çok uzun girdi (10.000 karakter)', () => {
  const UZUN = 'a'.repeat(10_000);

  it('TC-N02.25 [N] sorgu parametresi: ara=<10.000 karakter> → 422 (en fazla 100); süre sınırı aşılmaz', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    const { yanit } = await dene(() =>
      request(app).get(`${API}/yetkinlikler`).query({ ara: UZUN }),
    );

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('ara');
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.25 [N] gövde alanları: yetkinlik ad/aciklama, firma kullanici_adi/ad/eposta/sifre, staj karar_aciklama → 422 alan adıyla', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();
    const firmaTaban = {
      kullanici_adi: 'uzun.firma',
      eposta: 'uzun@ornek.example',
      sifre: 'GucluSifre1',
      ad: 'Uzun Firma',
    };
    const adimlar: { yap: () => request.Test; alan: string }[] = [
      {
        yap: () =>
          request(app)
            .post(`${API}/yetkinlikler`)
            .send({ ad: UZUN, kategori_id: baslangic.kategoriId }),
        alan: 'ad',
      },
      {
        yap: () =>
          request(app)
            .post(`${API}/yetkinlikler`)
            .send({ ad: 'Uzun Aciklama', kategori_id: baslangic.kategoriId, aciklama: UZUN }),
        alan: 'aciklama',
      },
      {
        yap: () =>
          request(app)
            .post(`${API}/firmalar`)
            .send({ ...firmaTaban, kullanici_adi: UZUN }),
        alan: 'kullanici_adi',
      },
      {
        yap: () =>
          request(app)
            .post(`${API}/firmalar`)
            .send({ ...firmaTaban, ad: UZUN }),
        alan: 'ad',
      },
      {
        yap: () =>
          request(app)
            .post(`${API}/firmalar`)
            .send({ ...firmaTaban, eposta: `${UZUN}@ornek.example` }),
        alan: 'eposta',
      },
      {
        yap: () =>
          request(app)
            .post(`${API}/firmalar`)
            .send({ ...firmaTaban, sifre: UZUN }),
        alan: 'sifre',
      },
      {
        yap: () =>
          request(app)
            .post(`${API}/stajlar`)
            .send({ basvuru_id: 1, baslangic_tarihi: '2027-03-01', karar_aciklama: UZUN }),
        alan: 'karar_aciklama',
      },
    ];

    for (const adim of adimlar) {
      const { yanit } = await dene(adim.yap);
      expect(yanit.status, adim.alan).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar, adim.alan).toHaveProperty(adim.alan);
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.25 [N] yol parametresi: 10.000 harfli id → 400; 10.000 haneli (aralık dışı) id → 404; 200 KB gövde → 413; asla 500', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    for (const kaynak of ['firmalar', 'yetkinlikler', 'stajlar']) {
      // Sayı biçiminde ama INTEGER aralığı dışında: sözleşmeye göre "kayıt bulunamadı" (404).
      const harf = await dene(() => request(app).get(`${API}/${kaynak}/${UZUN}`));
      expect(harf.yanit.status, `${kaynak} harf`).toBe(400);
      const rakam = await dene(() => request(app).get(`${API}/${kaynak}/${'9'.repeat(10_000)}`));
      expect(rakam.yanit.status, `${kaynak} rakam`).toBe(404);
    }

    const buyuk = await dene(() =>
      request(app)
        .post(`${API}/yetkinlikler`)
        .send({ ad: 'a'.repeat(200_000), kategori_id: baslangic.kategoriId }),
    );
    expect(buyuk.yanit.status).toBe(413);
    await saglamMi(once, tabloOnce);
  });
});

describe('TC-N02.26: kapsanmayan yazma uçları (POST /stajlar, POST /firmalar/:id/aktiflestir, PATCH/DELETE /yetkinlikler)', () => {
  // Her yük için taze bekleyen başvuru (başvuru bir kez kabul edilebilir).
  async function bekleyenBasvuru(): Promise<number> {
    const pozisyonId = await pozisyonEkle(havuz, { firmaId: baslangic.firmaId });
    return basvuruEkle(havuz, { ogrenciId: baslangic.ogrenciId, pozisyonId });
  }

  it('TC-N02.26 [P] POST /stajlar karar_aciklama yükleri 201 ile aynen saklanır, SQL olarak çalışmaz', async () => {
    for (const yuk of YUKLER) {
      const basvuruId = await bekleyenBasvuru();
      const yanit = await request(app)
        .post(`${API}/stajlar`)
        .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-03-01', karar_aciklama: yuk });
      expect(yanit.status, yuk).toBe(201);

      const saklanan = await query<{ karar_aciklama: string }>(
        havuz,
        'SELECT karar_aciklama FROM basvuru WHERE basvuru_id = $1',
        [basvuruId],
      );
      expect(saklanan[0]?.karar_aciklama, yuk).toBe(yuk);
    }
    expect(await tabloSayisi()).toBe(17);
    expect((await sayilariAl()).staj).toBe(1 + YUKLER.length);
  });

  it('TC-N02.26 [N] POST /stajlar tarih ve basvuru_id yükleri → 422; PATCH /stajlar tarih yükleri → 422; staj değişmez', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();
    const stajOnce = await request(app).get(`${API}/stajlar/${String(baslangic.stajId)}`);
    const basvuruId = await bekleyenBasvuru();

    for (const yuk of YUKLER) {
      const olustur = await dene(() =>
        request(app).post(`${API}/stajlar`).send({ basvuru_id: basvuruId, baslangic_tarihi: yuk }),
      );
      expect(olustur.yanit.status, `POST baslangic_tarihi ${yuk}`).toBe(422);
      expect(hataGovdesi(olustur.yanit).hata.alanlar).toHaveProperty('baslangic_tarihi');

      for (const alan of ['baslangic_tarihi', 'bitis_tarihi']) {
        const guncelle = await dene(() =>
          request(app)
            .patch(`${API}/stajlar/${String(baslangic.stajId)}`)
            .send({ [alan]: yuk }),
        );
        expect(guncelle.yanit.status, `PATCH ${alan} ${yuk}`).toBe(422);
        expect(hataGovdesi(guncelle.yanit).hata.alanlar).toHaveProperty(alan);
      }
    }

    await saglamMi(once, tabloOnce);
    const stajSonra = await request(app).get(`${API}/stajlar/${String(baslangic.stajId)}`);
    expect(stajSonra.body).toEqual(stajOnce.body);
  });

  it('TC-N02.26 [N] PATCH /stajlar sütun adı yükleri (basvuru_id, durum\'; --) → 422 "Bu alan kabul edilmez"', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    for (const govde of [{ basvuru_id: 1 }, { "durum = 'iptal', durum": 'iptal' }]) {
      const { yanit } = await dene(() =>
        request(app)
          .patch(`${API}/stajlar/${String(baslangic.stajId)}`)
          .send(govde),
      );
      expect(yanit.status, JSON.stringify(govde)).toBe(422);
      const [anahtar] = Object.keys(govde);
      expect(hataGovdesi(yanit).hata.alanlar[String(anahtar)]).toBe('Bu alan kabul edilmez');
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.26 [P] PATCH /yetkinlikler/:id ad ve aciklama yükleri 200 ile aynen saklanır', async () => {
    const yol = `${API}/yetkinlikler/${String(baslangic.yetkinlikId)}`;
    let n = 0;
    for (const yuk of YUKLER) {
      n += 1;
      const yanit = await request(app)
        .patch(yol)
        .send({ ad: `${yuk} ${String(n)}`, aciklama: yuk });
      expect(yanit.status, yuk).toBe(200);
      expect(govdeOku<{ ad: string; aciklama: string }>(yanit)).toMatchObject({
        ad: `${yuk} ${String(n)}`,
        aciklama: yuk,
      });
    }
    expect(await tabloSayisi()).toBe(17);
    expect((await sayilariAl()).yetkinlik).toBe(1);
  });

  it('TC-N02.26 [N] PATCH /yetkinlikler/:id kategori_id yükleri ve sütun adı yükleri → 422; yetkinlik değişmez', async () => {
    const yol = `${API}/yetkinlikler/${String(baslangic.yetkinlikId)}`;
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();
    const oku = await request(app).get(yol);

    for (const yuk of YUKLER) {
      const { yanit } = await dene(() => request(app).patch(yol).send({ kategori_id: yuk }));
      expect(yanit.status, yuk).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('kategori_id');
    }
    for (const govde of [{ yetkinlik_id: 99 }, { "ad = 'x', aciklama": 'y' }]) {
      const { yanit } = await dene(() => request(app).patch(yol).send(govde));
      expect(yanit.status, JSON.stringify(govde)).toBe(422);
      const [anahtar] = Object.keys(govde);
      expect(hataGovdesi(yanit).hata.alanlar[String(anahtar)]).toBe('Bu alan kabul edilmez');
    }

    await saglamMi(once, tabloOnce);
    expect((await request(app).get(yol)).body).toEqual(oku.body);
  });

  it('TC-N02.26 [N] DELETE /yetkinlikler/:id ve POST /firmalar/:id/aktiflestir, DELETE /firmalar/:id yük kimlikleri → 400; hiçbir satır silinmez', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    for (const yuk of YUKLER) {
      const kimlik = encodeURIComponent(yuk);
      const silYetkinlik = await dene(() => request(app).delete(`${API}/yetkinlikler/${kimlik}`));
      expect(silYetkinlik.yanit.status, `DELETE yetkinlik ${yuk}`).toBe(400);
      const aktif = await dene(() => request(app).post(`${API}/firmalar/${kimlik}/aktiflestir`));
      expect(aktif.yanit.status, `aktiflestir ${yuk}`).toBe(400);
      const silFirma = await dene(() => request(app).delete(`${API}/firmalar/${kimlik}`));
      expect(silFirma.yanit.status, `DELETE firma ${yuk}`).toBe(400);
    }
    await saglamMi(once, tabloOnce);
  });

  it('TC-N02.26 [P] kontrol: geçerli kimlikle DELETE /yetkinlikler/:id kullanılmayan kaydı siler (204); tek satır azalır', async () => {
    const kayit = await request(app)
      .post(`${API}/yetkinlikler`)
      .send({ ad: 'Silinecek', kategori_id: baslangic.kategoriId });
    expect(kayit.status).toBe(201);
    const once = await sayilariAl();

    const yanit = await request(app).delete(String(kayit.headers.location));

    expect(yanit.status).toBe(204);
    expect((await sayilariAl()).yetkinlik).toBe(once.yetkinlik - 1);
  });

  it("TC-N02.26 [P] POST /firmalar kayıt yükleri: sifre SQL parçası içeren parola olarak hash'lenir, sehir düz veri olarak saklanır; yanıtta parola veya hash yok", async () => {
    const sifre = "ParolaYuku'); DROP TABLE kullanici;--";
    const sehir = "Ankara'; --";

    const yanit = await request(app).post(`${API}/firmalar`).send({
      kullanici_adi: 'parola.yuku',
      eposta: 'parola.yuku@ornek.example',
      sifre,
      ad: 'Parola Yükü A.Ş.',
      sehir,
    });

    expect(yanit.status).toBe(201);
    const metin = JSON.stringify(yanit.body);
    expect(metin).not.toContain('ParolaYuku');
    expect(metin).not.toMatch(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/);
    expect(govdeOku<{ sehir: string }>(yanit).sehir).toBe(sehir);
    expect(await tabloSayisi()).toBe(17);
  });

  it('TC-N02.26 [N] POST /firmalar eposta yükleri → 422 alanlar.eposta; kullanıcı eklenmez', async () => {
    const once = await sayilariAl();
    const tabloOnce = await tabloSayisi();

    for (const yuk of YUKLER) {
      const { yanit } = await dene(() =>
        request(app).post(`${API}/firmalar`).send({
          kullanici_adi: 'eposta.yuku',
          eposta: yuk,
          sifre: 'GucluSifre1',
          ad: 'Eposta Yükü',
        }),
      );
      expect(yanit.status, yuk).toBe(422);
      expect(hataGovdesi(yanit).hata.alanlar, yuk).toHaveProperty('eposta');
    }
    await saglamMi(once, tabloOnce);
  });
});
