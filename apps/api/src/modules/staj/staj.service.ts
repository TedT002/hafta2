import type { Pool } from 'pg';
import { denetimAktoru, denetimTamponuOlustur } from '../../config/denetim.js';
import type { Logger } from 'pino';
import { withTransaction } from '../../db/query.js';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import {
  dogrulamaHatasi,
  durumCakismasi,
  kayitBulunamadi,
  sunucuHatasi,
} from '../../errors/app-error.js';
import { islemde } from '../../errors/pg-error-map.js';
import { MESAJ, basvuruDurumMesaji, gecisMesaji } from '../../errors/messages.js';
import {
  findStajDetay,
  insertStaj,
  kabulEtBasvuru,
  listStajlar,
  lockBasvuru,
  lockStaj,
  updateStaj,
  type StajDetayRow,
  type StajDurum,
} from './staj.repository.js';
import type { Aktor } from '../oturum/aktor.js';
import { firmaKimligi, okumaKapsami } from '../yetki/kapsam.js';
import type { StajGuncellemeGovde, StajListeSorgusu, StajOlusturGovde } from './staj.schemas.js';

// Sözleşme 4.3.4 durum geçiş tablosu. Tamamlandi ve iptal sonlanmıştır.
const GECISLER: Readonly<Record<StajDurum, readonly StajDurum[]>> = {
  planlandi: ['devam_ediyor', 'iptal'],
  devam_ediyor: ['tamamlandi', 'iptal'],
  tamamlandi: [],
  iptal: [],
};

// Sözleşme 4.3.2 / 4.0.5 StajDTO. İç içe nesneler başvuru zincirinden gelir.
export interface StajDTO {
  staj_id: number;
  durum: StajDurum;
  baslangic_tarihi: string;
  bitis_tarihi: string | null;
  basvuru: { basvuru_id: number; karar_tarihi: string };
  ogrenci: { ogrenci_id: number; ad: string; soyad: string; ogrenci_no: string };
  pozisyon: { pozisyon_id: number; baslik: string };
  firma: { firma_id: number; ad: string };
}

function stajDtoOlustur(satir: StajDetayRow): StajDTO {
  return {
    staj_id: satir.staj_id,
    durum: satir.durum,
    baslangic_tarihi: satir.baslangic_tarihi,
    bitis_tarihi: satir.bitis_tarihi,
    basvuru: {
      basvuru_id: satir.basvuru_id,
      karar_tarihi: satir.karar_tarihi,
    },
    ogrenci: {
      ogrenci_id: satir.ogrenci_id,
      ad: satir.ogrenci_ad,
      soyad: satir.ogrenci_soyad,
      ogrenci_no: satir.ogrenci_no,
    },
    pozisyon: { pozisyon_id: satir.pozisyon_id, baslik: satir.pozisyon_baslik },
    firma: { firma_id: satir.firma_id, ad: satir.firma_ad },
  };
}

export interface StajServisi {
  listele(aktor: Aktor, sorgu: StajListeSorgusu): Promise<SayfaliYanit<StajDTO>>;
  getir(aktor: Aktor, id: number): Promise<StajDTO>;
  kabulEt(aktor: Aktor, girdi: StajOlusturGovde): Promise<StajDTO>;
  guncelle(aktor: Aktor, id: number, girdi: StajGuncellemeGovde): Promise<StajDTO>;
}

