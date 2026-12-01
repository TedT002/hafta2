import { describe, expect, it } from 'vitest';
import {
  firmaKayitDogrula,
  gecerliSonrakiDurumlar,
  stajGuncelleDogrula,
  stajOlusturDogrula,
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
});
