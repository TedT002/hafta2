// Rapor servisi birim testleri (API belgesi 8.2). Repository mock'lanır; amaç karar mantığını
// (bilgi tablosu, ozet) ve çağrı sırasını (sayı 0 iken ana sorgu çalışmaz) doğrulamaktır.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import type { Aktor } from '../../../src/modules/oturum/aktor.js';
import * as repo from '../../../src/modules/rapor/rapor.repository.js';
import * as ogrenciRepo from '../../../src/modules/ogrenci/ogrenci.repository.js';
import {
  bilgiBelirle,
  createRaporService,
  ozetHesapla,
} from '../../../src/modules/rapor/rapor.service.js';
import { AppError } from '../../../src/errors/app-error.js';
import { MESAJ } from '../../../src/errors/messages.js';

vi.mock('../../../src/modules/rapor/rapor.repository.js', () => ({
  enCokTalepEdilenYetkinlikler: vi.fn(),
  findSektorById: vi.fn(),
  ogrenciSektorKarsilastirma: vi.fn(),
  sektorAktifPozisyonSayisi: vi.fn(),
  sektorBeklentisi: vi.fn(),
  tutarliOkumaBaslat: vi.fn(),
}));
vi.mock('../../../src/modules/ogrenci/ogrenci.repository.js', () => ({
  findOgrenciOzetById: vi.fn(),
}));

const SEKTOR = { sektor_id: 1, ad: 'Yazılım' };
const KOORDINATOR: Aktor = {
  kullanici_id: 1,
  rol: 'koordinator',
  ogrenci_id: null,
  firma_id: null,
  koordinator_id: 1,
  sifre_degistirilmeli: false,
};

const OGRENCI = {
  ogrenci_id: 7,
  ogrenci_no: '20240007',
  ad: 'Ece',
  soyad: 'Yalçınkaya',
  bolum: 'Bilgisayar Mühendisliği',
  sinif: 3,
  aktif_mi: true,
};

function sahteHavuz(): { havuz: Pool; sorgular: string[] } {
  const sorgular: string[] = [];
  const istemci = {
    query: vi.fn((metin: string) => {
      sorgular.push(metin);
      return Promise.resolve({ rows: [], rowCount: 0 });
    }),
    release: vi.fn(),
  };
  return { havuz: { connect: vi.fn().mockResolvedValue(istemci) } as unknown as Pool, sorgular };
}

