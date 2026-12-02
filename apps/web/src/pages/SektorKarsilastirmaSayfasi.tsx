import { useEffect, useId, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { sektorBeklentisiGetir, sektorKarsilastirmasiGetir, sektorleriGetir } from '../api/client';
import type { SektorBeklentiDTO, SektorDTO, SektorKarsilastirmaDTO } from '../api/types';
import { AlanHatasi } from '../components/AlanHatasi';
import { BilgiKutusu } from '../components/BilgiKutusu';
import { BosDurum } from '../components/BosDurum';
import { HataKutusu } from '../components/HataKutusu';
import { KarsilastirmaOzeti } from '../components/KarsilastirmaOzeti';
import { KarsilastirmaTablosu } from '../components/KarsilastirmaTablosu';
import { OgrenciSecici, type SeciliOgrenci } from '../components/OgrenciSecici';
import { SecenekHatasi } from '../components/SecenekHatasi';
import { SektorBeklentiTablosu } from '../components/SektorBeklentiTablosu';
import { esikNotuMetni, kapsamBasligi } from '../utils/bicim';
import { useAktifOturum } from '../oturum/OturumBaglami';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';
import { sabitKimlikler } from '../utils/rolYetenekleri';
import {
  karsilastirmaDurumunuOku,
  karsilastirmaSorgusuOlustur,
  urlDuzeltmeSorgusu,
  type KarsilastirmaUrlDurumu,
} from '../utils/urlDurumu';

/** Sonuç tek bir birleşim: karşılaştırma (öğrenci + sektör) ya da yalnızca sektör beklentisi. */
type Sonuc =
  | { tur: 'karsilastirma'; veri: SektorKarsilastirmaDTO }
  | { tur: 'beklenti'; veri: SektorBeklentiDTO };

function ogrenciYerTutucu(id: number): string {
  return `Öğrenci #${String(id)}`;
}

export function SektorKarsilastirmaSayfasi(): ReactElement {
  // Öğrenci rolünde öğrenci oturumdan gelir: seçici çizilmez (GET /ogrenciler koordinatöre özeldir),
  // URL'deki ogrenci_id yok sayılır ve karşılaştırma hep kendisi için yapılır.
  const oturum = useAktifOturum();
  const { ogrenciId: sabitOgrenciId } = sabitKimlikler(oturum);
  const sabitAd = oturum?.gorunen_ad ?? '';
  // Uygulanan seçimlerin tek kaynağı URL'dir; açılışta bir kez okunur.
  const [uygulanan, setUygulanan] = useState<KarsilastirmaUrlDurumu>(() => {
    const okunan = karsilastirmaDurumunuOku(window.location.search);
    if (sabitOgrenciId !== undefined) {
      return { ...okunan, ogrenci_id: sabitOgrenciId };
    }
    // Sektörsüz yalnızca ogrenci_id: öğrenci adı yanıttan gelmez ve kimlikle aranamaz;
    // "Öğrenci #1" yer tutucusu kalıcı kalmasın diye öğrenci URL durumundan atılır.
    return okunan.sektor_id === undefined ? { ...okunan, ogrenci_id: undefined } : okunan;
  });
  // Taslak: "Karşılaştır"a basılana kadar yalnızca form alanlarını besler.
  const [seciliOgrenci, setSeciliOgrenci] = useState<SeciliOgrenci | null>(() =>
    sabitOgrenciId !== undefined
      ? { ogrenci_id: sabitOgrenciId, etiket: sabitAd }
      : uygulanan.ogrenci_id === undefined
        ? null
        : {
            ogrenci_id: uygulanan.ogrenci_id,
            etiket: ogrenciYerTutucu(uygulanan.ogrenci_id),
          },
  );
  const [sektorId, setSektorId] = useState<string>(
    uygulanan.sektor_id === undefined ? '' : String(uygulanan.sektor_id),
  );
  const [sektorler, setSektorler] = useState<SektorDTO[]>([]);
  const [secenekHatasi, setSecenekHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [secenekDeneme, setSecenekDeneme] = useState<number>(0);
  const [sonuc, setSonuc] = useState<Sonuc | null>(null);
  const [yukleniyor, setYukleniyor] = useState<boolean>(false);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [deneme, setDeneme] = useState<number>(0);
  const [formHatasi, setFormHatasi] = useState<string | null>(null);

  const kimlik = useId();
  const sektorKimligi = `${kimlik}-sektor`;
  const sektorHataKimligi = `${kimlik}-sektor-hata`;
  const ozetBasligi = useRef<HTMLHeadingElement>(null);
  const bilgiBasligi = useRef<HTMLHeadingElement>(null);
  const sektorSecimi = useRef<HTMLSelectElement>(null);
  // Odak yalnızca kullanıcı "Karşılaştır"a bastıktan sonra taşınır; sayfa açılışında çalmaz.
  const odakBekliyor = useRef<boolean>(false);

  // URL normalizasyonu: geçersiz/bilinmeyen parametreler açılışta temizlenir.
  useEffect(() => {
    const duzeltme = urlDuzeltmeSorgusu(
      window.location.search,
      karsilastirmaSorgusuOlustur(uygulanan),
    );
    if (duzeltme !== null) {
      window.history.replaceState(null, '', duzeltme);
    }
    // Yalnızca açılışta: sonraki değişimleri gonder() URL'ye yazar.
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

  // Sonuç, URL'deki (uygulanan) değerlerden üretilir; her istek öncekini iptal eder.
  useEffect(() => {
    const { ogrenci_id: ogrenciId, sektor_id: sektorNo } = uygulanan;
    if (sektorNo === undefined) {
      setSonuc(null);
      setHata(null);
      setYukleniyor(false);
      return;
    }
    const denetleyici = new AbortController();
    async function getir(sektorKimlik: number): Promise<void> {
      setYukleniyor(true);
      setHata(null);
      setSonuc(null);
      try {
        const yeni: Sonuc =
          ogrenciId === undefined
            ? {
                tur: 'beklenti',
                veri: await sektorBeklentisiGetir(sektorKimlik, denetleyici.signal),
              }
            : {
                tur: 'karsilastirma',
                veri: await sektorKarsilastirmasiGetir(ogrenciId, sektorKimlik, denetleyici.signal),
              };
        if (denetleyici.signal.aborted) return;
        setSonuc(yeni);
        // URL'den gelen öğrenci kimliğinin adı yanıttaki `ogrenci` nesnesinden alınır.
        if (yeni.tur === 'karsilastirma') {
          const { ogrenci } = yeni.veri;
          setSeciliOgrenci((onceki) =>
            onceki?.ogrenci_id === ogrenci.ogrenci_id
              ? { ogrenci_id: ogrenci.ogrenci_id, etiket: `${ogrenci.ad} ${ogrenci.soyad}` }
              : onceki,
          );
        }
      } catch (err) {
        if (!denetleyici.signal.aborted) setHata(hatayiNormalizeEt(err));
      } finally {
        if (!denetleyici.signal.aborted) setYukleniyor(false);
      }
    }
    void getir(sektorNo);
    return () => {
      denetleyici.abort();
    };
  }, [uygulanan, deneme]);

  // Sonuç çizildikten sonra odağı özet başlığına taşı (yalnızca kullanıcı eylemi sonrası).
  useEffect(() => {
    if (sonuc === null || !odakBekliyor.current) return;
    odakBekliyor.current = false;
    (ozetBasligi.current ?? bilgiBasligi.current)?.focus();
  }, [sonuc]);

  function gonder(olay: SyntheticEvent<HTMLFormElement>): void {
    olay.preventDefault();
    if (sektorId === '') {
      setFormHatasi('Önce bir sektör seçin.');
      sektorSecimi.current?.focus();
      return;
    }
    setFormHatasi(null);
    const yeni: KarsilastirmaUrlDurumu = {
      ogrenci_id: sabitOgrenciId ?? seciliOgrenci?.ogrenci_id,
      sektor_id: Number(sektorId),
    };
    window.history.replaceState(null, '', karsilastirmaSorgusuOlustur(yeni));
    odakBekliyor.current = true;
    // Aynı seçimle yeniden basılırsa da istek tazelenir: `yeni` her seferinde yeni bir nesnedir.
    setUygulanan(yeni);
  }

  const aciklama =
    sabitOgrenciId !== undefined
      ? 'Bir sektör seçerek yetkinliklerinizi o sektörün beklentileriyle karşılaştırın.'
      : seciliOgrenci === null
        ? 'Yalnızca sektör seçerseniz sektörün beklenen yetkinlikleri listelenir.'
        : 'Öğrenci ve sektör seçerek karşılaştırın.';

  return (
    <div className="sayfa-icerik">
      <div>
        <h2 className="sayfa-baslik">Sektör Karşılaştırması</h2>
        <p className="alt-metin">
          Öğrencinin yetkinliklerini seçilen sektörün aktif pozisyonlarında sık istenen
          yetkinliklerle karşılaştırın.
        </p>
      </div>

      <form className="kart" onSubmit={gonder} aria-label="Karşılaştırma seçimleri">
        <div className="form-izgara">
          {sabitOgrenciId === undefined ? (
            <OgrenciSecici etiket="Öğrenci" secili={seciliOgrenci} onSec={setSeciliOgrenci} />
          ) : (
            <p className="alt-metin">
              Öğrenci: <strong>{sabitAd}</strong>
            </p>
          )}
          <div className="form-alani">
            <label htmlFor={sektorKimligi}>Sektör</label>
            <select
              id={sektorKimligi}
              ref={sektorSecimi}
              value={sektorId}
              disabled={secenekHatasi !== null}
              aria-invalid={formHatasi !== null}
              aria-describedby={formHatasi === null ? undefined : sektorHataKimligi}
              onChange={(e) => {
                setSektorId(e.target.value);
                setFormHatasi(null);
              }}
            >
              <option value="">Sektör seçin</option>
              {/* Liste yüklenmeden URL'deki kimlik "boş" gibi görünmesin. */}
              {sektorId !== '' && !sektorler.some((s) => String(s.sektor_id) === sektorId) && (
                <option value={sektorId}>{`Sektör #${sektorId}`}</option>
              )}
              {sektorler.map((s) => (
                <option key={s.sektor_id} value={s.sektor_id}>
                  {s.ad}
                </option>
              ))}
            </select>
            <AlanHatasi id={sektorHataKimligi} mesaj={formHatasi ?? undefined} />
          </div>
        </div>
        <div className="form-buton-alani">
          <button type="submit" className="buton buton-birincil" disabled={yukleniyor}>
            Karşılaştır
          </button>
        </div>
      </form>

      {secenekHatasi !== null && (
        <SecenekHatasi
          basarisizlar={[{ etiket: 'Sektör listesi', hata: secenekHatasi }]}
          tekrarDene={() => {
            setSecenekDeneme((n) => n + 1);
          }}
        />
      )}
      {hata !== null && (
        <HataKutusu
          hata={hata}
          // 404 (öğrenci/sektör yok) tekrarla düzelmez; yalnızca geçici hatalarda yeniden dene.
          tekrarDene={
            hata.httpDurum === 404
              ? undefined
              : () => {
                  setDeneme((n) => n + 1);
                }
          }
        />
      )}

      {/* Hata kutusu varken altında boş bir sonuç kartı gösterilmez. */}
      {hata === null && (
        <section className="kart" aria-busy={yukleniyor} aria-label="Karşılaştırma sonucu">
          {yukleniyor && (
            <div role="status">
              <span className="gorsel-gizli">Sonuçlar yükleniyor…</span>
              <div aria-hidden="true">
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="iskelet iskelet-satir" />
                ))}
              </div>
            </div>
          )}

          {!yukleniyor && sonuc === null && (
            <BosDurum baslik="Karşılaştırma için sektör seçin." aciklama={aciklama} />
          )}

          {sonuc?.tur === 'karsilastirma' && (
            <>
              <KarsilastirmaOzeti veri={sonuc.veri} ref={ozetBasligi} />
              {sonuc.veri.bilgi === null ? (
                <KarsilastirmaTablosu satirlar={sonuc.veri.veri} />
              ) : (
                <BilgiKutusu bilgi={sonuc.veri.bilgi} />
              )}
            </>
          )}

          {sonuc?.tur === 'beklenti' && (
            <>
              <h3 className="ozet-baslik" tabIndex={-1} ref={bilgiBasligi}>
                {kapsamBasligi(sonuc.veri.sektor.ad, sonuc.veri.aktif_pozisyon_sayisi)}
              </h3>
              {sonuc.veri.bilgi === null ? (
                <>
                  <p className="alt-metin">
                    {esikNotuMetni(
                      sonuc.veri.sektor.ad,
                      sonuc.veri.aktif_pozisyon_sayisi,
                      sonuc.veri.esik_yuzde,
                    )}
                  </p>
                  <SektorBeklentiTablosu satirlar={sonuc.veri.veri} />
                </>
              ) : (
                <BilgiKutusu bilgi={sonuc.veri.bilgi} />
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
