import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactElement,
  type SyntheticEvent,
} from 'react';
import { ogrencileriFiltrele, yetkinlikleriListele } from '../api/client';
import type { OgrenciFiltresi, OgrenciListeDTO, SayfaBilgisi, YetkinlikDTO } from '../api/types';
import { AlanHatasi } from '../components/AlanHatasi';
import { BosDurum } from '../components/BosDurum';
import { SeviyeOnayRozeti } from '../components/DurumRozeti';
import { FiltreKatlanir } from '../components/FiltreKatlanir';
import { HataKutusu } from '../components/HataKutusu';
import { SecenekHatasi } from '../components/SecenekHatasi';
import { Sayfalama } from '../components/Sayfalama';
import { SonucBasligi } from '../components/SonucBasligi';
import { UygulananFiltreler, type FiltreCipi } from '../components/UygulananFiltreler';
import { ONAY_DUZEYI_SECENEKLERI, SEVIYE_SECENEKLERI } from '../utils/bicim';
import { alaniCikar, ogrenciYetkinligiSec } from '../utils/filtreKurallari';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';
import { asiriOffsetDuzelt } from '../utils/sayfalama';
import { ogrenciDurumunuOku, ogrenciSorgusuOlustur, urlDuzeltmeSorgusu } from '../utils/urlDurumu';

const SAYFA_BOYUTU = 20;

interface Uygulanan {
  filtre: OgrenciFiltresi;
  offset: number;
}

function sayiya(deger: string): number | undefined {
  return deger === '' ? undefined : Number(deger);
}

