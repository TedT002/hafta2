import { describe, expect, it } from 'vitest';
import type { KullaniciRolu, OturumDTO } from '../src/api/types';
import {
  OTURUM_BASLANGIC,
  ROL_SEKMELERI,
  ROL_VARSAYILAN_SEKME,
  benDurumunuSonucaEsle,
  csrfGerektirenMetotMu,
  efektifSekme,
  izinliSekmeler,
  izinsizSekmeDuzeltmesi,
  oturumGecisi,
  rolluSekmeSorgusu,
  yanitiSiniflandir,
  type OturumDurumu,
} from '../src/utils/oturum';
import { GIRIS_COK_DENEME, GIRIS_GENEL_HATA, girisHataMesaji } from '../src/utils/oturumMesajlari';
import { SEKMELER } from '../src/utils/urlDurumu';

function dto(rol: KullaniciRolu, sifreDegistirilmeli = false): OturumDTO {
  return {
    kullanici_id: 1,
    rol,
    gorunen_ad: 'Test Kullanıcı',
    ogrenci_id: rol === 'ogrenci' ? 1 : null,
    firma_id: rol === 'firma' ? 1 : null,
    koordinator_id: rol === 'koordinator' ? 1 : null,
    sifre_degistirilmeli: sifreDegistirilmeli,
    son_kullanma: '2026-12-02T17:30:00.000Z',
    csrf_token: 'x'.repeat(43),
  };
}

describe('GET /oturum/ben eşlemesi (404 / 401 / 200)', () => {
  it('200 → oturum', () => {
    expect(benDurumunuSonucaEsle(200, dto('firma'))).toEqual({
      tur: 'oturum',
      oturum: dto('firma'),
    });
  });
  it('401 → oturumYok (giriş ekranı)', () => {
    expect(benDurumunuSonucaEsle(401)).toEqual({ tur: 'oturumYok' });
  });
  it('404 → uclarYok (geriye uyum)', () => {
    expect(benDurumunuSonucaEsle(404)).toEqual({ tur: 'uclarYok' });
  });
  it.each([500, 502, 503, 429, 0])('%i → hata (sessizce oturumsuz varsayılmaz)', (kod) => {
    expect(benDurumunuSonucaEsle(kod).tur).toBe('hata');
  });
  it('200 ama gövde yoksa hata', () => {
    expect(benDurumunuSonucaEsle(200).tur).toBe('hata');
  });
});

