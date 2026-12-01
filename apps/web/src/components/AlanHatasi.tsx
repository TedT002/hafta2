import type { ReactElement } from 'react';

export interface AlanHatasiProps {
  id: string;
  mesaj?: string;
}

/** `role="alert"`: hata belirdiğinde ekran okuyucu hemen duyurur (girdi `aria-describedby` ile bağlıdır). */
export function AlanHatasi({ id, mesaj }: AlanHatasiProps): ReactElement | null {
  if (mesaj === undefined || mesaj.length === 0) {
    return null;
  }

  return (
    <p id={id} className="alan-hatasi" role="alert">
      {mesaj}
    </p>
  );
}
