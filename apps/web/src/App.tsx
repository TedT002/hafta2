import { useEffect, useState, type ReactElement } from 'react';
import { FirmalarSayfasi } from './pages/FirmalarSayfasi';
import { OgrenciAkisiSayfasi } from './pages/OgrenciAkisiSayfasi';
import { OgrenciFiltreSayfasi } from './pages/OgrenciFiltreSayfasi';
import { PozisyonAramaSayfasi } from './pages/PozisyonAramaSayfasi';
import { RaporlarSayfasi } from './pages/RaporlarSayfasi';
import { SektorKarsilastirmaSayfasi } from './pages/SektorKarsilastirmaSayfasi';
import { StajlarSayfasi } from './pages/StajlarSayfasi';
import { YetkinliklerSayfasi } from './pages/YetkinliklerSayfasi';
import { GirisSayfasi } from './pages/GirisSayfasi';
import { SifreDegistirSayfasi } from './pages/SifreDegistirSayfasi';
import { HataKutusu } from './components/HataKutusu';
import { OturumSaglayici, useOturum } from './oturum/OturumBaglami';
import type { OturumDTO } from './api/types';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from './utils/hataMesajlari';
import {
  ROL_ETIKETLERI,
  efektifSekme,
  izinliSekmeler,
  izinsizSekmeDuzeltmesi,
  rolluSekmeSorgusu,
} from './utils/oturum';
import type { Sekme } from './utils/urlDurumu';

const SEKMELER: readonly { kimlik: Sekme; baslik: string }[] = [
  { kimlik: 'akis', baslik: 'Öğrenci Akışı' },
  { kimlik: 'yetkinlikler', baslik: 'Yetkinlikler' },
  { kimlik: 'firmalar', baslik: 'Firmalar' },
  { kimlik: 'stajlar', baslik: 'Stajlar' },
  { kimlik: 'pozisyonlar', baslik: 'Pozisyonlar' },
  { kimlik: 'ogrenci-filtre', baslik: 'Öğrenci Filtresi' },
  { kimlik: 'karsilastirma', baslik: 'Sektör Karşılaştırması' },
  { kimlik: 'raporlar', baslik: 'Raporlar' },
];

/** Oturum kapısı: durum makinesinin her durumu için tek ekran. */
export function App(): ReactElement {
  return (
    <OturumSaglayici>
      <OturumKapisi />
    </OturumSaglayici>
  );
}

function OturumKapisi(): ReactElement {
  const { durum, yenidenDene } = useOturum();

  switch (durum.tur) {
    case 'yukleniyor':
      // Sabit yükseklikli iskelet: içerik gelince yerleşim kaymaz (CLS).
      return (
        <main className="giris-kabuk">
          <p className="alt-metin" role="status">
            Oturum denetleniyor…
          </p>
        </main>
      );
    case 'hata':
      return (
        <main className="giris-kabuk">
          <section className="kart giris-karti" role="alert">
            <h1 className="giris-baslik">Oturum doğrulanamadı</h1>
            <p className="alt-metin">{durum.mesaj}</p>
            <button type="button" className="buton buton-birincil" onClick={yenidenDene}>
              Tekrar dene
            </button>
          </section>
        </main>
      );
    case 'oturumsuz':
      return <GirisSayfasi sonlandi={durum.sonlandi} neden={durum.neden} />;
    case 'sifreDegisimi':
      return <Kabuk oturum={durum.oturum} zorunluSifre />;
    case 'oturumlu':
      return <Kabuk oturum={durum.oturum} zorunluSifre={false} />;
    case 'oturumsuzMod':
      // Geriye uyum: oturum uçları yok; uygulama bugünkü gibi, tüm sekmelerle çalışır.
      return <Kabuk oturum={null} zorunluSifre={false} />;
  }
}

