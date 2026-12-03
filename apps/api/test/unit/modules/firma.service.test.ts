// Firma servisi birim testleri (sözleşme 8.2). Repository fonksiyonları mock'lanır: amaç,
// iş kuralının ÇAĞRI SIRASINI, transaction sınırını ve etkilenen sayılarının birleşimini
// doğrulamaktır. Gerçek SQL davranışı entegrasyon testlerinde (firma.api.test.ts) denetlenir.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import type { Aktor } from '../../../src/modules/oturum/aktor.js';
import * as repo from '../../../src/modules/firma/firma.repository.js';
import { createFirmaService } from '../../../src/modules/firma/firma.service.js';
import { MESAJ } from '../../../src/errors/messages.js';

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

// Transaction bağlantısını taklit eder: BEGIN/COMMIT/ROLLBACK sırası denetlenebilsin diye
// her sorgu kaydedilir. Havuz yalnızca connect() ile istemci verir.
function sahteHavuz(): {
  havuz: Pool;
  istemci: PoolClient;
  sorgu: Mock;
  connect: Mock;
} {
  const sorgu = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
  const istemci = { query: sorgu, release: vi.fn() };
  const connect = vi.fn().mockResolvedValue(istemci);
  return {
    havuz: { connect } as unknown as Pool,
    istemci: istemci as unknown as PoolClient,
    sorgu,
    connect,
  };
}

function firmaSatiri(aktif: boolean): repo.FirmaRow {
  return {
    firma_id: 1,
    kullanici_id: 7,
    ad: 'Örnek Yazılım A.Ş.',
    sehir: 'Ankara',
    web_sitesi: null,
    aciklama: null,
    sektor_id: 3,
    sektor_ad: 'Yazılım',
    aktif_mi: aktif,
  };
}

function pgHata(kod: string, kisit: string): Error {
  return Object.assign(new Error('ham'), { code: kod, severity: 'ERROR', constraint: kisit });
}

