// Ad normalleştirme (adNormallestir / adMetni) ve şemalara bağlanışı.
import { describe, expect, it } from 'vitest';
import { MESAJ } from '../../../src/errors/messages.js';
import {
  firmaGuncellemeSemasi,
  firmaKayitSemasi,
} from '../../../src/modules/firma/firma.schemas.js';
import {
  yetkinlikGuncellemeSemasi,
  yetkinlikOlusturSemasi,
} from '../../../src/modules/yetkinlik/yetkinlik.schemas.js';
import { adMetni, adNormallestir } from '../../../src/validation/ortak.js';

const GECERLI_FIRMA = {
  kullanici_adi: 'firma.ornek',
  eposta: 'ik@ornek.example',
  sifre: 'GucluParola123',
  ad: 'Örnek A.Ş.',
};

describe('adNormallestir', () => {
  it.each([
    ['  Acme   Yazılım  ', 'Acme Yazılım'],
    ['Acme\u00a0Yazılım', 'Acme Yazılım'],
    ['Acme\u2003\u2009Yazılım', 'Acme Yazılım'],
    ['Acme\u3000Yazılım', 'Acme Yazılım'],
    ['\uff21cme', 'Acme'],
    ['\ufb01rma', 'firma'],
    ['é', 'é'],
  ])('%j -> %j', (girdi, beklenen) => {
    expect(adNormallestir(girdi)).toBe(beklenen);
  });

  it('idempotenttir', () => {
    const bir = adNormallestir('  \uff21cme\u00a0\u00a0A.Ş. ');
    expect(adNormallestir(bir)).toBe(bir);
  });
});

describe('adMetni şeması', () => {
  const sema = adMetni(10);

  it('normalleştirilmiş değeri döndürür', () => {
    expect(sema.parse(' A\u00a0\u00a0B ')).toBe('A B');
  });

  it.each([
    '\u200b',
    '\u200e',
    '\u202e',
    '\u2066',
    '\u2069',
    '\ufeff',
    '\u00ad',
    '\u034f',
    '\ufe0f',
    '\u3164',
    '\u2800',
  ])('görünmez/biçim karakterini (U+%#x) reddeder', (karakter) => {
    const sonuc = sema.safeParse(`Ab${karakter}c`);
    expect(sonuc.success).toBe(false);
    expect(sonuc.error?.issues[0]?.message).toBe(MESAJ.alan.gecersizKarakter);
  });

  it('uzunluk sınırını normalleştirilmiş değere uygular', () => {
    expect(sema.safeParse('a'.repeat(10)).success).toBe(true);
    expect(sema.safeParse('a'.repeat(11)).success).toBe(false);
    // Çift boşluk tek boşluğa iner: 10 karakter olur ve kabul edilir.
    expect(sema.safeParse('aaaa  aaaa  ').success).toBe(true);
    // NFKC genişletmesi: "\u337f" 4 karakter ("株式会社") olur; sınır sonuca bakar.
    expect(adMetni(3).safeParse('\u337f').success).toBe(false);
  });

  it('boş ve yalnız boşluk içeren değeri reddeder', () => {
    expect(sema.safeParse('').success).toBe(false);
    expect(sema.safeParse(' \u00a0 ').success).toBe(false);
  });

  it('metin olmayan girdiyi reddeder', () => {
    expect(sema.safeParse(5).success).toBe(false);
  });
});

describe('şemalara bağlanış', () => {
  it('firma kaydı: ad normalleştirilir', () => {
    const sonuc = firmaKayitSemasi.parse({ ...GECERLI_FIRMA, ad: 'Örnek\u00a0\u00a0A.Ş.' });
    expect(sonuc.ad).toBe('Örnek A.Ş.');
  });

  it('firma güncelleme: ad normalleştirilir, görünmez karakter reddedilir', () => {
    expect(firmaGuncellemeSemasi.parse({ ad: ' A  B ' })).toEqual({ ad: 'A B' });
    expect(firmaGuncellemeSemasi.safeParse({ ad: 'A\u200bB' }).success).toBe(false);
  });

  it('yetkinlik oluşturma/güncelleme: ad normalleştirilir', () => {
    expect(yetkinlikOlusturSemasi.parse({ ad: 'Type\u00a0 Script', kategori_id: 1 }).ad).toBe(
      'Type Script',
    );
    expect(yetkinlikGuncellemeSemasi.parse({ ad: ' Go  Lang' })).toEqual({ ad: 'Go Lang' });
    expect(yetkinlikOlusturSemasi.safeParse({ ad: 'Go\u202eLang', kategori_id: 1 }).success).toBe(
      false,
    );
  });
});
