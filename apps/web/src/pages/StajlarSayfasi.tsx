import { useCallback, useEffect, useState, type ReactElement, type SyntheticEvent } from 'react';
import { stajGuncelle, stajOlustur, stajlariListele } from '../api/client';
import type { AlanHatalari, SayfaBilgisi, StajDTO, StajDurum } from '../api/types';
import { AlanHatasi } from '../components/AlanHatasi';
import { BasariBildirimi } from '../components/BasariBildirimi';
import { StajDurumRozeti } from '../components/DurumRozeti';
import { HataKutusu } from '../components/HataKutusu';
import { Sayfalama } from '../components/Sayfalama';
import {
  gecerliSonrakiDurumlar,
  pozitifTamSayiMi,
  stajGuncelleDogrula,
  stajOlusturDogrula,
} from '../utils/dogrulama';
import { hatayiNormalizeEt, type ApiIstemciHatasi } from '../utils/hataMesajlari';

const SAYFA_BOYUTU = 10;

const DURUM_SECENEKLERI: readonly { deger: StajDurum; etiket: string }[] = [
  { deger: 'planlandi', etiket: 'Planlandı' },
  { deger: 'devam_ediyor', etiket: 'Devam Ediyor' },
  { deger: 'tamamlandi', etiket: 'Tamamlandı' },
  { deger: 'iptal', etiket: 'İptal' },
];