describe('oturum durum makinesi', () => {
  const ben = (sonuc: Parameters<typeof benDurumunuSonucaEsle>[0], d?: OturumDTO): OturumDurumu =>
    oturumGecisi(OTURUM_BASLANGIC, { tur: 'benYaniti', sonuc: benDurumunuSonucaEsle(sonuc, d) });

  it('başlangıç yukleniyor', () => {
    expect(OTURUM_BASLANGIC.tur).toBe('yukleniyor');
  });
  it('ben 404 → oturumsuzMod (bugünkü gibi çalışır)', () => {
    expect(ben(404)).toEqual({ tur: 'oturumsuzMod' });
  });
  it('ben 401 → oturumsuz, sonlanma bildirimi yok', () => {
    expect(ben(401)).toEqual({ tur: 'oturumsuz', sonlandi: false });
  });
  it('ben 200 → oturumlu', () => {
    expect(ben(200, dto('koordinator')).tur).toBe('oturumlu');
  });
  it('ben 200 + sifre_degistirilmeli → sifreDegisimi (İK-32)', () => {
    expect(ben(200, dto('ogrenci', true)).tur).toBe('sifreDegisimi');
  });
  it('ben 503 → hata, yenidenDene → yukleniyor', () => {
    const h = ben(503);
    expect(h.tur).toBe('hata');
    expect(oturumGecisi(h, { tur: 'yenidenDene' })).toEqual(OTURUM_BASLANGIC);
  });
  it('yenidenDene hata dışındaki durumu değiştirmez', () => {
    const d: OturumDurumu = { tur: 'oturumlu', oturum: dto('firma') };
    expect(oturumGecisi(d, { tur: 'yenidenDene' })).toBe(d);
  });
  it('girişten sonra bayrağa göre oturumlu veya sifreDegisimi', () => {
    const oturumsuz: OturumDurumu = { tur: 'oturumsuz', sonlandi: false };
    expect(oturumGecisi(oturumsuz, { tur: 'girisBasarili', oturum: dto('firma') }).tur).toBe(
      'oturumlu',
    );
    expect(oturumGecisi(oturumsuz, { tur: 'girisBasarili', oturum: dto('firma', true) }).tur).toBe(
      'sifreDegisimi',
    );
  });
  it('şifre değişince sifreDegisimi → oturumlu', () => {
    const d: OturumDurumu = { tur: 'sifreDegisimi', oturum: dto('ogrenci', true) };
    expect(oturumGecisi(d, { tur: 'sifreDegisti', oturum: dto('ogrenci') }).tur).toBe('oturumlu');
  });
  it('çıkış → oturumsuz', () => {
    expect(oturumGecisi({ tur: 'oturumlu', oturum: dto('firma') }, { tur: 'cikis' })).toEqual({
      tur: 'oturumsuz',
      sonlandi: false,
    });
  });
  it('çalışırken 401 → oturumsuz ve sonlandi=true', () => {
    expect(oturumGecisi({ tur: 'oturumlu', oturum: dto('firma') }, { tur: 'oturumDustu' })).toEqual(
      { tur: 'oturumsuz', sonlandi: true },
    );
    expect(
      oturumGecisi({ tur: 'sifreDegisimi', oturum: dto('firma', true) }, { tur: 'oturumDustu' }),
    ).toEqual({ tur: 'oturumsuz', sonlandi: true });
  });
  it('geriye uyum modunda 401 (zorlama sonradan açıldı) → giriş ekranı', () => {
    expect(oturumGecisi({ tur: 'oturumsuzMod' }, { tur: 'oturumDustu' }).tur).toBe('oturumsuz');
  });
  it('oturumsuzken ve yüklenirken 401 durumu korur', () => {
    const o: OturumDurumu = { tur: 'oturumsuz', sonlandi: false };
    expect(oturumGecisi(o, { tur: 'oturumDustu' })).toBe(o);
    expect(oturumGecisi(OTURUM_BASLANGIC, { tur: 'oturumDustu' })).toBe(OTURUM_BASLANGIC);
  });
  it('403 SIFRE_DEGISTIRILMELI: oturumlu → sifreDegisimi', () => {
    const sonuc = oturumGecisi(
      { tur: 'oturumlu', oturum: dto('firma') },
      { tur: 'sifreDegisimiGerekli' },
    );
    expect(sonuc.tur).toBe('sifreDegisimi');
  });
});

describe('rol → sekme tablosu', () => {
  it('koordinatör tüm sekmeleri görür', () => {
    expect([...ROL_SEKMELERI.koordinator].sort()).toEqual([...SEKMELER].sort());
  });
  it('firma: akış, öğrenci filtresi ve karşılaştırma yok', () => {
    expect(ROL_SEKMELERI.firma).toEqual([
      'yetkinlikler',
      'firmalar',
      'stajlar',
      'pozisyonlar',
      'raporlar',
    ]);
  });
  it('öğrenci: firmalar ve öğrenci filtresi yok', () => {
    expect(ROL_SEKMELERI.ogrenci).not.toContain('firmalar');
    expect(ROL_SEKMELERI.ogrenci).not.toContain('ogrenci-filtre');
    expect(ROL_SEKMELERI.ogrenci).toContain('karsilastirma');
  });
  it('varsayılan sekmeler (AC-01.1) ve her biri rolün izinli kümesinde', () => {
    expect(ROL_VARSAYILAN_SEKME).toEqual({
      ogrenci: 'akis',
      firma: 'stajlar',
      koordinator: 'ogrenci-filtre',
    });
    for (const rol of ['ogrenci', 'firma', 'koordinator'] as const) {
      expect(ROL_SEKMELERI[rol]).toContain(ROL_VARSAYILAN_SEKME[rol]);
    }
  });
  it('rol yoksa (geriye uyum) tüm sekmeler görünür', () => {
    expect(izinliSekmeler(null)).toEqual(SEKMELER);
  });
});

