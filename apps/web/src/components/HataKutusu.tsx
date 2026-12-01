import type { ReactElement } from 'react';
import type { ApiIstemciHatasi } from '../utils/hataMesajlari';
import { hataBasligiGetir, kullaniciMesaji, teknikAyrinti } from '../utils/hataMesajlari';

export interface HataKutusuProps {
  hata: ApiIstemciHatasi | null;
  /** Yalnızca liste/yükleme hatalarında verin; form gönderim hatalarında "tekrar dene" listeyi yeniler, formu değil. */
  tekrarDene?: () => void;
  kapat?: () => void;
}

export function HataKutusu({ hata, tekrarDene, kapat }: HataKutusuProps): ReactElement | null {
  if (hata === null) {
    return null;
  }

  return (
    <div className="uyari-kutusu uyari-hata" role="alert">
      <div className="uyari-ust">
        <strong>{hataBasligiGetir(hata.kod)}</strong>
        {kapat !== undefined && (
          <button type="button" className="buton buton-ikincil buton-kucuk" onClick={kapat}>
            Kapat
          </button>
        )}
      </div>
      <p className="uyari-mesaj">{kullaniciMesaji(hata)}</p>
      {/* Ham kod ve HTTP durumu son kullanıcıya görünür metin olarak sunulmaz; destek için saklı. */}
      <details className="hata-teknik">
        <summary>Teknik ayrıntı</summary>
        <code className="hata-kodu-etiketi">{teknikAyrinti(hata)}</code>
      </details>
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
