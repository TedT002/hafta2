import { useCallback, useEffect, useState, type ReactElement, type SyntheticEvent } from 'react';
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
import { AktiflikRozeti } from '../components/DurumRozeti';
import { HataKutusu } from '../components/HataKutusu';
import { Sayfalama } from '../components/Sayfalama';
import { firmaGuncelleDogrula, firmaKayitDogrula } from '../utils/dogrulama';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';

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
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [basari, setBasari] = useState<string | null>(null);

  // Seçili firma detayı ve güncelleme
  const [seciliFirma, setSeciliFirma] = useState<FirmaDTO | null>(null);
  const [guncelleAd, setGuncelleAd] = useState<string>('');
  const [guncelleSehir, setGuncelleSehir] = useState<string>('');
  const [guncelleWeb, setGuncelleWeb] = useState<string>('');
  const [guncelleAciklama, setGuncelleAciklama] = useState<string>('');
  const [guncelleSektorId, setGuncelleSektorId] = useState<string>('');
  const [guncelleHatalari, setGuncelleHatalari] = useState<AlanHatalari>({});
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
  const [kaydediliyor, setKaydediliyor] = useState<boolean>(false);

  const listeyiGetir = useCallback(
    async (offset: number, filtre: AktifFiltresi, signal?: AbortSignal) => {
      setYukleniyor(true);
      setHata(null);
      try {
        const aktifParam = filtre === 'tumu' ? undefined : filtre === 'true';
        const sonuc = await firmalariListele(
          { limit: SAYFA_BOYUTU, offset, aktif: aktifParam },
          signal,
        );
        if (signal?.aborted) return;
        setFirmalar(sonuc.veri);
        setSayfalama(sonuc.sayfalama);
      } catch (err) {
        if (signal?.aborted) return;
        setHata(hatayiNormalizeEt(err));
      } finally {
        if (!signal?.aborted) {
          setYukleniyor(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const s = await sektorleriGetir(controller.signal);
        if (controller.signal.aborted) return;
        setSektorler(s);
      } catch (err) {
        if (controller.signal.aborted) return;
        setHata(hatayiNormalizeEt(err));
      }
    })();
    void listeyiGetir(0, 'tumu', controller.signal);
    return () => {
      controller.abort();
    };
  }, [listeyiGetir]);

  function seciliFirmayiDoldur(f: FirmaDTO): void {
    setSeciliFirma(f);
    setGuncelleAd(f.ad);
    setGuncelleSehir(f.sehir ?? '');
    setGuncelleWeb(f.web_sitesi ?? '');
    setGuncelleAciklama(f.aciklama ?? '');
    setGuncelleSektorId(f.sektor_id !== null ? String(f.sektor_id) : '');
    setGuncelleHatalari({});
  }

  async function firmaDetayAc(firmaId: number): Promise<void> {
    setHata(null);
    try {
      const f = await firmaGetir(firmaId);
      seciliFirmayiDoldur(f);
    } catch (err) {
      setHata(hatayiNormalizeEt(err));
    }
  }

  async function yeniFirmaKaydet(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    setBasari(null);
    setHata(null);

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
      setHata(apiHata);
      if (Object.keys(apiHata.alanlar).length > 0) {
        setKayitHatalari(apiHata.alanlar);
      }
    } finally {
      setKaydediliyor(false);
    }
  }

  async function firmaProfiliGuncelle(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (seciliFirma === null) return;

    setBasari(null);
    setHata(null);
    const yerelHatalar = firmaGuncelleDogrula({
      ad: guncelleAd,
      sehir: guncelleSehir,
      web_sitesi: guncelleWeb,
      aciklama: guncelleAciklama,
      sektor_id: guncelleSektorId,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setGuncelleHatalari(yerelHatalar);
      return;
    }

    setGuncelleniyor(true);
    setGuncelleHatalari({});
    try {
      const guncellenen = await firmaGuncelle(seciliFirma.firma_id, {
        ad: guncelleAd.trim(),
        sehir: guncelleSehir.trim() !== '' ? guncelleSehir.trim() : null,
        web_sitesi: guncelleWeb.trim() !== '' ? guncelleWeb.trim() : null,
        aciklama: guncelleAciklama.trim() !== '' ? guncelleAciklama.trim() : null,
        sektor_id: guncelleSektorId !== '' ? Number(guncelleSektorId) : undefined,
      });
      seciliFirmayiDoldur(guncellenen);
      setBasari(`“${guncellenen.ad}” firması güncellendi.`);
      await listeyiGetir(sayfalama.offset, aktifFiltre);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setHata(apiHata);
      if (Object.keys(apiHata.alanlar).length > 0) {
        setGuncelleHatalari(apiHata.alanlar);
      }
    } finally {
      setGuncelleniyor(false);
    }
  }

  async function durumDegistir(f: FirmaDTO): Promise<void> {
    setBasari(null);
    setHata(null);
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
      setHata(hatayiNormalizeEt(err));
    }
  }

  return (
    <div className="sayfa-icerik">
      <section className="kart">
        <h2>Firmalar</h2>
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
          hata={hata}
          kapat={() => {
            setHata(null);
          }}
          tekrarDene={() => {
            void listeyiGetir(sayfalama.offset, aktifFiltre);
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
                        type="button"
                        className={`buton buton-kucuk ${f.aktif_mi ? 'buton-tehlike' : 'buton-birincil'}`}
                        onClick={() => {
                          void durumDegistir(f);
                        }}
                      >
                        {f.aktif_mi ? 'Pasifleştir' : 'Aktifleştir'}
                      </button>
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

          <form
            className="form-izgara"
            onSubmit={(e) => {
              void firmaProfiliGuncelle(e);
            }}
          >
            <div className="form-alani">
              <label htmlFor="fg-ad">Firma Adı *</label>
              <input
                id="fg-ad"
                type="text"
                value={guncelleAd}
                aria-describedby={guncelleHatalari.ad !== undefined ? 'fg-ad-hata' : undefined}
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
                aria-describedby={
                  guncelleHatalari.sektor_id !== undefined ? 'fg-sektor-hata' : undefined
                }
                onChange={(e) => {
                  setGuncelleSektorId(e.target.value);
                }}
              >
                <option value="">Sektör seçin...</option>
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
                aria-describedby={
                  guncelleHatalari.sehir !== undefined ? 'fg-sehir-hata' : undefined
                }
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
                aria-describedby={
                  guncelleHatalari.web_sitesi !== undefined ? 'fg-web-hata' : undefined
                }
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
                onChange={(e) => {
                  setGuncelleAciklama(e.target.value);
                }}
              />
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

        <form
          className="form-izgara"
          onSubmit={(e) => {
            void yeniFirmaKaydet(e);
          }}
        >
          <div className="form-alani">
            <label htmlFor="fk-kullanici">Kullanıcı Adı *</label>
            <input
              id="fk-kullanici"
              type="text"
              value={kayitKullaniciAdi}
              aria-describedby={
                kayitHatalari.kullanici_adi !== undefined ? 'fk-kullanici-hata' : undefined
              }
              onChange={(e) => {
                setKayitKullaniciAdi(e.target.value);
              }}
            />
            <AlanHatasi id="fk-kullanici-hata" mesaj={kayitHatalari.kullanici_adi} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-eposta">E-posta *</label>
            <input
              id="fk-eposta"
              type="email"
              value={kayitEposta}
              aria-describedby={kayitHatalari.eposta !== undefined ? 'fk-eposta-hata' : undefined}
              onChange={(e) => {
                setKayitEposta(e.target.value);
              }}
            />
            <AlanHatasi id="fk-eposta-hata" mesaj={kayitHatalari.eposta} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-sifre">Şifre * (en az 8 karakter)</label>
            <input
              id="fk-sifre"
              type="password"
              value={kayitSifre}
              aria-describedby={kayitHatalari.sifre !== undefined ? 'fk-sifre-hata' : undefined}
              onChange={(e) => {
                setKayitSifre(e.target.value);
              }}
            />
            <AlanHatasi id="fk-sifre-hata" mesaj={kayitHatalari.sifre} />
          </div>

          <div className="form-alani">
            <label htmlFor="fk-ad">Firma Adı *</label>
            <input
              id="fk-ad"
              type="text"
              value={kayitAd}
              aria-describedby={kayitHatalari.ad !== undefined ? 'fk-ad-hata' : undefined}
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
              aria-describedby={kayitHatalari.sehir !== undefined ? 'fk-sehir-hata' : undefined}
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
              aria-describedby={kayitHatalari.web_sitesi !== undefined ? 'fk-web-hata' : undefined}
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
              onChange={(e) => {
                setKayitAciklama(e.target.value);
              }}
            />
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
