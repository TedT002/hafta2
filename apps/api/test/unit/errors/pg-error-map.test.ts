// PostgreSQL hata eşlemesi (sözleşme 5.4 ve 5.5). Her tablo satırı için girdi → çıktı denetlenir.
// Girdi sahte PostgreSQL hatasıdır: pg kütüphanesinin yapısal alanları (code, severity, constraint).
import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/errors/app-error.js';
import {
  isPgHatasi,
  islemde,
  pgHatasiniEsle,
  type Islem,
} from '../../../src/errors/pg-error-map.js';
import { MESAJ } from '../../../src/errors/messages.js';

function pgHata(
  code: string,
  constraint?: string,
  message = 'ham veritabanı mesajı',
): Error & { code: string; severity: string; constraint?: string } {
  return Object.assign(new Error(message), {
    code,
    severity: 'ERROR',
    ...(constraint === undefined ? {} : { constraint }),
  });
}

function esle(hata: unknown, islem?: Islem): AppError {
  const sonuc = pgHatasiniEsle(hata, islem);
  if (!(sonuc instanceof AppError)) {
    throw new Error('Beklenen AppError dönmedi');
  }
  return sonuc;
}

describe('isPgHatasi', () => {
  it('SQLSTATE ve severity taşıyan nesneyi PostgreSQL hatası sayar', () => {
    expect(isPgHatasi(pgHata('23505'))).toBe(true);
  });

  it('yalnızca code taşıyan sistem hatasını (ECONNREFUSED) PostgreSQL hatası saymaz', () => {
    expect(isPgHatasi(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))).toBe(false);
  });
});

describe('23505 benzersizlik ihlali (sözleşme 5.4)', () => {
  it.each([
    ['uq_firma_ad', 'ad', MESAJ.firma.firmaAdiVar, 'BENZERSIZ_CAKISMA'],
    [
      'uq_kullanici_kullanici_adi',
      'kullanici_adi',
      MESAJ.firma.kullaniciAdiVar,
      'BENZERSIZ_CAKISMA',
    ],
    ['uq_kullanici_eposta', 'eposta', MESAJ.firma.epostaVar, 'BENZERSIZ_CAKISMA'],
    ['uq_yetkinlik_ad', 'ad', MESAJ.yetkinlik.zatenMevcut, 'BENZERSIZ_CAKISMA'],
    ['uq_staj_basvuru', 'basvuru_id', MESAJ.staj.basvuruZatenStajVar, 'BENZERSIZ_CAKISMA'],
    [
      'uq_ogrenci_yetkinlik_seviye',
      'seviye_id',
      MESAJ.ogrenciYetkinlik.zatenVar,
      'BENZERSIZ_CAKISMA',
    ],
  ])('%s kısıtı → 409 ve %s alanı', (kisit, alan, mesaj, kod) => {
    const sonuc = esle(pgHata('23505', kisit));

    expect(sonuc.httpDurum).toBe(409);
    expect(sonuc.kod).toBe(kod);
    expect(sonuc.message).toBe(mesaj);
    expect(sonuc.alanlar).toEqual({ [alan]: mesaj });
  });

  it('tanınmayan 23505 kısıtı genel mesajla alan bilgisi olmadan 409 döner', () => {
    const sonuc = esle(pgHata('23505', 'uq_bilinmeyen_bir_sey'));

    expect(sonuc.httpDurum).toBe(409);
    expect(sonuc.kod).toBe('BENZERSIZ_CAKISMA');
    expect(sonuc.message).toBe('Kayıt zaten mevcut');
    expect(sonuc.alanlar).toEqual({});
  });
});

