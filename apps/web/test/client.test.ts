import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  istekYap,
  kategorileriGetir,
  ogrencileriFiltrele,
  pozisyonGetir,
  pozisyonlariAra,
  pozisyonSehirleriniGetir,
  saglikKontrol,
  sektorBeklentisiGetir,
  sektorKarsilastirmasiGetir,
  sektorleriGetir,
  talepRaporunuGetir,
} from '../src/api/client';
import { ApiIstemciHatasi } from '../src/utils/hataMesajlari';

describe('istekYap', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('başarılı JSON yanıtını döndürür', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ durum: 'ok', veritabani: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const sonuc = await istekYap<{ durum: string }>('/health', {
      baseUrl: 'http://localhost:3000/api/v1',
    });
    expect(sonuc.durum).toBe('ok');
  });

  it('204 No Content yanıtında undefined döndürür', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

    await expect(
      istekYap<undefined>('/yetkinlikler/1', {
        method: 'DELETE',
        baseUrl: 'http://localhost:3000/api/v1',
      }),
    ).resolves.toBeUndefined();
  });

  it('422 doğrulama hatasında alan hatalarını ApiIstemciHatasi olarak fırlatır', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hata: {
              kod: 'DOGRULAMA_HATASI',
              mesaj: 'Gönderilen alanlarda hata var.',
              alanlar: { ad: 'Bu alan zorunludur.' },
            },
          }),
          { status: 422, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(
      istekYap('/yetkinlikler', {
        method: 'POST',
        body: {},
        baseUrl: 'http://localhost:3000/api/v1',
      }),
    ).rejects.toMatchObject({
      httpDurum: 422,
      kod: 'DOGRULAMA_HATASI',
      alanlar: { ad: 'Bu alan zorunludur.' },
    });
  });

  it('ağ hatasında AG_HATASI kodlu ApiIstemciHatasi fırlatır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    try {
      await istekYap('/health', { baseUrl: 'http://localhost:3000/api/v1' });
      expect.fail('Hata fırlatılmalıydı');
    } catch (hata) {
      expect(hata).toBeInstanceOf(ApiIstemciHatasi);
      expect((hata as ApiIstemciHatasi).kod).toBe('AG_HATASI');
      expect((hata as ApiIstemciHatasi).agHatasiMi).toBe(true);
    }
  });
});

