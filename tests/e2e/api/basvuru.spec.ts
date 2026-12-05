// Başvuru uç noktaları uçtan uca: oluşturma/geri çekme (FR-20) ve öğrencinin başvuru listesi (FR-31).
//
// İzolasyon: yazma testi KENDİ öğrencisini kaydeder; oluşturduğu her başvuru test sonunda
// beklemede DEĞİL (geri çekilmiş veya reddedilmiş) bırakılır. Böylece staj kabul testleri
// (staj.spec.ts) "en yeni beklemede başvuru" seçerken bu testin verisini tüketmez.
// Liste testi seed verisini yalnızca OKUR ve beklenen değerleri çalışma anında DB'den hesaplar.
import { ogrenciKaydet } from '../destek/akis.js';
import { expectTemizHata } from '../destek/hata.js';
import { expect, test } from '../destek/test.js';

const API = '/api/v1';

interface BasvuruDto {
  basvuru_id: number;
  durum: string;
  basvuru_tarihi: string;
  karar_tarihi: string | null;
  karar_aciklama: string | null;
  ogrenci: { ogrenci_id: number };
  pozisyon: { pozisyon_id: number; baslik: string };
  firma: { firma_id: number; ad: string };
  staj: { staj_id: number; durum: string } | null;
}

interface BasvuruListesi {
  veri: BasvuruDto[];
  sayfalama: { toplam: number };
}

