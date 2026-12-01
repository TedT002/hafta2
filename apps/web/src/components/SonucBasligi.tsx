import type { ReactElement } from 'react';

/** Çip/temizle sonrası odak hedefi; sayfada tek örnek bulunur. */
export const SONUC_BASLIGI_ID = 'sonuc-basligi';

export interface SonucBasligiProps {
  toplam: number;
  birim: string;
  yukleniyor: boolean;
  /** Hata varken eldeki toplam eskidir; yanıltmamak için başlık hiç çizilmez. */
  hata?: boolean;
}

/** `role="status"` canlı bölgesi: ekran okuyucu sonuç sayısını duyurur. Odaklanabilir (tabIndex=-1). */
export function SonucBasligi({
  toplam,
  birim,
  yukleniyor,
  hata = false,
}: SonucBasligiProps): ReactElement | null {
  if (hata) {
    return null;
  }
  return (
    <p className="sonuc-basligi" id={SONUC_BASLIGI_ID} role="status" tabIndex={-1}>
      {yukleniyor ? 'Sonuçlar yükleniyor…' : `${String(toplam)} ${birim} bulundu`}
    </p>
  );
}
