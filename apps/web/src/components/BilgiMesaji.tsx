import type { ReactElement } from 'react';

/** Hata olmayan kısa bilgi (ör. "Değişiklik yok."). Metin JSX içinde kaçışlıdır. */
export function BilgiMesaji({ mesaj }: { mesaj: string | null }): ReactElement | null {
  if (mesaj === null || mesaj.length === 0) {
    return null;
  }
  return (
    <div className="uyari-kutusu uyari-bilgi" role="status">
      <p className="uyari-mesaj">{mesaj}</p>
    </div>
  );
}
