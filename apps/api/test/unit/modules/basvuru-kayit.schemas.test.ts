// Başvuru ve öğrenci kaydı şemaları (docs/api/basvuru-ve-kayit-api.md): geçerli örnek, zorunlu eksik,
// sınır değerleri, bilinmeyen alan ve firma kaydıyla BİREBİR aynı parola/kullanıcı adı kuralları.
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import {
  basvuruGeriCekSemasi,
  basvuruListeSorgusu,
  basvuruOlusturSemasi,
  basvuruReddetSemasi,
} from '../../../src/modules/basvuru/basvuru.schemas.js';
import { ogrenciKayitSemasi } from '../../../src/modules/ogrenci/ogrenci-kayit.schemas.js';
import { firmaKayitSemasi } from '../../../src/modules/firma/firma.schemas.js';
import { zodHatasiniAlanlaraCevir } from '../../../src/middleware/validate.js';
import { MESAJ } from '../../../src/errors/messages.js';

function hatalar(sema: ZodType, girdi: unknown): Record<string, string> {
  const sonuc = sema.safeParse(girdi);
  return sonuc.success ? {} : { ...zodHatasiniAlanlaraCevir(sonuc.error) };
}

const GECERLI_KAYIT = {
  kullanici_adi: 'ogrenci.ornek',
  eposta: 'ogrenci@ornek.example',
  sifre: 'GucluSifre1',
  ogrenci_no: '20260001',
  ad: 'Deniz',
  soyad: 'Kaya',
  bolum: 'Bilgisayar Mühendisliği',
  sinif: 3,
};

describe('basvuruOlusturSemasi', () => {
  it('geçerli gövdeyi kabul eder; sınır değerleri 1 ve 2147483647', () => {
    expect(hatalar(basvuruOlusturSemasi, { pozisyon_id: 1 })).toEqual({});
    expect(hatalar(basvuruOlusturSemasi, { pozisyon_id: 2147483647 })).toEqual({});
  });

  it.each([
    [{ pozisyon_id: 0 }, 'pozisyon_id'],
    [{ pozisyon_id: 2147483648 }, 'pozisyon_id'],
    [{ pozisyon_id: 1.5 }, 'pozisyon_id'],
    [{ pozisyon_id: '1' }, 'pozisyon_id'],
    [{}, 'pozisyon_id'],
    [{ pozisyon_id: 1, durum: 'kabul' }, 'durum'],
    // Aktör alanı (sözleşme 6.7): başvuran oturumdan gelir; gövdede gönderilirse reddedilir.
    [{ ogrenci_id: 1, pozisyon_id: 1 }, 'ogrenci_id'],
  ])('%j geçersizdir (%s)', (girdi, alan) => {
    expect(Object.keys(hatalar(basvuruOlusturSemasi, girdi))).toEqual([alan]);
  });

  it('eksik alan "zorunlu", null "boş olamaz"; ogrenci_id "kabul edilmez" mesajı alır', () => {
    expect(hatalar(basvuruOlusturSemasi, {}).pozisyon_id).toBe(MESAJ.alan.zorunlu);
    expect(hatalar(basvuruOlusturSemasi, { pozisyon_id: null }).pozisyon_id).toBe(
      MESAJ.alan.bosOlamaz,
    );
    expect(hatalar(basvuruOlusturSemasi, { ogrenci_id: 1, pozisyon_id: 1 }).ogrenci_id).toBe(
      MESAJ.alan.kabulEdilmez,
    );
  });
});

describe('basvuruGeriCekSemasi ve basvuruReddetSemasi', () => {
  it('geri çekme gövdesi boş nesnedir; herhangi bir alan reddedilir', () => {
    expect(hatalar(basvuruGeriCekSemasi, {})).toEqual({});
    expect(hatalar(basvuruGeriCekSemasi, { durum: 'ret' })).toEqual({
      durum: MESAJ.alan.kabulEdilmez,
    });
  });

  it('ret gerekçesi trim edilir; 1..2000 karakter; boş reddedilir', () => {
    const sonuc = basvuruReddetSemasi.safeParse({ karar_aciklama: '  neden  ' });
    expect(sonuc.success && sonuc.data.karar_aciklama).toBe('neden');
    expect(hatalar(basvuruReddetSemasi, { karar_aciklama: 'a'.repeat(2000) })).toEqual({});
    expect(hatalar(basvuruReddetSemasi, { karar_aciklama: 'a'.repeat(2001) })).toHaveProperty(
      'karar_aciklama',
    );
    expect(hatalar(basvuruReddetSemasi, { karar_aciklama: '   ' }).karar_aciklama).toBe(
      MESAJ.alan.bosOlamaz,
    );
    expect(hatalar(basvuruReddetSemasi, {}).karar_aciklama).toBe(MESAJ.alan.zorunlu);
  });

  it('ret gerekçesinde satır sonu serbest, NUL ve görünmez karakter yasaktır', () => {
    expect(hatalar(basvuruReddetSemasi, { karar_aciklama: 'a\nb' })).toEqual({});
    expect(hatalar(basvuruReddetSemasi, { karar_aciklama: 'a\u0000b' })).toHaveProperty(
      'karar_aciklama',
    );
    expect(hatalar(basvuruReddetSemasi, { karar_aciklama: 'a​b' })).toHaveProperty(
      'karar_aciklama',
    );
  });
});