function Kabuk({
  oturum,
  zorunluSifre,
}: {
  oturum: OturumDTO | null;
  zorunluSifre: boolean;
}): ReactElement {
  const { cikis } = useOturum();
  const rol = oturum?.rol ?? null;
  const izinli = izinliSekmeler(rol);

  // Sekmenin kaynağı URL'dir (`?sekme=`); state yalnızca çizimi tetikleyen ham sorgu metnidir.
  // Etkin sekme bu metinden ve ROLDEN türetilir (türetilmiş veri state'te tutulmaz).
  const [arama, setArama] = useState<string>(() => window.location.search);
  const aktifSekme: Sekme = efektifSekme(arama, rol);
  // Geri/ileri tuşunda sayfaların URL'den filtreleri yeniden okuması için sayfa anahtarını değiştirir.
  const [urlSurumu, setUrlSurumu] = useState<number>(0);
  const [sifreGorunumu, setSifreGorunumu] = useState<boolean>(false);
  const [cikisHatasi, setCikisHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [cikisYapiliyor, setCikisYapiliyor] = useState<boolean>(false);

  useEffect(() => {
    function geriIleri(): void {
      setArama(window.location.search);
      setUrlSurumu((n) => n + 1);
    }
    window.addEventListener('popstate', geriIleri);
    return () => {
      window.removeEventListener('popstate', geriIleri);
    };
  }, []);

  // Rolün göremeyeceği sekme adres çubuğuna yazıldıysa URL varsayılana düzeltilir (geçmişe girmez).
  useEffect(() => {
    const duzeltme = izinsizSekmeDuzeltmesi(window.location.search, rol);
    if (duzeltme !== null) {
      window.history.replaceState(null, '', `${window.location.pathname}${duzeltme}`);
      setArama(duzeltme);
    }
  }, [rol]);

  function sekmeDegistir(sekme: Sekme): void {
    setSifreGorunumu(false);
    if (sekme === aktifSekme) return;
    // pushState: sekme geçişi geçmişe girer. Eski sekmenin filtre parametreleri taşınmaz.
    const sorgu = rolluSekmeSorgusu(sekme, rol);
    window.history.pushState(null, '', `${window.location.pathname}${sorgu}`);
    setArama(sorgu);
  }

  async function cikisYapTikla(): Promise<void> {
    setCikisHatasi(null);
    setCikisYapiliyor(true);
    try {
      await cikis();
    } catch (hata) {
      setCikisHatasi(hatayiNormalizeEt(hata));
      setCikisYapiliyor(false);
    }
  }

  return (
    <div className="uygulama-kabuk">
      <header className="ust-cubuk">
        <div className="icerik-siniri ust-cubuk-ici">
          <div>
            <h1 className="uygulama-baslik">Staj ve Sektör Yetkinlik Haritası</h1>
            <p className="uygulama-alt-baslik">Grup 2 • Staj ve Yetkinlik Eşleştirme</p>
          </div>
          {!zorunluSifre && (
            <nav className="sekme-gezinme" aria-label="Ana menü">
              {SEKMELER.filter((s) => izinli.includes(s.kimlik)).map((sekme) => {
                const aktif = !sifreGorunumu && aktifSekme === sekme.kimlik;
                return (
                  <button
                    key={sekme.kimlik}
                    type="button"
                    aria-current={aktif ? 'page' : undefined}
                    className={`sekme-buton ${aktif ? 'sekme-aktif' : ''}`}
                    onClick={() => {
                      sekmeDegistir(sekme.kimlik);
                    }}
                  >
                    {sekme.baslik}
                  </button>
                );
              })}
            </nav>
          )}
          {oturum !== null && (
            <div className="kullanici-menusu" role="group" aria-label="Kullanıcı">
              <span className="kullanici-ozeti">
                <strong>{oturum.gorunen_ad}</strong>
                <span className="kullanici-rol">{ROL_ETIKETLERI[oturum.rol]}</span>
              </span>
              {!zorunluSifre && (
                <button
                  type="button"
                  className="sekme-buton"
                  aria-current={sifreGorunumu ? 'page' : undefined}
                  onClick={() => {
                    setSifreGorunumu(true);
                  }}
                >
                  Şifre değiştir
                </button>
              )}
              <button
                type="button"
                className="sekme-buton"
                disabled={cikisYapiliyor}
                onClick={() => {
                  void cikisYapTikla();
                }}
              >
                {cikisYapiliyor ? 'Çıkılıyor…' : 'Çıkış'}
              </button>
            </div>
          )}
        </div>
      </header>

      <main
        className={`icerik-siniri ana-alan ${zorunluSifre ? 'ana-alan-ortada' : ''}`}
        key={`${zorunluSifre ? 'sifre' : sifreGorunumu ? 'sifre-isteyerek' : aktifSekme}-${String(urlSurumu)}`}
      >
        <HataKutusu
          hata={cikisHatasi}
          kapat={() => {
            setCikisHatasi(null);
          }}
        />
        {zorunluSifre && <SifreDegistirSayfasi zorunlu />}
        {!zorunluSifre && sifreGorunumu && <SifreDegistirSayfasi zorunlu={false} />}
        {!zorunluSifre && !sifreGorunumu && (
          <>
            {aktifSekme === 'akis' && <OgrenciAkisiSayfasi />}
            {aktifSekme === 'yetkinlikler' && <YetkinliklerSayfasi />}
            {aktifSekme === 'firmalar' && <FirmalarSayfasi />}
            {aktifSekme === 'stajlar' && <StajlarSayfasi />}
            {aktifSekme === 'pozisyonlar' && <PozisyonAramaSayfasi />}
            {aktifSekme === 'ogrenci-filtre' && <OgrenciFiltreSayfasi />}
            {aktifSekme === 'karsilastirma' && <SektorKarsilastirmaSayfasi />}
            {aktifSekme === 'raporlar' && <RaporlarSayfasi />}
          </>
        )}
      </main>
    </div>
  );
}
