import { forwardRef } from 'react';
import type { SektorKarsilastirmaDTO } from '../api/types';
import { esikNotuMetni, karsilamaOzetMetni } from '../utils/bicim';
import { KarsilastirmaSonucRozeti } from './DurumRozeti';

/**
 * Sade özet: tek cümle + üç sayaç + eşik notu. Cümle başlıktır ve odaklanabilir:
 * "Karşılaştır" sonrası odak buraya taşınır, ekran okuyucu sonucu hemen okur.
 */
export const KarsilastirmaOzeti = forwardRef<HTMLHeadingElement, { veri: SektorKarsilastirmaDTO }>(
  function KarsilastirmaOzeti({ veri }, ref) {
    const { ozet } = veri;
    return (
      <div className="karsilastirma-ozeti">
        <p className="ogrenci-satiri">
          {veri.ogrenci.ad} {veri.ogrenci.soyad}{' '}
          {!veri.ogrenci.aktif_mi && <span className="rozet rozet-pasif">Pasif hesap</span>}{' '}
          <span className="metin-soluk">
            · {veri.ogrenci.ogrenci_no} · {veri.ogrenci.bolum}
          </span>
        </p>
        <h3 className="ozet-baslik" tabIndex={-1} ref={ref}>
          {/* Bilgi durumunda (pozisyon/eşik yok) "0 yetkinlikten hiçbiri" cümlesi yanıltıcı olur. */}
          {veri.bilgi === null
            ? `${veri.sektor.ad} sektöründe ${karsilamaOzetMetni(ozet)}`
            : `${veri.sektor.ad} sektörü`}
        </h3>
        {ozet.toplam > 0 && (
          <ul className="sayac-satiri" aria-label="Sonuç dağılımı">
            <li>
              <span className="sayac-sayi">{ozet.karsilanan}</span>
              <KarsilastirmaSonucRozeti sonuc="Karşılanıyor" />
            </li>
            <li>
              <span className="sayac-sayi">{ozet.seviye_yetersiz}</span>
              <KarsilastirmaSonucRozeti sonuc="Seviye yetersiz" />
            </li>
            <li>
              <span className="sayac-sayi">{ozet.eksik}</span>
              <KarsilastirmaSonucRozeti sonuc="Eksik" />
            </li>
          </ul>
        )}
        {veri.aktif_pozisyon_sayisi > 0 && (
          <p className="alt-metin">
            {esikNotuMetni(veri.sektor.ad, veri.aktif_pozisyon_sayisi, veri.esik_yuzde)}
          </p>
        )}
      </div>
    );
  },
);
