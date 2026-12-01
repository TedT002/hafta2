import type { ReactElement } from 'react';
import type { SektorBeklentiSatiri } from '../api/types';
import { OranCubugu } from './OranCubugu';

export function SektorBeklentiTablosu({
  satirlar,
}: {
  satirlar: readonly SektorBeklentiSatiri[];
}): ReactElement {
  return (
    <div className="tablo-sarici" tabIndex={0} role="region" aria-label="Sektör beklentisi tablosu">
      <table className="tablo tablo-yogun">
        <caption className="gorsel-gizli">Sektörün beklenen yetkinlikleri</caption>
        <thead>
          <tr>
            <th scope="col">Yetkinlik</th>
            <th scope="col" className="sayi-hucre">
              Pozisyon sayısı
            </th>
            <th scope="col">Pozisyonlarda geçme oranı</th>
            <th scope="col">Beklenen seviye</th>
          </tr>
        </thead>
        <tbody>
          {satirlar.map((s) => (
            <tr key={s.yetkinlik_id}>
              <th scope="row" className="satir-basligi">
                {s.yetkinlik}
              </th>
              <td className="sayi-hucre">{String(s.pozisyon_sayisi)}</td>
              <td>
                <OranCubugu oran={s.pozisyon_orani} />
              </td>
              <td>{s.beklenen_seviye}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
