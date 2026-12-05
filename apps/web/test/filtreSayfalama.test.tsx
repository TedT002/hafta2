// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Ağ katmanı ve oturum bağlamı taklit edilir: test yalnızca sayfanın HANGİ filtreyle istek attığını
// doğrular (gerçek HTTP yok).
vi.mock('../src/api/client', () => ({
  stajlariListele: vi.fn(),
  stajOlustur: vi.fn(),
  stajGuncelle: vi.fn(),
  yetkinlikleriListele: vi.fn(),
  kategorileriGetir: vi.fn(),
  yetkinlikOlustur: vi.fn(),
  yetkinlikGuncelle: vi.fn(),
  yetkinlikSil: vi.fn(),
}));
vi.mock('../src/oturum/OturumBaglami', () => ({
  useAktifOturum: () => null,
  useOturum: () => ({ oturumSonlandi: vi.fn() }),
}));

import { kategorileriGetir, stajlariListele, yetkinlikleriListele } from '../src/api/client';
import { StajlarSayfasi } from '../src/pages/StajlarSayfasi';
import { YetkinliklerSayfasi } from '../src/pages/YetkinliklerSayfasi';

const stajlarMock = vi.mocked(stajlariListele);
const yetkinliklerMock = vi.mocked(yetkinlikleriListele);

// Toplam 25 kayıt: "Sonraki" düğmesi etkin olsun.
const SAYFALAMA = { limit: 10, offset: 0, toplam: 25 };

beforeEach(() => {
  stajlarMock.mockResolvedValue({ veri: [], sayfalama: SAYFALAMA });
  yetkinliklerMock.mockResolvedValue({ veri: [], sayfalama: SAYFALAMA });
  vi.mocked(kategorileriGetir).mockResolvedValue([
    { kategori_id: 1, ad: 'Yazılım' },
    { kategori_id: 2, ad: 'Tasarım' },
  ]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function sonCagri(m: typeof stajlarMock | typeof yetkinliklerMock): Record<string, unknown> {
  const cagrilar = m.mock.calls;
  return cagrilar[cagrilar.length - 1]?.[0] as Record<string, unknown>;
}

describe('StajlarSayfasi: sayfalama UYGULANAN filtreyi kullanır', () => {
  it('Filtrele’ye basılmamış taslak seçim sayfalama isteğine sızmaz', async () => {
    const user = userEvent.setup();
    render(<StajlarSayfasi />);
    const durum = await screen.findByLabelText('Durum');

    await user.selectOptions(durum, 'planlandi');
    await user.click(screen.getByRole('button', { name: 'Filtrele' }));
    await waitFor(() => {
      expect(sonCagri(stajlarMock)).toMatchObject({ durum: 'planlandi', offset: 0 });
    });

    // Taslak değişir ama Filtrele'ye basılmaz.
    await user.selectOptions(durum, 'iptal');
    await user.click(screen.getByRole('button', { name: 'Sonraki' }));

    await waitFor(() => {
      expect(sonCagri(stajlarMock)).toMatchObject({ durum: 'planlandi', offset: 10 });
    });
  });

  it('Temizle uygulanan filtreyi sıfırlar; sonraki sayfa filtresiz gelir', async () => {
    const user = userEvent.setup();
    render(<StajlarSayfasi />);
    const durum = await screen.findByLabelText('Durum');
    await user.selectOptions(durum, 'iptal');
    await user.click(screen.getByRole('button', { name: 'Filtrele' }));
    await user.click(screen.getByRole('button', { name: 'Temizle' }));
    await user.click(screen.getByRole('button', { name: 'Sonraki' }));

    await waitFor(() => {
      expect(sonCagri(stajlarMock)).toMatchObject({ durum: undefined, offset: 10 });
    });
  });
});

describe('YetkinliklerSayfasi: sayfalama, yenileme ve Tekrar Dene UYGULANAN filtreyi kullanır', () => {
  it('Filtrele’ye basılmamış arama metni sayfalama isteğine sızmaz', async () => {
    const user = userEvent.setup();
    render(<YetkinliklerSayfasi />);
    const ara = await screen.findByLabelText('Arama');

    await user.type(ara, 'react');
    await user.click(screen.getByRole('button', { name: 'Filtrele' }));
    await waitFor(() => {
      expect(sonCagri(yetkinliklerMock)).toMatchObject({ ara: 'react', offset: 0 });
    });

    await user.clear(ara);
    await user.type(ara, 'python'); // taslak: Filtrele'ye basılmadı
    await user.click(screen.getByRole('button', { name: 'Sonraki' }));

    await waitFor(() => {
      expect(sonCagri(yetkinliklerMock)).toMatchObject({ ara: 'react', offset: 10 });
    });
  });

  it('Tekrar Dene taslağı değil uygulanan filtreyi kullanır', async () => {
    const user = userEvent.setup();
    render(<YetkinliklerSayfasi />);
    const ara = await screen.findByLabelText('Arama');
    await user.type(ara, 'react');
    await user.click(screen.getByRole('button', { name: 'Filtrele' }));

    await user.clear(ara);
    await user.type(ara, 'taslak'); // Filtrele'ye basılmadı
    yetkinliklerMock.mockRejectedValueOnce(new Error('ağ koptu'));
    await user.click(screen.getByRole('button', { name: 'Sonraki' }));
    // Başarısız sayfa state'e yazılmadığından yenileme mevcut (0) offset'ten yapılır.
    await user.click(await screen.findByRole('button', { name: /Tekrar/ }));

    await waitFor(() => {
      expect(sonCagri(yetkinliklerMock)).toMatchObject({ ara: 'react', offset: 0 });
    });
  });
});
