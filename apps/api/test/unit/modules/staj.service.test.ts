// Staj servisi birim testleri (sözleşme 8.2). Durum geçiş tablosunun tüm kombinasyonları,
// tamamlandi için bitiş zorunluluğu, bitis < baslangic ve sonlanmış staj kuralları.
// Repository mock'lanır; SQL ve trigger davranışı entegrasyon testlerinde denetlenir.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import type { Aktor } from '../../../src/modules/oturum/aktor.js';
import * as repo from '../../../src/modules/staj/staj.repository.js';
import { createStajService } from '../../../src/modules/staj/staj.service.js';
import { MESAJ } from '../../../src/errors/messages.js';

vi.mock('../../../src/modules/staj/staj.repository.js', () => ({
  findStajDetay: vi.fn(),
  insertStaj: vi.fn(),
  kabulEtBasvuru: vi.fn(),
  listStajlar: vi.fn(),
  lockBasvuru: vi.fn(),
  lockStaj: vi.fn(),
  updateStaj: vi.fn(),
}));

function aktorOlustur(rol: Aktor['rol']): Aktor {
  return {
    kullanici_id: 1,
    rol,
    ogrenci_id: null,
    firma_id: rol === 'firma' ? 1 : null,
    koordinator_id: rol === 'koordinator' ? 1 : null,
    sifre_degistirilmeli: false,
  };
}
const FIRMA = aktorOlustur('firma');
const KOORDINATOR = aktorOlustur('koordinator');

type Durum = repo.StajDurum;
const DURUMLAR: readonly Durum[] = ['planlandi', 'devam_ediyor', 'tamamlandi', 'iptal'];

// Sözleşme 4.3.4 geçiş tablosu, burada bağımsız olarak yeniden yazılır (implementasyon kopyalanmaz).
const BEKLENEN_GECISLER: Readonly<Record<Durum, readonly Durum[]>> = {
  planlandi: ['devam_ediyor', 'iptal'],
  devam_ediyor: ['tamamlandi', 'iptal'],
  tamamlandi: [],
  iptal: [],
};

function sahteHavuz(): { havuz: Pool; istemci: PoolClient; sorgu: Mock; connect: Mock } {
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

function stajKilidi(durum: Durum, bitis: string | null = '2027-06-30'): repo.StajKilitRow {
  return {
    staj_id: 1,
    basvuru_id: 9,
    baslangic_tarihi: '2027-02-01',
    bitis_tarihi: bitis,
    durum,
    firma_id: 1,
  };
}

function stajDetayi(durum: Durum = 'planlandi'): repo.StajDetayRow {
  return {
    staj_id: 1,
    durum,
    baslangic_tarihi: '2027-02-01',
    bitis_tarihi: null,
    basvuru_id: 9,
    karar_tarihi: '2026-11-28T07:15:00.000Z',
    ogrenci_id: 4,
    ogrenci_ad: 'Elif',
    ogrenci_soyad: 'Yılmaz',
    ogrenci_no: '2021001',
    pozisyon_id: 2,
    pozisyon_baslik: 'Backend Stajyeri',
    firma_id: 1,
    firma_ad: 'Örnek Yazılım A.Ş.',
  };
}

function pgHata(kod: string, kisit: string, mesaj = 'ham'): Error {
  return Object.assign(new Error(mesaj), { code: kod, severity: 'ERROR', constraint: kisit });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.findStajDetay).mockResolvedValue(stajDetayi());
});

