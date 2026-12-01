import type { ReactElement } from 'react';
import type { StajDurum } from '../api/types';
import { sonucRozetiBilgisi } from '../utils/karsilastirma';

const STAJ_ETIKETLERI: Readonly<Record<StajDurum, { etiket: string; sinif: string }>> = {
  planlandi: { etiket: 'Planlandı', sinif: 'rozet-bilgi' },
  devam_ediyor: { etiket: 'Devam Ediyor', sinif: 'rozet-uyari' },
  tamamlandi: { etiket: 'Tamamlandı', sinif: 'rozet-basari' },
  iptal: { etiket: 'İptal', sinif: 'rozet-pasif' },
};

export function StajDurumRozeti({ durum }: { durum: StajDurum }): ReactElement {
  const bilgi = STAJ_ETIKETLERI[durum];
  return <span className={`rozet ${bilgi.sinif}`}>{bilgi.etiket}</span>;
}

export function AktiflikRozeti({ aktifMi }: { aktifMi: boolean }): ReactElement {
  return (
    <span className={`rozet ${aktifMi ? 'rozet-basari' : 'rozet-pasif'}`}>
      {aktifMi ? 'Aktif' : 'Pasif'}
    </span>
  );
}

/** "Orta · Koordinatör onaylı": renk değil metin anlam taşır. */
export function SeviyeOnayRozeti({
  seviye,
  onayDuzeyi,
}: {
  seviye: string;
  onayDuzeyi: string;
}): ReactElement {
  return <span className="rozet rozet-bilgi">{`${seviye} · ${onayDuzeyi}`}</span>;
}

/** Karşılaştırma sonucu: renk + her zaman görünen metin (renk körü kullanıcı için). */
export function KarsilastirmaSonucRozeti({ sonuc }: { sonuc: string }): ReactElement {
  const bilgi = sonucRozetiBilgisi(sonuc);
  return <span className={`rozet ${bilgi.sinif}`}>{bilgi.etiket}</span>;
}
