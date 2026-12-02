import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cikisYap,
  csrfTokeniAyarla,
  csrfTokeniVarMi,
  girisYap,
  istekYap,
  oturumDurumuGetir,
  oturumOlayiniDinle,
  sifreDegistir,
  type OturumIstekOlayi,
} from '../src/api/client';
import type { OturumDTO } from '../src/api/types';
import { ApiIstemciHatasi } from '../src/utils/hataMesajlari';

const TABAN = 'http://localhost:3000/api/v1';

function oturumDto(csrf = 'csrf-1'): OturumDTO {
  return {
    kullanici_id: 1,
    rol: 'firma',
    gorunen_ad: 'Test A.Ş.',
    ogrenci_id: null,
    firma_id: 1,
    koordinator_id: null,
    sifre_degistirilmeli: false,
    son_kullanma: '2026-12-02T17:30:00.000Z',
    csrf_token: csrf,
  };
}

function json(durum: number, govde: unknown): Response {
  return new Response(JSON.stringify(govde), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function hata(durum: number, kod: string): Response {
  return json(durum, { hata: { kod, mesaj: `${kod} mesajı`, alanlar: {} } });
}

function sahteFetch(...yanitlar: Response[]): ReturnType<typeof vi.fn> {
  const f = vi.fn();
  for (const y of yanitlar) f.mockResolvedValueOnce(y);
  vi.stubGlobal('fetch', f);
  return f;
}

function baslik(f: ReturnType<typeof vi.fn>, cagri: number, ad: string): string | undefined {
  const init = f.mock.calls[cagri]?.[1] as RequestInit;
  return (init.headers as Record<string, string>)[ad];
}

afterEach(() => {
  vi.unstubAllGlobals();
  csrfTokeniAyarla(null);
});

describe('CSRF başlığı', () => {
  it.each(['POST', 'PATCH', 'DELETE'] as const)(
    'token varken %s isteğinde eklenir',
    async (metot) => {
      csrfTokeniAyarla('tok-123');
      const f = sahteFetch(json(200, {}));
      await istekYap('/x', { method: metot, baseUrl: TABAN });
      expect(baslik(f, 0, 'X-CSRF-Token')).toBe('tok-123');
    },
  );

  it('GET isteğinde token olsa bile eklenmez', async () => {
    csrfTokeniAyarla('tok-123');
    const f = sahteFetch(json(200, {}));
    await istekYap('/x', { baseUrl: TABAN });
    expect(baslik(f, 0, 'X-CSRF-Token')).toBeUndefined();
  });

  it('token yokken (oturumsuz/geriye uyum) POST başlıksız gider', async () => {
    const f = sahteFetch(json(200, {}));
    await istekYap('/x', { method: 'POST', body: {}, baseUrl: TABAN });
    expect(baslik(f, 0, 'X-CSRF-Token')).toBeUndefined();
  });

  it('çerez aynı kökene gönderilir (credentials: same-origin)', async () => {
    const f = sahteFetch(json(200, {}));
    await istekYap('/x', { baseUrl: TABAN });
    expect((f.mock.calls[0]?.[1] as RequestInit).credentials).toBe('same-origin');
  });

  it('girişten sonra token bellekte tutulur ve sonraki yazmada gider; çıkışta silinir', async () => {
    const f = sahteFetch(
      json(200, oturumDto('giris-tok')),
      json(200, {}),
      new Response(null, { status: 204 }),
    );
    await girisYap({ kullanici_adi: 'a', sifre: 'b' });
    expect(baslik(f, 0, 'X-CSRF-Token')).toBeUndefined(); // giriş token'sız (oturumsuz uç)
    await istekYap('/x', { method: 'POST', body: {}, baseUrl: TABAN });
    expect(baslik(f, 1, 'X-CSRF-Token')).toBe('giris-tok');
    await cikisYap();
    expect(baslik(f, 2, 'X-CSRF-Token')).toBe('giris-tok'); // çıkış isteği token taşır
    expect(csrfTokeniVarMi()).toBe(false);
  });

  it('web depolarına (localStorage/sessionStorage) token yazılmaz', async () => {
    const depo = { setItem: vi.fn(), getItem: vi.fn() };
    vi.stubGlobal('localStorage', depo);
    vi.stubGlobal('sessionStorage', depo);
    sahteFetch(json(200, oturumDto('gizli')));
    await girisYap({ kullanici_adi: 'a', sifre: 'b' });
    expect(depo.setItem).not.toHaveBeenCalled();
  });

  it('şifre değişince token yenisiyle değişir', async () => {
    csrfTokeniAyarla('eski');
    const f = sahteFetch(json(200, oturumDto('yeni')), json(200, {}));
    await sifreDegistir({ mevcut_sifre: 'a', yeni_sifre: 'b', yeni_sifre_tekrar: 'b' });
    expect(baslik(f, 0, 'X-CSRF-Token')).toBe('eski');
    await istekYap('/x', { method: 'DELETE', baseUrl: TABAN });
    expect(baslik(f, 1, 'X-CSRF-Token')).toBe('yeni');
  });
});

describe('401 / 403 / 404 yönetimi', () => {
  function olaylariTopla(): { olaylar: OturumIstekOlayi[]; birak: () => void } {
    const olaylar: OturumIstekOlayi[] = [];
    const birak = oturumOlayiniDinle((o) => olaylar.push(o));
    return { olaylar, birak };
  }

  it('sıradan istekte 401: olay yayılır ve CSRF token temizlenir', async () => {
    csrfTokeniAyarla('tok');
    sahteFetch(hata(401, 'KIMLIK_DOGRULANMADI'));
    const { olaylar, birak } = olaylariTopla();
    await expect(istekYap('/x', { baseUrl: TABAN })).rejects.toBeInstanceOf(ApiIstemciHatasi);
    birak();
    expect(olaylar).toEqual(['oturumDustu']);
    expect(csrfTokeniVarMi()).toBe(false);
  });

  it('giriş 401 (GIRIS_BASARISIZ) oturum düştü olayı YAYMAZ, hata yüzeye çıkar', async () => {
    sahteFetch(hata(401, 'GIRIS_BASARISIZ'));
    const { olaylar, birak } = olaylariTopla();
    await expect(girisYap({ kullanici_adi: 'a', sifre: 'b' })).rejects.toMatchObject({
      httpDurum: 401,
      kod: 'GIRIS_BASARISIZ',
    });
    birak();
    expect(olaylar).toEqual([]);
  });

  it('403 SIFRE_DEGISTIRILMELI: olay yayılır', async () => {
    sahteFetch(hata(403, 'SIFRE_DEGISTIRILMELI'));
    const { olaylar, birak } = olaylariTopla();
    await expect(istekYap('/x', { baseUrl: TABAN })).rejects.toBeInstanceOf(ApiIstemciHatasi);
    birak();
    expect(olaylar).toEqual(['sifreDegisimiGerekli']);
  });

  it('403 YETKISIZ: olay yok; hata sunucunun anlamlı mesajıyla yüzeye çıkar', async () => {
    csrfTokeniAyarla('tok');
    sahteFetch(hata(403, 'YETKISIZ'));
    const { olaylar, birak } = olaylariTopla();
    await expect(istekYap('/x', { baseUrl: TABAN })).rejects.toMatchObject({
      httpDurum: 403,
      kod: 'YETKISIZ',
      message: 'YETKISIZ mesajı',
    });
    birak();
    expect(olaylar).toEqual([]);
    expect(csrfTokeniVarMi()).toBe(true);
  });

  it('403 CSRF_GECERSIZ: token ben ile yenilenir, istek bir kez tekrarlanır', async () => {
    csrfTokeniAyarla('eski');
    const f = sahteFetch(
      hata(403, 'CSRF_GECERSIZ'),
      json(200, oturumDto('taze')),
      json(200, { tamam: true }),
    );
    const sonuc = await istekYap<{ tamam: boolean }>('/x', {
      method: 'POST',
      body: {},
      baseUrl: TABAN,
    });
    expect(sonuc.tamam).toBe(true);
    expect(f).toHaveBeenCalledTimes(3);
    expect(baslik(f, 0, 'X-CSRF-Token')).toBe('eski');
    expect(baslik(f, 2, 'X-CSRF-Token')).toBe('taze');
  });

  it('CSRF tekrarı da başarısızsa döngüye girmez (en fazla 3 çağrı)', async () => {
    csrfTokeniAyarla('eski');
    const f = sahteFetch(
      hata(403, 'CSRF_GECERSIZ'),
      json(200, oturumDto('taze')),
      hata(403, 'CSRF_GECERSIZ'),
    );
    await expect(
      istekYap('/x', { method: 'POST', body: {}, baseUrl: TABAN }),
    ).rejects.toMatchObject({ kod: 'CSRF_GECERSIZ' });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('token yokken CSRF_GECERSIZ yenileme denemez', async () => {
    const f = sahteFetch(hata(403, 'CSRF_GECERSIZ'));
    await expect(istekYap('/x', { method: 'POST', baseUrl: TABAN })).rejects.toBeInstanceOf(
      ApiIstemciHatasi,
    );
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('oturumDurumuGetir: 200 → oturum ve token ayarlanır', async () => {
    sahteFetch(json(200, oturumDto('ben-tok')));
    const s = await oturumDurumuGetir();
    expect(s.tur).toBe('oturum');
    expect(csrfTokeniVarMi()).toBe(true);
  });

  it('oturumDurumuGetir: 401 → oturumYok (olay yayılmaz)', async () => {
    sahteFetch(hata(401, 'KIMLIK_DOGRULANMADI'));
    const { olaylar, birak } = olaylariTopla();
    expect(await oturumDurumuGetir()).toEqual({ tur: 'oturumYok' });
    birak();
    expect(olaylar).toEqual([]);
  });

  it('oturumDurumuGetir: 404 (API gövdeli) → uclarYok', async () => {
    sahteFetch(hata(404, 'YOL_BULUNAMADI'));
    expect(await oturumDurumuGetir()).toEqual({ tur: 'uclarYok' });
  });

  it('oturumDurumuGetir: 404 (JSON olmayan gövde) → uclarYok', async () => {
    sahteFetch(new Response('Not Found', { status: 404 }));
    expect(await oturumDurumuGetir()).toEqual({ tur: 'uclarYok' });
  });

  it('oturumDurumuGetir: 500 ve ağ hatası → hata', async () => {
    sahteFetch(hata(500, 'SUNUCU_HATASI'));
    expect((await oturumDurumuGetir()).tur).toBe('hata');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect((await oturumDurumuGetir()).tur).toBe('hata');
  });

  it('çıkış: 401 yutulur ve token silinir; 500 yüzeye çıkar', async () => {
    csrfTokeniAyarla('tok');
    sahteFetch(hata(401, 'KIMLIK_DOGRULANMADI'));
    await expect(cikisYap()).resolves.toBeUndefined();
    expect(csrfTokeniVarMi()).toBe(false);

    csrfTokeniAyarla('tok');
    sahteFetch(hata(500, 'SUNUCU_HATASI'));
    await expect(cikisYap()).rejects.toBeInstanceOf(ApiIstemciHatasi);
    expect(csrfTokeniVarMi()).toBe(true);
  });

  it('çıkış CSRF_GECERSIZ: token yenilenip tekrarlanır ve başarılı olursa yerel durum silinir', async () => {
    csrfTokeniAyarla('eski');
    const f = sahteFetch(hata(403, 'CSRF_GECERSIZ'), json(200, oturumDto('taze')), json(200, {}));
    await expect(cikisYap()).resolves.toBeUndefined();
    expect(f).toHaveBeenCalledTimes(3);
    expect(baslik(f, 2, 'X-CSRF-Token')).toBe('taze');
    expect(csrfTokeniVarMi()).toBe(false);
  });

  it('çıkış CSRF_GECERSIZ sonrası /oturum/ben 401: oturum yok, çıkış başarılı sayılır', async () => {
    csrfTokeniAyarla('eski');
    const f = sahteFetch(hata(403, 'CSRF_GECERSIZ'), hata(401, 'KIMLIK_DOGRULANMADI'));
    await expect(cikisYap()).resolves.toBeUndefined();
    expect(f).toHaveBeenCalledTimes(2);
    expect(csrfTokeniVarMi()).toBe(false);
  });

  it('çıkış tekrar 403 alırsa hata fırlatır ve yerel durum SİLİNMEZ', async () => {
    csrfTokeniAyarla('eski');
    sahteFetch(
      hata(403, 'CSRF_GECERSIZ'),
      json(200, oturumDto('taze')),
      hata(403, 'CSRF_GECERSIZ'),
    );
    await expect(cikisYap()).rejects.toBeInstanceOf(ApiIstemciHatasi);
    expect(csrfTokeniVarMi()).toBe(true);
  });
});
