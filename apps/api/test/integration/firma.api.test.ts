// Firma uç noktaları (sözleşme 4.1, 4.0.4; AK-02..AK-06). Gerçek PostgreSQL ve Supertest.
import type { Express } from 'express';
import request from 'supertest';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';
import {
  firmaOturumu,
  koordinatorOturumu,
  oturumlu,
  type OturumluIstemci,
  type TestOturumu,
} from '../helpers/oturum.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { expectTemizHataYaniti, govdeOku, hataGovdesi } from '../helpers/http.js';
import {
  basvuruEkle,
  firmaEkle,
  koordinatorEkle,
  ogrenciEkle,
  pozisyonEkle,
  sektorEkle,
  stajliBasvuruEkle,
} from '../setup/fixtures.js';
import { MESAJ } from '../../src/errors/messages.js';
import { loadTestConfig } from '../../src/config/env.js';

const YOL = '/api/v1/firmalar';
const GECERLI_KAYIT = {
  kullanici_adi: 'ornek.kullanici',
  eposta: 'kullanici@ornek.example',
  sifre: 'GucluSifre1',
  ad: 'Örnek Yazılım A.Ş.',
};

// Yanıt gövdesinde beklenen FirmaDTO anahtarları (sözleşme 4.0.5). Fazlası veya eksiği hatadır.
const FIRMA_DTO_ANAHTARLARI = [
  'aciklama',
  'ad',
  'aktif_mi',
  'firma_id',
  'sehir',
  'sektor_ad',
  'sektor_id',
  'web_sitesi',
];

// Kayıt yanıtı (POST /firmalar) ayrıca kayıt olanın kendi kullanici_id'sini taşır; diğer yanıtlarda yoktur.
const FIRMA_KAYIT_DTO_ANAHTARLARI = [...FIRMA_DTO_ANAHTARLARI, 'kullanici_id'].sort();

interface FirmaYanit {
  firma_id: number;
  kullanici_id: number;
  ad: string;
  sehir: string | null;
  web_sitesi: string | null;
  aciklama: string | null;
  sektor_id: number | null;
  sektor_ad: string | null;
  aktif_mi: boolean;
}

