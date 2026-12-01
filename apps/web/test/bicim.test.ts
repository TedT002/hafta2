import { describe, expect, it } from 'vitest';
import {
  calismaSekliEtiketi,
  pozisyonTuruEtiketi,
  tarihBicimle,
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
