import { describe, expect, it } from 'vitest';
import { cerezOku } from '../../src/modules/oturum/cerez.js';
import {
  csrfTokenTuret,
  sabitSureliEsitMi,
  tokenBicimiGecerliMi,
  tokenOzeti,
  tokenUret,
} from '../../src/modules/oturum/token.js';

describe('oturum token', () => {
  it('256 bit rastgele, base64url 43 karakter, her çağrıda farklı', () => {
    const a = tokenUret();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenBicimiGecerliMi(a)).toBe(true);
    expect(tokenUret()).not.toBe(a);
  });

  it('biçim denetimi bozuk değerleri eler', () => {
    for (const kotu of [
      '',
      'kisa',
      'A'.repeat(42),
      'A'.repeat(44),
      `${'A'.repeat(42)}=`,
      `${'A'.repeat(42)} `,
    ]) {
      expect(tokenBicimiGecerliMi(kotu)).toBe(false);
    }
  });

  it("özet 32 bayt ve belirlenimcidir; CSRF token'ı token'dan farklı ve özetten türetilemez biçimde ayrıdır", () => {
    const t = tokenUret();
    expect(tokenOzeti(t)).toHaveLength(32);
    expect(tokenOzeti(t).equals(tokenOzeti(t))).toBe(true);
    expect(csrfTokenTuret(t)).toBe(csrfTokenTuret(t));
    expect(csrfTokenTuret(t)).not.toBe(t);
    expect(csrfTokenTuret(t)).not.toBe(tokenOzeti(t).toString('base64url'));
    expect(csrfTokenTuret(t)).not.toBe(csrfTokenTuret(tokenUret()));
  });

  it('sabit süreli karşılaştırma: eşit true, farklı ve farklı uzunluk false', () => {
    expect(sabitSureliEsitMi('abc', 'abc')).toBe(true);
    expect(sabitSureliEsitMi('abc', 'abd')).toBe(false);
    expect(sabitSureliEsitMi('abc', 'abcd')).toBe(false);
  });
});

describe('cerezOku', () => {
  const istek = (cookie?: string) => ({ headers: cookie === undefined ? {} : { cookie } });

  it('yalnızca oturum çerezini okur', () => {
    expect(cerezOku(istek('a=1; oturum=xyz; b=2'), false)).toBe('xyz');
    expect(cerezOku(istek('__Host-oturum=xyz'), false)).toBeUndefined();
    expect(cerezOku(istek('__Host-oturum=xyz'), true)).toBe('xyz');
    expect(cerezOku(istek('oturum=xyz'), true)).toBeUndefined();
  });

  it('başlık yok, boş değer veya yinelenen çerez: undefined', () => {
    expect(cerezOku(istek(), false)).toBeUndefined();
    expect(cerezOku(istek('oturum='), false)).toBeUndefined();
    expect(cerezOku(istek('oturum=a; oturum=b'), false)).toBeUndefined();
  });
});
