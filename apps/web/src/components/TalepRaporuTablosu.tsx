import type { ReactElement } from 'react';
import type { TalepRaporuSatiri } from '../api/types';
import { OranCubugu } from './OranCubugu';

/** Sıra no, API'nin azalan sıralamasından üretilir (türetilmiş veri state'te tutulmaz). */
export function TalepRaporuTablosu({
  satirlar,
}: {
  satirlar: readonly TalepRaporuSatiri[];
}): ReactElement {
  return (
    <div className="tablo-sarici" tabIndex={0} role="region" aria-label="Talep raporu tablosu">
      <table className="tablo tablo-yogun">
        <caption className="gorsel-gizli">En çok talep edilen yetkinlikler</caption>
        <thead>
          <tr>
            <th scope="col" className="sayi-hucre">
              Sıra
            </th>
            <th scope="col">Yetkinlik</th>
            <th scope="col">Kategori</th>
            <th scope="col" className="sayi-hucre">
              Pozisyon sayısı
            </th>
            <th scope="col">Oran</th>
            <th scope="col">En sık istenen seviye</th>
          </tr>
        </thead>
        <tbody>
          {satirlar.map((s, i) => (
            <tr key={s.yetkinlik_id}>
              <td className="sayi-hucre">{String(i + 1)}</td>
              <th scope="row" className="satir-basligi">
                {s.yetkinlik}
              </th>
              <td>{s.kategori}</td>
              <td className="sayi-hucre">{String(s.pozisyon_sayisi)}</td>
              <td>
                <OranCubugu oran={s.oran} />
              </td>
              <td>{s.en_sik_min_seviye}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
