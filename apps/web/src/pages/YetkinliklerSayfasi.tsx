import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type SyntheticEvent,
} from 'react';
import {
  kategorileriGetir,
  yetkinlikGuncelle,
  yetkinlikOlustur,
  yetkinlikSil,
  yetkinlikleriListele,
} from '../api/client';
import type { AlanHatalari, KategoriDTO, SayfaBilgisi, YetkinlikDTO } from '../api/types';
import { AlanHatasi } from '../components/AlanHatasi';
import { BasariBildirimi } from '../components/BasariBildirimi';
import { BilgiMesaji } from '../components/BilgiMesaji';
import { HataKutusu } from '../components/HataKutusu';
import { SatirIciOnay } from '../components/SatirIciOnay';
import { Sayfalama } from '../components/Sayfalama';
import { degisiklikVarMi, yetkinlikFarki } from '../utils/degisiklik';
import { yetkinlikFormDogrula } from '../utils/dogrulama';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import {
  alanaBagliHatalar,
  hatayiNormalizeEt,
  type ApiIstemciHatasi,
} from '../utils/hataMesajlari';
import { useAktifOturum } from '../oturum/OturumBaglami';
import { rolYetenekleri } from '../utils/rolYetenekleri';
import { asiriOffsetDuzelt } from '../utils/sayfalama';

const SAYFA_BOYUTU = 10;

interface UygulananFiltre {
  kategori: string;
  ara: string;
}

const BOS_FILTRE: UygulananFiltre = { kategori: '', ara: '' };

