// Pozisyon uç noktaları uçtan uca: yönetim (FR-18, FR-19) ile arama ve detay (FR-25, FR-33).
//
// İzolasyon: yazma testleri kendi benzersiz başlıklı pozisyonunu açar ve işi bitince PASİFLEŞTİRİR;
// aktif arama sonuçlarında test verisi kalmaz. Okuma testleri beklenen kümeyi çalışma anında
// veri tabanından (salt-okunur SQL) hesaplar; böylece önceki testlerin yaptığı değişiklikler
// (ör. pasifleştirilen firma) sonucu bozmaz ve sabit seed sayısına bağlılık yoktur.
import type { APIRequestContext } from '@playwright/test';
import { ogrenciKaydet, pozisyonKapat, pozisyonOlustur } from '../destek/akis.js';
import { expectTemizHata } from '../destek/hata.js';
import { SEED_YETKINLIK_AD } from '../destek/seed-sabitleri.js';
import { expect, test } from '../destek/test.js';
import { yeniPozisyonBasligi } from '../destek/veri.js';

const API = '/api/v1';

interface Ozet {
  pozisyon_id: number;
  baslik: string;
  calisma_sekli: string;
  sehir: string | null;
  firma: { firma_id: number; ad: string };
  sektor: { sektor_id: number; ad: string };
  yetkinlikler: { yetkinlik_id: number; ad: string; onem: string }[];
}

