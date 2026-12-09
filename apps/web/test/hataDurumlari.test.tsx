// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/api/client', () => ({
  saglikKontrol: vi.fn(),
  kategorileriGetir: vi.fn(),
  yetkinlikleriListele: vi.fn(),
  firmalariListele: vi.fn(),
  firmaGetir: vi.fn(),
  sektorleriGetir: vi.fn(),
  firmaPasiflestir: vi.fn(),
  firmaGuncelle: vi.fn(),
  stajlariListele: vi.fn(),
  ogrencileriFiltrele: vi.fn(),
}));
const oturumSonlandi = vi.fn();
vi.mock('../src/oturum/OturumBaglami', () => ({
  useAktifOturum: () => null,
  useOturum: () => ({ oturumSonlandi, giris: vi.fn() }),
}));

import {
  firmaGetir,
  firmaPasiflestir,
  firmalariListele,
  kategorileriGetir,
  ogrencileriFiltrele,
  saglikKontrol,
  sektorleriGetir,
  stajlariListele,
  yetkinlikleriListele,
} from '../src/api/client';
import { KendiFirmaPaneli } from '../src/components/KendiFirmaPaneli';
import { GirisSayfasi } from '../src/pages/GirisSayfasi';
import { OgrenciAkisiSayfasi } from '../src/pages/OgrenciAkisiSayfasi';
import { OgrenciFiltreSayfasi } from '../src/pages/OgrenciFiltreSayfasi';
import { ApiIstemciHatasi } from '../src/utils/hataMesajlari';
import { oturumGecisi } from '../src/utils/oturum';

const stajlarMock = vi.mocked(stajlariListele);
const BOS = { veri: [], sayfalama: { limit: 10, offset: 0, toplam: 0 } };

