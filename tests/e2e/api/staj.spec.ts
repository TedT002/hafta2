// Staj uç noktaları uçtan uca (FR-21, FR-22, kısmen FR-23; İK-22/23/24/51/52).
// Başvuru oluşturma ucu yok (uygulanmamış): ön koşul olan "beklemedeki başvuru" seed verisinden
// `veri.bekleyenBasvuruSec()` ile SEÇİLİR; seçim yalnızca okur, kabul işlemini API yapar.
import type { APIRequestContext } from '@playwright/test';
import { expectTemizHata } from '../destek/hata.js';
import { expect, test } from '../destek/test.js';
import type { Veri } from '../destek/veri.js';

interface StajDto {
  staj_id: number;
  durum: string;
  baslangic_tarihi: string;
  bitis_tarihi: string | null;
  basvuru: { basvuru_id: number; karar_tarihi: string };
  ogrenci: { ogrenci_id: number; ad: string; soyad: string; ogrenci_no: string };
  pozisyon: { pozisyon_id: number; baslik: string };
  firma: { firma_id: number; ad: string };
}

interface StajListesi {
  veri: StajDto[];
  sayfalama: { limit: number; offset: number; toplam: number };
}

const BASLANGIC = '2027-02-01';

/** Arrange: seçilen bekleyen başvuruyu API üzerinden staja dönüştürür (kabul + staj). */
async function stajOlustur(
  firmaBaglami: (firmaId: number) => Promise<APIRequestContext>,
  veri: Veri,
): Promise<{ staj: StajDto; basvuruId: number; firma: APIRequestContext }> {
  const { basvuruId, firmaId } = await veri.bekleyenBasvuruSec();
  // Kabul ve staj güncellemeleri pozisyonun firmasının oturumuyla yapılır (İK-20, sahiplik kapsamı).
  const firma = await firmaBaglami(firmaId);
  const request = firma;
  const yanit = await request.post('/api/v1/stajlar', {
    data: { basvuru_id: basvuruId, baslangic_tarihi: BASLANGIC },
  });
  expect(yanit.status(), 'arrange: staj oluşturma 201 olmalı').toBe(201);
  return { staj: (await yanit.json()) as StajDto, basvuruId, firma };
}

test.describe('Başvuru kabulü ve staj oluşturma (FR-21)', () => {
  test('TC-21.50 [P] bekleyen başvuru kabul edilip staj oluşur: 201, Location, planlandi; başvuru kabul olur (DB kontrolü, İK-22, AC-17.1)', async ({
    firmaBaglami,
    veri,
  }) => {
    const secilen = await veri.bekleyenBasvuruSec();
    const request = await firmaBaglami(secilen.firmaId);

    const yanit = await request.post('/api/v1/stajlar', {
      data: { basvuru_id: secilen.basvuruId, baslangic_tarihi: BASLANGIC },
    });

    expect(yanit.status()).toBe(201);
    const staj = (await yanit.json()) as StajDto;
    expect(yanit.headers().location).toBe(`/api/v1/stajlar/${String(staj.staj_id)}`);
    expect(staj).toMatchObject({
      durum: 'planlandi',
      baslangic_tarihi: BASLANGIC,
      bitis_tarihi: null,
      basvuru: { basvuru_id: secilen.basvuruId },
      ogrenci: { ogrenci_id: secilen.ogrenciId },
      pozisyon: { pozisyon_id: secilen.pozisyonId },
      firma: { firma_id: secilen.firmaId },
    });
    // Location aynı kaynağı döner.
    const getir = await request.get(yanit.headers().location ?? '');
    expect(getir.status()).toBe(200);
    expect(await getir.json()).toEqual(staj);
    // (DB kontrolü) Başvuru durumu kabul oldu; API başvuru ucu sunmaz.
    expect((await veri.basvuruDurumu(secilen.basvuruId)).durum).toBe('kabul');
  });

  test('TC-21.51 [N] aynı başvuruya ikinci staj 409 DURUM_CAKISMASI (İK-24)', async ({
    firmaBaglami,
    veri,
  }) => {
    const { basvuruId, firma: request } = await stajOlustur(firmaBaglami, veri);

    const yanit = await request.post('/api/v1/stajlar', {
      data: { basvuru_id: basvuruId, baslangic_tarihi: BASLANGIC },
    });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'DURUM_CAKISMASI',
      mesajIcerir: 'Yalnızca beklemedeki başvuru kabul edilebilir',
    });
  });

  test('TC-21.52 [N] olmayan başvuru 422 basvuru_id: Seçilen başvuru bulunamadı', async ({
    firmaBaglami,
    veri,
  }) => {
    const secilen = await veri.bekleyenBasvuruSec();
    const request = await firmaBaglami(secilen.firmaId);

    const yanit = await request.post('/api/v1/stajlar', {
      // INTEGER aralığında ama seed'de bulunmayan kimlik (404 değil, gövde referansı → 422).
      data: { basvuru_id: 2_000_000_000, baslangic_tarihi: BASLANGIC },
    });

    await expectTemizHata(yanit, {
      durum: 422,
      kod: 'DOGRULAMA_HATASI',
      alan: { ad: 'basvuru_id', mesaj: 'Seçilen başvuru bulunamadı' },
    });
  });

  test('TC-21.53 [N] bitiş başlangıçtan önce 422 bitis_tarihi; başvuru beklemede kalır (DB kontrolü, AC-18.3)', async ({
    firmaBaglami,
    veri,
  }) => {
    const { basvuruId, firmaId } = await veri.bekleyenBasvuruSec();
    const request = await firmaBaglami(firmaId);

    const yanit = await request.post('/api/v1/stajlar', {
      data: { basvuru_id: basvuruId, baslangic_tarihi: '2027-03-01', bitis_tarihi: '2027-02-01' },
    });

    await expectTemizHata(yanit, {
      durum: 422,
      kod: 'DOGRULAMA_HATASI',
      alan: { ad: 'bitis_tarihi', mesaj: 'Bitiş tarihi başlangıç tarihinden önce olamaz' },
    });
    // (DB kontrolü) Hatalı istek başvuruyu kabul durumuna GEÇİRMEMİŞ olmalı (atomik).
    expect((await veri.basvuruDurumu(basvuruId)).durum).toBe('beklemede');
  });
});

