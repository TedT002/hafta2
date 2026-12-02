import { describe, expect, it } from 'vitest';
import {
  karsilastirmaDurumunuOku,
  karsilastirmaSorgusuOlustur,
  ogrenciDurumunuOku,
  ogrenciSorgusuOlustur,
  pozisyonDurumunuOku,
  pozisyonSorgusuOlustur,
  raporDurumunuOku,
  raporSorgusuOlustur,
  sekmeOku,
  sekmeSorgusu,
  urlDuzeltmeSorgusu,
} from '../src/utils/urlDurumu';

describe('sekme', () => {
  it('bilinmeyen veya eksik sekmede varsayılana döner', () => {
    expect(sekmeOku('')).toBe('akis');
    expect(sekmeOku('?sekme=yok')).toBe('akis');
    expect(sekmeOku('?sekme=pozisyonlar')).toBe('pozisyonlar');
  });

  it('sekme sorgusu filtre parametresi taşımaz', () => {
    expect(sekmeSorgusu('ogrenci-filtre')).toBe('?sekme=ogrenci-filtre');
    expect(sekmeSorgusu('akis')).toBe('');
  });
});

describe('pozisyon URL durumu', () => {
  it('filtre -> URL -> filtre gidiş-dönüşü aynı değeri verir', () => {
    const filtre = {
      sektor_id: 1,
      firma_id: 5,
      yetkinlik_id: 8,
      seviye_id: 2,
      calisma_sekli: 'hibrit' as const,
      pozisyon_turu: 'staj' as const,
      sehir: 'İstanbul',
      ara: 'Go Geliştirici',
    };
    const sorgu = pozisyonSorgusuOlustur(filtre, 40);
    expect(sekmeOku(sorgu)).toBe('pozisyonlar');
    expect(pozisyonDurumunuOku(sorgu)).toEqual({ filtre, offset: 40 });
  });

  it('offset 0 ise URL’ye yazılmaz', () => {
    expect(pozisyonSorgusuOlustur({ sektor_id: 1 }, 0)).toBe('?sekme=pozisyonlar&sektor_id=1');
  });

  it('geçersiz değerleri sessizce atar', () => {
    const { filtre, offset } = pozisyonDurumunuOku(
      '?sekme=pozisyonlar&sektor_id=abc&firma_id=-1&yetkinlik_id=0&calisma_sekli=x&pozisyon_turu=y&sehir=%20&ara=&offset=-5&bilinmeyen=1',
    );
    expect(filtre).toEqual({});
    expect(offset).toBe(0);
  });

  it('aralık dışı değerleri atar', () => {
    expect(pozisyonDurumunuOku('?sektor_id=32768&yetkinlik_id=9&seviye_id=4').filtre).toEqual({
      yetkinlik_id: 9,
    });
  });

  it('yetkinlik olmadan gelen seviye_id atılır', () => {
    expect(pozisyonDurumunuOku('?seviye_id=2&sehir=Ankara').filtre).toEqual({ sehir: 'Ankara' });
  });

  it('çok uzun metin ve kontrol karakterini atar', () => {
    expect(pozisyonDurumunuOku(`?ara=${'a'.repeat(101)}`).filtre).toEqual({});
    expect(pozisyonDurumunuOku('?ara=a%00b').filtre).toEqual({});
  });

  it('seviyeyi yetkinliksiz yazmaz', () => {
    expect(pozisyonSorgusuOlustur({ seviye_id: 2 }, 0)).toBe('?sekme=pozisyonlar');
  });
});

describe('öğrenci URL durumu', () => {
  it('gidiş-dönüş', () => {
    const filtre = {
      yetkinlik_id: 17,
      min_seviye_id: 2,
      min_onay_duzeyi_id: 2,
      ara: 'Emre',
    };
    expect(ogrenciDurumunuOku(ogrenciSorgusuOlustur(filtre, 20))).toEqual({ filtre, offset: 20 });
  });

  it('yetkinliksiz min_* değerleri atılır', () => {
    expect(ogrenciDurumunuOku('?min_seviye_id=2&min_onay_duzeyi_id=3').filtre).toEqual({});
    expect(ogrenciSorgusuOlustur({ min_seviye_id: 2 }, 0)).toBe('?sekme=ogrenci-filtre');
  });

  it('koordinator_id URL parametresi artık okunmaz ve yazılmaz (oturumdan gelir)', () => {
    expect(ogrenciDurumunuOku('?koordinator_id=2').filtre).toEqual({});
    expect(ogrenciSorgusuOlustur(ogrenciDurumunuOku('?koordinator_id=2').filtre, 0)).toBe(
      '?sekme=ogrenci-filtre',
    );
  });
});

