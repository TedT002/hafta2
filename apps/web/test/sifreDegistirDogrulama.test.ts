import { describe, expect, it } from 'vitest';
import { girisDogrula, sifreDegistirDogrula } from '../src/utils/dogrulama';

const gecerli = {
  mevcut_sifre: 'eskiSifre1',
  yeni_sifre: 'yeniSifre99',
  yeni_sifre_tekrar: 'yeniSifre99',
};

describe('sifreDegistirDogrula (FR-03)', () => {
  it('geçerli girdide hata yok', () => {
    expect(sifreDegistirDogrula(gecerli)).toEqual({});
  });
  it('mevcut şifre boşsa zorunlu', () => {
    expect(sifreDegistirDogrula({ ...gecerli, mevcut_sifre: '' }).mevcut_sifre).toBeDefined();
  });
  it('8 karakterden kısa yeni şifre reddedilir; 8 kabul', () => {
    const kisa = sifreDegistirDogrula({
      ...gecerli,
      yeni_sifre: 'abc1234',
      yeni_sifre_tekrar: 'abc1234',
    });
    expect(kisa.yeni_sifre).toContain('en az 8');
    expect(
      sifreDegistirDogrula({ ...gecerli, yeni_sifre: 'abcd1234', yeni_sifre_tekrar: 'abcd1234' }),
    ).toEqual({});
  });
  it('72 bayt sınırı karakter değil bayt sayar', () => {
    const tamSinir = 'a'.repeat(72);
    expect(
      sifreDegistirDogrula({ ...gecerli, yeni_sifre: tamSinir, yeni_sifre_tekrar: tamSinir }),
    ).toEqual({});
    const asan = 'a'.repeat(73);
    expect(
      sifreDegistirDogrula({ ...gecerli, yeni_sifre: asan, yeni_sifre_tekrar: asan }).yeni_sifre,
    ).toContain('72 bayt');
    // 37 adet "ş" = 37 karakter ama 74 bayt
    const cokBayt = 'ş'.repeat(37);
    expect(
      sifreDegistirDogrula({ ...gecerli, yeni_sifre: cokBayt, yeni_sifre_tekrar: cokBayt })
        .yeni_sifre,
    ).toContain('72 bayt');
  });
  it('tekrar eşleşmezse alan hatası', () => {
    expect(
      sifreDegistirDogrula({ ...gecerli, yeni_sifre_tekrar: 'baska12345' }).yeni_sifre_tekrar,
    ).toBe('Şifreler eşleşmiyor.');
  });
  it('tekrar boşsa zorunlu', () => {
    expect(
      sifreDegistirDogrula({ ...gecerli, yeni_sifre_tekrar: '' }).yeni_sifre_tekrar,
    ).toBeDefined();
  });
  it('yeni şifre mevcutla aynı olamaz', () => {
    const h = sifreDegistirDogrula({
      mevcut_sifre: 'ayniSifre12',
      yeni_sifre: 'ayniSifre12',
      yeni_sifre_tekrar: 'ayniSifre12',
    });
    expect(h.yeni_sifre).toContain('farklı');
  });
  it('şifreler trim edilmez (boşluk parolanın parçasıdır)', () => {
    const boslukluSifre = '        ';
    expect(
      sifreDegistirDogrula({
        ...gecerli,
        yeni_sifre: boslukluSifre,
        yeni_sifre_tekrar: boslukluSifre,
      }),
    ).toEqual({});
  });
});

describe('girisDogrula', () => {
  it('boş alanlar zorunlu', () => {
    expect(Object.keys(girisDogrula('  ', ''))).toEqual(['kullanici_adi', 'sifre']);
  });
  it('dolu girdide hata yok; kural ayrıntısı denetlenmez', () => {
    expect(girisDogrula('a', 'b')).toEqual({});
  });
});
