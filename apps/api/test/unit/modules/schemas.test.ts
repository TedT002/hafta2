// zod şemaları (sözleşme 8.2): geçerli örnek, zorunlu eksik, sınır değerleri (50/51, 72/73 bayt,
// 100/101 limit), bilinmeyen alan, null kabul/red kuralları ve tarih takvim kontrolü.
// Hata alanları, gerçek istekteki gibi zodHatasiniAlanlaraCevir ile çevrilerek denetlenir.
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import {
  firmaGuncellemeSemasi,
  firmaKayitSemasi,
  firmaListeSorgusu,
} from '../../../src/modules/firma/firma.schemas.js';
import { sayfalamaSorgusu, takvimTarihiMi } from '../../../src/validation/ortak.js';
import {
  yetkinlikGuncellemeSemasi,
  yetkinlikListeSorgusu,
  yetkinlikOlusturSemasi,
} from '../../../src/modules/yetkinlik/yetkinlik.schemas.js';
import {
  stajGuncellemeSemasi,
  stajListeSorgusu,
  stajOlusturSemasi,
} from '../../../src/modules/staj/staj.schemas.js';
import {
  beklentiEkleSemasi,
  beklentiGuncellemeSemasi,
  pozisyonAramaSorgusu,
  pozisyonGuncellemeSemasi,
  pozisyonOlusturSemasi,
} from '../../../src/modules/pozisyon/pozisyon.schemas.js';
import { ogrenciFiltreSorgusu } from '../../../src/modules/ogrenci/ogrenci.schemas.js';
import { zodHatasiniAlanlaraCevir } from '../../../src/middleware/validate.js';
import { MESAJ, enAzKarakter, enFazlaKarakter } from '../../../src/errors/messages.js';

// Başarılıysa boş nesne, başarısızsa alan → mesaj sözlüğü.
function hatalar(sema: ZodType, girdi: unknown): Record<string, string> {
  const sonuc = sema.safeParse(girdi);
  return sonuc.success ? {} : zodHatasiniAlanlaraCevir(sonuc.error);
}

function gecerliMi(sema: ZodType, girdi: unknown): boolean {
  return sema.safeParse(girdi).success;
}

const GECERLI_FIRMA = {
  kullanici_adi: 'ornek.kullanici',
  eposta: 'kullanici@ornek.example',
  sifre: 'GucluSifre1',
  ad: 'Örnek Yazılım A.Ş.',
};

