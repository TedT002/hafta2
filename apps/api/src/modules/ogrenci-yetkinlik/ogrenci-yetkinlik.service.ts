import type { Pool, PoolClient } from 'pg';
import { denetimAktoru, denetimTamponuOlustur } from '../../config/denetim.js';
import type { Logger } from 'pino';
import { withTransaction } from '../../db/query.js';
import { sayfaliYanitOlustur, type SayfaliYanit } from '../../db/sql-helpers.js';
import { durumCakismasi, kayitBulunamadi, sunucuHatasi } from '../../errors/app-error.js';
import {
  MESAJ,
  geriAlinamazMesaji,
  onaylanamazMesaji,
  reddedilemezMesaji,
} from '../../errors/messages.js';
import { islemde } from '../../errors/pg-error-map.js';
import {
  deleteKayit,
  findKayit,
  insertKayit,
  kararGeriAl,
  kayitOnayla,
  kayitReddet,
  listBekleyenler,
  listKayitlar,
  listSeviyeler,
  lockBekleyenler,
  lockKayit,
  kayitOgrenciKimligiOku,
  reddiGeriAlmaCakismasiVarMi,
  lockOgrenci,
  lockOgrencininKaydi,
  ogrenciKapsamdaMi,
  onayaGonder,
  topluOnayla,
  type FirmaDurum,
  type KayitRow,
  type KoordinatorDurum,
  type SeviyeRow,
} from './ogrenci-yetkinlik.repository.js';
import type { Aktor } from '../oturum/aktor.js';
import { koordinatorKimligi, ogrenciKimligi } from '../yetki/kapsam.js';
import type {
  BekleyenListeSorgusu,
  KayitEkleGovde,
  KayitListeSorgusu,
} from './ogrenci-yetkinlik.schemas.js';

// Sözleşme 2.3 yanıt nesneleri.
export interface OgrenciYetkinlikDTO {
  ogrenci_yetkinlik_id: number;
  ogrenci_id: number;
  yetkinlik: { yetkinlik_id: number; ad: string; kategori_id: number; kategori_ad: string };
  seviye: { seviye_id: number; ad: string };
  kanit: string | null;
  eklenme_tarihi: string;
  koordinator: {
    durum: KoordinatorDurum;
    karar_tarihi: string | null;
    aciklama: string | null;
  };
  firma: {
    durum: FirmaDurum;
    karar_veren: { firma_id: number; ad: string } | null;
    karar_tarihi: string | null;
    aciklama: string | null;
  };
}

export interface BekleyenOnayDTO extends OgrenciYetkinlikDTO {
  ogrenci: {
    ogrenci_id: number;
    ogrenci_no: string;
    ad: string;
    soyad: string;
    bolum: string;
    sinif: number;
  };
}

export interface TopluBilgi {
  kod: 'GONDERILECEK_KAYIT_YOK' | 'ONAYLANACAK_KAYIT_YOK';
  mesaj: string;
}

export interface GonderimSonucu {
  gonderilen_sayisi: number;
  bilgi?: TopluBilgi;
}

export interface TopluOnaySonucu {
  onaylanan_sayisi: number;
  bilgi?: TopluBilgi;
}

function kayitDtoOlustur(s: KayitRow): OgrenciYetkinlikDTO {
  return {
    ogrenci_yetkinlik_id: s.ogrenci_yetkinlik_id,
    ogrenci_id: s.ogrenci_id,
    yetkinlik: {
      yetkinlik_id: s.yetkinlik_id,
      ad: s.yetkinlik_ad,
      kategori_id: s.kategori_id,
      kategori_ad: s.kategori_ad,
    },
    seviye: { seviye_id: s.seviye_id, ad: s.seviye_ad },
    kanit: s.kanit,
    eklenme_tarihi: s.eklenme_tarihi,
    koordinator: {
      durum: s.koordinator_durum,
      karar_tarihi: s.koordinator_karar_tarihi,
      aciklama: s.koordinator_aciklama,
    },
    firma: {
      durum: s.firma_durum,
      // Firma kararı yoksa onaylayan firma da yoktur (ck_ogrenci_yetkinlik_firma_karar).
      karar_veren:
        s.onaylayan_firma_id !== null && s.firma_ad !== null
          ? { firma_id: s.onaylayan_firma_id, ad: s.firma_ad }
          : null,
      karar_tarihi: s.firma_karar_tarihi,
      aciklama: s.firma_aciklama,
    },
  };
}

