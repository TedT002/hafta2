import { afterEach, describe, expect, it, vi } from 'vitest';
import { istekYap } from '../src/api/client';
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
