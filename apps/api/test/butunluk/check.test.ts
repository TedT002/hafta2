// P2-13 / NFR-04 — CHECK kısıtları (TC-N04.401 – TC-N04.426).
//
// Her TC: tek bir CHECK'i ihlal eden değer(ler) → 23514 + kısıt adı ([N]);
// sınır/geçerli değerler → başarılı ([P]).
//
// İki tuzak bilinçle yönetilir:
//  1. CHECK'ler ADA GÖRE ALFABETİK denetlenir; birden çok kısıt ihlal edilirse yalnız ilk ad görünür.
//     Bu yüzden negatif veri, mümkün olduğunca YALNIZ hedef kuralı bozacak biçimde tutarlı kurulur.
//  2. BEFORE trigger'lar CHECK'ten önce çalışır. Firma kararı (İK-11) için ilgili öğrencinin
//     firmada devam eden bir stajı hazırlanır; böylece trigger geçer ve CHECK sınanır.
//
// Her varyant kendi SAVEPOINT'inde koşar ve geri alınır: bir varyantın verisi ötekini etkilemez.
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { dunyaIleIslem, stajliBasvuruIslemde, type Dunya } from '../helpers/butunluk-fixtures.js';
import { createTestPool, veriTabaniniTemizle } from '../helpers/db.js';
import { savepointIcinde } from '../helpers/islem.js';
import { expectKisitIhlali } from '../helpers/pg-hata.js';
import { gecerliSatir, satirEkle, type Kolonlar, type TabloAdi } from '../helpers/satir-kurucu.js';

type Ek = Kolonlar | ((d: Dunya) => Kolonlar);

interface CheckSatiri {
  baslik: string;
  kisit: string;
  tablo: TabloAdi;
  negatif: Ek[];
  pozitif: Ek[];
  // Varyantlardan önce bir kez çalışır (ör. firma kararı için devam eden staj).
  hazirlik?: (c: PoolClient, d: Dunya) => Promise<void>;
}

const simdi = (): Date => new Date();

// Firma kararı (İK-11) için öğrencinin firmasında devam eden staj.
const devamEdenStaj = async (c: PoolClient, d: Dunya): Promise<void> => {
  await stajliBasvuruIslemde(c, {
    ogrenciId: d.ogrenciId,
    pozisyonId: d.pozisyonId,
    stajDurumu: 'devam_ediyor',
  });
};

// Talep tablolarında (yetkinlik_talebi, sektor_talebi) ortak karar kalıpları.
function talepKararlari(olusturulanSutun: string, olusturulanDeger: (d: Dunya) => number) {
  const karar = (d: Dunya): Kolonlar => ({
    karar_veren_koordinator_id: d.koordinatorId,
    karar_tarihi: simdi(),
  });
  return {
    durumGecersiz: (d: Dunya): Kolonlar => ({ ...karar(d), durum: 'iptal' }),
    onaylandi: (d: Dunya): Kolonlar => ({
      ...karar(d),
      durum: 'onaylandi',
      [olusturulanSutun]: olusturulanDeger(d),
    }),
    reddedildi: (d: Dunya): Kolonlar => ({
      ...karar(d),
      durum: 'reddedildi',
      karar_aciklama: 'Test ret gerekçesi',
    }),
    // beklemede ama koordinatör dolu (tarih NULL): yalnız karar_alanlari bozulur
    bekliyorAmaKoordinatorDolu: (d: Dunya): Kolonlar => ({
      durum: 'beklemede',
      karar_veren_koordinator_id: d.koordinatorId,
    }),
    // reddedildi ama tarih NULL: yalnız karar_alanlari bozulur (gerekçe dolu)
    redTarihsiz: (d: Dunya): Kolonlar => ({
      durum: 'reddedildi',
      karar_veren_koordinator_id: d.koordinatorId,
      karar_tarihi: null,
      karar_aciklama: 'Test ret gerekçesi',
    }),
    // onaylandi ama oluşturulan NULL
    onayliAmaBagsiz: (d: Dunya): Kolonlar => ({ ...karar(d), durum: 'onaylandi' }),
    // beklemede ama oluşturulan dolu
    bekliyorAmaBagli: (d: Dunya): Kolonlar => ({
      durum: 'beklemede',
      [olusturulanSutun]: olusturulanDeger(d),
    }),
    retGerekcesiYok:
      (aciklama: string | null) =>
      (d: Dunya): Kolonlar => ({
        ...karar(d),
        durum: 'reddedildi',
        karar_aciklama: aciklama,
      }),
  };
}

