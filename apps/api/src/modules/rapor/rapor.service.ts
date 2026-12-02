import type { Pool } from 'pg';
import { withTransaction } from '../../db/query.js';
import { dogrulamaHatasi, kayitBulunamadi } from '../../errors/app-error.js';
import { MESAJ } from '../../errors/messages.js';
import type { Aktor } from '../oturum/aktor.js';
import { okumaKapsami } from '../yetki/kapsam.js';
import { findOgrenciOzetById } from '../ogrenci/ogrenci.repository.js';
import {
  enCokTalepEdilenYetkinlikler,
  findSektorById,
  ogrenciSektorKarsilastirma,
  sektorAktifPozisyonSayisi,
  sektorBeklentisi,
  tutarliOkumaBaslat,
  type KarsilastirmaRow,
  type SektorBeklentiRow,
  type SektorRow,
  type TalepRow,
} from './rapor.repository.js';
import type { TalepRaporuSorgusu } from './rapor.schemas.js';

// İK-41 eşiği; sorgu dosyasında 10 * sayı >= 3 * toplam olarak uygulanır. Yanıtta bilgi olarak döner.
export const ESIK_YUZDE = 30;
// SMALLINT üst sınırı: bundan büyük sektor kimliği PostgreSQL'e gönderilmez (taşma hatası verirdi).
const SMALLINT_EN_BUYUK = 32767;

// Sözleşme 2.5: bilgi.kod değerleri hata kodu değildir.
export type BilgiKodu =
  'AKTIF_POZISYON_YOK' | 'ESIK_GECEN_YETKINLIK_YOK' | 'YETKINLIK_BEKLENTISI_YOK';

export interface Bilgi {
  kod: BilgiKodu;
  mesaj: string;
}

export interface SektorOzetDTO {
  sektor_id: number;
  ad: string;
}

export interface SektorBeklentiDTO {
  sektor: SektorOzetDTO;
  aktif_pozisyon_sayisi: number;
  esik_yuzde: number;
  veri: SektorBeklentiRow[];
  bilgi: Bilgi | null;
}

export interface KarsilastirmaOzeti {
  toplam: number;
  karsilanan: number;
  seviye_yetersiz: number;
  eksik: number;
}

export interface SektorKarsilastirmaDTO {
  ogrenci: {
    ogrenci_id: number;
    ogrenci_no: string;
    ad: string;
    soyad: string;
    bolum: string;
    sinif: number;
    aktif_mi: boolean;
  };
  sektor: SektorOzetDTO;
  aktif_pozisyon_sayisi: number;
  esik_yuzde: number;
  ozet: KarsilastirmaOzeti;
  veri: KarsilastirmaRow[];
  bilgi: Bilgi | null;
}

export interface TalepRaporuDTO {
  kapsam: { sektor: SektorOzetDTO | null; aktif_pozisyon_sayisi: number };
  veri: TalepRow[];
  bilgi: Bilgi | null;
}

// Bilgi karar tablosu (sözleşme 2.5) — saf fonksiyon, I/O yok, birim testli.
//  - aktif pozisyon sayısı 0           → AKTIF_POZISYON_YOK (ana sorgu zaten çalışmaz)
//  - sayı > 0 ve sonuç boş             → boşluğun nedeni rapor türüne göre:
//      'esik'      (beklenti/karşılaştırma): %30 eşiğini geçen yetkinlik yok
//      'beklenti'  (talep raporu)          : hiçbir pozisyonda beklenti tanımlı değil
//  - sonuç dolu                        → null
export function bilgiBelirle(girdi: {
  aktifPozisyonSayisi: number;
  satirSayisi: number;
  bosNedeni: 'esik' | 'beklenti';
  sektorSecili: boolean;
}): Bilgi | null {
  if (girdi.aktifPozisyonSayisi === 0) {
    return {
      kod: 'AKTIF_POZISYON_YOK',
      mesaj: girdi.sektorSecili
        ? MESAJ.rapor.aktifPozisyonYokSektor
        : MESAJ.rapor.aktifPozisyonYokGenel,
    };
  }
  if (girdi.satirSayisi > 0) {
    return null;
  }
  return girdi.bosNedeni === 'esik'
    ? { kod: 'ESIK_GECEN_YETKINLIK_YOK', mesaj: MESAJ.rapor.esikGecenYetkinlikYok }
    : { kod: 'YETKINLIK_BEKLENTISI_YOK', mesaj: MESAJ.rapor.yetkinlikBeklentisiYok };
}

// Özet, veri satırlarından hesaplanır (sözleşme 5.2). sonuc metni sorgunun döndürdüğü değerdir.
export function ozetHesapla(
  satirlar: readonly Pick<KarsilastirmaRow, 'sonuc'>[],
): KarsilastirmaOzeti {
  let karsilanan = 0;
  let seviyeYetersiz = 0;
  let eksik = 0;
  for (const satir of satirlar) {
    // Üç değer açıkça eşlenir; bilinmeyen değer sessizce "Eksik" sayılmaz. Analistin SQL'i
    // değişirse sorun görünür olur (error-handler 500'e çevirir ve loglar).
    const sonuc: KarsilastirmaRow['sonuc'] = satir.sonuc;
    switch (sonuc) {
      case 'Karşılanıyor':
        karsilanan += 1;
        break;
      case 'Seviye yetersiz':
        seviyeYetersiz += 1;
        break;
      case 'Eksik':
        eksik += 1;
        break;
      default: {
        // Kapsamlılık denetimi: KarsilastirmaRow.sonuc'a yeni değer eklenirse derleme burada kırılır.
        const beklenmeyen: never = sonuc;
        throw new Error(`Bilinmeyen karşılaştırma sonucu: "${String(beklenmeyen)}"`);
      }
    }
  }
  return {
    toplam: satirlar.length,
    karsilanan,
    seviye_yetersiz: seviyeYetersiz,
    eksik,
  };
}

