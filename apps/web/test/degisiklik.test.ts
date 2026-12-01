import { describe, expect, it } from 'vitest';
import { degisiklikVarMi, firmaFarki, stajFarki, yetkinlikFarki } from '../src/utils/degisiklik';

const firma = {
  ad: 'Örnek A.Ş.',
  sehir: 'Ankara' as string | null,
  web_sitesi: null as string | null,
  aciklama: null as string | null,
  sektor_id: 3 as number | null,
};
const firmaForm = {
  ad: 'Örnek A.Ş.',
  sehir: 'Ankara',
  web_sitesi: '',
  aciklama: '',
  sektor_id: '3',
};

describe('firmaFarki', () => {
  it('değişiklik yoksa boş nesne döner (boşluklar ve null/boş eşdeğerliği dahil)', () => {
    expect(firmaFarki(firma, firmaForm)).toEqual({});
    expect(firmaFarki(firma, { ...firmaForm, ad: '  Örnek A.Ş.  ', web_sitesi: '   ' })).toEqual(
      {},
    );
    expect(degisiklikVarMi({})).toBe(false);
  });

  it('yalnızca değişen alanı içerir', () => {
    expect(firmaFarki(firma, { ...firmaForm, sehir: ' İzmir ' })).toEqual({ sehir: 'İzmir' });
    expect(firmaFarki(firma, { ...firmaForm, sektor_id: '5' })).toEqual({ sektor_id: 5 });
    expect(firmaFarki(firma, { ...firmaForm, web_sitesi: 'https://ornek.example' })).toEqual({
      web_sitesi: 'https://ornek.example',
    });
  });

  it('dolu alan temizlenirse null gönderilir', () => {
    expect(firmaFarki(firma, { ...firmaForm, sehir: '' })).toEqual({ sehir: null });
    const dolu = { ...firma, aciklama: 'Eski' };
    expect(firmaFarki(dolu, { ...firmaForm, aciklama: '  ' })).toEqual({ aciklama: null });
  });

  it('sektor_id asla null gönderilmez: boş seçim değişiklik sayılmaz', () => {
    expect(firmaFarki(firma, { ...firmaForm, sektor_id: '' })).toEqual({});
    const sektorsuz = { ...firma, sektor_id: null };
    expect(firmaFarki(sektorsuz, { ...firmaForm, sektor_id: '' })).toEqual({});
    expect(firmaFarki(sektorsuz, { ...firmaForm, sektor_id: '2' })).toEqual({ sektor_id: 2 });
  });
});

describe('yetkinlikFarki', () => {
  const ilk = { ad: 'React', kategori_id: 2, aciklama: null as string | null };

  it('değişmeyen formda boş fark', () => {
    expect(yetkinlikFarki(ilk, { ad: 'React', kategori_id: '2', aciklama: '' })).toEqual({});
  });

  it('ad, kategori ve açıklama farklarını ayrı ayrı bulur', () => {
    expect(yetkinlikFarki(ilk, { ad: 'Vue', kategori_id: '2', aciklama: '' })).toEqual({
      ad: 'Vue',
    });
    expect(yetkinlikFarki(ilk, { ad: 'React', kategori_id: '4', aciklama: '' })).toEqual({
      kategori_id: 4,
    });
    expect(yetkinlikFarki(ilk, { ad: 'React', kategori_id: '2', aciklama: ' Kütüphane ' })).toEqual(
      {
        aciklama: 'Kütüphane',
      },
    );
    expect(
      yetkinlikFarki({ ...ilk, aciklama: 'x' }, { ad: 'React', kategori_id: '2', aciklama: '' }),
    ).toEqual({ aciklama: null });
  });
});

describe('stajFarki', () => {
  const ilk = {
    baslangic_tarihi: '2026-07-01',
    bitis_tarihi: null as string | null,
    durum: 'planlandi' as const,
  };

  it('değişmeyen formda boş fark', () => {
    expect(
      stajFarki(ilk, { baslangic_tarihi: '2026-07-01', bitis_tarihi: '', durum: 'planlandi' }),
    ).toEqual({});
  });

  it('yalnızca durum değiştiyse sadece durum gider', () => {
    expect(
      stajFarki(ilk, { baslangic_tarihi: '2026-07-01', bitis_tarihi: '', durum: 'devam_ediyor' }),
    ).toEqual({ durum: 'devam_ediyor' });
  });

  it('bitiş tarihi eklenir veya temizlenir', () => {
    expect(
      stajFarki(ilk, {
        baslangic_tarihi: '2026-07-01',
        bitis_tarihi: '2026-08-01',
        durum: 'planlandi',
      }),
    ).toEqual({ bitis_tarihi: '2026-08-01' });
    expect(
      stajFarki(
        { ...ilk, bitis_tarihi: '2026-08-01' },
        { baslangic_tarihi: '2026-07-02', bitis_tarihi: '', durum: 'planlandi' },
      ),
    ).toEqual({ baslangic_tarihi: '2026-07-02', bitis_tarihi: null });
  });
});
