// SQL yardımcıları (sözleşme 3.3): LIKE kaçışı ve whitelist tabanlı SET üretimi.
import { describe, expect, it } from 'vitest';
import { buildSetClause, escapeLike } from '../../../src/db/sql-helpers.js';

describe('escapeLike', () => {
  it('yüzde işaretini ters eğik çizgi ile kaçırır (joker değil, düz karakter)', () => {
    expect(escapeLike('%')).toBe('\\%');
    expect(escapeLike('%51 indirim')).toBe('\\%51 indirim');
  });

  it('alt çizgiyi kaçırır (tek karakter joker değil)', () => {
    expect(escapeLike('_')).toBe('\\_');
    expect(escapeLike('Node_JS')).toBe('Node\\_JS');
  });

  it('ters eğik çizginin kendisini kaçırır (kaçış dizisi bozulmaz)', () => {
    expect(escapeLike('\\')).toBe('\\\\');
    expect(escapeLike('a\\%b')).toBe('a\\\\\\%b');
  });

  it('joker içermeyen metni değiştirmez', () => {
    expect(escapeLike("' OR '1'='1")).toBe("' OR '1'='1");
    expect(escapeLike('Python')).toBe('Python');
  });
});

describe('buildSetClause', () => {
  const sutunlar = { ad: 'ad', sehir: 'sehir', aciklama: 'aciklama' } as const;

  it('yalnızca whitelist anahtarlarından SET listesi üretir ve parametreleri başlangıç indeksinden numaralandırır', () => {
    const sonuc = buildSetClause({ ad: 'Yeni Ad', sehir: 'İzmir' }, sutunlar, 2);

    expect(sonuc.clause).toBe('ad = $2, sehir = $3');
    expect(sonuc.values).toEqual(['Yeni Ad', 'İzmir']);
  });

  it('undefined değerleri atlar (PATCH: gönderilmeyen alan değişmez)', () => {
    const sonuc = buildSetClause({ ad: undefined, sehir: 'Ankara' }, sutunlar, 2);

    expect(sonuc.clause).toBe('sehir = $2');
    expect(sonuc.values).toEqual(['Ankara']);
  });

  it('null değerini yazar (nullable alanı temizlemek için)', () => {
    const sonuc = buildSetClause({ aciklama: null }, sutunlar, 2);

    expect(sonuc.clause).toBe('aciklama = $2');
    expect(sonuc.values).toEqual([null]);
  });

  it('whitelist dışındaki anahtarda hata fırlatır (mass assignment ve SQL enjeksiyonu engellenir)', () => {
    expect(() => buildSetClause({ rol: 'koordinator' }, sutunlar, 2)).toThrow(
      'izin verilmeyen alan anahtarı: rol',
    );
  });

  it('Object prototipinden gelen anahtarları (ör. constructor) whitelist saymaz', () => {
    expect(() => buildSetClause({ constructor: 'x' }, sutunlar, 2)).toThrow(
      'izin verilmeyen alan anahtarı',
    );
  });

  it('SET ifadesine girecek alan yoksa hata verir (programlama hatası koruması)', () => {
    expect(() => buildSetClause({ ad: undefined }, sutunlar, 2)).toThrow(
      'en az bir güncellenecek alan gerekir',
    );
  });

  it('sütun adı kullanıcı girdisinden değil, eşlemeden gelir', () => {
    const eslemeli = { ad: 'gizli_sutun' } as const;
    const sonuc = buildSetClause({ ad: 'deger' }, eslemeli, 2);

    expect(sonuc.clause).toBe('gizli_sutun = $2');
  });
});