export function StajlarSayfasi(): ReactElement {
  const [stajlar, setStajlar] = useState<StajDTO[]>([]);
  const [sayfalama, setSayfalama] = useState<SayfaBilgisi>({
    limit: SAYFA_BOYUTU,
    offset: 0,
    toplam: 0,
  });
  const [yukleniyor, setYukleniyor] = useState<boolean>(false);
  const [hata, setHata] = useState<ApiIstemciHatasi | null>(null);
  const [basari, setBasari] = useState<string | null>(null);

  // Filtreler
  const [filtreDurum, setFiltreDurum] = useState<string>('');
  const [filtreFirmaId, setFiltreFirmaId] = useState<string>('');
  const [filtreOgrenciId, setFiltreOgrenciId] = useState<string>('');
  const [filtreAlanHatasi, setFiltreAlanHatasi] = useState<string | undefined>(undefined);

  // Güncelleme formu
  const [duzenlenenStaj, setDuzenlenenStaj] = useState<StajDTO | null>(null);
  const [guncelleBaslangic, setGuncelleBaslangic] = useState<string>('');
  const [guncelleBitis, setGuncelleBitis] = useState<string>('');
  const [guncelleDurum, setGuncelleDurum] = useState<StajDurum>('planlandi');
  const [guncelleHatalari, setGuncelleHatalari] = useState<AlanHatalari>({});
  const [guncelleniyor, setGuncelleniyor] = useState<boolean>(false);

  // Yeni staj (başvuru kabulü) formu
  const [yeniBasvuruId, setYeniBasvuruId] = useState<string>('');
  const [yeniBaslangic, setYeniBaslangic] = useState<string>('');
  const [yeniBitis, setYeniBitis] = useState<string>('');
  const [yeniKararAciklama, setYeniKararAciklama] = useState<string>('');
  const [yeniHatalari, setYeniHatalari] = useState<AlanHatalari>({});
  const [olusturuluyor, setOlusturuluyor] = useState<boolean>(false);

  const listeyiGetir = useCallback(
    async (
      offset: number,
      durumStr: string,
      firmaStr: string,
      ogrenciStr: string,
      signal?: AbortSignal,
    ) => {
      setYukleniyor(true);
      setHata(null);
      try {
        const firmaId = firmaStr.trim() === '' ? undefined : pozitifTamSayiMi(firmaStr);
        const ogrenciId = ogrenciStr.trim() === '' ? undefined : pozitifTamSayiMi(ogrenciStr);

        if (firmaId === null || ogrenciId === null) {
          setFiltreAlanHatasi('Firma ID ve Öğrenci ID alanları pozitif tam sayı olmalıdır.');
          setYukleniyor(false);
          return;
        }
        setFiltreAlanHatasi(undefined);

        const sonuc = await stajlariListele(
          {
            limit: SAYFA_BOYUTU,
            offset,
            durum: durumStr === '' ? undefined : (durumStr as StajDurum),
            firma_id: firmaId,
            ogrenci_id: ogrenciId,
          },
          signal,
        );
        if (signal?.aborted) return;
        setStajlar(sonuc.veri);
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
    void listeyiGetir(0, '', '', '', controller.signal);
    return () => {
      controller.abort();
    };
  }, [listeyiGetir]);

  function duzenlemeyeAl(s: StajDTO): void {
    setDuzenlenenStaj(s);
    setGuncelleBaslangic(s.baslangic_tarihi);
    setGuncelleBitis(s.bitis_tarihi ?? '');
    setGuncelleDurum(s.durum);
    setGuncelleHatalari({});
    setBasari(null);
    setHata(null);
  }

  async function stajOlusturGonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    setBasari(null);
    setHata(null);

    const yerelHatalar = stajOlusturDogrula({
      basvuru_id: yeniBasvuruId,
      baslangic_tarihi: yeniBaslangic,
      bitis_tarihi: yeniBitis,
      karar_aciklama: yeniKararAciklama,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setYeniHatalari(yerelHatalar);
      return;
    }

    setOlusturuluyor(true);
    setYeniHatalari({});
    try {
      const olusturulan = await stajOlustur({
        basvuru_id: Number(yeniBasvuruId),
        baslangic_tarihi: yeniBaslangic,
        bitis_tarihi: yeniBitis.trim() !== '' ? yeniBitis.trim() : null,
        karar_aciklama: yeniKararAciklama.trim() !== '' ? yeniKararAciklama.trim() : null,
      });
      setBasari(
        `Staj #${String(olusturulan.staj_id)} (${olusturulan.ogrenci.ad} ${olusturulan.ogrenci.soyad}) oluşturuldu.`,
      );
      setYeniBasvuruId('');
      setYeniBaslangic('');
      setYeniBitis('');
      setYeniKararAciklama('');
      await listeyiGetir(0, filtreDurum, filtreFirmaId, filtreOgrenciId);
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setHata(apiHata);
      if (Object.keys(apiHata.alanlar).length > 0) {
        setYeniHatalari(apiHata.alanlar);
      }
    } finally {
      setOlusturuluyor(false);
    }
  }

  async function stajGuncelleGonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (duzenlenenStaj === null) return;

    setBasari(null);
    setHata(null);
    const yerelHatalar = stajGuncelleDogrula(duzenlenenStaj.durum, {
      baslangic_tarihi: guncelleBaslangic,
      bitis_tarihi: guncelleBitis,
      durum: guncelleDurum,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setGuncelleHatalari(yerelHatalar);
      return;
    }

    setGuncelleniyor(true);
    setGuncelleHatalari({});
    try {
      const guncellenen = await stajGuncelle(duzenlenenStaj.staj_id, {
        baslangic_tarihi: guncelleBaslangic,
        bitis_tarihi: guncelleBitis.trim() !== '' ? guncelleBitis.trim() : null,
        durum: guncelleDurum,
      });
      setBasari(`Staj #${String(guncellenen.staj_id)} güncellendi.`);
      setDuzenlenenStaj(guncellenen);
      await listeyiGetir(sayfalama.offset, filtreDurum, filtreFirmaId, filtreOgrenciId);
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

  const izinliDurumlar: readonly StajDurum[] =
    duzenlenenStaj !== null
      ? [duzenlenenStaj.durum, ...gecerliSonrakiDurumlar(duzenlenenStaj.durum)]
      : [];

  return (
    <div className="sayfa-icerik">
      <section className="kart">
        <h2>Staj Kayıtları</h2>
        <p className="alt-metin">
          Staj kayıtlarını durum, firma veya öğrenciye göre filtreleyin. Kurumsal kural (FR-22)
          gereği staj kayıtları silinmez; iptal veya tamamlandı durumuna geçirilir.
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
            void listeyiGetir(sayfalama.offset, filtreDurum, filtreFirmaId, filtreOgrenciId);
          }}
        />

        <form
          className="filtre-formu"
          onSubmit={(e) => {
            e.preventDefault();
            void listeyiGetir(0, filtreDurum, filtreFirmaId, filtreOgrenciId);
          }}
        >
          <div className="form-alani">
            <label htmlFor="staj-filtre-durum">Durum</label>
            <select
              id="staj-filtre-durum"
              value={filtreDurum}
              onChange={(e) => {
                setFiltreDurum(e.target.value);
              }}
            >
              <option value="">Tümü</option>
              {DURUM_SECENEKLERI.map((d) => (
                <option key={d.deger} value={d.deger}>
                  {d.etiket}
                </option>
              ))}
            </select>
          </div>

          <div className="form-alani">
            <label htmlFor="staj-filtre-firma">Firma ID</label>
            <input
              id="staj-filtre-firma"
              type="text"
              inputMode="numeric"
              placeholder="Örn: 1"
              value={filtreFirmaId}
              onChange={(e) => {
                setFiltreFirmaId(e.target.value);
              }}
            />
          </div>

          <div className="form-alani">
            <label htmlFor="staj-filtre-ogrenci">Öğrenci ID</label>
            <input
              id="staj-filtre-ogrenci"
              type="text"
              inputMode="numeric"
              placeholder="Örn: 1"
              value={filtreOgrenciId}
              onChange={(e) => {
                setFiltreOgrenciId(e.target.value);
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
                setFiltreDurum('');
                setFiltreFirmaId('');
                setFiltreOgrenciId('');
                setFiltreAlanHatasi(undefined);
                void listeyiGetir(0, '', '', '');
              }}
            >
              Temizle
            </button>
          </div>
        </form>
        <AlanHatasi id="staj-filtre-hata" mesaj={filtreAlanHatasi} />

        <div className="tablo-sarici">
          <table className="tablo">
            <thead>
              <tr>
                <th>ID</th>
                <th>Öğrenci</th>
                <th>Firma / Pozisyon</th>
                <th>Başlangıç</th>
                <th>Bitiş</th>
                <th>Durum</th>
                <th>İşlem</th>
              </tr>
            </thead>
            <tbody>
              {stajlar.length === 0 ? (
                <tr>
                  <td colSpan={7} className="bos-hucre">
                    {yukleniyor ? 'Yükleniyor...' : 'Kayıt bulunamadı.'}
                  </td>
                </tr>
              ) : (
                stajlar.map((s) => (
                  <tr key={s.staj_id}>
                    <td>#{String(s.staj_id)}</td>
                    <td>
                      {s.ogrenci.ad} {s.ogrenci.soyad} ({s.ogrenci.ogrenci_no})
                    </td>
                    <td>
                      {s.firma.ad} — {s.pozisyon.baslik}
                    </td>
                    <td>{s.baslangic_tarihi}</td>
                    <td>{s.bitis_tarihi ?? '—'}</td>
                    <td>
                      <StajDurumRozeti durum={s.durum} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="buton buton-ikincil buton-kucuk"
                        onClick={() => {
                          duzenlemeyeAl(s);
                        }}
                      >
                        Güncelle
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
            void listeyiGetir(yeniOffset, filtreDurum, filtreFirmaId, filtreOgrenciId);
          }}
        />
      </section>

      {duzenlenenStaj !== null && (
        <section className="kart">
          <div className="kart-baslik-satiri">
            <h3>
              Staj Güncelle (#{String(duzenlenenStaj.staj_id)} — {duzenlenenStaj.ogrenci.ad}{' '}
              {duzenlenenStaj.ogrenci.soyad})
            </h3>
            <button
              type="button"
              className="buton buton-ikincil buton-kucuk"
              onClick={() => {
                setDuzenlenenStaj(null);
              }}
            >
              Kapat
            </button>
          </div>

          <form
            className="form-izgara"
            onSubmit={(e) => {
              void stajGuncelleGonder(e);
            }}
          >
            <div className="form-alani">
              <label htmlFor="sg-baslangic">Başlangıç Tarihi *</label>
              <input
                id="sg-baslangic"
                type="date"
                value={guncelleBaslangic}
                aria-describedby={
                  guncelleHatalari.baslangic_tarihi !== undefined ? 'sg-baslangic-hata' : undefined
                }
                onChange={(e) => {
                  setGuncelleBaslangic(e.target.value);
                }}
              />
              <AlanHatasi id="sg-baslangic-hata" mesaj={guncelleHatalari.baslangic_tarihi} />
            </div>

            <div className="form-alani">
              <label htmlFor="sg-bitis">Bitiş Tarihi</label>
              <input
                id="sg-bitis"
                type="date"
                value={guncelleBitis}
                aria-describedby={
                  guncelleHatalari.bitis_tarihi !== undefined ? 'sg-bitis-hata' : undefined
                }
                onChange={(e) => {
                  setGuncelleBitis(e.target.value);
                }}
              />
              <AlanHatasi id="sg-bitis-hata" mesaj={guncelleHatalari.bitis_tarihi} />
            </div>

            <div className="form-alani">
              <label htmlFor="sg-durum">Durum</label>
              <select
                id="sg-durum"
                value={guncelleDurum}
                aria-describedby={
                  guncelleHatalari.durum !== undefined ? 'sg-durum-hata' : undefined
                }
                onChange={(e) => {
                  setGuncelleDurum(e.target.value as StajDurum);
                }}
              >
                {DURUM_SECENEKLERI.filter((d) => izinliDurumlar.includes(d.deger)).map((d) => (
                  <option key={d.deger} value={d.deger}>
                    {d.etiket}
                  </option>
                ))}
              </select>
              <AlanHatasi id="sg-durum-hata" mesaj={guncelleHatalari.durum} />
            </div>

            <div className="form-tam-genislik">
              <button type="submit" className="buton buton-birincil" disabled={guncelleniyor}>
                {guncelleniyor ? 'Güncelleniyor...' : 'Stajı Güncelle'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="kart">
        <h3>Başvuru Kabulü ile Staj Oluştur</h3>
        <p className="alt-metin">
          Beklemedeki bir başvuruyu kabul ederek aynı işlemde yeni staj kaydı oluşturur.
        </p>

        <form
          className="form-izgara"
          onSubmit={(e) => {
            void stajOlusturGonder(e);
          }}
        >
          <div className="form-alani">
            <label htmlFor="so-basvuru">Başvuru ID *</label>
            <input
              id="so-basvuru"
              type="text"
              inputMode="numeric"
              placeholder="Örn: 1"
              value={yeniBasvuruId}
              aria-describedby={
                yeniHatalari.basvuru_id !== undefined ? 'so-basvuru-hata' : undefined
              }
              onChange={(e) => {
                setYeniBasvuruId(e.target.value);
              }}
            />
            <AlanHatasi id="so-basvuru-hata" mesaj={yeniHatalari.basvuru_id} />
          </div>

          <div className="form-alani">
            <label htmlFor="so-baslangic">Başlangıç Tarihi *</label>
            <input
              id="so-baslangic"
              type="date"
              value={yeniBaslangic}
              aria-describedby={
                yeniHatalari.baslangic_tarihi !== undefined ? 'so-baslangic-hata' : undefined
              }
              onChange={(e) => {
                setYeniBaslangic(e.target.value);
              }}
            />
            <AlanHatasi id="so-baslangic-hata" mesaj={yeniHatalari.baslangic_tarihi} />
          </div>

          <div className="form-alani">
            <label htmlFor="so-bitis">Bitiş Tarihi</label>
            <input
              id="so-bitis"
              type="date"
              value={yeniBitis}
              aria-describedby={
                yeniHatalari.bitis_tarihi !== undefined ? 'so-bitis-hata' : undefined
              }
              onChange={(e) => {
                setYeniBitis(e.target.value);
              }}
            />
            <AlanHatasi id="so-bitis-hata" mesaj={yeniHatalari.bitis_tarihi} />
          </div>

          <div className="form-alani form-tam-genislik">
            <label htmlFor="so-aciklama">Karar Açıklaması</label>
            <textarea
              id="so-aciklama"
              rows={2}
              value={yeniKararAciklama}
              onChange={(e) => {
                setYeniKararAciklama(e.target.value);
              }}
            />
          </div>

          <div className="form-tam-genislik">
            <button type="submit" className="buton buton-birincil" disabled={olusturuluyor}>
              {olusturuluyor ? 'Oluşturuluyor...' : 'Başvuruyu Kabul Et ve Staj Oluştur'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
