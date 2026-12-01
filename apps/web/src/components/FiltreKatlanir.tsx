import { useId, type ReactElement, type ReactNode } from 'react';

export interface FiltreKatlanirProps {
  acik: boolean;
  onDegis: (acik: boolean) => void;
  /** Uygulanan filtre sayısı; düğme etiketinde görünür. */
  sayi: number;
  children: ReactNode;
}

/**
 * Mobilde (<768px) filtreler varsayılan kapalı, düğmeyle açılır; sonuçlar ekranın üstünde kalır.
 * Masaüstünde düğme gizlidir ve içerik her zaman görünür: bu davranış CSS'tedir
 * (matchMedia + state senkronu gerekmez). Kapalıyken içerik display:none olduğundan
 * odaklanamaz ve ekran okuyucudan gizlenir.
 */
export function FiltreKatlanir({
  acik,
  onDegis,
  sayi,
  children,
}: FiltreKatlanirProps): ReactElement {
  const icerikKimligi = useId();
  return (
    <div className="filtre-katlanir">
      <button
        type="button"
        className="buton buton-ikincil filtre-katlanir-dugme"
        aria-expanded={acik}
        aria-controls={icerikKimligi}
        onClick={() => {
          onDegis(!acik);
        }}
      >
        {sayi > 0 ? `Filtreler (${String(sayi)})` : 'Filtreler'}
      </button>
      <div id={icerikKimligi} className="filtre-katlanir-icerik" data-acik={acik}>
        {children}
      </div>
    </div>
  );
}
