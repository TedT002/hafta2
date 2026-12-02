import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  firmalariListele,
  pozisyonlariAra,
  pozisyonSehirleriniGetir,
  sektorleriGetir,
  yetkinlikleriListele,
} from '../api/client';
import type { PozisyonFiltresi, PozisyonOzetDTO, SayfaBilgisi } from '../api/types';
import { BosDurum } from '../components/BosDurum';
import { HataKutusu } from '../components/HataKutusu';
import { FiltreKatlanir } from '../components/FiltreKatlanir';
import {
  PozisyonFiltreFormu,
  type FiltreSecenekleri,
  type SecenekDevreDisi,
} from '../components/PozisyonFiltreFormu';
import { SecenekHatasi } from '../components/SecenekHatasi';
import { PozisyonDetayPaneli } from '../components/PozisyonDetayPaneli';
import { ayrintiDugmeKimligi, PozisyonKarti } from '../components/PozisyonKarti';
import { Sayfalama } from '../components/Sayfalama';
import { SonucBasligi } from '../components/SonucBasligi';
import { UygulananFiltreler, type FiltreCipi } from '../components/UygulananFiltreler';
import { calismaSekliEtiketi, pozisyonTuruEtiketi, SEVIYE_SECENEKLERI } from '../utils/bicim';
import { alaniCikar, pozisyonYetkinligiSec } from '../utils/filtreKurallari';
import { useAktifOturum } from '../oturum/OturumBaglami';
import { sabitKimlikler } from '../utils/rolYetenekleri';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';
import { asiriOffsetDuzelt } from '../utils/sayfalama';
import {
  pozisyonDurumunuOku,
  pozisyonSorgusuOlustur,
  urlDuzeltmeSorgusu,
} from '../utils/urlDurumu';

const SAYFA_BOYUTU = 20;
const FORM_ALANLARI: readonly string[] = [
  'sektor_id',
  'firma_id',
  'yetkinlik_id',
  'seviye_id',
  'calisma_sekli',
  'pozisyon_turu',
  'sehir',
  'ara',
];
const BOS_SECENEKLER: FiltreSecenekleri = {
  sektorler: [],
  yetkinlikler: [],
  sehirler: [],
  firmalar: [],
};

interface Uygulanan {
  filtre: PozisyonFiltresi;
  offset: number;
}

type SecenekAnahtari = keyof FiltreSecenekleri;
type SecenekYazici = (onceki: FiltreSecenekleri) => FiltreSecenekleri;

const SECENEK_ETIKETLERI: Record<SecenekAnahtari, string> = {
  sektorler: 'Sektör listesi',
  yetkinlikler: 'Yetkinlik listesi',
  sehirler: 'Şehir listesi',
  firmalar: 'Firma listesi',
};
const TUM_SECENEKLER = Object.keys(SECENEK_ETIKETLERI) as SecenekAnahtari[];

// Her yükleyici bağımsızdır; biri düşünce diğerleri etkilenmez. Dönen yazıcı sonucu state'e işler.
const SECENEK_YUKLEYICILERI: Record<
  SecenekAnahtari,
  (sinyal: AbortSignal) => Promise<SecenekYazici>
> = {
  sektorler: async (sinyal) => {
    const sektorler = await sektorleriGetir(sinyal);
    return (onceki) => ({ ...onceki, sektorler });
  },
  yetkinlikler: async (sinyal) => {
    const sayfa = await yetkinlikleriListele({ limit: 100 }, sinyal);
    return (onceki) => ({ ...onceki, yetkinlikler: sayfa.veri });
  },
  sehirler: async (sinyal) => {
    const sehirler = await pozisyonSehirleriniGetir(sinyal);
    return (onceki) => ({ ...onceki, sehirler });
  },
  firmalar: async (sinyal) => {
    const sayfa = await firmalariListele({ aktif: true, limit: 100 }, sinyal);
    return (onceki) => ({
      ...onceki,
      firmalar: sayfa.veri.map((f) => ({ firma_id: f.firma_id, ad: f.ad })),
    });
  },
};

