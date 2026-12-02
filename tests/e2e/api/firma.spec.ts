// Firma uç noktaları uçtan uca (FR-04, FR-17, FR-38, NFR-05, NFR-06).
// Gerçek HTTP + gerçek PostgreSQL (schema + seed). Doğrulama öncelikle HTTP yanıtı üzerindendir;
// yan etkinin API'de görünmediği yerlerde salt-okunur SQL kullanılır ve başlıkta "(DB kontrolü)" yazar.
import type { APIRequestContext, APIResponse } from '@playwright/test';
import { expectTemizHata } from '../destek/hata.js';
import { SEED_FIRMA_AD, SEED_KULLANICI_ADI } from '../destek/seed-sabitleri.js';
import { expect, test } from '../destek/test.js';
import { yeniFirmaGovdesi } from '../destek/veri.js';

interface FirmaDto {
  firma_id: number;
  kullanici_id: number;
  ad: string;
  sehir: string | null;
  web_sitesi: string | null;
  aciklama: string | null;
  sektor_id: number | null;
  sektor_ad: string | null;
  aktif_mi: boolean;
}

interface PasiflestirmeYaniti {
  firma: FirmaDto;
  etkilenen: { pozisyon_pasiflesen: number; basvuru_reddedilen: number };
}

/** Yardımcı (arrange): geçerli firma oluşturur ve 201 olduğunu doğrular. */
async function firmaOlustur(
  request: APIRequestContext,
): Promise<{ govde: ReturnType<typeof yeniFirmaGovdesi>; firma: FirmaDto; yanit: APIResponse }> {
  const govde = yeniFirmaGovdesi();
  const yanit = await request.post('/api/v1/firmalar', { data: govde });
  expect(yanit.status(), 'arrange: firma kaydı 201 olmalı').toBe(201);
  return { govde, firma: (await yanit.json()) as FirmaDto, yanit };
}

