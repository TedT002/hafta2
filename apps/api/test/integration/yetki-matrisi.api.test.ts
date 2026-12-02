// #22 PR-3 — Rol matrisi (docs/api/kimlik-ve-yetki-api.md 6.2 ve 6.6) ve varsayılan red.
//
// Matris VERİDİR: kural → roller eşlemesi sözleşmenin 6.2 tablosundan, uç → kural eşlemesi 6.6 tablosundan
// okunur. Aşağıdaki UCLAR listesi her uç için sözleşmedeki satırın izini taşır; sözleşmede olmayan ya da
// kuralı değişen bir uç testi kırar (belge ile kod birlikte ilerler). Her uç × (oturumsuz, ogrenci, firma,
// koordinator) denenir: izinli rol 401/403 dışında bir sonuç alır, diğerleri 401 (oturumsuz) ya da 403 (rol dışı).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Express } from 'express';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { query } from '../../src/db/query.js';
import { createTestApp } from '../helpers/app.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { hataGovdesi } from '../helpers/http.js';
import {
  firmaOturumu,
  koordinatorOturumu,
  ogrenciOturumu,
  oturumlu,
  type TestOturumu,
} from '../helpers/oturum.js';
import { firmaEkle, koordinatorEkle, ogrenciEkle } from '../setup/fixtures.js';

type Rol = 'ogrenci' | 'firma' | 'koordinator';
type Metot = 'get' | 'post' | 'patch' | 'delete';

const SOZLESME = readFileSync(
  fileURLToPath(new URL('../../../../docs/api/kimlik-ve-yetki-api.md', import.meta.url)),
  'utf8',
);

// Sözleşmenin belirli bir "## N." bölümü (bir sonraki "## " başlığına kadar).
function bolum(baslikOnek: string): string {
  const bas = SOZLESME.indexOf(`### ${baslikOnek}`);
  if (bas < 0) throw new Error(`Sözleşmede bölüm yok: ${baslikOnek}`);
  const son = SOZLESME.indexOf('\n##', bas + 5);
  return SOZLESME.slice(bas, son < 0 ? undefined : son);
}

const ROL_ADLARI: Rol[] = ['ogrenci', 'firma', 'koordinator'];

// 6.2: | `KURAL` | roller | kapsam |
function kuralRolleri(): Map<string, Rol[]> {
  const harita = new Map<string, Rol[]>();
  for (const satir of bolum('6.2').split('\n')) {
    const h = /^\| `([A-Z_]+)` \| ([^|]+) \|/.exec(satir);
    if (!h?.[1] || !h[2]) continue;
    harita.set(
      h[1],
      ROL_ADLARI.filter((r) => h[2]?.includes(r)),
    );
  }
  return harita;
}
const KURAL_ROLLERI = kuralRolleri();
const GELEN_6_6 = bolum('6.6').split('\n');

interface Uc {
  metot: Metot;
  sablon: string;
  kural: string;
  // Sözleşme 6.6'daki satırı bulmak için sabit metin (varsayılan: `sablon` + kapanış ters tırnağı).
  iz?: string;
}

