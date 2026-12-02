import type { Pool } from 'pg';
import { withTransaction, type Queryable } from '../../db/query.js';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import {
  dogrulamaHatasi,
  durumCakismasi,
  isKuraliIhlali,
  kayitBulunamadi,
  sunucuHatasi,
} from '../../errors/app-error.js';
import { islemde } from '../../errors/pg-error-map.js';
import { MESAJ, basvuruGeriCekDurumMesaji, basvuruRetDurumMesaji } from '../../errors/messages.js';
import {
  findBasvuru,
  geriCekBasvuru,
  insertBasvuru,
  listBasvurular,
  lockBasvuru,
  lockPozisyon,
  reddetBasvuru,
  type BasvuruDurum,
  type BasvuruRow,
  type StajDurum,
} from './basvuru.repository.js';
import type { Aktor } from '../oturum/aktor.js';
import { firmaKimligi, ogrenciKimligi, okumaKapsami } from '../yetki/kapsam.js';
import type {
  BasvuruListeSorgusu,
  BasvuruOlusturGovde,
  BasvuruReddetGovde,
} from './basvuru.schemas.js';

// Sözleşme 2 BasvuruDTO.
export interface BasvuruDTO {
  basvuru_id: number;
  durum: BasvuruDurum;
  basvuru_tarihi: string;
  karar_tarihi: string | null;
  karar_aciklama: string | null;
  ogrenci: { ogrenci_id: number; ad: string; soyad: string; ogrenci_no: string };
  pozisyon: { pozisyon_id: number; baslik: string };
  firma: { firma_id: number; ad: string };
  staj: { staj_id: number; durum: StajDurum } | null;
}

function basvuruDtoOlustur(satir: BasvuruRow): BasvuruDTO {
  return {
    basvuru_id: satir.basvuru_id,
    durum: satir.durum,
    basvuru_tarihi: satir.basvuru_tarihi,
    karar_tarihi: satir.karar_tarihi,
    karar_aciklama: satir.karar_aciklama,
    ogrenci: {
      ogrenci_id: satir.ogrenci_id,
      ad: satir.ogrenci_ad,
      soyad: satir.ogrenci_soyad,
      ogrenci_no: satir.ogrenci_no,
    },
    pozisyon: { pozisyon_id: satir.pozisyon_id, baslik: satir.pozisyon_baslik },
    firma: { firma_id: satir.firma_id, ad: satir.firma_ad },
    staj:
      satir.staj_id !== null && satir.staj_durum !== null
        ? { staj_id: satir.staj_id, durum: satir.staj_durum }
        : null,
  };
}

export interface BasvuruServisi {
  listele(aktor: Aktor, sorgu: BasvuruListeSorgusu): Promise<SayfaliYanit<BasvuruDTO>>;
  getir(aktor: Aktor, id: number): Promise<BasvuruDTO>;
  olustur(aktor: Aktor, girdi: BasvuruOlusturGovde): Promise<BasvuruDTO>;
  geriCek(aktor: Aktor, id: number): Promise<BasvuruDTO>;
  reddet(aktor: Aktor, id: number, girdi: BasvuruReddetGovde): Promise<BasvuruDTO>;
}

export function createBasvuruService(pool: Pool): BasvuruServisi {
  // Kapsam, varlık sorgusunun aynı SQL'indedir: yok ve kapsam dışı aynı 404'tür.
  async function getirZorunlu(db: Queryable, aktor: Aktor, id: number): Promise<BasvuruRow> {
    const satir = await findBasvuru(db, id, okumaKapsami(aktor));
    if (satir === null) {
      throw kayitBulunamadi(MESAJ.basvuru.bulunamadi);
    }
    return satir;
  }

  return {
    async listele(aktor, sorgu) {
      const { rows, toplam } = await listBasvurular(pool, {
        kapsam: okumaKapsami(aktor),
        limit: sorgu.limit,
        offset: sorgu.offset,
        ogrenci_id: sorgu.ogrenci_id,
        pozisyon_id: sorgu.pozisyon_id,
        firma_id: sorgu.firma_id,
        durum: sorgu.durum,
      });
      return sayfaliYanitOlustur(rows.map(basvuruDtoOlustur), sorgu.limit, sorgu.offset, toplam);
    },

    async getir(aktor, id) {
      return basvuruDtoOlustur(await getirZorunlu(pool, aktor, id));
    },

    async olustur(aktor, girdi) {
      // Başvuran öğrenci YALNIZCA oturumdan gelir (İK-21); gövdede ogrenci_id yoktur.
      const ogrenciId = ogrenciKimligi(aktor);
      // Tek transaction: pozisyon kilidi + INSERT + yanıt okuması aynı bağlantıda.
      // Etkin başvuru için ÖN KONTROL yapılmaz; tek kapı uq_basvuru_etkin indeksidir
      // (ön kontrol iki eşzamanlı isteği de "yok" gösterip yarıştırırdı). Çakışma pg-error-map ile 409 olur.
      const basvuruId = await islemde('ekleme', () =>
        withTransaction(pool, async (client) => {
          const pozisyon = await lockPozisyon(client, girdi.pozisyon_id);
          if (pozisyon === null) {
            throw dogrulamaHatasi({ pozisyon_id: MESAJ.basvuru.pozisyonBulunamadi });
          }
          if (!pozisyon.pozisyon_aktif_mi) {
            throw isKuraliIhlali(MESAJ.ik.IK18, { pozisyon_id: MESAJ.ik.IK18 });
          }
          if (!pozisyon.firma_aktif_mi) {
            throw isKuraliIhlali(MESAJ.basvuru.firmaPasif, {
              pozisyon_id: MESAJ.basvuru.firmaPasif,
            });
          }
          return insertBasvuru(client, ogrenciId, girdi.pozisyon_id);
        }),
      );

      const satir = await findBasvuru(pool, basvuruId, okumaKapsami(aktor));
      if (satir === null) {
        throw sunucuHatasi();
      }
      return basvuruDtoOlustur(satir);
    },

    async geriCek(aktor, id) {
      const ogrenciId = ogrenciKimligi(aktor);
      await islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          const kilit = await lockBasvuru(client, id);
          // Sahiplik kilit sonrası ve durum denetiminden ÖNCE: başkasının başvurusu durumuyla (409) sızmaz.
          if (kilit?.ogrenci_id !== ogrenciId) {
            throw kayitBulunamadi(MESAJ.basvuru.bulunamadi);
          }
          if (kilit.durum !== 'beklemede') {
            throw durumCakismasi(basvuruGeriCekDurumMesaji(kilit.durum));
          }
          await geriCekBasvuru(client, id);
        }),
      );
      return basvuruDtoOlustur(await getirZorunlu(pool, aktor, id));
    },

    async reddet(aktor, id, girdi) {
      const firmaId = firmaKimligi(aktor);
      // Staj OLUŞTURULMAZ (AC-17.2); yalnızca başvuru durumu ve gerekçe yazılır.
      await islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          const kilit = await lockBasvuru(client, id);
          // Başvuru → pozisyon → firma zinciri kilit sonrası karşılaştırılır (İK-20).
          if (kilit?.firma_id !== firmaId) {
            throw kayitBulunamadi(MESAJ.basvuru.bulunamadi);
          }
          if (kilit.durum !== 'beklemede') {
            throw durumCakismasi(basvuruRetDurumMesaji(kilit.durum));
          }
          await reddetBasvuru(client, id, girdi.karar_aciklama);
        }),
      );
      return basvuruDtoOlustur(await getirZorunlu(pool, aktor, id));
    },
  };
}
