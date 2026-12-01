import { memo, type ReactElement } from 'react';
import type { PozisyonOzetDTO } from '../api/types';
import { calismaSekliEtiketi, pozisyonTuruEtiketi, tarihBicimle } from '../utils/bicim';

const GORUNEN_YETKINLIK = 5;

export interface PozisyonKartiProps {
  pozisyon: PozisyonOzetDTO;
  secili: boolean;
  onAyrintilar: (pozisyonId: number) => void;
}

/** Ayrıntı düğmesinin kimliği: panel kapanınca odağı geri taşımak için sayfa bunu kullanır. */
export function ayrintiDugmeKimligi(pozisyonId: number): string {
  return `ayrinti-dugme-${String(pozisyonId)}`;
}

function PozisyonKartiIc({ pozisyon, secili, onAyrintilar }: PozisyonKartiProps): ReactElement {
  const gorunen = pozisyon.yetkinlikler.slice(0, GORUNEN_YETKINLIK);
  const kalan = pozisyon.yetkinlikler.length - gorunen.length;
  // Uzaktan ve şehri olmayan ilanda "Uzaktan" tek kez yazılır.
  const konum =
    pozisyon.sehir === null
      ? [calismaSekliEtiketi(pozisyon.calisma_sekli)]
      : [pozisyon.sehir, calismaSekliEtiketi(pozisyon.calisma_sekli)];
  const meta = [...konum, pozisyonTuruEtiketi(pozisyon.pozisyon_turu)];
  const tarih = tarihBicimle(pozisyon.olusturma_tarihi);
  if (tarih !== '') {
    meta.push(tarih);
  }

  return (
    <article
      className={`ilan ${secili ? 'ilan-secili' : ''}`}
      aria-labelledby={`ilan-baslik-${String(pozisyon.pozisyon_id)}`}
    >
      <div className="ilan-ust">
        <div className="ilan-metin">
          <h3 className="ilan-baslik" id={`ilan-baslik-${String(pozisyon.pozisyon_id)}`}>
            {pozisyon.baslik}
          </h3>
          <p className="ilan-firma">
            {pozisyon.firma.ad} · {pozisyon.sektor.ad}
          </p>
          <p className="ilan-meta">{meta.join(' · ')}</p>
        </div>
        <button
          type="button"
          id={ayrintiDugmeKimligi(pozisyon.pozisyon_id)}
          className="buton buton-ikincil buton-kucuk"
          aria-expanded={secili}
          aria-label={`${pozisyon.baslik} ayrıntıları`}
          onClick={() => {
            onAyrintilar(pozisyon.pozisyon_id);
          }}
        >
          Ayrıntılar
        </button>
      </div>
      {gorunen.length > 0 && (
        <ul className="etiket-listesi" aria-label="Beklenen yetkinlikler">
          {gorunen.map((y) => (
            <li
              key={y.yetkinlik_id}
              className={`etiket ${y.onem === 'tercih' ? 'etiket-tercih' : ''}`}
              title={y.onem === 'tercih' ? 'Tercih sebebi' : 'Zorunlu'}
            >
              {y.ad}
              {y.onem === 'tercih' && <span className="gorsel-gizli"> (tercih sebebi)</span>}
            </li>
          ))}
          {kalan > 0 && <li className="etiket etiket-tercih">+{String(kalan)}</li>}
        </ul>
      )}
    </article>
  );
}

// Liste yeniden çizilirken (ör. panel açılınca) değişmeyen kartlar atlanır.
export const PozisyonKarti = memo(PozisyonKartiIc);