const UCLAR: Uc[] = [
  { metot: 'get', sablon: '/health', kural: 'HERKESE_ACIK' },
  { metot: 'post', sablon: '/oturum/giris', kural: 'HERKESE_ACIK', iz: '`POST /oturum/giris`' },
  { metot: 'post', sablon: '/oturum/cikis', kural: 'HERKESE_ACIK', iz: '`POST /oturum/cikis`' },
  { metot: 'get', sablon: '/oturum/ben', kural: 'OTURUM_GEREKLI' },
  { metot: 'post', sablon: '/oturum/sifre-degistir', kural: 'OTURUM_GEREKLI' },
  { metot: 'get', sablon: '/sektorler', kural: 'OTURUM_GEREKLI', iz: '`GET /sektorler`' },
  { metot: 'get', sablon: '/sektorler/:id/beklenti', kural: 'OTURUM_GEREKLI' },
  { metot: 'get', sablon: '/firmalar', kural: 'OTURUM_GEREKLI', iz: '`GET /firmalar`' },
  { metot: 'get', sablon: '/firmalar/:id', kural: 'OTURUM_GEREKLI' },
  { metot: 'post', sablon: '/firmalar', kural: 'HERKESE_ACIK', iz: '`POST /firmalar`' },
  { metot: 'patch', sablon: '/firmalar/:id', kural: 'FIRMA_SAHIBI_VEYA_KOORDINATOR' },
  { metot: 'delete', sablon: '/firmalar/:id', kural: 'FIRMA_SAHIBI_VEYA_KOORDINATOR' },
  { metot: 'post', sablon: '/firmalar/:id/aktiflestir', kural: 'FIRMA_SAHIBI_VEYA_KOORDINATOR' },
  { metot: 'get', sablon: '/yetkinlik-kategorileri', kural: 'OTURUM_GEREKLI' },
  { metot: 'get', sablon: '/yetkinlikler', kural: 'OTURUM_GEREKLI', iz: '`GET /yetkinlikler`' },
  { metot: 'get', sablon: '/yetkinlikler/:id', kural: 'OTURUM_GEREKLI' },
  { metot: 'get', sablon: '/seviyeler', kural: 'OTURUM_GEREKLI' },
  { metot: 'post', sablon: '/yetkinlikler', kural: 'KOORDINATOR', iz: '`POST /yetkinlikler`' },
  { metot: 'patch', sablon: '/yetkinlikler/:id', kural: 'KOORDINATOR' },
  { metot: 'delete', sablon: '/yetkinlikler/:id', kural: 'KOORDINATOR' },
  { metot: 'get', sablon: '/pozisyonlar', kural: 'OTURUM_GEREKLI', iz: '`GET /pozisyonlar`' },
  { metot: 'get', sablon: '/pozisyonlar/sehirler', kural: 'OTURUM_GEREKLI' },
  { metot: 'get', sablon: '/pozisyonlar/:id', kural: 'OTURUM_GEREKLI' },
  { metot: 'post', sablon: '/pozisyonlar', kural: 'FIRMA_SAHIBI', iz: '`POST /pozisyonlar`' },
  { metot: 'patch', sablon: '/pozisyonlar/:id', kural: 'FIRMA_SAHIBI' },
  { metot: 'delete', sablon: '/pozisyonlar/:id', kural: 'FIRMA_SAHIBI' },
  {
    metot: 'post',
    sablon: '/pozisyonlar/:id/yetkinlikler',
    kural: 'FIRMA_SAHIBI',
    iz: '`POST /pozisyonlar/:id/yetkinlikler`',
  },
  {
    metot: 'patch',
    sablon: '/pozisyonlar/:id/yetkinlikler/:yetkinlikId',
    kural: 'FIRMA_SAHIBI',
  },
  {
    metot: 'delete',
    sablon: '/pozisyonlar/:id/yetkinlikler/:yetkinlikId',
    kural: 'FIRMA_SAHIBI',
  },
  { metot: 'get', sablon: '/ogrenciler', kural: 'KOORDINATOR', iz: '`GET /ogrenciler`' },
  { metot: 'post', sablon: '/ogrenciler', kural: 'HERKESE_ACIK', iz: '`POST /ogrenciler`' },
  { metot: 'get', sablon: '/basvurular', kural: 'KAPSAMLI_OKUMA', iz: '`GET /basvurular`' },
  { metot: 'get', sablon: '/basvurular/:id', kural: 'KAPSAMLI_OKUMA' },
  { metot: 'post', sablon: '/basvurular', kural: 'OGRENCI_KENDISI', iz: '`POST /basvurular`' },
  { metot: 'post', sablon: '/basvurular/:id/geri-cek', kural: 'OGRENCI_KENDISI' },
  { metot: 'post', sablon: '/basvurular/:id/reddet', kural: 'FIRMA_SAHIBI' },
  { metot: 'get', sablon: '/stajlar', kural: 'KAPSAMLI_OKUMA', iz: '`GET /stajlar`' },
  { metot: 'get', sablon: '/stajlar/:id', kural: 'KAPSAMLI_OKUMA' },
  { metot: 'post', sablon: '/stajlar', kural: 'FIRMA_SAHIBI', iz: '`POST /stajlar`' },
  { metot: 'patch', sablon: '/stajlar/:id', kural: 'FIRMA_SAHIBI' },
  {
    metot: 'get',
    sablon: '/ogrenciler/:ogrenciId/yetkinlikler',
    kural: 'OGRENCI_KENDISI_VEYA_KOORDINATORU',
    iz: '`GET /ogrenciler/:ogrenciId/yetkinlikler`',
  },
  {
    metot: 'get',
    sablon: '/ogrenciler/:ogrenciId/yetkinlikler/:id',
    kural: 'OGRENCI_KENDISI_VEYA_KOORDINATORU',
    iz: '`GET …/yetkinlikler/:id`',
  },
  {
    metot: 'post',
    sablon: '/ogrenciler/:ogrenciId/yetkinlikler',
    kural: 'OGRENCI_KENDISI',
    iz: '`POST …/yetkinlikler`',
  },
  {
    metot: 'delete',
    sablon: '/ogrenciler/:ogrenciId/yetkinlikler/:id',
    kural: 'OGRENCI_KENDISI',
    iz: '`DELETE …/yetkinlikler/:id`',
  },
  {
    metot: 'post',
    sablon: '/ogrenciler/:ogrenciId/yetkinlikler/onaya-gonder',
    kural: 'OGRENCI_KENDISI',
    iz: '`POST …/yetkinlikler/onaya-gonder`',
  },
  {
    metot: 'post',
    sablon: '/ogrenciler/:ogrenciId/yetkinlikler/tumunu-onayla',
    kural: 'KOORDINATOR_BAGLI_OGRENCI',
    iz: '`POST /ogrenciler/:ogrenciId/yetkinlikler/tumunu-onayla`',
  },
  {
    metot: 'get',
    sablon: '/koordinatorler/:koordinatorId/bekleyen-onaylar',
    kural: 'KOORDINATOR_KENDISI',
  },
  {
    metot: 'post',
    sablon: '/ogrenci-yetkinlikleri/:id/onayla',
    kural: 'KOORDINATOR_BAGLI_OGRENCI',
    iz: '`POST /ogrenci-yetkinlikleri/:id/onayla`',
  },
  {
    metot: 'post',
    sablon: '/ogrenci-yetkinlikleri/:id/reddet',
    kural: 'KOORDINATOR_BAGLI_OGRENCI',
    iz: '`…/reddet`',
  },
  {
    metot: 'post',
    sablon: '/ogrenci-yetkinlikleri/:id/geri-al',
    kural: 'KOORDINATOR_BAGLI_OGRENCI',
    iz: '`…/geri-al`',
  },
  {
    metot: 'get',
    sablon: '/ogrenciler/:ogrenciId/sektorler/:sektorId/karsilastirma',
    kural: 'OGRENCI_KENDISI_VEYA_KOORDINATORU',
  },
  { metot: 'get', sablon: '/raporlar/en-cok-talep-edilen-yetkinlikler', kural: 'OTURUM_GEREKLI' },
];

