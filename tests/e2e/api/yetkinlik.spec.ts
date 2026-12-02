// Yetkinlik ve kategori uç noktaları uçtan uca (FR-14, AC-11.x).
import type { APIRequestContext } from '@playwright/test';
import { expectTemizHata } from '../destek/hata.js';
import { SEED_KATEGORI_AD, SEED_YETKINLIK_AD } from '../destek/seed-sabitleri.js';
import { expect, test } from '../destek/test.js';
import { yeniYetkinlikAdi } from '../destek/veri.js';

interface YetkinlikDto {
  yetkinlik_id: number;
  kategori_id: number;
  kategori_ad: string;
  ad: string;
  aciklama: string | null;
}

interface Kategori {
  kategori_id: number;
  ad: string;
}

interface YetkinlikListesi {
  veri: YetkinlikDto[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

async function kategorileriAl(request: APIRequestContext): Promise<Kategori[]> {
  const yanit = await request.get('/api/v1/yetkinlik-kategorileri');
  expect(yanit.status()).toBe(200);
  return ((await yanit.json()) as { veri: Kategori[] }).veri;
}

test.describe('Yetkinlik yönetimi (FR-14)', () => {
  test('TC-14.50 [P] oluştur → getir → güncelle → ara → sil → 404 zinciri eksiksiz (AC-11.1)', async ({
    koordinator,
  }) => {
    const kategori = (await kategorileriAl(koordinator))[0];
    expect(kategori).toBeDefined();
    if (kategori === undefined) return;
    const ad = yeniYetkinlikAdi('E2E Zincir');

    // Oluştur
    const olustur = await koordinator.post('/api/v1/yetkinlikler', {
      data: { ad, kategori_id: kategori.kategori_id, aciklama: 'Zincir testi' },
    });
    expect(olustur.status()).toBe(201);
    const konum = olustur.headers().location ?? '';
    const olusan = (await olustur.json()) as YetkinlikDto;
    expect(konum).toBe(`/api/v1/yetkinlikler/${String(olusan.yetkinlik_id)}`);
    expect(olusan).toMatchObject({
      ad,
      kategori_id: kategori.kategori_id,
      kategori_ad: kategori.ad,
    });

    // Location ile getir
    const getir = await koordinator.get(konum);
    expect(getir.status()).toBe(200);
    expect(await getir.json()).toEqual(olusan);

    // Güncelle (PATCH ad)
    const yeniAd = `${ad} Güncel`;
    const guncelle = await koordinator.patch(konum, { data: { ad: yeniAd } });
    expect(guncelle.status()).toBe(200);
    expect(((await guncelle.json()) as YetkinlikDto).ad).toBe(yeniAd);

    // Ada göre arama ile bulunur
    const ara = await koordinator.get('/api/v1/yetkinlikler', { params: { ara: yeniAd } });
    const bulunan = ((await ara.json()) as YetkinlikListesi).veri;
    expect(bulunan.map((y) => y.yetkinlik_id)).toContain(olusan.yetkinlik_id);

    // Sil (kullanımda değil → 204, gövdesiz)
    const sil = await koordinator.delete(konum);
    expect(sil.status()).toBe(204);
    expect(await sil.text()).toBe('');

    // Artık yok
    const sonra = await koordinator.get(konum);
    await expectTemizHata(sonra, {
      durum: 404,
      kod: 'KAYIT_BULUNAMADI',
      mesajIcerir: 'Yetkinlik bulunamadı',
    });
  });

  test('TC-14.51 [N] aynı adlı yetkinlik 409: Bu yetkinlik zaten mevcut (AC-11.2)', async ({
    koordinator,
  }) => {
    const kategori = (await kategorileriAl(koordinator))[0];
    expect(kategori).toBeDefined();
    if (kategori === undefined) return;

    const yanit = await koordinator.post('/api/v1/yetkinlikler', {
      data: { ad: SEED_YETKINLIK_AD, kategori_id: kategori.kategori_id },
    });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alan: { ad: 'ad', mesaj: 'Bu yetkinlik zaten mevcut' },
    });
  });

  test('TC-14.51 [P] farklı adlı yetkinlik aynı kategoride 201 ile eklenir ve temizlenir', async ({
    koordinator,
  }) => {
    const kategori = (await kategorileriAl(koordinator))[0];
    expect(kategori).toBeDefined();
    if (kategori === undefined) return;

    const yanit = await koordinator.post('/api/v1/yetkinlikler', {
      data: { ad: yeniYetkinlikAdi('E2E Eş'), kategori_id: kategori.kategori_id },
    });

    expect(yanit.status()).toBe(201);
    // Temizlik: bu test kendi kaydını siler (başka testin sayımlarını etkilemesin).
    expect((await koordinator.delete(yanit.headers().location ?? '')).status()).toBe(204);
  });

  test('TC-14.52 [N] kullanımdaki (seed) Python silinemez: 409 KULLANIMDA, sayılar mesajda, kayıt durur (AC-11.3)', async ({
    koordinator,
  }) => {
    const liste = await koordinator.get('/api/v1/yetkinlikler', {
      params: { ara: SEED_YETKINLIK_AD },
    });
    const python = ((await liste.json()) as YetkinlikListesi).veri.find(
      (y) => y.ad === SEED_YETKINLIK_AD,
    );
    expect(python, `seed verisinde ${SEED_YETKINLIK_AD} bulunmalı`).toBeDefined();
    if (python === undefined) return;

    const yanit = await koordinator.delete(`/api/v1/yetkinlikler/${String(python.yetkinlik_id)}`);

    await expectTemizHata(yanit, { durum: 409, kod: 'KULLANIMDA', mesajIcerir: 'pozisyon:' });
    const govde = (await yanit.json()) as { hata: { mesaj: string } };
    expect(govde.hata.mesaj).toMatch(/pozisyon: \d+/);
    expect(govde.hata.mesaj).toMatch(/öğrenci kaydı: \d+/);
    // Kayıt silinmedi.
    const hala = await koordinator.get(`/api/v1/yetkinlikler/${String(python.yetkinlik_id)}`);
    expect(hala.status()).toBe(200);
  });

  test('TC-14.53 [N] var olmayan kategori 422 kategori_id (FK, AC-11.1)', async ({
    koordinator,
  }) => {
    const yanit = await koordinator.post('/api/v1/yetkinlikler', {
      data: { ad: yeniYetkinlikAdi('E2E Kategorisiz'), kategori_id: 32000 },
    });

    await expectTemizHata(yanit, {
      durum: 422,
      kod: 'DOGRULAMA_HATASI',
      alan: { ad: 'kategori_id', mesaj: 'Seçilen kategori bulunamadı' },
    });
  });

  test('TC-14.54 [P] kategori ve ara filtreleri birlikte yalnızca eşleşenleri ve filtreli toplamı döner', async ({
    koordinator,
  }) => {
    const kategoriler = await kategorileriAl(koordinator);
    const programlama = kategoriler.find((k) => k.ad === SEED_KATEGORI_AD);
    expect(programlama, `seed kategorisi ${SEED_KATEGORI_AD}`).toBeDefined();
    if (programlama === undefined) return;

    const tumu = (await (
      await koordinator.get('/api/v1/yetkinlikler?limit=1')
    ).json()) as YetkinlikListesi;
    const yanit = await koordinator.get('/api/v1/yetkinlikler', {
      params: { kategori_id: programlama.kategori_id, ara: 'py', limit: 100 },
    });

    expect(yanit.status()).toBe(200);
    const sayfa = (await yanit.json()) as YetkinlikListesi;
    expect(sayfa.veri.length).toBeGreaterThan(0);
    expect(sayfa.veri.map((y) => y.ad)).toContain(SEED_YETKINLIK_AD);
    for (const y of sayfa.veri) {
      expect(y.kategori_id).toBe(programlama.kategori_id);
      expect(y.ad.toLowerCase()).toContain('py');
    }
    // Toplam filtrelidir: tüm havuzdan küçük ve dönen satır sayısına eşit (tek sayfa).
    expect(sayfa.sayfalama.toplam).toBe(sayfa.veri.length);
    expect(sayfa.sayfalama.toplam).toBeLessThan(tumu.sayfalama.toplam);
  });
});