describe('firmaKayitSemasi (sözleşme 4.1.3)', () => {
  it('zorunlu alanlar tam ise geçerlidir; opsiyonel alanlar yoksa kabul edilir', () => {
    expect(gecerliMi(firmaKayitSemasi, GECERLI_FIRMA)).toBe(true);
  });

  it('zorunlu ad eksikse "Bu alan zorunludur" mesajı alan anahtarıyla döner', () => {
    const eksik: Partial<typeof GECERLI_FIRMA> = { ...GECERLI_FIRMA };
    delete eksik.ad;

    expect(hatalar(firmaKayitSemasi, eksik)).toEqual({ ad: MESAJ.alan.zorunlu });
  });

  it('kullanici_adi: 50 karakter kabul, 51 karakter reddedilir (sınır)', () => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: 'a'.repeat(50) })).toBe(
      true,
    );
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: 'a'.repeat(51) })).toEqual({
      kullanici_adi: enFazlaKarakter(50),
    });
  });

  it('kullanici_adi: 3 karakter kabul, 2 karakter reddedilir (alt sınır)', () => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: 'abc' })).toBe(true);
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: 'ab' })).toEqual({
      kullanici_adi: enAzKarakter(3),
    });
  });

  it.each(['ali.veli', 'ali_veli', 'ali-veli', 'a1b2c3', 'a_b', 'a-b', 'a.b.c', 'a_.b'])(
    'kullanici_adi izin listesine uyan "%s" kabul edilir',
    (ad) => {
      expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: ad })).toBe(true);
    },
  );

  it.each([
    ['Ali', 'büyük harf'],
    ['ali veli', 'boşluk'],
    ['ali@veli', '@ işareti'],
    ['irem\u015f', 'Türkçe harf (ş)'],
    ['ali\u0131', 'noktasız ı'],
    ['\u0430li', 'Kiril "а" (Latin a taklidi)'],
    ['ali/veli', 'eğik çizgi'],
    ['ali\u200bveli', 'sıfır genişlikli boşluk'],
    ['ali\u202eveli', 'yön değiştirme (RLO)'],
    ['ali\nveli', 'satır sonu'],
    ['ali😀', 'emoji'],
    ['.ali', 'noktayla başlıyor'],
    ['ali.', 'noktayla bitiyor'],
    ['_ali', 'alt çizgiyle başlıyor'],
    ['ali-', 'tireyle bitiyor'],
    ['a..b', 'ardışık nokta'],
    ['...', 'yalnızca noktalar'],
    ['___', 'yalnızca alt çizgiler'],
  ])('kullanici_adi "%s" reddedilir: %s', (ad) => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: ad })).toEqual({
      kullanici_adi: MESAJ.alan.kullaniciAdiKarakter,
    });
  });

  it('kullanici_adi trim edilir; boşluktan oluşan değer boş sayılır', () => {
    const sonuc = firmaKayitSemasi.parse({ ...GECERLI_FIRMA, kullanici_adi: '  ornek  ' });
    expect(sonuc.kullanici_adi).toBe('ornek');
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: '   ' })).toEqual({
      kullanici_adi: MESAJ.alan.bosOlamaz,
    });
  });

  it('zorunlu metin alanına null gönderilirse "Bu alan boş olamaz" döner', () => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: null })).toEqual({
      kullanici_adi: MESAJ.alan.bosOlamaz,
    });
  });

  it('ad: 150 karakter kabul, 151 reddedilir (sınır)', () => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, ad: 'a'.repeat(150) })).toBe(true);
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, ad: 'a'.repeat(151) })).toHaveProperty(
      'ad',
    );
  });

  it('eposta biçimsizse Türkçe e-posta mesajı döner', () => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, eposta: 'gecersiz-eposta' })).toEqual({
      eposta: MESAJ.alan.eposta,
    });
  });

  it('eposta 255 karakteri aşarsa reddedilir', () => {
    const uzun = `${'a'.repeat(246)}@ornek.example`;
    expect(uzun.length).toBeGreaterThan(255);
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, eposta: uzun })).toHaveProperty('eposta');
  });

  it('sifre: 7 karakter reddedilir, 8 karakter kabul edilir (sınır)', () => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, sifre: 'abcdefg' })).toEqual({
      sifre: MESAJ.alan.sifreKisa,
    });
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, sifre: 'abcdefgh' })).toBe(true);
  });

  it('sifre trim edilmez: baştaki ve sondaki boşluk parolanın parçasıdır', () => {
    const sonuc = firmaKayitSemasi.parse({ ...GECERLI_FIRMA, sifre: '  abcdef  ' });
    expect(sonuc.sifre).toBe('  abcdef  ');
  });

  it('sifre: ASCII 72 bayt kabul, 73 bayt reddedilir (bcrypt sınırı)', () => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, sifre: 'a'.repeat(72) })).toBe(true);
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, sifre: 'a'.repeat(73) })).toEqual({
      sifre: MESAJ.alan.sifreUzun,
    });
  });

  it('sifre: bayt sınırı karakter sayısıyla değil UTF-8 bayt sayısıyla denetlenir', () => {
    // 'ş' UTF-8 ile 2 bayttır: 36 karakter = 72 bayt (kabul), 37 karakter = 74 bayt (red).
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, sifre: 'ş'.repeat(36) })).toBe(true);
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, sifre: 'ş'.repeat(37) })).toEqual({
      sifre: MESAJ.alan.sifreUzun,
    });
  });

  it('sehir ve aciklama: boş (trim sonrası) değer null olarak normalize edilir', () => {
    const sonuc = firmaKayitSemasi.parse({ ...GECERLI_FIRMA, sehir: '   ', aciklama: '' });
    expect(sonuc.sehir).toBeNull();
    expect(sonuc.aciklama).toBeNull();
  });

  it('sehir: 50 kabul, 51 reddedilir (sınır)', () => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, sehir: 'a'.repeat(50) })).toBe(true);
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, sehir: 'a'.repeat(51) })).toHaveProperty(
      'sehir',
    );
  });

  it('web_sitesi: http/https kabul; düz alan adı ve ftp reddedilir; boş null olur', () => {
    expect(
      gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: 'https://ornek.example' }),
    ).toBe(true);
    expect(
      gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: 'http://ornek.example' }),
    ).toBe(true);
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: 'ornek.example' })).toEqual({
      web_sitesi: MESAJ.alan.webAdresi,
    });
    expect(
      hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: 'ftp://ornek.example' }),
    ).toHaveProperty('web_sitesi');
    expect(firmaKayitSemasi.parse({ ...GECERLI_FIRMA, web_sitesi: '' }).web_sitesi).toBeNull();
  });

  it('web_sitesi: 255 karakteri aşarsa reddedilir', () => {
    const uzun = `https://${'a'.repeat(250)}.example`;
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: uzun })).toHaveProperty(
      'web_sitesi',
    );
  });

  it('aciklama: 5000 kabul, 5001 reddedilir (uygulama sınırı)', () => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, aciklama: 'a'.repeat(5000) })).toBe(
      true,
    );
    expect(
      hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, aciklama: 'a'.repeat(5001) }),
    ).toHaveProperty('aciklama');
  });

  it.each([
    ['sektor_id', 3],
    ['rol', 'firma'],
    ['aktif_mi', true],
    ['sifre_hash', '$2b$10$x'],
  ])(
    'bilinmeyen alan %s "Bu alan kabul edilmez" ile reddedilir (mass assignment)',
    (alan, deger) => {
      expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, [alan]: deger })).toEqual({
        [alan]: MESAJ.alan.kabulEdilmez,
      });
    },
  );

  it('metin alanına sayı gönderilirse "Bu alan metin olmalıdır" döner', () => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, ad: 123 })).toEqual({
      ad: MESAJ.alan.metin,
    });
  });
});

