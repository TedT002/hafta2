// Denetim izi birim testleri: doğru olay + alanlar, kişisel verinin yokluğu, geri alınan
// işlemde kaydın atılmaması. Logger'a sahte hedef enjekte edilir; gerçek log çıktısı denetlenmez.
import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { denetimAktoru, denetimKaydi, denetimTamponuOlustur } from '../../../src/config/denetim.js';
import { withTransaction } from '../../../src/db/query.js';
import * as repo from '../../../src/modules/firma/firma.repository.js';
import { createFirmaService } from '../../../src/modules/firma/firma.service.js';
import type { Aktor } from '../../../src/modules/oturum/aktor.js';

vi.mock('../../../src/modules/firma/firma.repository.js', () => ({
  aktiflestirFirma: vi.fn(),
  findFirmaById: vi.fn(),
  insertKullanici: vi.fn(),
  insertFirma: vi.fn(),
  listFirmalar: vi.fn(),
  listSektorler: vi.fn(),
  lockFirma: vi.fn(),
  pasiflestirPozisyonlar: vi.fn(),
  reddetBeklemedeBasvurular: vi.fn(),
  setKullaniciAktif: vi.fn(),
  updateFirmaProfil: vi.fn(),
}));

function sahteLogger() {
  const info = vi.fn();
  return { info };
}

function sahteHavuz(): Pool {
  const istemci = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }), release: vi.fn() };
  return { connect: vi.fn().mockResolvedValue(istemci) } as unknown as Pool;
}

const KOORDINATOR: Aktor = {
  kullanici_id: 11,
  rol: 'koordinator',
  ogrenci_id: null,
  firma_id: null,
  koordinator_id: 2,
  sifre_degistirilmeli: false,
};

describe('denetimKaydi', () => {
  it('olay adı, aktör ve hedef kimliklerini yapısal alan olarak yazar', () => {
    const logger = sahteLogger();
    denetimKaydi(
      'firma.pasiflestirme',
      {
        aktor: denetimAktoru(KOORDINATOR),
        hedef: { firma_id: 3 },
        ayrinti: { basvuru_reddedilen: 2 },
      },
      logger,
    );
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info.mock.calls[0]?.[0]).toEqual({
      olay: 'firma.pasiflestirme',
      aktorKullaniciId: 11,
      aktorRol: 'koordinator',
      hedef: { firma_id: 3 },
      ayrinti: { basvuru_reddedilen: 2 },
      sonuc: 'basarili',
    });
  });

  it('aktörün yalnızca kimlik ve rolünü alır: oturumdaki diğer alanlar (ör. profil kimlikleri) sızmaz', () => {
    const logger = sahteLogger();
    denetimKaydi(
      'staj.olusturma',
      { aktor: denetimAktoru(KOORDINATOR), hedef: { staj_id: 1 } },
      logger,
    );
    const alanlar = JSON.stringify(logger.info.mock.calls[0]?.[0]);
    expect(alanlar).not.toContain('ogrenci_id');
    expect(alanlar).not.toContain('sifre_degistirilmeli');
  });

  it('kişisel veri alanı içermez (ad, eposta, kullanici_adi, ip)', () => {
    const logger = sahteLogger();
    denetimKaydi(
      'basvuru.kabul',
      { aktor: denetimAktoru(KOORDINATOR), hedef: { basvuru_id: 9 } },
      logger,
    );
    const anahtarlar = JSON.stringify(logger.info.mock.calls[0]?.[0]);
    for (const yasakli of ['"ad"', 'eposta', 'kullanici_adi', '"ip"', 'aciklama']) {
      expect(anahtarlar).not.toContain(yasakli);
    }
  });
});

