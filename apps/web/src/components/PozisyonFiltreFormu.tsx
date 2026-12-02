import { useId, useState, type ReactElement, type SyntheticEvent } from 'react';
import type { AlanHatalari, PozisyonFiltresi, SektorDTO, YetkinlikDTO } from '../api/types';
import {
  CALISMA_SEKLI_SECENEKLERI,
  POZISYON_TURU_SECENEKLERI,
  SEVIYE_SECENEKLERI,
} from '../utils/bicim';
import { pozisyonYetkinligiSec } from '../utils/filtreKurallari';
import { AlanHatasi } from './AlanHatasi';

export interface FiltreSecenekleri {
  sektorler: SektorDTO[];
  yetkinlikler: YetkinlikDTO[];
  sehirler: string[];
  firmalar: { firma_id: number; ad: string }[];
}

/** Her seçenek listesi için ayrı: yalnızca yüklenmeyen/yüklenemeyen listenin select'i kilitlenir. */
export type SecenekDevreDisi = Record<keyof FiltreSecenekleri, boolean>;

export interface PozisyonFiltreFormuProps {
  deger: PozisyonFiltresi;
  secenekler: FiltreSecenekleri;
  devreDisi: SecenekDevreDisi;
  yukleniyor: boolean;
  alanHatalari: AlanHatalari;
  onUygula: (filtre: PozisyonFiltresi) => void;
  /** Firma rolü: firma filtresi oturumdaki firmaya sabittir; seçici çizilmez. */
  firmaGizli?: boolean;
}

/**
 * URL'den gelen kimlik seçenek listesinde yoksa (ör. liste 100 kayıtla sınırlı) select "Tümü"
 * gösterip filtreyi sessizce uygulamasın: değer `#id` seçeneğiyle görünür kalır.
 */
function eksikSecenek(deger: number | undefined, varMi: boolean): ReactElement | null {
  return deger !== undefined && !varMi ? <option value={deger}>#{String(deger)}</option> : null;
}

function sayiya(deger: string): number | undefined {
  return deger === '' ? undefined : Number(deger);
}