describe('StajServisi.guncelle: durum geçiş tablosu (sözleşme 4.3.4, AK-11, AK-12)', () => {
  // Her geçiş için bitiş tarihi dolu tutulur; böylece yalnızca geçiş kuralı sınanır.
  describe.each(DURUMLAR)('mevcut durum: %s', (eski) => {
    it.each(DURUMLAR)('yeni durum: %s', async (yeni) => {
      const { havuz } = sahteHavuz();
      vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi(eski));
      const servis = createStajService(havuz);

      const islem = servis.guncelle(FIRMA, 1, { durum: yeni });

      if (eski === 'tamamlandi' || eski === 'iptal') {
        await expect(islem).rejects.toMatchObject({
          httpDurum: 409,
          kod: 'DURUM_CAKISMASI',
          message: MESAJ.staj.sonlanmis,
        });
        expect(repo.updateStaj).not.toHaveBeenCalled();
      } else if (eski === yeni || BEKLENEN_GECISLER[eski].includes(yeni)) {
        await expect(islem).resolves.toBeDefined();
        expect(repo.updateStaj).toHaveBeenCalledTimes(1);
      } else {
        await expect(islem).rejects.toMatchObject({
          httpDurum: 409,
          kod: 'DURUM_CAKISMASI',
          message: `Geçersiz durum geçişi: ${eski} → ${yeni}.`,
        });
        expect(repo.updateStaj).not.toHaveBeenCalled();
      }
    });
  });
});

describe('StajServisi.guncelle: tarih kuralları (AK-11, AC-18.2, AC-18.3)', () => {
  it('tamamlandi geçişinde bitiş tarihi yoksa 422 bitis_tarihi ile reddedilir', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('devam_ediyor', null));

    await expect(
      createStajService(havuz).guncelle(FIRMA, 1, { durum: 'tamamlandi' }),
    ).rejects.toMatchObject({
      httpDurum: 422,
      kod: 'DOGRULAMA_HATASI',
      alanlar: { bitis_tarihi: MESAJ.alan.tamamlananBitisZorunlu },
    });
    expect(repo.updateStaj).not.toHaveBeenCalled();
  });

  it('bitis_tarihi null gönderilip durum tamamlandi ise yine 422 döner', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('devam_ediyor'));

    await expect(
      createStajService(havuz).guncelle(FIRMA, 1, { durum: 'tamamlandi', bitis_tarihi: null }),
    ).rejects.toMatchObject({
      httpDurum: 422,
      alanlar: { bitis_tarihi: MESAJ.alan.tamamlananBitisZorunlu },
    });
  });

  it('tamamlandi için geçiş tablosu önce kontrol edilir: planlandi → tamamlandi 422 değil 409 döner', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('planlandi', null));

    await expect(
      createStajService(havuz).guncelle(FIRMA, 1, { durum: 'tamamlandi' }),
    ).rejects.toMatchObject({
      httpDurum: 409,
      kod: 'DURUM_CAKISMASI',
    });
  });

  it('bitis_tarihi başlangıçtan önce ise 422 bitis_tarihi ile reddedilir (AC-18.3)', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('planlandi'));

    await expect(
      createStajService(havuz).guncelle(FIRMA, 1, { bitis_tarihi: '2027-01-15' }),
    ).rejects.toMatchObject({
      httpDurum: 422,
      alanlar: { bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce },
    });
    expect(repo.updateStaj).not.toHaveBeenCalled();
  });

  it('yalnızca başlangıç değiştirilirse mevcut bitiş birleştirilmiş değerle karşılaştırılır', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('planlandi', '2027-03-01'));

    await expect(
      createStajService(havuz).guncelle(FIRMA, 1, { baslangic_tarihi: '2027-04-01' }),
    ).rejects.toMatchObject({
      httpDurum: 422,
      alanlar: { bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce },
    });
  });

  it('bitis_tarihi null ile temizlenebilir (planlandi durumunda geçerli)', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('planlandi'));

    await createStajService(havuz).guncelle(FIRMA, 1, { bitis_tarihi: null });

    expect(repo.updateStaj).toHaveBeenCalledWith(expect.anything(), 1, { bitis_tarihi: null });
  });

  it('gönderilmeyen alanlar mevcut değerden alınır; yalnızca gönderilen alan güncellenir', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('devam_ediyor', '2027-06-30'));

    await createStajService(havuz).guncelle(FIRMA, 1, { durum: 'tamamlandi' });

    expect(repo.updateStaj).toHaveBeenCalledWith(expect.anything(), 1, { durum: 'tamamlandi' });
  });
});

