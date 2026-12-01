import type { ReactElement } from 'react';

export interface BasariBildirimiProps {
  mesaj: string | null;
  kapat?: () => void;
}

export function BasariBildirimi({ mesaj, kapat }: BasariBildirimiProps): ReactElement | null {
  if (mesaj === null || mesaj.length === 0) {
    return null;
  }

  return (
    <div className="uyari-kutusu uyari-basari" role="status" aria-live="polite">
      <div className="uyari-ust">
        <span>{mesaj}</span>
        {kapat !== undefined && (
          <button type="button" className="buton buton-ikincil buton-kucuk" onClick={kapat}>
            Kapat
          </button>
        )}
      </div>
    </div>
  );
}