const KOORDINATOR: Aktor = {
  kullanici_id: 1,
  rol: 'koordinator',
  ogrenci_id: null,
  firma_id: null,
  koordinator_id: 1,
  sifre_degistirilmeli: false,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('FirmaServisi.pasiflestir (sözleşme 4.1.6, AK-04)', () => {
  it('etkilenen sayıları pozisyon kapatma ve başvuru reddi sonuçlarından birleştirir', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 1, kullanici_id: 7, aktif_mi: true });
    vi.mocked(repo.pasiflestirPozisyonlar).mockResolvedValue([10, 11]);
    vi.mocked(repo.reddetBeklemedeBasvurular).mockResolvedValue(5);
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(false));

    const sonuc = await createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).pasiflestir(
      KOORDINATOR,
      1,
    );

    expect(sonuc.etkilenen).toEqual({ pozisyon_pasiflesen: 2, basvuru_reddedilen: 5 });
    expect(sonuc.firma.aktif_mi).toBe(false);
  });

  it('çağrı sırası: hesap pasifleştirilir, sonra pozisyonlar, sonra başvurular', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 1, kullanici_id: 7, aktif_mi: true });
    vi.mocked(repo.pasiflestirPozisyonlar).mockResolvedValue([]);
    vi.mocked(repo.reddetBeklemedeBasvurular).mockResolvedValue(0);
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(false));

    await createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).pasiflestir(KOORDINATOR, 1);

    const kilit = vi.mocked(repo.lockFirma).mock.invocationCallOrder[0] ?? Infinity;
    const hesap = vi.mocked(repo.setKullaniciAktif).mock.invocationCallOrder[0] ?? Infinity;
    const pozisyon = vi.mocked(repo.pasiflestirPozisyonlar).mock.invocationCallOrder[0] ?? Infinity;
    const basvuru =
      vi.mocked(repo.reddetBeklemedeBasvurular).mock.invocationCallOrder[0] ?? Infinity;
    expect(kilit).toBeLessThan(hesap);
    expect(hesap).toBeLessThan(pozisyon);
    expect(pozisyon).toBeLessThan(basvuru);
  });

  it('hesabı kapatır: setKullaniciAktif kullanici_id ve false ile çağrılır', async () => {
    const { havuz, istemci } = sahteHavuz();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 1, kullanici_id: 7, aktif_mi: true });
    vi.mocked(repo.pasiflestirPozisyonlar).mockResolvedValue([]);
    vi.mocked(repo.reddetBeklemedeBasvurular).mockResolvedValue(0);
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(false));

    await createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).pasiflestir(KOORDINATOR, 1);

    expect(repo.setKullaniciAktif).toHaveBeenCalledWith(istemci, 7, false);
  });

  it('tüm adımlar aynı transaction istemcisini kullanır (havuz değil)', async () => {
    const { havuz, istemci } = sahteHavuz();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 1, kullanici_id: 7, aktif_mi: true });
    vi.mocked(repo.pasiflestirPozisyonlar).mockResolvedValue([]);
    vi.mocked(repo.reddetBeklemedeBasvurular).mockResolvedValue(0);
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(false));

    await createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).pasiflestir(KOORDINATOR, 1);

    expect(vi.mocked(repo.reddetBeklemedeBasvurular).mock.calls[0]?.[0]).toBe(istemci);
    expect(vi.mocked(repo.lockFirma).mock.calls[0]?.[0]).toBe(istemci);
  });

  it('idempotent: hesap zaten pasifse hiçbir yazma yapılmaz ve etkilenen sayılar 0 olur', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 1, kullanici_id: 7, aktif_mi: false });
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(false));

    const sonuc = await createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).pasiflestir(
      KOORDINATOR,
      1,
    );

    expect(sonuc.etkilenen).toEqual({ pozisyon_pasiflesen: 0, basvuru_reddedilen: 0 });
    expect(repo.setKullaniciAktif).not.toHaveBeenCalled();
    expect(repo.pasiflestirPozisyonlar).not.toHaveBeenCalled();
    expect(repo.reddetBeklemedeBasvurular).not.toHaveBeenCalled();
  });

  it('firma yoksa 404 KAYIT_BULUNAMADI döner ve hiçbir yazma yapılmaz', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockFirma).mockResolvedValue(null);

    await expect(
      createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).pasiflestir(KOORDINATOR, 99),
    ).rejects.toMatchObject({
      httpDurum: 404,
      kod: 'KAYIT_BULUNAMADI',
      message: MESAJ.firma.bulunamadi,
    });
    expect(repo.setKullaniciAktif).not.toHaveBeenCalled();
  });

  it('adımlardan biri hata verirse transaction geri alınır ve hata yukarı taşınır', async () => {
    const { havuz, sorgu } = sahteHavuz();
    vi.mocked(repo.lockFirma).mockResolvedValue({ firma_id: 1, kullanici_id: 7, aktif_mi: true });
    vi.mocked(repo.pasiflestirPozisyonlar).mockResolvedValue([10]);
    vi.mocked(repo.reddetBeklemedeBasvurular).mockRejectedValue(new Error('beklenmeyen'));

    await expect(
      createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).pasiflestir(KOORDINATOR, 1),
    ).rejects.toThrow('beklenmeyen');
    const sorgular = sorgu.mock.calls.map((c: unknown[]) => c[0]);
    expect(sorgular).toContain('ROLLBACK');
    expect(sorgular).not.toContain('COMMIT');
  });
});

describe('FirmaServisi.aktiflestir (sözleşme 4.1.7, AK-05, İK-49)', () => {
  it('tek UPDATE ile hesabı aktif yapar; önceden okuma ve pozisyon fonksiyonları çağrılmaz', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.aktiflestirFirma).mockResolvedValue('degisti');
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(true));

    const firma = await createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).aktiflestir(
      KOORDINATOR,
      1,
    );

    expect(firma.aktif_mi).toBe(true);
    expect(repo.aktiflestirFirma).toHaveBeenCalledExactlyOnceWith(havuz, 1);
    // Yanıt için tek okuma var (UPDATE sonrası); UPDATE öncesi SELECT yapılmaz.
    expect(repo.findFirmaById).toHaveBeenCalledTimes(1);
    expect(repo.setKullaniciAktif).not.toHaveBeenCalled();
    expect(repo.pasiflestirPozisyonlar).not.toHaveBeenCalled();
    expect(repo.reddetBeklemedeBasvurular).not.toHaveBeenCalled();
  });

  it('firma yoksa (UPDATE satır döndürmez) 404 KAYIT_BULUNAMADI döner', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.aktiflestirFirma).mockResolvedValue('yok');

    await expect(
      createFirmaService({ pool: havuz, bcryptTurSayisi: 10 }).aktiflestir(KOORDINATOR, 1),
    ).rejects.toMatchObject({ httpDurum: 404, kod: 'KAYIT_BULUNAMADI' });
    expect(repo.findFirmaById).not.toHaveBeenCalled();
  });
});