beforeEach(() => {
  vi.mocked(saglikKontrol).mockResolvedValue({ durum: 'ok', veritabani: 'ok' } as never);
  vi.mocked(kategorileriGetir).mockResolvedValue([]);
  vi.mocked(yetkinlikleriListele).mockResolvedValue(BOS);
  vi.mocked(firmalariListele).mockResolvedValue(BOS);
  // Koordinatörün öğrenci seçim listesi (Öğrenci Akışı, Adım 3).
  vi.mocked(ogrencileriFiltrele).mockResolvedValue({
    veri: [
      {
        ogrenci_id: 1,
        ogrenci_no: '2020',
        ad: 'Ayşe',
        soyad: 'Yılmaz',
        bolum: 'Bilgisayar Mühendisliği',
        sinif: 4,
      },
    ],
    sayfalama: { limit: 100, offset: 0, toplam: 1 },
  } as never);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('OgrenciAkisiSayfasi: staj sorgusu', () => {
  it('hata gelince önceki öğrencinin stajları ekrandan kalkar', async () => {
    const user = userEvent.setup();
    stajlarMock.mockResolvedValueOnce({
      veri: [
        {
          staj_id: 42,
          durum: 'planlandi',
          baslangic_tarihi: '2026-07-01',
          bitis_tarihi: null,
          basvuru: { basvuru_id: 1, karar_tarihi: '2026-06-01' },
          ogrenci: { ogrenci_id: 1, ad: 'Ayşe', soyad: 'Yılmaz', ogrenci_no: '2020' },
          pozisyon: { pozisyon_id: 1, baslik: 'Yazılım Stajyeri' },
          firma: { firma_id: 1, ad: 'Acme' },
        },
      ],
      sayfalama: { limit: 10, offset: 0, toplam: 1 },
    });
    render(<OgrenciAkisiSayfasi />);
    // Liste yüklenince ilk öğrenci önceden seçilir.
    await screen.findByRole('option', { name: 'Ayşe Yılmaz — 2020' });
    const dugme = await screen.findByRole('button', { name: 'Stajlarımı Getir' });
    await user.click(dugme);
    expect(await screen.findByText(/Yazılım Stajyeri/)).toBeTruthy();

    stajlarMock.mockRejectedValueOnce(
      new ApiIstemciHatasi({ httpDurum: 500, kod: 'SUNUCU_HATASI', mesaj: 'Sunucu hatası' }),
    );
    await user.click(screen.getByRole('button', { name: 'Stajlarımı Getir' }));

    await waitFor(() => {
      expect(screen.queryByText(/Yazılım Stajyeri/)).toBeNull();
    });
  });

  it('koordinatör listeden seçtiği öğrencinin kimliğiyle sorgular (staj kimliğiyle değil)', async () => {
    const user = userEvent.setup();
    vi.mocked(ogrencileriFiltrele).mockResolvedValueOnce({
      veri: [
        { ogrenci_id: 1, ogrenci_no: '2020', ad: 'Ayşe', soyad: 'Yılmaz', bolum: 'BM', sinif: 4 },
        {
          ogrenci_id: 105,
          ogrenci_no: '20240105',
          ad: 'Seda',
          soyad: 'Gündoğdu',
          bolum: 'BM',
          sinif: 3,
        },
      ],
      sayfalama: { limit: 100, offset: 0, toplam: 2 },
    } as never);
    stajlarMock.mockResolvedValueOnce(BOS);
    render(<OgrenciAkisiSayfasi />);
    await screen.findByRole('option', { name: 'Seda Gündoğdu — 20240105' });

    await user.selectOptions(screen.getByLabelText('Öğrenci'), '105');
    await user.click(screen.getByRole('button', { name: 'Stajlarımı Getir' }));

    await waitFor(() => {
      expect(stajlarMock).toHaveBeenCalledWith(
        expect.objectContaining({ ogrenci_id: 105 }),
        expect.anything(),
      );
    });
  });

  it('öğrenci seçimi kaldırılınca süren istek iptal edilir', async () => {
    const user = userEvent.setup();
    let istekSinyali: AbortSignal | undefined;
    // Hiç çözülmeyen istek: "süren istek" durumunu taklit eder.
    stajlarMock.mockImplementationOnce((_p, signal) => {
      istekSinyali = signal;
      return new Promise(() => undefined);
    });
    render(<OgrenciAkisiSayfasi />);
    await screen.findByRole('option', { name: 'Ayşe Yılmaz — 2020' });
    await user.click(await screen.findByRole('button', { name: 'Stajlarımı Getir' }));
    await waitFor(() => {
      expect(istekSinyali).toBeDefined();
    });

    const kimlik = screen.getByLabelText('Öğrenci');
    await user.selectOptions(kimlik, '');
    // Düğme sorgu sürerken devre dışıdır; formu doğrudan göndererek savunmacı dalı sınarız.
    const form = kimlik.closest('form');
    if (form === null) throw new Error('form bulunamadı');
    fireEvent.submit(form);

    expect(istekSinyali?.aborted).toBe(true);
  });
});

describe('OgrenciFiltreSayfasi: alan hatası', () => {
  it('yalnızca alan hatası varsa kapalı filtre paneli açılır', async () => {
    ogrencileriFiltrele_hata();
    render(<OgrenciFiltreSayfasi />);
    const panelDugmesi = await screen.findByRole('button', { name: 'Filtreler' });
    await waitFor(() => {
      expect(panelDugmesi.getAttribute('aria-expanded')).toBe('true');
    });
  });
});

function ogrencileriFiltrele_hata(): void {
  vi.mocked(ogrencileriFiltrele).mockRejectedValue(
    new ApiIstemciHatasi({
      httpDurum: 422,
      kod: 'DOGRULAMA_HATASI',
      mesaj: 'Doğrulama hatası',
      alanlar: { ara: 'Arama metni geçersiz.' },
    }),
  );
}

describe('Firma kendini pasifleştirince oturum nedeni', () => {
  it('KendiFirmaPaneli oturumu "firmaPasiflestirildi" nedeniyle sonlandırır', async () => {
    const user = userEvent.setup();
    vi.mocked(firmaGetir).mockResolvedValue({
      firma_id: 5,
      ad: 'Acme',
      sehir: null,
      web_sitesi: null,
      aciklama: null,
      sektor_id: null,
      sektor_ad: null,
      aktif_mi: true,
    });
    vi.mocked(sektorleriGetir).mockResolvedValue([]);
    vi.mocked(firmaPasiflestir).mockResolvedValue({} as never);
    render(<KendiFirmaPaneli firmaId={5} />);

    await user.click(await screen.findByRole('button', { name: 'Firma hesabımı pasifleştir' }));
    await user.click(screen.getByRole('button', { name: 'Pasifleştir' }));

    await waitFor(() => {
      expect(oturumSonlandi).toHaveBeenCalledWith('firmaPasiflestirildi');
    });
  });

  it('durum makinesi nedeni taşır; nedensiz akış değişmez', () => {
    const oturumlu = {
      tur: 'oturumlu' as const,
      oturum: {
        kullanici_id: 1,
        rol: 'firma' as const,
        gorunen_ad: 'Acme',
        ogrenci_id: null,
        firma_id: 5,
        koordinator_id: null,
        sifre_degistirilmeli: false,
        son_kullanma: '',
        csrf_token: '',
      },
    };
    expect(oturumGecisi(oturumlu, { tur: 'oturumDustu', neden: 'firmaPasiflestirildi' })).toEqual({
      tur: 'oturumsuz',
      sonlandi: true,
      neden: 'firmaPasiflestirildi',
    });
    expect(oturumGecisi(oturumlu, { tur: 'oturumDustu' })).toEqual({
      tur: 'oturumsuz',
      sonlandi: true,
    });
  });

  it('giriş ekranı nedene göre doğru mesajı gösterir', () => {
    const { unmount } = render(<GirisSayfasi sonlandi neden="firmaPasiflestirildi" />);
    expect(screen.getByText('Firma hesabınız pasifleştirildi.')).toBeTruthy();
    expect(screen.queryByText(/Oturumunuz sona erdi/)).toBeNull();
    unmount();

    render(<GirisSayfasi sonlandi />);
    expect(screen.getByText(/Oturumunuz sona erdi/)).toBeTruthy();
  });
});
