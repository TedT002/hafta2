// Başlatma koruması (sözleşme 8.3): production'da TLS/CA/çerez/host/CORS önkoşulları zorunlu;
// development/test'te loopback dışı HOST asla kabul edilmez. Saf fonksiyonlar: veri tabanı gerekmez.
import { describe, expect, it } from 'vitest';
import {
  CA_ENGEL_MESAJI,
  CORS_ENGEL_MESAJI,
  COOKIE_ENGEL_MESAJI,
  HOST_LISTESI_ENGEL_MESAJI,
  TLS_ENGEL_MESAJI,
  baslatmaEngeli,
  loopbackMu,
} from '../../../src/config/baslatma-korumasi.js';

describe('loopbackMu', () => {
  it.each(['127.0.0.1', '::1', 'localhost', 'LOCALHOST', ' localhost '])(
    '%s loopback sayılır',
    (host) => {
      expect(loopbackMu(host)).toBe(true);
    },
  );

  it.each(['0.0.0.0', '::', '192.168.1.10', '10.0.0.5', 'ornek.example', '127.0.0.2', '[::1]'])(
    '%s loopback sayılmaz',
    (host) => {
      expect(loopbackMu(host)).toBe(false);
    },
  );
});

type EngelGirdisi = Parameters<typeof baslatmaEngeli>[0];

const URETIM_TAMAM: EngelGirdisi = {
  host: '0.0.0.0',
  nodeEnv: 'production',
  databaseSsl: 'verify-full',
  databaseSslCa: '/etc/ssl/ca.pem',
  guvenliCerez: true,
  izinliHostlar: ['api.ornek.example'],
  corsOrigins: ['https://uygulama.ornek.example'],
};

const GELISTIRME: EngelGirdisi = {
  host: '127.0.0.1',
  nodeEnv: 'development',
  databaseSsl: 'disable',
  guvenliCerez: false,
  izinliHostlar: ['localhost'],
  corsOrigins: ['http://localhost:5173'],
};

describe('baslatmaEngeli', () => {
  it.each(['development', 'test'] as const)(
    'NODE_ENV=%s iken loopback dışı HOST (0.0.0.0) reddedilir; production ayarları tam olsa bile',
    (nodeEnv) => {
      const mesaj = baslatmaEngeli({ ...URETIM_TAMAM, nodeEnv });

      expect(mesaj).not.toBeNull();
      expect(mesaj).toContain('HOST=0.0.0.0');
      expect(mesaj).toContain('reddedildi');
    },
  );

  it.each(['127.0.0.1', '::1', 'localhost'])(
    'loopback HOST (%s) development modunda TLS ve çerez önkoşulları olmadan kabul edilir',
    (host) => {
      expect(baslatmaEngeli({ ...GELISTIRME, host })).toBeNull();
    },
  );

  it('production + tüm önkoşullar tamam: ağa açık HOST (0.0.0.0) kabul edilir', () => {
    expect(baslatmaEngeli(URETIM_TAMAM)).toBeNull();
  });

  it.each(['disable', 'require'] as const)('production + DATABASE_SSL=%s reddedilir', (mod) => {
    expect(baslatmaEngeli({ ...URETIM_TAMAM, databaseSsl: mod })).toBe(TLS_ENGEL_MESAJI);
  });

  it('production + DATABASE_SSL_CA yok reddedilir (D4)', () => {
    const caSiz: EngelGirdisi = { ...URETIM_TAMAM };
    delete caSiz.databaseSslCa;
    expect(baslatmaEngeli(caSiz)).toBe(CA_ENGEL_MESAJI);
  });

  it('production + Secure olmayan çerez reddedilir', () => {
    expect(baslatmaEngeli({ ...URETIM_TAMAM, guvenliCerez: false })).toBe(COOKIE_ENGEL_MESAJI);
  });

  it.each([[['localhost', '127.0.0.1', '[::1]']], [['localhost']], [[]]])(
    'production + yalnızca loopback IZINLI_HOSTLAR (%j) reddedilir',
    (izinliHostlar) => {
      expect(baslatmaEngeli({ ...URETIM_TAMAM, izinliHostlar })).toBe(HOST_LISTESI_ENGEL_MESAJI);
    },
  );

  it('production + loopback ve gerçek alan adı karışık IZINLI_HOSTLAR kabul edilir', () => {
    expect(
      baslatmaEngeli({ ...URETIM_TAMAM, izinliHostlar: ['localhost', 'api.ornek.example'] }),
    ).toBeNull();
  });

  it.each([['http://uygulama.ornek.example'], ['https://a.example,http://b.example']])(
    'production + https olmayan CORS_ORIGIN (%s) reddedilir',
    (liste) => {
      expect(baslatmaEngeli({ ...URETIM_TAMAM, corsOrigins: liste.split(',') })).toBe(
        CORS_ENGEL_MESAJI,
      );
    },
  );

  it('birden fazla eksik birlikte raporlanır (satır satır)', () => {
    const mesaj = baslatmaEngeli({
      ...URETIM_TAMAM,
      databaseSsl: 'disable',
      guvenliCerez: false,
    });
    expect(mesaj).toBe(`${TLS_ENGEL_MESAJI}\n${COOKIE_ENGEL_MESAJI}`);
  });

  it('mesajlar Türkçedir ve ilgili değişkeni adlandırır', () => {
    expect(TLS_ENGEL_MESAJI).toContain('DATABASE_SSL=verify-full');
    expect(CA_ENGEL_MESAJI).toContain('DATABASE_SSL_CA');
    expect(COOKIE_ENGEL_MESAJI).toContain('COOKIE_SECURE');
    expect(HOST_LISTESI_ENGEL_MESAJI).toContain('IZINLI_HOSTLAR');
    expect(CORS_ENGEL_MESAJI).toContain('CORS_ORIGIN');
  });
});
