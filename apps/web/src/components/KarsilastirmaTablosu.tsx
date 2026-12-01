import type { ReactElement } from 'react';
import type { KarsilastirmaSatiri } from '../api/types';
import { KarsilastirmaSonucRozeti } from './DurumRozeti';
import { OranCubugu } from './OranCubugu';

/** Kayıt yoksa tire görünür; ekran okuyucu için gizli açıklama eklenir. */
function Yok(): ReactElement {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="gorsel-gizli">Kayıt yok</span>
    </>
  );
}

export function KarsilastirmaTablosu({
  satirlar,
}: {
  satirlar: readonly KarsilastirmaSatiri[];
}): ReactElement {
  return (
    <>
      <div className="tablo-sarici" tabIndex={0} role="region" aria-label="Karşılaştırma tablosu">
        <table className="tablo tablo-yogun">
          <caption className="gorsel-gizli">
            Sektörün beklenen yetkinlikleri ve öğrencinin durumu
          </caption>
          <thead>
            <tr>
              <th scope="col">Yetkinlik</th>
              <th scope="col">Pozisyonlarda geçme oranı</th>
              <th scope="col">Beklenen seviye</th>
              <th scope="col">Öğrencinin seviyesi</th>
              <th scope="col">Onay düzeyi</th>
              <th scope="col">Sonuç</th>
            </tr>
          </thead>
          <tbody>
            {satirlar.map((s) => (
              <tr key={s.yetkinlik_id}>
                <th scope="row" className="satir-basligi">
                  {s.yetkinlik}
                </th>
                <td>
                  <OranCubugu oran={s.pozisyon_orani} />
                </td>
                <td>{s.beklenen_seviye}</td>
                <td>{s.ogrenci_seviyesi ?? <Yok />}</td>
                <td>{s.onay_duzeyi ?? <Yok />}</td>
                <td>
                  <KarsilastirmaSonucRozeti sonuc={s.sonuc} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tablo-notu">
        Sektör karşılaştırmasında onay düzeyi şartı aranmaz; bilgi amaçlı gösterilir. Firmanın
        reddettiği kayıtlar hesaba katılmaz.
      </p>
    </>
  );
}
