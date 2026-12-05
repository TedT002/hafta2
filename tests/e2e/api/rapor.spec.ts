// Koordinatör öğrenci filtresi (FR-26), en çok talep edilen yetkinlikler raporu (FR-27) ve
// öğrenci-sektör karşılaştırması (FR-30), uçtan uca.
//
// Strateji: seed sayılarına (ör. "Git %70") BAĞLANMAYIZ; önceki testler firma/pozisyon pasifleştirmiş
// olabilir. Bunun yerine (1) test kendi izole verisini üretir (kendi öğrencisi, kendi benzersiz
// yetkinliği ve pozisyonları) ya da (2) beklenen sonucu çalışma anında salt-okunur SQL ile, belgedeki
// kuralla (aktif pozisyon, %30 eşiği) hesaplar ve API yanıtıyla birebir karşılaştırır.
import type { APIRequestContext } from '@playwright/test';
import {
  beklentiEkle,
  ogrenciKaydet,
  pozisyonKapat,
  pozisyonOlustur,
  yetkinlikEkle,
  yetkinlikKimlikleri,
  type OgrenciKaydi,
} from '../destek/akis.js';
import { expectTemizHata } from '../destek/hata.js';
import { SEED_SEKTOR_AD } from '../destek/seed-sabitleri.js';
import { expect, test } from '../destek/test.js';
import { yeniPozisyonBasligi, yeniYetkinlikAdi } from '../destek/veri.js';

const API = '/api/v1';