export function PozisyonFiltreFormu({
  deger,
  secenekler,
  devreDisi,
  yukleniyor,
  alanHatalari,
  onUygula,
  firmaGizli = false,
}: PozisyonFiltreFormuProps): ReactElement {
  // Taslak: "Ara"ya basılana kadar yalnızca bu bileşende yaşar.
  const [taslak, setTaslak] = useState<PozisyonFiltresi>(deger);
  const kimlik = useId();
  const id = (ad: string): string => `${kimlik}-${ad}`;
  const seviyeKilitli = taslak.yetkinlik_id === undefined;

  function guncelle(parca: Partial<PozisyonFiltresi>): void {
    setTaslak((onceki) => ({ ...onceki, ...parca }));
  }

  function gonder(olay: SyntheticEvent<HTMLFormElement>): void {
    olay.preventDefault();
    const ara = taslak.ara?.trim();
    onUygula({ ...taslak, ara: ara === undefined || ara === '' ? undefined : ara });
  }

  function alan(
    ad: keyof PozisyonFiltresi,
    etiket: string,
    govde: ReactElement,
    yardim?: ReactElement,
  ): ReactElement {
    const hata = alanHatalari[ad];
    return (
      <div className="form-alani">
        <label htmlFor={id(ad)}>{etiket}</label>
        {govde}
        {yardim}
        <AlanHatasi id={id(`${ad}-hata`)} mesaj={hata} />
      </div>
    );
  }

  function aciklayan(ad: keyof PozisyonFiltresi, ek?: string): string | undefined {
    const parcalar = [ek, alanHatalari[ad] === undefined ? undefined : id(`${ad}-hata`)].filter(
      (p): p is string => p !== undefined,
    );
    return parcalar.length > 0 ? parcalar.join(' ') : undefined;
  }

  return (
    <form className="kart filtre-paneli" onSubmit={gonder} aria-label="Pozisyon filtreleri">
      <h2 className="panel-baslik">Filtreler</h2>

      {alan(
        'ara',
        'Başlıkta ara',
        <input
          id={id('ara')}
          type="search"
          maxLength={100}
          value={taslak.ara ?? ''}
          aria-describedby={aciklayan('ara')}
          aria-invalid={alanHatalari.ara !== undefined}
          onChange={(e) => {
            guncelle({ ara: e.target.value });
          }}
        />,
      )}

      {alan(
        'sektor_id',
        'Sektör',
        <select
          id={id('sektor_id')}
          disabled={devreDisi.sektorler}
          value={taslak.sektor_id === undefined ? '' : String(taslak.sektor_id)}
          aria-describedby={aciklayan('sektor_id')}
          onChange={(e) => {
            guncelle({ sektor_id: sayiya(e.target.value) });
          }}
        >
          <option value="">Tümü</option>
          {eksikSecenek(
            taslak.sektor_id,
            secenekler.sektorler.some((s) => s.sektor_id === taslak.sektor_id),
          )}
          {secenekler.sektorler.map((s) => (
            <option key={s.sektor_id} value={s.sektor_id}>
              {s.ad}
            </option>
          ))}
        </select>,
      )}

      {!firmaGizli &&
        alan(
          'firma_id',
          'Firma',
          <select
            id={id('firma_id')}
            disabled={devreDisi.firmalar}
            value={taslak.firma_id === undefined ? '' : String(taslak.firma_id)}
            aria-describedby={aciklayan('firma_id')}
            onChange={(e) => {
              guncelle({ firma_id: sayiya(e.target.value) });
            }}
          >
            <option value="">Tümü</option>
            {eksikSecenek(
              taslak.firma_id,
              secenekler.firmalar.some((f) => f.firma_id === taslak.firma_id),
            )}
            {secenekler.firmalar.map((f) => (
              <option key={f.firma_id} value={f.firma_id}>
                {f.ad}
              </option>
            ))}
          </select>,
        )}

      {alan(
        'yetkinlik_id',
        'Yetkinlik',
        <select
          id={id('yetkinlik_id')}
          disabled={devreDisi.yetkinlikler}
          value={taslak.yetkinlik_id === undefined ? '' : String(taslak.yetkinlik_id)}
          aria-describedby={aciklayan('yetkinlik_id')}
          onChange={(e) => {
            // Yetkinlik değişince/temizlenince bağımlı seviye de temizlenir.
            setTaslak((onceki) => pozisyonYetkinligiSec(onceki, sayiya(e.target.value)));
          }}
        >
          <option value="">Tümü</option>
          {eksikSecenek(
            taslak.yetkinlik_id,
            secenekler.yetkinlikler.some((y) => y.yetkinlik_id === taslak.yetkinlik_id),
          )}
          {secenekler.yetkinlikler.map((y) => (
            <option key={y.yetkinlik_id} value={y.yetkinlik_id}>
              {y.ad}
            </option>
          ))}
        </select>,
      )}

      {alan(
        'seviye_id',
        'Seviyem',
        <select
          id={id('seviye_id')}
          disabled={seviyeKilitli}
          value={taslak.seviye_id === undefined ? '' : String(taslak.seviye_id)}
          aria-describedby={aciklayan('seviye_id', id('seviye-yardim'))}
          aria-invalid={alanHatalari.seviye_id !== undefined}
          onChange={(e) => {
            guncelle({ seviye_id: sayiya(e.target.value) });
          }}
        >
          <option value="">Tümü</option>
          {SEVIYE_SECENEKLERI.map((s) => (
            <option key={s.deger} value={s.deger}>
              {s.etiket}
            </option>
          ))}
        </select>,
        <p className="yardim-metni" id={id('seviye-yardim')}>
          {seviyeKilitli
            ? 'Önce bir yetkinlik seçin.'
            : 'Seçtiğiniz seviyede veya daha düşük seviyede bu yetkinliği bekleyen pozisyonlar listelenir.'}
        </p>,
      )}

      {alan(
        'calisma_sekli',
        'Çalışma şekli',
        <select
          id={id('calisma_sekli')}
          value={taslak.calisma_sekli ?? ''}
          aria-describedby={aciklayan('calisma_sekli')}
          onChange={(e) => {
            const secilen = CALISMA_SEKLI_SECENEKLERI.find((s) => s.deger === e.target.value);
            guncelle({ calisma_sekli: secilen?.deger });
          }}
        >
          <option value="">Tümü</option>
          {CALISMA_SEKLI_SECENEKLERI.map((s) => (
            <option key={s.deger} value={s.deger}>
              {s.etiket}
            </option>
          ))}
        </select>,
      )}

      {alan(
        'pozisyon_turu',
        'Pozisyon türü',
        <select
          id={id('pozisyon_turu')}
          value={taslak.pozisyon_turu ?? ''}
          aria-describedby={aciklayan('pozisyon_turu')}
          onChange={(e) => {
            const secilen = POZISYON_TURU_SECENEKLERI.find((s) => s.deger === e.target.value);
            guncelle({ pozisyon_turu: secilen?.deger });
          }}
        >
          <option value="">Tümü</option>
          {POZISYON_TURU_SECENEKLERI.map((s) => (
            <option key={s.deger} value={s.deger}>
              {s.etiket}
            </option>
          ))}
        </select>,
      )}

      {alan(
        'sehir',
        'Şehir',
        <select
          id={id('sehir')}
          disabled={devreDisi.sehirler}
          value={taslak.sehir ?? ''}
          aria-describedby={aciklayan('sehir')}
          onChange={(e) => {
            guncelle({ sehir: e.target.value === '' ? undefined : e.target.value });
          }}
        >
          <option value="">Tümü</option>
          {taslak.sehir !== undefined && !secenekler.sehirler.includes(taslak.sehir) && (
            <option value={taslak.sehir}>{taslak.sehir}</option>
          )}
          {secenekler.sehirler.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>,
      )}

      <div className="form-buton-alani">
        <button type="submit" className="buton buton-birincil" disabled={yukleniyor}>
          Ara
        </button>
      </div>
    </form>
  );
}