export function createStajService(pool: Pool, denetimLogger?: Pick<Logger, 'info'>): StajServisi {
  // Kapsam varlık sorgusunun aynı SQL'indedir: yok ve kapsam dışı aynı 404'tür.
  async function stajGetirZorunlu(aktor: Aktor, id: number): Promise<StajDetayRow> {
    const satir = await findStajDetay(pool, id, okumaKapsami(aktor));
    if (satir === null) {
      throw kayitBulunamadi(MESAJ.staj.bulunamadi);
    }
    return satir;
  }

  return {
    async listele(aktor, sorgu) {
      const { rows, toplam } = await listStajlar(pool, {
        kapsam: okumaKapsami(aktor),
        limit: sorgu.limit,
        offset: sorgu.offset,
        durum: sorgu.durum,
        firma_id: sorgu.firma_id,
        ogrenci_id: sorgu.ogrenci_id,
      });
      return sayfaliYanitOlustur(rows.map(stajDtoOlustur), sorgu.limit, sorgu.offset, toplam);
    },

    async getir(aktor, id) {
      return stajDtoOlustur(await stajGetirZorunlu(aktor, id));
    },

    async kabulEt(aktor, girdi) {
      const firmaId = firmaKimligi(aktor);
      // Bilinçli karar (#24): kabulEt pozisyonun/firmanın aktifliğini AYRICA kontrol etmez.
      // Neden güvenli? Başvuru satırı FOR UPDATE ile kilitlenir. Firma pasifleştirmesinin
      // beklemedeki başvuruları reddeden UPDATE'i (firma.repository.ts) aynı satırda bekler.
      //  - Önce kabul commit olursa: satır artık 'kabul' olduğundan pasifleştirme onu atlar
      //    (İK-48/49 yalnızca 'beklemede' başvuruları etkiler). Sonuç "önce kabul, sonra
      //    pasifleştirme" seri sırasıyla aynıdır; kabul edilmiş staj pasif firmada kalabilir.
      //  - Önce pasifleştirme commit olursa: başvuru 'ret' olur, aşağıdaki durum kontrolü
      //    409 DURUM_CAKISMASI döner.
      // Tek transaction (FR-21, İK-22, İK-23). Sıra zorunludur: başvuru 'kabul' yapılmadan
      // staj eklenemez (fn_ik23 kontrolü). İK-22 ertelenmiş kontrolü COMMIT anında çalışır.
      const tampon = denetimTamponuOlustur(denetimLogger);
      const stajId = await islemde('ekleme', () =>
        withTransaction(pool, async (client) => {
          tampon.sifirla();
          const basvuru = await lockBasvuru(client, girdi.basvuru_id);
          // Başvuru → pozisyon → firma zinciri kilit sonrası karşılaştırılır (İK-20). Başka firmanın başvurusu,
          // var olmayan başvuruyla AYNI 422 yanıtını alır: gövdedeki kimlik üzerinden varlık sızmaz.
          if (basvuru?.firma_id !== firmaId) {
            throw dogrulamaHatasi({ basvuru_id: MESAJ.staj.basvuruBulunamadi });
          }
          if (basvuru.durum !== 'beklemede') {
            throw durumCakismasi(basvuruDurumMesaji(basvuru.durum));
          }

          await kabulEtBasvuru(client, girdi.basvuru_id, girdi.karar_aciklama ?? null);
          const staj = await insertStaj(client, {
            basvuru_id: girdi.basvuru_id,
            baslangic_tarihi: girdi.baslangic_tarihi,
            bitis_tarihi: girdi.bitis_tarihi ?? null,
          });
          // Kabul ve staj oluşturma aynı transaction'da gerçekleşir; iki olay birlikte yazılır.
          const aktorBilgisi = denetimAktoru(aktor);
          tampon.ekle('basvuru.kabul', {
            aktor: aktorBilgisi,
            hedef: { basvuru_id: girdi.basvuru_id, firma_id: firmaId },
          });
          tampon.ekle('staj.olusturma', {
            aktor: aktorBilgisi,
            hedef: { staj_id: staj.staj_id, basvuru_id: girdi.basvuru_id },
          });
          return staj.staj_id;
        }),
      );
      // COMMIT sonrası: geri alınan işlem loglanmaz.
      tampon.yaz();

      const satir = await findStajDetay(pool, stajId, okumaKapsami(aktor));
      if (satir === null) {
        throw sunucuHatasi();
      }
      return stajDtoOlustur(satir);
    },

    async guncelle(aktor, id, girdi) {
      const firmaId = firmaKimligi(aktor);
      const tampon = denetimTamponuOlustur(denetimLogger);
      await islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          tampon.sifirla();
          const mevcut = await lockStaj(client, id);
          // Sahiplik kilit sonrası ve durum denetiminden ÖNCE: başkasının stajı 409 ile sızmaz.
          if (mevcut?.firma_id !== firmaId) {
            throw kayitBulunamadi(MESAJ.staj.bulunamadi);
          }
          if (mevcut.durum === 'tamamlandi' || mevcut.durum === 'iptal') {
            throw durumCakismasi(MESAJ.staj.sonlanmis);
          }

          // Aynı durum gönderilmesi no-op kabul edilir; farklıysa tabloya bakılır.
          if (girdi.durum !== undefined && girdi.durum !== mevcut.durum) {
            if (!GECISLER[mevcut.durum].includes(girdi.durum)) {
              throw durumCakismasi(gecisMesaji(mevcut.durum, girdi.durum));
            }
          }

          // Gönderilmeyen alanlar mevcut değerden alınır; sonuç üzerinde çapraz kurallar denenir.
          const baslangic = girdi.baslangic_tarihi ?? mevcut.baslangic_tarihi;
          const bitis = girdi.bitis_tarihi !== undefined ? girdi.bitis_tarihi : mevcut.bitis_tarihi;
          const durum = girdi.durum ?? mevcut.durum;

          // Tarih karşılaştırması YYYY-MM-DD metniyle yapılır; biçim şemada doğrulanmıştır.
          if (bitis !== null && bitis < baslangic) {
            throw dogrulamaHatasi({ bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce });
          }
          if (durum === 'tamamlandi' && bitis === null) {
            throw dogrulamaHatasi({ bitis_tarihi: MESAJ.alan.tamamlananBitisZorunlu });
          }

          await updateStaj(client, id, girdi);
          if (girdi.durum !== undefined && girdi.durum !== mevcut.durum) {
            tampon.ekle('staj.durum_degisikligi', {
              aktor: denetimAktoru(aktor),
              hedef: { staj_id: id, firma_id: firmaId },
              // Durum değerleri sabit sözcüklerdir (kişisel veri değil).
              ayrinti: { eski_durum: mevcut.durum, yeni_durum: girdi.durum },
            });
          }
        }),
      );
      tampon.yaz();
      return stajDtoOlustur(await stajGetirZorunlu(aktor, id));
    },
  };
}