// İK-32 bayraklı hesabın yine de girebileceği uçlar (sözleşme 6.4) ve HERKESE_ACIK uçlar.
const SIFRE_DEGISIMINDE_IZINLI = new Set([
  '/oturum/ben',
  '/oturum/sifre-degistir',
  '/oturum/cikis',
]);

function somutYol(sablon: string): string {
  return `/api/v1${sablon.replace(/:[A-Za-z]+/g, '999999')}`;
}

function izli(uc: Uc): string {
  return uc.iz ?? `${uc.sablon}\``;
}

function izinliMi(kural: string, rol: Rol | 'oturumsuz'): boolean {
  if (kural === 'HERKESE_ACIK') return true;
  return rol !== 'oturumsuz' && (KURAL_ROLLERI.get(kural) ?? []).includes(rol);
}

let havuz: Pool;
let app: Express;
let oturumlar: Record<Rol, TestOturumu>;

beforeAll(() => {
  havuz = createTestPool();
  app = createTestApp(havuz);
});
beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
  const koordinatorId = await koordinatorEkle(havuz);
  const ogrenciId = await ogrenciEkle(havuz, { koordinatorId });
  const { firmaId } = await firmaEkle(havuz);
  oturumlar = {
    ogrenci: await ogrenciOturumu(havuz, ogrenciId),
    firma: await firmaOturumu(havuz, firmaId),
    koordinator: await koordinatorOturumu(havuz, koordinatorId),
  };
});
afterAll(async () => {
  await havuz.end();
});

describe('sözleşme tablosunun kendisi (6.2, 6.6)', () => {
  it('6.2 tablosundan tüm yetki kuralları ve rol kümeleri okunur', () => {
    expect([...KURAL_ROLLERI.keys()].sort()).toEqual(
      [
        'FIRMA_SAHIBI',
        'FIRMA_SAHIBI_VEYA_KOORDINATOR',
        'HERKESE_ACIK',
        'KAPSAMLI_OKUMA',
        'KOORDINATOR',
        'KOORDINATOR_BAGLI_OGRENCI',
        'KOORDINATOR_KENDISI',
        'OGRENCI_KENDISI',
        'OGRENCI_KENDISI_VEYA_KOORDINATORU',
        'OTURUM_GEREKLI',
      ].sort(),
    );
    // HERKESE_ACIK satırı "oturumsuz dahil herkes" der; rol kümesi tabloda yazılmaz, testte ayrıca ele alınır.
    expect(KURAL_ROLLERI.get('KOORDINATOR')).toEqual(['koordinator']);
    expect(KURAL_ROLLERI.get('FIRMA_SAHIBI_VEYA_KOORDINATOR')).toEqual(['firma', 'koordinator']);
    expect(KURAL_ROLLERI.get('OGRENCI_KENDISI_VEYA_KOORDINATORU')).toEqual([
      'ogrenci',
      'koordinator',
    ]);
  });

  it.each(UCLAR.map((u) => [`${u.metot.toUpperCase()} ${u.sablon}`, u] as const))(
    '%s: kuralı sözleşmenin 6.6 satırıyla aynıdır',
    (_ad, uc) => {
      // Aynı yol birden çok satırda geçebilir (GET ve PATCH ayrı satır); yöntem adını taşıyan satır seçilir.
      const satir = GELEN_6_6.find(
        (s) => s.startsWith('|') && s.includes(izli(uc)) && s.includes(uc.metot.toUpperCase()),
      );
      expect(satir, `6.6'da satır yok: ${izli(uc)}`).toBeDefined();
      expect(satir).toContain(`\`${uc.kural}\``);
    },
  );
});

