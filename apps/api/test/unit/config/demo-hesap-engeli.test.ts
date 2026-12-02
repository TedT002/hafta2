import { describe, expect, it } from 'vitest';
import { DEMO_HESAP_ENGEL_MESAJI, demoHesapEngeli } from '../../../src/config/baslatma-korumasi.js';
import { loadConfig } from '../../../src/config/env.js';

describe('demoHesapEngeli (sözleşme 4.9)', () => {
  it('yalnızca production ve ortak özet varken engel mesajı döner', () => {
    expect(demoHesapEngeli('production', true)).toBe(DEMO_HESAP_ENGEL_MESAJI);
    expect(demoHesapEngeli('production', false)).toBeNull();
    expect(demoHesapEngeli('development', true)).toBeNull();
    expect(demoHesapEngeli('test', true)).toBeNull();
  });
});

describe('hız sınırı ortam değişkenleri', () => {
  const temel = { DATABASE_URL: 'postgresql://k:p@localhost:5432/d' };

  it('varsayılanlar 10 ve 5; geçerli değerler okunur', () => {
    expect(loadConfig(temel)).toMatchObject({ girisHizSiniri: 10, kayitHizSiniri: 5 });
    expect(
      loadConfig({ ...temel, GIRIS_HIZ_SINIRI: '100000', KAYIT_HIZ_SINIRI: '1' }),
    ).toMatchObject({
      girisHizSiniri: 100000,
      kayitHizSiniri: 1,
    });
  });

  it('aralık dışı veya sayı olmayan değer reddedilir (yalnızca anahtar adı raporlanır)', () => {
    for (const kotu of ['0', '100001', 'abc', '-1']) {
      expect(() => loadConfig({ ...temel, GIRIS_HIZ_SINIRI: kotu })).toThrow(/GIRIS_HIZ_SINIRI/);
    }
    expect(() => loadConfig({ ...temel, KAYIT_HIZ_SINIRI: '0' })).toThrow(/KAYIT_HIZ_SINIRI/);
  });
});

describe('COOKIE_SECURE (guvenliCerez)', () => {
  const temel = { DATABASE_URL: 'postgresql://k:p@localhost:5432/d' };

  it('verilmezse: development + loopback → false; production → true; loopback dışı HOST → true', () => {
    expect(loadConfig(temel).guvenliCerez).toBe(false);
    expect(loadConfig({ ...temel, HOST: 'localhost' }).guvenliCerez).toBe(false);
    expect(loadConfig({ ...temel, NODE_ENV: 'production' }).guvenliCerez).toBe(true);
    expect(loadConfig({ ...temel, HOST: '0.0.0.0' }).guvenliCerez).toBe(true);
    expect(loadConfig({ ...temel, NODE_ENV: 'test' }).guvenliCerez).toBe(false);
  });

  it('açıkça verilen değer varsayılanı ezer', () => {
    expect(loadConfig({ ...temel, COOKIE_SECURE: 'true' }).guvenliCerez).toBe(true);
    expect(
      loadConfig({ ...temel, NODE_ENV: 'production', COOKIE_SECURE: 'false' }).guvenliCerez,
    ).toBe(false);
    expect(loadConfig({ ...temel, HOST: '0.0.0.0', COOKIE_SECURE: 'false' }).guvenliCerez).toBe(
      false,
    );
  });

  it('true/false dışındaki değer reddedilir', () => {
    expect(() => loadConfig({ ...temel, COOKIE_SECURE: 'evet' })).toThrow(/COOKIE_SECURE/);
  });
});
