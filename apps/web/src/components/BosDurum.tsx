import type { ReactElement } from 'react';

export interface BosDurumProps {
  baslik: string;
  aciklama?: string;
  eylem?: { etiket: string; onTikla: () => void };
}

/** Sade boş durum: tek cümle ve (varsa) tek eylem; süs yok. */
export function BosDurum({ baslik, aciklama, eylem }: BosDurumProps): ReactElement {
  return (
    <div className="bos-durum">
      <p className="bos-durum-baslik">{baslik}</p>
      {aciklama !== undefined && <p className="bos-durum-aciklama">{aciklama}</p>}
      {eylem !== undefined && (
        <button type="button" className="buton buton-ikincil buton-kucuk" onClick={eylem.onTikla}>
          {eylem.etiket}
        </button>
      )}
    </div>
  );
}