test.describe('Koordinatör öğrenci filtreleme (FR-26)', () => {
  test('TC-26.50 [P] koordinatör öğrenci filtreleme: yetkinlik + en az seviye + en az onay düzeyi; yalnızca kendi öğrencileri (AC-22.1, 22.2)', async ({
    request,
    girisYapanBaglam,
    koordinatorBaglami,
    veri,
  }) => {
    interface Eslesen {
      toplam: number;
      eslesen: { seviye_id: number; onay_duzeyi_id: number } | null;
    }
    // Arrange: üç yeni öğrenci, AYNI yetkinlik. Beklenen: S1 (Orta, koordinatör onaylı) filtreyi sağlar;
    // S2 (Orta, yalnız beyan) onay düzeyinde; S3 (Başlangıç, onaylı) seviyede elenir.
    const kimlik =
      (
        await yetkinlikKimlikleri(
          await koordinatorBaglami(await veri.aktifProfilSec('koordinator')),
          1,
        )
      )[0] ?? 0;
    const hazirla = async (
      seviye: number,
      onayla: boolean,
    ): Promise<{ ogrenci: OgrenciKaydi; koordinator: APIRequestContext }> => {
      const { govde, ogrenci } = await ogrenciKaydet(request);
      const ogr = await girisYapanBaglam({ kullaniciAdi: govde.kullanici_adi, sifre: govde.sifre });
      const koordinator = await koordinatorBaglami(ogrenci.koordinator.koordinator_id);
      const kayit = await yetkinlikEkle(ogr, ogrenci.ogrenci_id, kimlik, seviye);
      if (onayla) {
        const yol = `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/yetkinlikler`;
        expect((await ogr.post(`${yol}/onaya-gonder`)).status()).toBe(200);
        const onay = await koordinator.post(
          `${API}/ogrenci-yetkinlikleri/${String(kayit.ogrenci_yetkinlik_id)}/onayla`,
        );
        expect(onay.status()).toBe(200);
      }
      return { ogrenci, koordinator };
    };
    const s1 = await hazirla(2, true);
    const s2 = await hazirla(2, false);
    const s3 = await hazirla(1, true);
    // Öğrenci numarası benzersizdir: `ara` ile sonuç tek öğrenciye daraltılır (diğer seed öğrencilerinden bağımsız).
    const sorgula = async (
      s: { ogrenci: OgrenciKaydi; koordinator: APIRequestContext },
      ogrenciNo: string,
      params: Record<string, string | number>,
    ): Promise<Eslesen> => {
      const yanit = await s.koordinator.get(`${API}/ogrenciler`, {
        params: { ara: ogrenciNo, ...params },
      });
      expect(yanit.status()).toBe(200);
      const govde = (await yanit.json()) as {
        veri: {
          eslesen_kayit: { seviye_id: number; onay_duzeyi_id: number } | null;
          koordinator: { koordinator_id: number };
        }[];
        sayfalama: { toplam: number };
      };
      // AC-22.2: listedeki herkes oturumdaki koordinatörün öğrencisidir.
      for (const o of govde.veri)
        expect(o.koordinator.koordinator_id).toBe(s.ogrenci.koordinator.koordinator_id);
      return { toplam: govde.sayfalama.toplam, eslesen: govde.veri[0]?.eslesen_kayit ?? null };
    };
    const no = async (s: { ogrenci: OgrenciKaydi }): Promise<string> =>
      (
        await veri.tek<{ ogrenci_no: string }>(
          'SELECT ogrenci_no FROM ogrenci WHERE ogrenci_id = $1',
          [s.ogrenci.ogrenci_id],
        )
      ).ogrenci_no;
    const [no1, no2, no3] = [await no(s1), await no(s2), await no(s3)];
    const filtre = { yetkinlik_id: kimlik, min_seviye_id: 2, min_onay_duzeyi_id: 2 };

    // AC-22.1: 'yetkinlik – en az Orta – koordinatör onaylı' yalnızca S1'i getirir; eşleşen kayıt bilgisi doğrudur.
    const bir = await sorgula(s1, no1, filtre);
    expect(bir.toplam).toBe(1);
    expect(bir.eslesen).toMatchObject({ seviye_id: 2, onay_duzeyi_id: 2 });
    // S2: yalnız beyan → onay düzeyi 2 şartında elenir, onay düzeyi 1 şartında listelenir.
    expect((await sorgula(s2, no2, filtre)).toplam).toBe(0);
    expect((await sorgula(s2, no2, { ...filtre, min_onay_duzeyi_id: 1 })).toplam).toBe(1);
    // S3: onaylı ama Başlangıç → seviye şartında elenir, min seviye 1 ile listelenir.
    expect((await sorgula(s3, no3, filtre)).toplam).toBe(0);
    expect((await sorgula(s3, no3, { ...filtre, min_seviye_id: 1 })).toplam).toBe(1);
    // Seviye/onay filtresi yetkinliksiz anlamsızdır: 422.
    await expectTemizHata(
      await s1.koordinator.get(`${API}/ogrenciler`, { params: { min_seviye_id: 2 } }),
      {
        durum: 422,
        kod: 'DOGRULAMA_HATASI',
        alan: { ad: 'min_seviye_id' },
      },
    );

    // AC-22.2: başka koordinatör S1'i hiçbir filtreyle göremez; istemcinin koordinator_id'si yok sayılır.
    const diger = await veri.tek<{ koordinator_id: number }>(
      `SELECT c.koordinator_id FROM koordinator c JOIN kullanici k ON k.kullanici_id = c.kullanici_id
        WHERE k.aktif_mi AND c.koordinator_id <> $1 ORDER BY c.koordinator_id LIMIT 1`,
      [s1.ogrenci.koordinator.koordinator_id],
    );
    const digerIstek = await koordinatorBaglami(diger.koordinator_id);
    const baskasi = await digerIstek.get(`${API}/ogrenciler`, {
      params: { ara: no1, koordinator_id: s1.ogrenci.koordinator.koordinator_id },
    });
    expect(((await baskasi.json()) as { sayfalama: { toplam: number } }).sayfalama.toplam).toBe(0);
    const yoksayilan = await sorgula(s1, no1, { koordinator_id: diger.koordinator_id });
    expect(yoksayilan.toplam, 'gönderilen koordinator_id oturumu ezemez').toBe(1);
  });
});