describe('rol matrisi: her uç × (oturumsuz, ogrenci, firma, koordinator)', () => {
  const durumlar: ['oturumsuz' | Rol][] = [['oturumsuz'], ['ogrenci'], ['firma'], ['koordinator']];

  it.each(UCLAR.map((u) => [`${u.metot.toUpperCase()} ${u.sablon}`, u] as const))(
    '%s',
    async (_ad, uc) => {
      for (const [rol] of durumlar) {
        const istemci = rol === 'oturumsuz' ? null : oturumlu(app, oturumlar[rol]);
        const yol = somutYol(uc.sablon);
        const test = istemci === null ? request(app)[uc.metot](yol) : istemci[uc.metot](yol);
        const yanit = await test.send(uc.metot === 'get' ? undefined : {});

        if (izinliMi(uc.kural, rol)) {
          expect(
            [401, 403],
            `${rol} ${uc.metot} ${uc.sablon} izinli olmalı (kural ${uc.kural}); durum ${String(yanit.status)}`,
          ).not.toContain(yanit.status);
        } else if (rol === 'oturumsuz') {
          expect(yanit.status, `oturumsuz ${uc.sablon}`).toBe(401);
          expect(hataGovdesi(yanit).hata.kod).toBe('KIMLIK_DOGRULANMADI');
          expect(hataGovdesi(yanit).hata.alanlar).toEqual({});
        } else {
          expect(yanit.status, `${rol} ${uc.metot} ${uc.sablon} reddedilmeli`).toBe(403);
          expect(hataGovdesi(yanit).hata).toEqual({
            kod: 'YETKISIZ',
            mesaj: 'Bu işlem için yetkiniz yok',
            alanlar: {},
          });
        }
      }
    },
  );

  it('kimliksiz istek biçim hatalı olsa da önce 401 alır (kimlik doğrulamadan ve varlık sorgusundan önce)', async () => {
    const yanit = await request(app).post('/api/v1/yetkinlikler').send({ ad: 1 }).expect(401);
    expect(hataGovdesi(yanit).hata.kod).toBe('KIMLIK_DOGRULANMADI');
    await request(app).get('/api/v1/stajlar/abc').expect(401);
  });

  it('rol dışı istek biçim hatalı olsa da 403 alır (rol denetimi doğrulamadan önce)', async () => {
    await oturumlu(app, oturumlar.ogrenci).post('/api/v1/yetkinlikler').send({ ad: 1 }).expect(403);
    await oturumlu(app, oturumlar.firma).get('/api/v1/ogrenciler?limit=abc').expect(403);
  });
});

describe('İK-32 bayraklı hesap: matrisin tamamı', () => {
  it('bayraklı koordinatör ben, çıkış, şifre değiştir ve HERKESE_ACIK dışındaki her uçta 403 SIFRE_DEGISTIRILMELI alır', async () => {
    await query(havuz, 'UPDATE kullanici SET sifre_degistirilmeli = TRUE WHERE kullanici_id = $1', [
      oturumlar.koordinator.kullaniciId,
    ]);
    const istemci = oturumlu(app, oturumlar.koordinator);

    for (const uc of UCLAR) {
      if (uc.kural === 'HERKESE_ACIK' || SIFRE_DEGISIMINDE_IZINLI.has(uc.sablon)) continue;
      const yanit = await istemci[uc.metot](somutYol(uc.sablon)).send(
        uc.metot === 'get' ? undefined : {},
      );
      expect(yanit.status, `${uc.metot} ${uc.sablon}`).toBe(403);
      expect(hataGovdesi(yanit).hata.kod).toBe('SIFRE_DEGISTIRILMELI');
    }
    await istemci.get('/api/v1/oturum/ben').expect(200);
    await istemci.post('/api/v1/oturum/cikis').expect(204);
  });
});