test.describe('Firma kaydı (FR-04)', () => {
  test('TC-04.50 [P] geçerli gövdeyle firma kaydı 201, Location ve sektörsüz DTO döner (AC-25.2)', async ({
    request,
    girisYapanBaglam,
  }) => {
    const { govde, firma, yanit } = await firmaOlustur(request);

    expect(yanit.headers().location).toBe(`/api/v1/firmalar/${String(firma.firma_id)}`);
    expect(firma).toMatchObject({
      ad: govde.ad,
      sehir: govde.sehir,
      sektor_id: null,
      sektor_ad: null,
      aktif_mi: true,
    });
    // Kişisel veri minimizasyonu (NFR-09): kullanıcı adı, e-posta, parola yanıtta yok.
    for (const yasakli of ['kullanici_adi', 'eposta', 'sifre', 'sifre_hash']) {
      expect(firma, `${yasakli} yanıtta bulunmamalı`).not.toHaveProperty(yasakli);
    }

    // Location adresi aynı kaynağı döner (okuma oturum ister: kayıttaki bilgilerle giriş yapılır).
    const firmaIst = await girisYapanBaglam({
      kullaniciAdi: govde.kullanici_adi,
      sifre: govde.sifre,
    });
    const getir = await firmaIst.get(yanit.headers().location ?? '');
    expect(getir.status()).toBe(200);
    expect(await getir.json()).toEqual(firma);
  });

  test('TC-04.51 [N] seed kullanıcı adı (küçük harf, aynen) tekrar kullanılamaz: 409 kullanici_adi (AC-25.3)', async ({
    request,
  }) => {
    // Büyük harfli varyant API'de 422 alır (sözleşme 4.1.3); harf duyarsız benzersizlik
    // veri tabanı katmanında TC-N04.301 ile doğrulanır. Burada seed adı aynen gönderilir.
    const govde = { ...yeniFirmaGovdesi(), kullanici_adi: SEED_KULLANICI_ADI };

    const yanit = await request.post('/api/v1/firmalar', { data: govde });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alan: { ad: 'kullanici_adi', mesaj: 'zaten kullanılıyor' },
    });
  });

  test('TC-04.51 [P] aynı gövde yeni kullanıcı adıyla 201 olur (çakışma yalnızca kullanıcı adından)', async ({
    request,
  }) => {
    const yanit = await request.post('/api/v1/firmalar', { data: yeniFirmaGovdesi() });
    expect(yanit.status()).toBe(201);
  });

  test('TC-04.52 [N] seed e-postasının büyük harfli hali 409 eposta (harf duyarsız benzersizlik, AC-25.3)', async ({
    request,
    veri,
  }) => {
    // Arrange: seed e-postası veri tabanından okunur (kişisel veri API yanıtında yok).
    const { eposta } = await veri.tek<{ eposta: string }>(
      'SELECT eposta FROM kullanici WHERE kullanici_adi = $1',
      [SEED_KULLANICI_ADI],
    );
    const govde = { ...yeniFirmaGovdesi(), eposta: eposta.toUpperCase() };

    const yanit = await request.post('/api/v1/firmalar', { data: govde });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alan: { ad: 'eposta', mesaj: 'zaten kayıtlı' },
    });
  });

  test('TC-04.53 [N] seed firma adı tekrar kullanılamaz: 409 ad (AC-25.3)', async ({ request }) => {
    const govde = { ...yeniFirmaGovdesi(), ad: SEED_FIRMA_AD };

    const yanit = await request.post('/api/v1/firmalar', { data: govde });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alan: { ad: 'ad', mesaj: 'Bu firma adı zaten kayıtlı' },
    });
  });

  for (const alan of ['sektor_id', 'rol'] as const) {
    test(`TC-04.54 [N] gövdede '${alan}' kabul edilmez: 422 (toplu atama koruması, İK-30, AC-25.2)`, async ({
      request,
    }) => {
      const govde = { ...yeniFirmaGovdesi(), [alan]: alan === 'rol' ? 'koordinator' : 1 };

      const yanit = await request.post('/api/v1/firmalar', { data: govde });

      await expectTemizHata(yanit, {
        durum: 422,
        kod: 'DOGRULAMA_HATASI',
        alan: { ad: alan, mesaj: 'Bu alan kabul edilmez' },
      });
    });
  }

  test('TC-N05.50 [N] firma adı çakışınca kullanıcı satırı geri alınır: aynı kullanıcı adı sonra yeniden alınabilir (atomiklik, AC-25.5)', async ({
    request,
  }) => {
    const ilk = yeniFirmaGovdesi();

    // Yeni kullanıcı adı + MEVCUT firma adı: kullanici eklenir, firma eklenemez → tümü geri alınmalı.
    const cakisan = await request.post('/api/v1/firmalar', {
      data: { ...ilk, ad: SEED_FIRMA_AD },
    });
    await expectTemizHata(cakisan, {
      durum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alan: { ad: 'ad' },
    });

    // Aynı kullanıcı adı + e-posta, bu kez yeni firma adıyla: kullanıcı satırı kalmışsa 409 alırdı.
    const yanit = await request.post('/api/v1/firmalar', {
      data: { ...ilk, ad: `${ilk.ad} (yeni)` },
    });
    expect(yanit.status(), 'yarım kalan kullanıcı satırı bırakılmamış olmalı').toBe(201);
  });
});