test.describe('En çok talep edilen yetkinlikler (FR-27)', () => {
  test('TC-27.50 [P] en çok talep edilen yetkinlikler: pozisyon sayısına göre azalan, sektör filtresi, en sık minimum seviye, pasif pozisyonlar sayılmaz (AC-23.1–23.4)', async ({
    koordinator,
    firmaBaglami,
    veri,
  }) => {
    interface Rapor {
      kapsam: { sektor: { sektor_id: number } | null; aktif_pozisyon_sayisi: number };
      veri: {
        yetkinlik_id: number;
        pozisyon_sayisi: number;
        oran: number;
        en_sik_min_seviye_id: number;
        en_sik_min_seviye: string;
      }[];
    }
    const rapor = async (params: Record<string, number> = {}): Promise<Rapor> => {
      const yanit = await koordinator.get(`${API}/raporlar/en-cok-talep-edilen-yetkinlikler`, {
        params,
      });
      expect(yanit.status()).toBe(200);
      return (await yanit.json()) as Rapor;
    };
    // Arrange: izole yetkinlik Y ve aktif, sektörlü bir firma. Y başka hiçbir yerde kullanılmadığı için
    // rapordaki sayısı tamamen bu testin açtığı pozisyonlara bağlıdır (seed'den bağımsız, deterministik).
    const firma = await veri.tek<{ firma_id: number; sektor_id: number }>(
      `SELECT f.firma_id, f.sektor_id FROM firma f JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE k.aktif_mi AND f.sektor_id IS NOT NULL ORDER BY f.firma_id LIMIT 1`,
    );
    const digerSektor = await veri.tek<{ sektor_id: number }>(
      'SELECT sektor_id FROM sektor WHERE sektor_id <> $1 ORDER BY sektor_id LIMIT 1',
      [firma.sektor_id],
    );
    const firmaIstegi = await firmaBaglami(firma.firma_id);
    const kategori = (await (await koordinator.get(`${API}/yetkinlik-kategorileri`)).json()) as {
      veri: { kategori_id: number }[];
    };
    const olustur = await koordinator.post(`${API}/yetkinlikler`, {
      data: { ad: yeniYetkinlikAdi('E2E Rapor'), kategori_id: kategori.veri[0]?.kategori_id },
    });
    expect(olustur.status()).toBe(201);
    const y = ((await olustur.json()) as { yetkinlik_id: number }).yetkinlik_id;

    // 3 aktif pozisyon: min seviye İleri(3), Orta(2), Orta(2) → en sık minimum seviye 'Orta'; + 1 pasifleştirilen.
    const aktifler = [
      await pozisyonOlustur(firmaIstegi, yeniPozisyonBasligi()),
      await pozisyonOlustur(firmaIstegi, yeniPozisyonBasligi()),
      await pozisyonOlustur(firmaIstegi, yeniPozisyonBasligi()),
    ];
    const pasif = await pozisyonOlustur(firmaIstegi, yeniPozisyonBasligi());
    const hepsi = [...aktifler, pasif];
    try {
      const seviyeler = [3, 2, 2, 1];
      for (const [i, p] of hepsi.entries())
        await beklentiEkle(firmaIstegi, p.pozisyon_id, y, seviyeler[i] ?? 1);
      await pozisyonKapat(firmaIstegi, pasif.pozisyon_id);

      // AC-23.4: pasif pozisyon sayılmaz → 3 (4 değil). AC-23.3: pozisyon sayısı ve en sık minimum seviye.
      const sektorlu = await rapor({ sektor_id: firma.sektor_id });
      const satir = sektorlu.veri.find((s) => s.yetkinlik_id === y);
      expect(satir).toMatchObject({
        pozisyon_sayisi: 3,
        en_sik_min_seviye_id: 2,
        en_sik_min_seviye: 'Orta',
      });
      const aktifSayisi = await veri.tek<{ n: number }>(
        `SELECT count(*)::int AS n FROM pozisyon p JOIN firma f ON f.firma_id = p.firma_id
           JOIN kullanici k ON k.kullanici_id = f.kullanici_id
          WHERE p.aktif_mi AND k.aktif_mi AND f.sektor_id = $1`,
        [firma.sektor_id],
      );
      expect(sektorlu.kapsam).toMatchObject({
        sektor: { sektor_id: firma.sektor_id },
        aktif_pozisyon_sayisi: aktifSayisi.n,
      });
      expect(Math.abs((satir?.oran ?? -1) - (3 * 100) / aktifSayisi.n)).toBeLessThanOrEqual(0.051);

      // AC-23.1: sıralama pozisyon sayısına göre AZALAN.
      const sayilar = sektorlu.veri.map((s) => s.pozisyon_sayisi);
      expect(sayilar).toEqual([...sayilar].sort((a, b) => b - a));

      // AC-23.2: sektör filtresi: başka sektörde Y yoktur; filtresiz raporda Y vardır ve sektör kapsamı null'dır.
      expect(
        (await rapor({ sektor_id: digerSektor.sektor_id })).veri.some((s) => s.yetkinlik_id === y),
      ).toBe(false);
      const genel = await rapor();
      expect(genel.kapsam.sektor).toBeNull();
      expect(genel.veri.find((s) => s.yetkinlik_id === y)?.pozisyon_sayisi).toBe(3);
      // Var olmayan sektör 422 (sorgu parametresindeki referans).
      await expectTemizHata(
        await koordinator.get(`${API}/raporlar/en-cok-talep-edilen-yetkinlikler`, {
          params: { sektor_id: 32767 },
        }),
        {
          durum: 422,
          kod: 'DOGRULAMA_HATASI',
          alan: { ad: 'sektor_id' },
        },
      );

      // AC-23.4 (kanıt 2): tüm pozisyonlar kapanınca yetkinlik rapordan TAMAMEN düşer.
      for (const p of aktifler) await pozisyonKapat(firmaIstegi, p.pozisyon_id);
      expect(
        (await rapor({ sektor_id: firma.sektor_id })).veri.some((s) => s.yetkinlik_id === y),
      ).toBe(false);
    } finally {
      // Temizlik (idempotent): yarıda kalsa bile test pozisyonları aktif kalmaz.
      for (const p of hepsi)
        await firmaIstegi.delete(`${API}/pozisyonlar/${String(p.pozisyon_id)}`);
    }
  });
});