describe('firmaGuncellemeSemasi (sözleşme 4.1.4)', () => {
  it('boş gövde "En az bir alan gönderilmelidir" ile _genel anahtarında döner', () => {
    expect(hatalar(firmaGuncellemeSemasi, {})).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
  });

  it('sehir ve web_sitesi null gönderilerek temizlenebilir', () => {
    expect(gecerliMi(firmaGuncellemeSemasi, { sehir: null })).toBe(true);
    expect(gecerliMi(firmaGuncellemeSemasi, { web_sitesi: null })).toBe(true);
    expect(gecerliMi(firmaGuncellemeSemasi, { aciklama: null })).toBe(true);
  });

  it('ad null kabul edilmez', () => {
    expect(hatalar(firmaGuncellemeSemasi, { ad: null })).toEqual({ ad: MESAJ.alan.bosOlamaz });
  });

  it('sektor_id null → "Sektör kaldırılamaz" (İK-39 ters yön)', () => {
    expect(hatalar(firmaGuncellemeSemasi, { sektor_id: null })).toEqual({
      sektor_id: MESAJ.alan.sektorKaldirilamaz,
    });
  });

  it('sektor_id: 1 ve 32767 kabul, 0 ve 32768 reddedilir (SMALLINT sınırı)', () => {
    expect(gecerliMi(firmaGuncellemeSemasi, { sektor_id: 1 })).toBe(true);
    expect(gecerliMi(firmaGuncellemeSemasi, { sektor_id: 32767 })).toBe(true);
    expect(hatalar(firmaGuncellemeSemasi, { sektor_id: 0 })).toHaveProperty('sektor_id');
    expect(hatalar(firmaGuncellemeSemasi, { sektor_id: 32768 })).toHaveProperty('sektor_id');
  });

  it('sektor_id ondalıklı veya metin ise tam sayı hatası döner', () => {
    expect(hatalar(firmaGuncellemeSemasi, { sektor_id: 1.5 })).toEqual({
      sektor_id: MESAJ.alan.tamSayi,
    });
    expect(hatalar(firmaGuncellemeSemasi, { sektor_id: '3' })).toEqual({
      sektor_id: MESAJ.alan.tamSayi,
    });
  });

  it.each([
    ['kullanici_adi', 'x'],
    ['eposta', 'a@ornek.example'],
    ['sifre', 'GucluSifre1'],
    ['rol', 'koordinator'],
  ])('PATCH ile %s değiştirilemez: bilinmeyen alan olarak reddedilir', (alan, deger) => {
    expect(hatalar(firmaGuncellemeSemasi, { ad: 'Yeni', [alan]: deger })).toEqual({
      [alan]: MESAJ.alan.kabulEdilmez,
    });
  });
});

describe('sayfalamaSorgusu ve firmaListeSorgusu (sözleşme 4.0.2, 4.1.1)', () => {
  it('limit ve offset gönderilmezse varsayılan 20 ve 0 uygulanır', () => {
    expect(sayfalamaSorgusu.parse({})).toEqual({ limit: 20, offset: 0 });
  });

  it('limit: 1 ve 100 kabul; 0 ve 101 reddedilir (sınır)', () => {
    expect(sayfalamaSorgusu.parse({ limit: '1' }).limit).toBe(1);
    expect(sayfalamaSorgusu.parse({ limit: '100' }).limit).toBe(100);
    expect(hatalar(sayfalamaSorgusu, { limit: '0' })).toEqual({
      limit: 'Değer 1 ile 100 arasında olmalıdır',
    });
    expect(hatalar(sayfalamaSorgusu, { limit: '101' })).toEqual({
      limit: 'Değer 1 ile 100 arasında olmalıdır',
    });
  });

  it('limit tam sayı değilse reddedilir (ondalık, negatif, metin)', () => {
    expect(hatalar(sayfalamaSorgusu, { limit: '1.5' })).toHaveProperty('limit');
    expect(hatalar(sayfalamaSorgusu, { limit: '-1' })).toHaveProperty('limit');
    expect(hatalar(sayfalamaSorgusu, { limit: 'abc' })).toHaveProperty('limit');
  });

  it('offset: -1 reddedilir; 2147483647 kabul, 2147483648 reddedilir (INTEGER sınırı)', () => {
    expect(hatalar(sayfalamaSorgusu, { offset: '-1' })).toHaveProperty('offset');
    expect(gecerliMi(sayfalamaSorgusu, { offset: '2147483647' })).toBe(true);
    expect(hatalar(sayfalamaSorgusu, { offset: '2147483648' })).toHaveProperty('offset');
  });

  it('aktif: yalnızca "true" ve "false" kabul edilir ve boolean\'a çevrilir', () => {
    expect(firmaListeSorgusu.parse({ aktif: 'true' }).aktif).toBe(true);
    expect(firmaListeSorgusu.parse({ aktif: 'false' }).aktif).toBe(false);
    expect(hatalar(firmaListeSorgusu, { aktif: 'yes' })).toEqual({ aktif: MESAJ.alan.boolean });
  });
});

