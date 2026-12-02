// E2E veri yardımcıları: salt-okunur veri tabanı erişimi (assert/seçim) ve test verisi üreticileri.
//
// Strateji (SPEC §3.7): veri tabanı schema + seed ile kurulur; durum değiştiren testler kendi
// tükettiği kaydı burada SEÇER ("henüz kabul edilmemiş, beklemede bir başvuru"), bir testin
// bıraktığı duruma başka test güvenmez. Doğrulama öncelikle HTTP yanıtı üzerindendir; API'nin
// göstermediği yan etkiler (başvuru durumu, pozisyon pasifliği) için salt-okunur SQL kullanılır.
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { e2eAyarlariniAl } from './ortam.js';

export interface BekleyenBasvuru {
  basvuruId: number;
  ogrenciId: number;
  pozisyonId: number;
  firmaId: number;
}

export interface PasiflestirilebilirFirma {
  firmaId: number;
  aktifPozisyon: number;
  beklemedeBasvuru: number;
}

export interface StajOrnegi {
  stajId: number;
  firmaId: number;
  ogrenciId: number;
  durum: string;
}

export interface BasvuruDurumu {
  durum: string;
  karar_aciklama: string | null;
}

export interface FirmaGovdesi {
  kullanici_adi: string;
  eposta: string;
  sifre: string;
  ad: string;
  sehir: string;
}

/** Salt-okunur veri tabanı erişimi; tüm SQL parametreli ve sabit metindir. */
export class Veri {
  constructor(private readonly havuz: pg.Pool) {}

  async sorgu<T extends pg.QueryResultRow>(
    metin: string,
    parametreler: unknown[] = [],
  ): Promise<T[]> {
    const sonuc = await this.havuz.query<T>(metin, parametreler);
    return sonuc.rows;
  }

  async tek<T extends pg.QueryResultRow>(metin: string, parametreler: unknown[] = []): Promise<T> {
    const satirlar = await this.sorgu<T>(metin, parametreler);
    const ilk = satirlar[0];
    if (ilk === undefined) {
      throw new Error('Beklenen kayıt veri tabanında bulunamadı (seed verisi değişmiş olabilir).');
    }
    return ilk;
  }

  /**
   * Staja dönüştürülebilir bir başvuru seçer: beklemede, aktif pozisyon, aktif firma.
   * En yeni başvurudan başlar; kabul edilen başvuru artık "beklemede" olmadığından her çağrı
   * (ve her test) farklı bir kayıt alır, testler birbirinin verisini tüketmez.
   */
  async bekleyenBasvuruSec(): Promise<BekleyenBasvuru> {
    const satir = await this.tek<{
      basvuru_id: number;
      ogrenci_id: number;
      pozisyon_id: number;
      firma_id: number;
    }>(
      `SELECT b.basvuru_id, b.ogrenci_id, b.pozisyon_id, p.firma_id
         FROM basvuru b
         JOIN pozisyon p ON p.pozisyon_id = b.pozisyon_id
         JOIN firma f ON f.firma_id = p.firma_id
         JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE b.durum = 'beklemede' AND p.aktif_mi AND k.aktif_mi
        ORDER BY b.basvuru_id DESC
        LIMIT 1`,
    );
    return {
      basvuruId: satir.basvuru_id,
      ogrenciId: satir.ogrenci_id,
      pozisyonId: satir.pozisyon_id,
      firmaId: satir.firma_id,
    };
  }

  /** Aktif hesabı, aktif pozisyonu ve beklemede başvurusu olan en yüksek kimlikli firma. */
  async pasiflestirilebilirFirmaSec(): Promise<PasiflestirilebilirFirma> {
    const satir = await this.tek<{
      firma_id: number;
      aktif_pozisyon: number;
      bekleyen: number;
    }>(
      `SELECT f.firma_id,
              (SELECT count(*)::int FROM pozisyon p
                WHERE p.firma_id = f.firma_id AND p.aktif_mi) AS aktif_pozisyon,
              (SELECT count(*)::int FROM basvuru b
                 JOIN pozisyon p ON p.pozisyon_id = b.pozisyon_id
                WHERE p.firma_id = f.firma_id AND b.durum = 'beklemede') AS bekleyen
         FROM firma f
         JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE k.aktif_mi
          AND EXISTS (SELECT 1 FROM pozisyon p WHERE p.firma_id = f.firma_id AND p.aktif_mi)
          AND EXISTS (SELECT 1 FROM basvuru b
                        JOIN pozisyon p ON p.pozisyon_id = b.pozisyon_id
                       WHERE p.firma_id = f.firma_id AND b.durum = 'beklemede')
        ORDER BY f.firma_id DESC
        LIMIT 1`,
    );
    return {
      firmaId: satir.firma_id,
      aktifPozisyon: satir.aktif_pozisyon,
      beklemedeBasvuru: satir.bekleyen,
    };
  }

