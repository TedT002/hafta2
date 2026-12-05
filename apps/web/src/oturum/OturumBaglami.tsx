import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  cikisYap,
  girisYap,
  oturumDurumuGetir,
  oturumOlayiniDinle,
  sifreDegistir,
} from '../api/client';
import type { GirisGovdesi, OturumDTO, SifreDegistirGovdesi } from '../api/types';
import {
  OTURUM_BASLANGIC,
  oturumGecisi,
  type OturumDurumu,
  type OturumOlayi,
  type OturumSonlanmaNedeni,
} from '../utils/oturum';

interface OturumBaglamiDegeri {
  durum: OturumDurumu;
  giris: (govde: GirisGovdesi) => Promise<void>;
  cikis: () => Promise<void>;
  sifreDegistir: (govde: SifreDegistirGovdesi) => Promise<void>;
  yenidenDene: () => void;
  /** Sunucu oturumu kendiliğinden kapattı (ör. kendi firmasını pasifleştirme, R10): giriş ekranına dön. */
  oturumSonlandi: (neden?: OturumSonlanmaNedeni) => void;
}

const Baglam = createContext<OturumBaglamiDegeri | null>(null);

/**
 * Oturum durumunun TEK kaynağı. Durum yalnızca sunucu yanıtlarından türetilir (sayfa yüklenince
 * bir kez `GET /oturum/ben`); rol URL'den, localStorage'dan ya da başka bir depodan okunmaz.
 * Geçiş mantığı saf `oturumGecisi` fonksiyonundadır ve ayrıca birim testlidir.
 */
export function OturumSaglayici({ children }: { children: ReactNode }): ReactElement {
  const [durum, gonder] = useReducer(
    (onceki: OturumDurumu, olay: OturumOlayi) => oturumGecisi(onceki, olay),
    OTURUM_BASLANGIC,
  );

  // Açılışta ve "Tekrar dene"de oturum sorgusu. `yukleniyor` durumuna her girişte yeniden çalışır.
  useEffect(() => {
    if (durum.tur !== 'yukleniyor') return;
    const denetleyici = new AbortController();
    void oturumDurumuGetir(denetleyici.signal).then((sonuc) => {
      if (!denetleyici.signal.aborted) {
        gonder({ tur: 'benYaniti', sonuc });
      }
    });
    return () => {
      denetleyici.abort();
    };
  }, [durum.tur]);

  // Herhangi bir sayfadaki istekten gelen 401 / 403 SIFRE_DEGISTIRILMELI tek yerde işlenir.
  useEffect(
    () =>
      oturumOlayiniDinle((olay) => {
        gonder({ tur: olay });
      }),
    [],
  );

  const giris = useCallback(async (govde: GirisGovdesi): Promise<void> => {
    const oturum: OturumDTO = await girisYap(govde);
    gonder({ tur: 'girisBasarili', oturum });
  }, []);

  const cikis = useCallback(async (): Promise<void> => {
    await cikisYap();
    gonder({ tur: 'cikis' });
  }, []);

  const sifreDegistirFn = useCallback(async (govde: SifreDegistirGovdesi): Promise<void> => {
    const oturum = await sifreDegistir(govde);
    gonder({ tur: 'sifreDegisti', oturum });
  }, []);

  const yenidenDene = useCallback((): void => {
    gonder({ tur: 'yenidenDene' });
  }, []);

  const oturumSonlandi = useCallback((neden?: OturumSonlanmaNedeni): void => {
    gonder(neden === undefined ? { tur: 'oturumDustu' } : { tur: 'oturumDustu', neden });
  }, []);

  const deger = useMemo<OturumBaglamiDegeri>(
    () => ({ durum, giris, cikis, sifreDegistir: sifreDegistirFn, yenidenDene, oturumSonlandi }),
    [durum, giris, cikis, sifreDegistirFn, yenidenDene, oturumSonlandi],
  );

  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useOturum(): OturumBaglamiDegeri {
  const deger = useContext(Baglam);
  if (deger === null) {
    throw new Error('useOturum, OturumSaglayici içinde kullanılmalıdır.');
  }
  return deger;
}

/**
 * Etkin oturum DTO'su; oturumsuz/geriye uyum modunda `null`. Sayfalar rolü bundan okur
 * (rol URL'den veya depodan okunmaz) ve davranışı `rolYetenekleri` ile türetir.
 */
export function useAktifOturum(): OturumDTO | null {
  const { durum } = useOturum();
  return durum.tur === 'oturumlu' || durum.tur === 'sifreDegisimi' ? durum.oturum : null;
}
