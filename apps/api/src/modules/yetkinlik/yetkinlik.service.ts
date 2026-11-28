import type { Pool } from 'pg';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import { kayitBulunamadi, kullanimda, sunucuHatasi } from '../../errors/app-error.js';
import { islemde } from '../../errors/pg-error-map.js';
import { MESAJ, yetkinlikKullanimMesaji } from '../../errors/messages.js';
import {
  countYetkinlikKullanim,
  deleteYetkinlik,
  findYetkinlikById,
  insertYetkinlik,
  listKategoriler,
  listYetkinlikler,
  updateYetkinlik,
  type KategoriRow,
  type YetkinlikRow,
} from './yetkinlik.repository.js';
import type {
  YetkinlikGuncellemeGovde,
  YetkinlikListeSorgusu,
  YetkinlikOlusturGovde,
} from './yetkinlik.schemas.js';

// Sözleşme 4.0.5 yanıt nesneleri.
export interface YetkinlikDTO {
  yetkinlik_id: number;
  kategori_id: number;
  kategori_ad: string;
  ad: string;
  aciklama: string | null;
}

export interface KategoriDTO {
  kategori_id: number;
  ad: string;
}

function yetkinlikDtoOlustur(satir: YetkinlikRow): YetkinlikDTO {
  return {
    yetkinlik_id: satir.yetkinlik_id,
    kategori_id: satir.kategori_id,
    kategori_ad: satir.kategori_ad,
    ad: satir.ad,
    aciklama: satir.aciklama,
  };
}

function kategoriDtoOlustur(satir: KategoriRow): KategoriDTO {
  return { kategori_id: satir.kategori_id, ad: satir.ad };
}

export interface YetkinlikServisi {
  kategorileriListele(): Promise<{ veri: KategoriDTO[] }>;
  listele(sorgu: YetkinlikListeSorgusu): Promise<SayfaliYanit<YetkinlikDTO>>;
  getir(id: number): Promise<YetkinlikDTO>;
  olustur(girdi: YetkinlikOlusturGovde): Promise<YetkinlikDTO>;
  guncelle(id: number, girdi: YetkinlikGuncellemeGovde): Promise<YetkinlikDTO>;
  sil(id: number): Promise<void>;
}

export function createYetkinlikService(pool: Pool): YetkinlikServisi {
  async function yetkinlikGetirZorunlu(id: number): Promise<YetkinlikRow> {
    const satir = await findYetkinlikById(pool, id);
    if (satir === null) {
      throw kayitBulunamadi(MESAJ.yetkinlik.bulunamadi);
    }
    return satir;
  }

  return {
    async kategorileriListele() {
      const satirlar = await listKategoriler(pool);
      return { veri: satirlar.map(kategoriDtoOlustur) };
    },

    async listele(sorgu) {
      // ara ham metin olarak geçirilir; LIKE kaçışı repository içinde yapılır (çift kaçış olmasın).
      const { rows, toplam } = await listYetkinlikler(pool, {
        limit: sorgu.limit,
        offset: sorgu.offset,
        kategori_id: sorgu.kategori_id,
        ara: sorgu.ara,
      });
      return sayfaliYanitOlustur(rows.map(yetkinlikDtoOlustur), sorgu.limit, sorgu.offset, toplam);
    },

    async getir(id) {
      return yetkinlikDtoOlustur(await yetkinlikGetirZorunlu(id));
    },

    async olustur(girdi) {
      const { yetkinlik_id } = await islemde('ekleme', () =>
        insertYetkinlik(pool, {
          ad: girdi.ad,
          kategori_id: girdi.kategori_id,
          aciklama: girdi.aciklama ?? null,
        }),
      );
      const satir = await findYetkinlikById(pool, yetkinlik_id);
      if (satir === null) {
        throw sunucuHatasi();
      }
      return yetkinlikDtoOlustur(satir);
    },

    async guncelle(id, girdi) {
      const guncellendi = await islemde('guncelleme', () => updateYetkinlik(pool, id, girdi));
      if (!guncellendi) {
        throw kayitBulunamadi(MESAJ.yetkinlik.bulunamadi);
      }
      return yetkinlikDtoOlustur(await yetkinlikGetirZorunlu(id));
    },

    async sil(id) {
      // Önce kullanım kontrolü: kullanımdaysa silmeden 409 ve sayılar döner (AC-11.3).
      // Kontrol ile silme arasında oluşan kullanım, FK RESTRICT (23503, 'silme') ile yakalanır.
      await islemde('silme', async () => {
        const kullanim = await countYetkinlikKullanim(pool, id);
        const toplam = kullanim.pozisyon + kullanim.ogrenci_kaydi + kullanim.talep;
        if (toplam > 0) {
          throw kullanimda(
            yetkinlikKullanimMesaji({
              pozisyon: kullanim.pozisyon,
              ogrenciKaydi: kullanim.ogrenci_kaydi,
              talep: kullanim.talep,
            }),
          );
        }
        const silindi = await deleteYetkinlik(pool, id);
        if (!silindi) {
          throw kayitBulunamadi(MESAJ.yetkinlik.bulunamadi);
        }
      });
    },
  };
}
