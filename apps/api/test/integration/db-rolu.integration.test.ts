// #22 PR-A — En az yetkili uygulama rolü (db/roller.sql, sözleşme 8.3).
//
// db/roller.sql psql meta-komutları (\if, \gset, \gexec, \getenv) kullanır; bu yüzden gerçek psql ile
// uygulanır. Üç çalıştırma yolu (sırayla):
//   1. Hostta `psql` varsa doğrudan (CI böyledir).
//   2. PSQL_DOCKER_KONTEYNER ortam değişkeni verilmişse `docker exec -i <konteyner> psql` (yerel geliştirme;
//      konteynerde süper kullanıcı yerel soketle kimlik doğrulamasız bağlanır).
//   3. İkisi de yoksa testler atlanır ve uyarı yazılır. CI'da (CI değişkeni) yokluk HATADIR: kapı sessiz kalmaz.
//
// Rol adı her çalıştırmada benzersizdir (staj_app_test_<rastgele>): paralel PR'lar aynı PostgreSQL
// kümesini paylaşsa da birbirinin rolünü/parolasını ezmez. Rol, afterAll'da DROP OWNED + DROP ROLE ile silinir.
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadTestConfig } from '../../src/config/env.js';
import { rolEngeli } from '../../src/config/baslatma-korumasi.js';
import { mevcutRolYetkileri } from '../../src/db/rol-denetimi.js';
import { createTestApp, IZINLI_ORIGIN } from '../helpers/app.js';
import { dunyaKur } from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { govdeOku } from '../helpers/http.js';
import { firmaOturumu, koordinatorOturumu, ogrenciOturumu, oturumlu } from '../helpers/oturum.js';
import {
  firmaEkle,
  koordinatorEkle,
  kategoriEkle,
  ogrenciYetkinlikEkle,
  pozisyonYetkinlikEkle,
  stajliBasvuruEkle,
  yetkinlikEkle,
} from '../setup/fixtures.js';

const ROLLER_YOLU = fileURLToPath(new URL('../../../../db/roller.sql', import.meta.url));

let yonetici: pg.Pool;
let uygulamaHavuzu: pg.Pool;
let calistirilabilir = false;
let testUrl = '';
const ROL = `staj_app_test_${randomBytes(4).toString('hex')}`;
// Parola çalışma anında üretilir; kaynakta sabit parola bulunmaz.
const APP_SIFRESI = randomBytes(18).toString('hex');

interface PsqlSonucu {
  durum: number | null;
  hata: string;
}

function psqlYolu(): 'psql' | 'docker' | null {
  if (spawnSync('psql', ['--version']).status === 0) return 'psql';
  const konteyner = process.env.PSQL_DOCKER_KONTEYNER;
  if (konteyner !== undefined && spawnSync('docker', ['version']).status === 0) return 'docker';
  return null;
}

// roller.sql'i çalıştırır. parola=null: APP_DB_PASSWORD verilmez (negatif test).
function rolleriUygula(parola: string | null, rolAdi: string = ROL): PsqlSonucu {
  const yol = psqlYolu();
  const url = new URL(testUrl);
  const ortak = [
    '-v',
    'ON_ERROR_STOP=1',
    '-v',
    `app_rol=${rolAdi}`,
    '-c',
    '\\getenv app_sifre APP_DB_PASSWORD',
  ];
  const parolaOrtami = parola === null ? {} : { APP_DB_PASSWORD: parola };
  if (yol === 'psql') {
    const sonuc = spawnSync('psql', [...ortak, '-f', ROLLER_YOLU, testUrl], {
      encoding: 'utf8',
      env: { ...process.env, ...parolaOrtami },
    });
    return { durum: sonuc.status, hata: sonuc.stderr };
  }
  const kullanici = decodeURIComponent(url.username);
  const veritabani = decodeURIComponent(url.pathname.replace(/^\//, ''));
  const envBayraklari = parola === null ? [] : ['-e', `APP_DB_PASSWORD=${parola}`];
  const sonuc = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      ...envBayraklari,
      process.env.PSQL_DOCKER_KONTEYNER ?? '',
      'psql',
      '-U',
      kullanici,
      '-d',
      veritabani,
      ...ortak,
      '-f',
      '-',
    ],
    { encoding: 'utf8', input: readFileSync(ROLLER_YOLU, 'utf8') },
  );
  return { durum: sonuc.status, hata: sonuc.stderr };
}

function uygulamaUrlsi(): string {
  const url = new URL(testUrl);
  url.username = ROL;
  url.password = APP_SIFRESI;
  return url.toString();
}