describe('yetkinlik şemaları (sözleşme 4.2.2, 4.2.4, 4.2.5)', () => {
  it('ara: trim edilir; 100 kabul, 101 reddedilir; boşluk-only reddedilir', () => {
    expect(yetkinlikListeSorgusu.parse({ ara: '  Python  ' }).ara).toBe('Python');
    expect(gecerliMi(yetkinlikListeSorgusu, { ara: 'a'.repeat(100) })).toBe(true);
    expect(hatalar(yetkinlikListeSorgusu, { ara: 'a'.repeat(101) })).toHaveProperty('ara');
    expect(hatalar(yetkinlikListeSorgusu, { ara: '   ' })).toEqual({ ara: MESAJ.alan.bosOlamaz });
  });

  it('kategori_id sorgu: 1 ve 32767 kabul; 0 ve 32768 reddedilir', () => {
    expect(gecerliMi(yetkinlikListeSorgusu, { kategori_id: '1' })).toBe(true);
    expect(gecerliMi(yetkinlikListeSorgusu, { kategori_id: '32767' })).toBe(true);
    expect(hatalar(yetkinlikListeSorgusu, { kategori_id: '0' })).toHaveProperty('kategori_id');
    expect(hatalar(yetkinlikListeSorgusu, { kategori_id: '32768' })).toHaveProperty('kategori_id');
  });

  const GECERLI_YETKINLIK = { ad: 'PostgreSQL', kategori_id: 2 };

  it('ad: 100 kabul, 101 reddedilir; trim edilir', () => {
    expect(gecerliMi(yetkinlikOlusturSemasi, { ...GECERLI_YETKINLIK, ad: 'a'.repeat(100) })).toBe(
      true,
    );
    expect(
      hatalar(yetkinlikOlusturSemasi, { ...GECERLI_YETKINLIK, ad: 'a'.repeat(101) }),
    ).toHaveProperty('ad');
    expect(yetkinlikOlusturSemasi.parse({ ...GECERLI_YETKINLIK, ad: '  Redis  ' }).ad).toBe(
      'Redis',
    );
  });

  it('kategori_id eksikse "Bu alan zorunludur", null ise "Bu alan boş olamaz" döner', () => {
    expect(hatalar(yetkinlikOlusturSemasi, { ad: 'Redis' })).toEqual({
      kategori_id: MESAJ.alan.zorunlu,
    });
    expect(hatalar(yetkinlikOlusturSemasi, { ad: 'Redis', kategori_id: null })).toEqual({
      kategori_id: MESAJ.alan.bosOlamaz,
    });
  });

  it('kategori_id: 0 ve 32768 reddedilir (SMALLINT sınırı)', () => {
    expect(hatalar(yetkinlikOlusturSemasi, { ad: 'Redis', kategori_id: 0 })).toHaveProperty(
      'kategori_id',
    );
    expect(hatalar(yetkinlikOlusturSemasi, { ad: 'Redis', kategori_id: 32768 })).toHaveProperty(
      'kategori_id',
    );
  });

  it('aciklama null ve boş metin null olarak kabul edilir', () => {
    expect(
      yetkinlikOlusturSemasi.parse({ ...GECERLI_YETKINLIK, aciklama: null }).aciklama,
    ).toBeNull();
    expect(
      yetkinlikOlusturSemasi.parse({ ...GECERLI_YETKINLIK, aciklama: '  ' }).aciklama,
    ).toBeNull();
  });

  it('yetkinlik_id gibi bilinmeyen alan 422 "Bu alan kabul edilmez" ile reddedilir', () => {
    expect(hatalar(yetkinlikOlusturSemasi, { ...GECERLI_YETKINLIK, yetkinlik_id: 9 })).toEqual({
      yetkinlik_id: MESAJ.alan.kabulEdilmez,
    });
  });

  it('güncelleme gövdesi boşsa _genel hatası döner; aciklama null temizlenebilir', () => {
    expect(hatalar(yetkinlikGuncellemeSemasi, {})).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
    expect(gecerliMi(yetkinlikGuncellemeSemasi, { aciklama: null })).toBe(true);
  });
});

describe('pozisyonAramaSorgusu (API belgesi 3.1)', () => {
  it('boş sorgu geçerlidir; limit 20 ve offset 0 varsayılanıdır', () => {
    const sonuc = pozisyonAramaSorgusu.parse({});
    expect(sonuc.limit).toBe(20);
    expect(sonuc.offset).toBe(0);
    expect(sonuc.sektor_id).toBeUndefined();
  });

  it('tam sayı alanları metinden sayıya çevrilir; sınırlar: sektor/yetkinlik 1..32767, firma 1..INTEGER, seviye 1..3', () => {
    const sonuc = pozisyonAramaSorgusu.parse({
      sektor_id: '32767',
      firma_id: '2147483647',
      yetkinlik_id: '1',
      seviye_id: '3',
    });
    expect(sonuc).toMatchObject({
      sektor_id: 32767,
      firma_id: 2147483647,
      yetkinlik_id: 1,
      seviye_id: 3,
    });
    expect(hatalar(pozisyonAramaSorgusu, { sektor_id: '0' })).toHaveProperty('sektor_id');
    expect(hatalar(pozisyonAramaSorgusu, { sektor_id: '32768' })).toHaveProperty('sektor_id');
    expect(hatalar(pozisyonAramaSorgusu, { firma_id: '2147483648' })).toHaveProperty('firma_id');
    expect(hatalar(pozisyonAramaSorgusu, { yetkinlik_id: '1', seviye_id: '4' })).toHaveProperty(
      'seviye_id',
    );
    expect(hatalar(pozisyonAramaSorgusu, { yetkinlik_id: '1', seviye_id: '0' })).toHaveProperty(
      'seviye_id',
    );
    expect(hatalar(pozisyonAramaSorgusu, { sektor_id: '1.5' })).toEqual({
      sektor_id: MESAJ.alan.tamSayi,
    });
    expect(hatalar(pozisyonAramaSorgusu, { sektor_id: '' })).toEqual({
      sektor_id: MESAJ.alan.tamSayi,
    });
  });

  it('seviye_id yalnızca yetkinlik_id ile birlikte geçerlidir (hata yolu seviye_id)', () => {
    expect(hatalar(pozisyonAramaSorgusu, { seviye_id: '2' })).toEqual({
      seviye_id: MESAJ.pozisyon.seviyeIcinYetkinlikGerekli,
    });
    expect(gecerliMi(pozisyonAramaSorgusu, { seviye_id: '2', yetkinlik_id: '8' })).toBe(true);
    expect(gecerliMi(pozisyonAramaSorgusu, { yetkinlik_id: '8' })).toBe(true);
  });

  it('enum alanları: izinli değerler kabul; diğerleri "Geçersiz değer"', () => {
    for (const sekil of ['yerinde', 'uzaktan', 'hibrit']) {
      expect(gecerliMi(pozisyonAramaSorgusu, { calisma_sekli: sekil })).toBe(true);
    }
    for (const tur of ['staj', 'giris_seviyesi']) {
      expect(gecerliMi(pozisyonAramaSorgusu, { pozisyon_turu: tur })).toBe(true);
    }
    expect(hatalar(pozisyonAramaSorgusu, { calisma_sekli: 'HIBRIT' })).toEqual({
      calisma_sekli: MESAJ.alan.gecersizDeger,
    });
    expect(hatalar(pozisyonAramaSorgusu, { pozisyon_turu: '' })).toEqual({
      pozisyon_turu: MESAJ.alan.gecersizDeger,
    });
  });

  it('sehir: trim edilir; 50 kabul, 51 reddedilir; boş ve kontrol karakteri reddedilir', () => {
    expect(pozisyonAramaSorgusu.parse({ sehir: '  İzmir ' }).sehir).toBe('İzmir');
    expect(gecerliMi(pozisyonAramaSorgusu, { sehir: 'a'.repeat(50) })).toBe(true);
    expect(hatalar(pozisyonAramaSorgusu, { sehir: 'a'.repeat(51) })).toHaveProperty('sehir');
    expect(hatalar(pozisyonAramaSorgusu, { sehir: '   ' })).toEqual({
      sehir: MESAJ.alan.bosOlamaz,
    });
    expect(hatalar(pozisyonAramaSorgusu, { sehir: 'İz\u200bmir' })).toEqual({
      sehir: MESAJ.alan.gecersizKarakter,
    });
  });

  it('ara: trim edilir; 100 kabul, 101 reddedilir; boş reddedilir', () => {
    expect(pozisyonAramaSorgusu.parse({ ara: ' backend ' }).ara).toBe('backend');
    expect(gecerliMi(pozisyonAramaSorgusu, { ara: 'a'.repeat(100) })).toBe(true);
    expect(hatalar(pozisyonAramaSorgusu, { ara: 'a'.repeat(101) })).toHaveProperty('ara');
    expect(hatalar(pozisyonAramaSorgusu, { ara: '' })).toEqual({ ara: MESAJ.alan.bosOlamaz });
  });

  it('limit 100 kabul, 101 reddedilir; tanımsız parametre yok sayılır', () => {
    expect(gecerliMi(pozisyonAramaSorgusu, { limit: '100' })).toBe(true);
    expect(hatalar(pozisyonAramaSorgusu, { limit: '101' })).toHaveProperty('limit');
    expect(pozisyonAramaSorgusu.parse({ bilinmeyen: 'x' })).not.toHaveProperty('bilinmeyen');
  });
});

