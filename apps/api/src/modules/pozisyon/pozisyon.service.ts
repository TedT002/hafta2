import type { Pool } from 'pg';
import { denetimAktoru, denetimTamponuOlustur } from '../../config/denetim.js';
import type { Logger } from 'pino';
import { withTransaction, type Queryable } from '../../db/query.js';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import {
  dogrulamaHatasi,
  durumCakismasi,
  kayitBulunamadi,
  sunucuHatasi,
} from '../../errors/app-error.js';
import { islemde } from '../../errors/pg-error-map.js';
import { MESAJ } from '../../errors/messages.js';
import {
  aramaPozisyonlar,
  deleteBeklenti,
  findBeklenti,
  findPozisyonBaslik,
  findPozisyonYonetim,
  insertBeklenti,
  insertPozisyon,
  kilitleFirmaPaylasimli,
  kilitlePozisyon,
  pasiflestirPozisyon,
  reddetPozisyonBasvurulari,
  updateBeklenti,
  updatePozisyon,
  type PozisyonYonetimRow,
  listPozisyonBeklentileri,
  listSehirler,
  type PozisyonBeklentiRow,
  type PozisyonListeRow,
  type PozisyonYetkinlikOzetRow,
} from './pozisyon.repository.js';
import type { Aktor } from '../oturum/aktor.js';
import { firmaKimligi } from '../yetki/kapsam.js';
import type {
  BeklentiEkleGovde,
  BeklentiGuncellemeGovde,
  PozisyonAramaSorgusu,
  PozisyonGuncellemeGovde,
  PozisyonOlusturGovde,
} from './pozisyon.schemas.js';

// Sözleşme 2.7 ve 3.1 yanıt nesneleri.
export interface SektorOzetDTO {
  sektor_id: number;
  ad: string;
}

export interface PozisyonOzetDTO {
  pozisyon_id: number;
  baslik: string;
  pozisyon_turu: 'staj' | 'giris_seviyesi';
  calisma_sekli: 'yerinde' | 'uzaktan' | 'hibrit';
  sehir: string | null;
  olusturma_tarihi: string;
  firma: { firma_id: number; ad: string };
  sektor: SektorOzetDTO;
  yetkinlikler: PozisyonYetkinlikOzetRow[];
}

export interface PozisyonDetayDTO {
  pozisyon_id: number;
  baslik: string;
  aciklama: string | null;
  pozisyon_turu: 'staj' | 'giris_seviyesi';
  calisma_sekli: 'yerinde' | 'uzaktan' | 'hibrit';
  sehir: string | null;
  olusturma_tarihi: string;
  firma: {
    firma_id: number;
    ad: string;
    sehir: string | null;
    web_sitesi: string | null;
    aciklama: string | null;
  };
  sektor: SektorOzetDTO;
  beklentiler: PozisyonBeklentiRow[];
}

function ozetDtoOlustur(satir: PozisyonListeRow): PozisyonOzetDTO {
  return {
    pozisyon_id: satir.pozisyon_id,
    baslik: satir.baslik,
    pozisyon_turu: satir.pozisyon_turu,
    calisma_sekli: satir.calisma_sekli,
    sehir: satir.sehir,
    olusturma_tarihi: satir.olusturma_tarihi,
    firma: { firma_id: satir.firma_id, ad: satir.firma_ad },
    sektor: { sektor_id: satir.sektor_id, ad: satir.sektor_ad },
    yetkinlikler: satir.yetkinlikler,
  };
}

// Yönetim görünümü: pasif pozisyonu da gösterir (docs/api/pozisyon-yonetimi-api.md 2.1).
export type PozisyonYonetimDTO = PozisyonYonetimRow;

export interface PozisyonPasiflestirSonucu {
  pozisyon: PozisyonYonetimDTO;
  etkilenen: { basvuru_reddedilen: number };
}

