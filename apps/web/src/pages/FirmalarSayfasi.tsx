import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  firmaAktiflestir,
  firmaGetir,
  firmaPasiflestir,
  firmalariListele,
  sektorleriGetir,
} from '../api/client';
import type { FirmaDTO, SayfaBilgisi, SektorDTO } from '../api/types';
import { BasariBildirimi } from '../components/BasariBildirimi';
import { AktiflikRozeti } from '../components/DurumRozeti';
import { FirmaGuncelleFormu } from '../components/FirmaGuncelleFormu';
import { FirmaKayitFormu } from '../components/FirmaKayitFormu';
import { HataKutusu } from '../components/HataKutusu';
import { KendiFirmaPaneli } from '../components/KendiFirmaPaneli';
import { SatirIciOnay } from '../components/SatirIciOnay';
import { Sayfalama } from '../components/Sayfalama';
import { useAktifOturum } from '../oturum/OturumBaglami';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';
import { rolYetenekleri, sabitKimlikler, type RolYetenekleri } from '../utils/rolYetenekleri';
import { asiriOffsetDuzelt } from '../utils/sayfalama';

const SAYFA_BOYUTU = 10;

type AktifFiltresi = 'tumu' | 'true' | 'false';

/**
 * Rol ayrımı: firma rolü liste görmez (GET /firmalar yok), yalnızca kendi kaydını yönetir;
 * koordinatör (ve geriye uyum modu) tüm firmaları listeler.
 */
export function FirmalarSayfasi(): ReactElement {
  const oturum = useAktifOturum();
  const yetenekler = rolYetenekleri(oturum?.rol ?? null);
  if (yetenekler.yalnizcaKendiFirmasi) {
    return <KendiFirmaPaneli firmaId={sabitKimlikler(oturum).firmaId} />;
  }
  return <FirmaYonetimi yetenekler={yetenekler} />;
}

function FirmaYonetimi({ yetenekler }: { yetenekler: RolYetenekleri }): ReactElement {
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
  // Güncelleme formu kendi durumunu taşır; kayıt her değiştiğinde `key` ile yeniden kurulur.
  const [formSurumu, setFormSurumu] = useState<number>(0);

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
    setFormSurumu((n) => n + 1);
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

  async function firmaKaydedildi(yeni: FirmaDTO): Promise<void> {
    setBasari(`“${yeni.ad}” firması (#${String(yeni.firma_id)}) başarıyla kaydedildi.`);
    seciliFirmayiDoldur(yeni);
    await listeyiGetir(0, aktifFiltre);
  }

  async function firmaGuncellendi(guncellenen: FirmaDTO): Promise<void> {
    seciliFirmayiDoldur(guncellenen);
    setBasari(`“${guncellenen.ad}” firması güncellendi.`);
    await listeyiGetir(sayfalama.offset, aktifFiltre);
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
                          {(f.aktif_mi
                            ? yetenekler.firmaPasiflestirebilir
                            : yetenekler.firmaAktiflestirebilir) && (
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
                          )}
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

          <FirmaGuncelleFormu
            key={formSurumu}
            firma={seciliFirma}
            sektorler={sektorler}
            onGuncellendi={firmaGuncellendi}
          />
        </section>
      )}

      {yetenekler.firmaKaydiFormuGorebilir && (
        <section className="kart">
          <h3>Yeni Firma Kaydı</h3>
          <p className="alt-metin">
            Kullanıcı hesabı ve firma profili tek işlemde oluşturulur; sektör bilgisi kayıt sonrası
            profil güncellemeden atanır.
          </p>
          <FirmaKayitFormu onKaydedildi={firmaKaydedildi} />
        </section>
      )}
    </div>
  );
}
