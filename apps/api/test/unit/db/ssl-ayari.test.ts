// DATABASE_SSL → pg ssl ayarı eşlemesi (sözleşme 8.2). Dosya okuyucu enjekte edilir; diske dokunulmaz.
import { describe, expect, it, vi } from 'vitest';
import { sslAyariOlustur } from '../../../src/db/pool.js';

describe('sslAyariOlustur', () => {
  it('disable: TLS kapalı', () => {
    expect(sslAyariOlustur({ mod: 'disable' })).toBe(false);
  });

  it('require: şifreli ama sertifika doğrulanmaz', () => {
    expect(sslAyariOlustur({ mod: 'require' })).toEqual({ rejectUnauthorized: false });
  });

  it('verify-full + CA: rejectUnauthorized true ve CA içeriği okunur', () => {
    const oku = vi.fn(() => 'PEM-ICERIK');

    const ayar = sslAyariOlustur({ mod: 'verify-full', caYolu: '/ca.pem' }, oku);

    expect(ayar).toEqual({ rejectUnauthorized: true, ca: 'PEM-ICERIK' });
    expect(oku).toHaveBeenCalledWith('/ca.pem');
  });

  it('verify-full CA yolu olmadan: sistem CA deposu, yine de doğrulama açık', () => {
    const oku = vi.fn(() => 'x');
    expect(sslAyariOlustur({ mod: 'verify-full' }, oku)).toEqual({ rejectUnauthorized: true });
    expect(oku).not.toHaveBeenCalled();
  });

  it('CA dosyası okunamazsa hata yükselir (sessizce doğrulamasız bağlanmaz)', () => {
    const oku = (): string => {
      throw new Error('ENOENT');
    };
    expect(() => sslAyariOlustur({ mod: 'verify-full', caYolu: '/yok.pem' }, oku)).toThrow('ENOENT');
  });
});