const satir = (sonuc: repo.KarsilastirmaSonucu): repo.KarsilastirmaRow => ({
  yetkinlik_id: 1,
  yetkinlik: 'X',
  pozisyon_orani: 50,
  beklenen_seviye: 'Orta',
  ogrenci_seviyesi: null,
  onay_duzeyi: null,
  sonuc,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe('bilgiBelirle (sözleşme 2.5 karar tablosu)', () => {
  it('sayı 0 ve sektör seçili → AKTIF_POZISYON_YOK sektör mesajı', () => {
    expect(
      bilgiBelirle({
        aktifPozisyonSayisi: 0,
        satirSayisi: 0,
        bosNedeni: 'esik',
        sektorSecili: true,
      }),
    ).toEqual({ kod: 'AKTIF_POZISYON_YOK', mesaj: MESAJ.rapor.aktifPozisyonYokSektor });
  });

  it('sayı 0 ve sektör seçili değil → AKTIF_POZISYON_YOK genel mesaj', () => {
    expect(
      bilgiBelirle({
        aktifPozisyonSayisi: 0,
        satirSayisi: 0,
        bosNedeni: 'beklenti',
        sektorSecili: false,
      }),
    ).toEqual({ kod: 'AKTIF_POZISYON_YOK', mesaj: MESAJ.rapor.aktifPozisyonYokGenel });
  });

  it('sayı > 0 ve sonuç boş → neden rapor türüne göre', () => {
    expect(
      bilgiBelirle({
        aktifPozisyonSayisi: 4,
        satirSayisi: 0,
        bosNedeni: 'esik',
        sektorSecili: true,
      })?.kod,
    ).toBe('ESIK_GECEN_YETKINLIK_YOK');
    expect(
      bilgiBelirle({
        aktifPozisyonSayisi: 4,
        satirSayisi: 0,
        bosNedeni: 'beklenti',
        sektorSecili: false,
      })?.kod,
    ).toBe('YETKINLIK_BEKLENTISI_YOK');
  });

  it('sonuç doluysa null', () => {
    expect(
      bilgiBelirle({
        aktifPozisyonSayisi: 4,
        satirSayisi: 2,
        bosNedeni: 'esik',
        sektorSecili: true,
      }),
    ).toBeNull();
  });
});

describe('ozetHesapla', () => {
  it('boş liste sıfırlar', () => {
    expect(ozetHesapla([])).toEqual({ toplam: 0, karsilanan: 0, seviye_yetersiz: 0, eksik: 0 });
  });

  it('sonuç türlerini sayar; toplam satır sayısıdır', () => {
    const ozet = ozetHesapla([
      satir('Karşılanıyor'),
      satir('Karşılanıyor'),
      satir('Seviye yetersiz'),
      satir('Eksik'),
      satir('Eksik'),
      satir('Eksik'),
    ]);
    expect(ozet).toEqual({ toplam: 6, karsilanan: 2, seviye_yetersiz: 1, eksik: 3 });
  });

  it('bilinmeyen sonuç değeri sessizce Eksik sayılmaz, açık hata verir', () => {
    // Analist SQL'i yeni/yanlış bir metin üretirse sorun görünür olmalı.
    const bilinmeyen = { sonuc: 'Kısmen' } as unknown as Parameters<typeof ozetHesapla>[0][number];
    expect(() => ozetHesapla([satir('Eksik'), bilinmeyen])).toThrow(
      /Bilinmeyen karşılaştırma sonucu: "Kısmen"/,
    );
  });
});

describe('createRaporService', () => {
  it('beklenti: sayı 0 iken beklenti sorgusu ÇAĞRILMAZ', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.findSektorById).mockResolvedValue(SEKTOR);
    vi.mocked(repo.sektorAktifPozisyonSayisi).mockResolvedValue(0);

    const sonuc = await createRaporService(havuz).sektorBeklentisi(1);

    expect(repo.sektorBeklentisi).not.toHaveBeenCalled();
    expect(sonuc.bilgi?.kod).toBe('AKTIF_POZISYON_YOK');
    expect(sonuc.veri).toEqual([]);
  });

  it('karşılaştırma: sayı 0 iken ana sorgu ÇAĞRILMAZ, ozet sıfırdır', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(ogrenciRepo.findOgrenciOzetById).mockResolvedValue(OGRENCI);
    vi.mocked(repo.findSektorById).mockResolvedValue(SEKTOR);
    vi.mocked(repo.sektorAktifPozisyonSayisi).mockResolvedValue(0);

    const sonuc = await createRaporService(havuz).karsilastirma(KOORDINATOR, 7, 1);

    expect(repo.ogrenciSektorKarsilastirma).not.toHaveBeenCalled();
    expect(sonuc.ozet.toplam).toBe(0);
    expect(sonuc.bilgi?.kod).toBe('AKTIF_POZISYON_YOK');
  });

  it('karşılaştırma: sayı > 0 ve boş sonuç → ESIK_GECEN_YETKINLIK_YOK', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(ogrenciRepo.findOgrenciOzetById).mockResolvedValue(OGRENCI);
    vi.mocked(repo.findSektorById).mockResolvedValue(SEKTOR);
    vi.mocked(repo.sektorAktifPozisyonSayisi).mockResolvedValue(3);
    vi.mocked(repo.ogrenciSektorKarsilastirma).mockResolvedValue([]);

    const sonuc = await createRaporService(havuz).karsilastirma(KOORDINATOR, 7, 1);

    expect(sonuc.bilgi?.kod).toBe('ESIK_GECEN_YETKINLIK_YOK');
    expect(sonuc.esik_yuzde).toBe(30);
  });

  it('karşılaştırma: ozet satırlardan hesaplanır, bilgi null', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(ogrenciRepo.findOgrenciOzetById).mockResolvedValue(OGRENCI);
    vi.mocked(repo.findSektorById).mockResolvedValue(SEKTOR);
    vi.mocked(repo.sektorAktifPozisyonSayisi).mockResolvedValue(10);
    vi.mocked(repo.ogrenciSektorKarsilastirma).mockResolvedValue([
      satir('Karşılanıyor'),
      satir('Eksik'),
    ]);

    const sonuc = await createRaporService(havuz).karsilastirma(KOORDINATOR, 7, 1);

    expect(sonuc.ozet).toEqual({ toplam: 2, karsilanan: 1, seviye_yetersiz: 0, eksik: 1 });
    expect(sonuc.bilgi).toBeNull();
  });

  it('karşılaştırma: öğrenci yoksa sektör sorgulanmaz (öğrenci önceliği) ve 404 atar', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(ogrenciRepo.findOgrenciOzetById).mockResolvedValue(null);

    await expect(createRaporService(havuz).karsilastirma(KOORDINATOR, 7, 1)).rejects.toMatchObject({
      httpDurum: 404,
      message: MESAJ.ogrenci.bulunamadi,
    });
    expect(repo.findSektorById).not.toHaveBeenCalled();
  });

  it('karşılaştırma: SMALLINT dışı sektör kimliği veri tabanına gönderilmeden 404 olur', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(ogrenciRepo.findOgrenciOzetById).mockResolvedValue(OGRENCI);

    await expect(
      createRaporService(havuz).karsilastirma(KOORDINATOR, 7, 40000),
    ).rejects.toMatchObject({
      httpDurum: 404,
      message: MESAJ.sektor.bulunamadi,
    });
    expect(repo.findSektorById).not.toHaveBeenCalled();
  });

  it('talep raporu: sektör yoksa 422 sektor_id; sayı 0 iken ana sorgu çağrılmaz', async () => {
    const { havuz } = sahteHavuz();
    vi.mocked(repo.findSektorById).mockResolvedValue(null);
    const hata: unknown = await createRaporService(havuz)
      .talepRaporu({ sektor_id: 5 })
      .catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(AppError);
    expect(hata).toMatchObject({
      httpDurum: 422,
      alanlar: { sektor_id: MESAJ.firma.sektorBulunamadi },
    });

    vi.mocked(repo.sektorAktifPozisyonSayisi).mockResolvedValue(0);
    const sonuc = await createRaporService(havuz).talepRaporu({});
    expect(repo.enCokTalepEdilenYetkinlikler).not.toHaveBeenCalled();
    expect(sonuc.kapsam).toEqual({ sektor: null, aktif_pozisyon_sayisi: 0 });
    expect(sonuc.bilgi?.mesaj).toBe(MESAJ.rapor.aktifPozisyonYokGenel);
  });

  it('transaction: BEGIN → tutarlı okuma → COMMIT; hata olursa ROLLBACK', async () => {
    const { havuz, sorgular } = sahteHavuz();
    vi.mocked(repo.findSektorById).mockResolvedValue(SEKTOR);
    vi.mocked(repo.sektorAktifPozisyonSayisi).mockResolvedValue(0);
    await createRaporService(havuz).sektorBeklentisi(1);
    expect(sorgular).toEqual(['BEGIN', 'COMMIT']);
    expect(repo.tutarliOkumaBaslat).toHaveBeenCalledTimes(1);

    sorgular.length = 0;
    vi.mocked(repo.findSektorById).mockResolvedValue(null);
    await expect(createRaporService(havuz).sektorBeklentisi(1)).rejects.toBeInstanceOf(AppError);
    expect(sorgular).toEqual(['BEGIN', 'ROLLBACK']);
  });
});