describe('urlDuzeltmeSorgusu', () => {
  it('geçersiz parametreli URL kanonik sorguya çevrilir', () => {
    const ham = '?sekme=pozisyonlar&offset=-5&limit=1000&calisma_sekli=foo&sektor_id=1';
    const { filtre, offset } = pozisyonDurumunuOku(ham);
    expect(urlDuzeltmeSorgusu(ham, pozisyonSorgusuOlustur(filtre, offset))).toBe(
      '?sekme=pozisyonlar&sektor_id=1',
    );
  });

  it('zaten temiz URL için null döner (sıra önemsiz)', () => {
    const ham = '?sektor_id=1&sekme=pozisyonlar&ara=Go+Geli%C5%9Ftirici';
    const { filtre, offset } = pozisyonDurumunuOku(ham);
    expect(urlDuzeltmeSorgusu(ham, pozisyonSorgusuOlustur(filtre, offset))).toBeNull();
  });

  it('öğrenci: yetkinliksiz min_* ve bilinmeyen parametre temizlenir', () => {
    const ham = '?sekme=ogrenci-filtre&min_seviye_id=2&koordinator_id=2&x=1';
    const { filtre, offset } = ogrenciDurumunuOku(ham);
    // koordinator_id de bilinmeyen sayılır ve adres çubuğundan temizlenir.
    expect(urlDuzeltmeSorgusu(ham, ogrenciSorgusuOlustur(filtre, offset))).toBe(
      '?sekme=ogrenci-filtre',
    );
  });
});

describe('yeni sekmeler (P2-12)', () => {
  it('karsilastirma ve raporlar sekmesi tanınır', () => {
    expect(sekmeOku('?sekme=karsilastirma')).toBe('karsilastirma');
    expect(sekmeOku('?sekme=raporlar')).toBe('raporlar');
    expect(sekmeSorgusu('karsilastirma')).toBe('?sekme=karsilastirma');
    expect(sekmeSorgusu('raporlar')).toBe('?sekme=raporlar');
  });
});

describe('karşılaştırma URL durumu', () => {
  it('ogrenci_id ve sektor_id gidiş-dönüşü aynı değeri verir', () => {
    const sorgu = karsilastirmaSorgusuOlustur({ ogrenci_id: 1, sektor_id: 3 });
    expect(sorgu).toBe('?sekme=karsilastirma&ogrenci_id=1&sektor_id=3');
    expect(sekmeOku(sorgu)).toBe('karsilastirma');
    expect(karsilastirmaDurumunuOku(sorgu)).toEqual({ ogrenci_id: 1, sektor_id: 3 });
  });

  it('yalnızca sektör seçiliyse öğrenci parametresi yazılmaz', () => {
    expect(karsilastirmaSorgusuOlustur({ sektor_id: 2 })).toBe('?sekme=karsilastirma&sektor_id=2');
    expect(karsilastirmaDurumunuOku('?sektor_id=2')).toEqual({ sektor_id: 2 });
  });

  it('geçersiz ve aralık dışı değerleri sessizce atar', () => {
    expect(karsilastirmaDurumunuOku('?ogrenci_id=abc&sektor_id=0&x=1')).toEqual({});
    expect(karsilastirmaDurumunuOku('?ogrenci_id=2147483648&sektor_id=32768')).toEqual({});
    expect(karsilastirmaDurumunuOku('?ogrenci_id=1.5&sektor_id=-1')).toEqual({});
  });

  it('geçersiz parametreli URL kanonik sorguya çevrilir, temiz URL’ye dokunulmaz', () => {
    const ham = '?sekme=karsilastirma&ogrenci_id=1&sektor_id=abc&x=1';
    expect(
      urlDuzeltmeSorgusu(ham, karsilastirmaSorgusuOlustur(karsilastirmaDurumunuOku(ham))),
    ).toBe('?sekme=karsilastirma&ogrenci_id=1');
    const temiz = '?sektor_id=1&sekme=karsilastirma&ogrenci_id=2';
    expect(
      urlDuzeltmeSorgusu(temiz, karsilastirmaSorgusuOlustur(karsilastirmaDurumunuOku(temiz))),
    ).toBeNull();
  });
});

describe('rapor URL durumu', () => {
  it('sektor_id gidiş-dönüşü; sektörsüz rapor yalnızca sekme taşır', () => {
    expect(raporSorgusuOlustur({ sektor_id: 1 })).toBe('?sekme=raporlar&sektor_id=1');
    expect(raporDurumunuOku('?sekme=raporlar&sektor_id=1')).toEqual({ sektor_id: 1 });
    expect(raporSorgusuOlustur({})).toBe('?sekme=raporlar');
  });

  it('geçersiz sektor_id atılır', () => {
    expect(raporDurumunuOku('?sektor_id=abc')).toEqual({});
    expect(raporDurumunuOku('?sektor_id=32768')).toEqual({});
  });
});
