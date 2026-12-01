import type { ReactElement } from 'react';
import type { RaporBilgisi } from '../api/types';

/** Boş rapor sonucu hata değildir: sade, bilgilendirici kutu. Mesaj API'den gelir (JSX metni, kaçışlıdır). */
export function BilgiKutusu({ bilgi }: { bilgi: RaporBilgisi | null }): ReactElement | null {
  if (bilgi === null) {
    return null;
  }
  return (
    <div className="uyari-kutusu uyari-bilgi" role="status">
      <p className="uyari-mesaj">{bilgi.mesaj}</p>
    </div>
  );
}