describe('sözlük uçları', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // API gerçekte `{ veri: [...] }` zarfı döndürür; istemci düz dizi vermelidir.
  it('sektorleriGetir zarfı açıp diziyi döndürür', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ veri: [{ id: 1, ad: 'Yazılım' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const sonuc = await sektorleriGetir();
    expect(Array.isArray(sonuc)).toBe(true);
    expect(sonuc).toHaveLength(1);
  });

  it('kategorileriGetir zarfı açıp diziyi döndürür', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ veri: [{ id: 1, ad: 'Teknik' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const sonuc = await kategorileriGetir();
    expect(Array.isArray(sonuc)).toBe(true);
    expect(sonuc).toHaveLength(1);
  });
});

describe('P2-11 istemci fonksiyonları', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonYanit(govde: unknown, durum = 200): Response {
    return new Response(JSON.stringify(govde), {
      status: durum,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function sahteFetch(govde: unknown, durum = 200): ReturnType<typeof vi.fn> {
    const sahte = vi.fn().mockResolvedValue(jsonYanit(govde, durum));
    vi.stubGlobal('fetch', sahte);
    return sahte;
  }

  function cagrilanUrl(sahte: ReturnType<typeof vi.fn>): string {
    return (sahte.mock.calls[0] as [string])[0];
  }

  it('pozisyonlariAra tanımsız ve boş parametreleri eklemez', async () => {
    const sahte = sahteFetch({ veri: [], sayfalama: { limit: 20, offset: 0, toplam: 0 } });
    await pozisyonlariAra({ sektor_id: 1, ara: '', sehir: undefined, limit: 20, offset: 0 });
    expect(cagrilanUrl(sahte)).toBe('/api/v1/pozisyonlar?limit=20&offset=0&sektor_id=1');
  });

  it('pozisyonlariAra tüm filtreleri sözleşmedeki adlarla gönderir', async () => {
    const sahte = sahteFetch({ veri: [], sayfalama: { limit: 20, offset: 0, toplam: 0 } });
    await pozisyonlariAra({
      firma_id: 5,
      yetkinlik_id: 8,
      seviye_id: 2,
      calisma_sekli: 'hibrit',
      pozisyon_turu: 'staj',
      sehir: 'İstanbul',
    });
    const url = new URL(cagrilanUrl(sahte), 'http://x');
    expect(url.pathname).toBe('/api/v1/pozisyonlar');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      firma_id: '5',
      yetkinlik_id: '8',
      seviye_id: '2',
      calisma_sekli: 'hibrit',
      pozisyon_turu: 'staj',
      sehir: 'İstanbul',
    });
  });

  it('pozisyonlariAra yanıtı { veri, sayfalama } olarak geçirir', async () => {
    sahteFetch({ veri: [{ pozisyon_id: 1 }], sayfalama: { limit: 20, offset: 0, toplam: 1 } });
    const sonuc = await pozisyonlariAra({});
    expect(sonuc.veri).toHaveLength(1);
    expect(sonuc.sayfalama.toplam).toBe(1);
  });

  it('pozisyonSehirleriniGetir zarfı açıp düz string dizisi verir', async () => {
    const sahte = sahteFetch({ veri: ['Ankara', 'İzmir'] });
    await expect(pozisyonSehirleriniGetir()).resolves.toEqual(['Ankara', 'İzmir']);
    expect(cagrilanUrl(sahte)).toBe('/api/v1/pozisyonlar/sehirler');
  });

  it('pozisyonGetir doğru yolu çağırır ve 404 için ApiIstemciHatasi fırlatır', async () => {
    const sahte = sahteFetch(
      { hata: { kod: 'KAYIT_BULUNAMADI', mesaj: 'Pozisyon bulunamadı' } },
      404,
    );
    await expect(pozisyonGetir(44)).rejects.toMatchObject({
      httpDurum: 404,
      kod: 'KAYIT_BULUNAMADI',
    });
    await expect(pozisyonGetir(44)).rejects.toBeInstanceOf(ApiIstemciHatasi);
    expect(cagrilanUrl(sahte)).toBe('/api/v1/pozisyonlar/44');
  });

  it('ogrencileriFiltrele parametreleri sözleşmedeki adlarla gönderir', async () => {
    const sahte = sahteFetch({ veri: [], sayfalama: { limit: 20, offset: 0, toplam: 0 } });
    // koordinator_id tipten kaldırıldı; zorla geçirilse bile istekte yer almaz (oturumdan gelir).
    await ogrencileriFiltrele({
      ...({ koordinator_id: 2 } as object),
      yetkinlik_id: 17,
      min_seviye_id: 2,
      min_onay_duzeyi_id: 2,
      ara: undefined,
    });
    const url = new URL(cagrilanUrl(sahte), 'http://x');
    expect(url.pathname).toBe('/api/v1/ogrenciler');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      yetkinlik_id: '17',
      min_seviye_id: '2',
      min_onay_duzeyi_id: '2',
    });
  });

  it('ogrencileriFiltrele 422 alan hatalarını taşır', async () => {
    sahteFetch(
      {
        hata: {
          kod: 'DOGRULAMA_HATASI',
          mesaj: 'Gönderilen alanlarda hata var.',
          alanlar: { min_seviye_id: 'Önce bir yetkinlik seçilmelidir' },
        },
      },
      422,
    );
    await expect(ogrencileriFiltrele({ min_seviye_id: 2 })).rejects.toMatchObject({
      httpDurum: 422,
      alanlar: { min_seviye_id: 'Önce bir yetkinlik seçilmelidir' },
    });
  });

  it('sektorBeklentisiGetir yolu üretir ve bilgi alanını olduğu gibi geçirir', async () => {
    const govde = {
      sektor: { sektor_id: 8, ad: 'Telekomünikasyon' },
      aktif_pozisyon_sayisi: 0,
      esik_yuzde: 30,
      veri: [],
      bilgi: { kod: 'AKTIF_POZISYON_YOK', mesaj: 'Bu sektörde aktif pozisyon bulunmuyor.' },
    };
    const sahte = sahteFetch(govde);
    await expect(sektorBeklentisiGetir(8)).resolves.toEqual(govde);
    expect(cagrilanUrl(sahte)).toBe('/api/v1/sektorler/8/beklenti');
  });

  it('sektorBeklentisiGetir 404 için ApiIstemciHatasi fırlatır', async () => {
    sahteFetch({ hata: { kod: 'KAYIT_BULUNAMADI', mesaj: 'Sektör bulunamadı' } }, 404);
    await expect(sektorBeklentisiGetir(99)).rejects.toMatchObject({
      httpDurum: 404,
      kod: 'KAYIT_BULUNAMADI',
      message: 'Sektör bulunamadı',
    });
  });

  it('sektorKarsilastirmasiGetir iç içe yolu üretir ve özet/satırları geçirir', async () => {
    const govde = {
      ogrenci: { ogrenci_id: 1, ad: 'Ece', soyad: 'Yalçınkaya', aktif_mi: true },
      sektor: { sektor_id: 1, ad: 'Yazılım' },
      aktif_pozisyon_sayisi: 20,
      esik_yuzde: 30,
      ozet: { toplam: 4, karsilanan: 3, seviye_yetersiz: 0, eksik: 1 },
      veri: [
        {
          yetkinlik_id: 39,
          yetkinlik: 'Docker',
          pozisyon_orani: 30,
          beklenen_seviye: 'Başlangıç',
          ogrenci_seviyesi: null,
          onay_duzeyi: null,
          sonuc: 'Eksik',
        },
      ],
      bilgi: null,
    };
    const sahte = sahteFetch(govde);
    const sonuc = await sektorKarsilastirmasiGetir(1, 1);
    expect(cagrilanUrl(sahte)).toBe('/api/v1/ogrenciler/1/sektorler/1/karsilastirma');
    expect(sonuc.ozet.karsilanan).toBe(3);
    expect(sonuc.veri[0]?.ogrenci_seviyesi).toBeNull();
    expect(sonuc.bilgi).toBeNull();
  });

  it('sektorKarsilastirmasiGetir 404 (öğrenci yok) için ApiIstemciHatasi fırlatır', async () => {
    sahteFetch({ hata: { kod: 'KAYIT_BULUNAMADI', mesaj: 'Öğrenci bulunamadı' } }, 404);
    const hata: unknown = await sektorKarsilastirmasiGetir(999, 1).catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(ApiIstemciHatasi);
    expect(hata).toMatchObject({ httpDurum: 404, message: 'Öğrenci bulunamadı' });
  });

  it('talepRaporunuGetir sektör verilmezse sektor_id göndermez', async () => {
    const sahte = sahteFetch({
      kapsam: { sektor: null, aktif_pozisyon_sayisi: 94 },
      veri: [],
      bilgi: null,
    });
    const sonuc = await talepRaporunuGetir(undefined);
    expect(cagrilanUrl(sahte)).toBe('/api/v1/raporlar/en-cok-talep-edilen-yetkinlikler');
    expect(sonuc.kapsam.sektor).toBeNull();
  });

  it('talepRaporunuGetir sektor_id gönderir ve bilgi alanını olduğu gibi geçirir', async () => {
    const bilgi = {
      kod: 'YETKINLIK_BEKLENTISI_YOK',
      mesaj: 'Kapsamdaki aktif pozisyonlarda tanımlı yetkinlik beklentisi bulunmuyor.',
    };
    const sahte = sahteFetch({
      kapsam: { sektor: { sektor_id: 1, ad: 'Yazılım' }, aktif_pozisyon_sayisi: 20 },
      veri: [],
      bilgi,
    });
    const sonuc = await talepRaporunuGetir(1);
    expect(cagrilanUrl(sahte)).toBe(
      '/api/v1/raporlar/en-cok-talep-edilen-yetkinlikler?sektor_id=1',
    );
    expect(sonuc.bilgi).toEqual(bilgi);
  });

  it('talepRaporunuGetir 422 alan hatasını taşır', async () => {
    sahteFetch(
      {
        hata: {
          kod: 'DOGRULAMA_HATASI',
          mesaj: 'Gönderilen alanlarda hata var.',
          alanlar: { sektor_id: 'Seçilen sektör bulunamadı' },
        },
      },
      422,
    );
    await expect(talepRaporunuGetir(999)).rejects.toMatchObject({
      httpDurum: 422,
      alanlar: { sektor_id: 'Seçilen sektör bulunamadı' },
    });
  });
});

