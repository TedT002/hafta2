// Öğrenci yetkinlik kayıtları: onaya gönderme (FR-09) ve koordinatör toplu onayı (FR-12), uçtan uca.
//
// İzolasyon: her test KENDİ öğrencisini kaydeder (POST /ogrenciler), o öğrenci olarak kayıt ekler ve
// atandığı koordinatör olarak karar verir. Seed öğrencilerinin kayıtları hiç değişmez; testler
// sıraya veya birbirinin bıraktığı duruma bağlı değildir.
import {
  ogrenciKaydet,
  yetkinlikEkle,
  yetkinlikKimlikleri,
  type YetkinlikKaydi,
} from '../destek/akis.js';
import { expect, test } from '../destek/test.js';

const API = '/api/v1';

interface Liste {
  veri: YetkinlikKaydi[];
}

test.describe('Onaya gönderme (FR-09)', () => {
  test('TC-09.50 [P] öğrenci yetkinlik kayıtlarını onaya gönderir: yalnız beyan kayıtlar bekliyor olur, karar verilmişler değişmez, kayıt yoksa bilgi döner (AC-07.1–07.4)', async ({
    request,
    girisYapanBaglam,
    koordinatorBaglami,
  }) => {
    // Arrange: yeni öğrenci + atandığı koordinatör.
    const { govde, ogrenci } = await ogrenciKaydet(request);
    const koordinator = await koordinatorBaglami(ogrenci.koordinator.koordinator_id);
    const ogr = await girisYapanBaglam({ kullaniciAdi: govde.kullanici_adi, sifre: govde.sifre });
    const yetkinlikler = await yetkinlikKimlikleri(koordinator, 5);
    const ogrenciYolu = `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/yetkinlikler`;

    // İlk tur: A ve B eklenir, gönderilir; koordinatör A'yı onaylar, B'yi gerekçeyle reddeder.
    const a = await yetkinlikEkle(ogr, ogrenci.ogrenci_id, yetkinlikler[0] ?? 0);
    const b = await yetkinlikEkle(ogr, ogrenci.ogrenci_id, yetkinlikler[1] ?? 0);
    const ilkGonderim = await ogr.post(`${ogrenciYolu}/onaya-gonder`);
    expect(ilkGonderim.status()).toBe(200);
    expect(await ilkGonderim.json()).toEqual({ gonderilen_sayisi: 2 });
    const onay = await koordinator.post(
      `${API}/ogrenci-yetkinlikleri/${String(a.ogrenci_yetkinlik_id)}/onayla`,
    );
    expect(onay.status()).toBe(200);
    const ret = await koordinator.post(
      `${API}/ogrenci-yetkinlikleri/${String(b.ogrenci_yetkinlik_id)}/reddet`,
      {
        data: { aciklama: 'Kanıt yetersiz' },
      },
    );
    expect(ret.status()).toBe(200);

    // İkinci tur: C, D, E beyan olarak eklenir.
    const yeniler = [
      await yetkinlikEkle(ogr, ogrenci.ogrenci_id, yetkinlikler[2] ?? 0),
      await yetkinlikEkle(ogr, ogrenci.ogrenci_id, yetkinlikler[3] ?? 0),
      await yetkinlikEkle(ogr, ogrenci.ogrenci_id, yetkinlikler[4] ?? 0),
    ];

    // AC-07.1: beyan durumundaki 3 kayıt 'Onaya gönder' ile bekliyor olur.
    const gonderim = await ogr.post(`${ogrenciYolu}/onaya-gonder`);
    expect(gonderim.status()).toBe(200);
    expect(await gonderim.json()).toEqual({ gonderilen_sayisi: 3 });

    // AC-07.2: onaylı ve reddedilmiş kayıtlar DEĞİŞMEZ; yeni üçü bekliyor olur.
    const liste = (await (await ogr.get(ogrenciYolu, { params: { limit: 100 } })).json()) as Liste;
    const durum = new Map(liste.veri.map((k) => [k.ogrenci_yetkinlik_id, k.koordinator.durum]));
    expect(durum.get(a.ogrenci_yetkinlik_id)).toBe('onaylandi');
    expect(durum.get(b.ogrenci_yetkinlik_id)).toBe('reddedildi');
    for (const yeni of yeniler) expect(durum.get(yeni.ogrenci_yetkinlik_id)).toBe('bekliyor');

    // AC-07.4: koordinatör bekleyen onaylar listesinde yalnızca bu üç kaydı görür.
    const bekleyen = await koordinator.get(
      `${API}/koordinatorler/${String(ogrenci.koordinator.koordinator_id)}/bekleyen-onaylar`,
      { params: { ogrenci_id: ogrenci.ogrenci_id, limit: 100 } },
    );
    expect(bekleyen.status()).toBe(200);
    const bekleyenKimlikleri = ((await bekleyen.json()) as Liste).veri.map(
      (k) => k.ogrenci_yetkinlik_id,
    );
    expect(bekleyenKimlikleri.sort((x, y) => x - y)).toEqual(
      yeniler.map((k) => k.ogrenci_yetkinlik_id).sort((x, y) => x - y),
    );

    // AC-07.3: gönderilecek yeni kayıt kalmadı: hata değil, bilgi (200) döner; idempotenttir.
    const tekrar = await ogr.post(`${ogrenciYolu}/onaya-gonder`);
    expect(tekrar.status()).toBe(200);
    expect(await tekrar.json()).toEqual({
      gonderilen_sayisi: 0,
      bilgi: { kod: 'GONDERILECEK_KAYIT_YOK', mesaj: 'Onaya gönderilecek yeni kayıt yok' },
    });
  });
});

