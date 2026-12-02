import bcrypt from 'bcrypt';
import type { Pool } from 'pg';
import { withTransaction } from '../../db/query.js';
import { isKuraliIhlali, sunucuHatasi } from '../../errors/app-error.js';
import { islemde } from '../../errors/pg-error-map.js';
import { MESAJ } from '../../errors/messages.js';
import {
  enAzOgrencililKoordinator,
  findOgrenciKayit,
  insertOgrenci,
  insertOgrenciKullanici,
  kilitleAktifKoordinatorler,
} from './ogrenci-kayit.repository.js';
import type { OgrenciKayitGovde } from './ogrenci-kayit.schemas.js';

// Sözleşme 7 yanıtı. Hesap bilgisi (kullanıcı adı, e-posta, hash) dışarı çıkmaz (NFR-09).
export interface OgrenciKayitDTO {
  ogrenci_id: number;
  kullanici_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  koordinator: { koordinator_id: number; ad: string; soyad: string };
}

export interface OgrenciKayitServisAyarlari {
  pool: Pool;
  bcryptTurSayisi: number;
  // Test edilebilirlik için enjekte edilebilir; varsayılan bcrypt'tir.
  hashle?: (sifre: string, tur: number) => Promise<string>;
}

export interface OgrenciKayitServisi {
  kaydet(girdi: OgrenciKayitGovde): Promise<OgrenciKayitDTO>;
}

export function createOgrenciKayitService(
  ayarlar: OgrenciKayitServisAyarlari,
): OgrenciKayitServisi {
  const { pool, bcryptTurSayisi } = ayarlar;
  const hashle = ayarlar.hashle ?? ((sifre: string, tur: number) => bcrypt.hash(sifre, tur));

  return {
    async kaydet(girdi) {
      // bcrypt yavaştır; transaction (ve koordinatör kilidi) açılmadan ÖNCE hesaplanır ki
      // bağlantı ve kilit hash süresince tutulmasın.
      const sifreHash = await hashle(girdi.sifre, bcryptTurSayisi);

      // Tek transaction (NFR-05): hesap + profil birlikte oluşur ya da hiçbiri oluşmaz.
      const ogrenciId = await islemde('ekleme', () =>
        withTransaction(pool, async (client) => {
          // Önce kullanıcı eklenir: kullanıcı adı/e-posta çakışması koordinatör kilidi alınmadan,
          // ucuza 409 verir. Sonraki adımlar hata verirse bu satır ROLLBACK ile kalkar (AC-25.4).
          const kullaniciId = await insertOgrenciKullanici(client, {
            kullanici_adi: girdi.kullanici_adi,
            eposta: girdi.eposta,
            sifre_hash: sifreHash,
          });

          // İK-33 yarış koruması: say-seç-ekle üçlüsü kilitsiz çalışırsa iki eşzamanlı kayıt aynı
          // sayıları görüp aynı koordinatörü seçer. Sayımdan ÖNCE aktif koordinatörler artan id
          // sırasıyla FOR UPDATE ile kilitlenir; ikinci kayıt birincinin commit'ini bekler.
          const aktifKoordinatorSayisi = await kilitleAktifKoordinatorler(client);
          if (aktifKoordinatorSayisi === 0) {
            throw isKuraliIhlali(MESAJ.ogrenci.kayitAlinamiyor);
          }

          const koordinatorId = await enAzOgrencililKoordinator(client);
          if (koordinatorId === null) {
            // Kilit alındıktan sonra aktif koordinatör satırı kaybolamaz; savunma amaçlı.
            throw isKuraliIhlali(MESAJ.ogrenci.kayitAlinamiyor);
          }

          return insertOgrenci(client, {
            kullanici_id: kullaniciId,
            koordinator_id: koordinatorId,
            ogrenci_no: girdi.ogrenci_no,
            ad: girdi.ad,
            soyad: girdi.soyad,
            bolum: girdi.bolum,
            sinif: girdi.sinif,
          });
        }),
      );

      const satir = await findOgrenciKayit(pool, ogrenciId);
      if (satir === null) {
        throw sunucuHatasi();
      }
      return {
        ogrenci_id: satir.ogrenci_id,
        kullanici_id: satir.kullanici_id,
        ogrenci_no: satir.ogrenci_no,
        ad: satir.ad,
        soyad: satir.soyad,
        bolum: satir.bolum,
        sinif: satir.sinif,
        koordinator: {
          koordinator_id: satir.koordinator_id,
          ad: satir.koordinator_ad,
          soyad: satir.koordinator_soyad,
        },
      };
    },
  };
}
