import { describe, expect, it } from 'vitest';
import {
  alaniCikar,
  doluAlanlar,
  ogrenciFiltresiniDuzelt,
  ogrenciYetkinligiSec,
  pozisyonFiltresiniDuzelt,
  pozisyonYetkinligiSec,
} from '../src/utils/filtreKurallari';

describe('pozisyon filtre kuralları', () => {
  it('yetkinlik temizlenince seviye de temizlenir', () => {
    const sonuc = pozisyonYetkinligiSec({ yetkinlik_id: 8, seviye_id: 2, sektor_id: 1 }, undefined);
    expect(sonuc).toEqual({ sektor_id: 1, yetkinlik_id: undefined });
    expect(sonuc.seviye_id).toBeUndefined();
  });

  it('yetkinlik değişince seviye temizlenir', () => {
    const sonuc = pozisyonYetkinligiSec({ yetkinlik_id: 8, seviye_id: 2, sehir: 'İzmir' }, 9);
    expect(sonuc).toEqual({ yetkinlik_id: 9, sehir: 'İzmir' });
    expect('seviye_id' in sonuc).toBe(false);
  });

  it('aynı yetkinlik yeniden seçilirse seviye korunur', () => {
    expect(pozisyonYetkinligiSec({ yetkinlik_id: 8, seviye_id: 2 }, 8)).toEqual({
      yetkinlik_id: 8,
      seviye_id: 2,
    });
  });

  it('yetkinliksiz seviye atılır', () => {
    expect(pozisyonFiltresiniDuzelt({ seviye_id: 3, sehir: 'İzmir' })).toEqual({ sehir: 'İzmir' });
  });
});

describe('öğrenci filtre kuralları', () => {
  it('yetkinlik yokken min_* alanları atılır', () => {
    expect(
      ogrenciFiltresiniDuzelt({ min_seviye_id: 2, min_onay_duzeyi_id: 2, koordinator_id: 2 }),
    ).toEqual({ koordinator_id: 2 });
  });

  it('yetkinlik temizlenince min_* temizlenir', () => {
    const sonuc = ogrenciYetkinligiSec(
      { yetkinlik_id: 17, min_seviye_id: 2, min_onay_duzeyi_id: 2 },
      undefined,
    );
    expect(sonuc.min_seviye_id).toBeUndefined();
    expect(sonuc.min_onay_duzeyi_id).toBeUndefined();
  });

  it('yetkinlik değişince min_* temizlenir', () => {
    const sonuc = ogrenciYetkinligiSec(
      { yetkinlik_id: 17, min_seviye_id: 2, min_onay_duzeyi_id: 3, ara: 'Ece' },
      18,
    );
    expect(sonuc).toEqual({ yetkinlik_id: 18, ara: 'Ece' });
    expect('min_seviye_id' in sonuc).toBe(false);
    expect('min_onay_duzeyi_id' in sonuc).toBe(false);
  });

  it('aynı yetkinlik yeniden seçilirse min_* korunur', () => {
    expect(ogrenciYetkinligiSec({ yetkinlik_id: 17, min_seviye_id: 2 }, 17)).toEqual({
      yetkinlik_id: 17,
      min_seviye_id: 2,
    });
  });

  it('yetkinlik varken min_* korunur', () => {
    const f = { yetkinlik_id: 17, min_seviye_id: 2 };
    expect(ogrenciFiltresiniDuzelt(f)).toBe(f);
  });
});

describe('doluAlanlar', () => {
  it('tanımsız ve boş değerleri ayıklar', () => {
    expect(doluAlanlar({ a: 1, b: undefined, c: '' })).toEqual({ a: 1 });
  });
});

describe('alaniCikar', () => {
  it('anahtarı çıkarır, orijinali değiştirmez', () => {
    const f = { sektor_id: 1, sehir: 'İzmir' };
    expect(alaniCikar(f, 'sektor_id')).toEqual({ sehir: 'İzmir' });
    expect(f).toEqual({ sektor_id: 1, sehir: 'İzmir' });
  });
});