test.describe('Başvuru oluşturma ve geri çekme (FR-20)', () => {
  test('TC-20.51 [P] başvuru oluşturma ve geri çekme: beklemede oluşur, etkin başvuru varken tekrar ve pasif pozisyona başvuru reddedilir, karar verilmiş başvuru geri çekilemez (AC-16.1–16.4)', async ({
    request,
    girisYapanBaglam,
    firmaBaglami,
    veri,
  }) => {
    // Arrange: yeni öğrenci; iki farklı aktif pozisyon (aktif firma) ve bir pasif pozisyon.
    const { govde } = await ogrenciKaydet(request);
    const ogr = await girisYapanBaglam({ kullaniciAdi: govde.kullanici_adi, sifre: govde.sifre });
    const aktifler = await veri.sorgu<{ pozisyon_id: number; firma_id: number }>(
      `SELECT p.pozisyon_id, p.firma_id
         FROM pozisyon p JOIN firma f ON f.firma_id = p.firma_id JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE p.aktif_mi AND k.aktif_mi ORDER BY p.pozisyon_id LIMIT 2`,
    );
    const [birinci, ikinci] = [aktifler[0], aktifler[1]];
    expect(birinci).toBeDefined();
    expect(ikinci).toBeDefined();
    if (birinci === undefined || ikinci === undefined) return;
    const pasif = await veri.tek<{ pozisyon_id: number }>(
      'SELECT pozisyon_id FROM pozisyon WHERE NOT aktif_mi ORDER BY pozisyon_id LIMIT 1',
    );

    // AC-16.1: aktif pozisyona başvuru 'beklemede' oluşur; ogrenci_id oturumdan gelir.
    const olustur = await ogr.post(`${API}/basvurular`, {
      data: { pozisyon_id: birinci.pozisyon_id },
    });
    expect(olustur.status()).toBe(201);
    const basvuru = (await olustur.json()) as BasvuruDto;
    expect(olustur.headers().location).toBe(`${API}/basvurular/${String(basvuru.basvuru_id)}`);
    expect(basvuru).toMatchObject({ durum: 'beklemede', karar_tarihi: null, staj: null });
    expect(basvuru.pozisyon.pozisyon_id).toBe(birinci.pozisyon_id);

    // Aktör alanı gövdede kabul edilmez (başka öğrenci adına başvuru engeli).
    await expectTemizHata(
      await ogr.post(`${API}/basvurular`, {
        data: { pozisyon_id: ikinci.pozisyon_id, ogrenci_id: 1 },
      }),
      { durum: 422, kod: 'DOGRULAMA_HATASI', alan: { ad: 'ogrenci_id', mesaj: 'kabul edilmez' } },
    );
    // AC-16.2: etkin başvuru varken aynı pozisyona tekrar başvuru reddedilir.
    await expectTemizHata(
      await ogr.post(`${API}/basvurular`, { data: { pozisyon_id: birinci.pozisyon_id } }),
      {
        durum: 409,
        kod: 'BENZERSIZ_CAKISMA',
        alan: { ad: 'pozisyon_id', mesaj: 'etkin bir başvurunuz var' },
      },
    );
    // AC-16.3: pasif pozisyona başvuru reddedilir.
    await expectTemizHata(
      await ogr.post(`${API}/basvurular`, { data: { pozisyon_id: pasif.pozisyon_id } }),
      {
        durum: 422,
        kod: 'IS_KURALI_IHLALI',
        alan: { ad: 'pozisyon_id' },
      },
    );

    // AC-16.4: beklemede başvuru geri çekilir (karar tarihi dolmaz); ikinci geri çekme 409.
    const geriCek = await ogr.post(`${API}/basvurular/${String(basvuru.basvuru_id)}/geri-cek`);
    expect(geriCek.status()).toBe(200);
    expect(await geriCek.json()).toMatchObject({ durum: 'geri_cekildi', karar_tarihi: null });
    await expectTemizHata(
      await ogr.post(`${API}/basvurular/${String(basvuru.basvuru_id)}/geri-cek`),
      {
        durum: 409,
        kod: 'DURUM_CAKISMASI',
      },
    );

    // İK-19: geri çekildikten sonra aynı pozisyona yeniden başvurulabilir (eski kayıt geçmiş olarak kalır).
    const yeniden = await ogr.post(`${API}/basvurular`, {
      data: { pozisyon_id: birinci.pozisyon_id },
    });
    expect(yeniden.status()).toBe(201);
    const yenidenId = ((await yeniden.json()) as BasvuruDto).basvuru_id;
    expect(yenidenId).not.toBe(basvuru.basvuru_id);
    expect((await ogr.post(`${API}/basvurular/${String(yenidenId)}/geri-cek`)).status()).toBe(200);

    // AC-16.4 (devamı): firma karar verdiyse (ret) başvuru artık geri çekilemez.
    const ikinciBasvuru = (await (
      await ogr.post(`${API}/basvurular`, { data: { pozisyon_id: ikinci.pozisyon_id } })
    ).json()) as BasvuruDto;
    const firma = await firmaBaglami(ikinci.firma_id);
    const ret = await firma.post(`${API}/basvurular/${String(ikinciBasvuru.basvuru_id)}/reddet`, {
      data: { karar_aciklama: 'E2E: gerekçeli ret' },
    });
    expect(ret.status()).toBe(200);
    await expectTemizHata(
      await ogr.post(`${API}/basvurular/${String(ikinciBasvuru.basvuru_id)}/geri-cek`),
      {
        durum: 409,
        kod: 'DURUM_CAKISMASI',
      },
    );
    // Reddedilmiş başvuruda öğrenci firmanın gerekçesini görür (FR-31).
    expect(await veri.basvuruDurumu(ikinciBasvuru.basvuru_id)).toEqual({
      durum: 'ret',
      karar_aciklama: 'E2E: gerekçeli ret',
    });
  });
});