describe('ogrenciFiltreSorgusu (API belgesi 4.1)', () => {
  it('boş sorgu geçerlidir; varsayılan sayfalama uygulanır', () => {
    expect(ogrenciFiltreSorgusu.parse({})).toMatchObject({ limit: 20, offset: 0 });
  });

  it('sınırlar: koordinator/yetkinlik 1..32767, min seviye ve onay düzeyi 1..3', () => {
    const sonuc = ogrenciFiltreSorgusu.parse({
      koordinator_id: '32767',
      yetkinlik_id: '1',
      min_seviye_id: '3',
      min_onay_duzeyi_id: '1',
    });
    expect(sonuc).toMatchObject({
      koordinator_id: 32767,
      yetkinlik_id: 1,
      min_seviye_id: 3,
      min_onay_duzeyi_id: 1,
    });
    expect(hatalar(ogrenciFiltreSorgusu, { koordinator_id: '0' })).toHaveProperty('koordinator_id');
    expect(hatalar(ogrenciFiltreSorgusu, { koordinator_id: '32768' })).toHaveProperty(
      'koordinator_id',
    );
    expect(hatalar(ogrenciFiltreSorgusu, { yetkinlik_id: '1', min_seviye_id: '4' })).toHaveProperty(
      'min_seviye_id',
    );
    expect(
      hatalar(ogrenciFiltreSorgusu, { yetkinlik_id: '1', min_onay_duzeyi_id: '0' }),
    ).toHaveProperty('min_onay_duzeyi_id');
  });

  it('min_seviye_id ve min_onay_duzeyi_id yetkinlik_id olmadan reddedilir; her biri kendi adıyla raporlanır', () => {
    expect(hatalar(ogrenciFiltreSorgusu, { min_seviye_id: '2' })).toEqual({
      min_seviye_id: MESAJ.ogrenci.filtreIcinYetkinlikGerekli,
    });
    expect(hatalar(ogrenciFiltreSorgusu, { min_onay_duzeyi_id: '2' })).toEqual({
      min_onay_duzeyi_id: MESAJ.ogrenci.filtreIcinYetkinlikGerekli,
    });
    expect(hatalar(ogrenciFiltreSorgusu, { min_seviye_id: '2', min_onay_duzeyi_id: '2' })).toEqual({
      min_seviye_id: MESAJ.ogrenci.filtreIcinYetkinlikGerekli,
      min_onay_duzeyi_id: MESAJ.ogrenci.filtreIcinYetkinlikGerekli,
    });
    expect(
      gecerliMi(ogrenciFiltreSorgusu, {
        yetkinlik_id: '8',
        min_seviye_id: '2',
        min_onay_duzeyi_id: '2',
      }),
    ).toBe(true);
  });

  it('ara: trim edilir; 100 kabul, 101 reddedilir; boş ve görünmez karakter reddedilir', () => {
    expect(ogrenciFiltreSorgusu.parse({ ara: ' Ece ' }).ara).toBe('Ece');
    expect(gecerliMi(ogrenciFiltreSorgusu, { ara: 'a'.repeat(100) })).toBe(true);
    expect(hatalar(ogrenciFiltreSorgusu, { ara: 'a'.repeat(101) })).toHaveProperty('ara');
    expect(hatalar(ogrenciFiltreSorgusu, { ara: '  ' })).toEqual({ ara: MESAJ.alan.bosOlamaz });
    expect(hatalar(ogrenciFiltreSorgusu, { ara: 'a\u202eb' })).toEqual({
      ara: MESAJ.alan.gecersizKarakter,
    });
  });
});

