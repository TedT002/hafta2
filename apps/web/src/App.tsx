import { useEffect, useState, type ReactElement } from 'react';
import { FirmalarSayfasi } from './pages/FirmalarSayfasi';
import { OgrenciAkisiSayfasi } from './pages/OgrenciAkisiSayfasi';
import { OgrenciFiltreSayfasi } from './pages/OgrenciFiltreSayfasi';
import { PozisyonAramaSayfasi } from './pages/PozisyonAramaSayfasi';
import { RaporlarSayfasi } from './pages/RaporlarSayfasi';
import { SektorKarsilastirmaSayfasi } from './pages/SektorKarsilastirmaSayfasi';
import { StajlarSayfasi } from './pages/StajlarSayfasi';
import { YetkinliklerSayfasi } from './pages/YetkinliklerSayfasi';
import { sekmeOku, sekmeSorgusu, type Sekme } from './utils/urlDurumu';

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

export function App(): ReactElement {
  // Aktif sekmenin kaynağı URL'dir (`?sekme=`); state yalnızca çizimi tetikler.
  const [aktifSekme, setAktifSekme] = useState<Sekme>(() => sekmeOku(window.location.search));
  // Geri/ileri tuşunda sayfaların URL'den filtreleri yeniden okuması için sayfa anahtarını değiştirir.
  const [urlSurumu, setUrlSurumu] = useState<number>(0);

  useEffect(() => {
    function geriIleri(): void {
      setAktifSekme(sekmeOku(window.location.search));
      setUrlSurumu((n) => n + 1);
    }
    window.addEventListener('popstate', geriIleri);
    return () => {
      window.removeEventListener('popstate', geriIleri);
    };
  }, []);

  function sekmeDegistir(sekme: Sekme): void {
    if (sekme === aktifSekme) return;
    // pushState: sekme geçişi geçmişe girer. Eski sekmenin filtre parametreleri taşınmaz.
    window.history.pushState(null, '', `${window.location.pathname}${sekmeSorgusu(sekme)}`);
    setAktifSekme(sekme);
  }

  return (
    <div className="uygulama-kabuk">
      <header className="ust-cubuk">
        <div className="icerik-siniri ust-cubuk-ici">
          <div>
            <h1 className="uygulama-baslik">Staj ve Sektör Yetkinlik Haritası</h1>
            <p className="uygulama-alt-baslik">Grup 2 • Staj ve Yetkinlik Eşleştirme</p>
          </div>
          <nav className="sekme-gezinme" aria-label="Ana menü">
            {SEKMELER.map((sekme) => {
              const aktif = aktifSekme === sekme.kimlik;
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
        </div>
      </header>

      <main className="icerik-siniri ana-alan" key={`${aktifSekme}-${String(urlSurumu)}`}>
        {aktifSekme === 'akis' && <OgrenciAkisiSayfasi />}
        {aktifSekme === 'yetkinlikler' && <YetkinliklerSayfasi />}
        {aktifSekme === 'firmalar' && <FirmalarSayfasi />}
        {aktifSekme === 'stajlar' && <StajlarSayfasi />}
        {aktifSekme === 'pozisyonlar' && <PozisyonAramaSayfasi />}
        {aktifSekme === 'ogrenci-filtre' && <OgrenciFiltreSayfasi />}
        {aktifSekme === 'karsilastirma' && <SektorKarsilastirmaSayfasi />}
        {aktifSekme === 'raporlar' && <RaporlarSayfasi />}
      </main>
    </div>
  );
}
