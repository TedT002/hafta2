import type { ReactElement } from 'react';
import type { StajDurum } from '../api/types';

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