describe('StajServisi.guncelle: kilit ve bulunamama', () => {
  it('staj yoksa 404 KAYIT_BULUNAMADI döner', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(null);

    await expect(
      createStajService(havuz).guncelle(FIRMA, 999, { durum: 'iptal' }),
    ).rejects.toMatchObject({
      httpDurum: 404,
      kod: 'KAYIT_BULUNAMADI',
      message: MESAJ.staj.bulunamadi,
    });
  });

  it('güncelleme transaction içinde yapılır: FOR UPDATE kilidi alınır ve COMMIT çağrılır', async () => {
    const { havuz, istemci, sorgu } = sahteHavuz();
    vi.mocked(repo.lockStaj).mockResolvedValue(stajKilidi('planlandi'));

    await createStajService(havuz).guncelle(FIRMA, 1, { durum: 'iptal' });

    expect(repo.lockStaj).toHaveBeenCalledWith(istemci, 1);
    const sorgular = sorgu.mock.calls.map((c: unknown[]) => c[0]);
    expect(sorgular).toContain('COMMIT');
  });
});

describe('StajServisi.kabulEt (sözleşme 4.3.3, AK-10)', () => {
  const girdi = {
    basvuru_id: 9,
    baslangic_tarihi: '2027-02-01',
    bitis_tarihi: null,
    karar_aciklama: 'Onaylandı',
  };

  it('başvuruyu kabul eder ve staj planlandi olarak ekler; kabul staj eklemeden önce yapılır', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockBasvuru).mockResolvedValue({
      basvuru_id: 9,
      durum: 'beklemede',
      firma_id: 1,
    });
    vi.mocked(repo.insertStaj).mockResolvedValue({ staj_id: 1 });

    const dto = await createStajService(havuz).kabulEt(FIRMA, girdi);

    const kabul = vi.mocked(repo.kabulEtBasvuru).mock.invocationCallOrder[0] ?? Infinity;
    const ekleme = vi.mocked(repo.insertStaj).mock.invocationCallOrder[0] ?? 0;
    expect(kabul).toBeLessThan(ekleme);
    expect(repo.insertStaj).toHaveBeenCalledWith(expect.anything(), {
      basvuru_id: 9,
      baslangic_tarihi: '2027-02-01',
      bitis_tarihi: null,
    });
    expect(dto.staj_id).toBe(1);
    expect(dto.durum).toBe('planlandi');
  });

  it('karar_aciklama verilmezse null olarak kabul edilir', async () => {
    const { havuz, istemci } = sahteHavuz();
    vi.mocked(repo.lockBasvuru).mockResolvedValue({
      basvuru_id: 9,
      durum: 'beklemede',
      firma_id: 1,
    });
    vi.mocked(repo.insertStaj).mockResolvedValue({ staj_id: 1 });

    await createStajService(havuz).kabulEt(FIRMA, {
      basvuru_id: 9,
      baslangic_tarihi: '2027-02-01',
    });

    expect(repo.kabulEtBasvuru).toHaveBeenCalledWith(istemci, 9, null);
  });

  it('başvuru yoksa 422 basvuru_id döner ve hiçbir yazma yapılmaz', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockBasvuru).mockResolvedValue(null);

    await expect(createStajService(havuz).kabulEt(FIRMA, girdi)).rejects.toMatchObject({
      httpDurum: 422,
      alanlar: { basvuru_id: MESAJ.staj.basvuruBulunamadi },
    });
    expect(repo.kabulEtBasvuru).not.toHaveBeenCalled();
    expect(repo.insertStaj).not.toHaveBeenCalled();
  });

  it.each(['kabul', 'ret', 'geri_cekildi'] as const)(
    'başvuru durumu "%s" ise 409 DURUM_CAKISMASI döner ve staj eklenmez',
    async (durum) => {
      const { havuz } = sahteHavuz();
      vi.mocked(repo.lockBasvuru).mockResolvedValue({ basvuru_id: 9, durum, firma_id: 1 });

      await expect(createStajService(havuz).kabulEt(FIRMA, girdi)).rejects.toMatchObject({
        httpDurum: 409,
        kod: 'DURUM_CAKISMASI',
        message: `Yalnızca beklemedeki başvuru kabul edilebilir (başvurunun durumu: ${durum}).`,
      });
      expect(repo.insertStaj).not.toHaveBeenCalled();
    },
  );

  it('staj eklemede uq_staj_basvuru çakışırsa 409 BENZERSIZ_CAKISMA (basvuru_id alanı) döner', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.lockBasvuru).mockResolvedValue({
      basvuru_id: 9,
      durum: 'beklemede',
      firma_id: 1,
    });
    vi.mocked(repo.insertStaj).mockRejectedValue(pgHata('23505', 'uq_staj_basvuru'));

    await expect(createStajService(havuz).kabulEt(FIRMA, girdi)).rejects.toMatchObject({
      httpDurum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alanlar: { basvuru_id: MESAJ.staj.basvuruZatenStajVar },
    });
  });

  // Uçtan uca karşılığı: test/integration/transaction.api.test.ts (gerçek trigger ile).
  it('COMMIT hatası (mock, gerçek trigger metniyle) İK-22 ise 422 IS_KURALI_IHLALI döner', async () => {
    const { havuz, sorgu } = sahteHavuz();
    vi.mocked(repo.lockBasvuru).mockResolvedValue({
      basvuru_id: 9,
      durum: 'beklemede',
      firma_id: 1,
    });
    vi.mocked(repo.insertStaj).mockResolvedValue({ staj_id: 1 });
    sorgu.mockImplementation((metin: unknown) =>
      metin === 'COMMIT'
        ? Promise.reject(
            pgHata(
              '23514',
              '',
              'İK-22: Kabul edilen başvurunun staj kaydı aynı işlemde oluşturulmalıdır (basvuru_id=9)',
            ),
          )
        : Promise.resolve({ rows: [], rowCount: 0 }),
    );

    await expect(createStajService(havuz).kabulEt(FIRMA, girdi)).rejects.toMatchObject({
      httpDurum: 422,
      kod: 'IS_KURALI_IHLALI',
      message: MESAJ.ik.IK22,
    });
  });
});

