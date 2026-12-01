import type { ReactElement } from 'react';

export interface AlanHatasiProps {
  id: string;
  mesaj?: string;
}

export function AlanHatasi({ id, mesaj }: AlanHatasiProps): ReactElement | null {
  if (mesaj === undefined || mesaj.length === 0) {
    return null;
  }

  return (
    <p id={id} className="alan-hatasi" role="status">
      {mesaj}
    </p>
  );
}