test.describe('Öğrencinin başvuruları (FR-31)', () => {
  test('TC-31.50 [P] öğrenci başvurularım listesi: pozisyon, firma, tarih, durum; ret gerekçesi; kabulde staj durumu; başkasının başvurusu görünmez (AC-28.1–28.3)', async ({
    ogrenciBaglami,
    veri,
  }) => {
    // Arrange: seed'den aktif öğrenciler seçilir: biri reddedilmiş (gerekçeli), biri kabul edilmiş + stajlı başvuruya sahip.
    const retOrnegi = await veri.tek<{
      ogrenci_id: number;
      basvuru_id: number;
      karar_aciklama: string;
    }>(
      `SELECT b.ogrenci_id, b.basvuru_id, b.karar_aciklama
         FROM basvuru b JOIN ogrenci o ON o.ogrenci_id = b.ogrenci_id JOIN kullanici k ON k.kullanici_id = o.kullanici_id
        WHERE b.durum = 'ret' AND b.karar_aciklama IS NOT NULL AND k.aktif_mi
        ORDER BY b.basvuru_id LIMIT 1`,
    );
    const kabulOrnegi = await veri.tek<{
      ogrenci_id: number;
      basvuru_id: number;
      staj_id: number;
      staj_durum: string;
    }>(
      // b.ogrenci_id <> $1: IDOR denetimi için kabul örneği, ret örneğinden FARKLI öğrenciye ait olmalı.
      `SELECT b.ogrenci_id, b.basvuru_id, s.staj_id, s.durum AS staj_durum
         FROM basvuru b JOIN staj s ON s.basvuru_id = b.basvuru_id
         JOIN ogrenci o ON o.ogrenci_id = b.ogrenci_id JOIN kullanici k ON k.kullanici_id = o.kullanici_id
        WHERE b.durum IN ('kabul', 'kapandi') AND k.aktif_mi AND b.ogrenci_id <> $1
        ORDER BY b.basvuru_id LIMIT 1`,
      [retOrnegi.ogrenci_id],
    );

    // AC-28.1 + AC-28.2: reddedilmiş başvurusu olan öğrencinin listesi.
    const retOgrenci = await ogrenciBaglami(retOrnegi.ogrenci_id);
    const retYanit = await retOgrenci.get(`${API}/basvurular`, { params: { limit: 100 } });
    expect(retYanit.status()).toBe(200);
    const liste = (await retYanit.json()) as BasvuruListesi;
    const dbSayi = await veri.tek<{ n: number }>(
      'SELECT count(*)::int AS n FROM basvuru WHERE ogrenci_id = $1',
      [retOrnegi.ogrenci_id],
    );
    expect(liste.sayfalama.toplam).toBe(dbSayi.n);
    expect(liste.veri.length).toBeGreaterThan(0);
    // Yalnızca KENDİ başvuruları, en yeni önce.
    expect(new Set(liste.veri.map((b) => b.ogrenci.ogrenci_id))).toEqual(
      new Set([retOrnegi.ogrenci_id]),
    );
    const kimlikler = liste.veri.map((b) => b.basvuru_id);
    expect(kimlikler).toEqual([...kimlikler].sort((a, b) => b - a));
    // Her başvuruda pozisyon, firma, tarih ve durum bilgisi vardır.
    for (const b of liste.veri) {
      expect(b.pozisyon.baslik.length).toBeGreaterThan(0);
      expect(b.firma.ad.length).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(b.basvuru_tarihi))).toBe(false);
      expect(['beklemede', 'kabul', 'ret', 'geri_cekildi', 'kapandi']).toContain(b.durum);
    }
    // AC-28.2: reddedilmiş başvuruda firma açıklaması görünür.
    const ret = liste.veri.find((b) => b.basvuru_id === retOrnegi.basvuru_id);
    expect(ret).toMatchObject({ durum: 'ret', karar_aciklama: retOrnegi.karar_aciklama });

    // AC-28.3: kabul edilmiş başvuruda staj durumu görünür.
    const kabulOgrenci = await ogrenciBaglami(kabulOrnegi.ogrenci_id);
    const kabulListe = (await (
      await kabulOgrenci.get(`${API}/basvurular`, { params: { limit: 100 } })
    ).json()) as BasvuruListesi;
    const kabul = kabulListe.veri.find((b) => b.basvuru_id === kabulOrnegi.basvuru_id);
    expect(kabul?.staj).toEqual({ staj_id: kabulOrnegi.staj_id, durum: kabulOrnegi.staj_durum });

    // IDOR: başka öğrencinin kimliğiyle filtre kapsamla kesişir → boş liste (hata veya sızıntı yok).
    // Ön koşul: iki örnek FARKLI öğrenciye ait olmalı; yoksa aşağıdaki IDOR denetimi anlamsızlaşır.
    expect(kabulOrnegi.ogrenci_id).not.toBe(retOrnegi.ogrenci_id);
    const baskasi = await retOgrenci.get(`${API}/basvurular`, {
      params: { ogrenci_id: kabulOrnegi.ogrenci_id },
    });
    expect(baskasi.status()).toBe(200);
    const govde = (await baskasi.json()) as BasvuruListesi;
    expect(govde.veri).toEqual([]);
    expect(govde.sayfalama.toplam).toBe(0);
    // Tekil getirmede başkasının başvurusu 404 (varlık sızdırılmaz).
    await expectTemizHata(
      await retOgrenci.get(`${API}/basvurular/${String(kabulOrnegi.basvuru_id)}`),
      {
        durum: 404,
        kod: 'KAYIT_BULUNAMADI',
        mesajIcerir: 'Başvuru bulunamadı',
      },
    );
  });
});
