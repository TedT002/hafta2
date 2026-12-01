import { describe, expect, it } from 'vitest';
import {
  KULLANICI_ADI_KALIBI,
  firmaGuncelleDogrula,
  firmaKayitDogrula,
  gecerliSonrakiDurumlar,
  stajGuncelleDogrula,
  stajOlusturDogrula,
  urlKimlikBilgisiVarMi,
  utf8BaytSayisi,
  webSitesiHatasi,
  yetkinlikFormDogrula,
} from '../src/utils/dogrulama';

describe('dogrulama yardımcıları', () => {
  it('geçersiz firma kayıt alanlarını yakalar', () => {
    const hatalar = firmaKayitDogrula({
      kullanici_adi: '',
      eposta: 'gecersiz',
      sifre: '123',
      ad: '',
      sehir: 'Ankara',
      web_sitesi: 'ftp://ornek.com',
      aciklama: '',
    });
    expect(hatalar.kullanici_adi).toBeDefined();
    expect(hatalar.eposta).toBeDefined();
    expect(hatalar.sifre).toBeDefined();
    expect(hatalar.ad).toBeDefined();
    expect(hatalar.web_sitesi).toBeDefined();
  });

  it('geçerli firma kaydında hata döndürmez', () => {
    const hatalar = firmaKayitDogrula({
      kullanici_adi: 'ornek_firma',
      eposta: 'iletisim@ornek.example',
      sifre: 'GucluSifre2026!',
      ad: 'Örnek Teknoloji A.Ş.',
      sehir: 'İstanbul',
      web_sitesi: 'https://ornek.example',
      aciklama: 'Yazılım firması',
    });
    expect(Object.keys(hatalar)).toHaveLength(0);
  });

  it('yetkinlik formunda boş ad ve geçersiz kategori için hata üretir', () => {
    const hatalar = yetkinlikFormDogrula({ ad: '   ', kategori_id: '0', aciklama: '' });
    expect(hatalar.ad).toBeDefined();
    expect(hatalar.kategori_id).toBeDefined();
  });

  it('staj oluşturmada bitiş tarihi başlangıçtan önceyse hata üretir', () => {
    const hatalar = stajOlusturDogrula({
      basvuru_id: '5',
      baslangic_tarihi: '2026-07-10',
      bitis_tarihi: '2026-07-01',
      karar_aciklama: '',
    });
    expect(hatalar.bitis_tarihi).toBe('Bitiş tarihi başlangıç tarihinden önce olamaz.');
  });

  it('staj durum geçiş kurallarını ve tamamlandı bitiş tarihi zorunluluğunu denetler', () => {
    expect(gecerliSonrakiDurumlar('planlandi')).toEqual(['devam_ediyor', 'iptal']);
    expect(gecerliSonrakiDurumlar('tamamlandi')).toEqual([]);

    const gecersizGecis = stajGuncelleDogrula('planlandi', {
      baslangic_tarihi: '2026-07-01',
      bitis_tarihi: '2026-08-01',
      durum: 'tamamlandi',
    });
    expect(gecersizGecis.durum).toBeDefined();

    const bitissizTamamlandi = stajGuncelleDogrula('devam_ediyor', {
      baslangic_tarihi: '2026-07-01',
      bitis_tarihi: '',
      durum: 'tamamlandi',
    });
    expect(bitissizTamamlandi.bitis_tarihi).toBeDefined();
  });

  describe('sunucu şemalarıyla eşitlik', () => {
    const gecerliKayit = {
      kullanici_adi: 'ornek_firma',
      eposta: 'iletisim@ornek.example',
      sifre: 'GucluSifre2026!',
      ad: 'Örnek A.Ş.',
      sehir: '',
      web_sitesi: '',
      aciklama: '',
    };

    it('kullanıcı adı: en az 3 karakter ve sunucu kalıbı', () => {
      expect(firmaKayitDogrula({ ...gecerliKayit, kullanici_adi: 'ab' }).kullanici_adi).toMatch(
        /en az 3/,
      );
      expect(
        firmaKayitDogrula({ ...gecerliKayit, kullanici_adi: 'abc' }).kullanici_adi,
      ).toBeUndefined();
      for (const kotu of ['Ali', 'ali.', '.ali', 'a..b', 'ali veli', 'irem_ş', '-ali']) {
        expect(KULLANICI_ADI_KALIBI.test(kotu)).toBe(false);
        expect(
          firmaKayitDogrula({ ...gecerliKayit, kullanici_adi: kotu }).kullanici_adi,
        ).toBeDefined();
      }
      for (const iyi of ['ali', 'ali.veli', 'a_b-c', 'firma2026']) {
        expect(
          firmaKayitDogrula({ ...gecerliKayit, kullanici_adi: iyi }).kullanici_adi,
        ).toBeUndefined();
      }
      expect(
        firmaKayitDogrula({ ...gecerliKayit, kullanici_adi: 'a'.repeat(51) }).kullanici_adi,
      ).toMatch(/en fazla 50/);
    });

    it('şifre: en az 8 karakter, en fazla 72 UTF-8 baytı', () => {
      expect(utf8BaytSayisi('ğ')).toBe(2);
      expect(firmaKayitDogrula({ ...gecerliKayit, sifre: 'a'.repeat(72) }).sifre).toBeUndefined();
      expect(firmaKayitDogrula({ ...gecerliKayit, sifre: 'a'.repeat(73) }).sifre).toMatch(
        /72 bayt/,
      );
      // 37 tane "ğ" = 37 karakter ama 74 bayt: karakter sayısı sınırı yanıltıcıdır.
      expect(firmaKayitDogrula({ ...gecerliKayit, sifre: 'ğ'.repeat(37) }).sifre).toMatch(
        /72 bayt/,
      );
      expect(firmaKayitDogrula({ ...gecerliKayit, sifre: 'ğ'.repeat(36) }).sifre).toBeUndefined();
      expect(firmaKayitDogrula({ ...gecerliKayit, sifre: 'kısa' }).sifre).toMatch(/en az 8/);
    });

    it('web sitesi: 255 sınırı, yalnızca http/https, kimlik bilgisi yok', () => {
      expect(webSitesiHatasi('')).toBeUndefined();
      expect(webSitesiHatasi('https://ornek.example/yol?x=1')).toBeUndefined();
      expect(webSitesiHatasi('ftp://ornek.example')).toMatch(/http/);
      expect(webSitesiHatasi('javascript:alert(1)')).toMatch(/http/);
      expect(webSitesiHatasi(`https://ornek.example/${'a'.repeat(240)}`)).toMatch(/255/);
      expect(webSitesiHatasi('https://kullanici:parola@ornek.example')).toMatch(/kullanıcı adı/);
      expect(webSitesiHatasi('https://banka.com@kotu.example')).toMatch(/kullanıcı adı/);
      expect(urlKimlikBilgisiVarMi('https://@ornek.example')).toBe(true);
      expect(urlKimlikBilgisiVarMi('https://ornek.example/a@b')).toBe(false);
    });

    it('metin sınırları: firma adı 150, şehir 50, açıklama 5000', () => {
      expect(firmaKayitDogrula({ ...gecerliKayit, ad: 'a'.repeat(151) }).ad).toMatch(/150/);
      expect(firmaKayitDogrula({ ...gecerliKayit, ad: 'a'.repeat(150) }).ad).toBeUndefined();
      expect(firmaKayitDogrula({ ...gecerliKayit, sehir: 'a'.repeat(51) }).sehir).toMatch(/50/);
      expect(firmaKayitDogrula({ ...gecerliKayit, aciklama: 'a'.repeat(5001) }).aciklama).toMatch(
        /5000/,
      );
      expect(
        firmaKayitDogrula({ ...gecerliKayit, aciklama: 'a'.repeat(5000) }).aciklama,
      ).toBeUndefined();
      const guncelle = {
        ad: 'Firma',
        sehir: '',
        web_sitesi: '',
        aciklama: 'a'.repeat(5001),
        sektor_id: '',
      };
      expect(firmaGuncelleDogrula(guncelle).aciklama).toMatch(/5000/);
      expect(
        yetkinlikFormDogrula({ ad: 'a'.repeat(101), kategori_id: '1', aciklama: '' }).ad,
      ).toMatch(/100/);
      expect(
        yetkinlikFormDogrula({ ad: 'x', kategori_id: '1', aciklama: 'a'.repeat(5001) }).aciklama,
      ).toMatch(/5000/);
    });

    it('görünmez/kontrol karakterleri reddedilir, çok satırlı açıklamada satır sonu serbesttir', () => {
      expect(firmaKayitDogrula({ ...gecerliKayit, ad: 'Ali\u200BVeli' }).ad).toMatch(
        /geçersiz karakter/,
      );
      expect(firmaKayitDogrula({ ...gecerliKayit, sehir: 'Ankara\n' }).sehir).toBeUndefined(); // trim
      expect(firmaKayitDogrula({ ...gecerliKayit, sehir: 'An\nkara' }).sehir).toMatch(
        /geçersiz karakter/,
      );
      expect(
        firmaKayitDogrula({ ...gecerliKayit, aciklama: 'satır1\nsatır2\tsütun' }).aciklama,
      ).toBeUndefined();
      expect(firmaKayitDogrula({ ...gecerliKayit, aciklama: 'a\u202Eb' }).aciklama).toMatch(
        /geçersiz karakter/,
      );
    });

    it('staj karar açıklaması en fazla 2000 karakter', () => {
      const temel = {
        basvuru_id: '5',
        baslangic_tarihi: '2026-07-01',
        bitis_tarihi: '',
      };
      expect(
        stajOlusturDogrula({ ...temel, karar_aciklama: 'a'.repeat(2001) }).karar_aciklama,
      ).toMatch(/2000/);
      expect(
        stajOlusturDogrula({ ...temel, karar_aciklama: 'a'.repeat(2000) }).karar_aciklama,
      ).toBeUndefined();
    });
  });
});
