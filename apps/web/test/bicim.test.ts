import { describe, expect, it } from 'vitest';
import {
  calismaSekliEtiketi,
  pozisyonTuruEtiketi,
  tarihBicimle,
  esikNotuMetni,
  kapsamBasligi,
  karsilamaOzetMetni,
  oranGenisligi,
  sayiyaIyelikEki,
  yuzdeBicimle,
} from '../src/utils/bicim';

describe('yuzdeBicimle', () => {
  it('Türkçe ondalık virgülü kullanır', () => {
    expect(yuzdeBicimle(70)).toBe('%70,0');
    expect(yuzdeBicimle(30.4)).toBe('%30,4');
    expect(yuzdeBicimle(0)).toBe('%0,0');
  });
});

describe('etiketler', () => {
  it('çalışma şekli ve pozisyon türü okunabilir etiket verir', () => {
    expect(calismaSekliEtiketi('yerinde')).toBe('Yerinde');
    expect(calismaSekliEtiketi('hibrit')).toBe('Hibrit');
    expect(pozisyonTuruEtiketi('giris_seviyesi')).toBe('Giriş seviyesi');
    expect(pozisyonTuruEtiketi('staj')).toBe('Staj');
  });
});

describe('tarihBicimle', () => {
  it('ISO tarihini Türkçe uzun biçimde yazar', () => {
    expect(tarihBicimle('2026-02-26T06:00:00.000Z')).toBe('26 Şubat 2026');
  });

  it('geçersiz tarihte boş metin döndürür', () => {
    expect(tarihBicimle('geçersiz')).toBe('');
  });
});

describe('sayiyaIyelikEki', () => {
  it('1–10 için Türkçe iyelik ekini seçer', () => {
    const beklenen = ["1'i", "2'si", "3'ü", "4'ü", "5'i", "6'sı", "7'si", "8'i", "9'u", "10'u"];
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(sayiyaIyelikEki)).toEqual(beklenen);
  });

  it('onlu ve yüzlü sayılarda son okunan heceye bakar', () => {
    expect(sayiyaIyelikEki(20)).toBe("20'si");
    expect(sayiyaIyelikEki(30)).toBe("30'u");
    expect(sayiyaIyelikEki(40)).toBe("40'ı");
    expect(sayiyaIyelikEki(100)).toBe("100'ü");
    expect(sayiyaIyelikEki(13)).toBe("13'ü");
  });

  it('1000 için "bini" okunuşuna göre "i" alır', () => {
    expect(sayiyaIyelikEki(1000)).toBe("1000'i");
  });
});

describe('karsilamaOzetMetni', () => {
  it('karşılanan 0 iken iyelik eki çağrılmaz (0 için sayiyaIyelikEki kullanılmaz)', () => {
    expect(karsilamaOzetMetni({ toplam: 5, karsilanan: 0 })).not.toContain("'");
  });

  it('sözleşmedeki örnek cümleyi üretir', () => {
    expect(karsilamaOzetMetni({ toplam: 4, karsilanan: 3 })).toBe(
      "4 beklenen yetkinlikten 3'ü karşılanıyor",
    );
  });

  it('hiçbiri karşılanmıyorsa ek kullanmaz', () => {
    expect(karsilamaOzetMetni({ toplam: 4, karsilanan: 0 })).toBe(
      '4 beklenen yetkinlikten hiçbiri karşılanmıyor',
    );
  });

  it('hepsi karşılanıyorsa toplam sayıya göre ek alır', () => {
    expect(karsilamaOzetMetni({ toplam: 6, karsilanan: 6 })).toBe(
      "6 beklenen yetkinlikten 6'sı karşılanıyor",
    );
  });
});

describe('kapsamBasligi ve esikNotuMetni', () => {
  it('sektör adı ve aktif pozisyon sayısını birleştirir', () => {
    expect(kapsamBasligi('Yazılım', 20)).toBe('Yazılım · 20 aktif pozisyon');
    expect(kapsamBasligi(null, 94)).toBe('Tüm sektörler · 94 aktif pozisyon');
  });

  it('eşik notunda oranı Türkçe virgülle yazar', () => {
    expect(esikNotuMetni('Yazılım', 20, 30)).toBe(
      'Yazılım sektöründeki 20 aktif pozisyona göre; en az %30,0 pozisyonda geçen yetkinlikler listelenir.',
    );
  });
});

describe('oranGenisligi', () => {
  it('çubuk genişliğini 0–100 arasına sıkıştırır', () => {
    expect(oranGenisligi(70)).toBe(70);
    expect(oranGenisligi(-5)).toBe(0);
    expect(oranGenisligi(130)).toBe(100);
    expect(oranGenisligi(Number.NaN)).toBe(0);
  });
});