describe('basvuruListeSorgusu', () => {
  it('varsayılanlar ve metin sorgu değerleri sayıya çevrilir', () => {
    const sonuc = basvuruListeSorgusu.safeParse({ ogrenci_id: '4', durum: 'ret' });
    expect(sonuc.success && sonuc.data).toEqual({
      limit: 20,
      offset: 0,
      ogrenci_id: 4,
      durum: 'ret',
    });
  });

  it.each([
    [{ durum: 'kabul-edildi' }, 'durum'],
    [{ firma_id: '0' }, 'firma_id'],
    [{ pozisyon_id: 'x' }, 'pozisyon_id'],
    [{ ogrenci_id: '2147483648' }, 'ogrenci_id'],
    [{ limit: '101' }, 'limit'],
  ])('%j geçersizdir (%s)', (girdi, alan) => {
    expect(Object.keys(hatalar(basvuruListeSorgusu, girdi))).toEqual([alan]);
  });

  it('tüm durum değerleri kabul edilir', () => {
    for (const durum of ['beklemede', 'kabul', 'ret', 'geri_cekildi', 'kapandi']) {
      expect(hatalar(basvuruListeSorgusu, { durum })).toEqual({});
    }
  });
});

describe('ogrenciKayitSemasi', () => {
  it('geçerli gövdeyi kabul eder ve metinleri trim eder; parola trim edilmez', () => {
    const sonuc = ogrenciKayitSemasi.safeParse({
      ...GECERLI_KAYIT,
      ad: '  Deniz  ',
      sifre: '  GucluSifre1  ',
    });
    expect(sonuc.success).toBe(true);
    if (sonuc.success) {
      expect(sonuc.data.ad).toBe('Deniz');
      expect(sonuc.data.sifre).toBe('  GucluSifre1  ');
    }
  });

  it.each([
    ['ogrenci_no', '1'.repeat(20), '1'.repeat(21)],
    ['ad', 'a'.repeat(50), 'a'.repeat(51)],
    ['soyad', 'a'.repeat(50), 'a'.repeat(51)],
    ['bolum', 'a'.repeat(100), 'a'.repeat(101)],
    ['sinif', 4, 5],
    ['sinif', 1, 0],
  ])('%s sınırı: geçerli ve geçersiz', (alan, gecerli, gecersiz) => {
    expect(hatalar(ogrenciKayitSemasi, { ...GECERLI_KAYIT, [alan]: gecerli })).toEqual({});
    expect(
      Object.keys(hatalar(ogrenciKayitSemasi, { ...GECERLI_KAYIT, [alan]: gecersiz })),
    ).toEqual([alan]);
  });

  it.each(['rol', 'koordinator_id', 'aktif_mi', 'sifre_hash', 'hakkimda', 'cv_dosya_yolu'])(
    'bilinmeyen/yasak alan %s reddedilir',
    (alan) => {
      expect(hatalar(ogrenciKayitSemasi, { ...GECERLI_KAYIT, [alan]: 'x' })).toEqual({
        [alan]: MESAJ.alan.kabulEdilmez,
      });
    },
  );

  it('parola, e-posta ve kullanıcı adı kuralları firma kaydıyla BİREBİR aynıdır', () => {
    const firmaGovde = {
      kullanici_adi: 'x.firma',
      eposta: 'f@ornek.example',
      sifre: 'GucluSifre1',
      ad: 'Firma A.Ş.',
    };
    const denemeler: Record<string, unknown>[] = [
      { sifre: 'a'.repeat(72) },
      { sifre: 'a'.repeat(73) },
      { sifre: 'Kisa123' },
      { sifre: 'ş'.repeat(37) },
      { sifre: 'abcdefg\u0000h' },
      { kullanici_adi: 'Buyuk' },
      { kullanici_adi: 'ab' },
      { kullanici_adi: 'a..b' },
      { kullanici_adi: 'a'.repeat(51) },
      { kullanici_adi: 'gecerli_ad-1.x' },
      { eposta: 'gecersiz' },
      { eposta: 'a@b.example' },
    ];
    for (const ek of denemeler) {
      const ogrenci = hatalar(ogrenciKayitSemasi, { ...GECERLI_KAYIT, ...ek });
      const firma = hatalar(firmaKayitSemasi, { ...firmaGovde, ...ek });
      const ortakAlanlar = ['sifre', 'kullanici_adi', 'eposta'];
      for (const alan of ortakAlanlar) {
        expect(ogrenci[alan], `${alan} ${JSON.stringify(ek)}`).toBe(firma[alan]);
      }
    }
  });
});
