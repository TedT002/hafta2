import { describe, expect, it } from 'vitest';
import { asiriOffsetDuzelt, sayfaAraligi } from '../src/utils/sayfalama';

describe('asiriOffsetDuzelt', () => {
  it('offset toplamın ötesindeyse son geçerli sayfaya düşer', () => {
    expect(asiriOffsetDuzelt({ limit: 20, offset: 9999, toplam: 47 }, 0)).toBe(40);
    expect(asiriOffsetDuzelt({ limit: 20, offset: 100, toplam: 40 }, 0)).toBe(20);
  });

  it('veri varsa, offset 0 ise ya da toplam 0 ise düzeltme yoktur', () => {
    expect(asiriOffsetDuzelt({ limit: 20, offset: 20, toplam: 47 }, 20)).toBeNull();
    expect(asiriOffsetDuzelt({ limit: 20, offset: 0, toplam: 0 }, 0)).toBeNull();
    expect(asiriOffsetDuzelt({ limit: 20, offset: 40, toplam: 0 }, 0)).toBeNull();
  });

  it('düzeltilmiş offset her zaman toplamın altındadır', () => {
    for (const toplam of [1, 19, 20, 21, 47]) {
      const yeni = asiriOffsetDuzelt({ limit: 20, offset: 5000, toplam }, 0);
      expect(yeni).not.toBeNull();
      expect(yeni ?? Infinity).toBeLessThan(toplam);
    }
  });
});

describe('sayfaAraligi', () => {
  it('normal sayfa ve son sayfa', () => {
    expect(sayfaAraligi({ limit: 20, offset: 0, toplam: 47 })).toEqual({ baslangic: 1, bitis: 20 });
    expect(sayfaAraligi({ limit: 20, offset: 40, toplam: 47 })).toEqual({
      baslangic: 41,
      bitis: 47,
    });
  });

  it('aşırı offsette başlangıç bitişi aşmaz', () => {
    const { baslangic, bitis } = sayfaAraligi({ limit: 20, offset: 9999, toplam: 47 });
    expect(baslangic).toBeLessThanOrEqual(bitis);
    expect(bitis).toBeLessThanOrEqual(47);
  });
});