test.describe('Staj yaşam döngüsü (FR-22)', () => {
  test('TC-22.50 [P] planlandi → devam_ediyor → tamamlandi (bitişle) her adım 200 (AC-18.1, AC-18.2)', async ({
    firmaBaglami,
    veri,
  }) => {
    const { staj, firma: request } = await stajOlustur(firmaBaglami, veri);
    const yol = `/api/v1/stajlar/${String(staj.staj_id)}`;

    const basla = await request.patch(yol, { data: { durum: 'devam_ediyor' } });
    expect(basla.status()).toBe(200);
    expect(((await basla.json()) as StajDto).durum).toBe('devam_ediyor');

    const bitir = await request.patch(yol, {
      data: { durum: 'tamamlandi', bitis_tarihi: '2027-03-15' },
    });
    expect(bitir.status()).toBe(200);
    expect(await bitir.json()).toMatchObject({ durum: 'tamamlandi', bitis_tarihi: '2027-03-15' });

    const son = await request.get(yol);
    expect(((await son.json()) as StajDto).durum).toBe('tamamlandi');
  });

  test('TC-22.51 [N] tamamlanan staj güncellenemez: 409 Sonlanmış staj güncellenemez (İK-52, AC-18.6)', async ({
    firmaBaglami,
    veri,
  }) => {
    const { staj, firma: request } = await stajOlustur(firmaBaglami, veri);
    const yol = `/api/v1/stajlar/${String(staj.staj_id)}`;
    await request.patch(yol, { data: { durum: 'devam_ediyor' } });
    const bitir = await request.patch(yol, {
      data: { durum: 'tamamlandi', bitis_tarihi: '2027-03-15' },
    });
    expect(bitir.status(), 'arrange: staj tamamlanmalı').toBe(200);

    const yanit = await request.patch(yol, { data: { bitis_tarihi: '2027-04-01' } });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'DURUM_CAKISMASI',
      mesajIcerir: 'Sonlanmış staj güncellenemez.',
    });
  });

  test('TC-22.52 [N] planlandi → tamamlandi geçişi yasak: 409 Geçersiz durum geçişi', async ({
    firmaBaglami,
    veri,
  }) => {
    const { staj, firma: request } = await stajOlustur(firmaBaglami, veri);

    const yanit = await request.patch(`/api/v1/stajlar/${String(staj.staj_id)}`, {
      data: { durum: 'tamamlandi' },
    });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'DURUM_CAKISMASI',
      mesajIcerir: 'Geçersiz durum geçişi: planlandi → tamamlandi.',
    });
  });

  test('TC-22.53 [N] devam_ediyor → tamamlandi bitişsiz 422: bitiş tarihi zorunlu (AC-18.2)', async ({
    firmaBaglami,
    veri,
  }) => {
    const { staj, firma: request } = await stajOlustur(firmaBaglami, veri);
    const yol = `/api/v1/stajlar/${String(staj.staj_id)}`;
    expect((await request.patch(yol, { data: { durum: 'devam_ediyor' } })).status()).toBe(200);

    const yanit = await request.patch(yol, { data: { durum: 'tamamlandi' } });

    await expectTemizHata(yanit, {
      durum: 422,
      kod: 'DOGRULAMA_HATASI',
      alan: { ad: 'bitis_tarihi', mesaj: 'Tamamlanan staj için bitiş tarihi zorunludur' },
    });
  });

  test('TC-22.54 [N] staj silinemez: DELETE 405 ve Allow başlığı; kayıt durur (NFR-06)', async ({
    firmaBaglami,
    veri,
  }) => {
    const { staj, firma: request } = await stajOlustur(firmaBaglami, veri);
    const yol = `/api/v1/stajlar/${String(staj.staj_id)}`;

    const tekil = await request.delete(yol);
    await expectTemizHata(tekil, { durum: 405, kod: 'YONTEM_DESTEKLENMIYOR' });
    expect(tekil.headers().allow).toBe('GET, PATCH');

    const koleksiyon = await request.delete('/api/v1/stajlar');
    await expectTemizHata(koleksiyon, { durum: 405, kod: 'YONTEM_DESTEKLENMIYOR' });
    expect(koleksiyon.headers().allow).toBe('GET, POST');

    // Silme reddedildi: kayıt hâlâ okunabilir.
    expect((await request.get(yol)).status()).toBe(200);
  });

  test('TC-22.55 [P] planlandi → iptal 200; başvuru kapandi olur (DB kontrolü, İK-51, AC-18.5)', async ({
    firmaBaglami,
    veri,
  }) => {
    const { staj, basvuruId, firma: request } = await stajOlustur(firmaBaglami, veri);

    const yanit = await request.patch(`/api/v1/stajlar/${String(staj.staj_id)}`, {
      data: { durum: 'iptal' },
    });

    expect(yanit.status()).toBe(200);
    expect(((await yanit.json()) as StajDto).durum).toBe('iptal');
    // (DB kontrolü) Trigger başvuruyu kabul → kapandi yaptı; API başvuru durumunu göstermez.
    expect((await veri.basvuruDurumu(basvuruId)).durum).toBe('kapandi');
  });

  test('TC-22.56 [P] liste filtreleri (durum, firma_id, ogrenci_id) yalnızca eşleşenleri döner; staj_id azalan, JOIN alanları dolu', async ({
    firmaBaglami,
    veri,
  }) => {
    const ornek = await veri.stajOrnegiSec();
    const request = await firmaBaglami(ornek.firmaId);

    const yanit = await request.get('/api/v1/stajlar', {
      params: {
        durum: ornek.durum,
        firma_id: ornek.firmaId,
        ogrenci_id: ornek.ogrenciId,
        limit: 100,
      },
    });

    expect(yanit.status()).toBe(200);
    const sayfa = (await yanit.json()) as StajListesi;
    expect(sayfa.veri.map((s) => s.staj_id)).toContain(ornek.stajId);
    for (const s of sayfa.veri) {
      expect(s.durum).toBe(ornek.durum);
      expect(s.firma.firma_id).toBe(ornek.firmaId);
      expect(s.ogrenci.ogrenci_id).toBe(ornek.ogrenciId);
      // JOIN alanları dolu (3NF: staj tablosunda yok, başvuru zincirinden okunur).
      expect(s.ogrenci.ad.length).toBeGreaterThan(0);
      expect(s.pozisyon.baslik.length).toBeGreaterThan(0);
      expect(s.firma.ad.length).toBeGreaterThan(0);
    }
    const kimlikler = sayfa.veri.map((s) => s.staj_id);
    expect(kimlikler).toEqual([...kimlikler].sort((a, b) => b - a));
    expect(sayfa.sayfalama.toplam).toBe(sayfa.veri.length);
  });
});