// 42501 = insufficient_privilege
async function sqlstate(havuz: pg.Pool, sql: string): Promise<string | undefined> {
  try {
    await havuz.query(sql);
    return undefined;
  } catch (hata) {
    return hata instanceof Error && 'code' in hata ? String(hata.code) : 'bilinmiyor';
  }
}

async function rolVarMi(): Promise<boolean> {
  const sonuc = await yonetici.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [ROL]);
  return sonuc.rowCount === 1;
}

beforeAll(() => {
  testUrl = loadTestConfig().testDatabaseUrl;
  yonetici = createTestPool();
  calistirilabilir = psqlYolu() !== null;
  if (!calistirilabilir) {
    if (process.env.CI !== undefined) throw new Error('CI ortamında psql bulunamadı');
    console.warn('psql yok (PSQL_DOCKER_KONTEYNER da yok): db-rolu testleri atlanıyor');
    return;
  }
  const sonuc = rolleriUygula(APP_SIFRESI);
  if (sonuc.durum !== 0) throw new Error(`roller.sql uygulanamadı: ${sonuc.hata}`);
  uygulamaHavuzu = new pg.Pool({ connectionString: uygulamaUrlsi(), max: 3 });
});

beforeEach(async (ctx) => {
  if (!calistirilabilir) ctx.skip();
  await veriTabaniniTemizle(yonetici);
});

afterAll(async () => {
  if (calistirilabilir) {
    await uygulamaHavuzu.end();
    // Rolün bu veri tabanındaki yetkilerini kaldır, sonra rolü sil (küme genelinde artık bırakma).
    if (await rolVarMi()) {
      await yonetici.query(`DROP OWNED BY "${ROL}"`);
      await yonetici.query(`DROP ROLE "${ROL}"`);
    }
  }
  await yonetici.end();
});