describe('23503 yabancı anahtar ihlali (sözleşme 5.4, işlem bağlamına göre)', () => {
  it.each([
    ['fk_firma_sektor', 'sektor_id', MESAJ.firma.sektorBulunamadi],
    ['fk_yetkinlik_kategori', 'kategori_id', MESAJ.yetkinlik.kategoriBulunamadi],
    ['fk_staj_basvuru', 'basvuru_id', MESAJ.staj.basvuruBulunamadi],
    ['fk_ogrenci_yetkinlik_yetkinlik', 'yetkinlik_id', MESAJ.ogrenciYetkinlik.yetkinlikBulunamadi],
    ['fk_ogrenci_yetkinlik_seviye', 'seviye_id', MESAJ.ogrenciYetkinlik.seviyeBulunamadi],
  ] as const)('ekleme bağlamında %s → 422 DOGRULAMA_HATASI, alan %s', (kisit, alan, mesaj) => {
    const sonuc = esle(pgHata('23503', kisit), 'ekleme');

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.kod).toBe('DOGRULAMA_HATASI');
    expect(sonuc.alanlar).toEqual({ [alan]: mesaj });
  });

  it('güncelleme bağlamında fk_firma_sektor de 422 sektor_id döner', () => {
    const sonuc = esle(pgHata('23503', 'fk_firma_sektor'), 'guncelleme');

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.alanlar).toEqual({ sektor_id: MESAJ.firma.sektorBulunamadi });
  });

  it.each([
    'fk_pozisyon_yetkinlik_yetkinlik',
    'fk_ogrenci_yetkinlik_yetkinlik',
    'fk_yetkinlik_talebi_yetkinlik',
  ])('silme bağlamında %s → 409 KULLANIMDA (yetkinlik mesajı, alan yok)', (kisit) => {
    const sonuc = esle(pgHata('23503', kisit), 'silme');

    expect(sonuc.httpDurum).toBe(409);
    expect(sonuc.kod).toBe('KULLANIMDA');
    expect(sonuc.message).toBe('Bu yetkinlik kullanımda olduğu için silinemez.');
    expect(sonuc.alanlar).toEqual({});
  });

  it('silme bağlamında bilinmeyen kısıt → 409 KULLANIMDA genel mesajla', () => {
    const sonuc = esle(pgHata('23503', 'fk_baska_tablo'), 'silme');

    expect(sonuc.httpDurum).toBe(409);
    expect(sonuc.kod).toBe('KULLANIMDA');
    expect(sonuc.message).toBe('Bu kayıt kullanımda olduğu için silinemez.');
  });

  it('ekleme bağlamında bilinmeyen kısıt → 422 "İlişkili kayıt bulunamadı." (alan yok)', () => {
    const sonuc = esle(pgHata('23503', 'fk_baska_tablo'), 'ekleme');

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.message).toBe('İlişkili kayıt bulunamadı.');
    expect(sonuc.alanlar).toEqual({});
  });

  it('aynı kısıt ekleme bağlamında silme ile AYNI sonucu vermez (ayrım testi)', () => {
    const silme = esle(pgHata('23503', 'fk_pozisyon_yetkinlik_yetkinlik'), 'silme');
    const ekleme = esle(pgHata('23503', 'fk_pozisyon_yetkinlik_yetkinlik'), 'ekleme');

    expect(silme.httpDurum).toBe(409);
    expect(ekleme.httpDurum).toBe(422);
  });

  it('bağlam verilmezse bilinen kısıt yine de alanına eşlenir', () => {
    const sonuc = esle(pgHata('23503', 'fk_yetkinlik_kategori'));

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.alanlar).toEqual({ kategori_id: MESAJ.yetkinlik.kategoriBulunamadi });
  });
});

describe('23001 onaylı kayıt silme (İK-06, sözleşme 5.4)', () => {
  it('409 KULLANIMDA ile İK-06 mesajını döner', () => {
    const sonuc = esle(pgHata('23001', 'trg_ogrenci_yetkinlik_ik06_silme'));

    expect(sonuc.httpDurum).toBe(409);
    expect(sonuc.kod).toBe('KULLANIMDA');
    expect(sonuc.message).toBe('Onaylanmış yetkinlik kaydı silinemez.');
    expect(sonuc.alanlar).toEqual({});
  });
});