test.describe('Koordinatör toplu onayı (FR-12)', () => {
  test('TC-12.50 [P] koordinatör "Tümünü onayla" ile bekleyen tüm kayıtları tek işlemde onaylar; kayıt kalmayınca bilgi döner (AC-09.3)', async ({
    request,
    girisYapanBaglam,
    koordinatorBaglami,
  }) => {
    // Arrange: öğrencinin 5 kaydı onaya gönderilmiş (bekliyor).
    const { govde, ogrenci } = await ogrenciKaydet(request);
    const koordinator = await koordinatorBaglami(ogrenci.koordinator.koordinator_id);
    const ogr = await girisYapanBaglam({ kullaniciAdi: govde.kullanici_adi, sifre: govde.sifre });
    const ogrenciYolu = `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/yetkinlikler`;
    for (const yetkinlikId of await yetkinlikKimlikleri(koordinator, 5)) {
      await yetkinlikEkle(ogr, ogrenci.ogrenci_id, yetkinlikId);
    }
    expect((await ogr.post(`${ogrenciYolu}/onaya-gonder`)).status()).toBe(200);

    // Act: toplu onay.
    const yanit = await koordinator.post(`${ogrenciYolu}/tumunu-onayla`);

    // Assert: 5 kayıt onaylandı; hepsi 'onaylandi' ve AYNI karar tarihine sahip (tek işlem, tek zaman damgası).
    expect(yanit.status()).toBe(200);
    expect(await yanit.json()).toEqual({ onaylanan_sayisi: 5 });
    const liste = (await (
      await koordinator.get(ogrenciYolu, { params: { limit: 100 } })
    ).json()) as Liste;
    expect(liste.veri).toHaveLength(5);
    expect(liste.veri.map((k) => k.koordinator.durum)).toEqual(Array(5).fill('onaylandi'));
    const tarihler = new Set(liste.veri.map((k) => k.koordinator.karar_tarihi));
    expect(tarihler.size, 'toplu kararın karar tarihi ortaktır').toBe(1);
    // Seviye karar işleminde değişmez (İK-10): tüm kayıtlar eklenen seviyede (Başlangıç) durur.
    expect(new Set(liste.veri.map((k) => k.seviye.seviye_id))).toEqual(new Set([1]));

    // Bekleyen kayıt kalmadı: ikinci çağrı hata değil bilgidir.
    const tekrar = await koordinator.post(`${ogrenciYolu}/tumunu-onayla`);
    expect(tekrar.status()).toBe(200);
    expect(await tekrar.json()).toEqual({
      onaylanan_sayisi: 0,
      bilgi: { kod: 'ONAYLANACAK_KAYIT_YOK', mesaj: 'Onaylanacak bekleyen kayıt yok' },
    });
  });
});