function bekleyenDtoOlustur(s: KayitRow): BekleyenOnayDTO {
  return {
    ...kayitDtoOlustur(s),
    ogrenci: {
      ogrenci_id: s.ogrenci_id,
      ogrenci_no: s.ogrenci_no,
      ad: s.ogrenci_ad,
      soyad: s.ogrenci_soyad,
      bolum: s.ogrenci_bolum,
      sinif: s.ogrenci_sinif,
    },
  };
}

export interface OgrenciYetkinlikServisi {
  seviyeleriListele(): Promise<SeviyeRow[]>;
  listele(
    aktor: Aktor,
    ogrenciId: number,
    sorgu: KayitListeSorgusu,
  ): Promise<SayfaliYanit<OgrenciYetkinlikDTO>>;
  getir(aktor: Aktor, ogrenciId: number, id: number): Promise<OgrenciYetkinlikDTO>;
  ekle(aktor: Aktor, ogrenciId: number, girdi: KayitEkleGovde): Promise<OgrenciYetkinlikDTO>;
  sil(aktor: Aktor, ogrenciId: number, id: number): Promise<void>;
  onayaGonder(aktor: Aktor, ogrenciId: number): Promise<GonderimSonucu>;
  bekleyenleriListele(
    aktor: Aktor,
    koordinatorId: number,
    sorgu: BekleyenListeSorgusu,
  ): Promise<SayfaliYanit<BekleyenOnayDTO>>;
  onayla(aktor: Aktor, id: number): Promise<OgrenciYetkinlikDTO>;
  reddet(aktor: Aktor, id: number, aciklama: string): Promise<OgrenciYetkinlikDTO>;
  geriAl(aktor: Aktor, id: number): Promise<OgrenciYetkinlikDTO>;
  tumunuOnayla(aktor: Aktor, ogrenciId: number): Promise<TopluOnaySonucu>;
}

