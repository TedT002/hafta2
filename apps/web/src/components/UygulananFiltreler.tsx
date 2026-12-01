import type { ReactElement } from 'react';
import { SONUC_BASLIGI_ID } from './SonucBasligi';

export interface FiltreCipi<K extends string = string> {
  anahtar: K;
  etiket: string;
}

export interface UygulananFiltrelerProps<K extends string> {
  ciplar: FiltreCipi<K>[];
  onKaldir: (anahtar: K) => void;
  /** Verilmezse "Filtreleri temizle" düğmesi çizilmez (temizleme başka yerde tekilse). */
  onTemizle?: () => void;
}

const kaldirKimligi = (anahtar: string): string => `cip-kaldir-${anahtar}`;
const TEMIZLE_KIMLIGI = 'cip-temizle';

/**
 * Çip silinince odak BODY'ye düşmesin diye sırayla: sonraki çipin kaldır düğmesi,
 * "Filtreleri temizle", sonuç başlığı. Çizim bittikten sonra (bir sonraki tur) denenir;
 * çünkü bağımlı bir çip (ör. yetkinlik -> seviye) de birlikte kalkmış olabilir.
 */
function odagiTasi(adaylar: string[]): void {
  window.setTimeout(() => {
    for (const kimlik of [...adaylar, TEMIZLE_KIMLIGI, SONUC_BASLIGI_ID]) {
      const eleman = document.getElementById(kimlik);
      if (eleman !== null) {
        eleman.focus();
        return;
      }
    }
  }, 0);
}

/** Uygulanmış filtreler kaldırılabilir çipler olarak görünür; bir bakışta durum okunur. */
export function UygulananFiltreler<K extends string>({
  ciplar,
  onKaldir,
  onTemizle,
}: UygulananFiltrelerProps<K>): ReactElement | null {
  if (ciplar.length === 0) {
    return null;
  }
  return (
    <div className="cip-satiri">
      <ul className="cip-listesi" aria-label="Uygulanan filtreler">
        {ciplar.map((cip, sira) => (
          <li key={cip.anahtar} className="cip">
            <span>{cip.etiket}</span>
            <button
              type="button"
              id={kaldirKimligi(cip.anahtar)}
              className="cip-kaldir"
              aria-label={`${cip.etiket} filtresini kaldır`}
              onClick={() => {
                odagiTasi(ciplar.slice(sira + 1).map((c) => kaldirKimligi(c.anahtar)));
                onKaldir(cip.anahtar);
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {onTemizle !== undefined && (
        <button
          type="button"
          id={TEMIZLE_KIMLIGI}
          className="buton buton-baglanti"
          onClick={() => {
            odagiTasi([]);
            onTemizle();
          }}
        >
          Filtreleri temizle
        </button>
      )}
    </div>
  );
}