export function PozisyonAramaSayfasi(): ReactElement {
  // Firma rolünde pozisyonlar yalnızca kendi firmasınındır: firma filtresi oturumdan sabitlenir,
  // URL'deki firma_id yok sayılır, seçici ve çip çizilmez, firma listesi (seçenek) çekilmez.
  const { firmaId: sabitFirmaId } = sabitKimlikler(useAktifOturum());
  const kendiPozisyonlarim = sabitFirmaId !== undefined;
  const secenekAnahtarlari = useMemo(
    () => TUM_SECENEKLER.filter((a) => !(kendiPozisyonlarim && a === 'firmalar')),
    [kendiPozisyonlarim],
  );
  // Uygulanmış durumun kaynağı URL'dir; açılışta bir kez okunur, sonrasında URL'ye yazılır.
  const [uygulanan, setUygulanan] = useState<Uygulanan>(() => {
    const okunan = pozisyonDurumunuOku(window.location.search);
    return kendiPozisyonlarim
      ? { ...okunan, filtre: alaniCikar(okunan.filtre, 'firma_id') }
      : okunan;
  });
  const [pozisyonlar, setPozisyonlar] = useState<PozisyonOzetDTO[]>([]);
  const [sayfalama, setSayfalama] = useState<SayfaBilgisi>({
    limit: SAYFA_BOYUTU,
    offset: 0,
    toplam: 0,
  });
  const [yukleniyor, setYukleniyor] = useState<boolean>(true);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [deneme, setDeneme] = useState<number>(0);
  const [ilkYuklemeBitti, setIlkYuklemeBitti] = useState<boolean>(false);

  const [secenekler, setSecenekler] = useState<FiltreSecenekleri>(BOS_SECENEKLER);
  const uygula = useCallback((filtre: PozisyonFiltresi, offset: number): void => {
    window.history.replaceState(null, '', pozisyonSorgusuOlustur(filtre, offset));
    setUygulanan({ filtre, offset });
  }, []);

  // Hangi listelerin çekileceği: ilk yüklemede hepsi, "Tekrar Dene"de yalnızca düşenler.
  const [secenekIstegi, setSecenekIstegi] = useState<{
    surum: number;
    anahtarlar: SecenekAnahtari[];
  }>({ surum: 0, anahtarlar: secenekAnahtarlari });
  const [yukleniyorSecenekler, setYukleniyorSecenekler] =
    useState<SecenekAnahtari[]>(secenekAnahtarlari);
  const [secenekHatalari, setSecenekHatalari] = useState<
    Partial<Record<SecenekAnahtari, ApiIstemciHatasi>>
  >({});
  const [filtreAcik, setFiltreAcik] = useState<boolean>(false);

  const [seciliId, setSeciliId] = useState<number | null>(null);
  // Çip silme/temizleme sonrası form taslağını yeniden kurmak için.
  const [formSurumu, setFormSurumu] = useState<number>(0);
  const sonucBasiRef = useRef<HTMLDivElement>(null);

  // Seçenek listeleri: allSettled ile bağımsız yüklenir; biri düşse de diğerleri kullanılabilir kalır.
  useEffect(() => {
    const denetleyici = new AbortController();
    const { anahtarlar } = secenekIstegi;
    setYukleniyorSecenekler(anahtarlar);
    setSecenekHatalari((onceki) => {
      return anahtarlar.reduce((kalan, a) => alaniCikar(kalan, a), onceki);
    });
    async function getir(): Promise<void> {
      const sonuclar = await Promise.allSettled(
        anahtarlar.map((a) => SECENEK_YUKLEYICILERI[a](denetleyici.signal)),
      );
      if (denetleyici.signal.aborted) return;
      const yazicilar: SecenekYazici[] = [];
      const yeniHatalar: Partial<Record<SecenekAnahtari, ApiIstemciHatasi>> = {};
      sonuclar.forEach((sonuc, sira) => {
        const anahtar = anahtarlar[sira];
        if (anahtar === undefined) return;
        if (sonuc.status === 'fulfilled') yazicilar.push(sonuc.value);
        else yeniHatalar[anahtar] = hatayiNormalizeEt(sonuc.reason);
      });
      setSecenekler((onceki) => yazicilar.reduce((durum, yaz) => yaz(durum), onceki));
      setSecenekHatalari((onceki) => ({ ...onceki, ...yeniHatalar }));
      setYukleniyorSecenekler([]);
    }
    void getir();
    return () => {
      denetleyici.abort();
    };
  }, [secenekIstegi]);

  // URL normalizasyonu: geçersiz/bilinmeyen parametreler ilk okumada URL'den temizlenir.
  useEffect(() => {
    const duzeltme = urlDuzeltmeSorgusu(
      window.location.search,
      pozisyonSorgusuOlustur(uygulanan.filtre, uygulanan.offset),
    );
    if (duzeltme !== null) {
      window.history.replaceState(null, '', duzeltme);
    }
    // Yalnızca açılışta: sonraki değişimleri uygula() zaten URL'ye yazar.
  }, []);

  // Liste: her filtre/sayfa değişiminde önceki istek iptal edilir; iptal edilenin sonucu yazılmaz.
  useEffect(() => {
    const denetleyici = new AbortController();
    let yonlendirildi = false;
    async function getir(): Promise<void> {
      setYukleniyor(true);
      setHata(null);
      try {
        const sonuc = await pozisyonlariAra(
          {
            ...uygulanan.filtre,
            firma_id: sabitFirmaId ?? uygulanan.filtre.firma_id,
            limit: SAYFA_BOYUTU,
            offset: uygulanan.offset,
          },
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
        setPozisyonlar(sonuc.veri);
        setSayfalama(sonuc.sayfalama);
      } catch (err) {
        if (denetleyici.signal.aborted) return;
        setPozisyonlar([]);
        // Eski toplam yanıltmasın: hata varken sayaç da sıfırlanır (başlık ayrıca gizlenir).
        setSayfalama((onceki) => ({ ...onceki, toplam: 0, offset: 0 }));
        setHata(hatayiNormalizeEt(err));
      } finally {
        // Yönlendirmede yeni istek hemen başlayacağından yükleniyor durumu kesilmez.
        if (!denetleyici.signal.aborted && !yonlendirildi) {
          setYukleniyor(false);
          setIlkYuklemeBitti(true);
        }
      }
    }
    void getir();
    return () => {
      denetleyici.abort();
    };
  }, [uygulanan, deneme, uygula, sabitFirmaId]);

  const temizle = useCallback((): void => {
    uygula({}, 0);
    setFormSurumu((n) => n + 1);
  }, [uygula]);

  const ayrintilariAc = useCallback((pozisyonId: number): void => {
    setSeciliId(pozisyonId);
  }, []);

  const paneliKapat = useCallback((): void => {
    setSeciliId((onceki) => {
      if (onceki !== null) {
        // Odak, paneli açan düğmeye döner; çizim sonrası çalışması için bir sonraki tura bırakılır.
        const hedef = ayrintiDugmeKimligi(onceki);
        window.setTimeout(() => {
          document.getElementById(hedef)?.focus();
        }, 0);
      }
      return null;
    });
  }, []);

  function sayfaDegis(yeniOffset: number): void {
    uygula(uygulanan.filtre, yeniOffset);
    sonucBasiRef.current?.scrollIntoView({ block: 'start' });
  }

  const ciplar = useMemo((): FiltreCipi<keyof PozisyonFiltresi>[] => {
    const f = uygulanan.filtre;
    const sonuc: FiltreCipi<keyof PozisyonFiltresi>[] = [];
    if (f.ara !== undefined) sonuc.push({ anahtar: 'ara', etiket: `Başlık: ${f.ara}` });
    if (f.sektor_id !== undefined) {
      const ad = secenekler.sektorler.find((s) => s.sektor_id === f.sektor_id)?.ad;
      sonuc.push({ anahtar: 'sektor_id', etiket: `Sektör: ${ad ?? `#${String(f.sektor_id)}`}` });
    }
    if (f.firma_id !== undefined && !kendiPozisyonlarim) {
      const ad = secenekler.firmalar.find((x) => x.firma_id === f.firma_id)?.ad;
      sonuc.push({ anahtar: 'firma_id', etiket: `Firma: ${ad ?? `#${String(f.firma_id)}`}` });
    }
    if (f.yetkinlik_id !== undefined) {
      const ad = secenekler.yetkinlikler.find((y) => y.yetkinlik_id === f.yetkinlik_id)?.ad;
      sonuc.push({
        anahtar: 'yetkinlik_id',
        etiket: `Yetkinlik: ${ad ?? `#${String(f.yetkinlik_id)}`}`,
      });
    }
    if (f.seviye_id !== undefined) {
      const ad = SEVIYE_SECENEKLERI.find((s) => s.deger === f.seviye_id)?.etiket;
      sonuc.push({ anahtar: 'seviye_id', etiket: `Seviyem: ${ad ?? String(f.seviye_id)}` });
    }
    if (f.calisma_sekli !== undefined) {
      sonuc.push({ anahtar: 'calisma_sekli', etiket: calismaSekliEtiketi(f.calisma_sekli) });
    }
    if (f.pozisyon_turu !== undefined) {
      sonuc.push({ anahtar: 'pozisyon_turu', etiket: pozisyonTuruEtiketi(f.pozisyon_turu) });
    }
    if (f.sehir !== undefined) sonuc.push({ anahtar: 'sehir', etiket: `Şehir: ${f.sehir}` });
    return sonuc;
  }, [uygulanan.filtre, secenekler, kendiPozisyonlarim]);

  function cipKaldir(anahtar: keyof PozisyonFiltresi): void {
    let yeni: PozisyonFiltresi;
    if (anahtar === 'yetkinlik_id') {
      // Bağımlı seviye de birlikte düşer (filtreKurallari).
      yeni = pozisyonYetkinligiSec(uygulanan.filtre, undefined);
    } else {
      yeni = alaniCikar(uygulanan.filtre, anahtar);
    }
    uygula(yeni, 0);
    setFormSurumu((n) => n + 1);
  }

  // 422: sunucu alan hatalarını form alanının altında göstermek için ayırırız.
  const alanHatalari = hata?.httpDurum === 422 ? hata.alanlar : {};
  const tumuAlanHatasi =
    hata !== null &&
    hata.httpDurum === 422 &&
    Object.keys(alanHatalari).length > 0 &&
    Object.keys(alanHatalari).every((k) => FORM_ALANLARI.includes(k));

  // Alan hataları yalnızca formda görünür; mobilde kapalı panel hatayı gizlemesin.
  useEffect(() => {
    if (tumuAlanHatasi) setFiltreAcik(true);
  }, [tumuAlanHatasi]);

  const filtreVar = ciplar.length > 0;

  const devreDisi: SecenekDevreDisi = {
    sektorler:
      yukleniyorSecenekler.includes('sektorler') || secenekHatalari.sektorler !== undefined,
    yetkinlikler:
      yukleniyorSecenekler.includes('yetkinlikler') || secenekHatalari.yetkinlikler !== undefined,
    sehirler: yukleniyorSecenekler.includes('sehirler') || secenekHatalari.sehirler !== undefined,
    firmalar: yukleniyorSecenekler.includes('firmalar') || secenekHatalari.firmalar !== undefined,
  };
  const basarisizSecenekler = secenekAnahtarlari.flatMap((anahtar) => {
    const secenekHatasi = secenekHatalari[anahtar];
    return secenekHatasi === undefined
      ? []
      : [{ anahtar, etiket: SECENEK_ETIKETLERI[anahtar], hata: secenekHatasi }];
  });

  return (
    <div className="sayfa-icerik">
      <div>
        <h2 className="sayfa-baslik">{kendiPozisyonlarim ? 'Pozisyonlarım' : 'Pozisyonlar'}</h2>
        <p className="alt-metin">
          {kendiPozisyonlarim
            ? 'Firmanızın pozisyonlarını sektöre, yetkinliğe ve konuma göre filtreleyin.'
            : 'Aktif staj ve giriş seviyesi pozisyonlarını sektöre, yetkinliğe ve konuma göre filtreleyin.'}
        </p>
      </div>

      <div className="arama-duzeni">
        <div className="arama-filtre-sutunu">
          <FiltreKatlanir acik={filtreAcik} onDegis={setFiltreAcik} sayi={ciplar.length}>
            <PozisyonFiltreFormu
              key={formSurumu}
              deger={uygulanan.filtre}
              secenekler={secenekler}
              devreDisi={devreDisi}
              yukleniyor={yukleniyor}
              alanHatalari={alanHatalari}
              firmaGizli={kendiPozisyonlarim}
              onUygula={(f) => {
                uygula(f, 0);
                // Mobilde sonuçlar görünsün diye panel kapanır.
                setFiltreAcik(false);
              }}
            />
          </FiltreKatlanir>
        </div>

        <div className="arama-sonuc-sutunu" ref={sonucBasiRef}>
          <SecenekHatasi
            basarisizlar={basarisizSecenekler}
            tekrarDene={() => {
              // Yalnızca düşen listeler yeniden çekilir.
              setSecenekIstegi((onceki) => ({
                surum: onceki.surum + 1,
                anahtarlar: basarisizSecenekler.map((x) => x.anahtar),
              }));
            }}
          />

          <SonucBasligi
            toplam={sayfalama.toplam}
            birim="pozisyon"
            yukleniyor={yukleniyor}
            hata={hata !== null}
          />

          <UygulananFiltreler ciplar={ciplar} onKaldir={cipKaldir} onTemizle={temizle} />

          {hata !== null && !tumuAlanHatasi && (
            <HataKutusu
              hata={hata}
              tekrarDene={() => {
                setDeneme((n) => n + 1);
              }}
            />
          )}

          <div className="ilan-listesi" aria-busy={yukleniyor}>
            {yukleniyor && !ilkYuklemeBitti
              ? Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="ilan iskelet" aria-hidden="true" />
                ))
              : pozisyonlar.map((p) => (
                  <PozisyonKarti
                    key={p.pozisyon_id}
                    pozisyon={p}
                    secili={p.pozisyon_id === seciliId}
                    onAyrintilar={ayrintilariAc}
                  />
                ))}
          </div>

          {!yukleniyor && hata === null && pozisyonlar.length === 0 && (
            <BosDurum
              baslik="Sonuç bulunamadı"
              aciklama={
                filtreVar
                  ? 'Filtreleri değiştirin ya da uygulanan filtreleri kaldırın.'
                  : 'Şu an listelenecek pozisyon yok.'
              }
            />
          )}

          {hata === null && (
            <Sayfalama sayfalama={sayfalama} yukleniyor={yukleniyor} onSayfaDegis={sayfaDegis} />
          )}
        </div>
      </div>

      {seciliId !== null && <PozisyonDetayPaneli pozisyonId={seciliId} onKapat={paneliKapat} />}
    </div>
  );
}