describe('saglikKontrol', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonYanit(govde: unknown, durum: number): Response {
    return new Response(JSON.stringify(govde), {
      status: durum,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  it('200 yanıtını döndürür', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonYanit({ durum: 'ok', veritabani: 'ok' }, 200)),
    );
    await expect(saglikKontrol()).resolves.toEqual({ durum: 'ok', veritabani: 'ok' });
  });

  it('veri tabanı kapalıyken 503 gövdesini hata değil yanıt olarak işler', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonYanit({ durum: 'hata', veritabani: 'erisilemiyor' }, 503)),
    );
    await expect(saglikKontrol()).resolves.toEqual({ durum: 'hata', veritabani: 'erisilemiyor' });
  });

  it('ağ hatasında AG_HATASI fırlatır (API ulaşılamaz)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(saglikKontrol()).rejects.toMatchObject({ kod: 'AG_HATASI', agHatasiMi: true });
  });

  it('beklenmeyen 503 gövdesi (ör. ara sunucu) hata olarak kalır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonYanit({ mesaj: 'bakımda' }, 503)));
    await expect(saglikKontrol()).rejects.toBeInstanceOf(ApiIstemciHatasi);
  });

  it('503 ile gelen ApiHataYaniti kendi koduyla fırlatılır', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonYanit(
            { hata: { kod: 'VERITABANI_ERISILEMIYOR', mesaj: 'Veri tabanına erişilemiyor' } },
            503,
          ),
        ),
    );
    await expect(saglikKontrol()).rejects.toMatchObject({ kod: 'VERITABANI_ERISILEMIYOR' });
  });

  it('HTTP durum kodu kullanıcı mesajına sızmaz', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 500 })));
    const hata: unknown = await saglikKontrol().catch((e: unknown) => e);
    expect((hata as ApiIstemciHatasi).message).not.toMatch(/HTTP/);
  });
});
