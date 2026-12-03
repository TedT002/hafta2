// Production rol denetimi (sözleşme 8.3): yetkili DB oturumuyla başlatma reddedilir (fail-closed).
import { describe, expect, it } from 'vitest';
import { rolEngeli, type RolYetkileri } from '../../../src/config/baslatma-korumasi.js';

const YETKISIZ: RolYetkileri = {
  rolsuper: false,
  rolcreaterole: false,
  rolcreatedb: false,
  rolreplication: false,
  rolbypassrls: false,
  oturumRoluFarkli: false,
  yetkiliUyelik: false,
  semaNesnesiSahibi: false,
  olusturmaYetkisi: false,
};

describe('rolEngeli', () => {
  it('production + yetkisiz rol: engel yok', () => {
    expect(rolEngeli('production', YETKISIZ)).toBeNull();
  });

  it.each([
    ['rolsuper', 'SUPERUSER'],
    ['rolcreaterole', 'CREATEROLE'],
    ['rolcreatedb', 'CREATEDB'],
    ['rolreplication', 'REPLICATION'],
    ['rolbypassrls', 'BYPASSRLS'],
    ['oturumRoluFarkli', 'SET ROLE'],
    ['yetkiliUyelik', 'yetkili rol üyeliği'],
    ['semaNesnesiSahibi', 'nesne sahipliği'],
    ['olusturmaYetkisi', 'CREATE yetkisi'],
  ] as const)('production + %s: reddedilir ve gerekçe mesajda geçer', (alan, ad) => {
    const mesaj = rolEngeli('production', { ...YETKISIZ, [alan]: true });

    expect(mesaj).not.toBeNull();
    expect(mesaj).toContain(ad);
    expect(mesaj).toContain('reddedildi');
  });

  it('birden fazla fazla yetki birlikte listelenir', () => {
    const mesaj = rolEngeli('production', { ...YETKISIZ, rolsuper: true, rolcreatedb: true });
    expect(mesaj).toContain('SUPERUSER, CREATEDB');
  });

  it('rol bilgisi okunamadıysa (null) production reddeder (fail-closed)', () => {
    expect(rolEngeli('production', null)).toContain('doğrulanamadı');
  });

  it.each(['development', 'test'] as const)(
    '%s ortamında süper kullanıcı serbesttir (yerel kurulum, test DB kurulumu)',
    (nodeEnv) => {
      expect(rolEngeli(nodeEnv, { ...YETKISIZ, rolsuper: true })).toBeNull();
      expect(rolEngeli(nodeEnv, null)).toBeNull();
    },
  );
});
