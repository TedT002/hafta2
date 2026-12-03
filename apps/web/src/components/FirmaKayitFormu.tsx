import { useState, type ReactElement, type SyntheticEvent } from 'react';
import { firmaKaydet } from '../api/client';
import type { AlanHatalari, FirmaKayitDTO } from '../api/types';
import { firmaKayitDogrula } from '../utils/dogrulama';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import {
  alanaBagliHatalar,
  hatayiNormalizeEt,
  type ApiIstemciHatasi,
} from '../utils/hataMesajlari';
import { AlanHatasi } from './AlanHatasi';
import { HataKutusu } from './HataKutusu';

export interface FirmaKayitFormuProps {
  /** Kayıt başarılı olunca çağrılır (alanlar önceden temizlenir). */
  onKaydedildi: (firma: FirmaKayitDTO) => void | Promise<void>;
  /** Giriş ekranında "Giriş ekranına dön" gibi ikincil bir eylem için. */
  ekEylem?: ReactElement;
}

/**
 * Firma kayıt formu (POST /firmalar, HERKESE_ACIK). Kendi içinde kapalıdır: sayfa açılışında
 * hiçbir istek atmaz (GET /firmalar yok); hem oturumsuz giriş ekranında hem koordinatörün
 * Firmalar sekmesinde kullanılır. Alan kimlikleri `fk-*` öneklidir; aynı anda tek örnek çizilir.
 */
export function FirmaKayitFormu({ onKaydedildi, ekEylem }: FirmaKayitFormuProps): ReactElement {
  const [kullaniciAdi, setKullaniciAdi] = useState<string>('');
  const [eposta, setEposta] = useState<string>('');
  const [sifre, setSifre] = useState<string>('');
  const [ad, setAd] = useState<string>('');
  const [sehir, setSehir] = useState<string>('');
  const [web, setWeb] = useState<string>('');
  const [aciklama, setAciklama] = useState<string>('');
  const [hatalar, setHatalar] = useState<AlanHatalari>({});
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState<boolean>(false);

  async function gonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (kaydediliyor) return;
    const form = olay.currentTarget;
    setHata(null);

    const yerelHatalar = firmaKayitDogrula({
      kullanici_adi: kullaniciAdi,
      eposta,
      sifre,
      ad,
      sehir,
      web_sitesi: web,
      aciklama,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setHatalar(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
      return;
    }

    setKaydediliyor(true);
    setHatalar({});
    try {
      const yeni = await firmaKaydet({
        kullanici_adi: kullaniciAdi.trim(),
        eposta: eposta.trim(),
        sifre,
        ad: ad.trim(),
        sehir: sehir.trim() !== '' ? sehir.trim() : null,
        web_sitesi: web.trim() !== '' ? web.trim() : null,
        aciklama: aciklama.trim() !== '' ? aciklama.trim() : null,
      });
      // Şifre bellekte kalmasın: üst bileşen formu kaldırsa da kaldırmasa da alanlar temizlenir.
      setKullaniciAdi('');
      setEposta('');
      setSifre('');
      setAd('');
      setSehir('');
      setWeb('');
      setAciklama('');
      setKaydediliyor(false);
      await onKaydedildi(yeni);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setHata(apiHata);
      // 409 çakışmaları (kullanıcı adı/e-posta) alanın altında gösterilir.
      const alanlar = alanaBagliHatalar(apiHata.alanlar);
      if (Object.keys(alanlar).length > 0) {
        setHatalar(alanlar);
        ilkHataliAlanaOdaklan(form);
      }
      setKaydediliyor(false);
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

      <form
        className="form-izgara"
        noValidate
        onSubmit={(e) => {
          void gonder(e);
        }}
      >
        <div className="form-alani">
          <label htmlFor="fk-kullanici">Kullanıcı Adı *</label>
          <input
            id="fk-kullanici"
            type="text"
            required
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={kullaniciAdi}
            {...alanOzellikleri('fk-kullanici', hatalar.kullanici_adi, 'fk-kullanici-ipucu')}
            onChange={(e) => {
              setKullaniciAdi(e.target.value);
            }}
          />
          <p id="fk-kullanici-ipucu" className="alan-ipucu">
            3-50 karakter; küçük harf, rakam, nokta, alt çizgi ve tire.
          </p>
          <AlanHatasi id="fk-kullanici-hata" mesaj={hatalar.kullanici_adi} />
        </div>

        <div className="form-alani">
          <label htmlFor="fk-eposta">E-posta *</label>
          <input
            id="fk-eposta"
            type="email"
            required
            autoComplete="email"
            value={eposta}
            {...alanOzellikleri('fk-eposta', hatalar.eposta)}
            onChange={(e) => {
              setEposta(e.target.value);
            }}
          />
          <AlanHatasi id="fk-eposta-hata" mesaj={hatalar.eposta} />
        </div>

        <div className="form-alani">
          <label htmlFor="fk-sifre">Şifre *</label>
          <input
            id="fk-sifre"
            type="password"
            required
            autoComplete="new-password"
            value={sifre}
            {...alanOzellikleri('fk-sifre', hatalar.sifre, 'fk-sifre-ipucu')}
            onChange={(e) => {
              setSifre(e.target.value);
            }}
          />
          <p id="fk-sifre-ipucu" className="alan-ipucu">
            En az 8 karakter, en fazla 72 bayt.
          </p>
          <AlanHatasi id="fk-sifre-hata" mesaj={hatalar.sifre} />
        </div>

        <div className="form-alani">
          <label htmlFor="fk-ad">Firma Adı *</label>
          <input
            id="fk-ad"
            type="text"
            required
            autoComplete="organization"
            value={ad}
            {...alanOzellikleri('fk-ad', hatalar.ad)}
            onChange={(e) => {
              setAd(e.target.value);
            }}
          />
          <AlanHatasi id="fk-ad-hata" mesaj={hatalar.ad} />
        </div>

        <div className="form-alani">
          <label htmlFor="fk-sehir">Şehir</label>
          <input
            id="fk-sehir"
            type="text"
            value={sehir}
            {...alanOzellikleri('fk-sehir', hatalar.sehir)}
            onChange={(e) => {
              setSehir(e.target.value);
            }}
          />
          <AlanHatasi id="fk-sehir-hata" mesaj={hatalar.sehir} />
        </div>

        <div className="form-alani">
          <label htmlFor="fk-web">Web Sitesi</label>
          <input
            id="fk-web"
            type="url"
            placeholder="https://ornek.com"
            value={web}
            {...alanOzellikleri('fk-web', hatalar.web_sitesi)}
            onChange={(e) => {
              setWeb(e.target.value);
            }}
          />
          <AlanHatasi id="fk-web-hata" mesaj={hatalar.web_sitesi} />
        </div>

        <div className="form-alani form-tam-genislik">
          <label htmlFor="fk-aciklama">Açıklama</label>
          <textarea
            id="fk-aciklama"
            rows={2}
            value={aciklama}
            {...alanOzellikleri('fk-aciklama', hatalar.aciklama)}
            onChange={(e) => {
              setAciklama(e.target.value);
            }}
          />
          <AlanHatasi id="fk-aciklama-hata" mesaj={hatalar.aciklama} />
        </div>

        <div className="form-tam-genislik form-buton-alani">
          <button type="submit" className="buton buton-birincil" disabled={kaydediliyor}>
            {kaydediliyor ? 'Kaydediliyor...' : 'Firma Kaydı Oluştur'}
          </button>
          {ekEylem}
        </div>
      </form>
    </>
  );
}