function sektorOzet(sektor: SektorRow): SektorOzetDTO {
  return { sektor_id: sektor.sektor_id, ad: sektor.ad };
}

export interface RaporServisi {
  sektorBeklentisi(sektorId: number): Promise<SektorBeklentiDTO>;
  karsilastirma(aktor: Aktor, ogrenciId: number, sektorId: number): Promise<SektorKarsilastirmaDTO>;
  talepRaporu(sorgu: TalepRaporuSorgusu): Promise<TalepRaporuDTO>;
}

// Her uç tek REPEATABLE READ READ ONLY transaction'da çalışır (sözleşme 2.6): sayım ile rapor
// satırları aynı anlık görüntüden okunur; arada pozisyon pasifleşse "bilgi" nedeni yanlış çıkmaz.
// Transaction kısa tutulur: yalnızca okuma sorguları, dış çağrı yok.
export function createRaporService(pool: Pool): RaporServisi {
  return {
    async sektorBeklentisi(sektorId) {
      return withTransaction(pool, async (client) => {
        await tutarliOkumaBaslat(client);
        const sektor = await findSektorById(client, sektorId);
        if (sektor === null) throw kayitBulunamadi(MESAJ.sektor.bulunamadi);

        const sayi = await sektorAktifPozisyonSayisi(client, sektorId);
        // Sayı 0 ise beklenti sorgusu çalıştırılmaz: sonucu zaten boştur.
        const veri = sayi === 0 ? [] : await sektorBeklentisi(client, sektorId);
        return {
          sektor: sektorOzet(sektor),
          aktif_pozisyon_sayisi: sayi,
          esik_yuzde: ESIK_YUZDE,
          veri,
          bilgi: bilgiBelirle({
            aktifPozisyonSayisi: sayi,
            satirSayisi: veri.length,
            bosNedeni: 'esik',
            sektorSecili: true,
          }),
        };
      });
    },

    async karsilastirma(aktor, ogrenciId, sektorId) {
      const kapsam = okumaKapsami(aktor);
      return withTransaction(pool, async (client) => {
        await tutarliOkumaBaslat(client);
        // Önce öğrenci: iki kimlik de geçersizse öğrenci mesajı döner (sözleşme 5.2). Kapsam (öğrenci kendisi /
        // koordinatör bağlı öğrencisi) aynı sorgudadır: kapsam dışı = olmayan öğrenci = 404.
        const ogrenci = await findOgrenciOzetById(client, ogrenciId, {
          ogrenci_id: kapsam.ogrenci_id,
          koordinator_id: kapsam.koordinator_id,
        });
        if (ogrenci === null) throw kayitBulunamadi(MESAJ.ogrenci.bulunamadi);

        // Aralık dışı kimlik SMALLINT sütununa gönderilirse PostgreSQL taşma hatası verir; sektör yok sayılır.
        const sektor = sektorId > SMALLINT_EN_BUYUK ? null : await findSektorById(client, sektorId);
        if (sektor === null) throw kayitBulunamadi(MESAJ.sektor.bulunamadi);

        const sayi = await sektorAktifPozisyonSayisi(client, sektorId);
        const veri =
          sayi === 0 ? [] : await ogrenciSektorKarsilastirma(client, ogrenciId, sektorId);
        return {
          ogrenci,
          sektor: sektorOzet(sektor),
          aktif_pozisyon_sayisi: sayi,
          esik_yuzde: ESIK_YUZDE,
          ozet: ozetHesapla(veri),
          veri,
          bilgi: bilgiBelirle({
            aktifPozisyonSayisi: sayi,
            satirSayisi: veri.length,
            bosNedeni: 'esik',
            sektorSecili: true,
          }),
        };
      });
    },

    async talepRaporu(sorgu) {
      const sektorId = sorgu.sektor_id ?? null;
      return withTransaction(pool, async (client) => {
        await tutarliOkumaBaslat(client);
        let sektor: SektorRow | null = null;
        if (sektorId !== null) {
          sektor = await findSektorById(client, sektorId);
          // Sorgu parametresindeki olmayan referans 404 değil 422'dir (sözleşme 5.3).
          if (sektor === null) {
            throw dogrulamaHatasi({ sektor_id: MESAJ.firma.sektorBulunamadi });
          }
        }
        const sayi = await sektorAktifPozisyonSayisi(client, sektorId);
        const veri = sayi === 0 ? [] : await enCokTalepEdilenYetkinlikler(client, sektorId);
        return {
          kapsam: {
            sektor: sektor === null ? null : sektorOzet(sektor),
            aktif_pozisyon_sayisi: sayi,
          },
          veri,
          bilgi: bilgiBelirle({
            aktifPozisyonSayisi: sayi,
            satirSayisi: veri.length,
            bosNedeni: 'beklenti',
            sektorSecili: sektor !== null,
          }),
        };
      });
    },
  };
}