describe('staj şemaları (sözleşme 4.3.1, 4.3.3, 4.3.4)', () => {
  const GECERLI_STAJ = { basvuru_id: 1, baslangic_tarihi: '2027-02-01' };

  it('geçerli başvuru kabulü gövdesi kabul edilir; bitis_tarihi başlangıçla aynı olabilir', () => {
    expect(gecerliMi(stajOlusturSemasi, GECERLI_STAJ)).toBe(true);
    expect(gecerliMi(stajOlusturSemasi, { ...GECERLI_STAJ, bitis_tarihi: '2027-02-01' })).toBe(
      true,
    );
  });

  it('bitis_tarihi başlangıçtan önceyse Türkçe mesajla bitis_tarihi alanında reddedilir', () => {
    expect(hatalar(stajOlusturSemasi, { ...GECERLI_STAJ, bitis_tarihi: '2027-01-31' })).toEqual({
      bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce,
    });
  });

  it('bitis_tarihi null kabul edilir (açık uçlu staj)', () => {
    expect(gecerliMi(stajOlusturSemasi, { ...GECERLI_STAJ, bitis_tarihi: null })).toBe(true);
  });

  it('basvuru_id: 1 ve 2147483647 kabul; 0 ve 2147483648 reddedilir (INTEGER sınırı)', () => {
    expect(gecerliMi(stajOlusturSemasi, { ...GECERLI_STAJ, basvuru_id: 2147483647 })).toBe(true);
    expect(hatalar(stajOlusturSemasi, { ...GECERLI_STAJ, basvuru_id: 0 })).toHaveProperty(
      'basvuru_id',
    );
    expect(hatalar(stajOlusturSemasi, { ...GECERLI_STAJ, basvuru_id: 2147483648 })).toHaveProperty(
      'basvuru_id',
    );
  });

  it('basvuru_id zorunludur ve metin olarak gönderilemez', () => {
    expect(hatalar(stajOlusturSemasi, { baslangic_tarihi: '2027-02-01' })).toEqual({
      basvuru_id: MESAJ.alan.zorunlu,
    });
    expect(hatalar(stajOlusturSemasi, { ...GECERLI_STAJ, basvuru_id: '1' })).toEqual({
      basvuru_id: MESAJ.alan.tamSayi,
    });
  });

  it.each([
    ['2026-02-30', 'takvimde yok (Şubat 30)'],
    ['2027-02-29', 'takvimde yok (Şubat 29, normal yıl)'],
    ['1900-02-29', 'takvimde yok (1900 artık yıl değil)'],
    ['27-02-01', 'yıl 4 hane değil'],
    ['2027-2-1', 'ay ve gün iki hane değil'],
  ])('baslangic_tarihi "%s" reddedilir: %s', (tarih) => {
    expect(hatalar(stajOlusturSemasi, { ...GECERLI_STAJ, baslangic_tarihi: tarih })).toEqual({
      baslangic_tarihi: MESAJ.alan.tarih,
    });
  });

  it.each([['2028-02-29'], ['2000-02-29']])('artık yıl tarihi "%s" kabul edilir', (tarih) => {
    expect(gecerliMi(stajOlusturSemasi, { ...GECERLI_STAJ, baslangic_tarihi: tarih })).toBe(true);
  });

  it('karar_aciklama: 2000 kabul, 2001 reddedilir; boş metin null olur', () => {
    expect(
      gecerliMi(stajOlusturSemasi, { ...GECERLI_STAJ, karar_aciklama: 'a'.repeat(2000) }),
    ).toBe(true);
    expect(
      hatalar(stajOlusturSemasi, { ...GECERLI_STAJ, karar_aciklama: 'a'.repeat(2001) }),
    ).toHaveProperty('karar_aciklama');
    expect(
      stajOlusturSemasi.parse({ ...GECERLI_STAJ, karar_aciklama: '   ' }).karar_aciklama,
    ).toBeNull();
  });

  it('oluşturmada durum gönderilemez (bilinmeyen alan; durum veritabanında planlandi başlar)', () => {
    expect(hatalar(stajOlusturSemasi, { ...GECERLI_STAJ, durum: 'tamamlandi' })).toEqual({
      durum: MESAJ.alan.kabulEdilmez,
    });
  });

  it('güncelleme boş gövdeyle _genel hatası verir; basvuru_id değiştirilemez', () => {
    expect(hatalar(stajGuncellemeSemasi, {})).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
    expect(hatalar(stajGuncellemeSemasi, { basvuru_id: 2 })).toEqual({
      basvuru_id: MESAJ.alan.kabulEdilmez,
    });
  });

  it('güncellemede durum yalnızca dört değerden biri olabilir', () => {
    expect(gecerliMi(stajGuncellemeSemasi, { durum: 'iptal' })).toBe(true);
    expect(hatalar(stajGuncellemeSemasi, { durum: 'bilinmez' })).toEqual({
      durum: MESAJ.alan.gecersizDeger,
    });
  });

  it('güncellemede baslangic_tarihi null kabul edilmez; bitis_tarihi null temizlenebilir', () => {
    expect(hatalar(stajGuncellemeSemasi, { baslangic_tarihi: null })).toHaveProperty(
      'baslangic_tarihi',
    );
    expect(gecerliMi(stajGuncellemeSemasi, { bitis_tarihi: null })).toBe(true);
  });

  it('liste filtreleri: durum enum, firma_id ve ogrenci_id pozitif INTEGER', () => {
    expect(gecerliMi(stajListeSorgusu, { durum: 'planlandi' })).toBe(true);
    expect(hatalar(stajListeSorgusu, { durum: 'sonlandi' })).toHaveProperty('durum');
    expect(hatalar(stajListeSorgusu, { firma_id: '0' })).toHaveProperty('firma_id');
    expect(gecerliMi(stajListeSorgusu, { ogrenci_id: '2147483647' })).toBe(true);
    expect(hatalar(stajListeSorgusu, { ogrenci_id: 'abc' })).toHaveProperty('ogrenci_id');
  });
});

