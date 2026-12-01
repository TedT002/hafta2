import type { ReactElement } from 'react';
import type { ApiIstemciHatasi } from '../utils/hataMesajlari';

export interface SecenekHatasiProps {
  /** Yüklenemeyen listeler; etiket "Sektör listesi" gibi. */
  basarisizlar: { etiket: string; hata: ApiIstemciHatasi }[];
  tekrarDene: () => void;
}

/** Hangi seçenek listesinin düştüğünü söyler; "Tekrar Dene" yalnızca onları yeniden çeker. */
export function SecenekHatasi({
  basarisizlar,
  tekrarDene,
}: SecenekHatasiProps): ReactElement | null {
  if (basarisizlar.length === 0) {
    return null;
  }
  return (
    <div className="uyari-kutusu uyari-hata" role="alert">
      <ul className="hata-alan-listesi">
        {basarisizlar.map(({ etiket, hata }) => (
          <li key={etiket}>
            <strong>{etiket} yüklenemedi.</strong>{' '}
            <span className="metin-soluk">{hata.message}</span>
          </li>
        ))}
      </ul>
      <div className="uyari-alt">
        <button type="button" className="buton buton-ikincil buton-kucuk" onClick={tekrarDene}>
          Tekrar Dene
        </button>
      </div>
    </div>
  );
}
