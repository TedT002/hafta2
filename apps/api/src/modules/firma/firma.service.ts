import bcrypt from 'bcrypt';
import { denetimAktoru, denetimKaydi, denetimTamponuOlustur } from '../../config/denetim.js';
import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { withTransaction } from '../../db/query.js';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import { kayitBulunamadi, sunucuHatasi } from '../../errors/app-error.js';
import { islemde } from '../../errors/pg-error-map.js';
import { MESAJ } from '../../errors/messages.js';
import {
  aktiflestirFirma,
  findFirmaById,
  insertFirma,
  insertKullanici,
  listFirmalar,
  listSektorler,
  lockFirma,
  pasiflestirPozisyonlar,
  reddetBeklemedeBasvurular,
  setKullaniciAktif,
  updateFirmaProfil,
  type FirmaRow,
  type SektorRow,
} from './firma.repository.js';
import type { Aktor } from '../oturum/aktor.js';
import { firmaKaydinaErisebilir } from '../yetki/kapsam.js';
import type { FirmaGuncellemeGovde, FirmaKayitGovde, FirmaListeSorgusu } from './firma.schemas.js';

// Yanıt nesneleri (sözleşme 4.0.5). Yanıt her zaman bu DTO'dan üretilir;
// ham satır (sifre_hash, kullanici_adi, eposta) dışarı çıkmaz (sözleşme 4.0.4).
// kullanici_id FirmaDTO'da YOKTUR: iç hesap kimliği listeleme/detay/güncelleme/durum yanıtlarında
// gereksizdir (numaralandırma yüzeyi). Yalnızca kayıt yanıtında (FirmaKayitDTO) kayıt olanın kendi hesabı için döner.
export interface FirmaDTO {
  firma_id: number;
  // YALNIZCA firmanın kendi hesabıyla yapılan isteklerde (kayıt, kendi detayı, kendi PATCH) bulunur.
  kullanici_id?: number;
  ad: string;
  sehir: string | null;
  web_sitesi: string | null;
  aciklama: string | null;
  sektor_id: number | null;
  sektor_ad: string | null;
  aktif_mi: boolean;
}

export interface SektorDTO {
  sektor_id: number;
  ad: string;
  aciklama: string | null;
}

export interface FirmaPasiflestirSonucu {
  firma: FirmaDTO;
  etkilenen: { pozisyon_pasiflesen: number; basvuru_reddedilen: number };
}

// kendisiMi: istek firmanın kendi hesabından geliyorsa iç hesap kimliği eklenir; liste, koordinatör ve
// diğer roller için alan HİÇ yer almaz (anahtar bile yok). Karar aktörün kimliğinden verilir, gövdeden değil.
export function firmaDtoOlustur(satir: FirmaRow, kendisiMi = false): FirmaDTO {
  return {
    firma_id: satir.firma_id,
    ...(kendisiMi ? { kullanici_id: satir.kullanici_id } : {}),
    ad: satir.ad,
    sehir: satir.sehir,
    web_sitesi: satir.web_sitesi,
    aciklama: satir.aciklama,
    sektor_id: satir.sektor_id,
    sektor_ad: satir.sektor_ad,
    aktif_mi: satir.aktif_mi,
  };
}

function sektorDtoOlustur(satir: SektorRow): SektorDTO {
  return { sektor_id: satir.sektor_id, ad: satir.ad, aciklama: satir.aciklama };
}

export interface FirmaServisAyarlari {
  pool: Pool;
  bcryptTurSayisi: number;
  // Test edilebilirlik için enjekte edilebilir; varsayılan bcrypt'tir.
  hashle?: (sifre: string, tur: number) => Promise<string>;
  // Denetim izi hedefi (test için sahte enjekte edilir); varsayılan 'denetim' alt logger'ıdır.
  denetimLogger?: Pick<Logger, 'info'>;
}

