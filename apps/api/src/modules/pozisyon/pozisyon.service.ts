import type { Pool } from 'pg';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import { kayitBulunamadi } from '../../errors/app-error.js';
import { MESAJ } from '../../errors/messages.js';
import {
  aramaPozisyonlar,
  findPozisyonBaslik,
  listPozisyonBeklentileri,
  listSehirler,
  type PozisyonBeklentiRow,
  type PozisyonListeRow,
  type PozisyonYetkinlikOzetRow,
} from './pozisyon.repository.js';
import type { PozisyonAramaSorgusu } from './pozisyon.schemas.js';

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

export interface PozisyonServisi {
  ara(sorgu: PozisyonAramaSorgusu): Promise<SayfaliYanit<PozisyonOzetDTO>>;
  sehirleriListele(): Promise<{ veri: string[] }>;
  getir(id: number): Promise<PozisyonDetayDTO>;
}

export function createPozisyonService(pool: Pool): PozisyonServisi {
  return {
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
