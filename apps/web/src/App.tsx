import { useState, type ReactElement } from 'react';
import { FirmalarSayfasi } from './pages/FirmalarSayfasi';
import { OgrenciAkisiSayfasi } from './pages/OgrenciAkisiSayfasi';
import { StajlarSayfasi } from './pages/StajlarSayfasi';
import { YetkinliklerSayfasi } from './pages/YetkinliklerSayfasi';

type Sekme = 'akis' | 'yetkinlikler' | 'firmalar' | 'stajlar';

const SEKMELER: readonly { kimlik: Sekme; baslik: string }[] = [
  { kimlik: 'akis', baslik: 'Öğrenci Akışı' },
  { kimlik: 'yetkinlikler', baslik: 'Yetkinlikler' },
  { kimlik: 'firmalar', baslik: 'Firmalar' },
  { kimlik: 'stajlar', baslik: 'Stajlar' },
];

export function App(): ReactElement {
  const [aktifSekme, setAktifSekme] = useState<Sekme>('akis');

  return (
    <div className="uygulama-kabuk">
      <header className="ust-cubuk">
        <div className="icerik-siniri ust-cubuk-ici">
          <div>
            <h1 className="uygulama-baslik">Staj ve Sektör Yetkinlik Haritası</h1>
            <p className="uygulama-alt-baslik">Grup 2 • Temel Web Ekranları ve Kullanım Akışı</p>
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
                    setAktifSekme(sekme.kimlik);
                  }}
                >
                  {sekme.baslik}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="icerik-siniri ana-alan">
        {aktifSekme === 'akis' && <OgrenciAkisiSayfasi />}
        {aktifSekme === 'yetkinlikler' && <YetkinliklerSayfasi />}
        {aktifSekme === 'firmalar' && <FirmalarSayfasi />}
        {aktifSekme === 'stajlar' && <StajlarSayfasi />}
      </main>
    </div>
  );
}