test.describe('Sektör karşılaştırma (FR-30)', () => {
  test('TC-30.50 [P] sektör karşılaştırma: %30 eşiğini geçen yetkinlikler, Karşılanıyor / Seviye yetersiz / Eksik, kapsam ve hata durumları (AC-27.1–27.3)', async ({
    request,
    girisYapanBaglam,
    koordinatorBaglami,
    ogrenciBaglami,
    veri,
  }) => {
    interface Satir {
      yetkinlik_id: number;
      pozisyon_orani: number;
      beklenen_seviye: string;
      ogrenci_seviyesi: string | null;
      onay_duzeyi: string | null;
      sonuc: string;
    }
    interface Karsilastirma {
      aktif_pozisyon_sayisi: number;
      esik_yuzde: number;
      ozet: { toplam: number; karsilanan: number; seviye_yetersiz: number; eksik: number };
      veri: Satir[];
    }
    const rank: Record<string, number> = { Başlangıç: 1, Orta: 2, İleri: 3 };
    const sektor = await veri.tek<{ sektor_id: number }>(
      'SELECT sektor_id FROM sektor WHERE ad = $1',
      [SEED_SEKTOR_AD],
    );

    // Beklenen küme (belge kuralı): aktif pozisyonlarda yetkinlik oranı >= %30. Pasif pozisyon/firma sayılmaz (AC-27.3).
    const toplam = (
      await veri.tek<{ n: number }>(
        `SELECT count(*)::int AS n FROM pozisyon p JOIN firma f ON f.firma_id = p.firma_id
           JOIN kullanici k ON k.kullanici_id = f.kullanici_id
          WHERE p.aktif_mi AND k.aktif_mi AND f.sektor_id = $1`,
        [sektor.sektor_id],
      )
    ).n;
    const sayimlar = await veri.sorgu<{ yetkinlik_id: number; c: number }>(
      `SELECT py.yetkinlik_id, count(*)::int AS c
         FROM pozisyon_yetkinlik py JOIN pozisyon p ON p.pozisyon_id = py.pozisyon_id
         JOIN firma f ON f.firma_id = p.firma_id JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE p.aktif_mi AND k.aktif_mi AND f.sektor_id = $1
        GROUP BY py.yetkinlik_id`,
      [sektor.sektor_id],
    );
    const beklenen = new Map(
      sayimlar.filter((s) => 10 * s.c >= 3 * toplam).map((s) => [s.yetkinlik_id, s.c]),
    );
    expect(beklenen.size, 'seed sektöründe eşiği geçen yetkinlik olmalı').toBeGreaterThanOrEqual(2);

    // Arrange: yeni öğrenci; en talep gören yetkinliğe İleri, ikincisine Başlangıç kaydı ekler, diğerlerine hiç kaydı yoktur.
    const { govde, ogrenci } = await ogrenciKaydet(request);
    const ogr = await girisYapanBaglam({ kullaniciAdi: govde.kullanici_adi, sifre: govde.sifre });
    const siraliKimlikler = [...beklenen.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const [ilk, ikinci] = [siraliKimlikler[0] ?? 0, siraliKimlikler[1] ?? 0];
    await yetkinlikEkle(ogr, ogrenci.ogrenci_id, ilk, 3);
    await yetkinlikEkle(ogr, ogrenci.ogrenci_id, ikinci, 1);
    const yol = `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/sektorler/${String(sektor.sektor_id)}/karsilastirma`;

    const yanit = await ogr.get(yol);
    expect(yanit.status()).toBe(200);
    const k = (await yanit.json()) as Karsilastirma;

    // AC-27.1: yalnızca eşiği geçen yetkinlikler listelenir (Kotlin %20 gibi eşik altı gelmez); eşik 30'dur.
    expect(k.esik_yuzde).toBe(30);
    expect(k.aktif_pozisyon_sayisi).toBe(toplam);
    expect(k.veri.map((s) => s.yetkinlik_id).sort((a, b) => a - b)).toEqual(
      [...beklenen.keys()].sort((a, b) => a - b),
    );
    for (const s of k.veri) {
      const c = beklenen.get(s.yetkinlik_id) ?? 0;
      expect(
        Math.abs(s.pozisyon_orani - (c * 100) / toplam),
        `oran ${String(s.yetkinlik_id)}`,
      ).toBeLessThanOrEqual(0.051);
      expect(s.pozisyon_orani).toBeGreaterThanOrEqual(30);
    }
    // Sıralama: oran azalan.
    const oranlar = k.veri.map((s) => s.pozisyon_orani);
    expect(oranlar).toEqual([...oranlar].sort((a, b) => b - a));

    // AC-27.2: sonuç, öğrencinin kaydı ile beklenen seviyeden türetilir.
    //  - İleri kaydı olan yetkinlik 'Karşılanıyor'; Başlangıç kaydı beklenen seviyeyi karşılıyorsa 'Karşılanıyor', aksi 'Seviye yetersiz';
    //  - kaydı olmayan yetkinlik 'Eksik' (öğrenci seviyesi ve onay düzeyi null).
    const kayitlilar = new Map([
      [ilk, 'İleri'],
      [ikinci, 'Başlangıç'],
    ]);
    for (const s of k.veri) {
      const seviye = kayitlilar.get(s.yetkinlik_id);
      if (seviye === undefined) {
        expect(s).toMatchObject({ sonuc: 'Eksik', ogrenci_seviyesi: null, onay_duzeyi: null });
      } else {
        expect(s.ogrenci_seviyesi).toBe(seviye);
        expect(s.onay_duzeyi).toBe('Beyan'); // onay düzeyi şartı aranmaz, yalnızca bilgi olarak döner
        const karsiliyor = (rank[seviye] ?? 0) >= (rank[s.beklenen_seviye] ?? 99);
        expect(s.sonuc).toBe(karsiliyor ? 'Karşılanıyor' : 'Seviye yetersiz');
      }
    }
    expect(k.veri.find((s) => s.yetkinlik_id === ilk)?.sonuc).toBe('Karşılanıyor');
    // Özet sayıları satırlardan tutarlıdır.
    const say = (sonuc: string): number => k.veri.filter((s) => s.sonuc === sonuc).length;
    expect(k.ozet).toEqual({
      toplam: k.veri.length,
      karsilanan: say('Karşılanıyor'),
      seviye_yetersiz: say('Seviye yetersiz'),
      eksik: say('Eksik'),
    });

    // Kapsam: öğrencinin bağlı koordinatörü aynı sonucu görür; başka koordinatör ve başka öğrenci 404 (varlık sızmaz).
    const sahip = await koordinatorBaglami(ogrenci.koordinator.koordinator_id);
    expect(await (await sahip.get(yol)).json()).toEqual(k);
    const diger = await veri.tek<{ koordinator_id: number }>(
      `SELECT c.koordinator_id FROM koordinator c JOIN kullanici u ON u.kullanici_id = c.kullanici_id
        WHERE u.aktif_mi AND c.koordinator_id <> $1 ORDER BY c.koordinator_id LIMIT 1`,
      [ogrenci.koordinator.koordinator_id],
    );
    const digerKoordinator = await koordinatorBaglami(diger.koordinator_id);
    await expectTemizHata(await digerKoordinator.get(yol), {
      durum: 404,
      kod: 'KAYIT_BULUNAMADI',
      mesajIcerir: 'Öğrenci bulunamadı',
    });
    const baskaOgrenci = await ogrenciBaglami(await veri.aktifProfilSec('ogrenci'));
    await expectTemizHata(await baskaOgrenci.get(yol), {
      durum: 404,
      kod: 'KAYIT_BULUNAMADI',
      mesajIcerir: 'Öğrenci bulunamadı',
    });
    // Var olmayan sektör: 404 'Sektör bulunamadı'.
    await expectTemizHata(
      await ogr.get(
        `${API}/ogrenciler/${String(ogrenci.ogrenci_id)}/sektorler/32767/karsilastirma`,
      ),
      {
        durum: 404,
        kod: 'KAYIT_BULUNAMADI',
        mesajIcerir: 'Sektör bulunamadı',
      },
    );
  });
});
