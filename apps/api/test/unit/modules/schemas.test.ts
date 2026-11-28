// zod şemaları (sözleşme 8.2): geçerli örnek, zorunlu eksik, sınır değerleri (50/51, 72/73 bayt,
// 100/101 limit), bilinmeyen alan, null kabul/red kuralları ve tarih takvim kontrolü.
// Hata alanları, gerçek istekteki gibi zodHatasiniAlanlaraCevir ile çevrilerek denetlenir.
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import {
  firmaGuncellemeSemasi,
  firmaKayitSemasi,
  firmaListeSorgusu,
  sayfalamaSorgusu,
  takvimTarihiMi,
} from '../../../src/modules/firma/firma.schemas.js';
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
import { zodHatasiniAlanlaraCevir } from '../../../src/middleware/validate.js';
import { MESAJ } from '../../../src/errors/messages.js';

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
    expect(
      hatalar(firmaKayitSemasi, { ...GECERLI_FIRMA, kullanici_adi: 'a'.repeat(51) }),
    ).toHaveProperty('kullanici_adi');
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
