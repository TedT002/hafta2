import { describe, expect, it } from 'vitest';
import { girisYoluMu } from '../../src/middleware/csrf.js';

// Express (strict routing kapalı) harf ve sondaki '/' farkını yok sayar; denetim de aynısını yapmalı.
describe('girisYoluMu', () => {
  it.each([
    '/api/v1/oturum/giris',
    '/api/v1/Oturum/giris',
    '/API/V1/OTURUM/GIRIS',
    '/api/v1/oturum/giris/',
    '/api/v1/Oturum/giris//',
  ])('%s giriş yoludur', (yol) => {
    expect(girisYoluMu(yol)).toBe(true);
  });

  it.each([
    '/api/v1/oturum/cikis',
    '/api/v1/oturum/giris/x',
    '/api/v1/oturum',
    '/api/v1/firmalar',
    '/x/api/v1/oturum/giris',
  ])('%s giriş yolu değildir', (yol) => {
    expect(girisYoluMu(yol)).toBe(false);
  });
});