interface ListeYaniti {
  veri: FirmaYanit[];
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

function firmaOlustur(degisiklikler: Record<string, unknown> = {}) {
  return request(app)
    .post(YOL)
    .send({ ...GECERLI_KAYIT, ...degisiklikler });
}

async function tekSatir<T extends pg.QueryResultRow>(metin: string, params: unknown[]): Promise<T> {
  const sonuc = await havuz.query<T>(metin, params);
  const satir = sonuc.rows[0];
  if (satir === undefined) throw new Error('Beklenen satır yok');
  return satir;
}

describe('POST /api/v1/firmalar (firma kaydı, AK-02, AK-03)', () => {
  it('geçerli veriyle 201 döner; Location başlığı ve FirmaDTO yanıtı verir', async () => {
    const yanit = await firmaOlustur();

    expect(yanit.status).toBe(201);
    const firma = govdeOku<FirmaYanit>(yanit);
    expect(firma.firma_id).toBeTypeOf('number');
    expect(firma.ad).toBe('Örnek Yazılım A.Ş.');
    expect(firma.sektor_id).toBeNull();
    expect(firma.sektor_ad).toBeNull();
    expect(firma.aktif_mi).toBe(true);
    expect(yanit.headers.location).toBe(`${YOL}/${String(firma.firma_id)}`);
  });

  it('yanıt yalnızca sözleşmedeki FirmaDTO alanlarını içerir: sifre, sifre_hash, eposta, kullanici_adi yoktur (AK-03)', async () => {
    const yanit = await firmaOlustur();

    expect(Object.keys(govdeOku<object>(yanit)).sort()).toEqual(FIRMA_KAYIT_DTO_ANAHTARLARI);
  });

  it('kullanıcı ve firma satırlarını birlikte oluşturur: rol firma, aktif, şifre değişimi zorunlu değil (AK-02)', async () => {
    const yanit = await firmaOlustur();
    const firma = govdeOku<FirmaYanit>(yanit);

    const kullanici = await tekSatir<{
      rol: string;
      aktif_mi: boolean;
      sifre_degistirilmeli: boolean;
    }>('SELECT rol, aktif_mi, sifre_degistirilmeli FROM kullanici WHERE kullanici_id = $1', [
      firma.kullanici_id,
    ]);
    expect(kullanici).toEqual({ rol: 'firma', aktif_mi: true, sifre_degistirilmeli: false });
    const firmaSayisi = await tekSatir<{ n: number }>(
      'SELECT count(*)::int AS n FROM firma WHERE kullanici_id = $1',
      [firma.kullanici_id],
    );
    expect(firmaSayisi.n).toBe(1);
  });

  it("parolayı bcrypt ile hash'ler; düz parola veri tabanında bulunmaz (AK-03, NFR-01)", async () => {
    const yanit = await firmaOlustur();
    const firma = govdeOku<FirmaYanit>(yanit);

    const satir = await tekSatir<{ sifre_hash: string }>(
      'SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1',
      [firma.kullanici_id],
    );
    expect(satir.sifre_hash.startsWith('$2')).toBe(true);
    expect(satir.sifre_hash).not.toContain('GucluSifre1');
    expect(await bcrypt.compare('GucluSifre1', satir.sifre_hash)).toBe(true);
  });

  it('sehir, web_sitesi ve aciklama boş gönderilirse null olarak kaydedilir', async () => {
    const yanit = await firmaOlustur({ sehir: '   ', web_sitesi: '', aciklama: '' });
    const firma = govdeOku<FirmaYanit>(yanit);

    expect(firma.sehir).toBeNull();
    expect(firma.web_sitesi).toBeNull();
    expect(firma.aciklama).toBeNull();
  });

  it('kullanıcı adı ve e-posta trim edilerek kaydedilir', async () => {
    const yanit = await firmaOlustur({
      kullanici_adi: '  ornek.trim  ',
      eposta: '  trim@ornek.example  ',
    });
    const firma = govdeOku<FirmaYanit>(yanit);

    const kullanici = await tekSatir<{ kullanici_adi: string; eposta: string }>(
      'SELECT kullanici_adi, eposta FROM kullanici WHERE kullanici_id = $1',
      [firma.kullanici_id],
    );
    expect(kullanici).toEqual({ kullanici_adi: 'ornek.trim', eposta: 'trim@ornek.example' });
  });

  it('ad alanı eksikse 422 DOGRULAMA_HATASI ve alanlar.ad "Bu alan zorunludur" döner', async () => {
    const eksik: Partial<typeof GECERLI_KAYIT> = { ...GECERLI_KAYIT };
    delete eksik.ad;
    const yanit = await request(app).post(YOL).send(eksik);

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.kod).toBe('DOGRULAMA_HATASI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.genel.dogrulama);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ad: MESAJ.alan.zorunlu });
    expectTemizHataYaniti(yanit);
  });

  it('boş gövde 422 ile tüm zorunlu alanları listeler', async () => {
    const yanit = await request(app).post(YOL).send({});

    expect(yanit.status).toBe(422);
    expect(Object.keys(hataGovdesi(yanit).hata.alanlar).sort()).toEqual(
      ['ad', 'eposta', 'kullanici_adi', 'sifre'].sort(),
    );
  });

  it('geçersiz e-posta biçiminde 422 ve Türkçe e-posta mesajı döner', async () => {
    const yanit = await firmaOlustur({ eposta: 'gecersiz-eposta' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ eposta: MESAJ.alan.eposta });
  });

  it('web_sitesi http/https dışındaysa 422 web_sitesi alanını işaretler', async () => {
    const yanit = await firmaOlustur({ web_sitesi: 'ftp://ornek.example' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toHaveProperty('web_sitesi');
  });

  it('sifre 8 karakterden kısaysa 422 sifre alanını işaretler', async () => {
    const yanit = await firmaOlustur({ sifre: 'abc' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ sifre: MESAJ.alan.sifreKisa });
  });

  it('UTF-8 olarak 72 bayttan uzun parola 422 ile reddedilir (37 × "ş" = 74 bayt)', async () => {
    const yanit = await firmaOlustur({ sifre: 'ş'.repeat(37) });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ sifre: MESAJ.alan.sifreUzun });
  });

  it('UTF-8 olarak tam 72 baytlık parola kabul edilir (36 × "ş" = 72 bayt)', async () => {
    const yanit = await firmaOlustur({
      kullanici_adi: 'bayt.siniri',
      eposta: 'bayt@ornek.example',
      sifre: 'ş'.repeat(36),
    });

    expect(yanit.status).toBe(201);
  });

  it('sektor_id gönderilirse 422 ile reddedilir; kayıtta sektör seçilmez ve hiçbir satır oluşmaz', async () => {
    const sektor = await sektorEkle(havuz);
    const yanit = await firmaOlustur({ sektor_id: sektor });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ sektor_id: MESAJ.alan.kabulEdilmez });
    const sayi = await tekSatir<{ n: number }>(
      "SELECT count(*)::int AS n FROM kullanici WHERE rol = 'firma'",
      [],
    );
    expect(sayi.n).toBe(0);
  });

  it('rol ve aktif_mi gönderilirse 422 ile reddedilir (toplu atama koruması)', async () => {
    const yanit = await firmaOlustur({ rol: 'koordinator', aktif_mi: false });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      rol: MESAJ.alan.kabulEdilmez,
      aktif_mi: MESAJ.alan.kabulEdilmez,
    });
  });

  it('büyük/küçük harf farklı mükerrer kullanıcı adı 409 ile kullanici_adi alanını işaret eder', async () => {
    // API yalnızca küçük harfli kullanıcı adı kabul ettiği için çakışan kayıt doğrudan SQL ile
    // karışık harfle açılır (eski veri / başka yoldan gelen kayıt); benzersizlik indeksi lower() ile çalışır.
    await havuz.query(
      `INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol)
       VALUES ('Ornek.KULLANICI', 'eski@ornek.example', 'x', 'firma')`,
    );

    const yanit = await firmaOlustur({
      kullanici_adi: 'ornek.kullanici',
      eposta: 'baska@ornek.example',
      ad: 'Başka Firma A.Ş.',
    });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ kullanici_adi: MESAJ.firma.kullaniciAdiVar });
    expectTemizHataYaniti(yanit);
  });

  it('büyük harfli kullanıcı adı sessizce küçültülmez; 422 kullanici_adi ile reddedilir', async () => {
    const yanit = await firmaOlustur({ kullanici_adi: 'ORNEK.KULLANICI' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      kullanici_adi: MESAJ.alan.kullaniciAdiKarakter,
    });
    expect(
      (
        await tekSatir<{ n: number }>(
          "SELECT count(*)::int AS n FROM kullanici WHERE rol = 'firma'",
          [],
        )
      ).n,
    ).toBe(0);
  });

  it('web_sitesi içinde kullanıcı adı/parola varsa 422 web_sitesi alanını işaretler', async () => {
    const yanit = await firmaOlustur({ web_sitesi: 'https://kullanici:parola@ornek.example' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      web_sitesi: MESAJ.alan.webAdresiKimlikBilgisi,
    });
    expect(JSON.stringify(yanit.body)).not.toContain('parola@');
  });

  it('görünen metinde yön değiştirme karakteri (U+202E) varsa 422 ad alanını işaretler', async () => {
    const yanit = await firmaOlustur({ ad: 'Firma\u202eAŞ' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ad: MESAJ.alan.gecersizKarakter });
  });

  it('büyük/küçük harf farklı mükerrer e-posta 409 ile eposta alanını işaret eder', async () => {
    await firmaOlustur();

    const yanit = await firmaOlustur({
      kullanici_adi: 'baska.kullanici',
      eposta: 'KULLANICI@ORNEK.example',
      ad: 'Başka Firma A.Ş.',
    });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ eposta: MESAJ.firma.epostaVar });
  });

  it('mükerrer firma adı 409 ile ad alanını işaret eder', async () => {
    await firmaOlustur();

    const yanit = await firmaOlustur({
      kullanici_adi: 'baska.kullanici',
      eposta: 'baska@ornek.example',
    });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ad: MESAJ.firma.firmaAdiVar });
  });

  it('firma insert başarısız olursa kullanıcı satırı oluşmaz (AK-02 tek transaction)', async () => {
    await firmaOlustur();

    const yanit = await firmaOlustur({
      kullanici_adi: 'ikinci.kullanici',
      eposta: 'ikinci@ornek.example',
    });

    expect(yanit.status).toBe(409);
    const sayi = await tekSatir<{ n: number }>(
      "SELECT count(*)::int AS n FROM kullanici WHERE kullanici_adi = 'ikinci.kullanici' OR eposta = 'ikinci@ornek.example'",
      [],
    );
    expect(sayi.n).toBe(0);
  });
});

