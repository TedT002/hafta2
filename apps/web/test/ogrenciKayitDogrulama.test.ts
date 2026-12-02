import { describe, expect, it } from 'vitest';
import { ogrenciKayitDogrula, type OgrenciKayitFormDegerleri } from '../src/utils/dogrulama';

const GECERLI: OgrenciKayitFormDegerleri = {
  kullanici_adi: 'deniz.kaya',
  eposta: 'deniz@ornek.com',
  sifre: 'uzunbirsifre',
  ogrenci_no: '20260101',
  ad: 'Deniz',
  soyad: 'Kaya',
  bolum: 'Bilgisayar Mühendisliği',
  sinif: '2',
};

describe('ogrenciKayitDogrula (basvuru-ve-kayit-api 7)', () => {
  it('geçerli form hatasızdır', () => {
    expect(ogrenciKayitDogrula(GECERLI)).toEqual({});
  });

  it('boş form tüm zorunlu alanları işaretler', () => {
    const hatalar = ogrenciKayitDogrula({
      kullanici_adi: '',
      eposta: '',
      sifre: '',
      ogrenci_no: '  ',
      ad: '',
      soyad: '',
      bolum: '',
      sinif: '',
    });
    expect(Object.keys(hatalar).sort()).toEqual(
      ['ad', 'bolum', 'eposta', 'kullanici_adi', 'ogrenci_no', 'sifre', 'sinif', 'soyad'].sort(),
    );
  });

  it('kullanıcı adı, e-posta ve şifre kuralları firma kaydıyla aynıdır', () => {
    const hatalar = ogrenciKayitDogrula({
      ...GECERLI,
      kullanici_adi: 'Deniz Kaya',
      eposta: 'gecersiz',
      sifre: 'kisa',
    });
    expect(hatalar.kullanici_adi).toBeDefined();
    expect(hatalar.eposta).toBeDefined();
    expect(hatalar.sifre).toBeDefined();
  });

  it('şifre 72 bayt sınırı: 37 Türkçe harf (74 bayt) reddedilir', () => {
    expect(ogrenciKayitDogrula({ ...GECERLI, sifre: 'ş'.repeat(37) }).sifre).toBeDefined();
    expect(ogrenciKayitDogrula({ ...GECERLI, sifre: 'ş'.repeat(36) }).sifre).toBeUndefined();
  });

  it('uzunluk sınırları: öğrenci no 20, ad/soyad 50, bölüm 100', () => {
    expect(
      ogrenciKayitDogrula({ ...GECERLI, ogrenci_no: '1'.repeat(21) }).ogrenci_no,
    ).toBeDefined();
    expect(
      ogrenciKayitDogrula({ ...GECERLI, ogrenci_no: '1'.repeat(20) }).ogrenci_no,
    ).toBeUndefined();
    expect(ogrenciKayitDogrula({ ...GECERLI, ad: 'a'.repeat(51) }).ad).toBeDefined();
    expect(ogrenciKayitDogrula({ ...GECERLI, soyad: 'a'.repeat(51) }).soyad).toBeDefined();
    expect(ogrenciKayitDogrula({ ...GECERLI, bolum: 'a'.repeat(101) }).bolum).toBeDefined();
    expect(ogrenciKayitDogrula({ ...GECERLI, bolum: 'a'.repeat(100) }).bolum).toBeUndefined();
  });

  it('sınıf yalnızca 1..4', () => {
    for (const gecerli of ['1', '2', '3', '4']) {
      expect(ogrenciKayitDogrula({ ...GECERLI, sinif: gecerli }).sinif).toBeUndefined();
    }
    for (const gecersiz of ['0', '5', '-1', '1.5', 'abc']) {
      expect(ogrenciKayitDogrula({ ...GECERLI, sinif: gecersiz }).sinif).toBeDefined();
    }
  });
});
