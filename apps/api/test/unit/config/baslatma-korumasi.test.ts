// Başlatma koruması: üretim önkoşulları tamamlanmadan loopback dışı HOST ve production reddedilir.
import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_ENGEL_MESAJI,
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

describe('baslatmaEngeli (üretim önkoşulları tamamlanmadı)', () => {
  it.each(['development', 'test'] as const)(
    'NODE_ENV=%s iken loopback dışı HOST (0.0.0.0) reddedilir; mesaj Türkçe ve HOST değerini içerir',
    (nodeEnv) => {
      const mesaj = baslatmaEngeli({ host: '0.0.0.0', nodeEnv }, false);

      expect(mesaj).not.toBeNull();
      expect(mesaj).toContain('HOST=0.0.0.0');
      expect(mesaj).toContain('loopback');
      expect(mesaj).toContain('reddedildi');
    },
  );

  it('NODE_ENV hiç verilmediğinde (varsayılan development) 0.0.0.0 yine reddedilir', () => {
    expect(baslatmaEngeli({ host: '0.0.0.0', nodeEnv: 'development' }, false)).not.toBeNull();
  });

  it.each(['127.0.0.1', '::1', 'localhost'])(
    'loopback HOST (%s) development modunda kabul edilir',
    (host) => {
      expect(baslatmaEngeli({ host, nodeEnv: 'development' }, false)).toBeNull();
    },
  );

  it('production, HOST loopback olsa da reddedilir', () => {
    expect(baslatmaEngeli({ host: '127.0.0.1', nodeEnv: 'production' }, false)).toBe(
      PRODUCTION_ENGEL_MESAJI,
    );
  });

  it('üretim önkoşulları tamamlandıysa engel yoktur', () => {
    expect(baslatmaEngeli({ host: '0.0.0.0', nodeEnv: 'production' }, true)).toBeNull();
  });

  it('varsayılan davranış (önkoşullar hâlâ eksik): 0.0.0.0 reddedilir', () => {
    expect(baslatmaEngeli({ host: '0.0.0.0', nodeEnv: 'development' })).not.toBeNull();
  });
});