describe('GET /api/v1/firmalar (liste, AK-16)', () => {
  it('kayıtları ad sırasına göre (ad ASC, firma_id ASC) listeler; Türkçe sıralama uygulanır', async () => {
    await firmaEkle(havuz, { ad: 'Zeta Yazılım' });
    await firmaEkle(havuz, { ad: 'alfa Teknoloji' });
    await firmaEkle(havuz, { ad: 'Beta Bilişim' });

    const yanit = await koordinator.get(YOL);

    expect(govdeOku<ListeYaniti>(yanit).veri.map((f) => f.ad)).toEqual([
      'alfa Teknoloji',
      'Beta Bilişim',
      'Zeta Yazılım',
    ]);
  });

  it('limit ve offset ile sayfalar; toplam filtrelenmiş toplam olarak kalır', async () => {
    for (let i = 0; i < 5; i += 1) {
      await firmaEkle(havuz, { ad: `Sayfa Firma ${String(i)}` });
    }

    const yanit = await koordinator.get(`${YOL}?limit=2&offset=2`);

    expect(govdeOku<ListeYaniti>(yanit).veri).toHaveLength(2);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama).toEqual({ limit: 2, offset: 2, toplam: 5 });
  });

  it('aktif=false yalnızca pasif hesapların firmalarını döner (kullanici.aktif_mi üzerinden)', async () => {
    await firmaEkle(havuz, { ad: 'Aktif Bir', aktif: true });
    await firmaEkle(havuz, { ad: 'Aktif Iki', aktif: true });
    await firmaEkle(havuz, { ad: 'Pasif Bir', aktif: false });

    const yanit = await koordinator.get(`${YOL}?aktif=false`);

    expect(govdeOku<ListeYaniti>(yanit).veri.map((f) => f.ad)).toEqual(['Pasif Bir']);
    expect(govdeOku<ListeYaniti>(yanit).sayfalama.toplam).toBe(1);
  });

  it('aktif=true yalnızca aktif firmaları döner; filtre yoksa hepsi listelenir', async () => {
    await firmaEkle(havuz, { ad: 'Aktif Bir', aktif: true });
    await firmaEkle(havuz, { ad: 'Pasif Bir', aktif: false });

    const aktifler = await koordinator.get(`${YOL}?aktif=true`);
    const hepsi = await koordinator.get(YOL);

    expect(govdeOku<ListeYaniti>(aktifler).veri.map((f) => f.aktif_mi)).toEqual([true]);
    expect(govdeOku<ListeYaniti>(hepsi).sayfalama.toplam).toBe(2);
  });

  it('aktif değeri true/false dışındaysa 422 alanlar.aktif döner', async () => {
    const yanit = await koordinator.get(`${YOL}?aktif=evet`);

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ aktif: MESAJ.alan.boolean });
  });

  it('liste yanıtında kullanıcı adı, e-posta veya parola bulunmaz (4.0.4)', async () => {
    await firmaOlustur();

    const yanit = await koordinator.get(YOL);

    expect(Object.keys(govdeOku<ListeYaniti>(yanit).veri[0] ?? {}).sort()).toEqual(
      FIRMA_DTO_ANAHTARLARI,
    );
    expect(JSON.stringify(yanit.body)).not.toMatch(/sifre|kullanici_adi|eposta|kullanici@/);
  });
});

