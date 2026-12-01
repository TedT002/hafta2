import { describe, expect, it } from 'vitest';
import { alanOzellikleri } from '../src/utils/erisilebilirlik';

describe('alanOzellikleri', () => {
  it('hata yoksa aria-invalid yazmaz, ipucu varsa bağlar', () => {
    expect(alanOzellikleri('fk-ad', undefined)).toEqual({});
    expect(alanOzellikleri('fk-ad', '', 'fk-ad-ipucu')).toEqual({
      'aria-describedby': 'fk-ad-ipucu',
    });
  });

  it('hata varsa aria-invalid ve hata öğesini describedby sonuna ekler', () => {
    expect(alanOzellikleri('fk-ad', 'Zorunlu.')).toEqual({
      'aria-invalid': 'true',
      'aria-describedby': 'fk-ad-hata',
    });
    expect(alanOzellikleri('fk-sifre', 'Kısa.', 'fk-sifre-ipucu')).toEqual({
      'aria-invalid': 'true',
      'aria-describedby': 'fk-sifre-ipucu fk-sifre-hata',
    });
  });
});
