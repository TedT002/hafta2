import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { firmaGetir, firmaPasiflestir, sektorleriGetir } from '../api/client';
import type { FirmaDTO, SektorDTO } from '../api/types';
import { useOturum } from '../oturum/OturumBaglami';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';
import { BasariBildirimi } from './BasariBildirimi';
import { AktiflikRozeti } from './DurumRozeti';
import { FirmaGuncelleFormu } from './FirmaGuncelleFormu';
import { HataKutusu } from './HataKutusu';
import { SatirIciOnay } from './SatirIciOnay';

/**
 * Firma rolünün Firmalar sekmesi: liste YOK (GET /firmalar çağrılmaz); yalnızca oturumdaki
 * firmanın kaydı, profil düzenleme ve kendi hesabını pasifleştirme. Aktifleştirme sunulmaz: pasif firma
 * giriş yapamadığı için bu işlem fiilen koordinatöre aittir (kimlik-ve-yetki-api 6.6 notu).
 */
export function KendiFirmaPaneli({ firmaId }: { firmaId: number | undefined }): ReactElement {
  const { oturumSonlandi } = useOturum();
  const [firma, setFirma] = useState<FirmaDTO | null>(null);
  const [sektorler, setSektorler] = useState<SektorDTO[]>([]);
  const [yukleniyor, setYukleniyor] = useState<boolean>(firmaId !== undefined);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [basari, setBasari] = useState<string | null>(null);
  const [islemHatasi, setIslemHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [formSurumu, setFormSurumu] = useState<number>(0);
  const [onayAcik, setOnayAcik] = useState<boolean>(false);
  const [pasiflestiriliyor, setPasiflestiriliyor] = useState<boolean>(false);
  const istek = useRef<AbortController | null>(null);

  const yukle = useCallback(async (): Promise<void> => {
    if (firmaId === undefined) return;
    istek.current?.abort();
    const denetleyici = new AbortController();
    istek.current = denetleyici;
    setYukleniyor(true);
    setHata(null);
    try {
      // İki kaynak bağımsızdır ama form sektör listesi olmadan anlamsızdır: birlikte beklenir.
      const [f, s] = await Promise.all([
        firmaGetir(firmaId, denetleyici.signal),
        sektorleriGetir(denetleyici.signal),
      ]);
      if (denetleyici.signal.aborted) return;
      setFirma(f);
      setSektorler(s);
      setFormSurumu((n) => n + 1);
    } catch (err) {
      if (denetleyici.signal.aborted) return;
      setHata(hatayiNormalizeEt(err));
    } finally {
      if (!denetleyici.signal.aborted) setYukleniyor(false);
    }
  }, [firmaId]);

  useEffect(() => {
    void yukle();
    return () => {
      istek.current?.abort();
    };
  }, [yukle]);

  async function pasiflestir(): Promise<void> {
    if (firma === null) return;
    setIslemHatasi(null);
    setPasiflestiriliyor(true);
    try {
      await firmaPasiflestir(firma.firma_id);
      // Sunucu pasifleşen hesabın oturumlarını düşürür (İK-45): açık oturum anlamsızdır,
      // bir sonraki istekte 401 beklemek yerine giriş ekranına hemen dönülür. Neden iletilir:
      // giriş ekranı "Oturumunuz sona erdi" yerine doğru mesajı (firma pasifleştirildi) gösterir.
      oturumSonlandi('firmaPasiflestirildi');
    } catch (err) {
      setIslemHatasi(hatayiNormalizeEt(err));
      setPasiflestiriliyor(false);
      setOnayAcik(false);
    }
  }

  if (firmaId === undefined) {
    return (
      <div className="sayfa-icerik">
        <section className="kart" role="alert">
          <h2>Firmam</h2>
          <p className="alt-metin">Firma kaydınız oturum bilgisinden belirlenemedi.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="sayfa-icerik">
      <section className="kart">
        <div className="kart-baslik-satiri">
          <h2>Firmam</h2>
          {firma !== null && <AktiflikRozeti aktifMi={firma.aktif_mi} />}
        </div>
        <p className="alt-metin">
          Firma profilinizi güncelleyin. Başka firmaların kayıtları bu hesapla görüntülenmez.
        </p>

        <BasariBildirimi
          mesaj={basari}
          kapat={() => {
            setBasari(null);
          }}
        />
        <HataKutusu
          hata={islemHatasi}
          kapat={() => {
            setIslemHatasi(null);
          }}
        />
        <HataKutusu
          hata={hata}
          kapat={() => {
            setHata(null);
          }}
          tekrarDene={() => {
            void yukle();
          }}
        />

        {yukleniyor && firma === null && (
          <p className="alt-metin" role="status">
            Yükleniyor...
          </p>
        )}

        {firma !== null && (
          <FirmaGuncelleFormu
            key={formSurumu}
            firma={firma}
            sektorler={sektorler}
            onGuncellendi={(guncellenen) => {
              setFirma(guncellenen);
              setFormSurumu((n) => n + 1);
              setBasari(`“${guncellenen.ad}” firma profili güncellendi.`);
            }}
          />
        )}
      </section>

      {firma !== null && firma.aktif_mi && (
        <section className="kart">
          <h3>Hesabı Pasifleştir</h3>
          <p className="alt-metin">
            Aktif pozisyonlarınız pasifleşir, bekleyen başvurular reddedilir ve oturumunuz kapanır.
            Yeniden aktifleştirme koordinatör tarafından yapılır.
          </p>
          {onayAcik ? (
            <SatirIciOnay
              tetikKimligi="kendi-firma-pasiflestir"
              aciklama="Bu işlem hemen uygulanır ve oturumunuz kapanır."
              onayEtiketi="Pasifleştir"
              mesgul={pasiflestiriliyor}
              onayla={() => {
                void pasiflestir();
              }}
              vazgec={() => {
                setOnayAcik(false);
              }}
            />
          ) : (
            <button
              id="kendi-firma-pasiflestir"
              type="button"
              className="buton buton-tehlike buton-kucuk"
              onClick={() => {
                setOnayAcik(true);
              }}
            >
              Firma hesabımı pasifleştir
            </button>
          )}
        </section>
      )}
    </div>
  );
}
