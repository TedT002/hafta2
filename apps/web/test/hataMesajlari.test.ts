import { describe, expect, it } from 'vitest';
import {
  ApiIstemciHatasi,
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
  });

  it('AbortError zaman aşımı/iptal mesajı üretir', () => {
    const sonuc = hatayiNormalizeEt(new DOMException('İptal', 'AbortError'));
    expect(sonuc.kod).toBe('AG_HATASI');
    expect(sonuc.agHatasiMi).toBe(true);
  });
});
