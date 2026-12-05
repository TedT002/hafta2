// Sunucu tarafı yetkilendirme uçtan uca (FR-02, NFR-03): rol dışı ve kapsam dışı doğrudan istekler.
//
// İlke: "arayüzde gizlenen işlem doğrudan istekle de çalıştırılamamalı". Bu dosya arayüzü değil, HTTP
// sözleşmesini sınar: rol kümesi katmanı 403 YETKISIZ, oturumsuzluk 401 KIMLIK_DOGRULANMADI, kapsam
// (nesne düzeyi) ihlali ise varlık sızdırmayan tek tip 404 verir (docs/api/kimlik-ve-yetki-api.md 6).
import type { APIRequestContext } from '@playwright/test';
import { ogrenciKaydet, yetkinlikEkle, yetkinlikKimlikleri } from '../destek/akis.js';
import { expectTemizHata } from '../destek/hata.js';
import { expect, test } from '../destek/test.js';

type Rol = 'ogrenci' | 'firma' | 'koordinator';
type Yontem = 'get' | 'post' | 'patch' | 'delete';

interface Uc {
  yontem: Yontem;
  yol: string;
  /** Bu uca erişebilen roller; diğerleri 403 almalıdır. */
  izinli: Rol[];
}

const API = '/api/v1';

// Rol kuralı tablosu (docs/api/kimlik-ve-yetki-api.md 6.6). Kimlik 1 yalnızca bir yer tutucudur:
// authorize() rol denetimini kimlik çözümlemesinden ve gövde doğrulamasından ÖNCE yapar.
const UCLAR: Uc[] = [
  { yontem: 'post', yol: `${API}/yetkinlikler`, izinli: ['koordinator'] },
  { yontem: 'patch', yol: `${API}/yetkinlikler/1`, izinli: ['koordinator'] },
  { yontem: 'delete', yol: `${API}/yetkinlikler/1`, izinli: ['koordinator'] },
  { yontem: 'get', yol: `${API}/ogrenciler`, izinli: ['koordinator'] },
  { yontem: 'post', yol: `${API}/pozisyonlar`, izinli: ['firma'] },
  { yontem: 'patch', yol: `${API}/pozisyonlar/1`, izinli: ['firma'] },
  { yontem: 'delete', yol: `${API}/pozisyonlar/1`, izinli: ['firma'] },
  { yontem: 'post', yol: `${API}/pozisyonlar/1/yetkinlikler`, izinli: ['firma'] },
  { yontem: 'post', yol: `${API}/basvurular`, izinli: ['ogrenci'] },
  { yontem: 'post', yol: `${API}/basvurular/1/geri-cek`, izinli: ['ogrenci'] },
  { yontem: 'post', yol: `${API}/basvurular/1/reddet`, izinli: ['firma'] },
  { yontem: 'post', yol: `${API}/stajlar`, izinli: ['firma'] },
  { yontem: 'patch', yol: `${API}/stajlar/1`, izinli: ['firma'] },
  { yontem: 'post', yol: `${API}/ogrenciler/1/yetkinlikler`, izinli: ['ogrenci'] },
  { yontem: 'delete', yol: `${API}/ogrenciler/1/yetkinlikler/1`, izinli: ['ogrenci'] },
  { yontem: 'post', yol: `${API}/ogrenciler/1/yetkinlikler/onaya-gonder`, izinli: ['ogrenci'] },
  {
    yontem: 'post',
    yol: `${API}/ogrenciler/1/yetkinlikler/tumunu-onayla`,
    izinli: ['koordinator'],
  },
  { yontem: 'get', yol: `${API}/koordinatorler/1/bekleyen-onaylar`, izinli: ['koordinator'] },
  { yontem: 'post', yol: `${API}/ogrenci-yetkinlikleri/1/onayla`, izinli: ['koordinator'] },
  { yontem: 'post', yol: `${API}/ogrenci-yetkinlikleri/1/reddet`, izinli: ['koordinator'] },
  { yontem: 'post', yol: `${API}/ogrenci-yetkinlikleri/1/geri-al`, izinli: ['koordinator'] },
  { yontem: 'patch', yol: `${API}/firmalar/1`, izinli: ['firma', 'koordinator'] },
  { yontem: 'delete', yol: `${API}/firmalar/1`, izinli: ['firma', 'koordinator'] },
  { yontem: 'post', yol: `${API}/firmalar/1/aktiflestir`, izinli: ['firma', 'koordinator'] },
  { yontem: 'get', yol: `${API}/ogrenciler/1/yetkinlikler`, izinli: ['ogrenci', 'koordinator'] },
  {
    yontem: 'get',
    yol: `${API}/ogrenciler/1/sektorler/1/karsilastirma`,
    izinli: ['ogrenci', 'koordinator'],
  },
];