describe('FirmaServisi.kaydet (sözleşme 4.1.3, AK-02, AK-03)', () => {
  const girdi = {
    kullanici_adi: 'ornek.kullanici',
    eposta: 'kullanici@ornek.example',
    sifre: 'GucluSifre1',
    ad: 'Örnek Yazılım A.Ş.',
  };

  it("parola hash'i transaction açılmadan önce hesaplanır (bağlantı bcrypt süresince tutulmaz)", async () => {
    const { havuz, connect } = sahteHavuz();
    const hashle = vi.fn().mockResolvedValue('$2b$10$hash');
    vi.mocked(repo.insertKullanici).mockResolvedValue({ kullanici_id: 7 });
    vi.mocked(repo.insertFirma).mockResolvedValue({ firma_id: 1 });
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(true));

    await createFirmaService({ pool: havuz, bcryptTurSayisi: 10, hashle }).kaydet(girdi);

    const hashSirasi = hashle.mock.invocationCallOrder[0] ?? Infinity;
    const baglantiSirasi = connect.mock.invocationCallOrder[0] ?? 0;
    expect(hashSirasi).toBeLessThan(baglantiSirasi);
    expect(hashle).toHaveBeenCalledWith('GucluSifre1', 10);
  });

  it('kullanıcı ve firma aynı transaction istemcisiyle oluşur; sektor_id verilmez (NULL)', async () => {
    const { havuz, istemci } = sahteHavuz();
    vi.mocked(repo.insertKullanici).mockResolvedValue({ kullanici_id: 7 });
    vi.mocked(repo.insertFirma).mockResolvedValue({ firma_id: 1 });
    vi.mocked(repo.findFirmaById).mockResolvedValue(firmaSatiri(true));

    await createFirmaService({
      pool: havuz,
      bcryptTurSayisi: 10,
      hashle: vi.fn().mockResolvedValue('h'),
    }).kaydet(girdi);

    expect(repo.insertKullanici).toHaveBeenCalledWith(istemci, {
      kullanici_adi: 'ornek.kullanici',
      eposta: 'kullanici@ornek.example',
      sifre_hash: 'h',
    });
    const firmaParametreleri = vi.mocked(repo.insertFirma).mock.calls[0]?.[1];
    expect(firmaParametreleri).toEqual({
      kullanici_id: 7,
      ad: 'Örnek Yazılım A.Ş.',
      sehir: null,
      web_sitesi: null,
      aciklama: null,
    });
    expect(firmaParametreleri).not.toHaveProperty('sektor_id');
  });

  it('firma insert başarısızsa COMMIT yapılmaz, ROLLBACK yapılır (kullanıcı satırı kalmaz)', async () => {
    const { havuz, sorgu } = sahteHavuz();
    vi.mocked(repo.insertKullanici).mockResolvedValue({ kullanici_id: 7 });
    vi.mocked(repo.insertFirma).mockRejectedValue(pgHata('23505', 'uq_firma_ad'));

    await expect(
      createFirmaService({
        pool: havuz,
        bcryptTurSayisi: 10,
        hashle: vi.fn().mockResolvedValue('h'),
      }).kaydet(girdi),
    ).rejects.toMatchObject({
      httpDurum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alanlar: { ad: MESAJ.firma.firmaAdiVar },
    });

    const sorgular = sorgu.mock.calls.map((c: unknown[]) => c[0]);
    expect(sorgular).toContain('ROLLBACK');
    expect(sorgular).not.toContain('COMMIT');
  });

  it("yanıt DTO'su ham satırdaki gizli alanları (sifre_hash, kullanici_adi, eposta) taşımaz", async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.insertKullanici).mockResolvedValue({ kullanici_id: 7 });
    vi.mocked(repo.insertFirma).mockResolvedValue({ firma_id: 1 });
    const ham = {
      ...firmaSatiri(true),
      sifre_hash: '$2b$10$gizli',
      kullanici_adi: 'ornek.kullanici',
      eposta: 'kullanici@ornek.example',
    };
    vi.mocked(repo.findFirmaById).mockResolvedValue(ham);

    const firma = await createFirmaService({
      pool: havuz,
      bcryptTurSayisi: 10,
      hashle: vi.fn().mockResolvedValue('h'),
    }).kaydet(girdi);

    expect(Object.keys(firma)).not.toEqual(
      expect.arrayContaining(['sifre_hash', 'kullanici_adi', 'eposta']),
    );
    expect(firma).not.toHaveProperty('sifre_hash');
  });
});