const YT = talepKararlari('olusturulan_yetkinlik_id', (d) => d.yetkinlikId);
const ST = talepKararlari('olusturulan_sektor_id', (d) => d.sektorId);

const firmaKarari = (d: Dunya, ek: Kolonlar): Kolonlar => ({
  onaylayan_firma_id: d.firma.firmaId,
  firma_karar_tarihi: simdi(),
  ...ek,
});

const SATIRLAR: CheckSatiri[] = [
  {
    baslik: 'TC-N04.401 [N] ck_kullanici_rol',
    kisit: 'ck_kullanici_rol',
    tablo: 'kullanici',
    negatif: [{ rol: 'admin' }, { rol: 'Ogrenci' }],
    pozitif: [{ rol: 'ogrenci' }, { rol: 'koordinator' }, { rol: 'firma' }],
  },
  {
    baslik: 'TC-N04.402 [N] ck_ogrenci_sinif',
    kisit: 'ck_ogrenci_sinif',
    tablo: 'ogrenci',
    negatif: [{ sinif: 0 }, { sinif: 5 }],
    pozitif: [{ sinif: 1 }, { sinif: 4 }],
  },
  {
    baslik: 'TC-N04.403 [N] ck_ogrenci_hakkimda',
    kisit: 'ck_ogrenci_hakkimda',
    tablo: 'ogrenci',
    negatif: [{ hakkimda: 'a'.repeat(2001) }],
    pozitif: [{ hakkimda: 'a'.repeat(2000) }, { hakkimda: null }],
  },
  // Sözlük tablolarında gecerliSatir 3. kaydı işlemde silip aynı kimlikle yeniden yazar; kimlik bozulur.
  {
    baslik: 'TC-N04.404 [N] ck_seviye_id',
    kisit: 'ck_seviye_id',
    tablo: 'seviye',
    negatif: [{ seviye_id: 4 }, { seviye_id: 0 }],
    pozitif: [{ seviye_id: 3 }],
  },
  {
    baslik: 'TC-N04.405 [N] ck_onay_duzeyi_id',
    kisit: 'ck_onay_duzeyi_id',
    tablo: 'onay_duzeyi',
    negatif: [{ onay_duzeyi_id: 4 }, { onay_duzeyi_id: 0 }],
    pozitif: [{ onay_duzeyi_id: 3 }],
  },
  {
    baslik: 'TC-N04.406 [N] ck_yetkinlik_talebi_durum',
    kisit: 'ck_yetkinlik_talebi_durum',
    tablo: 'yetkinlik_talebi',
    negatif: [YT.durumGecersiz],
    pozitif: [{ durum: 'beklemede' }, YT.onaylandi, YT.reddedildi],
  },
  {
    baslik: 'TC-N04.407 [N] ck_yetkinlik_talebi_karar_alanlari',
    kisit: 'ck_yetkinlik_talebi_karar_alanlari',
    tablo: 'yetkinlik_talebi',
    negatif: [YT.bekliyorAmaKoordinatorDolu, YT.redTarihsiz],
    pozitif: [{ durum: 'beklemede' }, YT.reddedildi],
  },
  {
    baslik: 'TC-N04.408 [N] ck_yetkinlik_talebi_olusturulan',
    kisit: 'ck_yetkinlik_talebi_olusturulan',
    tablo: 'yetkinlik_talebi',
    negatif: [YT.onayliAmaBagsiz, YT.bekliyorAmaBagli],
    pozitif: [YT.onaylandi, { durum: 'beklemede' }],
  },
  {
    baslik: 'TC-N04.409 [N] ck_yetkinlik_talebi_ret_gerekcesi',
    kisit: 'ck_yetkinlik_talebi_ret_gerekcesi',
    tablo: 'yetkinlik_talebi',
    negatif: [YT.retGerekcesiYok(null), YT.retGerekcesiYok(''), YT.retGerekcesiYok('   ')],
    pozitif: [YT.retGerekcesiYok('Gerekçe')],
  },
  {
    baslik: 'TC-N04.410 [N] ck_sektor_talebi_durum',
    kisit: 'ck_sektor_talebi_durum',
    tablo: 'sektor_talebi',
    negatif: [ST.durumGecersiz],
    pozitif: [{ durum: 'beklemede' }, ST.onaylandi, ST.reddedildi],
  },
  {
    baslik: 'TC-N04.411 [N] ck_sektor_talebi_karar_alanlari',
    kisit: 'ck_sektor_talebi_karar_alanlari',
    tablo: 'sektor_talebi',
    negatif: [ST.bekliyorAmaKoordinatorDolu, ST.redTarihsiz],
    pozitif: [{ durum: 'beklemede' }, ST.reddedildi],
  },
  {
    baslik: 'TC-N04.412 [N] ck_sektor_talebi_olusturulan',
    kisit: 'ck_sektor_talebi_olusturulan',
    tablo: 'sektor_talebi',
    negatif: [ST.onayliAmaBagsiz, ST.bekliyorAmaBagli],
    pozitif: [ST.onaylandi, { durum: 'beklemede' }],
  },
  {
    baslik: 'TC-N04.413 [N] ck_sektor_talebi_ret_gerekcesi',
    kisit: 'ck_sektor_talebi_ret_gerekcesi',
    tablo: 'sektor_talebi',
    negatif: [ST.retGerekcesiYok(null), ST.retGerekcesiYok(''), ST.retGerekcesiYok('   ')],
    pozitif: [ST.retGerekcesiYok('Gerekçe')],
  },
  {
    baslik: 'TC-N04.414 [N] ck_pozisyon_pozisyon_turu',
    kisit: 'ck_pozisyon_pozisyon_turu',
    tablo: 'pozisyon',
    negatif: [{ pozisyon_turu: 'tam_zamanli' }],
    pozitif: [{ pozisyon_turu: 'staj' }, { pozisyon_turu: 'giris_seviyesi' }],
  },
  {
    baslik: 'TC-N04.415 [N] ck_pozisyon_calisma_sekli',
    kisit: 'ck_pozisyon_calisma_sekli',
    tablo: 'pozisyon',
    negatif: [{ calisma_sekli: 'esnek' }],
    pozitif: [
      { calisma_sekli: 'yerinde' },
      { calisma_sekli: 'uzaktan' },
      { calisma_sekli: 'hibrit' },
    ],
  },
  // SPEC'teki 'opsiyonel' (9 karakter) onem VARCHAR(8) sınırını aşar ve CHECK'ten ÖNCE 22001 üretir;
  // CHECK'i sınamak için sığan geçersiz değer ('opsiyon') kullanılır.
  {
    baslik: 'TC-N04.416 [N] ck_pozisyon_yetkinlik_onem',
    kisit: 'ck_pozisyon_yetkinlik_onem',
    tablo: 'pozisyon_yetkinlik',
    negatif: [{ onem: 'opsiyon' }],
    pozitif: [{ onem: 'zorunlu' }, { onem: 'tercih' }],
  },
  {
    baslik: 'TC-N04.417 [N] ck_ogrenci_yetkinlik_koordinator_durum',
    kisit: 'ck_ogrenci_yetkinlik_koordinator_durum',
    tablo: 'ogrenci_yetkinlik',
    negatif: [{ koordinator_durum: 'iptal' }],
    pozitif: [
      { koordinator_durum: 'beyan' },
      { koordinator_durum: 'bekliyor' },
      { koordinator_durum: 'onaylandi', koordinator_karar_tarihi: simdi() },
      {
        koordinator_durum: 'reddedildi',
        koordinator_karar_tarihi: simdi(),
        koordinator_aciklama: 'Gerekçe',
      },
    ],
  },
  // K1: negatif satır YALNIZCA hedef kuralı ihlal eder. Firma ve karar tarihi dolu verilir (firma_karar
  // tutarlı: yok değil → ikisi dolu) ve öğrencinin devam eden stajı vardır (İK-11 geçer); böylece
  // 'bekliyor' değeri yalnız ck_..._firma_durum'u bozar, başka bir kural gölgelenmez.
  {
    baslik: 'TC-N04.418 [N] ck_ogrenci_yetkinlik_firma_durum',
    kisit: 'ck_ogrenci_yetkinlik_firma_durum',
    tablo: 'ogrenci_yetkinlik',
    hazirlik: devamEdenStaj,
    negatif: [(d) => firmaKarari(d, { firma_durum: 'bekliyor' })],
    pozitif: [
      { firma_durum: 'yok' },
      (d) => firmaKarari(d, { firma_durum: 'onaylandi' }),
      (d) => firmaKarari(d, { firma_durum: 'reddedildi', firma_aciklama: 'Gerekçe' }),
    ],
  },
  {
    baslik: 'TC-N04.419 [N] ck_ogrenci_yetkinlik_koordinator_karar',
    kisit: 'ck_ogrenci_yetkinlik_koordinator_karar',
    tablo: 'ogrenci_yetkinlik',
    negatif: [
      { koordinator_durum: 'onaylandi' },
      { koordinator_durum: 'bekliyor', koordinator_karar_tarihi: simdi() },
    ],
    pozitif: [
      { koordinator_durum: 'bekliyor' },
      { koordinator_durum: 'onaylandi', koordinator_karar_tarihi: simdi() },
    ],
  },
  {
    baslik: 'TC-N04.420 [N] ck_ogrenci_yetkinlik_firma_karar',
    kisit: 'ck_ogrenci_yetkinlik_firma_karar',
    tablo: 'ogrenci_yetkinlik',
    hazirlik: devamEdenStaj,
    negatif: [
      { firma_durum: 'onaylandi' },
      (d) => ({ firma_durum: 'yok', onaylayan_firma_id: d.firma.firmaId }),
      (d) => ({ firma_durum: 'onaylandi', onaylayan_firma_id: d.firma.firmaId }),
    ],
    pozitif: [{ firma_durum: 'yok' }, (d) => firmaKarari(d, { firma_durum: 'onaylandi' })],
  },
  {
    baslik: 'TC-N04.421 [N] ck_ogrenci_yetkinlik_koordinator_ret',
    kisit: 'ck_ogrenci_yetkinlik_koordinator_ret',
    tablo: 'ogrenci_yetkinlik',
    negatif: [null, '', '  '].map((a) => ({
      koordinator_durum: 'reddedildi',
      koordinator_karar_tarihi: simdi(),
      koordinator_aciklama: a,
    })),
    pozitif: [
      {
        koordinator_durum: 'reddedildi',
        koordinator_karar_tarihi: simdi(),
        koordinator_aciklama: 'Gerekçe',
      },
    ],
  },
  // İK-11'in geçmesi için onaylayan firmada devam eden staj hazırlanır; yalnız ret gerekçesi bozulur.
  {
    baslik: 'TC-N04.422 [N] ck_ogrenci_yetkinlik_firma_ret',
    kisit: 'ck_ogrenci_yetkinlik_firma_ret',
    tablo: 'ogrenci_yetkinlik',
    hazirlik: devamEdenStaj,
    negatif: [null, '', '  '].map(
      (a) => (d: Dunya) => firmaKarari(d, { firma_durum: 'reddedildi', firma_aciklama: a }),
    ),
    pozitif: [(d) => firmaKarari(d, { firma_durum: 'reddedildi', firma_aciklama: 'Gerekçe' })],
  },
  // 'kapandi' doğrudan eklenemez (İK-51 trigger'ı); bu yüzden pozitif listede yok.
  {
    baslik: 'TC-N04.423 [N] ck_basvuru_durum',
    kisit: 'ck_basvuru_durum',
    tablo: 'basvuru',
    negatif: [{ durum: 'onaylandi' }],
    pozitif: [
      { durum: 'beklemede' },
      { durum: 'kabul', karar_tarihi: simdi() },
      { durum: 'ret', karar_tarihi: simdi() },
      { durum: 'geri_cekildi' },
    ],
  },
  {
    baslik: 'TC-N04.424 [N] ck_basvuru_karar_tarihi',
    kisit: 'ck_basvuru_karar_tarihi',
    tablo: 'basvuru',
    negatif: [
      { durum: 'ret', karar_tarihi: null },
      { durum: 'beklemede', karar_tarihi: simdi() },
    ],
    pozitif: [
      { durum: 'ret', karar_tarihi: simdi() },
      { durum: 'beklemede', karar_tarihi: null },
    ],
  },
  {
    baslik: 'TC-N04.425 [N] ck_staj_bitis_tarihi',
    kisit: 'ck_staj_bitis_tarihi',
    tablo: 'staj',
    negatif: [{ baslangic_tarihi: '2027-03-01', bitis_tarihi: '2027-02-28' }],
    pozitif: [
      { baslangic_tarihi: '2027-03-01', bitis_tarihi: '2027-03-01' },
      { baslangic_tarihi: '2027-03-01', bitis_tarihi: null },
    ],
  },
  {
    baslik: 'TC-N04.426 [N] ck_staj_durum',
    kisit: 'ck_staj_durum',
    tablo: 'staj',
    negatif: [{ durum: 'askida' }],
    pozitif: [
      { durum: 'planlandi' },
      { durum: 'devam_ediyor' },
      { durum: 'tamamlandi' },
      { durum: 'iptal' },
    ],
  },
];