function gonder(istek: APIRequestContext, uc: Uc): ReturnType<APIRequestContext['get']> {
  // Gövde doğrulaması rol denetiminden sonra geldiği için boş nesne yeterlidir.
  return uc.yontem === 'get' || uc.yontem === 'delete'
    ? istek[uc.yontem](uc.yol)
    : istek[uc.yontem](uc.yol, { data: {} });
}

test.describe('Rol ve kapsam yetkilendirmesi (FR-02, NFR-03)', () => {
  test('TC-02.50 [N] rol dışı erişim: öğrenci firma/koordinatör kaynağına erişemez (AC-01.4)', async ({
    ogrenciBaglami,
    veri,
  }) => {
    const ogrenciId = await veri.aktifProfilSec('ogrenci', 'ASC');
    const ogrenci = await ogrenciBaglami(ogrenciId);
    const oncesi = await veri.tabloSayilari();

    // Firma kaynağı (PATCH/DELETE/aktifleştir) ve koordinatör kaynağı (yetkinlik yazma, öğrenci listesi).
    const yasakli: { yontem: Yontem; yol: string }[] = [
      { yontem: 'patch', yol: `${API}/firmalar/1` },
      { yontem: 'delete', yol: `${API}/firmalar/1` },
      { yontem: 'post', yol: `${API}/firmalar/1/aktiflestir` },
      { yontem: 'post', yol: `${API}/yetkinlikler` },
      { yontem: 'delete', yol: `${API}/yetkinlikler/1` },
      { yontem: 'get', yol: `${API}/ogrenciler` },
    ];
    for (const { yontem, yol } of yasakli) {
      const yanit =
        yontem === 'get' || yontem === 'delete'
          ? await ogrenci[yontem](yol)
          : await ogrenci[yontem](yol, { data: {} });
      await expectTemizHata(yanit, { durum: 403, kod: 'YETKISIZ' });
    }

    // Kontrol: aynı öğrenci kendi kaynağına erişebilir (yasak, rolün tamamına değil yalnızca bu uçlaradır).
    const kendi = await ogrenci.get(`${API}/ogrenciler/${String(ogrenciId)}/yetkinlikler`, {
      params: { limit: 1 },
    });
    expect(kendi.status()).toBe(200);
    // Reddedilen istekler veri bırakmaz.
    expect(await veri.tabloSayilari()).toEqual(oncesi);
  });

  test('TC-02.51 [N] koordinatör başka koordinatöre bağlı öğrencinin kayıtlarına erişemez; yanıt varlık sızdırmaz (AC-09.4)', async ({
    request,
    girisYapanBaglam,
    koordinatorBaglami,
    veri,
  }) => {
    // Arrange: yeni öğrenci (koordinatör K'ya atanır) + onay bekleyen bir kaydı; ikinci bir koordinatör K2.
    const { govde, ogrenci } = await ogrenciKaydet(request);
    const sahipId = ogrenci.koordinator.koordinator_id;
    const digerKoordinator = await veri.tek<{ koordinator_id: number }>(
      `SELECT c.koordinator_id FROM koordinator c JOIN kullanici k ON k.kullanici_id = c.kullanici_id
        WHERE k.aktif_mi AND c.koordinator_id <> $1 ORDER BY c.koordinator_id LIMIT 1`,
      [sahipId],
    );
    const sahip = await koordinatorBaglami(sahipId);
    const diger = await koordinatorBaglami(digerKoordinator.koordinator_id);
    const ogr = await girisYapanBaglam({ kullaniciAdi: govde.kullanici_adi, sifre: govde.sifre });
    const [yetkinlikId] = await yetkinlikKimlikleri(sahip, 1);
    const kayit = await yetkinlikEkle(ogr, ogrenci.ogrenci_id, yetkinlikId ?? 0);
    const gonder = await ogr.post(
      `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/yetkinlikler/onaya-gonder`,
    );
    expect(gonder.status()).toBe(200);

    // Act + Assert: K2 öğrencinin kayıt listesini, toplu onayını ve tek kayıt onayını GÖREMEZ/YAPAMAZ.
    // Gövde "olmayan kimlik" yanıtıyla birebir aynı olmalı (varlık sızıntısı yok).
    const olmayanOgrenci = await expectTemizHata(
      await diger.get(`${API}/ogrenciler/2147483647/yetkinlikler`),
      { durum: 404, kod: 'KAYIT_BULUNAMADI', mesajIcerir: 'Öğrenci bulunamadı' },
    );
    const liste = await diger.get(`${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/yetkinlikler`);
    expect(await expectTemizHata(liste, { durum: 404, kod: 'KAYIT_BULUNAMADI' })).toEqual(
      olmayanOgrenci,
    );
    await expectTemizHata(
      await diger.post(
        `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/yetkinlikler/tumunu-onayla`,
      ),
      { durum: 404, kod: 'KAYIT_BULUNAMADI', mesajIcerir: 'Öğrenci bulunamadı' },
    );
    await expectTemizHata(
      await diger.post(`${API}/ogrenci-yetkinlikleri/${String(kayit.ogrenci_yetkinlik_id)}/onayla`),
      { durum: 404, kod: 'KAYIT_BULUNAMADI' },
    );
    // K2, K'nın bekleyen onay kutusunu da açamaz.
    await expectTemizHata(
      await diger.get(`${API}/koordinatorler/${String(sahipId)}/bekleyen-onaylar`),
      {
        durum: 404,
        kod: 'KAYIT_BULUNAMADI',
        mesajIcerir: 'Koordinatör bulunamadı',
      },
    );

    // Kontrol: sahibi olan koordinatör aynı kayda ulaşır ve kayıt hâlâ "bekliyor"dur (reddedilen işlem etkisizdir).
    const sahipListe = await sahip.get(
      `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/yetkinlikler`,
    );
    expect(sahipListe.status()).toBe(200);
    const kayitlar = ((await sahipListe.json()) as { veri: { koordinator: { durum: string } }[] })
      .veri;
    expect(kayitlar.map((k) => k.koordinator.durum)).toEqual(['bekliyor']);
  });

  test('TC-N03.50 [N] sunucu tarafı yetkilendirme: rol dışı doğrudan istekler 403, oturumsuz 401 ve veri değişmez (NFR-03)', async ({
    request,
    ogrenciBaglami,
    firmaBaglami,
    koordinatorBaglami,
    veri,
  }) => {
    const baglamlar: Record<Rol, APIRequestContext> = {
      ogrenci: await ogrenciBaglami(await veri.aktifProfilSec('ogrenci', 'ASC')),
      firma: await firmaBaglami(await veri.aktifProfilSec('firma', 'ASC')),
      koordinator: await koordinatorBaglami(await veri.aktifProfilSec('koordinator', 'ASC')),
    };
    const oncesi = await veri.tabloSayilari();
    const oncekiBasvuru = await veri.tek<{ n: number }>('SELECT count(*)::int AS n FROM basvuru');
    const oncekiPozisyon = await veri.tek<{ n: number }>('SELECT count(*)::int AS n FROM pozisyon');
    const oncekiYetkinlikKaydi = await veri.tek<{ n: number }>(
      'SELECT count(*)::int AS n FROM ogrenci_yetkinlik',
    );

    for (const uc of UCLAR) {
      // Oturumsuz: her korumalı uç önce kimlik ister (401), rol/biçim/varlık fark etmez.
      await expectTemizHata(await gonder(request, uc), {
        durum: 401,
        kod: 'KIMLIK_DOGRULANMADI',
      });
      // Rol dışı: oturum geçerli olsa da rol kümesi dışındaki roller 403 alır.
      for (const rol of ['ogrenci', 'firma', 'koordinator'] as const) {
        if (uc.izinli.includes(rol)) continue;
        const yanit = await gonder(baglamlar[rol], uc);
        await expectTemizHata(yanit, { durum: 403, kod: 'YETKISIZ' });
      }
    }

    // Hiçbir reddedilen istek yan etki bırakmaz.
    expect(await veri.tabloSayilari()).toEqual(oncesi);
    expect((await veri.tek<{ n: number }>('SELECT count(*)::int AS n FROM basvuru')).n).toBe(
      oncekiBasvuru.n,
    );
    expect((await veri.tek<{ n: number }>('SELECT count(*)::int AS n FROM pozisyon')).n).toBe(
      oncekiPozisyon.n,
    );
    expect(
      (await veri.tek<{ n: number }>('SELECT count(*)::int AS n FROM ogrenci_yetkinlik')).n,
    ).toBe(oncekiYetkinlikKaydi.n);
  });
});