describe('23514 kontrol ihlali ve İK trigger mesajları (sözleşme 5.5)', () => {
  it.each([
    ['İK-18: Pasif pozisyona başvuru yapılamaz (pozisyon_id=1)', MESAJ.ik.IK18],
    [
      'İK-22: Kabul edilen başvurunun staj kaydı aynı işlemde oluşturulmalıdır (basvuru_id=1)',
      MESAJ.ik.IK22,
    ],
    ['İK-28: firma profili yalnızca rolü "firma" olan kullanıcıya bağlanabilir', MESAJ.ik.IK28],
    [
      'İK-23: Staj yalnızca kabul edilmiş başvurudan oluşturulabilir (basvuru_id=1, durum=ret)',
      MESAJ.ik.IK23Staj,
    ],
    [
      'İK-23: Stajı oluşturulmuş başvurunun kabul durumu değiştirilemez (basvuru_id=1, kabul → ret)',
      MESAJ.ik.IK23Geri,
    ],
    [
      'İK-51: Kapanmış başvurunun durumu değiştirilemez (basvuru_id=1, kapandi → kabul)',
      MESAJ.ik.IK51Geri,
    ],
    [
      'İK-51: Başvuru yalnızca stajı sonlanmış (tamamlandi/iptal) kabul başvurusundan kapanabilir (basvuru_id=1)',
      MESAJ.ik.IK51Kapanma,
    ],
    [
      'İK-52: Sonlanmış staj başka bir duruma geçemez (staj_id=1, tamamlandi → devam_ediyor)',
      MESAJ.ik.IK52,
    ],
    ['İK-52: Sonlanmış staj güncellenemez (staj_id=1, iptal → planlandi)', MESAJ.ik.IK52],
    ['İK-39: Sektörü seçilmemiş firma pozisyon açamaz (firma_id=1)', MESAJ.ik.IK39Pozisyon],
    [
      'İK-39: Aktif pozisyonu olan firmanın sektörü kaldırılamaz (firma_id=1)',
      MESAJ.ik.IK39Kaldirma,
    ],
    ['İK-04: Yeni seviye (1) yüksek olmalıdır', MESAJ.ik.IK04],
    ['İK-11: firma kararı yalnızca stajı devam eden öğrenci için', MESAJ.ik.IK11],
  ])('trigger mesajı "%s" → IS_KURALI_IHLALI ve sözlük metni', (mesaj, beklenen) => {
    const sonuc = esle(pgHata('23514', undefined, mesaj));

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.kod).toBe('IS_KURALI_IHLALI');
    expect(sonuc.message).toBe(beklenen);
  });

  it('İK-04 ihlali seviye_id alanıyla raporlanır', () => {
    const sonuc = esle(pgHata('23514', undefined, 'İK-04: Yeni seviye (1) yüksek olmalıdır'));

    expect(sonuc.alanlar).toEqual({ seviye_id: MESAJ.ik.IK04 });
  });

  it('İK kodu sözlükte olmayan trigger için genel iş kuralı mesajı döner', () => {
    const sonuc = esle(
      pgHata('23514', undefined, 'İK-37: Başka bir firmanın verdiği karar değiştirilemez'),
    );

    expect(sonuc.kod).toBe('IS_KURALI_IHLALI');
    expect(sonuc.message).toBe(MESAJ.genel.isKuraliGenel);
  });

  it('İK kodu olmayan ve ck_ öneki de olmayan 23514 için genel iş kuralı mesajı döner', () => {
    const sonuc = esle(pgHata('23514', undefined, 'bilinmeyen bir kontrol'));

    expect(sonuc.kod).toBe('IS_KURALI_IHLALI');
    expect(sonuc.message).toBe('İş kuralı ihlal edildi; işlem tamamlanamadı.');
  });

  it('ck_staj_bitis_tarihi → 422 DOGRULAMA_HATASI, bitis_tarihi alanı', () => {
    const sonuc = esle(
      pgHata('23514', 'ck_staj_bitis_tarihi', 'new row violates check constraint'),
    );

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.kod).toBe('DOGRULAMA_HATASI');
    expect(sonuc.alanlar).toEqual({ bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce });
  });

  it('diğer ck_ kısıtları → 422 DOGRULAMA_HATASI, alan yok, genel mesaj', () => {
    const sonuc = esle(pgHata('23514', 'ck_ogrenci_sinif', 'new row violates check constraint'));

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.kod).toBe('DOGRULAMA_HATASI');
    expect(sonuc.message).toBe('Girilen değer kurallara uymuyor.');
    expect(sonuc.alanlar).toEqual({});
  });
});

