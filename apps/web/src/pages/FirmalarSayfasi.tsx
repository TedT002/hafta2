import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type SyntheticEvent,
} from 'react';
import {
  firmaAktiflestir,
  firmaGetir,
  firmaGuncelle,
  firmaKaydet,
  firmaPasiflestir,
  firmalariListele,
  sektorleriGetir,
} from '../api/client';
import type { AlanHatalari, FirmaDTO, SayfaBilgisi, SektorDTO } from '../api/types';
import { AlanHatasi } from '../components/AlanHatasi';
import { BasariBildirimi } from '../components/BasariBildirimi';
import { BilgiMesaji } from '../components/BilgiMesaji';
import { AktiflikRozeti } from '../components/DurumRozeti';
import { HataKutusu } from '../components/HataKutusu';
import { SatirIciOnay } from '../components/SatirIciOnay';
import { Sayfalama } from '../components/Sayfalama';
import { degisiklikVarMi, firmaFarki } from '../utils/degisiklik';
import { firmaGuncelleDogrula, firmaKayitDogrula } from '../utils/dogrulama';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import {
  alanaBagliHatalar,
  hatayiNormalizeEt,
  type ApiIstemciHatasi,
} from '../utils/hataMesajlari';
import { asiriOffsetDuzelt } from '../utils/sayfalama';

const SAYFA_BOYUTU = 10;

type AktifFiltresi = 'tumu' | 'true' | 'false';