describe('GET /api/v1/firmalar/:id', () => {
  it('mevcut firmayı 200 ile FirmaDTO olarak döner (sektör adıyla)', async () => {
    const sektor = await sektorEkle(havuz, 'Yazılım Test');
    const firma = await firmaEkle(havuz, { ad: 'Getir Firma', sektorId: sektor });

    const yanit = await koordinator.get(`${YOL}/${String(firma.firmaId)}`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<FirmaYanit>(yanit)).toMatchObject({
      firma_id: firma.firmaId,
      ad: 'Getir Firma',
      sektor_id: sektor,
      sektor_ad: 'Yazılım Test',
      aktif_mi: true,
    });
  });

  it('pasif firma da döner ve aktif_mi false olarak işaretlenir', async () => {
    const firma = await firmaEkle(havuz, { aktif: false });

    const yanit = await koordinator.get(`${YOL}/${String(firma.firmaId)}`);

    expect(govdeOku<FirmaYanit>(yanit).aktif_mi).toBe(false);
  });

  it('sektörü seçilmemiş firmada sektor_id ve sektor_ad null döner', async () => {
    const firma = await firmaEkle(havuz, { sektorId: null });

    const yanit = await koordinator.get(`${YOL}/${String(firma.firmaId)}`);

    expect(govdeOku<FirmaYanit>(yanit)).toMatchObject({ sektor_id: null, sektor_ad: null });
  });

  it('var olmayan firma için 404 KAYIT_BULUNAMADI ve "Firma bulunamadı" döner', async () => {
    const yanit = await koordinator.get(`${YOL}/99999`);

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.kod).toBe('KAYIT_BULUNAMADI');
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.firma.bulunamadi);
    expectTemizHataYaniti(yanit);
  });

  it.each(['abc', '0', '-1', '1.5'])(
    'geçersiz kimlik "%s" için 400 GECERSIZ_ISTEK döner',
    async (kimlik) => {
      const yanit = await koordinator.get(`${YOL}/${kimlik}`);

      expect(yanit.status).toBe(400);
      expect(hataGovdesi(yanit).hata.kod).toBe('GECERSIZ_ISTEK');
    },
  );

  it('INTEGER aralığı dışındaki biçimce geçerli kimlik için 404 döner', async () => {
    const yanit = await koordinator.get(`${YOL}/2147483648`);

    expect(yanit.status).toBe(404);
  });
});

describe('PATCH /api/v1/firmalar/:id (profil güncelleme, AK-06)', () => {
  it('sektör seçimini kabul eder ve sektor_ad alanını doldurur', async () => {
    const sektor = await sektorEkle(havuz, 'Bankacılık Test');
    const firma = await firmaEkle(havuz, { sektorId: null });

    const yanit = await koordinator
      .patch(`${YOL}/${String(firma.firmaId)}`)
      .send({ sektor_id: sektor });

    expect(yanit.status).toBe(200);
    expect(govdeOku<FirmaYanit>(yanit)).toMatchObject({
      sektor_id: sektor,
      sektor_ad: 'Bankacılık Test',
    });
  });

  it('sektor_id null gönderilirse 422 sektor_id "Sektör kaldırılamaz" mesajıyla döner', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator
      .patch(`${YOL}/${String(firma.firmaId)}`)
      .send({ sektor_id: null });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ sektor_id: MESAJ.alan.sektorKaldirilamaz });
  });

  it('var olmayan (ama aralık içindeki) sektör için 422 sektor_id "Seçilen sektör bulunamadı" döner', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator
      .patch(`${YOL}/${String(firma.firmaId)}`)
      .send({ sektor_id: 32000 });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ sektor_id: MESAJ.firma.sektorBulunamadi });
    expectTemizHataYaniti(yanit);
  });

  it('bilinmeyen alan (rol) 422 ile reddedilir', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator
      .patch(`${YOL}/${String(firma.firmaId)}`)
      .send({ rol: 'koordinator' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ rol: MESAJ.alan.kabulEdilmez });
  });

  it('kullanici_adi ve eposta bu uçtan değiştirilemez (422, bilinmeyen alan)', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator
      .patch(`${YOL}/${String(firma.firmaId)}`)
      .send({ kullanici_adi: 'yeni.ad', eposta: 'yeni@ornek.example' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({
      kullanici_adi: MESAJ.alan.kabulEdilmez,
      eposta: MESAJ.alan.kabulEdilmez,
    });
  });

  it('boş gövde 422 döner; _genel alanında "En az bir alan gönderilmelidir"', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator.patch(`${YOL}/${String(firma.firmaId)}`).send({});

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
  });

  it('gönderilmeyen alan değişmez (PATCH semantiği)', async () => {
    const firma = await firmaEkle(havuz, { ad: 'Kalıcı Ad' });
    await firmaOlustur({ ad: 'Kalıcı Ad 2' }); // yalnızca çakışma kontrolü için başka firma; ilk firma değişmemeli
    await koordinator.patch(`${YOL}/${String(firma.firmaId)}`).send({ sehir: 'İzmir' });

    const satir = await tekSatir<{ ad: string; sehir: string }>(
      'SELECT ad, sehir FROM firma WHERE firma_id = $1',
      [firma.firmaId],
    );
    expect(satir).toEqual({ ad: 'Kalıcı Ad', sehir: 'İzmir' });
  });

  it('sehir null gönderilirse temizlenir; boş metin de null olarak kaydedilir', async () => {
    const firma = await firmaEkle(havuz);

    await koordinator.patch(`${YOL}/${String(firma.firmaId)}`).send({ sehir: null });
    const temiz = await tekSatir<{ sehir: string | null }>(
      'SELECT sehir FROM firma WHERE firma_id = $1',
      [firma.firmaId],
    );
    await koordinator.patch(`${YOL}/${String(firma.firmaId)}`).send({ sehir: 'Bursa' });
    await koordinator.patch(`${YOL}/${String(firma.firmaId)}`).send({ sehir: '   ' });
    const bosMetin = await tekSatir<{ sehir: string | null }>(
      'SELECT sehir FROM firma WHERE firma_id = $1',
      [firma.firmaId],
    );

    expect(temiz.sehir).toBeNull();
    expect(bosMetin.sehir).toBeNull();
  });

  it('ad null gönderilirse 422 ad alanını işaretler', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator.patch(`${YOL}/${String(firma.firmaId)}`).send({ ad: null });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ad: MESAJ.alan.bosOlamaz });
  });

  it('ad başka bir firmanın adıyla çakışırsa 409 ad alanıyla döner', async () => {
    await firmaEkle(havuz, { ad: 'Mevcut Firma' });
    const firma = await firmaEkle(havuz, { ad: 'Diğer Firma' });

    const yanit = await koordinator
      .patch(`${YOL}/${String(firma.firmaId)}`)
      .send({ ad: 'Mevcut Firma' });

    expect(yanit.status).toBe(409);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ ad: MESAJ.firma.firmaAdiVar });
  });

  it('pasif firmanın profili güncellenebilir (4.1.4)', async () => {
    const firma = await firmaEkle(havuz, { aktif: false });

    const yanit = await koordinator
      .patch(`${YOL}/${String(firma.firmaId)}`)
      .send({ sehir: 'Konya' });

    expect(yanit.status).toBe(200);
    expect(govdeOku<FirmaYanit>(yanit)).toMatchObject({ aktif_mi: false, sehir: 'Konya' });
  });

  it('var olmayan firma için 404 KAYIT_BULUNAMADI döner', async () => {
    const yanit = await koordinator.patch(`${YOL}/99999`).send({ sehir: 'Konya' });

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.firma.bulunamadi);
  });

  it('geçersiz kimlik için 400 döner', async () => {
    const yanit = await koordinator.patch(`${YOL}/abc`).send({ sehir: 'Konya' });

    expect(yanit.status).toBe(400);
  });
});