describe('diğer SQLSTATE sınıfları (sözleşme 5.4)', () => {
  it('23502 (boş zorunlu alan) → 500 SUNUCU_HATASI; ham mesaj yanıta girmez', () => {
    const sonuc = esle(pgHata('23502', undefined, 'null value in column "ad" violates not-null'));

    expect(sonuc.httpDurum).toBe(500);
    expect(sonuc.kod).toBe('SUNUCU_HATASI');
    expect(sonuc.message).toBe(MESAJ.genel.sunucuHatasi);
  });

  it.each(['22001', '22P02', '22007', '22008'])(
    'biçim hatası %s → 422 DOGRULAMA_HATASI "biçim geçersiz"',
    (kod) => {
      const sonuc = esle(pgHata(kod));

      expect(sonuc.httpDurum).toBe(422);
      expect(sonuc.kod).toBe('DOGRULAMA_HATASI');
      expect(sonuc.message).toBe('Girilen değer biçimi geçersiz.');
      expect(sonuc.alanlar).toEqual({});
    },
  );

  it.each(['40001', '40P01'])('eşzamanlılık hatası %s → 409 ESZAMANLI_ISLEM', (kod) => {
    const sonuc = esle(pgHata(kod));

    expect(sonuc.httpDurum).toBe(409);
    expect(sonuc.kod).toBe('ESZAMANLI_ISLEM');
  });

  it.each(['08006', '08001', '57P01', '53300'])(
    'bağlantı/kaynak hatası %s → 503 VERITABANI_ERISILEMIYOR',
    (kod) => {
      const sonuc = esle(pgHata(kod));

      expect(sonuc.httpDurum).toBe(503);
      expect(sonuc.kod).toBe('VERITABANI_ERISILEMIYOR');
    },
  );

  it('sistem bağlantı hatası ECONNREFUSED → 503 VERITABANI_ERISILEMIYOR', () => {
    const sonuc = esle(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }));

    expect(sonuc.httpDurum).toBe(503);
  });

  it('havuz zaman aşımı mesajı → 503 VERITABANI_ERISILEMIYOR', () => {
    const sonuc = esle(new Error('timeout exceeded when trying to connect'));

    expect(sonuc.httpDurum).toBe(503);
  });
});

describe('bilinmeyen hata ve 500 yolu', () => {
  it('tanınmayan SQLSTATE (42P01) için null döner; çağıran 500 olarak ele alır', () => {
    expect(pgHatasiniEsle(pgHata('42P01', undefined, 'relation "x" does not exist'))).toBeNull();
  });

  it('PostgreSQL dışı sıradan hata için null döner', () => {
    expect(pgHatasiniEsle(new TypeError('beklenmeyen'))).toBeNull();
  });

  it('islemde tanınmayan hatayı olduğu gibi yeniden fırlatır (üst katman 500 üretir)', async () => {
    const ozgun = pgHata('42P01', undefined, 'relation "x" does not exist');

    await expect(islemde('ekleme', () => Promise.reject(ozgun))).rejects.toBe(ozgun);
  });

  it('islemde eşlenebilen hatayı AppError olarak fırlatır', async () => {
    await expect(
      islemde('ekleme', () => Promise.reject(pgHata('23505', 'uq_firma_ad'))),
    ).rejects.toMatchObject({ httpDurum: 409, kod: 'BENZERSIZ_CAKISMA' });
  });

  it('ham veri tabanı mesajı AppError mesajına hiçbir koşulda taşınmaz', () => {
    const sonuc = esle(pgHata('23514', 'ck_bilinmeyen', 'GIZLI-SQL-METNI: detail sızıntısı'));

    expect(sonuc.message).not.toContain('GIZLI-SQL-METNI');
    expect(JSON.stringify(sonuc.alanlar)).not.toContain('GIZLI-SQL-METNI');
  });
});

