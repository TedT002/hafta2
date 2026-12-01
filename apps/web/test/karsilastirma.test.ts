import { describe, expect, it } from 'vitest';
import { sonucRozetiBilgisi } from '../src/utils/karsilastirma';

describe('sonucRozetiBilgisi', () => {
  it('üç sonucu yeşil / amber / kırmızı rozete eşler ve metni korur', () => {
    expect(sonucRozetiBilgisi('Karşılanıyor')).toEqual({
      etiket: 'Karşılanıyor',
      sinif: 'rozet-basari',
    });
    expect(sonucRozetiBilgisi('Seviye yetersiz')).toEqual({
      etiket: 'Seviye yetersiz',
      sinif: 'rozet-uyari',
    });
    expect(sonucRozetiBilgisi('Eksik')).toEqual({ etiket: 'Eksik', sinif: 'rozet-hata' });
  });

  it('bilinmeyen değeri nötr rozetle ham metin olarak gösterir', () => {
    expect(sonucRozetiBilgisi('Beklemede')).toEqual({ etiket: 'Beklemede', sinif: 'rozet-pasif' });
  });

  it('prototip anahtarlarını sonuç sanmaz', () => {
    expect(sonucRozetiBilgisi('toString').sinif).toBe('rozet-pasif');
  });
});
