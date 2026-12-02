import { useState, type ReactElement, type SyntheticEvent } from 'react';
import { firmaGuncelle } from '../api/client';
import type { AlanHatalari, FirmaDTO, SektorDTO } from '../api/types';
import { degisiklikVarMi, firmaFarki } from '../utils/degisiklik';
import { firmaGuncelleDogrula } from '../utils/dogrulama';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import {
  alanaBagliHatalar,
  hatayiNormalizeEt,
  type ApiIstemciHatasi,
} from '../utils/hataMesajlari';
import { AlanHatasi } from './AlanHatasi';
import { BilgiMesaji } from './BilgiMesaji';
import { HataKutusu } from './HataKutusu';

export interface FirmaGuncelleFormuProps {
  firma: FirmaDTO;
  sektorler: SektorDTO[];
  /** Başarılı güncellemeden sonra yeni kayıtla çağrılır; üst bileşen `key` ile formu yeniden kurar. */
  onGuncellendi: (guncellenen: FirmaDTO) => void | Promise<void>;
}

/**
 * Firma profili güncelleme formu (PATCH /firmalar/:id). Koordinatörün seçtiği firma ve firma
 * rolünün kendi kaydı aynı bileşeni kullanır. Form değerleri `firma` prop'undan YALNIZCA ilk
 * çizimde alınır; kayıt değişince üst bileşen `key` değiştirerek formu sıfırlar (çift kaynak yok).
 */
export function FirmaGuncelleFormu({
  firma,
  sektorler,
  onGuncellendi,
}: FirmaGuncelleFormuProps): ReactElement {
  const [ad, setAd] = useState<string>(firma.ad);
  const [sehir, setSehir] = useState<string>(firma.sehir ?? '');
  const [web, setWeb] = useState<string>(firma.web_sitesi ?? '');
  const [aciklama, setAciklama] = useState<string>(firma.aciklama ?? '');
  const [sektorId, setSektorId] = useState<string>(
    firma.sektor_id !== null ? String(firma.sektor_id) : '',
  );
  const [hatalar, setHatalar] = useState<AlanHatalari>({});
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [guncelleniyor, setGuncelleniyor] = useState<boolean>(false);

  async function gonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    const form = olay.currentTarget;
    setHata(null);
    setBilgi(null);
    const degerler = { ad, sehir, web_sitesi: web, aciklama, sektor_id: sektorId };
    const yerelHatalar = firmaGuncelleDogrula(degerler);
    if (Object.keys(yerelHatalar).length > 0) {
      setHatalar(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
      return;
    }

    // Yalnızca değişen alanlar gönderilir; fark yoksa istek atılmaz.
    const fark = firmaFarki(firma, degerler);
    if (!degisiklikVarMi(fark)) {
      setHatalar({});
      setBilgi('Değişiklik yok.');
      return;
    }

    setGuncelleniyor(true);
    setHatalar({});
    try {
      const guncellenen = await firmaGuncelle(firma.firma_id, fark);
      setGuncelleniyor(false);
      await onGuncellendi(guncellenen);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setHata(apiHata);
      const alanlar = alanaBagliHatalar(apiHata.alanlar);
      if (Object.keys(alanlar).length > 0) {
        setHatalar(alanlar);
        ilkHataliAlanaOdaklan(form);
      }
      setGuncelleniyor(false);
    }
  }

  return (
    <>
      <HataKutusu
        hata={hata}
        kapat={() => {
          setHata(null);
        }}
      />
      <BilgiMesaji mesaj={bilgi} />

      <form
        className="form-izgara"
        noValidate
        onSubmit={(e) => {
          void gonder(e);
        }}
      >
        <div className="form-alani">
          <label htmlFor="fg-ad">Firma Adı *</label>
          <input
            id="fg-ad"
            type="text"
            required
            value={ad}
            {...alanOzellikleri('fg-ad', hatalar.ad)}
            onChange={(e) => {
              setAd(e.target.value);
            }}
          />
          <AlanHatasi id="fg-ad-hata" mesaj={hatalar.ad} />
        </div>

        <div className="form-alani">
          <label htmlFor="fg-sektor">Sektör</label>
          <select
            id="fg-sektor"
            value={sektorId}
            {...alanOzellikleri('fg-sektor', hatalar.sektor_id)}
            onChange={(e) => {
              setSektorId(e.target.value);
            }}
          >
            {/* API sektor_id için null kabul etmez: sektörü olan firmada boş seçenek kapalıdır. */}
            <option value="" disabled={firma.sektor_id !== null}>
              Sektör seçin...
            </option>
            {sektorler.map((s) => (
              <option key={s.sektor_id} value={String(s.sektor_id)}>
                {s.ad}
              </option>
            ))}
          </select>
          <AlanHatasi id="fg-sektor-hata" mesaj={hatalar.sektor_id} />
        </div>

        <div className="form-alani">
          <label htmlFor="fg-sehir">Şehir</label>
          <input
            id="fg-sehir"
            type="text"
            value={sehir}
            {...alanOzellikleri('fg-sehir', hatalar.sehir)}
            onChange={(e) => {
              setSehir(e.target.value);
            }}
          />
          <AlanHatasi id="fg-sehir-hata" mesaj={hatalar.sehir} />
        </div>

        <div className="form-alani">
          <label htmlFor="fg-web">Web Sitesi</label>
          <input
            id="fg-web"
            type="url"
            placeholder="https://ornek.com"
            value={web}
            {...alanOzellikleri('fg-web', hatalar.web_sitesi)}
            onChange={(e) => {
              setWeb(e.target.value);
            }}
          />
          <AlanHatasi id="fg-web-hata" mesaj={hatalar.web_sitesi} />
        </div>

        <div className="form-alani form-tam-genislik">
          <label htmlFor="fg-aciklama">Açıklama</label>
          <textarea
            id="fg-aciklama"
            rows={3}
            value={aciklama}
            {...alanOzellikleri('fg-aciklama', hatalar.aciklama)}
            onChange={(e) => {
              setAciklama(e.target.value);
            }}
          />
          <AlanHatasi id="fg-aciklama-hata" mesaj={hatalar.aciklama} />
        </div>

        <div className="form-tam-genislik">
          <button type="submit" className="buton buton-birincil" disabled={guncelleniyor}>
            {guncelleniyor ? 'Güncelleniyor...' : 'Profili Güncelle'}
          </button>
        </div>
      </form>
    </>
  );
}