describe('takvimTarihiMi', () => {
  it.each([
    ['2026-02-28', true],
    ['2026-02-29', false],
    ['2028-02-29', true],
    ['2100-02-29', false],
    ['2000-02-29', true],
    ['2026-04-31', false],
    ['2026-12-31', true],
    ['2026-00-10', false],
    ['2026-13-01', false],
    ['0000-01-01', false],
  ])('%s → %s', (tarih, beklenen) => {
    expect(takvimTarihiMi(tarih)).toBe(beklenen);
  });
});

describe('NUL karakter denetimi (metin ve parola alanları)', () => {
  it('kullanici_adi içinde \\u0000 varsa "Geçersiz karakter içeriyor" döner', () => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: 'ab\u0000c' })).toEqual({
      kullanici_adi: MESAJ.alan.gecersizKarakter,
    });
  });

  it('parola içinde \\u0000 varsa reddedilir', () => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, sifre: 'abcdefg\u0000h' })).toEqual({
      sifre: MESAJ.alan.gecersizKarakter,
    });
  });

  it('ad alanında NUL karakter reddedilir (güncelleme şeması dahil)', () => {
    expect(hatalar(firmaGuncellemeSemasi, { ad: 'Firma\u0000' })).toEqual({
      ad: MESAJ.alan.gecersizKarakter,
    });
  });
});

describe('web_sitesi: URL içinde kullanıcı adı/parola (userinfo) reddi', () => {
  it.each([
    'https://kullanici:parola@ornek.example',
    'https://kullanici@ornek.example',
    'http://:parola@ornek.example/yol',
    'https://@ornek.example',
    'https://banka.example@kotu.example',
  ])('"%s" reddedilir', (adres) => {
    expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: adres })).toEqual({
      web_sitesi: MESAJ.alan.webAdresiKimlikBilgisi,
    });
    expect(hatalar(firmaGuncellemeSemasi, { web_sitesi: adres })).toEqual({
      web_sitesi: MESAJ.alan.webAdresiKimlikBilgisi,
    });
  });

  it.each([
    'https://ornek.example',
    'https://ornek.example/yol?e=a@b.example',
    'https://ornek.example/#kullanici@ornek',
    'http://ornek.example:8080/a@b',
  ])('kimlik bilgisi olmayan "%s" kabul edilir (@ yalnızca yol/sorgu/parçada)', (adres) => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: adres })).toBe(true);
  });
});

describe('görünen metinlerde kontrol (Cc) ve biçim (Cf) karakterleri', () => {
  const ALANLAR = [
    ['ad', 'ad'],
    ['sehir', 'sehir'],
  ] as const;

  it.each([
    ['\u200b', 'sıfır genişlikli boşluk (Cf)'],
    ['\u200d', 'sıfır genişlikli birleştirici (Cf)'],
    ['\u202e', 'sağdan sola geçersiz kılma (Cf)'],
    ['\u2066', 'yön yalıtımı (Cf)'],
    ['\ufeff', 'BOM (Cf)'],
    ['\u00ad', 'yumuşak tire (Cf)'],
    ['\u2028', 'satır ayırıcı (Zl)'],
    ['\u2029', 'paragraf ayırıcı (Zp)'],
    ['\ue000', 'özel kullanım (Co)'],
    ['\ud800', 'eşlenmemiş surrogate (Cs)'],
    ['\u0007', 'BEL kontrol karakteri (Cc)'],
    ['\u001b', 'ESC kontrol karakteri (Cc)'],
    ['\u007f', 'DEL (Cc)'],
    ['\n', 'satır sonu (tek satırlık alanda)'],
    ['\t', 'sekme (tek satırlık alanda)'],
  ])('tek satırlık alanlar %s karakterini (%s) reddeder', (karakter) => {
    for (const [alan] of ALANLAR) {
      expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, [alan]: `Ab${karakter}c` })).toEqual({
        [alan]: MESAJ.alan.gecersizKarakter,
      });
    }
    expect(hatalar(yetkinlikOlusturSemasi, { ad: `Ab${karakter}c`, kategori_id: 1 })).toEqual({
      ad: MESAJ.alan.gecersizKarakter,
    });
  });

  it('çok satırlı alanlar (aciklama) \\n, \\r ve \\t kabul eder; diğer Cc ve Cf karakterlerini reddeder', () => {
    expect(
      gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, aciklama: 'Satır 1\r\nSatır 2\tSütun' }),
    ).toBe(true);
    for (const karakter of [
      '\u0007',
      '\u001b',
      '\u200b',
      '\u202e',
      '\u2028',
      '\u2029',
      '\ue000',
      '\ud800',
    ]) {
      expect(hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, aciklama: `a${karakter}b` })).toEqual({
        aciklama: MESAJ.alan.gecersizKarakter,
      });
    }
    expect(
      hatalar(stajOlusturSemasi, {
        basvuru_id: 1,
        baslangic_tarihi: '2027-02-01',
        karar_aciklama: 'a\u202eb',
      }),
    ).toEqual({
      karar_aciklama: MESAJ.alan.gecersizKarakter,
    });
  });

  it('Cn eklenmedi: atanmamış kod noktası değil, güncel emoji ve Türkçe karakterler kabul edilir', () => {
    expect(gecerliMi(firmaKayitSemasi, { ...GECERLI_FIRMA, ad: 'Firma 🫠' })).toBe(true);
  });

  it('Türkçe harfler, noktalama, boşluk ve emoji (Cf içermeyen) serbesttir', () => {
    expect(
      gecerliMi(firmaKayitSemasi, {
        ...GECERLI_FIRMA,
        ad: 'Çağrı Öğüt Şirketi İ.Ş. - ğüşıöç 😀',
        sehir: 'Şanlıurfa',
      }),
    ).toBe(true);
  });

  it('web_sitesi ve arama metni de görünmez karakterleri reddeder', () => {
    expect(
      hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, web_sitesi: 'https://a.example/\u202e' }),
    ).toEqual({
      web_sitesi: MESAJ.alan.gecersizKarakter,
    });
    expect(hatalar(yetkinlikListeSorgusu, { ara: 'a\u200bb' })).toEqual({
      ara: MESAJ.alan.gecersizKarakter,
    });
  });

  it('PATCH şemaları da aynı denetimi uygular', () => {
    expect(hatalar(firmaGuncellemeSemasi, { ad: 'A\u200bB' })).toEqual({
      ad: MESAJ.alan.gecersizKarakter,
    });
    expect(hatalar(yetkinlikGuncellemeSemasi, { aciklama: 'A\u202eB' })).toEqual({
      aciklama: MESAJ.alan.gecersizKarakter,
    });
  });
});

