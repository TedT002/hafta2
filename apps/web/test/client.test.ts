import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  istekYap,
  kategorileriGetir,
  ogrencileriFiltrele,
  pozisyonGetir,
  pozisyonlariAra,
  pozisyonSehirleriniGetir,
  sektorleriGetir,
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
    await ogrencileriFiltrele({
      koordinator_id: 2,
      yetkinlik_id: 17,
      min_seviye_id: 2,
      min_onay_duzeyi_id: 2,
      ara: undefined,
    });
    const url = new URL(cagrilanUrl(sahte), 'http://x');
    expect(url.pathname).toBe('/api/v1/ogrenciler');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      koordinator_id: '2',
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
});