export interface FirmaServisi {
  listele(sorgu: FirmaListeSorgusu): Promise<SayfaliYanit<FirmaDTO>>;
  getir(aktor: Aktor, id: number): Promise<FirmaDTO>;
  kaydet(girdi: FirmaKayitGovde): Promise<FirmaDTO>;
  guncelle(aktor: Aktor, id: number, girdi: FirmaGuncellemeGovde): Promise<FirmaDTO>;
  pasiflestir(aktor: Aktor, id: number): Promise<FirmaPasiflestirSonucu>;
  aktiflestir(aktor: Aktor, id: number): Promise<FirmaDTO>;
  sektorleriListele(): Promise<{ veri: SektorDTO[] }>;
}

export function createFirmaService(ayarlar: FirmaServisAyarlari): FirmaServisi {
  const { pool, bcryptTurSayisi } = ayarlar;
  const hashle = ayarlar.hashle ?? ((sifre: string, tur: number) => bcrypt.hash(sifre, tur));

  // Kaydı okur; yoksa 404. Yanıt her zaman bu fonksiyondan üretilir.
  async function firmaGetirZorunlu(id: number): Promise<FirmaRow> {
    const satir = await findFirmaById(pool, id);
    if (satir === null) {
      throw kayitBulunamadi(MESAJ.firma.bulunamadi);
    }
    return satir;
  }

  return {
    async listele(sorgu) {
      const { rows, toplam } = await listFirmalar(pool, {
        limit: sorgu.limit,
        offset: sorgu.offset,
        aktif: sorgu.aktif,
      });
      return sayfaliYanitOlustur(
        rows.map((satir) => firmaDtoOlustur(satir)),
        sorgu.limit,
        sorgu.offset,
        toplam,
      );
    },

    async getir(aktor, id) {
      const satir = await firmaGetirZorunlu(id);
      return firmaDtoOlustur(satir, satir.kullanici_id === aktor.kullanici_id);
    },

    async kaydet(girdi) {
      // Neden transaction DIŞINDA hash? bcrypt yavaştır (maliyet 12); bu süre boyunca
      // veri tabanı bağlantısı tutulmasın diye hash önce hesaplanır.
      const sifreHash = await hashle(girdi.sifre, bcryptTurSayisi);

      // Neden tek transaction? Kullanıcı ve firma birlikte oluşmalı; firma insert'i
      // başarısız olursa (ör. uq_firma_ad) kullanıcı satırı da geri alınmalı (İK-30, AK-02).
      const firmaId = await islemde('ekleme', () =>
        withTransaction(pool, async (client) => {
          const kullanici = await insertKullanici(client, {
            kullanici_adi: girdi.kullanici_adi,
            eposta: girdi.eposta,
            sifre_hash: sifreHash,
          });
          // sektor_id verilmez: kayıtta sektör seçilmez, NULL kalır (İK-39).
          const firma = await insertFirma(client, {
            kullanici_id: kullanici.kullanici_id,
            ad: girdi.ad,
            sehir: girdi.sehir ?? null,
            web_sitesi: girdi.web_sitesi ?? null,
            aciklama: girdi.aciklama ?? null,
          });
          return firma.firma_id;
        }),
      );

      const satir = await findFirmaById(pool, firmaId);
      if (satir === null) {
        throw sunucuHatasi();
      }
      // Kayıt olan kendi yeni hesabının sahibidir.
      return firmaDtoOlustur(satir, true);
    },

    async guncelle(aktor, id, girdi) {
      // Firma kaydında kimliğin kendisi sahiplik anahtarıdır: kapsam dışı = var olmayan kayıtla aynı 404.
      if (!firmaKaydinaErisebilir(aktor, id)) throw kayitBulunamadi(MESAJ.firma.bulunamadi);
      // Tek UPDATE (beyaz liste SET). Transaction gerekmez.
      const guncellendi = await islemde('guncelleme', () => updateFirmaProfil(pool, id, girdi));
      if (!guncellendi) {
        throw kayitBulunamadi(MESAJ.firma.bulunamadi);
      }
      const satir = await firmaGetirZorunlu(id);
      return firmaDtoOlustur(satir, satir.kullanici_id === aktor.kullanici_id);
    },

    async pasiflestir(aktor, id) {
      if (!firmaKaydinaErisebilir(aktor, id)) throw kayitBulunamadi(MESAJ.firma.bulunamadi);
      // Tek transaction: hesap pasifleşir, aktif pozisyonlar kapanır, bekleyen
      // başvurular reddedilir. Biri başarısız olursa hiçbiri kalıcı olmaz (AK-04).
      const tampon = denetimTamponuOlustur(ayarlar.denetimLogger);
      const sonuc = await islemde('guncelleme', () =>
        withTransaction(pool, async (client): Promise<FirmaPasiflestirSonucu> => {
          tampon.sifirla();
          const kilit = await lockFirma(client, id);
          if (kilit === null) {
            throw kayitBulunamadi(MESAJ.firma.bulunamadi);
          }

          // Idempotent: zaten pasif hesapta hiçbir işlem yapılmaz, etkilenen 0 döner.
          let pozisyonPasiflesen = 0;
          let basvuruReddedilen = 0;
          if (kilit.aktif_mi) {
            await setKullaniciAktif(client, kilit.kullanici_id, false);
            const pasiflesenler = await pasiflestirPozisyonlar(client, id);
            pozisyonPasiflesen = pasiflesenler.length;
            basvuruReddedilen = await reddetBeklemedeBasvurular(client, id);
            // Yalnızca gerçek durum değişikliği denetlenir (idempotent tekrar iz bırakmaz).
            tampon.ekle('firma.pasiflestirme', {
              aktor: denetimAktoru(aktor),
              hedef: { firma_id: id },
              ayrinti: {
                pozisyon_pasiflesen: pozisyonPasiflesen,
                basvuru_reddedilen: basvuruReddedilen,
              },
            });
          }

          const satir = await findFirmaById(client, id);
          if (satir === null) {
            throw sunucuHatasi();
          }
          return {
            firma: firmaDtoOlustur(satir),
            etkilenen: {
              pozisyon_pasiflesen: pozisyonPasiflesen,
              basvuru_reddedilen: basvuruReddedilen,
            },
          };
        }),
      );
      // COMMIT sonrası: geri alınan işlem loglanmaz.
      tampon.yaz();
      return sonuc;
    },

    async aktiflestir(aktor, id) {
      if (!firmaKaydinaErisebilir(aktor, id)) throw kayitBulunamadi(MESAJ.firma.bulunamadi);
      // Pozisyonlar otomatik açılmaz (İK-49); yalnızca hesap aktif edilir.
      // Idempotent: zaten aktif hesapta UPDATE aynı değeri yazar. Tek UPDATE (sözleşme 4.1.7):
      // önceden SELECT yapılmaz; firma yoksa UPDATE satır döndürmez → 404.
      const sonuc = await islemde('guncelleme', () => aktiflestirFirma(pool, id));
      if (sonuc === 'yok') {
        throw kayitBulunamadi(MESAJ.firma.bulunamadi);
      }
      // Tek UPDATE autocommit'tir: buraya gelindiyse COMMIT tamamdır. Yalnızca gerçek durum
      // değişikliği kaydedilir (pasifleştirmeyle tutarlı; idempotent tekrar iz bırakmaz).
      if (sonuc === 'degisti') {
        denetimKaydi(
          'firma.aktiflestirme',
          { aktor: denetimAktoru(aktor), hedef: { firma_id: id } },
          ayarlar.denetimLogger,
        );
      }
      return firmaDtoOlustur(await firmaGetirZorunlu(id));
    },

    async sektorleriListele() {
      const satirlar = await listSektorler(pool);
      return { veri: satirlar.map(sektorDtoOlustur) };
    },
  };
}
