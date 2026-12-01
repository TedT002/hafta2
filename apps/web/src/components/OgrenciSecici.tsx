import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { ogrencileriFiltrele } from '../api/client';
import type { OgrenciListeDTO } from '../api/types';

const GECIKME_MS = 300;
const EN_AZ_KARAKTER = 2;
const ONERI_SAYISI = 8;

export interface SeciliOgrenci {
  ogrenci_id: number;
  /** Girdide gösterilen metin: "Ece Yalçınkaya". */
  etiket: string;
}

export interface OgrenciSeciciProps {
  etiket: string;
  secili: SeciliOgrenci | null;
  onSec: (ogrenci: SeciliOgrenci | null) => void;
}

type AramaDurumu = 'bosta' | 'yukleniyor' | 'tamam' | 'hata';

/**
 * WAI-ARIA "list autocomplete" combobox'ı. Odak her zaman girdide kalır; seçenekler
 * `aria-activedescendant` ile işaretlenir. Arama 300 ms gecikmeli, en az 2 karakter ve
 * her yeni aramada önceki istek iptal edilir (eski yanıt yeni sonucun üstüne yazılmaz).
 */
export function OgrenciSecici({ etiket, secili, onSec }: OgrenciSeciciProps): ReactElement {
  const kimlik = useId();
  const girdiKimligi = `${kimlik}-girdi`;
  const listeKimligi = `${kimlik}-liste`;
  const durumKimligi = `${kimlik}-durum`;
  const ipucuKimligi = `${kimlik}-ipucu`;
  const secenekKimligi = (n: number): string => `${kimlik}-secenek-${String(n)}`;

  // `duzenleniyor` iken girdi `metin`i, değilken seçili öğrencinin adını gösterir:
  // seçim ile girdi metni tek kaynaktan (secili) türetilir, ikinci bir kopya tutulmaz.
  const [duzenleniyor, setDuzenleniyor] = useState<boolean>(false);
  const [metin, setMetin] = useState<string>('');
  const [oneriler, setOneriler] = useState<OgrenciListeDTO[]>([]);
  const [durum, setDurum] = useState<AramaDurumu>('bosta');
  const [acik, setAcik] = useState<boolean>(false);
  const [aktif, setAktif] = useState<number>(-1);
  // Enter ile listeden seçilmeden gönderim denendiğinde gösterilen uyarı (dinamik duyuru).
  const [uyari, setUyari] = useState<string>('');
  const zamanlayici = useRef<number | undefined>(undefined);
  const denetleyici = useRef<AbortController | null>(null);

  function aramayiIptalEt(): void {
    window.clearTimeout(zamanlayici.current);
    denetleyici.current?.abort();
    denetleyici.current = null;
  }

  // Bileşen kapanırken bekleyen zamanlayıcı ve istek temizlenir.
  useEffect(() => aramayiIptalEt, []);

  function aramaPlanla(deger: string): void {
    aramayiIptalEt();
    setUyari('');
    const kirpik = deger.trim();
    if (kirpik.length < EN_AZ_KARAKTER) {
      setOneriler([]);
      setDurum('bosta');
      setAcik(false);
      return;
    }
    setDurum('yukleniyor');
    zamanlayici.current = window.setTimeout(() => {
      const yeni = new AbortController();
      denetleyici.current = yeni;
      ogrencileriFiltrele({ ara: kirpik, limit: ONERI_SAYISI }, yeni.signal)
        .then((sonuc) => {
          if (yeni.signal.aborted) return;
          setOneriler(sonuc.veri);
          setDurum('tamam');
          setAcik(true);
          setAktif(-1);
        })
        .catch(() => {
          if (yeni.signal.aborted) return;
          // Kullanıcıya sade bir metin gösterilir (durum satırı); ham hata metni sızdırılmaz.
          setOneriler([]);
          setDurum('hata');
          setAcik(false);
        });
    }, GECIKME_MS);
  }

  function sec(ogrenci: OgrenciListeDTO): void {
    aramayiIptalEt();
    onSec({ ogrenci_id: ogrenci.ogrenci_id, etiket: `${ogrenci.ad} ${ogrenci.soyad}` });
    setUyari('');
    setDuzenleniyor(false);
    setMetin('');
    setOneriler([]);
    setDurum('bosta');
    setAcik(false);
    setAktif(-1);
  }

  function temizle(): void {
    aramayiIptalEt();
    onSec(null);
    setUyari('');
    setDuzenleniyor(false);
    setMetin('');
    setOneriler([]);
    setDurum('bosta');
    setAcik(false);
    document.getElementById(girdiKimligi)?.focus();
  }

  function tusaBasildi(olay: KeyboardEvent<HTMLInputElement>): void {
    switch (olay.key) {
      case 'ArrowDown':
        if (oneriler.length === 0) return;
        olay.preventDefault();
        setAcik(true);
        setAktif((n) => (n + 1) % oneriler.length);
        break;
      case 'ArrowUp':
        if (oneriler.length === 0) return;
        olay.preventDefault();
        setAcik(true);
        setAktif((n) => (n <= 0 ? oneriler.length - 1 : n - 1));
        break;
      case 'Enter': {
        // 1) Liste açık ve bir seçenek işaretliyse onu seçer.
        const secenek = oneriler[aktif];
        if (acik && secenek !== undefined) {
          olay.preventDefault();
          sec(secenek);
          break;
        }
        // 2) Düzenleme sürüyorsa (metin boş değil ve seçili öğrenciden farklı) form gönderilmez:
        // aksi halde ekranda "Emre" yazarken form sessizce eski öğrenciyle giderdi.
        if (duzenlemeSuruyor) {
          olay.preventDefault();
          const tek = oneriler[0];
          if (durum === 'tamam' && oneriler.length === 1 && tek !== undefined) {
            sec(tek);
          } else {
            setUyari('Listeden bir öğrenci seçin.');
          }
        }
        break;
      }
      case 'Escape':
        if (acik) {
          // Esc yalnızca listeyi kapatır; başka bir bileşenin Esc'ini tetiklemesin.
          olay.preventDefault();
          olay.stopPropagation();
          setAcik(false);
          setAktif(-1);
        }
        break;
      default:
    }
  }

  const duzenlemeSuruyor =
    duzenleniyor && metin.trim() !== '' && metin.trim() !== (secili?.etiket ?? '');
  const girdiDegeri = duzenleniyor ? metin : (secili?.etiket ?? '');
  const listeGorunur = acik && oneriler.length > 0;
  const durumMetni =
    uyari !== ''
      ? uyari
      : durum === 'yukleniyor'
        ? 'Öğrenciler aranıyor…'
        : durum === 'hata'
          ? 'Öğrenci araması yapılamadı. Tekrar yazarak deneyin.'
          : durum === 'tamam' && oneriler.length === 0
            ? 'Eşleşen öğrenci bulunamadı'
            : durum === 'tamam'
              ? `${String(oneriler.length)} öğrenci bulundu`
              : '';

  return (
    <div className="form-alani ogrenci-secici">
      <label htmlFor={girdiKimligi}>{etiket}</label>
      <div className="secici-kutu">
        <div className="secici-girdi-satiri">
          <input
            id={girdiKimligi}
            type="text"
            role="combobox"
            autoComplete="off"
            maxLength={100}
            placeholder="Ad, soyad veya öğrenci numarası"
            aria-expanded={listeGorunur}
            aria-controls={listeKimligi}
            aria-autocomplete="list"
            aria-activedescendant={listeGorunur && aktif >= 0 ? secenekKimligi(aktif) : undefined}
            aria-describedby={`${ipucuKimligi} ${durumKimligi}`}
            value={girdiDegeri}
            onChange={(e) => {
              setDuzenleniyor(true);
              setMetin(e.target.value);
              aramaPlanla(e.target.value);
            }}
            onKeyDown={tusaBasildi}
            onBlur={() => {
              // Seçim yapılmadan çıkılırsa yarım yazılan metin atılır; önceki seçim geri görünür.
              aramayiIptalEt();
              setDuzenleniyor(false);
              setAcik(false);
              setAktif(-1);
              setDurum('bosta');
            }}
          />
          {secili !== null && (
            <button type="button" className="buton buton-ikincil buton-kucuk" onClick={temizle}>
              Temizle
            </button>
          )}
        </div>
        <ul
          id={listeKimligi}
          role="listbox"
          aria-label={`${etiket} önerileri`}
          className="secici-listesi"
          hidden={!listeGorunur}
        >
          {oneriler.map((o, i) => (
            <li
              key={o.ogrenci_id}
              id={secenekKimligi(i)}
              role="option"
              aria-selected={i === aktif}
              className={i === aktif ? 'secici-secenek secici-secenek-aktif' : 'secici-secenek'}
              // mousedown: girdi odağını kaybetmeden (blur tetiklenmeden) seçimi yapar.
              onMouseDown={(e) => {
                e.preventDefault();
                sec(o);
              }}
            >
              <span className="secici-ad">
                {o.ad} {o.soyad}
              </span>
              <span className="metin-soluk">
                {o.ogrenci_no} · {o.bolum}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {/* Statik ipucu: girdinin aria-describedby'ında; yalnızca kullanıcı yazmıyorken görünür. */}
      <p className="yardim-metni" id={ipucuKimligi}>
        {duzenleniyor
          ? ''
          : secili === null
            ? 'En az 2 karakter yazın.'
            : "Değiştirmek için yazın veya Temizle'ye basın."}
      </p>
      {/* role=status yalnızca dinamik metni (sonuç sayısı, hata, uyarı) duyurur; boşken boştur. */}
      <p className="yardim-metni" id={durumKimligi} role="status">
        {durumMetni}
      </p>
    </div>
  );
}