export interface PozisyonServisi {
  olustur(aktor: Aktor, girdi: PozisyonOlusturGovde): Promise<PozisyonYonetimDTO>;
  guncelle(aktor: Aktor, id: number, girdi: PozisyonGuncellemeGovde): Promise<PozisyonYonetimDTO>;
  pasiflestir(aktor: Aktor, id: number): Promise<PozisyonPasiflestirSonucu>;
  beklentiEkle(
    aktor: Aktor,
    pozisyonId: number,
    girdi: BeklentiEkleGovde,
  ): Promise<PozisyonBeklentiRow>;
  beklentiGuncelle(
    aktor: Aktor,
    pozisyonId: number,
    yetkinlikId: number,
    girdi: BeklentiGuncellemeGovde,
  ): Promise<PozisyonBeklentiRow>;
  beklentiSil(aktor: Aktor, pozisyonId: number, yetkinlikId: number): Promise<void>;
  ara(sorgu: PozisyonAramaSorgusu): Promise<SayfaliYanit<PozisyonOzetDTO>>;
  sehirleriListele(): Promise<{ veri: string[] }>;
  getir(id: number): Promise<PozisyonDetayDTO>;
}

export function createPozisyonService(
  pool: Pool,
  denetimLogger?: Pick<Logger, 'info'>,
): PozisyonServisi {
  // Pozisyon kilitlenir; yoksa VEYA aktörün firmasına ait değilse 404, pasifse 409. Aynı transaction içinde
  // çağrılır. Sahiplik KİLİTTEN SONRA karşılaştırılır ve pasiflik denetiminden ÖNCE yapılır: başka firmanın
  // pasif pozisyonu 409 ile varlığını sızdırmaz.
  async function sahipPozisyonuKilitle(
    db: Queryable,
    aktor: Aktor,
    id: number,
    mod: 'GUNCELLE' | 'PAYLASIMLI',
  ): Promise<void> {
    const firmaId = firmaKimligi(aktor);
    const kilit = await kilitlePozisyon(db, id, mod);
    if (kilit?.firma_id !== firmaId) {
      throw kayitBulunamadi(MESAJ.pozisyon.bulunamadi);
    }
    if (!kilit.aktif_mi) throw durumCakismasi(MESAJ.pozisyon.pasifDegistirilemez);
  }

  async function yonetimSatiri(db: Queryable, id: number): Promise<PozisyonYonetimDTO> {
    const satir = await findPozisyonYonetim(db, id);
    if (satir === null) throw sunucuHatasi();
    return satir;
  }

  async function beklentiSatiri(
    db: Queryable,
    pozisyonId: number,
    yetkinlikId: number,
  ): Promise<PozisyonBeklentiRow> {
    const satir = await findBeklenti(db, pozisyonId, yetkinlikId);
    if (satir === null) throw kayitBulunamadi(MESAJ.pozisyon.beklentiBulunamadi);
    return satir;
  }

  return {
    async olustur(aktor, girdi) {
      const firmaId = firmaKimligi(aktor);
      return islemde('ekleme', () =>
        withTransaction(pool, async (client) => {
          const firma = await kilitleFirmaPaylasimli(client, firmaId);
          if (firma === null) {
            throw dogrulamaHatasi({ firma_id: MESAJ.pozisyon.firmaBulunamadi });
          }
          if (!firma.aktif_mi) throw durumCakismasi(MESAJ.pozisyon.firmaPasif);
          // Sektörsüz firma (İK-39) tetikleyicide 422 olarak reddedilir; kural tek yerde kalır.
          const id = await insertPozisyon(client, {
            firma_id: firmaId,
            baslik: girdi.baslik,
            aciklama: girdi.aciklama ?? null,
            pozisyon_turu: girdi.pozisyon_turu,
            calisma_sekli: girdi.calisma_sekli,
            sehir: girdi.sehir ?? null,
          });
          return yonetimSatiri(client, id);
        }),
      );
    },

    async guncelle(aktor, id, girdi) {
      return islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          await sahipPozisyonuKilitle(client, aktor, id, 'GUNCELLE');
          await updatePozisyon(client, id, girdi);
          return yonetimSatiri(client, id);
        }),
      );
    },

    async pasiflestir(aktor, id) {
      // Tek transaction: kapanış ve toplu ret birlikte kalıcı olur ya da hiç olmaz (AC-15.4).
      const tampon = denetimTamponuOlustur(denetimLogger);
      const sonuc = await islemde('guncelleme', () =>
        withTransaction(pool, async (client): Promise<PozisyonPasiflestirSonucu> => {
          tampon.sifirla();
          const firmaId = firmaKimligi(aktor);
          const kilit = await kilitlePozisyon(client, id, 'GUNCELLE');
          // Sahiplik kilit sonrası; başkasının pozisyonu = yok ile aynı 404.
          if (kilit?.firma_id !== firmaId) {
            throw kayitBulunamadi(MESAJ.pozisyon.bulunamadi);
          }

          // Idempotent: zaten pasif pozisyonda işlem yapılmaz.
          let reddedilen = 0;
          if (kilit.aktif_mi) {
            await pasiflestirPozisyon(client, id);
            reddedilen = await reddetPozisyonBasvurulari(client, id);
            tampon.ekle('pozisyon.pasiflestirme', {
              aktor: denetimAktoru(aktor),
              hedef: { pozisyon_id: id, firma_id: firmaId },
              ayrinti: { basvuru_reddedilen: reddedilen },
            });
          }
          return {
            pozisyon: await yonetimSatiri(client, id),
            etkilenen: { basvuru_reddedilen: reddedilen },
          };
        }),
      );
      // COMMIT sonrası: geri alınan işlem loglanmaz.
      tampon.yaz();
      return sonuc;
    },

    async beklentiEkle(aktor, pozisyonId, girdi) {
      return islemde('ekleme', () =>
        withTransaction(pool, async (client) => {
          await sahipPozisyonuKilitle(client, aktor, pozisyonId, 'PAYLASIMLI');
          await insertBeklenti(client, pozisyonId, girdi);
          return beklentiSatiri(client, pozisyonId, girdi.yetkinlik_id);
        }),
      );
    },

    async beklentiGuncelle(aktor, pozisyonId, yetkinlikId, girdi) {
      return islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          await sahipPozisyonuKilitle(client, aktor, pozisyonId, 'PAYLASIMLI');
          const adet = await updateBeklenti(client, pozisyonId, yetkinlikId, girdi);
          if (adet === 0) throw kayitBulunamadi(MESAJ.pozisyon.beklentiBulunamadi);
          return beklentiSatiri(client, pozisyonId, yetkinlikId);
        }),
      );
    },

    async beklentiSil(aktor, pozisyonId, yetkinlikId) {
      await islemde('silme', () =>
        withTransaction(pool, async (client) => {
          await sahipPozisyonuKilitle(client, aktor, pozisyonId, 'PAYLASIMLI');
          const adet = await deleteBeklenti(client, pozisyonId, yetkinlikId);
          if (adet === 0) throw kayitBulunamadi(MESAJ.pozisyon.beklentiBulunamadi);
        }),
      );
    },

    async ara(sorgu) {
      // ara ham metin olarak geçirilir; LIKE kaçışı repository içinde yapılır (çift kaçış olmasın).
      const { rows, toplam } = await aramaPozisyonlar(pool, {
        limit: sorgu.limit,
        offset: sorgu.offset,
        sektor_id: sorgu.sektor_id,
        firma_id: sorgu.firma_id,
        calisma_sekli: sorgu.calisma_sekli,
        pozisyon_turu: sorgu.pozisyon_turu,
        sehir: sorgu.sehir,
        yetkinlik_id: sorgu.yetkinlik_id,
        seviye_id: sorgu.seviye_id,
        ara: sorgu.ara,
      });
      return sayfaliYanitOlustur(rows.map(ozetDtoOlustur), sorgu.limit, sorgu.offset, toplam);
    },

    async sehirleriListele() {
      return { veri: await listSehirler(pool) };
    },

    async getir(id) {
      const baslik = await findPozisyonBaslik(pool, id);
      // Yok, pasif veya pasif firmanın pozisyonu: hepsi aynı 404 (AC-30.2). Ayrım yapmak
      // pasif kaydın varlığını sızdırırdı.
      if (baslik === null) {
        throw kayitBulunamadi(MESAJ.pozisyon.bulunamadi);
      }
      const beklentiler = await listPozisyonBeklentileri(pool, id);
      return {
        pozisyon_id: baslik.pozisyon_id,
        baslik: baslik.baslik,
        aciklama: baslik.aciklama,
        pozisyon_turu: baslik.pozisyon_turu,
        calisma_sekli: baslik.calisma_sekli,
        sehir: baslik.sehir,
        olusturma_tarihi: baslik.olusturma_tarihi,
        firma: {
          firma_id: baslik.firma_id,
          ad: baslik.firma_ad,
          sehir: baslik.firma_sehir,
          web_sitesi: baslik.web_sitesi,
          aciklama: baslik.firma_aciklama,
        },
        sektor: { sektor_id: baslik.sektor_id, ad: baslik.sektor_ad },
        beklentiler,
      };
    },
  };
}
