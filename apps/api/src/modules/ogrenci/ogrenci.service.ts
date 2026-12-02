import type { Pool } from 'pg';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import { filtreleOgrenciler, type OgrenciListeRow } from './ogrenci.repository.js';
import type { Aktor } from '../oturum/aktor.js';
import { koordinatorKimligi } from '../yetki/kapsam.js';
import type { OgrenciFiltreSorgusu } from './ogrenci.schemas.js';

// Sözleşme 4.1 yanıt nesnesi. Kişisel alanlar (e-posta, kullanıcı adı, hakkımda, CV) yoktur (NFR-09).
export interface EslesenKayitDTO {
  yetkinlik_id: number;
  yetkinlik: string;
  seviye_id: number;
  seviye: string;
  onay_duzeyi_id: number;
  onay_duzeyi: string;
}

export interface OgrenciListeDTO {
  ogrenci_id: number;
  ogrenci_no: string;
  ad: string;
  soyad: string;
  bolum: string;
  sinif: number;
  koordinator: { koordinator_id: number; ad: string; soyad: string };
  eslesen_kayit: EslesenKayitDTO | null;
}

function eslesenKayitOlustur(satir: OgrenciListeRow): EslesenKayitDTO | null {
  // Yetkinlik filtresi yoksa LATERAL hiç satır döndürmez; tüm alanlar birlikte null olur.
  if (
    satir.yetkinlik_id === null ||
    satir.yetkinlik === null ||
    satir.seviye_id === null ||
    satir.seviye === null ||
    satir.onay_duzeyi_id === null ||
    satir.onay_duzeyi === null
  ) {
    return null;
  }
  return {
    yetkinlik_id: satir.yetkinlik_id,
    yetkinlik: satir.yetkinlik,
    seviye_id: satir.seviye_id,
    seviye: satir.seviye,
    onay_duzeyi_id: satir.onay_duzeyi_id,
    onay_duzeyi: satir.onay_duzeyi,
  };
}

function listeDtoOlustur(satir: OgrenciListeRow): OgrenciListeDTO {
  return {
    ogrenci_id: satir.ogrenci_id,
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
    eslesen_kayit: eslesenKayitOlustur(satir),
  };
}

export interface OgrenciServisi {
  filtrele(aktor: Aktor, sorgu: OgrenciFiltreSorgusu): Promise<SayfaliYanit<OgrenciListeDTO>>;
}

export function createOgrenciService(pool: Pool): OgrenciServisi {
  return {
    async filtrele(aktor, sorgu) {
      // Koordinatör HER ZAMAN oturumdan gelir; sorgudaki koordinator_id doğrulanır ama yok sayılır
      // (başka koordinatörün öğrencilerini listeleme girişimi sessizce kendi kapsamına iner).
      const { rows, toplam } = await filtreleOgrenciler(pool, {
        limit: sorgu.limit,
        offset: sorgu.offset,
        koordinator_id: koordinatorKimligi(aktor),
        yetkinlik_id: sorgu.yetkinlik_id,
        min_seviye_id: sorgu.min_seviye_id,
        min_onay_duzeyi_id: sorgu.min_onay_duzeyi_id,
        ara: sorgu.ara,
      });
      return sayfaliYanitOlustur(rows.map(listeDtoOlustur), sorgu.limit, sorgu.offset, toplam);
    },
  };
}
