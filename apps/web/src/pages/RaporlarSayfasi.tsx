import { useEffect, useId, useState, type ReactElement } from 'react';
import { sektorleriGetir, talepRaporunuGetir } from '../api/client';
import type { SektorDTO, TalepRaporuDTO } from '../api/types';
import { BilgiKutusu } from '../components/BilgiKutusu';
import { HataKutusu } from '../components/HataKutusu';
import { SecenekHatasi } from '../components/SecenekHatasi';
import { TalepRaporuTablosu } from '../components/TalepRaporuTablosu';
import { kapsamBasligi } from '../utils/bicim';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';
import {
  raporDurumunuOku,
  raporSorgusuOlustur,
  urlDuzeltmeSorgusu,
  type RaporUrlDurumu,
} from '../utils/urlDurumu';

export function RaporlarSayfasi(): ReactElement {
  // Uygulanan sektör filtresinin tek kaynağı URL'dir; seçim değişince doğrudan uygulanır.
  const [uygulanan, setUygulanan] = useState<RaporUrlDurumu>(() =>
    raporDurumunuOku(window.location.search),
  );
  const [sektorler, setSektorler] = useState<SektorDTO[]>([]);
  const [secenekHatasi, setSecenekHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [secenekDeneme, setSecenekDeneme] = useState<number>(0);
  const [rapor, setRapor] = useState<TalepRaporuDTO | null>(null);
  const [yukleniyor, setYukleniyor] = useState<boolean>(true);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [deneme, setDeneme] = useState<number>(0);
  const sektorKimligi = useId();

  useEffect(() => {
    const duzeltme = urlDuzeltmeSorgusu(window.location.search, raporSorgusuOlustur(uygulanan));
    if (duzeltme !== null) {
      window.history.replaceState(null, '', duzeltme);
    }
    // Yalnızca açılışta: sonraki değişimleri secimDegisti() URL'ye yazar.
  }, []);

  useEffect(() => {
    const denetleyici = new AbortController();
    async function getir(): Promise<void> {
      setSecenekHatasi(null);
      try {
        const liste = await sektorleriGetir(denetleyici.signal);
        if (!denetleyici.signal.aborted) setSektorler(liste);
      } catch (err) {
        if (!denetleyici.signal.aborted) setSecenekHatasi(hatayiNormalizeEt(err));
      }
    }
    void getir();
    return () => {
      denetleyici.abort();
    };
  }, [secenekDeneme]);

  // Her sektör değişiminde öncekini iptal eden tek istek; eski yanıt yenisinin üstüne yazılmaz.
  useEffect(() => {
    const denetleyici = new AbortController();
    async function getir(): Promise<void> {
      setYukleniyor(true);
      setHata(null);
      setRapor(null);
      try {
        const yeni = await talepRaporunuGetir(uygulanan.sektor_id, denetleyici.signal);
        if (!denetleyici.signal.aborted) setRapor(yeni);
      } catch (err) {
        if (!denetleyici.signal.aborted) setHata(hatayiNormalizeEt(err));
      } finally {
        if (!denetleyici.signal.aborted) setYukleniyor(false);
      }
    }
    void getir();
    return () => {
      denetleyici.abort();
    };
  }, [uygulanan, deneme]);

  function secimDegisti(deger: string): void {
    const yeni: RaporUrlDurumu = deger === '' ? {} : { sektor_id: Number(deger) };
    window.history.replaceState(null, '', raporSorgusuOlustur(yeni));
    setUygulanan(yeni);
  }

  const secili = uygulanan.sektor_id === undefined ? '' : String(uygulanan.sektor_id);

  const kapsam =
    rapor === null
      ? ''
      : kapsamBasligi(rapor.kapsam.sektor?.ad ?? null, rapor.kapsam.aktif_pozisyon_sayisi);

  return (
    <div className="sayfa-icerik">
      <div>
        <h2 className="sayfa-baslik">En Çok Talep Edilen Yetkinlikler</h2>
        <p className="alt-metin">
          Aktif pozisyonlarda istenen yetkinlikler, geçtikleri pozisyon sayısına göre sıralanır.
        </p>
      </div>

      <div className="kart">
        <div className="form-izgara">
          <div className="form-alani">
            <label htmlFor={sektorKimligi}>Sektör</label>
            <select
              id={sektorKimligi}
              value={secili}
              disabled={secenekHatasi !== null}
              onChange={(e) => {
                secimDegisti(e.target.value);
              }}
            >
              <option value="">Tüm sektörler</option>
              {/* Liste yüklenmeden URL'deki kimlik "Tüm sektörler" gibi görünmesin. */}
              {secili !== '' && !sektorler.some((s) => String(s.sektor_id) === secili) && (
                <option value={secili}>{`Sektör #${secili}`}</option>
              )}
              {sektorler.map((s) => (
                <option key={s.sektor_id} value={s.sektor_id}>
                  {s.ad}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {secenekHatasi !== null && (
        <SecenekHatasi
          basarisizlar={[{ etiket: 'Sektör listesi', hata: secenekHatasi }]}
          tekrarDene={() => {
            setSecenekDeneme((n) => n + 1);
          }}
        />
      )}
      {hata !== null && (
        <>
          <HataKutusu
            hata={hata}
            // 422 (geçersiz sektör) tekrarla düzelmez; bunun yerine tüm sektörlere dönülür.
            tekrarDene={
              hata.httpDurum === 422
                ? undefined
                : () => {
                    setDeneme((n) => n + 1);
                  }
            }
          />
          {hata.httpDurum === 422 && (
            <button
              type="button"
              className="buton buton-ikincil buton-kucuk"
              onClick={() => {
                secimDegisti('');
              }}
            >
              Tüm sektörlere dön
            </button>
          )}
        </>
      )}

      {/* Hata kutusu varken altında boş bir sonuç kartı gösterilmez. */}
      {hata === null && (
        <section className="kart" aria-busy={yukleniyor} aria-label="Talep raporu">
          {yukleniyor && (
            <div role="status">
              <span className="gorsel-gizli">Rapor yükleniyor…</span>
              <div aria-hidden="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="iskelet iskelet-satir" />
                ))}
              </div>
            </div>
          )}

          {rapor !== null && (
            <>
              {/* Başlık semantiği korunur; duyuru ayrı, görsel-gizli bir status bölgesindedir. */}
              <h3 className="ozet-baslik">{kapsam}</h3>
              <p className="gorsel-gizli" role="status">
                {kapsam}
              </p>
              <BilgiKutusu bilgi={rapor.bilgi} />
              {rapor.veri.length > 0 && <TalepRaporuTablosu satirlar={rapor.veri} />}
            </>
          )}
        </section>
      )}
    </div>
  );
}