interface Liste {
  veri: Ozet[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

// Aktif pozisyon tanımı (sözleşme 2.1): pozisyon aktif VE firma hesabı aktif.
const AKTIF_POZISYON = `FROM pozisyon p
  JOIN firma f ON f.firma_id = p.firma_id
  JOIN kullanici k ON k.kullanici_id = f.kullanici_id
 WHERE p.aktif_mi AND k.aktif_mi`;

async function listele(
  istek: APIRequestContext,
  params: Record<string, string | number>,
): Promise<Liste> {
  const yanit = await istek.get(`${API}/pozisyonlar`, { params: { limit: 100, ...params } });
  expect(yanit.status(), `GET /pozisyonlar ${JSON.stringify(params)}`).toBe(200);
  return (await yanit.json()) as Liste;
}

const kimlikler = (liste: Liste): number[] =>
  liste.veri.map((p) => p.pozisyon_id).sort((a, b) => a - b);

test.describe('Pozisyon yönetimi (FR-18, FR-19)', () => {
  test('TC-18.51 [P] pozisyon oluşturma, düzenleme ve pasifleştirme: aramada görünür, kapatınca beklemede başvurular reddedilir, başka firma dokunamaz (AC-15.1, 15.4, 15.5)', async ({
    request,
    girisYapanBaglam,
    firmaBaglami,
    veri,
  }) => {
    // Arrange: sektörü seçilmiş iki farklı aktif firma (sahip ve yabancı) + yeni öğrenci.
    const firmalar = await veri.sorgu<{ firma_id: number }>(
      `SELECT f.firma_id FROM firma f JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE k.aktif_mi AND f.sektor_id IS NOT NULL ORDER BY f.firma_id LIMIT 2`,
    );
    const [sahipId, yabanciId] = [firmalar[0]?.firma_id ?? 0, firmalar[1]?.firma_id ?? 0];
    expect(sahipId).toBeGreaterThan(0);
    expect(yabanciId).toBeGreaterThan(0);
    const sahip = await firmaBaglami(sahipId);
    const yabanci = await firmaBaglami(yabanciId);
    const { govde } = await ogrenciKaydet(request);
    const ogr = await girisYapanBaglam({ kullaniciAdi: govde.kullanici_adi, sifre: govde.sifre });
    const baslik = yeniPozisyonBasligi();

    // AC-15.1: başlık, tür, çalışma şekli ile kaydedilen pozisyon aktif olur ve aramada HEMEN görünür.
    const olustur = await sahip.post(`${API}/pozisyonlar`, {
      data: { baslik, pozisyon_turu: 'giris_seviyesi', calisma_sekli: 'uzaktan', aciklama: 'E2E' },
    });
    expect(olustur.status()).toBe(201);
    const pozisyon = (await olustur.json()) as {
      pozisyon_id: number;
      firma_id: number;
      aktif_mi: boolean;
    };
    expect(olustur.headers().location).toBe(`${API}/pozisyonlar/${String(pozisyon.pozisyon_id)}`);
    expect(pozisyon).toMatchObject({ firma_id: sahipId, aktif_mi: true });
    const yolu = `${API}/pozisyonlar/${String(pozisyon.pozisyon_id)}`;
    expect(kimlikler(await listele(sahip, { ara: baslik }))).toEqual([pozisyon.pozisyon_id]);

    // Firma kimliği oturumdan gelir; gövdede gönderilirse 422 (aktör alanı kabul edilmez).
    await expectTemizHata(
      await sahip.post(`${API}/pozisyonlar`, {
        data: {
          baslik: `${baslik} x`,
          pozisyon_turu: 'staj',
          calisma_sekli: 'yerinde',
          firma_id: yabanciId,
        },
      }),
      { durum: 422, kod: 'DOGRULAMA_HATASI', alan: { ad: 'firma_id', mesaj: 'kabul edilmez' } },
    );
    // Aynı firmada aynı başlık 409.
    await expectTemizHata(
      await sahip.post(`${API}/pozisyonlar`, {
        data: { baslik, pozisyon_turu: 'staj', calisma_sekli: 'yerinde' },
      }),
      { durum: 409, kod: 'BENZERSIZ_CAKISMA', alan: { ad: 'baslik' } },
    );
    // Düzenleme (PATCH): yalnızca verilen alan değişir.
    const guncelle = await sahip.patch(yolu, { data: { sehir: 'Ankara' } });
    expect(guncelle.status()).toBe(200);
    expect(await guncelle.json()).toMatchObject({
      baslik,
      sehir: 'Ankara',
      calisma_sekli: 'uzaktan',
    });

    // AC-15.5: başka firmanın pozisyonu düzenlenemez/kapatılamaz; yanıt OLMAYAN kimlikle birebir aynıdır.
    const olmayan = await expectTemizHata(
      await yabanci.patch(`${API}/pozisyonlar/2147483647`, { data: { sehir: 'X' } }),
      {
        durum: 404,
        kod: 'KAYIT_BULUNAMADI',
        mesajIcerir: 'Pozisyon bulunamadı',
      },
    );
    expect(
      await expectTemizHata(await yabanci.patch(yolu, { data: { sehir: 'Hacklendi' } }), {
        durum: 404,
        kod: 'KAYIT_BULUNAMADI',
      }),
    ).toEqual(olmayan);
    await expectTemizHata(await yabanci.delete(yolu), { durum: 404, kod: 'KAYIT_BULUNAMADI' });
    const sehirSonra = await veri.tek<{ sehir: string; aktif_mi: boolean }>(
      'SELECT sehir, aktif_mi FROM pozisyon WHERE pozisyon_id = $1',
      [pozisyon.pozisyon_id],
    );
    expect(sehirSonra).toEqual({ sehir: 'Ankara', aktif_mi: true });

    // AC-15.4: öğrenci başvurur; pasifleştirme tek işlemde başvuruyu 'Pozisyon kapatıldı' ile reddeder.
    const basvuru = await ogr.post(`${API}/basvurular`, {
      data: { pozisyon_id: pozisyon.pozisyon_id },
    });
    expect(basvuru.status()).toBe(201);
    const basvuruId = ((await basvuru.json()) as { basvuru_id: number }).basvuru_id;

    const kapat = await sahip.delete(yolu);
    expect(kapat.status()).toBe(200);
    const kapatGovde = (await kapat.json()) as {
      pozisyon: { aktif_mi: boolean };
      etkilenen: { basvuru_reddedilen: number };
    };
    expect(kapatGovde.pozisyon.aktif_mi).toBe(false);
    expect(kapatGovde.etkilenen.basvuru_reddedilen).toBe(1);
    expect(await veri.basvuruDurumu(basvuruId)).toEqual({
      durum: 'ret',
      karar_aciklama: 'Pozisyon kapatıldı',
    });

    // Pasif pozisyon aramada ve detayda görünmez; düzenlenemez (409); tekrar kapatma zararsızdır (0 etkilenen).
    expect((await listele(sahip, { ara: baslik })).sayfalama.toplam).toBe(0);
    expect((await sahip.get(yolu)).status()).toBe(404);
    await expectTemizHata(await sahip.patch(yolu, { data: { sehir: 'Izmir' } }), {
      durum: 409,
      kod: 'DURUM_CAKISMASI',
    });
    const tekrar = await sahip.delete(yolu);
    expect(tekrar.status()).toBe(200);
    expect(
      ((await tekrar.json()) as { etkilenen: { basvuru_reddedilen: number } }).etkilenen,
    ).toEqual({
      basvuru_reddedilen: 0,
    });
  });

  test('TC-19.50 [P] pozisyon yetkinlik beklentisi: ekle, detayda gör, aynı yetkinlik ikinci kez 409, güncelle, sil (AC-15.2, 15.3)', async ({
    firmaBaglami,
    koordinator,
    veri,
  }) => {
    const firma = await veri.tek<{ firma_id: number }>(
      `SELECT f.firma_id FROM firma f JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE k.aktif_mi AND f.sektor_id IS NOT NULL ORDER BY f.firma_id LIMIT 1`,
    );
    const firmaIstegi = await firmaBaglami(firma.firma_id);
    const yetkinlikler = (await (
      await koordinator.get(`${API}/yetkinlikler`, {
        params: { ara: SEED_YETKINLIK_AD, limit: 100 },
      })
    ).json()) as {
      veri: { yetkinlik_id: number; ad: string }[];
    };
    const python = yetkinlikler.veri.find((y) => y.ad === SEED_YETKINLIK_AD);
    expect(python, 'seed yetkinliği bulunmalı').toBeDefined();
    const pozisyon = await pozisyonOlustur(firmaIstegi, yeniPozisyonBasligi());
    const ekle = `${API}/pozisyonlar/${String(pozisyon.pozisyon_id)}/yetkinlikler`;
    const yetkinlikId = python?.yetkinlik_id ?? 0;

    try {
      // AC-15.2: 'Python – en az Orta – koordinatör onaylı – zorunlu' beklentisi eklenir.
      const yanit = await firmaIstegi.post(ekle, {
        data: {
          yetkinlik_id: yetkinlikId,
          min_seviye_id: 2,
          min_onay_duzeyi_id: 2,
          onem: 'zorunlu',
        },
      });
      expect(yanit.status()).toBe(201);
      expect(yanit.headers().location).toBe(`${ekle}/${String(yetkinlikId)}`);
      expect(await yanit.json()).toMatchObject({
        yetkinlik: SEED_YETKINLIK_AD,
        min_seviye: 'Orta',
        min_onay_duzeyi: 'Koordinatör onaylı',
        onem: 'zorunlu',
      });

      // ... ve pozisyon detayında görünür.
      const detay = (await (
        await firmaIstegi.get(`${API}/pozisyonlar/${String(pozisyon.pozisyon_id)}`)
      ).json()) as {
        beklentiler: { yetkinlik_id: number; min_seviye: string; onem: string }[];
      };
      expect(detay.beklentiler).toHaveLength(1);
      expect(detay.beklentiler[0]).toMatchObject({
        yetkinlik_id: yetkinlikId,
        min_seviye: 'Orta',
        onem: 'zorunlu',
      });

      // AC-15.3: aynı yetkinlik ikinci kez eklenemez (409); var olmayan yetkinlik 422.
      await expectTemizHata(
        await firmaIstegi.post(ekle, { data: { yetkinlik_id: yetkinlikId, min_seviye_id: 1 } }),
        { durum: 409, kod: 'BENZERSIZ_CAKISMA', alan: { ad: 'yetkinlik_id' } },
      );
      await expectTemizHata(
        await firmaIstegi.post(ekle, { data: { yetkinlik_id: 32767, min_seviye_id: 1 } }),
        { durum: 422, kod: 'DOGRULAMA_HATASI', alan: { ad: 'yetkinlik_id' } },
      );

      // Güncelleme: seviye İleri'ye çıkar; yetkinlik değişmez.
      const guncelle = await firmaIstegi.patch(`${ekle}/${String(yetkinlikId)}`, {
        data: { min_seviye_id: 3 },
      });
      expect(guncelle.status()).toBe(200);
      expect(await guncelle.json()).toMatchObject({ min_seviye: 'İleri' });

      // Silme: 204; ikinci silme 404 (beklenti artık yok).
      expect((await firmaIstegi.delete(`${ekle}/${String(yetkinlikId)}`)).status()).toBe(204);
      await expectTemizHata(await firmaIstegi.delete(`${ekle}/${String(yetkinlikId)}`), {
        durum: 404,
        kod: 'KAYIT_BULUNAMADI',
      });
    } finally {
      // Temizlik: test pozisyonu aktif aramalarda kalmasın.
      await pozisyonKapat(firmaIstegi, pozisyon.pozisyon_id);
    }
  });
});

test.describe('Pozisyon arama ve detay (FR-25, FR-33)', () => {
  test('TC-25.50 [P] pozisyon arama ve filtreleme: sektör, yetkinlik+seviye, firma+çalışma şekli+şehir (AND) ve boş sonuç (AC-21.1–21.4)', async ({
    koordinator,
    veri,
  }) => {
    // AC-21.1: sektör filtresi yalnızca o sektörün AKTİF pozisyonlarını döner (kümeler DB ile birebir eşit).
    const sektor = await veri.tek<{ sektor_id: number }>(
      `SELECT f.sektor_id ${AKTIF_POZISYON} AND f.sektor_id IS NOT NULL
        GROUP BY f.sektor_id ORDER BY count(*) DESC, f.sektor_id LIMIT 1`,
    );
    const beklenenSektor = (
      await veri.sorgu<{ pozisyon_id: number }>(
        `SELECT p.pozisyon_id ${AKTIF_POZISYON} AND f.sektor_id = $1`,
        [sektor.sektor_id],
      )
    )
      .map((s) => s.pozisyon_id)
      .sort((a, b) => a - b);
    const sektorSonuc = await listele(koordinator, { sektor_id: sektor.sektor_id });
    expect(kimlikler(sektorSonuc)).toEqual(beklenenSektor);
    expect(new Set(sektorSonuc.veri.map((p) => p.sektor.sektor_id))).toEqual(
      new Set([sektor.sektor_id]),
    );
    expect(sektorSonuc.sayfalama.toplam).toBe(beklenenSektor.length);

    // AC-21.2: Python + Orta → Python'u EN FAZLA Orta bekleyenler (İleri bekleyen gelmez); İleri seçilince küme genişler.
    const python = await veri.tek<{ yetkinlik_id: number }>(
      'SELECT yetkinlik_id FROM yetkinlik WHERE ad = $1',
      [SEED_YETKINLIK_AD],
    );
    const seviyeKumesi = async (seviye: number): Promise<number[]> =>
      (
        await veri.sorgu<{ pozisyon_id: number }>(
          `SELECT p.pozisyon_id ${AKTIF_POZISYON}
             AND EXISTS (SELECT 1 FROM pozisyon_yetkinlik py WHERE py.pozisyon_id = p.pozisyon_id
                          AND py.yetkinlik_id = $1 AND py.min_seviye_id <= $2)`,
          [python.yetkinlik_id, seviye],
        )
      )
        .map((s) => s.pozisyon_id)
        .sort((a, b) => a - b);
    const orta = await listele(koordinator, { yetkinlik_id: python.yetkinlik_id, seviye_id: 2 });
    expect(kimlikler(orta)).toEqual(await seviyeKumesi(2));
    for (const p of orta.veri) {
      expect(
        p.yetkinlikler.map((y) => y.yetkinlik_id),
        `pozisyon ${String(p.pozisyon_id)}`,
      ).toContain(python.yetkinlik_id);
    }
    const ileri = await listele(koordinator, { yetkinlik_id: python.yetkinlik_id, seviye_id: 3 });
    expect(kimlikler(ileri)).toEqual(await seviyeKumesi(3));
    expect(ileri.sayfalama.toplam).toBeGreaterThanOrEqual(orta.sayfalama.toplam);
    // Seviye filtresi yetkinliksiz anlamsızdır: 422.
    await expectTemizHata(
      await koordinator.get(`${API}/pozisyonlar`, { params: { seviye_id: 2 } }),
      {
        durum: 422,
        kod: 'DOGRULAMA_HATASI',
        alan: { ad: 'seviye_id' },
      },
    );

    // AC-21.3: firma + çalışma şekli + şehir birlikte (AND): her sonuç üç koşulu da sağlar, örnek pozisyon içindedir.
    const ornek = await veri.tek<{
      pozisyon_id: number;
      firma_id: number;
      calisma_sekli: string;
      sehir: string;
    }>(
      `SELECT p.pozisyon_id, p.firma_id, p.calisma_sekli, p.sehir ${AKTIF_POZISYON} AND p.sehir IS NOT NULL
        ORDER BY p.pozisyon_id LIMIT 1`,
    );
    const ucluSonuc = await listele(koordinator, {
      firma_id: ornek.firma_id,
      calisma_sekli: ornek.calisma_sekli,
      sehir: ornek.sehir,
    });
    expect(kimlikler(ucluSonuc)).toContain(ornek.pozisyon_id);
    for (const p of ucluSonuc.veri) {
      expect(p).toMatchObject({ calisma_sekli: ornek.calisma_sekli, sehir: ornek.sehir });
      expect(p.firma.firma_id).toBe(ornek.firma_id);
    }

    // AC-21.4: eşleşme yoksa hata değil boş liste ('Sonuç bulunamadı' mesajını istemci üretir).
    const bosParametreler: Record<string, string | number>[] = [
      { firma_id: 2147483647 },
      { sektor_id: sektor.sektor_id, sehir: 'Atlantis' },
    ];
    for (const params of bosParametreler) {
      const bos = await listele(koordinator, params);
      expect(bos.veri).toEqual([]);
      expect(bos.sayfalama.toplam).toBe(0);
    }
  });

  test('TC-33.50 [P] pozisyon detayı: aktif pozisyonda açıklama, firma, sektör ve beklentiler; pasif pozisyon/firma 404 ve aramada yok (AC-30.1, 30.2)', async ({
    koordinator,
    veri,
  }) => {
    // AC-30.1: aktif pozisyon detayı.
    const aktif = await veri.tek<{ pozisyon_id: number }>(
      `SELECT p.pozisyon_id ${AKTIF_POZISYON}
          AND p.aciklama IS NOT NULL AND EXISTS (SELECT 1 FROM pozisyon_yetkinlik py WHERE py.pozisyon_id = p.pozisyon_id)
        ORDER BY p.pozisyon_id LIMIT 1`,
    );
    const yanit = await koordinator.get(`${API}/pozisyonlar/${String(aktif.pozisyon_id)}`);
    expect(yanit.status()).toBe(200);
    const detay = (await yanit.json()) as {
      pozisyon_id: number;
      aciklama: string;
      pozisyon_turu: string;
      calisma_sekli: string;
      firma: { firma_id: number; ad: string; web_sitesi: string | null; aciklama: string | null };
      sektor: { sektor_id: number; ad: string };
      beklentiler: { yetkinlik_id: number; min_seviye: string; onem: string }[];
    };
    const db = await veri.tek<{
      aciklama: string;
      firma_ad: string;
      sektor_ad: string;
      beklenti: number;
    }>(
      `SELECT p.aciklama, f.ad AS firma_ad, s.ad AS sektor_ad,
              (SELECT count(*)::int FROM pozisyon_yetkinlik py WHERE py.pozisyon_id = p.pozisyon_id) AS beklenti
         FROM pozisyon p JOIN firma f ON f.firma_id = p.firma_id JOIN sektor s ON s.sektor_id = f.sektor_id
        WHERE p.pozisyon_id = $1`,
      [aktif.pozisyon_id],
    );
    expect(detay.aciklama).toBe(db.aciklama);
    expect(detay.firma.ad).toBe(db.firma_ad);
    expect(detay.sektor.ad).toBe(db.sektor_ad);
    expect(detay.beklentiler).toHaveLength(db.beklenti);
    expect(detay.beklentiler.length).toBeGreaterThan(0);
    for (const b of detay.beklentiler) expect(['zorunlu', 'tercih']).toContain(b.onem);
    // 'zorunlu' beklentiler 'tercih'ten önce gelir (sözleşme 3.4).
    const sira = detay.beklentiler.map((b) => b.onem);
    expect(sira).toEqual([...sira].sort((x, y) => (x === y ? 0 : x === 'zorunlu' ? -1 : 1)));

    // AC-30.2: pasif pozisyon VEYA pasif firmanın pozisyonu: detay 404, aramada yok.
    const pasifler = await veri.sorgu<{ pozisyon_id: number; baslik: string; firma_id: number }>(
      `SELECT p.pozisyon_id, p.baslik, p.firma_id
         FROM pozisyon p JOIN firma f ON f.firma_id = p.firma_id JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE NOT p.aktif_mi OR NOT k.aktif_mi ORDER BY p.pozisyon_id LIMIT 5`,
    );
    expect(pasifler.length, 'seed pasif pozisyon/firma içermeli').toBeGreaterThan(0);
    for (const pasif of pasifler) {
      await expectTemizHata(
        await koordinator.get(`${API}/pozisyonlar/${String(pasif.pozisyon_id)}`),
        {
          durum: 404,
          kod: 'KAYIT_BULUNAMADI',
          mesajIcerir: 'Pozisyon bulunamadı',
        },
      );
      const arama = await listele(koordinator, { firma_id: pasif.firma_id, limit: 100 });
      expect(
        kimlikler(arama),
        `pasif pozisyon ${String(pasif.pozisyon_id)} aramada görünmemeli`,
      ).not.toContain(pasif.pozisyon_id);
    }
  });
});
