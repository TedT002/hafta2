import { useCallback, useEffect, useState, type ReactElement, type SyntheticEvent } from 'react';
import {
  firmaGetir,
  firmalariListele,
  kategorileriGetir,
  saglikKontrol,
  stajlariListele,
  yetkinlikleriListele,
} from '../api/client';
import type { FirmaDTO, KategoriDTO, SaglikYaniti, StajDTO, YetkinlikDTO } from '../api/types';
import { AlanHatasi } from '../components/AlanHatasi';
import { AktiflikRozeti, StajDurumRozeti } from '../components/DurumRozeti';
import { HataKutusu } from '../components/HataKutusu';
import { pozitifTamSayiMi } from '../utils/dogrulama';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';

export function OgrenciAkisiSayfasi(): ReactElement {
  const [saglik, setSaglik] = useState<SaglikYaniti | null>(null);
  const [saglikHatasi, setSaglikHatasi] = useState<ApiIstemciHatasi | null>(null);

  // Adım 1: Yetkinlik keşfi
  const [kategoriler, setKategoriler] = useState<KategoriDTO[]>([]);
  const [seciliKategori, setSeciliKategori] = useState<string>('');
  const [aramaMetni, setAramaMetni] = useState<string>('');
  const [yetkinlikler, setYetkinlikler] = useState<YetkinlikDTO[]>([]);
  const [yetkinlikYukleniyor, setYetkinlikYukleniyor] = useState<boolean>(false);
  const [yetkinlikHatasi, setYetkinlikHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [secilenYetkinlik, setSecilenYetkinlik] = useState<YetkinlikDTO | null>(null);

  // Adım 2: Aktif firma inceleme
  const [firmalar, setFirmalar] = useState<FirmaDTO[]>([]);
  const [firmaYukleniyor, setFirmaYukleniyor] = useState<boolean>(false);
  const [firmaHatasi, setFirmaHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [secilenFirma, setSecilenFirma] = useState<FirmaDTO | null>(null);

  // Adım 3: Öğrenci staj takibi
  const [ogrenciIdMetni, setOgrenciIdMetni] = useState<string>('1');
  const [ogrenciIdAlanHatasi, setOgrenciIdAlanHatasi] = useState<string | undefined>(undefined);
  const [stajlar, setStajlar] = useState<StajDTO[]>([]);
  const [stajYukleniyor, setStajYukleniyor] = useState<boolean>(false);
  const [stajHatasi, setStajHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [stajSorgulandiMi, setStajSorgulandiMi] = useState<boolean>(false);

  const baslangicVerileriniYukle = useCallback(async (signal?: AbortSignal) => {
    setSaglikHatasi(null);
    setYetkinlikHatasi(null);
    setFirmaHatasi(null);
    setYetkinlikYukleniyor(true);
    setFirmaYukleniyor(true);

    try {
      const s = await saglikKontrol(signal);
      if (signal?.aborted) return;
      setSaglik(s);
    } catch (hata) {
      if (signal?.aborted) return;
      setSaglik(null);
      setSaglikHatasi(hatayiNormalizeEt(hata));
    }

    try {
      const [katYanit, yetYanit] = await Promise.all([
        kategorileriGetir(signal),
        yetkinlikleriListele({ limit: 8, offset: 0 }, signal),
      ]);
      if (signal?.aborted) return;
      setKategoriler(katYanit);
      setYetkinlikler(yetYanit.veri);
    } catch (hata) {
      if (signal?.aborted) return;
      setYetkinlikHatasi(hatayiNormalizeEt(hata));
    } finally {
      if (!signal?.aborted) {
        setYetkinlikYukleniyor(false);
      }
    }

    try {
      const firmaYanit = await firmalariListele({ limit: 8, offset: 0, aktif: true }, signal);
      if (signal?.aborted) return;
      setFirmalar(firmaYanit.veri);
    } catch (hata) {
      if (signal?.aborted) return;
      setFirmaHatasi(hatayiNormalizeEt(hata));
    } finally {
      if (!signal?.aborted) {
        setFirmaYukleniyor(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void baslangicVerileriniYukle(controller.signal);
    return () => {
      controller.abort();
    };
  }, [baslangicVerileriniYukle]);

  async function yetkinlikAra(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    setYetkinlikYukleniyor(true);
    setYetkinlikHatasi(null);
    try {
      const kategoriId = seciliKategori === '' ? undefined : Number(seciliKategori);
      const temizAra = aramaMetni.trim();
      const sonuc = await yetkinlikleriListele({
        limit: 12,
        offset: 0,
        kategori_id: kategoriId,
        ara: temizAra.length > 0 ? temizAra : undefined,
      });
      setYetkinlikler(sonuc.veri);
    } catch (hata) {
      setYetkinlikHatasi(hatayiNormalizeEt(hata));
    } finally {
      setYetkinlikYukleniyor(false);
    }
  }

  async function firmaDetaySec(firmaId: number): Promise<void> {
    setFirmaHatasi(null);
    try {
      const detay = await firmaGetir(firmaId);
      setSecilenFirma(detay);
    } catch (hata) {
      setFirmaHatasi(hatayiNormalizeEt(hata));
    }
  }

  async function stajlariSorgula(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    setStajHatasi(null);

    const ogrenciId = pozitifTamSayiMi(ogrenciIdMetni);
    if (ogrenciId === null) {
      setOgrenciIdAlanHatasi('Öğrenci ID pozitif bir tam sayı olmalıdır (ör. demo hesap için 1).');
      return;
    }

    setOgrenciIdAlanHatasi(undefined);
    setStajYukleniyor(true);
    try {
      const sonuc = await stajlariListele({ limit: 10, offset: 0, ogrenci_id: ogrenciId });
      setStajlar(sonuc.veri);
      setStajSorgulandiMi(true);
    } catch (hata) {
      setStajHatasi(hatayiNormalizeEt(hata));
    } finally {
      setStajYukleniyor(false);
    }
  }

  const tamamlananAdimSayisi =
    (secilenYetkinlik !== null ? 1 : 0) +
    (secilenFirma !== null ? 1 : 0) +
    (stajSorgulandiMi ? 1 : 0);

  return (
    <div className="sayfa-icerik">
      <section className="kart saglik-karti">
        <div className="kart-baslik-satiri">
          <div>
            <h2>Uçtan Uca Öğrenci Senaryosu</h2>
            <p className="alt-metin">
              Bir öğrencinin sistemdeki temel akışı: yetkinlik sözlüğünü keşfetme, aktif firmaları
              inceleme ve staj durumunu takip etme.
            </p>
          </div>
          <div className="ilerleme-rozet">
            Tamamlanan Adım: <strong>{String(tamamlananAdimSayisi)} / 3</strong>
          </div>
        </div>

        <div className="saglik-satiri">
          {saglik !== null ? (
            <span className="rozet rozet-basari">
              API: {saglik.durum.toUpperCase()} | Veri Tabanı: {saglik.veritabani.toUpperCase()}
            </span>
          ) : saglikHatasi === null ? (
            <span className="rozet rozet-bilgi">API bağlantısı kontrol ediliyor...</span>
          ) : (
            <span className="rozet rozet-hata">API bağlantısı kurulamadı</span>
          )}
          <button
            type="button"
            className="buton buton-ikincil buton-kucuk"
            onClick={() => {
              void baslangicVerileriniYukle();
            }}
          >
            Bağlantıyı Yenile
          </button>
        </div>

        <HataKutusu
          hata={saglikHatasi}
          tekrarDene={() => {
            void baslangicVerileriniYukle();
          }}
        />
      </section>

      <section className="kart">
        <div className="adim-baslik">
          <span className={`adim-no ${secilenYetkinlik !== null ? 'adim-tamam' : ''}`}>1</span>
          <div>
            <h3>Adım 1 — Yetkinlik Sözlüğünü Keşfet</h3>
            <p className="alt-metin">
              Kategori seçin veya anahtar kelimeyle arayın, ardından hedeflediğiniz yetkinliği
              işaretleyin.
            </p>
          </div>
        </div>

        <form
          className="filtre-formu"
          onSubmit={(e) => {
            void yetkinlikAra(e);
          }}
        >
          <div className="form-alani">
            <label htmlFor="akis-kategori">Kategori</label>
            <select
              id="akis-kategori"
              value={seciliKategori}
              onChange={(e) => {
                setSeciliKategori(e.target.value);
              }}
            >
              <option value="">Tüm Kategoriler</option>
              {kategoriler.map((kat) => (
                <option key={kat.kategori_id} value={String(kat.kategori_id)}>
                  {kat.ad}
                </option>
              ))}
            </select>
          </div>

          <div className="form-alani">
            <label htmlFor="akis-ara">Yetkinlik Ara</label>
            <input
              id="akis-ara"
              type="text"
              placeholder="Örn: PostgreSQL, React, İletişim"
              value={aramaMetni}
              onChange={(e) => {
                setAramaMetni(e.target.value);
              }}
            />
          </div>

          <div className="form-buton-alani">
            <button type="submit" className="buton buton-birincil" disabled={yetkinlikYukleniyor}>
              {yetkinlikYukleniyor ? 'Aranıyor...' : 'Yetkinlikleri Filtrele'}
            </button>
          </div>
        </form>

        <HataKutusu
          hata={yetkinlikHatasi}
          kapat={() => {
            setYetkinlikHatasi(null);
          }}
        />

        {yetkinlikler.length === 0 && !yetkinlikYukleniyor ? (
          <p className="bos-durum">Arama ölçütlerine uyan yetkinlik bulunamadı.</p>
        ) : (
          <div className="kart-izgara">
            {yetkinlikler.map((y) => {
              const secili = secilenYetkinlik?.yetkinlik_id === y.yetkinlik_id;
              return (
                <div
                  key={y.yetkinlik_id}
                  className={`mini-kart ${secili ? 'mini-kart-secili' : ''}`}
                >
                  <div className="mini-kart-ust">
                    <strong>{y.ad}</strong>
                    <span className="rozet rozet-bilgi">{y.kategori_ad}</span>
                  </div>
                  <p className="alt-metin">{y.aciklama ?? 'Açıklama eklenmemiş.'}</p>
                  <button
                    type="button"
                    className={`buton buton-kucuk ${secili ? 'buton-birincil' : 'buton-ikincil'}`}
                    onClick={() => {
                      setSecilenYetkinlik(y);
                    }}
                  >
                    {secili ? 'Seçildi' : 'Hedef Yetkinlik Seç'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="kart">
        <div className="adim-baslik">
          <span className={`adim-no ${secilenFirma !== null ? 'adim-tamam' : ''}`}>2</span>
          <div>
            <h3>Adım 2 — Aktif Firmaları İncele</h3>
            <p className="alt-metin">
              Sistemdeki aktif firmalardan birini seçerek profil ve sektör bilgilerini görüntüleyin.
            </p>
          </div>
        </div>

        <HataKutusu
          hata={firmaHatasi}
          kapat={() => {
            setFirmaHatasi(null);
          }}
        />

        {firmaYukleniyor ? (
          <p className="alt-metin">Aktif firmalar yükleniyor...</p>
        ) : firmalar.length === 0 ? (
          <p className="bos-durum">Listelenecek aktif firma bulunamadı.</p>
        ) : (
          <div className="iki-sutun">
            <div className="tablo-sarici">
              <table className="tablo">
                <thead>
                  <tr>
                    <th>Firma</th>
                    <th>Şehir</th>
                    <th>Sektör</th>
                    <th>İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {firmalar.map((f) => (
                    <tr key={f.firma_id}>
                      <td>{f.ad}</td>
                      <td>{f.sehir ?? '—'}</td>
                      <td>{f.sektor_ad ?? 'Atanmamış'}</td>
                      <td>
                        <button
                          type="button"
                          className="buton buton-ikincil buton-kucuk"
                          onClick={() => {
                            void firmaDetaySec(f.firma_id);
                          }}
                        >
                          İncele
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="detay-kutusu">
              <h4>Seçilen Firma Detayı</h4>
              {secilenFirma === null ? (
                <p className="alt-metin">Detayını görmek için soldan bir firma seçin.</p>
              ) : (
                <dl className="detay-listesi">
                  <dt>Firma Adı</dt>
                  <dd>{secilenFirma.ad}</dd>
                  <dt>Durum</dt>
                  <dd>
                    <AktiflikRozeti aktifMi={secilenFirma.aktif_mi} />
                  </dd>
                  <dt>Sektör</dt>
                  <dd>{secilenFirma.sektor_ad ?? 'Belirtilmemiş'}</dd>
                  <dt>Şehir</dt>
                  <dd>{secilenFirma.sehir ?? 'Belirtilmemiş'}</dd>
                  <dt>Web Sitesi</dt>
                  <dd>{secilenFirma.web_sitesi ?? 'Belirtilmemiş'}</dd>
                  <dt>Açıklama</dt>
                  <dd>{secilenFirma.aciklama ?? 'Açıklama bulunmuyor.'}</dd>
                </dl>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="kart">
        <div className="adim-baslik">
          <span className={`adim-no ${stajSorgulandiMi ? 'adim-tamam' : ''}`}>3</span>
          <div>
            <h3>Adım 3 — Öğrenci Staj Durumunu Takip Et</h3>
            <p className="alt-metin">
              Öğrenci ID girerek (ör. demo öğrenci <code>ogrenci001</code> için <code>1</code>) staj
              kayıtlarınızı ve güncel durumlarını kontrol edin.
            </p>
          </div>
        </div>

        <form
          className="filtre-formu"
          onSubmit={(e) => {
            void stajlariSorgula(e);
          }}
        >
          <div className="form-alani">
            <label htmlFor="akis-ogrenci-id">Öğrenci ID</label>
            <input
              id="akis-ogrenci-id"
              type="text"
              inputMode="numeric"
              value={ogrenciIdMetni}
              aria-describedby={
                ogrenciIdAlanHatasi !== undefined ? 'akis-ogrenci-id-hata' : undefined
              }
              onChange={(e) => {
                setOgrenciIdMetni(e.target.value);
                setOgrenciIdAlanHatasi(undefined);
              }}
            />
            <AlanHatasi id="akis-ogrenci-id-hata" mesaj={ogrenciIdAlanHatasi} />
          </div>

          <div className="form-buton-alani">
            <button type="submit" className="buton buton-birincil" disabled={stajYukleniyor}>
              {stajYukleniyor ? 'Sorgulanıyor...' : 'Stajlarımı Getir'}
            </button>
          </div>
        </form>

        <HataKutusu
          hata={stajHatasi}
          kapat={() => {
            setStajHatasi(null);
          }}
        />

        {stajSorgulandiMi && stajlar.length === 0 ? (
          <p className="bos-durum">Bu öğrenci ID için kayıtlı staj bulunamadı.</p>
        ) : stajlar.length > 0 ? (
          <div className="tablo-sarici">
            <table className="tablo">
              <thead>
                <tr>
                  <th>Staj ID</th>
                  <th>Öğrenci</th>
                  <th>Firma / Pozisyon</th>
                  <th>Tarih Aralığı</th>
                  <th>Durum</th>
                </tr>
              </thead>
              <tbody>
                {stajlar.map((s) => (
                  <tr key={s.staj_id}>
                    <td>#{String(s.staj_id)}</td>
                    <td>
                      {s.ogrenci.ad} {s.ogrenci.soyad} ({s.ogrenci.ogrenci_no})
                    </td>
                    <td>
                      {s.firma.ad} — {s.pozisyon.baslik}
                    </td>
                    <td>
                      {s.baslangic_tarihi} / {s.bitis_tarihi ?? 'Devam'}
                    </td>
                    <td>
                      <StajDurumRozeti durum={s.durum} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {tamamlananAdimSayisi === 3 && (
        <section className="kart uyari-basari" role="status">
          <strong>Temel Öğrenci Senaryosu Tamamlandı:</strong>{' '}
          {secilenYetkinlik !== null ? `“${secilenYetkinlik.ad}” yetkinliği seçildi, ` : ''}
          {secilenFirma !== null ? `“${secilenFirma.ad}” firması incelendi ` : ''}
          ve öğrenci staj kayıtları doğrulandı.
        </section>
      )}
    </div>
  );
}