describe('GET /api/v1/sektorler (sözleşme 4.1.5)', () => {
  it('sektörleri ad sırasıyla veri zarfında döner; sayfalanmaz', async () => {
    await sektorEkle(havuz, 'Yazılım Sek');
    await sektorEkle(havuz, 'Bankacılık Sek');
    await sektorEkle(havuz, 'Eğitim Sek');

    const yanit = await koordinator.get('/api/v1/sektorler');

    expect(yanit.status).toBe(200);
    expect(Object.keys(govdeOku<object>(yanit))).toEqual(['veri']);
    expect(govdeOku<{ veri: { ad: string }[] }>(yanit).veri.map((s) => s.ad)).toEqual([
      'Bankacılık Sek',
      'Eğitim Sek',
      'Yazılım Sek',
    ]);
  });

  it('sektör yokken boş veri listesi döner', async () => {
    const yanit = await koordinator.get('/api/v1/sektorler');

    expect(yanit.body).toEqual({ veri: [] });
  });
});

describe('DELETE /api/v1/firmalar/:id (pasifleştirme, AK-04)', () => {
  it('firma kaydını fiziksel olarak silmez; hesabı pasifleştirir (NFR-06)', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<{ firma: FirmaYanit }>(yanit).firma.aktif_mi).toBe(false);
    const satir = await tekSatir<{ n: number }>(
      'SELECT count(*)::int AS n FROM firma WHERE firma_id = $1',
      [firma.firmaId],
    );
    expect(satir.n).toBe(1);
  });

  it('aktif pozisyonları kapatır, pasif olanlara dokunmaz ve etkilenen sayısını döner', async () => {
    const firma = await firmaEkle(havuz);
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Aktif A' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Aktif B' });
    await pozisyonEkle(havuz, { firmaId: firma.firmaId, baslik: 'Zaten Pasif', aktif: false });

    const yanit = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    expect(govdeOku<{ etkilenen: object }>(yanit).etkilenen).toEqual({
      pozisyon_pasiflesen: 2,
      basvuru_reddedilen: 0,
    });
    const aktifSayi = await tekSatir<{ n: number }>(
      'SELECT count(*)::int AS n FROM pozisyon WHERE firma_id = $1 AND aktif_mi',
      [firma.firmaId],
    );
    expect(aktifSayi.n).toBe(0);
  });

  it('beklemede başvuruları ret yapar; karar_aciklama "Pozisyon kapatıldı" ve karar_tarihi dolu olur (AK-04)', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci1 = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: '20260001' });
    const ogrenci2 = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: '20260002' });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const b1 = await basvuruEkle(havuz, { ogrenciId: ogrenci1, pozisyonId: poz });
    const b2 = await basvuruEkle(havuz, { ogrenciId: ogrenci2, pozisyonId: poz });

    const yanit = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    expect(govdeOku<{ etkilenen: object }>(yanit).etkilenen).toEqual({
      pozisyon_pasiflesen: 1,
      basvuru_reddedilen: 2,
    });
    const satirlar = await havuz.query<{
      basvuru_id: number;
      durum: string;
      karar_aciklama: string;
      karar_tarihi: string | null;
    }>(
      'SELECT basvuru_id, durum, karar_aciklama, karar_tarihi FROM basvuru WHERE basvuru_id = ANY($1::int[]) ORDER BY basvuru_id',
      [[b1, b2]],
    );
    for (const satir of satirlar.rows) {
      expect(satir.durum).toBe('ret');
      expect(satir.karar_aciklama).toBe('Pozisyon kapatıldı');
      expect(satir.karar_tarihi).not.toBeNull();
    }
  });

  it('kabul, ret ve geri çekilmiş başvuruları değiştirmez', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const o1 = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: '20260011' });
    const o2 = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: '20260012' });
    const o3 = await ogrenciEkle(havuz, { koordinatorId, ogrenciNo: '20260013' });
    const kabul = await stajliBasvuruEkle(havuz, { ogrenciId: o1, pozisyonId: poz });
    await basvuruEkle(havuz, { ogrenciId: o2, pozisyonId: poz, durum: 'ret' });
    const geriCekilen = await basvuruEkle(havuz, {
      ogrenciId: o3,
      pozisyonId: poz,
      durum: 'geri_cekildi',
    });

    const yanit = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    expect(govdeOku<{ etkilenen: object }>(yanit).etkilenen).toEqual({
      pozisyon_pasiflesen: 1,
      basvuru_reddedilen: 0,
    });
    const durumlar = await havuz.query<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = ANY($1::int[]) ORDER BY basvuru_id',
      [[kabul.basvuruId, geriCekilen]],
    );
    expect(durumlar.rows.map((r) => r.durum)).toEqual(['kabul', 'geri_cekildi']);
  });

  it('önceden pasif olan pozisyondaki beklemede başvuru da reddedilir (4.1.6 adım 5)', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const basvuru = await basvuruEkle(havuz, { ogrenciId: ogrenci, pozisyonId: poz });
    await havuz.query('UPDATE pozisyon SET aktif_mi = FALSE WHERE pozisyon_id = $1', [poz]);

    const yanit = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    expect(govdeOku<{ etkilenen: object }>(yanit).etkilenen).toEqual({
      pozisyon_pasiflesen: 0,
      basvuru_reddedilen: 1,
    });
    const durum = await tekSatir<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [basvuru],
    );
    expect(durum.durum).toBe('ret');
  });

  it('ikinci çağrı idempotenttir: etkilenen 0 döner ve veri değişmez (AK-04)', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await basvuruEkle(havuz, { ogrenciId: ogrenci, pozisyonId: poz });
    await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    const ikinci = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    expect(ikinci.status).toBe(200);
    expect(govdeOku<{ etkilenen: object }>(ikinci).etkilenen).toEqual({
      pozisyon_pasiflesen: 0,
      basvuru_reddedilen: 0,
    });
    expect(govdeOku<{ firma: FirmaYanit }>(ikinci).firma.aktif_mi).toBe(false);
  });

  it('başka firmanın pozisyonlarına ve başvurularına dokunmaz', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId });
    const hedef = await firmaEkle(havuz);
    const diger = await firmaEkle(havuz);
    const digerPoz = await pozisyonEkle(havuz, { firmaId: diger.firmaId });
    const digerBasvuru = await basvuruEkle(havuz, { ogrenciId: ogrenci, pozisyonId: digerPoz });

    await koordinator.delete(`${YOL}/${String(hedef.firmaId)}`);

    const poz = await tekSatir<{ aktif_mi: boolean }>(
      'SELECT aktif_mi FROM pozisyon WHERE pozisyon_id = $1',
      [digerPoz],
    );
    const basvuru = await tekSatir<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [digerBasvuru],
    );
    expect(poz.aktif_mi).toBe(true);
    expect(basvuru.durum).toBe('beklemede');
  });

  it('var olmayan firma için 404 döner ve yan etki oluşmaz', async () => {
    const yanit = await koordinator.delete(`${YOL}/99999`);

    expect(yanit.status).toBe(404);
    expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.firma.bulunamadi);
  });

  it('geçersiz kimlik için 400 döner', async () => {
    const yanit = await koordinator.delete(`${YOL}/0`);

    expect(yanit.status).toBe(400);
  });

  it('hata enjeksiyonu: başvuru güncellemesi başarısız olursa hesap ve pozisyon değişiklikleri geri alınır (AK-04)', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const basvuru = await basvuruEkle(havuz, { ogrenciId: ogrenci, pozisyonId: poz });

    // Test'e özgü tetikleyici: basvuru güncellenirken hata üretir. Adım 5'te çağrılır; önceki
    // adımlar (hesap, pozisyon) commit edilmemelidir. Her durumda temizlenir.
    await havuz.query(
      `CREATE OR REPLACE FUNCTION test_basvuru_hata_enjeksiyonu() RETURNS trigger
         LANGUAGE plpgsql AS $$
       BEGIN
         RAISE EXCEPTION 'enjeksiyon-ozel-metin' USING ERRCODE = 'P0001';
       END $$`,
    );
    await havuz.query(
      `CREATE TRIGGER test_basvuru_hata_enjeksiyonu BEFORE UPDATE ON basvuru
         FOR EACH ROW EXECUTE FUNCTION test_basvuru_hata_enjeksiyonu()`,
    );
    try {
      const yanit = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

      expect(yanit.status).toBe(500);
      expect(hataGovdesi(yanit).hata.kod).toBe('SUNUCU_HATASI');
      expect(hataGovdesi(yanit).hata.mesaj).toBe(MESAJ.genel.sunucuHatasi);
      expect(JSON.stringify(yanit.body)).not.toContain('enjeksiyon-ozel-metin');
      expectTemizHataYaniti(yanit);
    } finally {
      await havuz.query('DROP TRIGGER IF EXISTS test_basvuru_hata_enjeksiyonu ON basvuru');
      await havuz.query('DROP FUNCTION IF EXISTS test_basvuru_hata_enjeksiyonu()');
    }

    const hesap = await tekSatir<{ aktif_mi: boolean }>(
      'SELECT aktif_mi FROM kullanici WHERE kullanici_id = $1',
      [firma.kullaniciId],
    );
    const pozisyon = await tekSatir<{ aktif_mi: boolean }>(
      'SELECT aktif_mi FROM pozisyon WHERE pozisyon_id = $1',
      [poz],
    );
    const durum = await tekSatir<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [basvuru],
    );
    expect(hesap.aktif_mi).toBe(true);
    expect(pozisyon.aktif_mi).toBe(true);
    expect(durum.durum).toBe('beklemede');
  });
});

