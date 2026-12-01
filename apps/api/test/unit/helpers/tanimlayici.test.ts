// tanimlayici(): test kodundaki tek tanımlayıcı birleştirme yolu; kalıbı ve tırnaklamayı doğrular.
import { describe, expect, it } from 'vitest';
import { tanimlayici } from '../../helpers/tanimlayici.js';

describe('tanimlayici', () => {
  it('geçerli adı çift tırnakla sarar', () => {
    expect(tanimlayici('ogrenci_yetkinlik')).toBe('"ogrenci_yetkinlik"');
    expect(tanimlayici('_x1')).toBe('"_x1"');
  });

  it('63 karakterlik adı kabul eder, 64 karakterliği reddeder (PostgreSQL ad sınırı)', () => {
    expect(tanimlayici('a'.repeat(63))).toBe(`"${'a'.repeat(63)}"`);
    expect(() => tanimlayici('a'.repeat(64))).toThrow(/Geçersiz SQL tanımlayıcısı/);
  });

  it.each([
    ['boş', ''],
    ['rakamla başlayan', '1tablo'],
    ['büyük harf', 'Firma'],
    ['boşluk', 'a b'],
    ['çift tırnak', 'a"b'],
    ['noktalı virgül ve ifade', 'firma; DROP TABLE firma'],
    ['şema nitelikli', 'public.firma'],
    ['yorum', 'firma--'],
    ['satır sonu', 'firma\n'],
  ])('enjeksiyon kapısı kapalı: %s reddedilir', (_ad, deger) => {
    expect(() => tanimlayici(deger)).toThrow(/Geçersiz SQL tanımlayıcısı/);
  });
});