describe('pozisyon yazma şemaları (pozisyon-yonetimi-api.md)', () => {
  const GECERLI_POZISYON = {
    baslik: 'Backend Stajyeri',
    pozisyon_turu: 'staj',
    calisma_sekli: 'hibrit',
  };

  it('pozisyonOlusturSemasi: zorunlu alanlarla geçerli; eksikler "zorunlu" döner', () => {
    expect(gecerliMi(pozisyonOlusturSemasi, GECERLI_POZISYON)).toBe(true);
    expect(hatalar(pozisyonOlusturSemasi, {})).toEqual({
      baslik: MESAJ.alan.zorunlu,
      pozisyon_turu: MESAJ.alan.zorunlu,
      calisma_sekli: MESAJ.alan.zorunlu,
    });
  });

  it('pozisyonOlusturSemasi: başlık 150 kabul / 151 red; sehir 50/51; enum ve bilinmeyen alan', () => {
    expect(gecerliMi(pozisyonOlusturSemasi, { ...GECERLI_POZISYON, baslik: 'a'.repeat(150) })).toBe(
      true,
    );
    expect(
      hatalar(pozisyonOlusturSemasi, { ...GECERLI_POZISYON, baslik: 'a'.repeat(151) }),
    ).toEqual({ baslik: enFazlaKarakter(150) });
    expect(gecerliMi(pozisyonOlusturSemasi, { ...GECERLI_POZISYON, sehir: 'a'.repeat(50) })).toBe(
      true,
    );
    expect(hatalar(pozisyonOlusturSemasi, { ...GECERLI_POZISYON, sehir: 'a'.repeat(51) })).toEqual({
      sehir: enFazlaKarakter(50),
    });
    expect(hatalar(pozisyonOlusturSemasi, { ...GECERLI_POZISYON, calisma_sekli: 'x' })).toEqual({
      calisma_sekli: MESAJ.alan.gecersizDeger,
    });
    expect(
      Object.keys(hatalar(pozisyonOlusturSemasi, { ...GECERLI_POZISYON, aktif_mi: true })),
    ).toEqual(['aktif_mi']);
    // Aktör alanı (sözleşme 6.7): firma oturumdan gelir; gövdede gönderilirse "kabul edilmez".
    expect(hatalar(pozisyonOlusturSemasi, { ...GECERLI_POZISYON, firma_id: 1 })).toEqual({
      firma_id: MESAJ.alan.kabulEdilmez,
    });
  });

  it('pozisyonGuncellemeSemasi: boş gövde ve firma_id/aktif_mi reddedilir; null temizleme kabul', () => {
    expect(hatalar(pozisyonGuncellemeSemasi, {})).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
    expect(gecerliMi(pozisyonGuncellemeSemasi, { sehir: null, aciklama: null })).toBe(true);
    expect(gecerliMi(pozisyonGuncellemeSemasi, { aktif_mi: true })).toBe(false);
    expect(gecerliMi(pozisyonGuncellemeSemasi, { firma_id: 2 })).toBe(false);
    expect(gecerliMi(pozisyonGuncellemeSemasi, { baslik: null })).toBe(false);
  });

  it('beklentiEkleSemasi: varsayılanlar Beyan (1) ve zorunlu; kimlik sınırları', () => {
    const sonuc = beklentiEkleSemasi.parse({ yetkinlik_id: 1, min_seviye_id: 2 });
    expect(sonuc).toEqual({
      yetkinlik_id: 1,
      min_seviye_id: 2,
      min_onay_duzeyi_id: 1,
      onem: 'zorunlu',
    });
    expect(gecerliMi(beklentiEkleSemasi, { yetkinlik_id: 32767, min_seviye_id: 1 })).toBe(true);
    expect(hatalar(beklentiEkleSemasi, { yetkinlik_id: 32768, min_seviye_id: 1 })).toHaveProperty(
      'yetkinlik_id',
    );
    expect(hatalar(beklentiEkleSemasi, { yetkinlik_id: 1.5, min_seviye_id: '2' })).toEqual({
      yetkinlik_id: MESAJ.alan.tamSayi,
      min_seviye_id: MESAJ.alan.tamSayi,
    });
    expect(hatalar(beklentiEkleSemasi, { yetkinlik_id: 1, min_seviye_id: 1, onem: 'x' })).toEqual({
      onem: MESAJ.alan.gecersizDeger,
    });
  });

  it('beklentiGuncellemeSemasi: en az bir alan; yetkinlik_id değiştirilemez', () => {
    expect(hatalar(beklentiGuncellemeSemasi, {})).toEqual({ _genel: MESAJ.alan.enAzBirAlan });
    expect(gecerliMi(beklentiGuncellemeSemasi, { onem: 'tercih' })).toBe(true);
    expect(gecerliMi(beklentiGuncellemeSemasi, { yetkinlik_id: 3 })).toBe(false);
  });
});
