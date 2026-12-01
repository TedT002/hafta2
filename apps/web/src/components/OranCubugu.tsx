import type { ReactElement } from 'react';
import { oranGenisligi, yuzdeBicimle } from '../utils/bicim';

/**
 * İnce yatay oran çubuğu + yüzde metni. Çubuk yalnızca görseldir (aria-hidden);
 * değer metinle de verildiği için ekran okuyucu tekrar duymaz.
 */
export function OranCubugu({ oran }: { oran: number }): ReactElement {
  return (
    <span className="oran-hucre">
      <span className="oran-cubugu" aria-hidden="true">
        <span className="oran-cubugu-dolgu" style={{ width: `${String(oranGenisligi(oran))}%` }} />
      </span>
      <span className="oran-metni">{yuzdeBicimle(oran)}</span>
    </span>
  );
}