describe('sekme çözümleme', () => {
  it('rolsüz modda eski davranış: parametresiz → akış', () => {
    expect(efektifSekme('', null)).toBe('akis');
    expect(efektifSekme('?sekme=raporlar', null)).toBe('raporlar');
    expect(efektifSekme('?sekme=bozuk', null)).toBe('akis');
  });
  it('parametresiz → rolün varsayılanı', () => {
    expect(efektifSekme('', 'koordinator')).toBe('ogrenci-filtre');
    expect(efektifSekme('', 'firma')).toBe('stajlar');
  });
  it('izinli sekme korunur', () => {
    expect(efektifSekme('?sekme=raporlar', 'firma')).toBe('raporlar');
    expect(efektifSekme('?sekme=akis', 'koordinator')).toBe('akis');
  });
  it('öğrenci ?sekme=ogrenci-filtre yazarsa varsayılana yönlenir', () => {
    expect(efektifSekme('?sekme=ogrenci-filtre', 'ogrenci')).toBe('akis');
    expect(izinsizSekmeDuzeltmesi('?sekme=ogrenci-filtre', 'ogrenci')).toBe('?sekme=akis');
  });
  it('düzeltme gerekmiyorsa null; rolsüz modda hiç dokunulmaz', () => {
    expect(izinsizSekmeDuzeltmesi('?sekme=raporlar', 'firma')).toBeNull();
    expect(izinsizSekmeDuzeltmesi('', 'firma')).toBeNull();
    expect(izinsizSekmeDuzeltmesi('?sekme=ogrenci-filtre', null)).toBeNull();
  });
  it('rollü modda sekme parametresi her zaman yazılır', () => {
    expect(rolluSekmeSorgusu('akis', 'koordinator')).toBe('?sekme=akis');
    expect(efektifSekme(rolluSekmeSorgusu('akis', 'koordinator'), 'koordinator')).toBe('akis');
    expect(rolluSekmeSorgusu('akis', null)).toBe('');
    expect(rolluSekmeSorgusu('raporlar', null)).toBe('?sekme=raporlar');
  });
});

describe('yanıt sınıflandırma (401/403/404)', () => {
  it('401 → oturumDustu', () => {
    expect(yanitiSiniflandir(401, 'KIMLIK_DOGRULANMADI', false)).toBe('oturumDustu');
  });
  it('403 koda göre ayrışır', () => {
    expect(yanitiSiniflandir(403, 'SIFRE_DEGISTIRILMELI', false)).toBe('sifreDegisimiGerekli');
    expect(yanitiSiniflandir(403, 'CSRF_GECERSIZ', false)).toBe('csrfGecersiz');
    expect(yanitiSiniflandir(403, 'YETKISIZ', false)).toBe('yetkisiz');
  });
  it('404 yalnızca oturum ucunda "uç yok" sayılır', () => {
    expect(yanitiSiniflandir(404, 'YOL_BULUNAMADI', true)).toBe('oturumUclariYok');
    expect(yanitiSiniflandir(404, 'KAYIT_BULUNAMADI', false)).toBe('digeri');
  });
  it('CSRF yalnızca durum değiştiren metotlarda gerekir', () => {
    for (const m of ['POST', 'PATCH', 'PUT', 'DELETE', 'post']) {
      expect(csrfGerektirenMetotMu(m)).toBe(true);
    }
    for (const m of ['GET', 'HEAD', 'OPTIONS']) {
      expect(csrfGerektirenMetotMu(m)).toBe(false);
    }
  });
});

describe('giriş hata mesajı', () => {
  it('401 ve 422 aynı genel mesajı verir (alan/hesap durumu sızmaz)', () => {
    expect(girisHataMesaji(401, 'Kullanıcı adı veya şifre hatalı')).toBe(GIRIS_GENEL_HATA);
    expect(girisHataMesaji(422, 'başka')).toBe(GIRIS_GENEL_HATA);
  });
  it('429 bekleme metni, ağ hatası kendi mesajı', () => {
    expect(girisHataMesaji(429, 'x')).toBe(GIRIS_COK_DENEME);
    expect(girisHataMesaji(0, 'Sunucuya ulaşılamadı.')).toBe('Sunucuya ulaşılamadı.');
  });
});
