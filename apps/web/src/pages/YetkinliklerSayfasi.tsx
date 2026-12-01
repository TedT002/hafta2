import { useCallback, useEffect, useState, type ReactElement, type SyntheticEvent } from 'react';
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
import { HataKutusu } from '../components/HataKutusu';
import { Sayfalama } from '../components/Sayfalama';
import { yetkinlikFormDogrula } from '../utils/dogrulama';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';

const SAYFA_BOYUTU = 10;

export function YetkinliklerSayfasi(): ReactElement {
  const [kategoriler, setKategoriler] = useState<KategoriDTO[]>([]);
  const [yetkinlikler, setYetkinlikler] = useState<YetkinlikDTO[]>([]);
  const [sayfalama, setSayfalama] = useState<SayfaBilgisi>({
    limit: SAYFA_BOYUTU,
    offset: 0,
    toplam: 0,
  });
  const [yukleniyor, setYukleniyor] = useState<boolean>(false);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [basari, setBasari] = useState<string | null>(null);

  // Filtreler
  const [filtreKategori, setFiltreKategori] = useState<string>('');
  const [filtreAra, setFiltreAra] = useState<string>('');

  // Ekle / Düzenle formu
  const [duzenlenenId, setDuzenlenenId] = useState<number | null>(null);
  const [formAd, setFormAd] = useState<string>('');
  const [formKategoriId, setFormKategoriId] = useState<string>('');
  const [formAciklama, setFormAciklama] = useState<string>('');
  const [alanHatalari, setAlanHatalari] = useState<AlanHatalari>({});
  const [kaydediliyor, setKaydediliyor] = useState<boolean>(false);

  const listeyiGetir = useCallback(
    async (offset: number, kategoriStr: string, araStr: string, signal?: AbortSignal) => {
      setYukleniyor(true);
      setHata(null);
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
        if (signal?.aborted) return;
        setYetkinlikler(sonuc.veri);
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
        const kat = await kategorileriGetir(controller.signal);
        if (controller.signal.aborted) return;
        setKategoriler(kat);
        const ilk = kat[0];
        if (ilk !== undefined) {
          setFormKategoriId(String(ilk.kategori_id));
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setHata(hatayiNormalizeEt(err));
      }
    })();
    void listeyiGetir(0, '', '', controller.signal);
    return () => {
      controller.abort();
    };
  }, [listeyiGetir]);

  function formuSifirla(): void {
    setDuzenlenenId(null);
    setFormAd('');
    setFormAciklama('');
    setAlanHatalari({});
    const ilk = kategoriler[0];
    setFormKategoriId(ilk !== undefined ? String(ilk.kategori_id) : '');
  }

  function duzenlemeyeAl(y: YetkinlikDTO): void {
    setDuzenlenenId(y.yetkinlik_id);
    setFormAd(y.ad);
    setFormKategoriId(String(y.kategori_id));
    setFormAciklama(y.aciklama ?? '');
    setAlanHatalari({});
    setBasari(null);
    setHata(null);
  }

  async function formGonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    setBasari(null);
    setHata(null);

    const yerelHatalar = yetkinlikFormDogrula({
      ad: formAd,
      kategori_id: formKategoriId,
      aciklama: formAciklama,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setAlanHatalari(yerelHatalar);
      return;
    }

    setKaydediliyor(true);
    setAlanHatalari({});
    const temizAciklama = formAciklama.trim();

    try {
      if (duzenlenenId === null) {
        const olusturulan = await yetkinlikOlustur({
          ad: formAd.trim(),
          kategori_id: Number(formKategoriId),
          aciklama: temizAciklama.length > 0 ? temizAciklama : null,
        });
        setBasari(`“${olusturulan.ad}” yetkinliği eklendi.`);
      } else {
        const guncellenen = await yetkinlikGuncelle(duzenlenenId, {
          ad: formAd.trim(),
          kategori_id: Number(formKategoriId),
          aciklama: temizAciklama.length > 0 ? temizAciklama : null,
        });
        setBasari(`“${guncellenen.ad}” yetkinliği güncellendi.`);
      }
      formuSifirla();
      await listeyiGetir(sayfalama.offset, filtreKategori, filtreAra);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setHata(apiHata);
      if (Object.keys(apiHata.alanlar).length > 0) {
        setAlanHatalari(apiHata.alanlar);
      }
    } finally {
      setKaydediliyor(false);
    }
  }

  async function kayitSil(y: YetkinlikDTO): Promise<void> {
    setBasari(null);
    setHata(null);
    try {
      await yetkinlikSil(y.yetkinlik_id);
      setBasari(`“${y.ad}” yetkinliği silindi.`);
      if (duzenlenenId === y.yetkinlik_id) {
        formuSifirla();
      }
      await listeyiGetir(0, filtreKategori, filtreAra);
    } catch (err) {
      setHata(hatayiNormalizeEt(err));
    }
  }

  return (
    <div className="sayfa-icerik">
      <section className="kart">
        <h2>Yetkinlik Sözlüğü Yönetimi</h2>
        <p className="alt-metin">
          Yetkinlikleri kategoriye veya ada göre filtreleyin; yeni yetkinlik ekleyin, düzenleyin
          veya kullanımda değilse silin.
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
            void listeyiGetir(sayfalama.offset, filtreKategori, filtreAra);
          }}
        />

        <form
          className="filtre-formu"
          onSubmit={(e) => {
            e.preventDefault();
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
                <th>İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {yetkinlikler.length === 0 ? (
                <tr>
                  <td colSpan={5} className="bos-hucre">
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
                    <td className="islem-hucre">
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
                        type="button"
                        className="buton buton-tehlike buton-kucuk"
                        onClick={() => {
                          void kayitSil(y);
                        }}
                      >
                        Sil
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
            void listeyiGetir(yeniOffset, filtreKategori, filtreAra);
          }}
        />
      </section>

      <section className="kart">
        <h3>
          {duzenlenenId === null
            ? 'Yeni Yetkinlik Ekle'
            : `Yetkinlik Düzenle (#${String(duzenlenenId)})`}
        </h3>
        <form
          className="form-izgara"
          onSubmit={(e) => {
            void formGonder(e);
          }}
        >
          <div className="form-alani">
            <label htmlFor="yet-ad">Yetkinlik Adı *</label>
            <input
              id="yet-ad"
              type="text"
              value={formAd}
              aria-describedby={alanHatalari.ad !== undefined ? 'yet-ad-hata' : undefined}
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
              value={formKategoriId}
              aria-describedby={alanHatalari.kategori_id !== undefined ? 'yet-kat-hata' : undefined}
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
              aria-describedby={
                alanHatalari.aciklama !== undefined ? 'yet-aciklama-hata' : undefined
              }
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
                : duzenlenenId === null
                  ? 'Yetkinlik Oluştur'
                  : 'Değişiklikleri Kaydet'}
            </button>
            {duzenlenenId !== null && (
              <button type="button" className="buton buton-ikincil" onClick={formuSifirla}>
                İptal
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
