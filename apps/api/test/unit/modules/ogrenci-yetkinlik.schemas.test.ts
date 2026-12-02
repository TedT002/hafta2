// Öğrenci yetkinlik şemaları (docs/api/ogrenci-yetkinlik-api.md): gövde ve sorgu kuralları.
// Hata alanları, gerçek istekteki gibi zodHatasiniAlanlaraCevir ile çevrilerek denetlenir.
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { MESAJ } from '../../../src/errors/messages.js';
import { zodHatasiniAlanlaraCevir } from '../../../src/middleware/validate.js';
import {
  bekleyenListeSorgusu,
  bosGovdeSemasi,
  kayitEkleSemasi,
  kayitListeSorgusu,
  retSemasi,
} from '../../../src/modules/ogrenci-yetkinlik/ogrenci-yetkinlik.schemas.js';

function hatalar(sema: ZodType, girdi: unknown): Record<string, string> {
  const sonuc = sema.safeParse(girdi);
  return sonuc.success ? {} : zodHatasiniAlanlaraCevir(sonuc.error);
}

describe('kayitEkleSemasi', () => {
  it('geçerli gövdeyi kabul eder; kanıt trim edilir, boşsa null olur', () => {
    expect(kayitEkleSemasi.parse({ yetkinlik_id: 5, seviye_id: 3, kanit: ' a ' }).kanit).toBe('a');
    expect(kayitEkleSemasi.parse({ yetkinlik_id: 5, seviye_id: 3, kanit: '  ' }).kanit).toBeNull();
    expect(kayitEkleSemasi.parse({ yetkinlik_id: 5, seviye_id: 1 }).kanit).toBeUndefined();
  });

  it.each([
    [{ seviye_id: 1 }, { yetkinlik_id: MESAJ.alan.zorunlu }],
    [{ yetkinlik_id: 1 }, { seviye_id: MESAJ.alan.zorunlu }],
    [{ yetkinlik_id: null, seviye_id: 1 }, { yetkinlik_id: MESAJ.alan.bosOlamaz }],
    [{ yetkinlik_id: 'Python', seviye_id: 1 }, { yetkinlik_id: MESAJ.alan.tamSayi }],
    [{ yetkinlik_id: 1.5, seviye_id: 1 }, { yetkinlik_id: MESAJ.alan.tamSayi }],
    [{ yetkinlik_id: 0, seviye_id: 1 }, { yetkinlik_id: 'Değer 1 ile 32767 arasında olmalıdır' }],
    [
      { yetkinlik_id: 32768, seviye_id: 1 },
      { yetkinlik_id: 'Değer 1 ile 32767 arasında olmalıdır' },
    ],
    [{ yetkinlik_id: 1, seviye_id: 4 }, { seviye_id: 'Değer 1 ile 3 arasında olmalıdır' }],
    [{ yetkinlik_id: 1, seviye_id: 0 }, { seviye_id: 'Değer 1 ile 3 arasında olmalıdır' }],
    [
      { yetkinlik_id: 1, seviye_id: 1, koordinator_durum: 'onaylandi' },
      { koordinator_durum: MESAJ.alan.kabulEdilmez },
    ],
    [{ yetkinlik_id: 1, seviye_id: 1, ogrenci_id: 3 }, { ogrenci_id: MESAJ.alan.kabulEdilmez }],
  ])('geçersiz gövde %j → %j', (girdi, beklenen) => {
    expect(hatalar(kayitEkleSemasi, girdi)).toEqual(beklenen);
  });

  it('kanıt sınırı: 1000 geçer, 1001 reddedilir', () => {
    expect(
      kayitEkleSemasi.safeParse({ yetkinlik_id: 1, seviye_id: 1, kanit: 'x'.repeat(1000) }).success,
    ).toBe(true);
    expect(
      hatalar(kayitEkleSemasi, { yetkinlik_id: 1, seviye_id: 1, kanit: 'x'.repeat(1001) }),
    ).toHaveProperty('kanit');
  });
});

describe('retSemasi (İK-14)', () => {
  it('gerekçeyi trim ederek kabul eder', () => {
    expect(retSemasi.parse({ aciklama: '  Kanıt yetersiz ' }).aciklama).toBe('Kanıt yetersiz');
  });

  it.each([{}, { aciklama: '' }, { aciklama: '  \n ' }, { aciklama: null }, { aciklama: 5 }])(
    'gerekçesiz veya geçersiz gövde %j reddedilir',
    (girdi) => {
      expect(hatalar(retSemasi, girdi)).toHaveProperty('aciklama');
    },
  );

  it('seviye_id gibi ek alanlar kabul edilmez (İK-10)', () => {
    expect(hatalar(retSemasi, { aciklama: 'x', seviye_id: 3 })).toEqual({
      seviye_id: MESAJ.alan.kabulEdilmez,
    });
  });
});

describe('bosGovdeSemasi', () => {
  it('boş nesneyi kabul eder; herhangi bir alanı reddeder (AC-09.5)', () => {
    expect(bosGovdeSemasi.safeParse({}).success).toBe(true);
    expect(hatalar(bosGovdeSemasi, { seviye_id: 2 })).toEqual({
      seviye_id: MESAJ.alan.kabulEdilmez,
    });
  });
});

describe('liste sorguları', () => {
  it('kayitListeSorgusu varsayılanları ve durum filtresi', () => {
    expect(kayitListeSorgusu.parse({})).toEqual({ limit: 20, offset: 0 });
    expect(kayitListeSorgusu.parse({ koordinator_durum: 'bekliyor' }).koordinator_durum).toBe(
      'bekliyor',
    );
    expect(hatalar(kayitListeSorgusu, { koordinator_durum: 'yok' })).toEqual({
      koordinator_durum: MESAJ.alan.gecersizDeger,
    });
  });

  it('bekleyenListeSorgusu ogrenci_id tam sayı olmalıdır', () => {
    expect(bekleyenListeSorgusu.parse({ ogrenci_id: '7' }).ogrenci_id).toBe(7);
    expect(hatalar(bekleyenListeSorgusu, { ogrenci_id: 'abc' })).toEqual({
      ogrenci_id: MESAJ.alan.tamSayi,
    });
    expect(hatalar(bekleyenListeSorgusu, { ogrenci_id: '0' })).toHaveProperty('ogrenci_id');
  });
});