test.describe('Firma profili ve sektör (FR-17)', () => {
  test('TC-17.50 [P] profil alanları güncellenir ve GET güncel değerleri döner (AC-14.1)', async ({
    request,
    girisYapanBaglam,
  }) => {
    const { firma, govde: kayit } = await firmaOlustur(request);
    const firmaIst = await girisYapanBaglam({
      kullaniciAdi: kayit.kullanici_adi,
      sifre: kayit.sifre,
    });
    const guncel = {
      ad: `${firma.ad} Güncel`,
      sehir: 'İzmir',
      web_sitesi: 'https://guncel.example.com',
      aciklama: 'Uçtan uca testte güncellenen açıklama',
    };

    const yanit = await firmaIst.patch(`/api/v1/firmalar/${String(firma.firma_id)}`, {
      data: guncel,
    });

    expect(yanit.status()).toBe(200);
    expect(await yanit.json()).toMatchObject(guncel);
    const getir = await firmaIst.get(`/api/v1/firmalar/${String(firma.firma_id)}`);
    expect(await getir.json()).toMatchObject(guncel);
  });

  test('TC-17.51 [P] sektör listesinden seçilen sektör firmaya atanır, sektor_ad dolar (AC-14.2)', async ({
    request,
    girisYapanBaglam,
  }) => {
    const { firma, govde: kayit } = await firmaOlustur(request);
    const firmaIst = await girisYapanBaglam({
      kullaniciAdi: kayit.kullanici_adi,
      sifre: kayit.sifre,
    });
    const sektorler = (await (await firmaIst.get('/api/v1/sektorler')).json()) as {
      veri: { sektor_id: number; ad: string }[];
    };
    const ilk = sektorler.veri[0];
    expect(ilk, 'sektör listesi seed ile dolu olmalı').toBeDefined();
    if (ilk === undefined) return;

    const yanit = await firmaIst.patch(`/api/v1/firmalar/${String(firma.firma_id)}`, {
      data: { sektor_id: ilk.sektor_id },
    });

    expect(yanit.status()).toBe(200);
    expect(await yanit.json()).toMatchObject({ sektor_id: ilk.sektor_id, sektor_ad: ilk.ad });
  });

  test('TC-17.52 [N] var olmayan sektör 422: Seçilen sektör bulunamadı (AC-14.2)', async ({
    request,
    girisYapanBaglam,
  }) => {
    const { firma, govde: kayit } = await firmaOlustur(request);
    const firmaIst = await girisYapanBaglam({
      kullaniciAdi: kayit.kullanici_adi,
      sifre: kayit.sifre,
    });

    const yanit = await firmaIst.patch(`/api/v1/firmalar/${String(firma.firma_id)}`, {
      data: { sektor_id: 32000 },
    });

    await expectTemizHata(yanit, {
      durum: 422,
      kod: 'DOGRULAMA_HATASI',
      alan: { ad: 'sektor_id', mesaj: 'Seçilen sektör bulunamadı' },
    });
  });

  test('TC-17.53 [N] başka firmanın adı 409 ad (AC-14.3)', async ({
    request,
    girisYapanBaglam,
  }) => {
    const { firma, govde: kayit } = await firmaOlustur(request);
    const firmaIst = await girisYapanBaglam({
      kullaniciAdi: kayit.kullanici_adi,
      sifre: kayit.sifre,
    });

    const yanit = await firmaIst.patch(`/api/v1/firmalar/${String(firma.firma_id)}`, {
      data: { ad: SEED_FIRMA_AD },
    });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alan: { ad: 'ad', mesaj: 'Bu firma adı zaten kayıtlı' },
    });
  });

  test('TC-17.54 [N] sektör kaldırılamaz (sektor_id null): 422 (İK-39)', async ({
    request,
    girisYapanBaglam,
  }) => {
    const { firma, govde: kayit } = await firmaOlustur(request);
    const firmaIst = await girisYapanBaglam({
      kullaniciAdi: kayit.kullanici_adi,
      sifre: kayit.sifre,
    });

    const yanit = await firmaIst.patch(`/api/v1/firmalar/${String(firma.firma_id)}`, {
      data: { sektor_id: null },
    });

    await expectTemizHata(yanit, {
      durum: 422,
      kod: 'DOGRULAMA_HATASI',
      alan: { ad: 'sektor_id', mesaj: 'Sektör kaldırılamaz; listeden bir sektör seçin' },
    });
  });
});