describe('StajServisi.listele ve getir (sözleşme 4.3.1, 4.3.2)', () => {
  it("liste yanıtı sayfalama zarfı ile döner ve staj DTO'su iç içe nesneler içerir", async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.listStajlar).mockResolvedValue({
      rows: [stajDetayi('devam_ediyor')],
      toplam: 1,
    });

    const sonuc = await createStajService(havuz).listele(KOORDINATOR, { limit: 20, offset: 0 });

    expect(sonuc.sayfalama).toEqual({ limit: 20, offset: 0, toplam: 1 });
    expect(sonuc.veri[0]).toEqual({
      staj_id: 1,
      durum: 'devam_ediyor',
      baslangic_tarihi: '2027-02-01',
      bitis_tarihi: null,
      basvuru: { basvuru_id: 9, karar_tarihi: '2026-11-28T07:15:00.000Z' },
      ogrenci: { ogrenci_id: 4, ad: 'Elif', soyad: 'Yılmaz', ogrenci_no: '2021001' },
      pozisyon: { pozisyon_id: 2, baslik: 'Backend Stajyeri' },
      firma: { firma_id: 1, ad: 'Örnek Yazılım A.Ş.' },
    });
  });

  it('getir: staj yoksa 404 "Staj bulunamadı" döner', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.findStajDetay).mockResolvedValue(null);

    await expect(createStajService(havuz).getir(KOORDINATOR, 5)).rejects.toMatchObject({
      httpDurum: 404,
      message: MESAJ.staj.bulunamadi,
    });
  });
});