describe('denetimTamponuOlustur', () => {
  it('yaz() çağrılmadan hiçbir şey yazılmaz; yaz() sonrası sırayla yazar ve tamponu boşaltır', () => {
    const logger = sahteLogger();
    const tampon = denetimTamponuOlustur(logger);
    tampon.ekle('basvuru.kabul', { aktor: denetimAktoru(KOORDINATOR), hedef: { basvuru_id: 1 } });
    tampon.ekle('staj.olusturma', { aktor: denetimAktoru(KOORDINATOR), hedef: { staj_id: 1 } });
    expect(logger.info).not.toHaveBeenCalled();
    tampon.yaz();
    expect(logger.info.mock.calls.map((c) => (c[0] as { olay: string }).olay)).toEqual([
      'basvuru.kabul',
      'staj.olusturma',
    ]);
    tampon.yaz();
    expect(logger.info).toHaveBeenCalledTimes(2);
  });

  it('sifirla() önceki deneme kayıtlarını atar (yeniden deneme çift kayıt üretmez)', () => {
    const logger = sahteLogger();
    const tampon = denetimTamponuOlustur(logger);
    tampon.ekle('basvuru.kabul', { aktor: denetimAktoru(KOORDINATOR), hedef: { basvuru_id: 1 } });
    tampon.sifirla();
    tampon.ekle('basvuru.kabul', { aktor: denetimAktoru(KOORDINATOR), hedef: { basvuru_id: 1 } });
    tampon.yaz();
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('transaction hata verip geri alınırsa kayıt atılmaz', async () => {
    const logger = sahteLogger();
    const tampon = denetimTamponuOlustur(logger);
    await expect(
      withTransaction(sahteHavuz(), (_client: PoolClient) => {
        tampon.sifirla();
        tampon.ekle('basvuru.kabul', {
          aktor: denetimAktoru(KOORDINATOR),
          hedef: { basvuru_id: 1 },
        });
        throw new Error('işlem başarısız');
      }).then(() => {
        tampon.yaz();
      }),
    ).rejects.toThrow('işlem başarısız');
    expect(logger.info).not.toHaveBeenCalled();
  });
});

describe('LOG_LEVEL bağımsızlığı', () => {
  it('kök logger seviyesi warn/error yapılsa da gerçek denetim alt logger info seviyesinde kalır', async () => {
    const { logger } = await import('../../../src/config/logger.js');
    const { denetimLogger } = await import('../../../src/config/denetim.js');
    const eskiSeviye = logger.level;
    try {
      for (const seviye of ['warn', 'error']) {
        logger.level = seviye;
        expect(logger.isLevelEnabled('info')).toBe(false);
        expect(denetimLogger.isLevelEnabled('info')).toBe(true);
      }
    } finally {
      logger.level = eskiSeviye;
    }
  });
});

describe('servis entegrasyonu (firma.pasiflestir)', () => {
  it('başarılı işlemde COMMIT sonrası firma.pasiflestirme kaydı yazar; PII içermez', async () => {
    const logger = sahteLogger();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 4, kullanici_id: 7, aktif_mi: true });
    vi.mocked(repo.pasiflestirPozisyonlar).mockResolvedValue([10, 11]);
    vi.mocked(repo.reddetBeklemedeBasvurular).mockResolvedValue(5);
    vi.mocked(repo.findFirmaById).mockResolvedValue({
      firma_id: 4,
      kullanici_id: 7,
      ad: 'Gizli Firma A.Ş.',
      sehir: null,
      web_sitesi: null,
      aciklama: null,
      sektor_id: 1,
      sektor_ad: 'Yazılım',
      aktif_mi: false,
    });
    await createFirmaService({
      pool: sahteHavuz(),
      bcryptTurSayisi: 10,
      denetimLogger: logger,
    }).pasiflestir(KOORDINATOR, 4);

    expect(logger.info).toHaveBeenCalledTimes(1);
    const kayit = logger.info.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(kayit).toMatchObject({
      olay: 'firma.pasiflestirme',
      aktorKullaniciId: 11,
      aktorRol: 'koordinator',
      hedef: { firma_id: 4 },
      ayrinti: { pozisyon_pasiflesen: 2, basvuru_reddedilen: 5 },
    });
    expect(JSON.stringify(kayit)).not.toContain('Gizli Firma');
  });

  it('transaction içinde hata olursa (geri alma) kayıt yazılmaz', async () => {
    const logger = sahteLogger();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 4, kullanici_id: 7, aktif_mi: true });
    vi.mocked(repo.pasiflestirPozisyonlar).mockResolvedValue([]);
    vi.mocked(repo.reddetBeklemedeBasvurular).mockRejectedValue(new Error('çöktü'));
    await expect(
      createFirmaService({
        pool: sahteHavuz(),
        bcryptTurSayisi: 10,
        denetimLogger: logger,
      }).pasiflestir(KOORDINATOR, 4),
    ).rejects.toThrow();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('zaten pasif firmada (idempotent tekrar) kayıt yazılmaz', async () => {
    const logger = sahteLogger();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 4, kullanici_id: 7, aktif_mi: false });
    vi.mocked(repo.findFirmaById).mockResolvedValue({
      firma_id: 4,
      kullanici_id: 7,
      ad: 'X',
      sehir: null,
      web_sitesi: null,
      aciklama: null,
      sektor_id: 1,
      sektor_ad: 'Y',
      aktif_mi: false,
    });
    await createFirmaService({
      pool: sahteHavuz(),
      bcryptTurSayisi: 10,
      denetimLogger: logger,
    }).pasiflestir(KOORDINATOR, 4);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('aktifleştirmede yalnızca gerçek durum değişikliği kaydedilir (zaten aktifse kayıt yok)', async () => {
    const satir = {
      firma_id: 4,
      kullanici_id: 7,
      ad: 'X',
      sehir: null,
      web_sitesi: null,
      aciklama: null,
      sektor_id: 1,
      sektor_ad: 'Y',
      aktif_mi: true,
    };
    vi.mocked(repo.findFirmaById).mockResolvedValue(satir);
    const kayitsiz = sahteLogger();
    vi.mocked(repo.aktiflestirFirma).mockResolvedValue('ayni');
    await createFirmaService({
      pool: sahteHavuz(),
      bcryptTurSayisi: 10,
      denetimLogger: kayitsiz,
    }).aktiflestir(KOORDINATOR, 4);
    expect(kayitsiz.info).not.toHaveBeenCalled();

    const kayitli = sahteLogger();
    vi.mocked(repo.aktiflestirFirma).mockResolvedValue('degisti');
    await createFirmaService({
      pool: sahteHavuz(),
      bcryptTurSayisi: 10,
      denetimLogger: kayitli,
    }).aktiflestir(KOORDINATOR, 4);
    expect(kayitli.info.mock.calls[0]?.[0]).toMatchObject({
      olay: 'firma.aktiflestirme',
      hedef: { firma_id: 4 },
    });
  });
});