describe('DELETE /api/v1/firmalar/:id ile eşzamanlı staj kabulü (bilinçli karar, #24)', () => {
  // Kabul işlemi (başvuruyu kabul + staj ekle) henüz COMMIT edilmemişken pasifleştirme başlar.
  // Pasifleştirmenin beklemedeki başvuruları reddeden UPDATE'i o satırda bekler; kabul commit
  // edince satır 'kabul' olduğu için atlanır: sonuç "önce kabul, sonra pasifleştirme" seri sırasıdır.
  it('kabul önce commit olursa pasifleştirme o başvuruyu reddetmez (seri sıra: kabul → pasifleştirme)', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const basvuru = await basvuruEkle(havuz, { ogrenciId: ogrenci, pozisyonId: poz });

    const kabulOturumu = new pg.Client({ connectionString: loadTestConfig().testDatabaseUrl });
    await kabulOturumu.connect();
    let acik = false;
    try {
      await kabulOturumu.query('BEGIN');
      acik = true;
      await kabulOturumu.query(
        "UPDATE basvuru SET durum = 'kabul', karar_tarihi = now() WHERE basvuru_id = $1",
        [basvuru],
      );
      await kabulOturumu.query(
        "INSERT INTO staj (basvuru_id, baslangic_tarihi) VALUES ($1, '2027-02-01')",
        [basvuru],
      );

      const istek = koordinator.delete(`${YOL}/${String(firma.firmaId)}`).then((y) => y);

      // Pasifleştirmenin başvuru UPDATE'inde kilit beklediği kanıtlanır.
      const bitis = Date.now() + 4_000;
      let bekliyor = false;
      while (!bekliyor && Date.now() < bitis) {
        const sonuc = await havuz.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND application_name = 'staj-api'
              AND wait_event_type = 'Lock' AND query LIKE '%Pozisyon kapatıldı%'`,
        );
        bekliyor = (sonuc.rows[0]?.n ?? 0) > 0;
        if (!bekliyor) await new Promise((cozumle) => setTimeout(cozumle, 25));
      }
      expect(bekliyor).toBe(true);

      await kabulOturumu.query('COMMIT');
      acik = false;

      const yanit = await istek;
      expect(yanit.status).toBe(200);
      expect(govdeOku<{ etkilenen: { basvuru_reddedilen: number } }>(yanit).etkilenen).toEqual({
        pozisyon_pasiflesen: 1,
        basvuru_reddedilen: 0,
      });
    } finally {
      if (acik) await kabulOturumu.query('ROLLBACK');
      await kabulOturumu.end();
    }

    const durum = await tekSatir<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [basvuru],
    );
    expect(durum.durum).toBe('kabul');
    const staj = await tekSatir<{ n: number }>(
      'SELECT count(*)::int AS n FROM staj WHERE basvuru_id = $1',
      [basvuru],
    );
    expect(staj.n).toBe(1);
    const hesap = await tekSatir<{ aktif_mi: boolean }>(
      'SELECT aktif_mi FROM kullanici WHERE kullanici_id = $1',
      [firma.kullaniciId],
    );
    expect(hesap.aktif_mi).toBe(false);
  });

  it('pasifleştirme önce commit olursa başvuru ret olur; pasifleşen firmanın oturumu düşer ve sonraki kabul 401 alır (İK-45)', async () => {
    const koordinatorId = await koordinatorEkle(havuz);
    const ogrenci = await ogrenciEkle(havuz, { koordinatorId });
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    const basvuru = await basvuruEkle(havuz, { ogrenciId: ogrenci, pozisyonId: poz });
    // Firma oturumu pasifleştirmeden ÖNCE açılır: İK-45 trigger'ı onu pasifleştirmeyle birlikte siler.
    const firmaIstemcisi = oturumlu(app, await firmaOturumu(havuz, firma.firmaId));

    const silme = await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);
    const kabul = await firmaIstemcisi
      .post('/api/v1/stajlar')
      .send({ basvuru_id: basvuru, baslangic_tarihi: '2027-02-01' });

    expect(silme.status).toBe(200);
    expect(kabul.status).toBe(401);
    expect(hataGovdesi(kabul).hata.kod).toBe('KIMLIK_DOGRULANMADI');
    const durum = await tekSatir<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [basvuru],
    );
    expect(durum.durum).toBe('ret');
  });
});

describe('POST /api/v1/firmalar/:id/aktiflestir (AK-05)', () => {
  it('pasif firma hesabını aktif yapar', async () => {
    const firma = await firmaEkle(havuz, { aktif: false });

    const yanit = await koordinator.post(`${YOL}/${String(firma.firmaId)}/aktiflestir`);

    expect(yanit.status).toBe(200);
    expect(govdeOku<FirmaYanit>(yanit).aktif_mi).toBe(true);
  });

  it('pozisyonlar otomatik açılmaz (İK-49, AK-05)', async () => {
    const firma = await firmaEkle(havuz);
    const poz = await pozisyonEkle(havuz, { firmaId: firma.firmaId });
    await koordinator.delete(`${YOL}/${String(firma.firmaId)}`);

    await koordinator.post(`${YOL}/${String(firma.firmaId)}/aktiflestir`);

    const pozisyon = await tekSatir<{ aktif_mi: boolean }>(
      'SELECT aktif_mi FROM pozisyon WHERE pozisyon_id = $1',
      [poz],
    );
    expect(pozisyon.aktif_mi).toBe(false);
  });

  it('zaten aktif firma için idempotenttir', async () => {
    const firma = await firmaEkle(havuz);

    const ilk = await koordinator.post(`${YOL}/${String(firma.firmaId)}/aktiflestir`);
    const ikinci = await koordinator.post(`${YOL}/${String(firma.firmaId)}/aktiflestir`);

    expect(ilk.status).toBe(200);
    expect(ikinci.status).toBe(200);
    expect(govdeOku<FirmaYanit>(ikinci).aktif_mi).toBe(true);
  });

  it('var olmayan firma için 404 döner', async () => {
    const yanit = await koordinator.post(`${YOL}/99999/aktiflestir`);

    expect(yanit.status).toBe(404);
  });

  it('geçersiz kimlik için 400 döner', async () => {
    const yanit = await koordinator.post(`${YOL}/abc/aktiflestir`);

    expect(yanit.status).toBe(400);
  });

  it('GET ile aktiflestir uç noktası 405 ve Allow: POST döner', async () => {
    const firma = await firmaEkle(havuz);

    const yanit = await koordinator.get(`${YOL}/${String(firma.firmaId)}/aktiflestir`);

    expect(yanit.status).toBe(405);
    expect(yanit.headers.allow).toBe('POST');
  });
});

describe('NUL karakter ile gelen girdi (422, veri tabanına ulaşmaz)', () => {
  it('kullanıcı adında \\u0000 olduğunda 422 "Geçersiz karakter içeriyor" döner', async () => {
    const yanit = await firmaOlustur({ kullanici_adi: 'ab\u0000c' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ kullanici_adi: MESAJ.alan.gecersizKarakter });
    expect(
      await tekSatir<{ n: number }>(
        "SELECT count(*)::int AS n FROM kullanici WHERE rol = 'firma'",
        [],
      ),
    ).toEqual({
      n: 0,
    });
  });

  it('parolada \\u0000 olduğunda 422 sifre alanını işaret eder', async () => {
    const yanit = await firmaOlustur({ sifre: 'GucluSifre\u00001' });

    expect(yanit.status).toBe(422);
    expect(hataGovdesi(yanit).hata.alanlar).toEqual({ sifre: MESAJ.alan.gecersizKarakter });
  });
});

describe('kullanici_id yalnızca firmanın kendi yanıtlarında döner (#22)', () => {
  it('firmanın kendi GET yanıtında kullanici_id vardır ve kayıt (201) yanıtıyla birebir aynıdır (TC-04.50 mantığı)', async () => {
    const kayit = await firmaOlustur();
    const kayitGovdesi = govdeOku<FirmaYanit>(kayit);
    const firmaIstemcisi = oturumlu(app, await firmaOturumu(havuz, kayitGovdesi.firma_id));

    const detay = await firmaIstemcisi.get(`${YOL}/${String(kayitGovdesi.firma_id)}`);

    expect(detay.status).toBe(200);
    expect(govdeOku<FirmaYanit>(detay).kullanici_id).toBe(kayitGovdesi.kullanici_id);
    expect(govdeOku<FirmaYanit>(detay)).toEqual(kayitGovdesi);
  });

  it('firmanın kendi PATCH yanıtında kullanici_id vardır', async () => {
    const kayitGovdesi = govdeOku<FirmaYanit>(await firmaOlustur());
    const firmaIstemcisi = oturumlu(app, await firmaOturumu(havuz, kayitGovdesi.firma_id));

    const yanit = await firmaIstemcisi
      .patch(`${YOL}/${String(kayitGovdesi.firma_id)}`)
      .send({ sehir: 'Bursa' });

    expect(yanit.status).toBe(200);
    expect(govdeOku<FirmaYanit>(yanit).kullanici_id).toBe(kayitGovdesi.kullanici_id);
  });

  it('koordinatörün GET ve PATCH yanıtında kullanici_id anahtarı bulunmaz', async () => {
    const kayitGovdesi = govdeOku<FirmaYanit>(await firmaOlustur());

    const detay = await koordinator.get(`${YOL}/${String(kayitGovdesi.firma_id)}`);
    const guncelle = await koordinator
      .patch(`${YOL}/${String(kayitGovdesi.firma_id)}`)
      .send({ sehir: 'Izmir' });

    expect(detay.status).toBe(200);
    expect(Object.keys(govdeOku<object>(detay)).sort()).toEqual(FIRMA_DTO_ANAHTARLARI);
    expect(guncelle.status).toBe(200);
    expect(Object.keys(govdeOku<object>(guncelle)).sort()).toEqual(FIRMA_DTO_ANAHTARLARI);
  });

  it('başka bir firmanın detayında kullanici_id anahtarı bulunmaz', async () => {
    const birinci = govdeOku<FirmaYanit>(await firmaOlustur());
    const ikinci = govdeOku<FirmaYanit>(
      await firmaOlustur({
        kullanici_adi: 'ikinci.firma',
        eposta: 'ikinci@ornek.example',
        ad: 'İkinci Firma A.Ş.',
      }),
    );
    const ikinciIstemci = oturumlu(app, await firmaOturumu(havuz, ikinci.firma_id));

    const yanit = await ikinciIstemci.get(`${YOL}/${String(birinci.firma_id)}`);

    expect(yanit.status).toBe(200);
    expect(Object.keys(govdeOku<object>(yanit)).sort()).toEqual(FIRMA_DTO_ANAHTARLARI);
  });
});
