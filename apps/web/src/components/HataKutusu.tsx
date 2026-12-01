import type { ReactElement } from 'react';
import type { ApiIstemciHatasi } from '../utils/hataMesajlari';
import { hataBasligiGetir } from '../utils/hataMesajlari';

export interface HataKutusuProps {
  hata: ApiIstemciHatasi | null;
  tekrarDene?: () => void;
  kapat?: () => void;
}

export function HataKutusu({ hata, tekrarDene, kapat }: HataKutusuProps): ReactElement | null {
  if (hata === null) {
    return null;
  }

  const alanGirdileri = Object.entries(hata.alanlar);

  return (
    <div className="uyari-kutusu uyari-hata" role="alert">
      <div className="uyari-ust">
        <div>
          <strong>{hataBasligiGetir(hata.kod)}</strong>
          <span className="hata-kodu-etiketi">{hata.kod}</span>
          {hata.httpDurum > 0 && (
            <span className="hata-durum-etiketi">HTTP {String(hata.httpDurum)}</span>
          )}
        </div>
        {kapat !== undefined && (
          <button type="button" className="buton buton-ikincil buton-kucuk" onClick={kapat}>
            Kapat
          </button>
        )}
      </div>
      <p className="uyari-mesaj">{hata.message}</p>
      {alanGirdileri.length > 0 && (
        <ul className="hata-alan-listesi">
          {alanGirdileri.map(([alan, mesaj]) => (
            <li key={alan}>
              <code>{alan}</code>: {mesaj}
            </li>
          ))}
        </ul>
      )}
      {tekrarDene !== undefined && (
        <div className="uyari-alt">
          <button type="button" className="buton buton-ikincil buton-kucuk" onClick={tekrarDene}>
            Tekrar Dene
          </button>
        </div>
      )}
    </div>
  );
}