  /** Seed'deki en eski tamamlanmış stajı döndürür (liste filtresi testi için sabit örnek). */
  async stajOrnegiSec(): Promise<StajOrnegi> {
    const satir = await this.tek<{
      staj_id: number;
      firma_id: number;
      ogrenci_id: number;
      durum: string;
    }>(
      `SELECT s.staj_id, p.firma_id, b.ogrenci_id, s.durum
         FROM staj s
         JOIN basvuru b ON b.basvuru_id = s.basvuru_id
         JOIN pozisyon p ON p.pozisyon_id = b.pozisyon_id
        WHERE s.durum = 'tamamlandi'
        ORDER BY s.staj_id ASC
        LIMIT 1`,
    );
    return {
      stajId: satir.staj_id,
      firmaId: satir.firma_id,
      ogrenciId: satir.ogrenci_id,
      durum: satir.durum,
    };
  }

  /** Öğrencinin bağlı olduğu koordinatör (İK-27 kapsamlı okuma için doğru koordinatör bağlamı seçilir). */
  async ogrenciKoordinatoru(ogrenciId: number): Promise<number> {
    const satir = await this.tek<{ koordinator_id: number }>(
      'SELECT koordinator_id FROM ogrenci WHERE ogrenci_id = $1',
      [ogrenciId],
    );
    return satir.koordinator_id;
  }

  async basvuruDurumu(basvuruId: number): Promise<BasvuruDurumu> {
    return this.tek<BasvuruDurumu>(
      'SELECT durum, karar_aciklama FROM basvuru WHERE basvuru_id = $1',
      [basvuruId],
    );
  }

  async tabloSayilari(): Promise<Record<string, number>> {
    // Tablo adları sabit dizgelerdir (kullanıcı girdisi yok); sorgu tek ifadede toplanır.
    const satir = await this.tek<Record<string, number>>(
      `SELECT (SELECT count(*)::int FROM firma) AS firma,
              (SELECT count(*)::int FROM yetkinlik) AS yetkinlik,
              (SELECT count(*)::int FROM staj) AS staj,
              (SELECT count(*)::int FROM kullanici) AS kullanici`,
    );
    return satir;
  }

  /**
   * Fail-closed: bağlandığımız veri tabanı beklenen _e2e adıyla BİREBİR eşleşmeli. Havuz yanlış
   * bir veri tabanına bağlanmışsa (ör. URL çözümleme farkı) hiçbir test o veriye dokunmadan durur.
   */
  async veritabaniAdiniDogrula(beklenen: string): Promise<void> {
    const satir = await this.tek<{ ad: string }>('SELECT current_database() AS ad');
    if (satir.ad !== beklenen || !beklenen.endsWith('_e2e')) {
      throw new Error(
        'E2E veri havuzu beklenen _e2e veri tabanına bağlı değil; testler durduruldu.',
      );
    }
  }

  async kapat(): Promise<void> {
    await this.havuz.end();
  }
}

/**
 * Varsayılan olarak salt-okunur havuz. `default_transaction_read_only=on` yalnızca bir GÜVENLİK AĞIDIR,
 * sınır değildir: oturumda `SET default_transaction_read_only = off` (veya `BEGIN READ WRITE`) ile
 * kapatılabilir. Asıl koruma `Veri` sınıfının yalnızca sabit, parametreli SELECT sorguları sunması
 * ve kapının hedefi yalnızca _e2e veri tabanına kısıtlamasıdır; kod incelemesi bu sınırı korur.
 */
export async function veriHavuzuOlustur(): Promise<Veri> {
  // Worker sürecinde de aynı kapıdan geçilir: kapı yalnızca config'e güvenmez.
  const { e2eDatabaseUrl, veritabaniAdi } = e2eAyarlariniAl();
  const havuz = new pg.Pool({
    connectionString: e2eDatabaseUrl,
    max: 2,
    options: '-c default_transaction_read_only=on',
  });
  const veri = new Veri(havuz);
  try {
    await veri.veritabaniAdiniDogrula(veritabaniAdi);
  } catch (hata) {
    await havuz.end().catch(() => undefined);
    throw hata;
  }
  return veri;
}

// --- Test verisi üreticileri -------------------------------------------------------------

// Sayaç süreç başına artar; veri tabanı her koşuda sıfırlandığı için adlar çakışmaz ve
// koşudan koşuya aynıdır (rastgele ad yok: hata ayıklama kolaylaşır).
let firmaSayaci = 0;
let yetkinlikSayaci = 0;

/** Sözleşmeye uygun, her çağrıda benzersiz firma kayıt gövdesi. E-posta alan adı RFC 2606. */
export function yeniFirmaGovdesi(): FirmaGovdesi {
  firmaSayaci += 1;
  const n = String(firmaSayaci);
  return {
    kullanici_adi: `e2e-firma-${n}`,
    eposta: `firma${n}@e2e.example.com`,
    // Parola koda gömülmez: her çağrıda rastgele üretilir (en az 8 karakter, 72 bayttan kısa).
    sifre: randomBytes(12).toString('base64url'),
    ad: `E2E Test Firması ${n}`,
    sehir: 'Ankara',
  };
}

/** Benzersiz yetkinlik adı. */
export function yeniYetkinlikAdi(onEk = 'E2E Yetkinlik'): string {
  yetkinlikSayaci += 1;
  return `${onEk} ${String(yetkinlikSayaci)}`;
}