export function OgrenciFiltreSayfasi(): ReactElement {
  const [uygulanan, setUygulanan] = useState<Uygulanan>(() =>
    ogrenciDurumunuOku(window.location.search),
  );
  // Taslak: "Filtrele"ye basılana kadar yalnızca form alanlarını besler.
  const [taslak, setTaslak] = useState<OgrenciFiltresi>(uygulanan.filtre);
  const [ogrenciler, setOgrenciler] = useState<OgrenciListeDTO[]>([]);
  const [sayfalama, setSayfalama] = useState<SayfaBilgisi>({
    limit: SAYFA_BOYUTU,
    offset: 0,
    toplam: 0,
  });
  const [yukleniyor, setYukleniyor] = useState<boolean>(true);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [deneme, setDeneme] = useState<number>(0);

  const [yetkinlikler, setYetkinlikler] = useState<YetkinlikDTO[]>([]);
  const [secenekHatasi, setSecenekHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [secenekDeneme, setSecenekDeneme] = useState<number>(0);
  const [filtreAcik, setFiltreAcik] = useState<boolean>(false);
  const kimlik = useId();
  const id = (ad: string): string => `${kimlik}-${ad}`;

  const uygula = useCallback((filtre: OgrenciFiltresi, offset: number): void => {
    window.history.replaceState(null, '', ogrenciSorgusuOlustur(filtre, offset));
    setUygulanan({ filtre, offset });
  }, []);

  // URL normalizasyonu: geçersiz/bilinmeyen parametreler ilk okumada URL'den temizlenir.
  useEffect(() => {
    const duzeltme = urlDuzeltmeSorgusu(
      window.location.search,
      ogrenciSorgusuOlustur(uygulanan.filtre, uygulanan.offset),
    );
    if (duzeltme !== null) {
      window.history.replaceState(null, '', duzeltme);
    }
    // Yalnızca açılışta: sonraki değişimleri uygula() zaten URL'ye yazar.
  }, []);

  useEffect(() => {
    const denetleyici = new AbortController();
    async function getir(): Promise<void> {
      setSecenekHatasi(null);
      try {
        const sonuc = await yetkinlikleriListele({ limit: 100 }, denetleyici.signal);
        if (!denetleyici.signal.aborted) setYetkinlikler(sonuc.veri);
      } catch (err) {
        if (!denetleyici.signal.aborted) setSecenekHatasi(hatayiNormalizeEt(err));
      }
    }
    void getir();
    return () => {
      denetleyici.abort();
    };
  }, [secenekDeneme]);

  useEffect(() => {
    const denetleyici = new AbortController();
    let yonlendirildi = false;
    async function getir(): Promise<void> {
      setYukleniyor(true);
      setHata(null);
      try {
        const sonuc = await ogrencileriFiltrele(
          { ...uygulanan.filtre, limit: SAYFA_BOYUTU, offset: uygulanan.offset },
          denetleyici.signal,
        );
        if (denetleyici.signal.aborted) return;
        // Aşırı offset: son geçerli sayfaya düş, URL'yi düzelt; boş sayfa hiç çizilmez.
        const duzeltilmis = asiriOffsetDuzelt(sonuc.sayfalama, sonuc.veri.length);
        if (duzeltilmis !== null) {
          yonlendirildi = true;
          uygula(uygulanan.filtre, duzeltilmis);
          return;
        }
        setOgrenciler(sonuc.veri);
        setSayfalama(sonuc.sayfalama);
      } catch (err) {
        if (denetleyici.signal.aborted) return;
        setOgrenciler([]);
        // Eski toplam yanıltmasın: hata varken sayaç da sıfırlanır (başlık ayrıca gizlenir).
        setSayfalama((onceki) => ({ ...onceki, toplam: 0, offset: 0 }));
        setHata(hatayiNormalizeEt(err));
      } finally {
        // Yönlendirmede yeni istek hemen başlayacağından yükleniyor durumu kesilmez.
        if (!denetleyici.signal.aborted && !yonlendirildi) setYukleniyor(false);
      }
    }
    void getir();
    return () => {
      denetleyici.abort();
    };
  }, [uygulanan, deneme, uygula]);

  function gonder(olay: SyntheticEvent<HTMLFormElement>): void {
    olay.preventDefault();
    const ara = taslak.ara?.trim();
    // koordinator_id formda yoktur; yalnızca URL'den gelir ve uygulanan değerden korunur.
    uygula(
      {
        ...taslak,
        koordinator_id: uygulanan.filtre.koordinator_id,
        ara: ara === undefined || ara === '' ? undefined : ara,
      },
      0,
    );
    // Mobilde sonuçlar görünsün diye panel kapanır.
    setFiltreAcik(false);
  }

  function temizle(): void {
    setTaslak({});
    uygula({}, 0);
  }

  const yetkinlikSecili = taslak.yetkinlik_id !== undefined;
  const alanHatalari = hata?.httpDurum === 422 ? hata.alanlar : {};
  const bilinenAlanlar = ['yetkinlik_id', 'min_seviye_id', 'min_onay_duzeyi_id', 'ara'];
  const tumuAlanHatasi =
    hata !== null &&
    hata.httpDurum === 422 &&
    Object.keys(alanHatalari).length > 0 &&
    Object.keys(alanHatalari).every((k) => bilinenAlanlar.includes(k));
  const filtreVar = Object.values(uygulanan.filtre).some((d) => d !== undefined);
  const koordinatorId = uygulanan.filtre.koordinator_id;
  // Çip etiketi: yanıttaki koordinatör adı biliniyorsa ad, değilse kimlik.
  const ciplar = useMemo((): FiltreCipi<'koordinator_id'>[] => {
    if (koordinatorId === undefined) return [];
    const k = ogrenciler.find((o) => o.koordinator.koordinator_id === koordinatorId)?.koordinator;
    const ad = k === undefined ? `#${String(koordinatorId)}` : `${k.ad} ${k.soyad}`;
    return [{ anahtar: 'koordinator_id', etiket: `Koordinatör: ${ad}` }];
  }, [koordinatorId, ogrenciler]);
  const filtreSayisi = Object.values(uygulanan.filtre).filter((d) => d !== undefined).length;
  const eslesmeGoster = uygulanan.filtre.yetkinlik_id !== undefined;

  return (
    <div className="sayfa-icerik">
      <div>
        <h2 className="sayfa-baslik">Öğrenci Filtresi</h2>
        <p className="alt-metin">
          Öğrencileri yetkinliğe, en az seviyeye ve en az onay düzeyine göre listeleyin.
        </p>
      </div>

      <FiltreKatlanir acik={filtreAcik} onDegis={setFiltreAcik} sayi={filtreSayisi}>
        <form className="kart" onSubmit={gonder} aria-label="Öğrenci filtreleri">
          <div className="form-izgara">
            <div className="form-alani">
              <label htmlFor={id('yetkinlik')}>Yetkinlik</label>
              <select
                id={id('yetkinlik')}
                disabled={secenekHatasi !== null}
                value={taslak.yetkinlik_id === undefined ? '' : String(taslak.yetkinlik_id)}
                aria-describedby={
                  alanHatalari.yetkinlik_id === undefined ? undefined : id('yetkinlik-hata')
                }
                onChange={(e) => {
                  setTaslak((onceki) => ogrenciYetkinligiSec(onceki, sayiya(e.target.value)));
                }}
              >
                <option value="">Tümü</option>
                {/* Liste 100 kayıtla sınırlı: URL'deki kimlik listede yoksa "Tümü" gibi görünmesin. */}
                {taslak.yetkinlik_id !== undefined &&
                  !yetkinlikler.some((y) => y.yetkinlik_id === taslak.yetkinlik_id) && (
                    <option value={taslak.yetkinlik_id}>#{String(taslak.yetkinlik_id)}</option>
                  )}
                {yetkinlikler.map((y) => (
                  <option key={y.yetkinlik_id} value={y.yetkinlik_id}>
                    {y.ad}
                  </option>
                ))}
              </select>
              <AlanHatasi id={id('yetkinlik-hata')} mesaj={alanHatalari.yetkinlik_id} />
            </div>

            <div className="form-alani">
              <label htmlFor={id('seviye')}>En az seviye</label>
              <select
                id={id('seviye')}
                disabled={!yetkinlikSecili}
                value={taslak.min_seviye_id === undefined ? '' : String(taslak.min_seviye_id)}
                aria-describedby={[
                  id('bagimlilik'),
                  alanHatalari.min_seviye_id === undefined ? '' : id('seviye-hata'),
                ]
                  .join(' ')
                  .trim()}
                onChange={(e) => {
                  setTaslak((onceki) => ({ ...onceki, min_seviye_id: sayiya(e.target.value) }));
                }}
              >
                <option value="">Tümü</option>
                {SEVIYE_SECENEKLERI.map((s) => (
                  <option key={s.deger} value={s.deger}>
                    {s.etiket}
                  </option>
                ))}
              </select>
              <AlanHatasi id={id('seviye-hata')} mesaj={alanHatalari.min_seviye_id} />
            </div>

            <div className="form-alani">
              <label htmlFor={id('onay')}>En az onay düzeyi</label>
              <select
                id={id('onay')}
                disabled={!yetkinlikSecili}
                value={
                  taslak.min_onay_duzeyi_id === undefined ? '' : String(taslak.min_onay_duzeyi_id)
                }
                aria-describedby={[
                  id('bagimlilik'),
                  alanHatalari.min_onay_duzeyi_id === undefined ? '' : id('onay-hata'),
                ]
                  .join(' ')
                  .trim()}
                onChange={(e) => {
                  setTaslak((onceki) => ({
                    ...onceki,
                    min_onay_duzeyi_id: sayiya(e.target.value),
                  }));
                }}
              >
                <option value="">Tümü</option>
                {ONAY_DUZEYI_SECENEKLERI.map((s) => (
                  <option key={s.deger} value={s.deger}>
                    {s.etiket}
                  </option>
                ))}
              </select>
              <AlanHatasi id={id('onay-hata')} mesaj={alanHatalari.min_onay_duzeyi_id} />
            </div>

            <div className="form-alani">
              <label htmlFor={id('ara')}>Ad veya numara ile ara</label>
              <input
                id={id('ara')}
                type="search"
                maxLength={100}
                value={taslak.ara ?? ''}
                aria-describedby={alanHatalari.ara === undefined ? undefined : id('ara-hata')}
                onChange={(e) => {
                  setTaslak((onceki) => ({ ...onceki, ara: e.target.value }));
                }}
              />
              <AlanHatasi id={id('ara-hata')} mesaj={alanHatalari.ara} />
            </div>
          </div>
          <p className="yardim-metni" id={id('bagimlilik')}>
            {yetkinlikSecili
              ? 'Seviye ve onay düzeyi, seçilen yetkinlik için uygulanır.'
              : 'Seviye ve onay düzeyi için önce bir yetkinlik seçin.'}
          </p>
          <div className="form-buton-alani">
            <button type="submit" className="buton buton-birincil" disabled={yukleniyor}>
              Filtrele
            </button>
            <button type="button" className="buton buton-ikincil" onClick={temizle}>
              Filtreleri temizle
            </button>
          </div>
        </form>
      </FiltreKatlanir>

      {/* Formda alanı olmayan koordinatör kapsamı görünür kalsın; "Filtreleri temizle" de onu siler. */}
      <UygulananFiltreler
        ciplar={ciplar}
        onKaldir={() => {
          uygula(alaniCikar(uygulanan.filtre, 'koordinator_id'), 0);
        }}
      />

      {secenekHatasi !== null && (
        <SecenekHatasi
          basarisizlar={[{ etiket: 'Yetkinlik listesi', hata: secenekHatasi }]}
          tekrarDene={() => {
            setSecenekDeneme((n) => n + 1);
          }}
        />
      )}
      {hata !== null && !tumuAlanHatasi && (
        <HataKutusu
          hata={hata}
          tekrarDene={() => {
            setDeneme((n) => n + 1);
          }}
        />
      )}

      <section className="kart" aria-busy={yukleniyor}>
        <SonucBasligi
          toplam={sayfalama.toplam}
          birim="öğrenci"
          yukleniyor={yukleniyor}
          hata={hata !== null}
        />
        {yukleniyor && ogrenciler.length === 0 ? (
          <div aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="iskelet iskelet-satir" />
            ))}
          </div>
        ) : (
          ogrenciler.length > 0 && (
            <div className="tablo-sarici">
              <table className="tablo tablo-yogun">
                <caption className="gorsel-gizli">Öğrenci listesi</caption>
                <thead>
                  <tr>
                    <th scope="col">Öğrenci no</th>
                    <th scope="col">Ad Soyad</th>
                    <th scope="col">Bölüm</th>
                    <th scope="col" className="sayi-hucre">
                      Sınıf
                    </th>
                    <th scope="col">Koordinatör</th>
                    {eslesmeGoster && <th scope="col">Eşleşen kayıt</th>}
                  </tr>
                </thead>
                <tbody>
                  {ogrenciler.map((o) => (
                    <tr key={o.ogrenci_id}>
                      <td>{o.ogrenci_no}</td>
                      <td>
                        {o.ad} {o.soyad}
                      </td>
                      <td>{o.bolum}</td>
                      <td className="sayi-hucre">{String(o.sinif)}</td>
                      <td>
                        {o.koordinator.ad} {o.koordinator.soyad}
                      </td>
                      {eslesmeGoster && (
                        <td>
                          {o.eslesen_kayit === null ? (
                            '—'
                          ) : (
                            <>
                              <span className="eslesen-yetkinlik">{o.eslesen_kayit.yetkinlik}</span>{' '}
                              <SeviyeOnayRozeti
                                seviye={o.eslesen_kayit.seviye}
                                onayDuzeyi={o.eslesen_kayit.onay_duzeyi}
                              />
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {!yukleniyor && hata === null && ogrenciler.length === 0 && (
          <BosDurum
            baslik="Koşulları sağlayan öğrenci bulunamadı."
            eylem={filtreVar ? { etiket: 'Filtreleri temizle', onTikla: temizle } : undefined}
          />
        )}

        {hata === null && (
          <Sayfalama
            sayfalama={sayfalama}
            yukleniyor={yukleniyor}
            onSayfaDegis={(offset) => {
              uygula(uygulanan.filtre, offset);
            }}
          />
        )}
      </section>
    </div>
  );
}
