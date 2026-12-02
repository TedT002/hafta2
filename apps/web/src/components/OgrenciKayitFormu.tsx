import { useState, type ReactElement, type SyntheticEvent } from 'react';
import { ogrenciKaydet } from '../api/client';
import type { AlanHatalari, OgrenciKayitDTO } from '../api/types';
import { ogrenciKayitDogrula } from '../utils/dogrulama';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import {
  alanaBagliHatalar,
  hatayiNormalizeEt,
  type ApiIstemciHatasi,
} from '../utils/hataMesajlari';
import { AlanHatasi } from './AlanHatasi';
import { HataKutusu } from './HataKutusu';

export interface OgrenciKayitFormuProps {
  onKaydedildi: (ogrenci: OgrenciKayitDTO) => void | Promise<void>;
  ekEylem?: ReactElement;
}

/**
 * Öğrenci kayıt formu (POST /ogrenciler, HERKESE_ACIK). `rol` ve `koordinator_id` gönderilmez:
 * rol sunucuda sabittir, koordinatör otomatik atanır (İK-33). Açılışta hiçbir istek atmaz.
 * Alan kimlikleri `ok-*` öneklidir.
 */
export function OgrenciKayitFormu({ onKaydedildi, ekEylem }: OgrenciKayitFormuProps): ReactElement {
  const [kullaniciAdi, setKullaniciAdi] = useState<string>('');
  const [eposta, setEposta] = useState<string>('');
  const [sifre, setSifre] = useState<string>('');
  const [ogrenciNo, setOgrenciNo] = useState<string>('');
  const [ad, setAd] = useState<string>('');
  const [soyad, setSoyad] = useState<string>('');
  const [bolum, setBolum] = useState<string>('');
  const [sinif, setSinif] = useState<string>('');
  const [hatalar, setHatalar] = useState<AlanHatalari>({});
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState<boolean>(false);

  async function gonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (kaydediliyor) return;
    const form = olay.currentTarget;
    setHata(null);

    const yerelHatalar = ogrenciKayitDogrula({
      kullanici_adi: kullaniciAdi,
      eposta,
      sifre,
      ogrenci_no: ogrenciNo,
      ad,
      soyad,
      bolum,
      sinif,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setHatalar(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
      return;
    }

    setKaydediliyor(true);
    setHatalar({});
    try {
      const yeni = await ogrenciKaydet({
        kullanici_adi: kullaniciAdi.trim(),
        eposta: eposta.trim(),
        sifre,
        ogrenci_no: ogrenciNo.trim(),
        ad: ad.trim(),
        soyad: soyad.trim(),
        bolum: bolum.trim(),
        sinif: Number(sinif),
      });
      setSifre('');
      setKaydediliyor(false);
      await onKaydedildi(yeni);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setHata(apiHata);
      // 409 çakışmaları (kullanıcı adı / e-posta / öğrenci no) alanın altında gösterilir.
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
          <label htmlFor="ok-ad">Ad *</label>
          <input
            id="ok-ad"
            type="text"
            required
            autoComplete="given-name"
            value={ad}
            {...alanOzellikleri('ok-ad', hatalar.ad)}
            onChange={(e) => {
              setAd(e.target.value);
            }}
          />
          <AlanHatasi id="ok-ad-hata" mesaj={hatalar.ad} />
        </div>

        <div className="form-alani">
          <label htmlFor="ok-soyad">Soyad *</label>
          <input
            id="ok-soyad"
            type="text"
            required
            autoComplete="family-name"
            value={soyad}
            {...alanOzellikleri('ok-soyad', hatalar.soyad)}
            onChange={(e) => {
              setSoyad(e.target.value);
            }}
          />
          <AlanHatasi id="ok-soyad-hata" mesaj={hatalar.soyad} />
        </div>

        <div className="form-alani">
          <label htmlFor="ok-no">Öğrenci Numarası *</label>
          <input
            id="ok-no"
            type="text"
            required
            autoComplete="off"
            value={ogrenciNo}
            {...alanOzellikleri('ok-no', hatalar.ogrenci_no)}
            onChange={(e) => {
              setOgrenciNo(e.target.value);
            }}
          />
          <AlanHatasi id="ok-no-hata" mesaj={hatalar.ogrenci_no} />
        </div>

        <div className="form-alani">
          <label htmlFor="ok-sinif">Sınıf *</label>
          <select
            id="ok-sinif"
            required
            value={sinif}
            {...alanOzellikleri('ok-sinif', hatalar.sinif)}
            onChange={(e) => {
              setSinif(e.target.value);
            }}
          >
            <option value="">Seçin...</option>
            {['1', '2', '3', '4'].map((s) => (
              <option key={s} value={s}>
                {s}. sınıf
              </option>
            ))}
          </select>
          <AlanHatasi id="ok-sinif-hata" mesaj={hatalar.sinif} />
        </div>

        <div className="form-alani form-tam-genislik">
          <label htmlFor="ok-bolum">Bölüm *</label>
          <input
            id="ok-bolum"
            type="text"
            required
            value={bolum}
            {...alanOzellikleri('ok-bolum', hatalar.bolum)}
            onChange={(e) => {
              setBolum(e.target.value);
            }}
          />
          <AlanHatasi id="ok-bolum-hata" mesaj={hatalar.bolum} />
        </div>

        <div className="form-alani">
          <label htmlFor="ok-kullanici">Kullanıcı Adı *</label>
          <input
            id="ok-kullanici"
            type="text"
            required
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={kullaniciAdi}
            {...alanOzellikleri('ok-kullanici', hatalar.kullanici_adi, 'ok-kullanici-ipucu')}
            onChange={(e) => {
              setKullaniciAdi(e.target.value);
            }}
          />
          <p id="ok-kullanici-ipucu" className="alan-ipucu">
            3-50 karakter; küçük harf, rakam, nokta, alt çizgi ve tire.
          </p>
          <AlanHatasi id="ok-kullanici-hata" mesaj={hatalar.kullanici_adi} />
        </div>

        <div className="form-alani">
          <label htmlFor="ok-eposta">E-posta *</label>
          <input
            id="ok-eposta"
            type="email"
            required
            autoComplete="email"
            value={eposta}
            {...alanOzellikleri('ok-eposta', hatalar.eposta)}
            onChange={(e) => {
              setEposta(e.target.value);
            }}
          />
          <AlanHatasi id="ok-eposta-hata" mesaj={hatalar.eposta} />
        </div>

        <div className="form-alani">
          <label htmlFor="ok-sifre">Şifre *</label>
          <input
            id="ok-sifre"
            type="password"
            required
            autoComplete="new-password"
            value={sifre}
            {...alanOzellikleri('ok-sifre', hatalar.sifre, 'ok-sifre-ipucu')}
            onChange={(e) => {
              setSifre(e.target.value);
            }}
          />
          <p id="ok-sifre-ipucu" className="alan-ipucu">
            En az 8 karakter, en fazla 72 bayt.
          </p>
          <AlanHatasi id="ok-sifre-hata" mesaj={hatalar.sifre} />
        </div>

        <div className="form-tam-genislik form-buton-alani">
          <button type="submit" className="buton buton-birincil" disabled={kaydediliyor}>
            {kaydediliyor ? 'Kaydediliyor...' : 'Öğrenci Hesabı Oluştur'}
          </button>
          {ekEylem}
        </div>
      </form>
    </>
  );
}
