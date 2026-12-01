import type { ReactElement } from 'react';
import type { SayfaBilgisi } from '../api/types';

export interface SayfalamaProps {
  sayfalama: SayfaBilgisi;
  yukleniyor?: boolean;
  onSayfaDegis: (yeniOffset: number) => void;
}

export function Sayfalama({
  sayfalama,
  yukleniyor = false,
  onSayfaDegis,
}: SayfalamaProps): ReactElement | null {
  if (sayfalama.toplam === 0) {
    return null;
  }

  const baslangic = sayfalama.offset + 1;
  const bitis = Math.min(sayfalama.offset + sayfalama.limit, sayfalama.toplam);
  const oncekiVar = sayfalama.offset > 0;
  const sonrakiVar = sayfalama.offset + sayfalama.limit < sayfalama.toplam;

  return (
    <div className="sayfalama">
      <span className="sayfalama-bilgi">
        Toplam <strong>{String(sayfalama.toplam)}</strong> kayıttan{' '}
        <strong>
          {String(baslangic)}–{String(bitis)}
        </strong>{' '}
        arası gösteriliyor
      </span>
      <div className="sayfalama-butonlar">
        <button
          type="button"
          className="buton buton-ikincil buton-kucuk"
          disabled={!oncekiVar || yukleniyor}
          onClick={() => {
            onSayfaDegis(Math.max(0, sayfalama.offset - sayfalama.limit));
          }}
        >
          Önceki
        </button>
        <button
          type="button"
          className="buton buton-ikincil buton-kucuk"
          disabled={!sonrakiVar || yukleniyor}
          onClick={() => {
            onSayfaDegis(sayfalama.offset + sayfalama.limit);
          }}
        >
          Sonraki
        </button>
      </div>
    </div>
  );
}