describe('İK trigger hataları alan bilgisi taşır (sözleşme 5.5)', () => {
  it.each([
    ['İK-18: Pasif pozisyona başvuru yapılamaz (pozisyon_id=1)', 'pozisyon_id'],
    [
      'İK-22: Kabul edilen başvurunun staj kaydı aynı işlemde oluşturulmalıdır (basvuru_id=1)',
      'basvuru_id',
    ],
    [
      'İK-23: Staj yalnızca kabul edilmiş başvurudan oluşturulabilir (basvuru_id=1, durum=ret)',
      'basvuru_id',
    ],
    [
      'İK-23: Stajı oluşturulmuş başvurunun kabul durumu değiştirilemez (basvuru_id=1, kabul → ret)',
      'durum',
    ],
    ['İK-51: Kapanmış başvurunun durumu değiştirilemez (basvuru_id=1, kapandi → kabul)', 'durum'],
    [
      'İK-51: Başvuru yalnızca stajı sonlanmış (tamamlandi/iptal) kabul başvurusundan kapanabilir (basvuru_id=1)',
      'durum',
    ],
    ['İK-52: Sonlanmış staj başka bir duruma geçemez (staj_id=1, iptal → planlandi)', 'durum'],
    ['İK-39: Sektörü seçilmemiş firma pozisyon açamaz (firma_id=1)', 'sektor_id'],
    ['İK-39: Aktif pozisyonu olan firmanın sektörü kaldırılamaz (firma_id=1)', 'sektor_id'],
  ])('"%s" → alanlar.%s', (mesaj, alan) => {
    const sonuc = esle(pgHata('23514', undefined, mesaj));

    expect(sonuc.alanlar).toHaveProperty(alan);
    expect(Object.keys(sonuc.alanlar)).toEqual([alan]);
  });

  it('İK-06 ve sözlükte alanı olmayan kurallar alan taşımaz', () => {
    expect(esle(pgHata('23001', 'trg_ogrenci_yetkinlik_ik06_silme')).alanlar).toEqual({});
  });
});

describe('55P03 kilit zaman aşımı (lock_timeout, sözleşme 5.4)', () => {
  it('409 ESZAMANLI_ISLEM ile kilit mesajını döner; 500 değildir', () => {
    const sonuc = esle(pgHata('55P03', undefined, 'canceling statement due to lock timeout'));

    expect(sonuc.httpDurum).toBe(409);
    expect(sonuc.kod).toBe('ESZAMANLI_ISLEM');
    expect(sonuc.message).toBe(MESAJ.genel.kilitZamanAsimi);
    expect(sonuc.alanlar).toEqual({});
    expect(sonuc.message).not.toContain('lock timeout');
  });
});

describe('geçersiz karakter ve bağlantı kesilmesi (sözleşme 5.4, güncel davranış)', () => {
  it('22021 (NUL karakter) → 422 DOGRULAMA_HATASI, biçim mesajı', () => {
    const sonuc = esle(pgHata('22021', undefined, 'invalid byte sequence'));

    expect(sonuc.httpDurum).toBe(422);
    expect(sonuc.kod).toBe('DOGRULAMA_HATASI');
  });

  it('"Connection terminated" mesajlı bağlantı kesilmesi → 503 VERITABANI_ERISILEMIYOR', () => {
    const sonuc = esle(new Error('Connection terminated unexpectedly'));

    expect(sonuc.httpDurum).toBe(503);
    expect(sonuc.kod).toBe('VERITABANI_ERISILEMIYOR');
  });
});
