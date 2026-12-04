import type { Logger } from 'pino';
import pino from 'pino';
import { loggerSecenekleri } from './logger.js';
import type { Rol } from '../modules/oturum/aktor.js';

// Denetim izi (log tabanlı; şema değişikliği yok). "Kim, neyi, kime yaptı" sorusunun cevabı
// olay adı + aktör kimliği + hedef kimlikleriyle verilir. Ayrı alt logger (`kanal: 'denetim'`)
// kullanılır ki log toplayıcıda tek filtreyle ayrıştırılıp daha uzun saklanabilsin.
//
// KİŞİSEL VERİ YAZILMAZ: ad, e-posta, kullanıcı adı, IP, serbest metin (gerekçe/açıklama) yok.
// Yalnızca sayısal kimlikler ve sabit sözcüklü alanlar. Bu kısıt tip düzeyinde de zorlanır:
// `hedef` değerleri yalnızca number olabilir.

export type DenetimOlayi =
  | 'firma.pasiflestirme'
  | 'firma.aktiflestirme'
  | 'pozisyon.pasiflestirme'
  | 'basvuru.kabul'
  | 'staj.olusturma'
  | 'staj.durum_degisikligi'
  | 'ogrenci_yetkinlik.silme'
  | 'ogrenci_yetkinlik.koordinator_onay'
  | 'ogrenci_yetkinlik.koordinator_ret'
  | 'ogrenci_yetkinlik.koordinator_geri_alma'
  | 'ogrenci_yetkinlik.toplu_onay';

export type DenetimSonucu = 'basarili';

export interface DenetimAktoru {
  kullanici_id: number;
  rol: Rol;
}

export interface DenetimAlanlari {
  aktor: DenetimAktoru;
  // Yalnızca sayısal kimlikler (ör. { firma_id: 3 }). Metin/PII kabul edilmez.
  hedef: Readonly<Record<string, number>>;
  // Sayısal özet alanları (ör. etkilenen kayıt sayısı) ve sabit sözcüklü durum geçişleri.
  ayrinti?: Readonly<
    Record<string, number | 'planlandi' | 'devam_ediyor' | 'tamamlandi' | 'iptal'>
  >;
  sonuc?: DenetimSonucu;
}

export interface DenetimKaydi {
  olay: DenetimOlayi;
  alanlar: DenetimAlanlari;
}

// BAĞIMSIZ pino örneği (child DEĞİL): pino'da kök logger'ın `level` değeri çocuklara yayılır; server.ts
// LOG_LEVEL'ı kökte ayarladığından child kullanılsaydı LOG_LEVEL=warn/error iken denetim kayıtları sessizce
// kaybolurdu. Aynı biçim/redaksiyon seçenekleri kullanılır, seviye 'info'ya sabitlenir ve LOG_LEVEL'dan etkilenmez.
export const denetimLogger: Logger = pino({ ...loggerSecenekleri, level: 'info' }).child({
  kanal: 'denetim',
});

// Kaydı hemen yazar. Servisler bunu DOĞRUDAN transaction içinde çağırmamalıdır:
// geri alınan işlem loglanmamalı (bkz. denetimTamponu).
export function denetimKaydi(
  olay: DenetimOlayi,
  alanlar: DenetimAlanlari,
  hedefLogger: Pick<Logger, 'info'> = denetimLogger,
): void {
  hedefLogger.info(
    {
      olay,
      aktorKullaniciId: alanlar.aktor.kullanici_id,
      aktorRol: alanlar.aktor.rol,
      hedef: alanlar.hedef,
      ...(alanlar.ayrinti === undefined ? {} : { ayrinti: alanlar.ayrinti }),
      sonuc: alanlar.sonuc ?? 'basarili',
    },
    'Denetim kaydı',
  );
}

export interface DenetimTamponu {
  ekle(olay: DenetimOlayi, alanlar: DenetimAlanlari): void;
  // Transaction fonksiyonunun BAŞINDA çağrılır: withTransaction 40001/40P01'de fn'i yeniden
  // çalıştırır; önceki denemeden kalan kayıtlar atılmazsa aynı olay iki kez yazılırdı.
  sifirla(): void;
  // COMMIT başarıyla döndükten SONRA çağrılır. Transaction hata fırlatırsa bu satıra hiç gelinmez
  // ve tamponda kalan kayıtlar çöpe gider: geri alınan işlem iz bırakmaz.
  yaz(): void;
}

export function denetimTamponuOlustur(
  hedefLogger: Pick<Logger, 'info'> = denetimLogger,
): DenetimTamponu {
  let bekleyenler: DenetimKaydi[] = [];
  return {
    ekle(olay, alanlar) {
      bekleyenler.push({ olay, alanlar });
    },
    sifirla() {
      bekleyenler = [];
    },
    yaz() {
      const yazilacaklar = bekleyenler;
      bekleyenler = [];
      for (const kayit of yazilacaklar) {
        denetimKaydi(kayit.olay, kayit.alanlar, hedefLogger);
      }
    },
  };
}

export function denetimAktoru(aktor: { kullanici_id: number; rol: Rol }): DenetimAktoru {
  return { kullanici_id: aktor.kullanici_id, rol: aktor.rol };
}
