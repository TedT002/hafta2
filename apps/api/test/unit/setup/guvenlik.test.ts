// Test kurulumu güvenlik kapıları: DROP DATABASE öncesi yerel sunucu ve DATABASE_URL'den farklılık.
import { describe, expect, it } from 'vitest';
import { AdCozumlemeHatasi, kurulumEngeli, veritabaniAdi } from '../../setup/guvenlik.js';

const GELISTIRME = 'postgresql://u:p@localhost:5432/staj_yetkinlik';

function engel(testUrl: string, databaseUrl: string | undefined = GELISTIRME): string | null {
  return kurulumEngeli(new URL(testUrl), databaseUrl);
}

describe('kurulumEngeli', () => {
  it.each([
    'postgresql://u:p@localhost:5432/staj_yetkinlik_test',
    'postgresql://u:p@127.0.0.1:55435/staj_yetkinlik_test',
    'postgresql://u:p@[::1]:5432/staj_yetkinlik_test',
  ])('yerel sunucudaki ayrı test veri tabanı kabul edilir (%s)', (url) => {
    expect(engel(url)).toBeNull();
  });

  it('CI senaryosu: servis konteyneri localhost üzerinden, DATABASE_URL tanımsız → engel yok', () => {
    expect(
      engel('postgresql://postgres:postgres@localhost:5432/staj_yetkinlik_test', undefined),
    ).toBeNull();
  });

  it.each([
    'postgresql://u:p@db.ornek.example:5432/staj_yetkinlik_test',
    'postgresql://u:p@10.0.0.5:5432/staj_yetkinlik_test',
    'postgresql://u:p@0.0.0.0:5432/staj_yetkinlik_test',
  ])('uzak sunucu reddedilir (%s)', (url) => {
    expect(engel(url)).toContain('yerel');
  });

  it.each([
    'host=uzak.example',
    'hostaddr=10.0.0.5',
    'port=1',
    'dbname=staj_yetkinlik',
    'user=x',
    'options=-c%20x=1',
    'service=s',
  ])('izin listesi dışı sorgu parametresi (%s) reddedilir', (parametre) => {
    const mesaj = engel(`postgresql://u:p@localhost/staj_yetkinlik_test?${parametre}`);
    expect(mesaj).toContain('sorgu parametresine izin verilmez');
  });

  it('sslmode ve application_name izinlidir', () => {
    expect(
      engel('postgresql://u:p@localhost/staj_yetkinlik_test?sslmode=disable&application_name=ci'),
    ).toBeNull();
  });

  it('boş port PGPORT değerine düşer; aynı veri tabanı kontrolü buna göre yapılır', () => {
    const eski = process.env.PGPORT;
    process.env.PGPORT = '6543';
    try {
      expect(
        engel(
          'postgresql://u:p@localhost/staj_yetkinlik_test',
          'postgresql://u:p@localhost:6543/staj_yetkinlik_test',
        ),
      ).toContain('aynı');
      expect(
        engel(
          'postgresql://u:p@localhost/staj_yetkinlik_test',
          'postgresql://u:p@localhost:5432/staj_yetkinlik_test',
        ),
      ).toBeNull();
    } finally {
      if (eski === undefined) delete process.env.PGPORT;
      else process.env.PGPORT = eski;
    }
  });

  it('DATABASE_URL ile aynı veri tabanı reddedilir (localhost ile 127.0.0.1 eşdeğer, varsayılan port 5432)', () => {
    const ayni = 'postgresql://u:p@127.0.0.1/staj_yetkinlik_test';
    expect(engel(ayni, 'postgresql://x:y@localhost:5432/staj_yetkinlik_test')).toContain('aynı');
  });

  it('aynı veri tabanı adı ama farklı port farklı sunucudur → kabul', () => {
    expect(
      engel(
        'postgresql://u:p@localhost:55435/staj_yetkinlik_test',
        'postgresql://u:p@localhost:5432/staj_yetkinlik_test',
      ),
    ).toBeNull();
  });

  it('mesaj bağlantı bilgisini (parola) içermez', () => {
    const mesaj = engel('postgresql://u:GIZLI-PAROLA@db.ornek.example/staj_yetkinlik_test');
    expect(mesaj).not.toContain('GIZLI-PAROLA');
    expect(
      engel('postgresql://u:GIZLI@localhost/a_test', 'postgresql://u:GIZLI@localhost/a_test'),
    ).not.toContain('GIZLI');
  });

  it('hatalı yüzde kodlamalı veri tabanı adı URIError değil Türkçe kapı hatası verir (fail-closed)', () => {
    expect(engel('postgresql://u:p@localhost/staj_%E0%A4%A_test')).toContain('yüzde kodlaması');
    expect(
      engel(
        'postgresql://u:p@localhost/staj_yetkinlik_test',
        'postgresql://u:p@localhost/staj_%E0%A4%A',
      ),
    ).toContain('yüzde kodlaması');
    expect(() => veritabaniAdi(new URL('postgresql://u:p@localhost/%E0%A4%A'))).toThrow(
      AdCozumlemeHatasi,
    );
  });

  it('DATABASE_URL ayrıştırılamazsa veya boşsa karşılaştırma atlanır', () => {
    expect(engel('postgresql://u:p@localhost/staj_yetkinlik_test', 'bozuk')).toBeNull();
    expect(engel('postgresql://u:p@localhost/staj_yetkinlik_test', '')).toBeNull();
  });
});

// Güvenlik denetimi D-2: protokol denetimi. Yalnızca postgres:/postgresql: kabul edilir.
describe('kurulumEngeli: protokol', () => {
  it.each(['postgres', 'postgresql'])('%s: protokolü kabul edilir', (protokol) => {
    expect(engel(`${protokol}://u:p@localhost:5432/staj_yetkinlik_test`)).toBeNull();
  });

  it.each(['mysql', 'http', 'https', 'ws', 'redis', 'ftp'])(
    '%s: protokolü reddedilir (localhost ve _test adı doğru olsa bile)',
    (protokol) => {
      const sonuc = engel(`${protokol}://u:p@localhost:5432/staj_yetkinlik_test`);
      expect(sonuc).toContain('protokol');
      // Mesaja parola yazılmaz.
      expect(sonuc).not.toContain(':p@');
    },
  );
});
