import { describe, expect, it } from 'vitest';
import { SabitPencereSayaci, ipAnahtari } from '../../src/middleware/hiz-siniri.js';

describe('SabitPencereSayaci', () => {
  const ayar = { adet: 3, pencereMs: 10_000 };

  it('sınıra kadar izin verir, aşımda reddeder ve kalan süreyi saniye olarak döner', () => {
    let t = 0;
    const sayac = new SabitPencereSayaci(ayar, () => t);
    expect([1, 2, 3].map(() => sayac.dene('ip').izinli)).toEqual([true, true, true]);
    t = 4_000;
    expect(sayac.dene('ip')).toEqual({ izinli: false, beklemeSaniye: 6 });
  });

  it('pencere bitince sayaç sıfırlanır; anahtarlar bağımsızdır', () => {
    let t = 0;
    const sayac = new SabitPencereSayaci(ayar, () => t);
    for (let i = 0; i < 5; i++) sayac.dene('a');
    expect(sayac.dene('b').izinli).toBe(true);
    t = 10_000;
    expect(sayac.dene('a').izinli).toBe(true);
  });

  it('bellek üst sınırı: dolunca süresi geçenler temizlenir; yine doluysa EN ESKİ anahtar atılır (fail-open değil, DoS yok)', () => {
    let t = 0;
    const sayac = new SabitPencereSayaci(ayar, () => t, 2);
    sayac.dene('a');
    t = 1;
    sayac.dene('b');
    t = 2;
    // Hepsi geçerli pencerede: yeni anahtar kabul edilir, en eski ('a') atılır; bellek sınırı aşılmaz.
    expect(sayac.dene('c').izinli).toBe(true);
    expect(sayac.anahtarSayisi).toBe(2);
    // 'b' sayacı korunur (sınıra kadar sayılır), 'a' sıfırdan başlar.
    for (let i = 0; i < 2; i++) sayac.dene('b');
    expect(sayac.dene('b').izinli).toBe(false);
    expect(sayac.dene('a').izinli).toBe(true);
  });

  it('süresi geçenler önce temizlenir; geçerli sayaçlar korunur', () => {
    let t = 0;
    const sayac = new SabitPencereSayaci(ayar, () => t, 2);
    sayac.dene('a');
    t = 9_000;
    sayac.dene('b');
    t = 10_000; // 'a' süresi doldu, 'b' geçerli
    sayac.dene('c');
    expect(sayac.anahtarSayisi).toBe(2);
    for (let i = 0; i < 2; i++) sayac.dene('b');
    expect(sayac.dene('b').izinli).toBe(false);
  });
});

describe('ipAnahtari', () => {
  it('IPv4 ve IPv4-mapped adresler IPv4 olarak anahtarlanır', () => {
    expect(ipAnahtari('203.0.113.7')).toBe('203.0.113.7');
    expect(ipAnahtari('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(ipAnahtari('::FFFF:203.0.113.7')).toBe('203.0.113.7');
  });

  it('IPv6 adresleri /64 önekine indirgenir: aynı blok tek anahtar, farklı blok farklı anahtar', () => {
    const a = ipAnahtari('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    expect(a).toBe('2001:db8:1:2::/64');
    expect(ipAnahtari('2001:db8:1:2::1')).toBe(a);
    expect(ipAnahtari('2001:0db8:0001:0002:0:0:0:ffff')).toBe(a);
    expect(ipAnahtari('2001:db8:1:3::1')).not.toBe(a);
    expect(ipAnahtari('::1')).toBe('0:0:0:0::/64');
    expect(ipAnahtari('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  });

  it('çözümlenemeyen değer olduğu gibi kalır', () => {
    expect(ipAnahtari('bilinmiyor')).toBe('bilinmiyor');
    expect(ipAnahtari('1:2:3')).toBe('1:2:3');
  });
});
