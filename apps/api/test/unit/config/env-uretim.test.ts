// #22 ortam değişkenleri: DATABASE_SSL, DATABASE_SSL_CA, RAPOR_HIZ_SINIRI (sözleşme 8.2).
import { describe, expect, it } from 'vitest';
import { KonfigurasyonHatasi, loadConfig } from '../../../src/config/env.js';

const URL_ = 'postgresql://staj_app:gizli-parola@localhost:5432/staj_yetkinlik';

describe('DATABASE_SSL', () => {
  it('verilmezse disable; CA yok', () => {
    const ayar = loadConfig({ DATABASE_URL: URL_ });
    expect(ayar.databaseSsl).toBe('disable');
    expect(ayar.databaseSslCa).toBeUndefined();
  });

  it.each(['disable', 'require', 'verify-full'] as const)('%s kabul edilir', (mod) => {
    expect(loadConfig({ DATABASE_URL: URL_, DATABASE_SSL: mod }).databaseSsl).toBe(mod);
  });

  it('geçersiz mod yalnızca anahtar adıyla reddedilir', () => {
    try {
      loadConfig({ DATABASE_URL: URL_, DATABASE_SSL: 'verify-ca' });
      expect.unreachable();
    } catch (hata) {
      expect(hata).toBeInstanceOf(KonfigurasyonHatasi);
      expect((hata as KonfigurasyonHatasi).anahtarlar).toEqual(['DATABASE_SSL']);
      expect((hata as Error).message).not.toContain('gizli-parola');
    }
  });

  it('DATABASE_SSL_CA verify-full ile okunur; başka modla tutarsızlık reddedilir', () => {
    const ayar = loadConfig({
      DATABASE_URL: URL_,
      DATABASE_SSL: 'verify-full',
      DATABASE_SSL_CA: '/etc/ssl/ca.pem',
    });
    expect(ayar.databaseSslCa).toBe('/etc/ssl/ca.pem');
    expect(() =>
      loadConfig({ DATABASE_URL: URL_, DATABASE_SSL: 'require', DATABASE_SSL_CA: '/ca.pem' }),
    ).toThrow(KonfigurasyonHatasi);
  });
});

describe('RAPOR_HIZ_SINIRI', () => {
  it('varsayılan 60; geçerli değer okunur; aralık dışı reddedilir', () => {
    expect(loadConfig({ DATABASE_URL: URL_ }).raporHizSiniri).toBe(60);
    expect(loadConfig({ DATABASE_URL: URL_, RAPOR_HIZ_SINIRI: '120' }).raporHizSiniri).toBe(120);
    for (const kotu of ['0', 'abc', '100001']) {
      expect(() => loadConfig({ DATABASE_URL: URL_, RAPOR_HIZ_SINIRI: kotu })).toThrow(
        KonfigurasyonHatasi,
      );
    }
  });
});

describe('DATABASE_URL TLS sorgu parametreleri (Y1)', () => {
  it.each([
    'ssl=false',
    'sslmode=disable',
    'SSLMODE=require',
    'sslrootcert=/tmp/x.pem',
    'sslcert=/tmp/c.pem',
    'sslkey=/tmp/k.pem',
    'sslnegotiation=direct',
    'uselibpqcompat=true',
    'options=-c%20search_path%3Devil',
    'application_name=x&sslmode=verify-full',
  ])('%s reddedilir; yalnızca anahtar adı raporlanır, parola sızmaz', (sorgu) => {
    try {
      loadConfig({ DATABASE_URL: `${URL_}?${sorgu}` });
      expect.unreachable();
    } catch (hata) {
      expect(hata).toBeInstanceOf(KonfigurasyonHatasi);
      expect((hata as KonfigurasyonHatasi).anahtarlar).toEqual(['DATABASE_URL']);
      expect((hata as Error).message).not.toContain('gizli-parola');
    }
  });

  it('zararsız parametre (application_name) kabul edilir', () => {
    expect(loadConfig({ DATABASE_URL: `${URL_}?application_name=x` }).databaseUrl).toContain(
      'application_name',
    );
  });

  it('production ortamında da reddedilir (tüm ortamlar)', () => {
    expect(() =>
      loadConfig({ DATABASE_URL: `${URL_}?sslmode=disable`, NODE_ENV: 'production' }),
    ).toThrow(KonfigurasyonHatasi);
  });
});

describe('TRUST_PROXY (O2)', () => {
  const al = (deger?: string) =>
    loadConfig({ DATABASE_URL: URL_, ...(deger !== undefined && { TRUST_PROXY: deger }) })
      .trustProxy;

  it('verilmezse kapalı', () => {
    expect(al()).toBe(false);
  });

  it('hop sayısı: 1 → 1; 0 → kapalı', () => {
    expect(al('1')).toBe(1);
    expect(al('2')).toBe(2);
    expect(al('0')).toBe(false);
  });

  it('IP/CIDR listesi okunur', () => {
    expect(al('10.0.0.0/8, 192.168.1.5,::1,fd00::/8')).toEqual([
      '10.0.0.0/8',
      '192.168.1.5',
      '::1',
      'fd00::/8',
    ]);
  });

  it.each([
    'true',
    'false',
    'loopback',
    '11',
    '-1',
    '10.0.0.0/33',
    'fd00::/129',
    '1.2.3',
    'a/b/c',
    ',',
  ])('%s reddedilir', (kotu) => {
    expect(() => al(kotu)).toThrow(KonfigurasyonHatasi);
  });
});