export function YetkinliklerSayfasi(): ReactElement {
  // Yazma (POST/PATCH/DELETE /yetkinlikler) yalnızca koordinatöre açıktır; diğer roller salt okur.
  const yazabilir = rolYetenekleri(useAktifOturum()?.rol ?? null).yetkinlikYazabilir;
  const [kategoriler, setKategoriler] = useState<KategoriDTO[]>([]);
  const [yetkinlikler, setYetkinlikler] = useState<YetkinlikDTO[]>([]);
  const [sayfalama, setSayfalama] = useState<SayfaBilgisi>({
    limit: SAYFA_BOYUTU,
    offset: 0,
    toplam: 0,
  });
  const [yukleniyor, setYukleniyor] = useState<boolean>(false);
  // Hata kaynağına göre ayrı durumlar: yalnızca liste hatasında "Tekrar Dene" anlamlıdır.
  const [listeHatasi, setListeHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [islemHatasi, setIslemHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [formHatasi, setFormHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [basari, setBasari] = useState<string | null>(null);

  // Filtreler
  const [filtreKategori, setFiltreKategori] = useState<string>('');
  const [filtreAra, setFiltreAra] = useState<string>('');
  // UYGULANAN filtre: taslaktan ayrıdır, yalnızca "Filtrele" / "Temizle" ile güncellenir.
  // Sayfalama, ekle/sil sonrası yenileme ve "Tekrar Dene" bunu kullanır (taslağı değil).
  const [uygulananFiltre, setUygulananFiltre] = useState<UygulananFiltre>(BOS_FILTRE);

  // Ekle / Düzenle formu
  // Düzenlenen kaydın kendisi tutulur: PATCH için başlangıç değeriyle fark alınır.
  const [duzenlenen, setDuzenlenen] = useState<YetkinlikDTO | null>(null);
  const [formBilgi, setFormBilgi] = useState<string | null>(null);
  const [onayBekleyenId, setOnayBekleyenId] = useState<number | null>(null);
  const [silinenId, setSilinenId] = useState<number | null>(null);
  const [formAd, setFormAd] = useState<string>('');
  const [formKategoriId, setFormKategoriId] = useState<string>('');
  const [formAciklama, setFormAciklama] = useState<string>('');
  const [alanHatalari, setAlanHatalari] = useState<AlanHatalari>({});
  const [kaydediliyor, setKaydediliyor] = useState<boolean>(false);

  // Eski yanıt yarışı: her istek türü için tek denetleyici; yenisi eskisini iptal eder.
  const listeIstegi = useRef<AbortController | null>(null);
  const kategoriIstegi = useRef<AbortController | null>(null);
  const baslikRef = useRef<HTMLHeadingElement>(null);

  const listeyiGetir = useCallback(async function getir(
    offset: number,
    kategoriStr: string,
    araStr: string,
  ): Promise<void> {
    listeIstegi.current?.abort();
    const denetleyici = new AbortController();
    listeIstegi.current = denetleyici;
    const { signal } = denetleyici;

    setYukleniyor(true);
    setListeHatasi(null);
    try {
      const kategoriId = kategoriStr === '' ? undefined : Number(kategoriStr);
      const temizAra = araStr.trim();
      const sonuc = await yetkinlikleriListele(
        {
          limit: SAYFA_BOYUTU,
          offset,
          kategori_id: kategoriId,
          ara: temizAra.length > 0 ? temizAra : undefined,
        },
        signal,
      );
      if (signal.aborted) return;
      // Silme sonrası sayfa boşalmış olabilir: son geçerli sayfaya düş.
      const duzeltilmis = asiriOffsetDuzelt(sonuc.sayfalama, sonuc.veri.length);
      if (duzeltilmis !== null) {
        await getir(duzeltilmis, kategoriStr, araStr);
        return;
      }
      setYetkinlikler(sonuc.veri);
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

  const kategorileriYukle = useCallback(async (): Promise<void> => {
    kategoriIstegi.current?.abort();
    const denetleyici = new AbortController();
    kategoriIstegi.current = denetleyici;
    try {
      const kat = await kategorileriGetir(denetleyici.signal);
      if (denetleyici.signal.aborted) return;
      setKategoriler(kat);
      const ilk = kat[0];
      // Varsayılan kategori yalnızca kullanıcı henüz seçim yapmadıysa atanır.
      if (ilk !== undefined) {
        setFormKategoriId((onceki) => (onceki === '' ? String(ilk.kategori_id) : onceki));
      }
    } catch (err) {
      if (denetleyici.signal.aborted) return;
      setListeHatasi(hatayiNormalizeEt(err));
    }
  }, []);

  useEffect(() => {
    void kategorileriYukle();
    void listeyiGetir(0, '', '');
    return () => {
      listeIstegi.current?.abort();
      kategoriIstegi.current?.abort();
    };
  }, [listeyiGetir, kategorileriYukle]);

  function formuSifirla(): void {
    setDuzenlenen(null);
    setFormAd('');
    setFormAciklama('');
    setAlanHatalari({});
    setFormHatasi(null);
    setFormBilgi(null);
    const ilk = kategoriler[0];
    setFormKategoriId(ilk !== undefined ? String(ilk.kategori_id) : '');
  }

  function duzenlemeyeAl(y: YetkinlikDTO): void {
    setDuzenlenen(y);
    setFormAd(y.ad);
    setFormKategoriId(String(y.kategori_id));
    setFormAciklama(y.aciklama ?? '');
    setAlanHatalari({});
    setFormHatasi(null);
    setFormBilgi(null);
    setBasari(null);
    setIslemHatasi(null);
  }

  async function formGonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    const form = olay.currentTarget;
    setBasari(null);
    setFormHatasi(null);
    setFormBilgi(null);

    const formDegerleri = { ad: formAd, kategori_id: formKategoriId, aciklama: formAciklama };
    const yerelHatalar = yetkinlikFormDogrula(formDegerleri);
    if (Object.keys(yerelHatalar).length > 0) {
      setAlanHatalari(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
      return;
    }

    // Düzenlemede yalnızca değişen alanlar gönderilir; fark yoksa istek atılmaz.
    const fark = duzenlenen !== null ? yetkinlikFarki(duzenlenen, formDegerleri) : null;
    if (fark !== null && !degisiklikVarMi(fark)) {
      setAlanHatalari({});
      setFormBilgi('Değişiklik yok.');
      return;
    }

    setKaydediliyor(true);
    setAlanHatalari({});
    const temizAciklama = formAciklama.trim();

    try {
      if (duzenlenen === null) {
        const olusturulan = await yetkinlikOlustur({
          ad: formAd.trim(),
          kategori_id: Number(formKategoriId),
          aciklama: temizAciklama.length > 0 ? temizAciklama : null,
        });
        setBasari(`“${olusturulan.ad}” yetkinliği eklendi.`);
      } else if (fark !== null) {
        const guncellenen = await yetkinlikGuncelle(duzenlenen.yetkinlik_id, fark);
        setBasari(`“${guncellenen.ad}” yetkinliği güncellendi.`);
      }
      formuSifirla();
      await listeyiGetir(sayfalama.offset, uygulananFiltre.kategori, uygulananFiltre.ara);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setFormHatasi(apiHata);
      const alanlar = alanaBagliHatalar(apiHata.alanlar);
      if (Object.keys(alanlar).length > 0) {
        setAlanHatalari(alanlar);
        ilkHataliAlanaOdaklan(form);
      }
    } finally {
      setKaydediliyor(false);
    }
  }

  async function kayitSil(y: YetkinlikDTO): Promise<void> {
    setBasari(null);
    setIslemHatasi(null);
    setSilinenId(y.yetkinlik_id);
    try {
      await yetkinlikSil(y.yetkinlik_id);
      setBasari(`“${y.ad}” yetkinliği silindi.`);
      if (duzenlenen?.yetkinlik_id === y.yetkinlik_id) {
        formuSifirla();
      }
      // Aynı sayfada kalınır; sayfa boşaldıysa listeyiGetir son geçerli sayfaya düşer.
      await listeyiGetir(sayfalama.offset, uygulananFiltre.kategori, uygulananFiltre.ara);
    } catch (err) {
      setIslemHatasi(hatayiNormalizeEt(err));
    } finally {
      setSilinenId(null);
      setOnayBekleyenId(null);
      // Silinen satırın düğmesi yok olur; odak başlığa taşınır (BODY'ye düşmez).
      baslikRef.current?.focus();
    }
  }

  return (
    <div className="sayfa-icerik">
      <section className="kart">
        <h2 ref={baslikRef} tabIndex={-1}>
          {yazabilir ? 'Yetkinlik Sözlüğü Yönetimi' : 'Yetkinlik Sözlüğü'}
        </h2>
        <p className="alt-metin">
          {yazabilir
            ? 'Yetkinlikleri kategoriye veya ada göre filtreleyin; yeni yetkinlik ekleyin, düzenleyin veya kullanımda değilse silin.'
            : 'Yetkinlikleri kategoriye veya ada göre filtreleyin.'}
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
            void listeyiGetir(sayfalama.offset, uygulananFiltre.kategori, uygulananFiltre.ara);
            if (kategoriler.length === 0) {
              void kategorileriYukle();
            }
          }}
        />

        <form
          className="filtre-formu"
          onSubmit={(e) => {
            e.preventDefault();
            setUygulananFiltre({ kategori: filtreKategori, ara: filtreAra });
            void listeyiGetir(0, filtreKategori, filtreAra);
          }}
        >
          <div className="form-alani">
            <label htmlFor="yet-filtre-kat">Kategori</label>
            <select
              id="yet-filtre-kat"
              value={filtreKategori}
              onChange={(e) => {
                setFiltreKategori(e.target.value);
              }}
            >
              <option value="">Tümü</option>
              {kategoriler.map((k) => (
                <option key={k.kategori_id} value={String(k.kategori_id)}>
                  {k.ad}
                </option>
              ))}
            </select>
          </div>

          <div className="form-alani">
            <label htmlFor="yet-filtre-ara">Arama</label>
            <input
              id="yet-filtre-ara"
              type="text"
              placeholder="Yetkinlik adı..."
              value={filtreAra}
              onChange={(e) => {
                setFiltreAra(e.target.value);
              }}
            />
          </div>

          <div className="form-buton-alani">
            <button type="submit" className="buton buton-birincil" disabled={yukleniyor}>
              Filtrele
            </button>
            <button
              type="button"
              className="buton buton-ikincil"
              onClick={() => {
                setFiltreKategori('');
                setFiltreAra('');
                setUygulananFiltre(BOS_FILTRE);
                void listeyiGetir(0, '', '');
              }}
            >
              Temizle
            </button>
          </div>
        </form>

        <div className="tablo-sarici">
          <table className="tablo">
            <thead>
              <tr>
                <th>ID</th>
                <th>Yetkinlik Adı</th>
                <th>Kategori</th>
                <th>Açıklama</th>
                {yazabilir && <th>İşlemler</th>}
              </tr>
            </thead>
            <tbody>
              {yetkinlikler.length === 0 ? (
                <tr>
                  <td colSpan={yazabilir ? 5 : 4} className="bos-hucre">
                    {yukleniyor ? 'Yükleniyor...' : 'Kayıt bulunamadı.'}
                  </td>
                </tr>
              ) : (
                yetkinlikler.map((y) => (
                  <tr key={y.yetkinlik_id}>
                    <td>#{String(y.yetkinlik_id)}</td>
                    <td>
                      <strong>{y.ad}</strong>
                    </td>
                    <td>{y.kategori_ad}</td>
                    <td>{y.aciklama ?? '—'}</td>
                    {yazabilir && (
                      <td className="islem-hucre">
                        {onayBekleyenId === y.yetkinlik_id ? (
                          <SatirIciOnay
                            tetikKimligi={`yetkinlik-sil-${String(y.yetkinlik_id)}`}
                            aciklama="Silinen yetkinlik geri getirilemez."
                            onayEtiketi="Sil"
                            mesgul={silinenId === y.yetkinlik_id}
                            onayla={() => {
                              void kayitSil(y);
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
                                duzenlemeyeAl(y);
                              }}
                            >
                              Düzenle
                            </button>
                            <button
                              id={`yetkinlik-sil-${String(y.yetkinlik_id)}`}
                              type="button"
                              className="buton buton-tehlike buton-kucuk"
                              onClick={() => {
                                // Geri alınamayan işlem: önce satır içi onay istenir.
                                setOnayBekleyenId(y.yetkinlik_id);
                              }}
                            >
                              Sil
                            </button>
                          </>
                        )}
                      </td>
                    )}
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
            void listeyiGetir(yeniOffset, uygulananFiltre.kategori, uygulananFiltre.ara);
          }}
        />
      </section>

      {yazabilir && (
        <section className="kart">
          <h3>
            {duzenlenen === null
              ? 'Yeni Yetkinlik Ekle'
              : `Yetkinlik Düzenle (#${String(duzenlenen.yetkinlik_id)})`}
          </h3>
          <HataKutusu
            hata={formHatasi}
            kapat={() => {
              setFormHatasi(null);
            }}
          />
          <BilgiMesaji mesaj={formBilgi} />
          <form
            className="form-izgara"
            noValidate
            onSubmit={(e) => {
              void formGonder(e);
            }}
          >
            <div className="form-alani">
              <label htmlFor="yet-ad">Yetkinlik Adı *</label>
              <input
                id="yet-ad"
                type="text"
                required
                value={formAd}
                {...alanOzellikleri('yet-ad', alanHatalari.ad)}
                onChange={(e) => {
                  setFormAd(e.target.value);
                }}
              />
              <AlanHatasi id="yet-ad-hata" mesaj={alanHatalari.ad} />
            </div>

            <div className="form-alani">
              <label htmlFor="yet-kat">Kategori *</label>
              <select
                id="yet-kat"
                required
                value={formKategoriId}
                {...alanOzellikleri('yet-kat', alanHatalari.kategori_id)}
                onChange={(e) => {
                  setFormKategoriId(e.target.value);
                }}
              >
                <option value="">Seçiniz...</option>
                {kategoriler.map((k) => (
                  <option key={k.kategori_id} value={String(k.kategori_id)}>
                    {k.ad}
                  </option>
                ))}
              </select>
              <AlanHatasi id="yet-kat-hata" mesaj={alanHatalari.kategori_id} />
            </div>

            <div className="form-alani form-tam-genislik">
              <label htmlFor="yet-aciklama">Açıklama</label>
              <textarea
                id="yet-aciklama"
                rows={3}
                value={formAciklama}
                {...alanOzellikleri('yet-aciklama', alanHatalari.aciklama)}
                onChange={(e) => {
                  setFormAciklama(e.target.value);
                }}
              />
              <AlanHatasi id="yet-aciklama-hata" mesaj={alanHatalari.aciklama} />
            </div>

            <div className="form-tam-genislik form-buton-satiri">
              <button type="submit" className="buton buton-birincil" disabled={kaydediliyor}>
                {kaydediliyor
                  ? 'Kaydediliyor...'
                  : duzenlenen === null
                    ? 'Yetkinlik Oluştur'
                    : 'Değişiklikleri Kaydet'}
              </button>
              {duzenlenen !== null && (
                <button type="button" className="buton buton-ikincil" onClick={formuSifirla}>
                  İptal
                </button>
              )}
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