export function createOgrenciYetkinlikService(
  pool: Pool,
  denetimLogger?: Pick<Logger, 'info'>,
): OgrenciYetkinlikServisi {
  // Okuma kapsamı: öğrenci kendini, koordinatör bağlı öğrencisini görür (6.6). Kapsam dışı = yok = 404.
  async function ogrenciOkumaKapsaminda(aktor: Aktor, ogrenciId: number): Promise<void> {
    const kapsam = {
      ogrenci_id: aktor.rol === 'ogrenci' ? aktor.ogrenci_id : null,
      koordinator_id: aktor.rol === 'koordinator' ? aktor.koordinator_id : null,
    };
    if (!(await ogrenciKapsamdaMi(pool, ogrenciId, kapsam))) {
      throw kayitBulunamadi(MESAJ.ogrenci.bulunamadi);
    }
  }

  // Öğrenci yazma uçları: yol kimliği oturumdaki öğrenciyle aynı olmalıdır. Kimliğin kendisi sahiplik
  // anahtarı olduğundan DB'ye gitmeden karar verilir; başkasının kimliği = olmayan öğrenci ile aynı 404.
  function kendisiMi(aktor: Aktor, ogrenciId: number): void {
    if (ogrenciKimligi(aktor) !== ogrenciId) throw kayitBulunamadi(MESAJ.ogrenci.bulunamadi);
  }

  async function kayitDtoZorunlu(id: number): Promise<OgrenciYetkinlikDTO> {
    const satir = await findKayit(pool, id);
    // Az önce yazılan/kilitlenen kayıt okunamıyorsa bu bir iç tutarsızlıktır (404 değil 500).
    if (satir === null) throw sunucuHatasi();
    return kayitDtoOlustur(satir);
  }

  // Karar uçlarının ortak iskeleti: kilitle → durum kontrolü → yaz. Kilit, kontrol ile yazma
  // arasında başka bir kararın (veya silmenin) araya girmesini engeller.
  async function kararVer(
    aktor: Aktor,
    id: number,
    gecerliMi: (durum: KoordinatorDurum) => boolean,
    hataMesaji: (durum: string) => string,
    yaz: (client: PoolClient) => Promise<void>,
    olay:
      | 'ogrenci_yetkinlik.koordinator_onay'
      | 'ogrenci_yetkinlik.koordinator_ret'
      | 'ogrenci_yetkinlik.koordinator_geri_alma',
    onKontrol?: (client: PoolClient, eskiDurum: KoordinatorDurum) => Promise<void>,
  ): Promise<OgrenciYetkinlikDTO> {
    const koordinatorId = koordinatorKimligi(aktor);
    const tampon = denetimTamponuOlustur(denetimLogger);
    await islemde('guncelleme', () =>
      withTransaction(pool, async (client) => {
        tampon.sifirla();
        // Kilit sırası kuralı: önce öğrenci, sonra kayıt (bkz. lockOgrenci). Bu yüzden ogrenci_id
        // kilitsiz okunur; aksi halde kayıt→öğrenci sırası, öğrenci→kayıt sırasıyla çalışan ekleme/silme
        // akışlarıyla deadlock üretebilirdi. Kapsam dışı/yok kayıt burada da 404'tür.
        const ogrenciId = await kayitOgrenciKimligiOku(client, id, koordinatorId);
        if (ogrenciId === null) throw kayitBulunamadi(MESAJ.ogrenciYetkinlik.bulunamadi);
        const ogrenciKilitli = await lockOgrenci(client, ogrenciId, {
          ogrenci_id: null,
          koordinator_id: koordinatorId,
        });
        if (!ogrenciKilitli) throw kayitBulunamadi(MESAJ.ogrenciYetkinlik.bulunamadi);
        // Kilitten SONRA yeniden doğrula: kayıt bu arada silinmiş/devredilmiş olabilir. Durum da
        // buradaki (kilitli) satırdan okunur, bu yüzden bayat değildir.
        const kayit = await lockKayit(client, id, koordinatorId);
        if (kayit === null) throw kayitBulunamadi(MESAJ.ogrenciYetkinlik.bulunamadi);
        if (!gecerliMi(kayit.koordinator_durum)) {
          throw durumCakismasi(hataMesaji(kayit.koordinator_durum));
        }
        await onKontrol?.(client, kayit.koordinator_durum);
        await yaz(client);
        // Gerekçe/açıklama metni denetim kaydına YAZILMAZ (serbest metin PII içerebilir).
        tampon.ekle(olay, {
          aktor: denetimAktoru(aktor),
          hedef: { ogrenci_yetkinlik_id: id, koordinator_id: koordinatorId },
        });
      }),
    );
    // COMMIT sonrası: geri alınan işlem loglanmaz.
    tampon.yaz();
    return kayitDtoZorunlu(id);
  }

  return {
    seviyeleriListele() {
      return listSeviyeler(pool);
    },

    async listele(aktor, ogrenciId, sorgu) {
      await ogrenciOkumaKapsaminda(aktor, ogrenciId);
      const { rows, toplam } = await listKayitlar(pool, {
        ogrenci_id: ogrenciId,
        limit: sorgu.limit,
        offset: sorgu.offset,
        koordinator_durum: sorgu.koordinator_durum,
      });
      return sayfaliYanitOlustur(rows.map(kayitDtoOlustur), sorgu.limit, sorgu.offset, toplam);
    },

    async getir(aktor, ogrenciId, id) {
      await ogrenciOkumaKapsaminda(aktor, ogrenciId);
      const satir = await findKayit(pool, id);
      // Başka öğrencinin kaydı da 404: varlığı sızdırılmaz (sözleşme 2.1).
      if (satir?.ogrenci_id !== ogrenciId) {
        throw kayitBulunamadi(MESAJ.ogrenciYetkinlik.bulunamadi);
      }
      return kayitDtoOlustur(satir);
    },

    async ekle(aktor, ogrenciId, girdi) {
      kendisiMi(aktor, ogrenciId);
      const id = await islemde('ekleme', () =>
        withTransaction(pool, async (client) => {
          if (
            !(await lockOgrenci(client, ogrenciId, { ogrenci_id: ogrenciId, koordinator_id: null }))
          ) {
            throw kayitBulunamadi(MESAJ.ogrenci.bulunamadi);
          }
          return insertKayit(client, {
            ogrenci_id: ogrenciId,
            yetkinlik_id: girdi.yetkinlik_id,
            seviye_id: girdi.seviye_id,
            kanit: girdi.kanit ?? null,
          });
        }),
      );
      return kayitDtoZorunlu(id);
    },

    async sil(aktor, ogrenciId, id) {
      kendisiMi(aktor, ogrenciId);
      const tampon = denetimTamponuOlustur(denetimLogger);
      await islemde('silme', () =>
        withTransaction(pool, async (client) => {
          tampon.sifirla();
          const kayit = await lockOgrencininKaydi(client, id, ogrenciId);
          if (kayit === null) throw kayitBulunamadi(MESAJ.ogrenciYetkinlik.bulunamadi);
          // Silinebilirlik (İK-06) tek kaynaktan, veri tabanı trigger'ından gelir; servis kuralı
          // kopyalamaz. İhlalde 23001 → 409 KULLANIMDA (pg-error-map).
          await deleteKayit(client, id);
          tampon.ekle('ogrenci_yetkinlik.silme', {
            aktor: denetimAktoru(aktor),
            hedef: { ogrenci_yetkinlik_id: id, ogrenci_id: ogrenciId },
          });
        }),
      );
      tampon.yaz();
    },

    async onayaGonder(aktor, ogrenciId) {
      kendisiMi(aktor, ogrenciId);
      const sayi = await islemde('guncelleme', () => onayaGonder(pool, ogrenciId));
      if (sayi === 0) {
        return {
          gonderilen_sayisi: 0,
          bilgi: {
            kod: 'GONDERILECEK_KAYIT_YOK',
            mesaj: MESAJ.ogrenciYetkinlikBilgi.gonderilecekKayitYok,
          },
        };
      }
      return { gonderilen_sayisi: sayi };
    },

    async bekleyenleriListele(aktor, koordinatorId, sorgu) {
      // Yol kimliği oturumdaki koordinatörle aynı olmalıdır; başkasının kuyruğu = olmayan koordinatör (404).
      if (koordinatorKimligi(aktor) !== koordinatorId) {
        throw kayitBulunamadi(MESAJ.koordinator.bulunamadi);
      }
      const { rows, toplam } = await listBekleyenler(pool, {
        koordinator_id: koordinatorId,
        limit: sorgu.limit,
        offset: sorgu.offset,
        ogrenci_id: sorgu.ogrenci_id,
      });
      return sayfaliYanitOlustur(rows.map(bekleyenDtoOlustur), sorgu.limit, sorgu.offset, toplam);
    },

    onayla(aktor, id) {
      return kararVer(
        aktor,
        id,
        (durum) => durum === 'bekliyor',
        onaylanamazMesaji,
        (client) => kayitOnayla(client, id),
        'ogrenci_yetkinlik.koordinator_onay',
      );
    },

    reddet(aktor, id, aciklama) {
      return kararVer(
        aktor,
        id,
        (durum) => durum === 'bekliyor',
        reddedilemezMesaji,
        (client) => kayitReddet(client, id, aciklama),
        'ogrenci_yetkinlik.koordinator_ret',
      );
    },

    geriAl(aktor, id) {
      return kararVer(
        aktor,
        id,
        (durum) => durum === 'onaylandi' || durum === 'reddedildi',
        geriAlinamazMesaji,
        (client) => kararGeriAl(client, id),
        'ogrenci_yetkinlik.koordinator_geri_alma',
        async (client, eskiDurum) => {
          // İK-04 trigger'ı yalnızca ogrenci/yetkinlik/seviye değişince çalışır; durum geri alma
          // tetiklemez. Reddedilen kayıt sayılmadığı için öğrenci aynı yetkinliğe yeni kayıt
          // eklemiş olabilir; geri alma iki sayılan kayıt yaratmasın diye burada denetlenir.
          if (eskiDurum === 'reddedildi' && (await reddiGeriAlmaCakismasiVarMi(client, id))) {
            throw durumCakismasi(MESAJ.ogrenciYetkinlik.reddiGeriAlmaCakismasi);
          }
        },
      );
    },

    async tumunuOnayla(aktor, ogrenciId) {
      const koordinatorId = koordinatorKimligi(aktor);
      // Tek transaction (NFR-05): kilitle → toplu güncelle. Aradaki herhangi bir hata geri alınır.
      const tampon = denetimTamponuOlustur(denetimLogger);
      const sayi = await islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          tampon.sifirla();
          // Öğrenci kilidi + bağlı-öğrenci kapsamı tek ifade: başka koordinatörün öğrencisi 404.
          if (
            !(await lockOgrenci(client, ogrenciId, {
              ogrenci_id: null,
              koordinator_id: koordinatorId,
            }))
          ) {
            throw kayitBulunamadi(MESAJ.ogrenci.bulunamadi);
          }
          const idler = await lockBekleyenler(client, ogrenciId);
          if (idler.length === 0) return 0;
          const onaylanan = await topluOnayla(client, idler);
          tampon.ekle('ogrenci_yetkinlik.toplu_onay', {
            aktor: denetimAktoru(aktor),
            hedef: { ogrenci_id: ogrenciId, koordinator_id: koordinatorId },
            ayrinti: { onaylanan_sayisi: onaylanan },
          });
          return onaylanan;
        }),
      );
      tampon.yaz();
      if (sayi === 0) {
        return {
          onaylanan_sayisi: 0,
          bilgi: {
            kod: 'ONAYLANACAK_KAYIT_YOK',
            mesaj: MESAJ.ogrenciYetkinlikBilgi.onaylanacakKayitYok,
          },
        };
      }
      return { onaylanan_sayisi: sayi };
    },
  };
}