let havuz: Pool;

beforeAll(() => {
  havuz = createTestPool();
});

beforeEach(async () => {
  await veriTabaniniTemizle(havuz);
});

afterAll(async () => {
  await havuz.end();
});

async function varyantSatiri(c: PoolClient, d: Dunya, tablo: TabloAdi, ek: Ek): Promise<Kolonlar> {
  return { ...(await gecerliSatir(c, tablo, d)), ...(typeof ek === 'function' ? ek(d) : ek) };
}

describe('CHECK: kuralı bozan değer reddedilir (23514 + kısıt adı)', () => {
  for (const { baslik, kisit, tablo, negatif, hazirlik } of SATIRLAR) {
    it(`${baslik} ihlal eden değer reddedilir`, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        await hazirlik?.(c, d);
        for (const ek of negatif) {
          await savepointIcinde(c, async () => {
            const satir = await varyantSatiri(c, d, tablo, ek);
            await expectKisitIhlali(satirEkle(c, tablo, satir), { sqlstate: '23514', kisit });
          });
        }
      });
    });
  }
});

describe('CHECK: geçerli ve sınır değerler kabul edilir (pozitif eş)', () => {
  for (const { baslik, tablo, pozitif, hazirlik } of SATIRLAR) {
    const kisa = baslik.replace(/^(TC-N04\.\d+) \[N\] (\S+)$/, '$1 [P] $2');
    it(`${kisa} geçerli/sınır değerler kabul edilir`, async () => {
      await dunyaIleIslem(havuz, async (c, d) => {
        await hazirlik?.(c, d);
        for (const ek of pozitif) {
          await savepointIcinde(c, async () => {
            const satir = await varyantSatiri(c, d, tablo, ek);
            await satirEkle(c, tablo, satir);
          });
        }
      });
    });
  }
});