test.describe('Firma pasifleştirme ve yeniden aktifleştirme (FR-38, NFR-05, NFR-06)', () => {
  test('TC-38.50 [P] aktif pozisyonlu firma pasifleşir; pozisyonlar kapanır, bekleyen başvurular reddedilir (DB kontrolü, İK-48/49)', async ({
    koordinator,
    veri,
  }) => {
    // Arrange: aktif pozisyonu ve beklemede başvurusu olan bir firma seçilir.
    const secilen = await veri.pasiflestirilebilirFirmaSec();

    const yanit = await koordinator.delete(`/api/v1/firmalar/${String(secilen.firmaId)}`);

    expect(yanit.status()).toBe(200);
    const govde = (await yanit.json()) as PasiflestirmeYaniti;
    expect(govde.firma.aktif_mi).toBe(false);
    expect(govde.etkilenen.pozisyon_pasiflesen).toBe(secilen.aktifPozisyon);
    expect(govde.etkilenen.basvuru_reddedilen).toBe(secilen.beklemedeBasvuru);
    expect(govde.etkilenen.pozisyon_pasiflesen).toBeGreaterThan(0);
    expect(govde.etkilenen.basvuru_reddedilen).toBeGreaterThan(0);

    // (DB kontrolü) API bu yan etkiyi göstermez: beklemede başvuru kalmadı, ret + sabit açıklama.
    const kalan = await veri.tek<{ bekleyen: number; sonradan_reddedilen: number }>(
      `SELECT count(*) FILTER (WHERE b.durum = 'beklemede')::int AS bekleyen,
              count(*) FILTER (WHERE b.durum = 'ret'
                                 AND b.karar_aciklama = 'Pozisyon kapatıldı')::int AS sonradan_reddedilen
         FROM basvuru b JOIN pozisyon p ON p.pozisyon_id = b.pozisyon_id
        WHERE p.firma_id = $1`,
      [secilen.firmaId],
    );
    expect(kalan.bekleyen).toBe(0);
    expect(kalan.sonradan_reddedilen).toBeGreaterThanOrEqual(secilen.beklemedeBasvuru);
  });

  test('TC-38.51 [P] yeniden aktifleştirme hesabı açar ama pozisyonları otomatik açmaz (DB kontrolü, İK-49)', async ({
    koordinator,
    veri,
  }) => {
    const secilen = await veri.pasiflestirilebilirFirmaSec();
    // Arrange: önce API ile pasifleştir (pozisyonlar kapanır).
    expect((await koordinator.delete(`/api/v1/firmalar/${String(secilen.firmaId)}`)).status()).toBe(
      200,
    );

    const yanit = await koordinator.post(`/api/v1/firmalar/${String(secilen.firmaId)}/aktiflestir`);

    expect(yanit.status()).toBe(200);
    expect(((await yanit.json()) as FirmaDto).aktif_mi).toBe(true);
    // (DB kontrolü) Pozisyonlar hâlâ pasif: firma kendisi yeniden açmalı.
    const { aktif } = await veri.tek<{ aktif: number }>(
      'SELECT count(*) FILTER (WHERE aktif_mi)::int AS aktif FROM pozisyon WHERE firma_id = $1',
      [secilen.firmaId],
    );
    expect(aktif).toBe(0);
  });

  test('TC-38.52 [P] ikinci DELETE idempotenttir: 200 ve etkilenen 0/0', async ({
    koordinator,
    veri,
  }) => {
    const secilen = await veri.pasiflestirilebilirFirmaSec();
    const yol = `/api/v1/firmalar/${String(secilen.firmaId)}`;
    expect((await koordinator.delete(yol)).status(), 'arrange: ilk pasifleştirme').toBe(200);

    const yanit = await koordinator.delete(yol);

    expect(yanit.status()).toBe(200);
    const govde = (await yanit.json()) as PasiflestirmeYaniti;
    expect(govde.firma.aktif_mi).toBe(false);
    expect(govde.etkilenen).toEqual({ pozisyon_pasiflesen: 0, basvuru_reddedilen: 0 });
  });

  test('TC-N06.50 [P] pasifleştirilen firma silinmez: GET 200 aktif_mi false ve aktif=false listesinde (NFR-06)', async ({
    koordinator,
    veri,
  }) => {
    const secilen = await veri.pasiflestirilebilirFirmaSec();
    expect((await koordinator.delete(`/api/v1/firmalar/${String(secilen.firmaId)}`)).status()).toBe(
      200,
    );

    const tekil = await koordinator.get(`/api/v1/firmalar/${String(secilen.firmaId)}`);
    const liste = await koordinator.get('/api/v1/firmalar?aktif=false&limit=100');

    expect(tekil.status()).toBe(200);
    expect(((await tekil.json()) as FirmaDto).aktif_mi).toBe(false);
    const sayfa = (await liste.json()) as { veri: FirmaDto[] };
    const bulunan = sayfa.veri.find((f) => f.firma_id === secilen.firmaId);
    expect(bulunan, 'pasif firma aktif=false listesinde görünmeli').toBeDefined();
    expect(sayfa.veri.every((f) => !f.aktif_mi)).toBe(true);
  });
});
