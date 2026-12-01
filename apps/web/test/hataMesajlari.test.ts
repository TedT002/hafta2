import { describe, expect, it } from 'vitest';
import {
  AG_HATASI_MESAJI,
  ApiIstemciHatasi,
  FORM_HATASI_MESAJI,
  alanaBagliHatalar,
  kullaniciMesaji,
  teknikAyrinti,
  HATA_BASLIKLARI,
  hataBasligiGetir,
  hatayiNormalizeEt,
} from '../src/utils/hataMesajlari';

describe('hataMesajlari', () => {
  it('tüm tanımlı hata kodları için Türkçe başlık döndürür', () => {
    for (const [kod, baslik] of Object.entries(HATA_BASLIKLARI)) {
      expect(hataBasligiGetir(kod)).toBe(baslik);
      expect(baslik.length).toBeGreaterThan(0);
    }
    expect(hataBasligiGetir('AG_HATASI')).toBe('Sunucuya bağlanılamadı');
    expect(hataBasligiGetir('TANIMSIZ_KOD')).toBe('Beklenmeyen bir hata oluştu');
  });

  it('ApiIstemciHatasi nesnesini olduğu gibi korur', () => {
    const orijinal = new ApiIstemciHatasi({
      httpDurum: 422,
      kod: 'DOGRULAMA_HATASI',
      mesaj: 'Doğrulama başarısız.',
      alanlar: { ad: 'Zorunlu alan.' },
    });
    expect(hatayiNormalizeEt(orijinal)).toBe(orijinal);
  });

  it('TypeError ağ hatasını kullanıcı dostu mesaja çevirir', () => {
    const sonuc = hatayiNormalizeEt(new TypeError('Failed to fetch'));
    expect(sonuc.kod).toBe('AG_HATASI');
    expect(sonuc.agHatasiMi).toBe(true);
    expect(sonuc.httpDurum).toBe(0);
    // Son kullanıcı metni: adres/port ve geliştirici dili içermez.
    expect(sonuc.message).toBe('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    expect(sonuc.message).toBe(AG_HATASI_MESAJI);
    expect(sonuc.message).not.toMatch(/127\.0\.0\.1|localhost|:3000|API/);
  });

  it('AbortError zaman aşımı/iptal mesajı üretir', () => {
    const sonuc = hatayiNormalizeEt(new DOMException('İptal', 'AbortError'));
    expect(sonuc.kod).toBe('AG_HATASI');
    expect(sonuc.agHatasiMi).toBe(true);
  });

  describe('kullanıcı mesajı', () => {
    const hata = (alanlar: Record<string, string>): ApiIstemciHatasi =>
      new ApiIstemciHatasi({
        httpDurum: 422,
        kod: 'DOGRULAMA_HATASI',
        mesaj: 'Gönderilen alanlarda hata var.',
        alanlar,
      });

    it('alan hatası varsa kutuda yalnızca genel yönlendirme gösterilir', () => {
      expect(kullaniciMesaji(hata({ ad: 'Bu alan zorunludur' }))).toBe(FORM_HATASI_MESAJI);
      expect(kullaniciMesaji(hata({ ad: 'x', _genel: 'y' }))).toBe(
        'Formdaki hatalı alanları düzeltin.',
      );
    });

    it('alana bağlanamayan _genel mesajı kutuda kalır', () => {
      expect(kullaniciMesaji(hata({ _genel: 'En az bir alan gönderilmelidir' }))).toBe(
        'En az bir alan gönderilmelidir',
      );
    });

    it('alan hatası yoksa sunucu mesajı gösterilir', () => {
      expect(kullaniciMesaji(hata({}))).toBe('Gönderilen alanlarda hata var.');
    });

    it('alanaBagliHatalar alt çizgiyle başlayan anahtarları ayıklar', () => {
      expect(alanaBagliHatalar({ ad: 'a', _genel: 'b' })).toEqual({ ad: 'a' });
    });

    it('ham kod ve HTTP durumu yalnızca teknik ayrıntıda yer alır', () => {
      expect(teknikAyrinti(hata({}))).toBe('DOGRULAMA_HATASI · HTTP 422');
      const ag = hatayiNormalizeEt(new TypeError('Failed to fetch'));
      expect(teknikAyrinti(ag)).toBe('AG_HATASI');
      expect(kullaniciMesaji(ag)).not.toMatch(/AG_HATASI|HTTP/);
    });
  });
});