export function FirmalarSayfasi(): ReactElement {
  const [sektorler, setSektorler] = useState<SektorDTO[]>([]);
  const [firmalar, setFirmalar] = useState<FirmaDTO[]>([]);
  const [sayfalama, setSayfalama] = useState<SayfaBilgisi>({
    limit: SAYFA_BOYUTU,
    offset: 0,
    toplam: 0,
  });
  const [aktifFiltre, setAktifFiltre] = useState<AktifFiltresi>('tumu');
  const [yukleniyor, setYukleniyor] = useState<boolean>(false);
  // Hata kaynağına göre ayrı durumlar: yalnızca liste hatasında "Tekrar Dene" anlamlıdır.
  const [listeHatasi, setListeHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [islemHatasi, setIslemHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [basari, setBasari] = useState<string | null>(null);

  // Geri alınamayan işlem onayı (satır içi): hangi firmanın pasifleştirmesi onay bekliyor
  const [onayBekleyenId, setOnayBekleyenId] = useState<number | null>(null);
  const [islemYapilanId, setIslemYapilanId] = useState<number | null>(null);

  // Seçili firma detayı ve güncelleme
  const [seciliFirma, setSeciliFirma] = useState<FirmaDTO | null>(null);
  const [guncelleAd, setGuncelleAd] = useState<string>('');
  const [guncelleSehir, setGuncelleSehir] = useState<string>('');
  const [guncelleWeb, setGuncelleWeb] = useState<string>('');
  const [guncelleAciklama, setGuncelleAciklama] = useState<string>('');
  const [guncelleSektorId, setGuncelleSektorId] = useState<string>('');
  const [guncelleHatalari, setGuncelleHatalari] = useState<AlanHatalari>({});
  const [guncelleHatasi, setGuncelleHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [guncelleBilgi, setGuncelleBilgi] = useState<string | null>(null);
  const [guncelleniyor, setGuncelleniyor] = useState<boolean>(false);

  // Yeni firma kayıt formu
  const [kayitKullaniciAdi, setKayitKullaniciAdi] = useState<string>('');
  const [kayitEposta, setKayitEposta] = useState<string>('');
  const [kayitSifre, setKayitSifre] = useState<string>('');
  const [kayitAd, setKayitAd] = useState<string>('');
  const [kayitSehir, setKayitSehir] = useState<string>('');
  const [kayitWeb, setKayitWeb] = useState<string>('');
  const [kayitAciklama, setKayitAciklama] = useState<string>('');
  const [kayitHatalari, setKayitHatalari] = useState<AlanHatalari>({});
  const [kayitHatasi, setKayitHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState<boolean>(false);

  // Eski yanıt yarışı: her istek türü için tek denetleyici; yenisi eskisini iptal eder.
  const listeIstegi = useRef<AbortController | null>(null);
  const sektorIstegi = useRef<AbortController | null>(null);
  const detayIstegi = useRef<AbortController | null>(null);
  const baslikRef = useRef<HTMLHeadingElement>(null);

  const listeyiGetir = useCallback(async function getir(
    offset: number,
    filtre: AktifFiltresi,
  ): Promise<void> {
    listeIstegi.current?.abort();
    const denetleyici = new AbortController();
    listeIstegi.current = denetleyici;
    const { signal } = denetleyici;

    setYukleniyor(true);
    setListeHatasi(null);
    try {
      const aktifParam = filtre === 'tumu' ? undefined : filtre === 'true';
      const sonuc = await firmalariListele(
        { limit: SAYFA_BOYUTU, offset, aktif: aktifParam },
        signal,
      );
      if (signal.aborted) return;
      // Silme/pasifleştirme sonrası sayfa boşalmış olabilir: son geçerli sayfaya düş.
      const duzeltilmis = asiriOffsetDuzelt(sonuc.sayfalama, sonuc.veri.length);
      if (duzeltilmis !== null) {
        await getir(duzeltilmis, filtre);
        return;
      }
      setFirmalar(sonuc.veri);
      setSayfalama(sonuc.sayfalama);
    } catch (err) {
      if (signal.aborted) return;
      setListeHatasi(hatayiNormalizeEt(err));
    } finally {
      if (!signal.aborted) {
        setYukleniyor(false);
      }
    }
  }, []);

  const sektorleriYukle = useCallback(async (): Promise<void> => {
    sektorIstegi.current?.abort();
    const denetleyici = new AbortController();
    sektorIstegi.current = denetleyici;
    try {
      const s = await sektorleriGetir(denetleyici.signal);
      if (denetleyici.signal.aborted) return;
      setSektorler(s);
    } catch (err) {
      if (denetleyici.signal.aborted) return;
      setListeHatasi(hatayiNormalizeEt(err));
    }
  }, []);

  useEffect(() => {
    void sektorleriYukle();
    void listeyiGetir(0, 'tumu');
    return () => {
      listeIstegi.current?.abort();
      sektorIstegi.current?.abort();
      detayIstegi.current?.abort();
    };
  }, [listeyiGetir, sektorleriYukle]);

  function seciliFirmayiDoldur(f: FirmaDTO): void {
    setSeciliFirma(f);
    setGuncelleAd(f.ad);
    setGuncelleSehir(f.sehir ?? '');
    setGuncelleWeb(f.web_sitesi ?? '');
    setGuncelleAciklama(f.aciklama ?? '');
    setGuncelleSektorId(f.sektor_id !== null ? String(f.sektor_id) : '');
    setGuncelleHatalari({});
    setGuncelleHatasi(null);
    setGuncelleBilgi(null);
  }

  async function firmaDetayAc(firmaId: number): Promise<void> {
    setIslemHatasi(null);
    detayIstegi.current?.abort();
    const denetleyici = new AbortController();
    detayIstegi.current = denetleyici;
    try {
      const f = await firmaGetir(firmaId, denetleyici.signal);
      if (denetleyici.signal.aborted) return;
      seciliFirmayiDoldur(f);
    } catch (err) {
      if (denetleyici.signal.aborted) return;
      setIslemHatasi(hatayiNormalizeEt(err));
    }
  }

  async function yeniFirmaKaydet(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    const form = olay.currentTarget;
    setBasari(null);
    setKayitHatasi(null);

    const yerelHatalar = firmaKayitDogrula({
      kullanici_adi: kayitKullaniciAdi,
      eposta: kayitEposta,
      sifre: kayitSifre,
      ad: kayitAd,
      sehir: kayitSehir,
      web_sitesi: kayitWeb,
      aciklama: kayitAciklama,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setKayitHatalari(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
      return;
    }

    setKaydediliyor(true);
    setKayitHatalari({});
    try {
      const yeni = await firmaKaydet({
        kullanici_adi: kayitKullaniciAdi.trim(),
        eposta: kayitEposta.trim(),
        sifre: kayitSifre,
        ad: kayitAd.trim(),
        sehir: kayitSehir.trim() !== '' ? kayitSehir.trim() : null,
        web_sitesi: kayitWeb.trim() !== '' ? kayitWeb.trim() : null,
        aciklama: kayitAciklama.trim() !== '' ? kayitAciklama.trim() : null,
      });
      setBasari(`“${yeni.ad}” firması (#${String(yeni.firma_id)}) başarıyla kaydedildi.`);
      setKayitKullaniciAdi('');
      setKayitEposta('');
      setKayitSifre('');
      setKayitAd('');
      setKayitSehir('');
      setKayitWeb('');
      setKayitAciklama('');
      seciliFirmayiDoldur(yeni);
      await listeyiGetir(0, aktifFiltre);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setKayitHatasi(apiHata);
      const alanlar = alanaBagliHatalar(apiHata.alanlar);
      if (Object.keys(alanlar).length > 0) {
        setKayitHatalari(alanlar);
        ilkHataliAlanaOdaklan(form);
      }
    } finally {
      setKaydediliyor(false);
    }
  }

  async function firmaProfiliGuncelle(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (seciliFirma === null) return;
    const form = olay.currentTarget;

    setBasari(null);
    setGuncelleHatasi(null);
    setGuncelleBilgi(null);
    const formDegerleri = {
      ad: guncelleAd,
      sehir: guncelleSehir,
      web_sitesi: guncelleWeb,
      aciklama: guncelleAciklama,
      sektor_id: guncelleSektorId,
    };
    const yerelHatalar = firmaGuncelleDogrula(formDegerleri);
    if (Object.keys(yerelHatalar).length > 0) {
      setGuncelleHatalari(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
      return;
    }

    // Yalnızca değişen alanlar gönderilir; fark yoksa istek atılmaz.
    const fark = firmaFarki(seciliFirma, formDegerleri);
    if (!degisiklikVarMi(fark)) {
      setGuncelleHatalari({});
      setGuncelleBilgi('Değişiklik yok.');
      return;
    }

    setGuncelleniyor(true);
    setGuncelleHatalari({});
    try {
      const guncellenen = await firmaGuncelle(seciliFirma.firma_id, fark);
      seciliFirmayiDoldur(guncellenen);
      setBasari(`“${guncellenen.ad}” firması güncellendi.`);
      await listeyiGetir(sayfalama.offset, aktifFiltre);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setGuncelleHatasi(apiHata);
      const alanlar = alanaBagliHatalar(apiHata.alanlar);
      if (Object.keys(alanlar).length > 0) {
        setGuncelleHatalari(alanlar);
        ilkHataliAlanaOdaklan(form);
      }
    } finally {
      setGuncelleniyor(false);
    }
  }

  async function durumDegistir(f: FirmaDTO): Promise<void> {
    setBasari(null);
    setIslemHatasi(null);
    setIslemYapilanId(f.firma_id);
    try {
      if (f.aktif_mi) {
        const sonuc = await firmaPasiflestir(f.firma_id);
        setBasari(
          `“${sonuc.firma.ad}” pasifleştirildi. (${String(sonuc.etkilenen.pozisyon_pasiflesen)} pozisyon pasifleşti, ${String(sonuc.etkilenen.basvuru_reddedilen)} bekleyen başvuru reddedildi.)`,
        );
        if (seciliFirma?.firma_id === f.firma_id) {
          seciliFirmayiDoldur(sonuc.firma);
        }
      } else {
        const aktif = await firmaAktiflestir(f.firma_id);
        setBasari(`“${aktif.ad}” yeniden aktifleştirildi.`);
        if (seciliFirma?.firma_id === f.firma_id) {
          seciliFirmayiDoldur(aktif);
        }
      }
      await listeyiGetir(sayfalama.offset, aktifFiltre);
    } catch (err) {
      setIslemHatasi(hatayiNormalizeEt(err));
    } finally {
      setIslemYapilanId(null);
      setOnayBekleyenId(null);
      // Onay açıkken odaktaki düğme kaybolur. Satır hâlâ listedeyse odak durum düğmesine,
      // değilse (ör. "Yalnızca Aktif" filtresinde) başlığa döner; odak BODY'ye düşmez.
      requestAnimationFrame(() => {
        const dugme = document.getElementById(`firma-durum-${String(f.firma_id)}`);
        (dugme ?? baslikRef.current)?.focus();
      });
    }
  }

  return (
    <div className="sayfa-icerik">
      <section className="kart">
        <h2 ref={baslikRef} tabIndex={-1}>
          Firmalar
        </h2>
        <p className="alt-metin">
          Firma kayıtlarını aktiflik durumuna göre listeleyin, profil/sektör bilgilerini güncelleyin
          veya pasifleştirip yeniden aktifleştirin.
        </p>

        <BasariBildirimi
          mesaj={basari}
          kapat={() => {
            setBasari(null);
          }}
        />
        <HataKutusu
          hata={islemHatasi}
          kapat={() => {
            setIslemHatasi(null);
          }}
        />
        <HataKutusu
          hata={listeHatasi}
          kapat={() => {
            setListeHatasi(null);
          }}
          tekrarDene={() => {
            void listeyiGetir(sayfalama.offset, aktifFiltre);
            if (sektorler.length === 0) {
              void sektorleriYukle();
            }
          }}
        />

        <div className="filtre-satiri">
          <label htmlFor="firma-aktif-filtre">Durum Filtresi:</label>
          <select
            id="firma-aktif-filtre"
            value={aktifFiltre}
            onChange={(e) => {
              const yeniFiltre = e.target.value as AktifFiltresi;
              setAktifFiltre(yeniFiltre);
              setOnayBekleyenId(null);
              void listeyiGetir(0, yeniFiltre);
            }}
          >
            <option value="tumu">Tümü</option>
            <option value="true">Yalnızca Aktif</option>
            <option value="false">Yalnızca Pasif</option>
          </select>
        </div>

        <div className="tablo-sarici">
          <table className="tablo">
            <thead>
              <tr>
                <th>ID</th>
                <th>Firma Adı</th>
                <th>Şehir</th>
                <th>Sektör</th>
                <th>Durum</th>
                <th>İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {firmalar.length === 0 ? (
                <tr>
                  <td colSpan={6} className="bos-hucre">
                    {yukleniyor ? 'Yükleniyor...' : 'Kayıt bulunamadı.'}
                  </td>
                </tr>
              ) : (
                firmalar.map((f) => (
                  <tr key={f.firma_id}>
                    <td>#{String(f.firma_id)}</td>
                    <td>
                      <strong>{f.ad}</strong>
                    </td>
                    <td>{f.sehir ?? '—'}</td>
                    <td>{f.sektor_ad ?? 'Atanmamış'}</td>
                    <td>
                      <AktiflikRozeti aktifMi={f.aktif_mi} />
                    </td>
                    <td className="islem-hucre">
                      {onayBekleyenId === f.firma_id ? (
                        <SatirIciOnay
                          tetikKimligi={`firma-durum-${String(f.firma_id)}`}
                          aciklama="Aktif pozisyonlar pasifleşir, bekleyen başvurular reddedilir."
                          onayEtiketi="Pasifleştir"
                          mesgul={islemYapilanId === f.firma_id}
                          onayla={() => {
                            void durumDegistir(f);
                          }}
                          vazgec={() => {
                            setOnayBekleyenId(null);
                          }}
                        />
                      ) : (
                        <>
                          <button
                            type="button"
                            className="buton buton-ikincil buton-kucuk"
                            onClick={() => {
                              void firmaDetayAc(f.firma_id);
                            }}
                          >
                            Düzenle
                          </button>
                          <button
                            id={`firma-durum-${String(f.firma_id)}`}
                            type="button"
                            className={`buton buton-kucuk ${f.aktif_mi ? 'buton-tehlike' : 'buton-birincil'}`}
                            disabled={islemYapilanId === f.firma_id}
                            onClick={() => {
                              if (f.aktif_mi) {
                                // Geri alınamayan işlem: önce satır içi onay istenir.
                                setOnayBekleyenId(f.firma_id);
                              } else {
                                void durumDegistir(f);
                              }
                            }}
                          >
                            {f.aktif_mi ? 'Pasifleştir' : 'Aktifleştir'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Sayfalama
          sayfalama={sayfalama}
          yukleniyor={yukleniyor}
          onSayfaDegis={(yeniOffset) => {
            setOnayBekleyenId(null);
            void listeyiGetir(yeniOffset, aktifFiltre);
          }}
        />
      </section>

      {seciliFirma !== null && (
        <section className="kart">
          <div className="kart-baslik-satiri">
            <h3>
              Firma Profili Güncelle (#{String(seciliFirma.firma_id)} — {seciliFirma.ad})
            </h3>
            <button
              type="button"
              className="buton buton-ikincil buton-kucuk"
              onClick={() => {
                setSeciliFirma(null);
              }}
            >
              Kapat
            </button>
          </div>

          <HataKutusu
            hata={guncelleHatasi}
            kapat={() => {
              setGuncelleHatasi(null);
            }}
          />
          <BilgiMesaji mesaj={guncelleBilgi} />

          <form
            className="form-izgara"
            noValidate
            onSubmit={(e) => {
              void firmaProfiliGuncelle(e);
            }}
          >
            <div className="form-alani">
              <label htmlFor="fg-ad">Firma Adı *</label>
              <input
                id="fg-ad"
                type="text"
                required
                value={guncelleAd}
                {...alanOzellikleri('fg-ad', guncelleHatalari.ad)}
                onChange={(e) => {
                  setGuncelleAd(e.target.value);
                }}
              />
              <AlanHatasi id="fg-ad-hata" mesaj={guncelleHatalari.ad} />
            </div>

            <div className="form-alani">
              <label htmlFor="fg-sektor">Sektör</label>
              <select
                id="fg-sektor"
                value={guncelleSektorId}
                {...alanOzellikleri('fg-sektor', guncelleHatalari.sektor_id)}
                onChange={(e) => {
                  setGuncelleSektorId(e.target.value);
                }}
              >
                {/* API sektor_id için null kabul etmez: sektörü olan firmada boş seçenek kapalıdır. */}
                <option value="" disabled={seciliFirma.sektor_id !== null}>
                  Sektör seçin...
                </option>
                {sektorler.map((s) => (
                  <option key={s.sektor_id} value={String(s.sektor_id)}>
                    {s.ad}
                  </option>
                ))}
              </select>
              <AlanHatasi id="fg-sektor-hata" mesaj={guncelleHatalari.sektor_id} />
            </div>

            <div className="form-alani">
              <label htmlFor="fg-sehir">Şehir</label>
              <input
                id="fg-sehir"
                type="text"
                value={guncelleSehir}
                {...alanOzellikleri('fg-sehir', guncelleHatalari.sehir)}
                onChange={(e) => {
                  setGuncelleSehir(e.target.value);
                }}
              />
              <AlanHatasi id="fg-sehir-hata" mesaj={guncelleHatalari.sehir} />
            </div>

            <div className="form-alani">
              <label htmlFor="fg-web">Web Sitesi</label>
              <input
                id="fg-web"
                type="url"
                placeholder="https://ornek.com"
                value={guncelleWeb}
                {...alanOzellikleri('fg-web', guncelleHatalari.web_sitesi)}
                onChange={(e) => {
                  setGuncelleWeb(e.target.value);
                }}
              />
              <AlanHatasi id="fg-web-hata" mesaj={guncelleHatalari.web_sitesi} />
            </div>

            <div className="form-alani form-tam-genislik">
              <label htmlFor="fg-aciklama">Açıklama</label>
              <textarea
                id="fg-aciklama"
                rows={3}
                value={guncelleAciklama}
                {...alanOzellikleri('fg-aciklama', guncelleHatalari.aciklama)}
                onChange={(e) => {
                  setGuncelleAciklama(e.target.value);
                }}
              />
              <AlanHatasi id="fg-aciklama-hata" mesaj={guncelleHatalari.aciklama} />
            </div>

            <div className="form-tam-genislik">
              <button type="submit" className="buton buton-birincil" disabled={guncelleniyor}>
                {guncelleniyor ? 'Güncelleniyor...' : 'Profili Güncelle'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="kart">
        <h3>Yeni Firma Kaydı</h3>
        <p className="alt-metin">
          Kullanıcı hesabı ve firma profili tek işlemde oluşturulur; sektör bilgisi kayıt sonrası
          profil güncellemeden atanır.
        </p>

        <HataKutusu
          hata={kayitHatasi}
          kapat={() => {
            setKayitHatasi(null);
          }}
        />

        <form
          className="form-izgara"
          noValidate
          onSubmit={(e) => {
            void yeniFirmaKaydet(e);
          }}
        >
          <div className="form-alani">
            <label htmlFor="fk-kullanici">Kullanıcı Adı *</label>
            <input
              id="fk-kullanici"
              type="text"
              required
              autoComplete="off"
              value={kayitKullaniciAdi}
              {...alanOzellikleri(
                'fk-kullanici',
                kayitHatalari.kullanici_adi,
                'fk-kullanici-ipucu',
              )}
              onChange={(e) => {
                setKayitKullaniciAdi(e.target.value);
              }}
            />
            <p id="fk-kullanici-ipucu" className="alan-ipucu">
              3-50 karakter; küçük harf, rakam, nokta, alt çizgi ve tire.
            </p>
            <AlanHatasi id="fk-kullanici-hata" mesaj={kayitHatalari.kullanici_adi} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-eposta">E-posta *</label>
            <input
              id="fk-eposta"
              type="email"
              required
              value={kayitEposta}
              {...alanOzellikleri('fk-eposta', kayitHatalari.eposta)}
              onChange={(e) => {
                setKayitEposta(e.target.value);
              }}
            />
            <AlanHatasi id="fk-eposta-hata" mesaj={kayitHatalari.eposta} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-sifre">Şifre *</label>
            <input
              id="fk-sifre"
              type="password"
              required
              autoComplete="new-password"
              value={kayitSifre}
              {...alanOzellikleri('fk-sifre', kayitHatalari.sifre, 'fk-sifre-ipucu')}
              onChange={(e) => {
                setKayitSifre(e.target.value);
              }}
            />
            <p id="fk-sifre-ipucu" className="alan-ipucu">
              En az 8 karakter, en fazla 72 bayt.
            </p>
            <AlanHatasi id="fk-sifre-hata" mesaj={kayitHatalari.sifre} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-ad">Firma Adı *</label>
            <input
              id="fk-ad"
              type="text"
              required
              value={kayitAd}
              {...alanOzellikleri('fk-ad', kayitHatalari.ad)}
              onChange={(e) => {
                setKayitAd(e.target.value);
              }}
            />
            <AlanHatasi id="fk-ad-hata" mesaj={kayitHatalari.ad} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-sehir">Şehir</label>
            <input
              id="fk-sehir"
              type="text"
              value={kayitSehir}
              {...alanOzellikleri('fk-sehir', kayitHatalari.sehir)}
              onChange={(e) => {
                setKayitSehir(e.target.value);
              }}
            />
            <AlanHatasi id="fk-sehir-hata" mesaj={kayitHatalari.sehir} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-web">Web Sitesi</label>
            <input
              id="fk-web"
              type="url"
              placeholder="https://ornek.com"
              value={kayitWeb}
              {...alanOzellikleri('fk-web', kayitHatalari.web_sitesi)}
              onChange={(e) => {
                setKayitWeb(e.target.value);
              }}
            />
            <AlanHatasi id="fk-web-hata" mesaj={kayitHatalari.web_sitesi} />
          </div>

          <div className="form-alani form-tam-genislik">
            <label htmlFor="fk-aciklama">Açıklama</label>
            <textarea
              id="fk-aciklama"
              rows={2}
              value={kayitAciklama}
              {...alanOzellikleri('fk-aciklama', kayitHatalari.aciklama)}
              onChange={(e) => {
                setKayitAciklama(e.target.value);
              }}
            />
            <AlanHatasi id="fk-aciklama-hata" mesaj={kayitHatalari.aciklama} />
          </div>

          <div className="form-tam-genislik">
            <button type="submit" className="buton buton-birincil" disabled={kaydediliyor}>
              {kaydediliyor ? 'Kaydediliyor...' : 'Firma Kaydı Oluştur'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