describe('uygulama rolü (roller.sql)', () => {
  it('TC-22.60 [P] rol yetkisizdir; production başlatma denetimi (bayraklar, üyelik, sahiplik, CREATE) GEÇER', async () => {
    const yetkiler = await mevcutRolYetkileri(uygulamaHavuzu);

    expect(yetkiler).toEqual({
      rolsuper: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolreplication: false,
      rolbypassrls: false,
      oturumRoluFarkli: false,
      yetkiliUyelik: false,
      semaNesnesiSahibi: false,
      olusturmaYetkisi: false,
    });
    expect(rolEngeli('production', yetkiler)).toBeNull();
  });

  it('TC-22.61 [N] yönetici (süper kullanıcı, şema sahibi) bağlantısı production denetiminde KALIR', async () => {
    const yetkiler = await mevcutRolYetkileri(yonetici);

    expect(yetkiler?.rolsuper).toBe(true);
    expect(yetkiler?.semaNesnesiSahibi).toBe(true);
    expect(yetkiler?.olusturmaYetkisi).toBe(true);
    const mesaj = rolEngeli('production', yetkiler);
    expect(mesaj).toContain('SUPERUSER');
    expect(mesaj).toContain('nesne sahipliği');
  });

  it('TC-22.67 [N] SET ROLE ile kimlik değişimi (session_user<>current_user) yakalanır', async () => {
    const istemci = await yonetici.connect();
    try {
      await istemci.query(`SET ROLE "${ROL}"`);
      const yetkiler = await mevcutRolYetkileri(istemci);
      expect(yetkiler?.oturumRoluFarkli).toBe(true);
      expect(rolEngeli('production', yetkiler)).toContain('SET ROLE');
    } finally {
      await istemci.query('RESET ROLE');
      istemci.release();
    }
  });

  it('TC-22.68 [N] yetkili role üyelik yakalanır (üye olunca denetim kalır)', async () => {
    const ek = `${ROL}_uye`;
    await yonetici.query(`CREATE ROLE "${ek}" NOLOGIN CREATEDB`);
    try {
      await yonetici.query(`GRANT "${ek}" TO "${ROL}"`);
      const yetkiler = await mevcutRolYetkileri(uygulamaHavuzu);
      expect(yetkiler?.yetkiliUyelik).toBe(true);
      expect(rolEngeli('production', yetkiler)).toContain('yetkili rol üyeliği');
    } finally {
      await yonetici.query(`DROP ROLE "${ek}"`);
    }
  });

  it('TC-22.62 [P] izinli satır işlemleri çalışır (INSERT/UPDATE/DELETE yazılan tabloda)', async () => {
    const ek = await uygulamaHavuzu.query<{ yetkinlik_id: number }>(
      `INSERT INTO yetkinlik (ad, kategori_id)
       VALUES ('Rol Testi', $1) RETURNING yetkinlik_id`,
      [await kategoriEkle(yonetici)],
    );
    const id = ek.rows[0]?.yetkinlik_id;
    expect(id).toBeTypeOf('number');

    await uygulamaHavuzu.query("UPDATE yetkinlik SET ad = 'Rol Testi 2' WHERE yetkinlik_id = $1", [
      id,
    ]);
    const sil = await uygulamaHavuzu.query('DELETE FROM yetkinlik WHERE yetkinlik_id = $1', [id]);
    expect(sil.rowCount).toBe(1);
  });

  it.each([
    ['CREATE TABLE', 'CREATE TABLE rol_testi_yeni (x int)'],
    ['DROP TABLE', 'DROP TABLE sektor CASCADE'],
    ['TRUNCATE', 'TRUNCATE sektor CASCADE'],
    ['TRUNCATE (yazılan tablo)', 'TRUNCATE oturum'],
    ['ALTER TABLE', 'ALTER TABLE sektor ADD COLUMN rol_testi int'],
    ['CREATE ROLE', 'CREATE ROLE rol_testi_yetkisiz'],
    ['CREATE SCHEMA', 'CREATE SCHEMA rol_testi_sema'],
    ['CREATE TEMP TABLE (PUBLIC TEMP geri alındı)', 'CREATE TEMP TABLE rol_testi_gecici (x int)'],
    // Daraltılmış yazma yetkileri (D1): uygulamanın yazmadığı tablo/sütunlar.
    ['sözlük tablosuna INSERT (sektor)', "INSERT INTO sektor (ad) VALUES ('Rol Testi')"],
    ['sözlük tablosuna UPDATE (seviye)', "UPDATE seviye SET ad = 'x'"],
    ['sözlük tablosundan DELETE (onay_duzeyi)', 'DELETE FROM onay_duzeyi'],
    [
      'koordinatör tablosuna INSERT',
      "INSERT INTO koordinator (kullanici_id, ad, soyad, bolum) VALUES (1, 'a', 'b', 'c')",
    ],
    ['kullanici.rol UPDATE (sütun düzeyi)', "UPDATE kullanici SET rol = 'koordinator'"],
    ['kullanici.kullanici_adi UPDATE', "UPDATE kullanici SET kullanici_adi = 'x'"],
    ['kullanici DELETE', 'DELETE FROM kullanici'],
    ['basvuru DELETE', 'DELETE FROM basvuru'],
    ['staj DELETE', 'DELETE FROM staj'],
    ['firma DELETE', 'DELETE FROM firma'],
    ['pozisyon DELETE', 'DELETE FROM pozisyon'],
  ])('TC-22.63 [N] %s reddedilir (42501)', async (_ad, sql) => {
    expect(await sqlstate(uygulamaHavuzu, sql)).toBe('42501');
  });

  it('TC-22.64 [P] roller.sql idempotenttir: ikinci çalıştırma hatasız; bağlantı çalışır', async () => {
    const sonuc = rolleriUygula(APP_SIFRESI);
    expect(sonuc.durum).toBe(0);
    expect(await sqlstate(uygulamaHavuzu, 'SELECT 1')).toBeUndefined();
  });

  it('TC-22.65 [N] app_sifre verilmezse betik gerçek hata ile (çıkış kodu != 0) durur; rol oluşmaz', async () => {
    // Negatif testte ayrı, hiç var olmamış bir rol adı: betik rolü OLUŞTURMADAN durmalı.
    const yeniAd = `${ROL}_yok`;
    const sonuc = rolleriUygula(null, yeniAd);

    expect(sonuc.durum).not.toBe(0);
    expect(sonuc.hata).toContain('app_sifre verilmedi');
    const var_ = await yonetici.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [yeniAd]);
    expect(var_.rowCount).toBe(0);
  });

  it('TC-22.66 [P] temsilî API akışı rolle çalışır: öğrenci kaydı, pozisyon, başvuru, kabul/staj, yetkinlik ekle/sil, pasifleştirme (İK-45)', async () => {
    const app: Express = createTestApp(uygulamaHavuzu);
    // Fixture'lar yönetici bağlantısıyla; API eylemlerinin hepsi staj_app havuzuyla.
    const koordinatorId = await koordinatorEkle(yonetici);
    const firma = await firmaEkle(yonetici);
    const yetkinlikId = await yetkinlikEkle(yonetici, { kategoriId: await kategoriEkle(yonetici) });
    const koord = oturumlu(app, await koordinatorOturumu(yonetici, koordinatorId));
    const frm = oturumlu(app, await firmaOturumu(yonetici, firma.firmaId));

    // 1. Öğrenci kaydı (kullanici + ogrenci INSERT, identity sequence, İK-28 trigger'ları)
    const kayit = await request(app)
      .post('/api/v1/ogrenciler')
      .set('Origin', IZINLI_ORIGIN)
      .send({
        kullanici_adi: 'rol.testi.ogrenci',
        eposta: 'rol.ogrenci@ornek.example',
        sifre: `${randomBytes(9).toString('hex')}Aa1`,
        ogrenci_no: '20269999',
        ad: 'Deniz',
        soyad: 'Kaya',
        bolum: 'Bilgisayar Mühendisliği',
        sinif: 2,
      })
      .expect(201);
    const ogrenciId = govdeOku<{ ogrenci_id: number }>(kayit).ogrenci_id;
    const ogr = oturumlu(app, await ogrenciOturumu(yonetici, ogrenciId));

    // 2. Pozisyon oluşturma (firma)
    const poz = await frm
      .post('/api/v1/pozisyonlar')
      .send({ baslik: 'Rol Testi Stajı', pozisyon_turu: 'staj', calisma_sekli: 'hibrit' })
      .expect(201);
    const pozisyonId = govdeOku<{ pozisyon_id: number }>(poz).pozisyon_id;

    // 3. Başvuru (FOR SHARE kilidi + INSERT)
    const bas = await ogr.post('/api/v1/basvurular').send({ pozisyon_id: pozisyonId }).expect(201);
    const basvuruId = govdeOku<{ basvuru_id: number }>(bas).basvuru_id;

    // 4. Kabul ve staj oluşturma (başvuru FOR UPDATE + UPDATE, staj INSERT), staj durum değişikliği
    const staj = await frm
      .post('/api/v1/stajlar')
      .send({ basvuru_id: basvuruId, baslangic_tarihi: '2027-02-01' })
      .expect(201);
    const stajId = govdeOku<{ staj_id: number }>(staj).staj_id;
    await frm
      .patch(`/api/v1/stajlar/${String(stajId)}`)
      .send({ durum: 'devam_ediyor' })
      .expect(200);

    // 5. Öğrenci yetkinlik ekleme ve silme (İK-04 trigger'ı, FOR NO KEY UPDATE kilitleri)
    const yetkinlikYolu = `/api/v1/ogrenciler/${String(ogrenciId)}/yetkinlikler`;
    const ekle = await ogr
      .post(yetkinlikYolu)
      .send({ yetkinlik_id: yetkinlikId, seviye_id: 1 })
      .expect(201);
    const kayitId = govdeOku<{ ogrenci_yetkinlik_id: number }>(ekle).ogrenci_yetkinlik_id;
    await ogr.delete(`${yetkinlikYolu}/${String(kayitId)}`).expect(204);

    // 6. Hesap pasifleştirme: firma hesabı pasifleşince İK-45 trigger'ı oturumlarını siler
    const oncesi = await yonetici.query(
      'SELECT count(*)::int AS n FROM oturum WHERE kullanici_id = $1',
      [firma.kullaniciId],
    );
    expect(oncesi.rows[0]).toEqual({ n: 1 });
    await koord.delete(`/api/v1/firmalar/${String(firma.firmaId)}`).expect(200);
    const sonrasi = await yonetici.query(
      'SELECT count(*)::int AS n FROM oturum WHERE kullanici_id = $1',
      [firma.kullaniciId],
    );
    expect(sonrasi.rows[0]).toEqual({ n: 0 });
  });

  // Sütun düzeyi UPDATE (roller.sql): anahtar/FK sütunları değiştirilemez. Neden? staj.basvuru_id taşınırsa
  // İK-22/İK-52 tutarsızlaşır; pozisyon.firma_id değişirse pozisyon başka firmaya devredilir.
  it.each([
    ['staj.basvuru_id', 'UPDATE staj SET basvuru_id = basvuru_id'],
    ['basvuru.pozisyon_id', 'UPDATE basvuru SET pozisyon_id = pozisyon_id'],
    ['basvuru.ogrenci_id', 'UPDATE basvuru SET ogrenci_id = ogrenci_id'],
    ['pozisyon.firma_id', 'UPDATE pozisyon SET firma_id = firma_id'],
    ['firma.kullanici_id', 'UPDATE firma SET kullanici_id = kullanici_id'],
    ['pozisyon_yetkinlik.pozisyon_id', 'UPDATE pozisyon_yetkinlik SET pozisyon_id = pozisyon_id'],
    ['ogrenci_yetkinlik.ogrenci_id', 'UPDATE ogrenci_yetkinlik SET ogrenci_id = ogrenci_id'],
    ['ogrenci_yetkinlik.seviye_id', 'UPDATE ogrenci_yetkinlik SET seviye_id = seviye_id'],
    ['ogrenci_yetkinlik.firma_durum', "UPDATE ogrenci_yetkinlik SET firma_durum = 'yok'"],
    ['oturum.kullanici_id', 'UPDATE oturum SET kullanici_id = kullanici_id'],
  ])('TC-22.80 [N] %s sütunu güncellenemez (42501, sütun düzeyi UPDATE)', async (_ad, sql) => {
    expect(await sqlstate(uygulamaHavuzu, sql)).toBe('42501');
  });

  it('TC-22.81 [P] uygulamanın yazdığı her sütun güncellenebilir ve satır kilitleri (FOR UPDATE/SHARE/NO KEY UPDATE) alınabilir', async () => {
    const d = await dunyaKur(yonetici);
    const { basvuruId, stajId } = await stajliBasvuruEkle(yonetici, {
      ogrenciId: d.ogrenciId,
      pozisyonId: d.pozisyonId,
    });
    await pozisyonYetkinlikEkle(yonetici, { pozisyonId: d.pozisyonId, yetkinlikId: d.yetkinlikId });
    await ogrenciYetkinlikEkle(yonetici, { ogrenciId: d.ogrenciId, yetkinlikId: d.yetkinlikId });
    await firmaOturumu(yonetici, d.firma.firmaId);

    // [tablo, güncellenecek sütunlar]: roller.sql'deki GRANT UPDATE listeleriyle birebir aynı olmalı.
    const yazilanSutunlar: [string, string[]][] = [
      ['firma', ['ad', 'sehir', 'web_sitesi', 'aciklama', 'sektor_id']],
      ['pozisyon', ['baslik', 'aciklama', 'pozisyon_turu', 'calisma_sekli', 'sehir', 'aktif_mi']],
      ['pozisyon_yetkinlik', ['min_seviye_id', 'min_onay_duzeyi_id', 'onem']],
      ['basvuru', ['durum', 'karar_tarihi', 'karar_aciklama']],
      ['staj', ['durum', 'baslangic_tarihi', 'bitis_tarihi']],
      ['yetkinlik', ['ad', 'kategori_id', 'aciklama']],
      [
        'ogrenci_yetkinlik',
        ['koordinator_durum', 'koordinator_karar_tarihi', 'koordinator_aciklama'],
      ],
      ['oturum', ['son_erisim']],
      ['kullanici', ['aktif_mi', 'sifre_hash', 'sifre_degistirilmeli']],
    ];
    for (const [tablo, sutunlar] of yazilanSutunlar) {
      for (const sutun of sutunlar) {
        // SET sutun = sutun: değeri değiştirmeden yalnızca YETKİYİ sınar (CHECK/trigger tetiklenmez).
        const sonuc = await uygulamaHavuzu.query(`UPDATE ${tablo} SET ${sutun} = ${sutun}`);
        expect(sonuc.rowCount, `${tablo}.${sutun}`).toBeGreaterThan(0);
      }
    }

    // Satır kilitleri: PostgreSQL tabloda en az bir sütunda UPDATE yetkisi ister (kilitlenen her tablo).
    const kilitler = [
      'SELECT 1 FROM firma FOR UPDATE',
      'SELECT 1 FROM firma FOR SHARE',
      'SELECT 1 FROM pozisyon FOR UPDATE',
      'SELECT 1 FROM pozisyon FOR SHARE',
      'SELECT 1 FROM basvuru FOR UPDATE',
      'SELECT 1 FROM basvuru FOR SHARE',
      'SELECT 1 FROM staj FOR UPDATE',
      'SELECT 1 FROM ogrenci_yetkinlik FOR UPDATE',
      'SELECT 1 FROM ogrenci FOR NO KEY UPDATE',
      'SELECT 1 FROM koordinator FOR NO KEY UPDATE',
      'SELECT 1 FROM kullanici FOR NO KEY UPDATE',
    ];
    for (const sql of kilitler) {
      expect(await sqlstate(uygulamaHavuzu, sql), sql).toBeUndefined();
    }

    // Trigger yazımı (SECURITY INVOKER): staj tamamlanınca İK-51 başvuruyu 'kapandi' yapar (basvuru.durum yetkisi).
    await uygulamaHavuzu.query("UPDATE staj SET durum = 'tamamlandi' WHERE staj_id = $1", [stajId]);
    const durum = await yonetici.query<{ durum: string }>(
      'SELECT durum FROM basvuru WHERE basvuru_id = $1',
      [basvuruId],
    );
    expect(durum.rows[0]?.durum).toBe('kapandi');
  });
});
