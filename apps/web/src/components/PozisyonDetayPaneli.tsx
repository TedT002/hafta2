import { useEffect, useRef, useState, type ReactElement } from 'react';
import { pozisyonGetir } from '../api/client';
import type { PozisyonBeklentisiDTO, PozisyonDetayDTO } from '../api/types';
import { calismaSekliEtiketi, pozisyonTuruEtiketi, tarihBicimle } from '../utils/bicim';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';
import { SeviyeOnayRozeti } from './DurumRozeti';
import { HataKutusu } from './HataKutusu';

export interface PozisyonDetayPaneliProps {
  pozisyonId: number;
  onKapat: () => void;
}

function BeklentiTablosu({
  baslik,
  satirlar,
}: {
  baslik: string;
  satirlar: PozisyonBeklentisiDTO[];
}): ReactElement | null {
  if (satirlar.length === 0) {
    return null;
  }
  return (
    <section className="detay-bolum">
      <h4>{baslik}</h4>
      <div className="tablo-sarici">
        <table className="tablo tablo-yogun">
          <caption className="gorsel-gizli">{baslik} yetkinlikler</caption>
          <thead>
            <tr>
              <th scope="col">Yetkinlik</th>
              <th scope="col">Kategori</th>
              <th scope="col">En az</th>
            </tr>
          </thead>
          <tbody>
            {satirlar.map((b) => (
              <tr key={b.yetkinlik_id}>
                <td>{b.yetkinlik}</td>
                <td className="metin-soluk">{b.kategori}</td>
                <td>
                  <SeviyeOnayRozeti seviye={b.min_seviye} onayDuzeyi={b.min_onay_duzeyi} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const ODAKLANABILIR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal panel (masaüstünde sağ, mobilde alt). Arkası nötr perdeyle örtülür; perdeye tıklama,
 * Esc veya "Kapat" kapatır. Açılınca odak başlığa gider ve Tab/Shift+Tab panel içinde döner;
 * kapanınca odağı açan düğmeye geri verme işi çağıran tarafta (paneliKapat) yapılır.
 * Kendi isteğini yönetir; pozisyon değişince önceki istek iptal edilir.
 */
export function PozisyonDetayPaneli({
  pozisyonId,
  onKapat,
}: PozisyonDetayPaneliProps): ReactElement {
  const [detay, setDetay] = useState<PozisyonDetayDTO | null>(null);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [deneme, setDeneme] = useState<number>(0);
  const baslikRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    baslikRef.current?.focus();
  }, [pozisyonId]);

  useEffect(() => {
    const denetleyici = new AbortController();
    async function getir(): Promise<void> {
      setDetay(null);
      setHata(null);
      try {
        const sonuc = await pozisyonGetir(pozisyonId, denetleyici.signal);
        if (!denetleyici.signal.aborted) {
          setDetay(sonuc);
        }
      } catch (err) {
        if (!denetleyici.signal.aborted) {
          setHata(hatayiNormalizeEt(err));
        }
      }
    }
    void getir();
    return () => {
      denetleyici.abort();
    };
  }, [pozisyonId, deneme]);

  useEffect(() => {
    function tusaBasildi(olay: KeyboardEvent): void {
      if (olay.key === 'Escape') {
        onKapat();
        return;
      }
      if (olay.key !== 'Tab' || panelRef.current === null) {
        return;
      }
      // Odak tuzağı: içerik yüklendikçe değiştiği için odaklanabilirler her Tab'de yeniden bulunur.
      const panel = panelRef.current;
      const liste = Array.from(panel.querySelectorAll<HTMLElement>(ODAKLANABILIR));
      const ilk = liste[0];
      const son = liste[liste.length - 1];
      if (ilk === undefined || son === undefined) {
        olay.preventDefault();
        panel.focus();
        return;
      }
      const aktif = document.activeElement;
      // Başlık/panel (tabIndex=-1) ya da panel dışı: geri gidişte sona, ileri gidişte başa sar.
      const iceride = aktif instanceof Node && panel.contains(aktif);
      const listede = aktif instanceof HTMLElement && liste.includes(aktif);
      if (olay.shiftKey && (aktif === ilk || !listede || !iceride)) {
        olay.preventDefault();
        son.focus();
      } else if (!olay.shiftKey && (aktif === son || !iceride)) {
        olay.preventDefault();
        ilk.focus();
      }
    }
    document.addEventListener('keydown', tusaBasildi);
    return () => {
      document.removeEventListener('keydown', tusaBasildi);
    };
  }, [onKapat]);

  const zorunlu = detay?.beklentiler.filter((b) => b.onem === 'zorunlu') ?? [];
  const tercih = detay?.beklentiler.filter((b) => b.onem === 'tercih') ?? [];
  const yukleniyor = detay === null && hata === null;

  return (
    <>
      <div className="detay-perde" aria-hidden="true" onClick={onKapat} />
      <div
        ref={panelRef}
        className="detay-paneli"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detay-baslik"
        aria-busy={yukleniyor}
        tabIndex={-1}
      >
        <div className="detay-paneli-ust">
          <h3 id="detay-baslik" ref={baslikRef} tabIndex={-1}>
            {detay?.baslik ?? 'Pozisyon ayrıntısı'}
          </h3>
          <button type="button" className="buton buton-ikincil buton-kucuk" onClick={onKapat}>
            Kapat
          </button>
        </div>

        {yukleniyor && <p className="metin-soluk">Yükleniyor…</p>}

        {hata !== null &&
          (hata.httpDurum === 404 ? (
            <p className="bos-durum-baslik">Bu pozisyon artık yayında değil.</p>
          ) : (
            <HataKutusu
              hata={hata}
              tekrarDene={() => {
                setDeneme((n) => n + 1);
              }}
            />
          ))}

        {detay !== null && (
          <div className="detay-icerik">
            <p className="ilan-firma">
              {detay.firma.ad} · {detay.sektor.ad}
            </p>
            <p className="ilan-meta">
              {[
                detay.sehir ?? calismaSekliEtiketi(detay.calisma_sekli),
                ...(detay.sehir === null ? [] : [calismaSekliEtiketi(detay.calisma_sekli)]),
                pozisyonTuruEtiketi(detay.pozisyon_turu),
                tarihBicimle(detay.olusturma_tarihi),
              ]
                .filter((p) => p !== '')
                .join(' · ')}
            </p>
            {detay.aciklama !== null && detay.aciklama !== '' && (
              <p className="detay-aciklama">{detay.aciklama}</p>
            )}

            <h4 className="detay-ana-baslik">Beklenen yetkinlikler</h4>
            {detay.beklentiler.length === 0 && (
              <p className="metin-soluk">Bu pozisyon için yetkinlik beklentisi tanımlı değil.</p>
            )}
            <BeklentiTablosu baslik="Zorunlu" satirlar={zorunlu} />
            <BeklentiTablosu baslik="Tercih sebebi" satirlar={tercih} />

            <section className="detay-bolum">
              <h4>Firma hakkında</h4>
              <dl className="detay-listesi">
                <dt>Firma</dt>
                <dd>{detay.firma.ad}</dd>
                {detay.firma.sehir !== null && (
                  <>
                    <dt>Şehir</dt>
                    <dd>{detay.firma.sehir}</dd>
                  </>
                )}
                {detay.firma.web_sitesi !== null && (
                  <>
                    <dt>Web sitesi</dt>
                    <dd>{detay.firma.web_sitesi}</dd>
                  </>
                )}
                {detay.firma.aciklama !== null && (
                  <>
                    <dt>Açıklama</dt>
                    <dd>{detay.firma.aciklama}</dd>
                  </>
                )}
              </dl>
            </section>
          </div>
        )}
      </div>
    </>
  );
}
