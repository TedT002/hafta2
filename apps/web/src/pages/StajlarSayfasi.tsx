import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type SyntheticEvent,
} from 'react';
import { stajGuncelle, stajOlustur, stajlariListele } from '../api/client';
import type { AlanHatalari, SayfaBilgisi, StajDTO, StajDurum } from '../api/types';
import { AlanHatasi } from '../components/AlanHatasi';
import { BasariBildirimi } from '../components/BasariBildirimi';
import { BilgiMesaji } from '../components/BilgiMesaji';
import { StajDurumRozeti } from '../components/DurumRozeti';
import { HataKutusu } from '../components/HataKutusu';
import { Sayfalama } from '../components/Sayfalama';
import {
  gecerliSonrakiDurumlar,
  pozitifTamSayiMi,
  stajGuncelleDogrula,
  stajOlusturDogrula,
} from '../utils/dogrulama';
import { degisiklikVarMi, stajFarki } from '../utils/degisiklik';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import {
  alanaBagliHatalar,
  hatayiNormalizeEt,
  type ApiIstemciHatasi,
} from '../utils/hataMesajlari';
import { useAktifOturum } from '../oturum/OturumBaglami';
import { rolYetenekleri, sabitKimlikler } from '../utils/rolYetenekleri';
import { asiriOffsetDuzelt } from '../utils/sayfalama';

const SAYFA_BOYUTU = 10;

const DURUM_SECENEKLERI: readonly { deger: StajDurum; etiket: string }[] = [
  { deger: 'planlandi', etiket: 'Planlandı' },
  { deger: 'devam_ediyor', etiket: 'Devam Ediyor' },
  { deger: 'tamamlandi', etiket: 'Tamamlandı' },
  { deger: 'iptal', etiket: 'İptal' },
];

interface UygulananFiltre {
  durum: string;
  firmaId: string;
  ogrenciId: string;
}

const BOS_FILTRE: UygulananFiltre = { durum: '', firmaId: '', ogrenciId: '' };

export function StajlarSayfasi(): ReactElement {
  const oturum = useAktifOturum();
  const yetenekler = rolYetenekleri(oturum?.rol ?? null);
  // Rol kimliği sabitler: öğrenci yalnızca kendi stajlarını, firma yalnızca kendi pozisyonlarındaki
  // stajları görür. Kimlik alanı gizlenir; istek yine de oturumdaki kimlikle süzülür (zorlama
  // kapalıyken de doğru liste, açıkken kapsamla aynı kesişim).
  const { ogrenciId: sabitOgrenciId, firmaId: sabitFirmaId } = sabitKimlikler(oturum);
  const yazabilir = yetenekler.stajYazabilir;
  const [stajlar, setStajlar] = useState<StajDTO[]>([]);
  const [sayfalama, setSayfalama] = useState<SayfaBilgisi>({
    limit: SAYFA_BOYUTU,
    offset: 0,
    toplam: 0,
  });
  const [yukleniyor, setYukleniyor] = useState<boolean>(false);
  // Hata kaynağına göre ayrı durumlar: yalnızca liste hatasında "Tekrar Dene" anlamlıdır.
  const [listeHatasi, setListeHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [guncelleHatasi, setGuncelleHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [yeniHatasi, setYeniHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [guncelleBilgi, setGuncelleBilgi] = useState<string | null>(null);
  const [basari, setBasari] = useState<string | null>(null);

  // Filtreler
  const [filtreDurum, setFiltreDurum] = useState<string>('');
  const [filtreFirmaId, setFiltreFirmaId] = useState<string>('');
  const [filtreOgrenciId, setFiltreOgrenciId] = useState<string>('');
  // UYGULANAN filtre: formdaki taslak değerlerden ayrı tutulur ve yalnızca "Filtrele" / "Temizle"
  // ile güncellenir. Sayfalama, yenileme ve "Tekrar Dene" bunu kullanır; aksi hâlde "Filtrele"ye
  // basılmamış taslak seçim, başka bir filtrenin 2. sayfasını getirirdi.
  const [uygulananFiltre, setUygulananFiltre] = useState<UygulananFiltre>(BOS_FILTRE);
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

  // Eski yanıt yarışı: yeni liste isteği öncekini iptal eder; iptal edilen yanıt state'e yazılmaz.
  const listeIstegi = useRef<AbortController | null>(null);

  const listeyiGetir = useCallback(
    async function getir(
      offset: number,
      durumStr: string,
      firmaStr: string,
      ogrenciStr: string,
    ): Promise<void> {
      // Geçersiz filtre girişinde de önceki istek iptal edilir; aksi hâlde eski yanıt gelip listeyi ezerdi.
      listeIstegi.current?.abort();
      const denetleyici = new AbortController();
      listeIstegi.current = denetleyici;
      const { signal } = denetleyici;

      setListeHatasi(null);
      const firmaId =
        sabitFirmaId ?? (firmaStr.trim() === '' ? undefined : pozitifTamSayiMi(firmaStr));
      const ogrenciId =
        sabitOgrenciId ?? (ogrenciStr.trim() === '' ? undefined : pozitifTamSayiMi(ogrenciStr));
      if (firmaId === null || ogrenciId === null) {
        setFiltreAlanHatasi('Firma ID ve Öğrenci ID alanları pozitif tam sayı olmalıdır.');
        setYukleniyor(false);
        return;
      }
      setFiltreAlanHatasi(undefined);

      setYukleniyor(true);
      try {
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
        if (signal.aborted) return;
        const duzeltilmis = asiriOffsetDuzelt(sonuc.sayfalama, sonuc.veri.length);
        if (duzeltilmis !== null) {
          await getir(duzeltilmis, durumStr, firmaStr, ogrenciStr);
          return;
        }
        setStajlar(sonuc.veri);
        setSayfalama(sonuc.sayfalama);
      } catch (err) {
        if (signal.aborted) return;
        setListeHatasi(hatayiNormalizeEt(err));
      } finally {
        if (!signal.aborted) {
          setYukleniyor(false);
        }
      }
    },
    [sabitFirmaId, sabitOgrenciId],
  );

  useEffect(() => {
    void listeyiGetir(0, '', '', '');
    return () => {
      listeIstegi.current?.abort();
    };
  }, [listeyiGetir]);

  function duzenlemeyeAl(s: StajDTO): void {
    setDuzenlenenStaj(s);
    setGuncelleBaslangic(s.baslangic_tarihi);
    setGuncelleBitis(s.bitis_tarihi ?? '');
    setGuncelleDurum(s.durum);
    setGuncelleHatalari({});
    setGuncelleHatasi(null);
    setGuncelleBilgi(null);
    setBasari(null);
  }

  async function stajOlusturGonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    const form = olay.currentTarget;
    setBasari(null);
    setYeniHatasi(null);

    const yerelHatalar = stajOlusturDogrula({
      basvuru_id: yeniBasvuruId,
      baslangic_tarihi: yeniBaslangic,
      bitis_tarihi: yeniBitis,
      karar_aciklama: yeniKararAciklama,
    });
    if (Object.keys(yerelHatalar).length > 0) {
      setYeniHatalari(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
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
      await listeyiGetir(
        0,
        uygulananFiltre.durum,
        uygulananFiltre.firmaId,
        uygulananFiltre.ogrenciId,
      );
    } catch (err) {
      const apiHata = hatayiNormalizeEt(err);
      setYeniHatasi(apiHata);
      const alanlar = alanaBagliHatalar(apiHata.alanlar);
      if (Object.keys(alanlar).length > 0) {
        setYeniHatalari(alanlar);
        ilkHataliAlanaOdaklan(form);
      }
    } finally {
      setOlusturuluyor(false);
    }
  }

  async function stajGuncelleGonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (duzenlenenStaj === null) return;
    const form = olay.currentTarget;

    setBasari(null);
    setGuncelleHatasi(null);
    setGuncelleBilgi(null);
    const formDegerleri = {
      baslangic_tarihi: guncelleBaslangic,
      bitis_tarihi: guncelleBitis,
      durum: guncelleDurum,
    };
    const yerelHatalar = stajGuncelleDogrula(duzenlenenStaj.durum, formDegerleri);
    if (Object.keys(yerelHatalar).length > 0) {
      setGuncelleHatalari(yerelHatalar);
      ilkHataliAlanaOdaklan(form);
      return;
    }

    // Yalnızca değişen alanlar gönderilir; fark yoksa istek atılmaz.
    const fark = stajFarki(duzenlenenStaj, formDegerleri);
    if (!degisiklikVarMi(fark)) {
      setGuncelleHatalari({});
      setGuncelleBilgi('Değişiklik yok.');
      return;
    }

    setGuncelleniyor(true);
    setGuncelleHatalari({});
    try {
      const guncellenen = await stajGuncelle(duzenlenenStaj.staj_id, fark);
      setBasari(`Staj #${String(guncellenen.staj_id)} güncellendi.`);
      setDuzenlenenStaj(guncellenen);
      // Durum geçişi sonrası seçenekler ve başlangıç değeri yeni kayda göre kurulur.
      setGuncelleBaslangic(guncellenen.baslangic_tarihi);
      setGuncelleBitis(guncellenen.bitis_tarihi ?? '');
      setGuncelleDurum(guncellenen.durum);
      await listeyiGetir(
        sayfalama.offset,
        uygulananFiltre.durum,
        uygulananFiltre.firmaId,
        uygulananFiltre.ogrenciId,
      );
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

  // Hangi filtre alanının geçersiz olduğu: aria-invalid yalnızca ilgili girdiye yazılır.
  const firmaGecersiz =
    filtreAlanHatasi !== undefined &&
    filtreFirmaId.trim() !== '' &&
    pozitifTamSayiMi(filtreFirmaId) === null;
  const ogrenciGecersiz =
    filtreAlanHatasi !== undefined &&
    filtreOgrenciId.trim() !== '' &&
    pozitifTamSayiMi(filtreOgrenciId) === null;

  const izinliDurumlar: readonly StajDurum[] =
    duzenlenenStaj !== null
      ? [duzenlenenStaj.durum, ...gecerliSonrakiDurumlar(duzenlenenStaj.durum)]
      : [];

  return (
    <div className="sayfa-icerik">
      <section className="kart">
        <h2>Staj Kayıtları</h2>
        <p className="alt-metin">
          {yazabilir
            ? 'Staj kayıtlarını durum, firma veya öğrenciye göre filtreleyin. Kurumsal kural (FR-22) gereği staj kayıtları silinmez; iptal veya tamamlandı durumuna geçirilir.'
            : 'Staj kayıtlarını durumuna göre filtreleyin. Staj kayıtları silinmez; iptal veya tamamlandı durumuna geçirilir.'}
        </p>

        <BasariBildirimi
          mesaj={basari}
          kapat={() => {
            setBasari(null);
          }}
        />
        <HataKutusu
          hata={listeHatasi}
          kapat={() => {
            setListeHatasi(null);
          }}
          tekrarDene={() => {
            void listeyiGetir(
              sayfalama.offset,
              uygulananFiltre.durum,
              uygulananFiltre.firmaId,
              uygulananFiltre.ogrenciId,
            );
          }}
        />

        <form
          className="filtre-formu"
          onSubmit={(e) => {
            e.preventDefault();
            // Taslak değerler yalnızca burada "uygulanan" olur.
            setUygulananFiltre({
              durum: filtreDurum,
              firmaId: filtreFirmaId,
              ogrenciId: filtreOgrenciId,
            });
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

          {sabitFirmaId === undefined && (
            <div className="form-alani">
              <label htmlFor="staj-filtre-firma">Firma ID</label>
              <input
                id="staj-filtre-firma"
                type="text"
                inputMode="numeric"
                placeholder="Örn: 1"
                value={filtreFirmaId}
                {...alanOzellikleri('staj-filtre', firmaGecersiz ? filtreAlanHatasi : undefined)}
                onChange={(e) => {
                  setFiltreFirmaId(e.target.value);
                }}
              />
            </div>
          )}
          {sabitOgrenciId === undefined && (
            <div className="form-alani">
              <label htmlFor="staj-filtre-ogrenci">Öğrenci ID</label>
              <input
                id="staj-filtre-ogrenci"
                type="text"
                inputMode="numeric"
                placeholder="Örn: 1"
                value={filtreOgrenciId}
                {...alanOzellikleri('staj-filtre', ogrenciGecersiz ? filtreAlanHatasi : undefined)}
                onChange={(e) => {
                  setFiltreOgrenciId(e.target.value);
                }}
              />
            </div>
          )}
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
                setUygulananFiltre(BOS_FILTRE);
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
                {yazabilir && <th>İşlem</th>}
              </tr>
            </thead>
            <tbody>
              {stajlar.length === 0 ? (
                <tr>
                  <td colSpan={yazabilir ? 7 : 6} className="bos-hucre">
                    {yukleniyor ? 'Yükleniyor...' : 'Kayıt bulunamadı.'}
                  </td>
                </tr>
              ) : (
                stajlar.map((s) => (
                  <tr key={s.staj_id}>
                    <td>#{String(s.staj_id)}</td>
                    <td>
                      {s.ogrenci.ad} {s.ogrenci.soyad} ({s.ogrenci.ogrenci_no})
                      {/* Öğrenci kimliği gösterilir: "Öğrenci ID" filtresi bu değerle çalışır, staj kimliğiyle karışmasın. */}
                      <span className="alt-metin"> · Öğrenci #{String(s.ogrenci.ogrenci_id)}</span>
                    </td>
                    <td>
                      {s.firma.ad} — {s.pozisyon.baslik}
                    </td>
                    <td>{s.baslangic_tarihi}</td>
                    <td>{s.bitis_tarihi ?? '—'}</td>
                    <td>
                      <StajDurumRozeti durum={s.durum} />
                    </td>
                    {yazabilir && (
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
            void listeyiGetir(
              yeniOffset,
              uygulananFiltre.durum,
              uygulananFiltre.firmaId,
              uygulananFiltre.ogrenciId,
            );
          }}
        />
      </section>

      {yazabilir && duzenlenenStaj !== null && (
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
              void stajGuncelleGonder(e);
            }}
          >
            <div className="form-alani">
              <label htmlFor="sg-baslangic">Başlangıç Tarihi *</label>
              <input
                id="sg-baslangic"
                type="date"
                required
                value={guncelleBaslangic}
                {...alanOzellikleri('sg-baslangic', guncelleHatalari.baslangic_tarihi)}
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
                {...alanOzellikleri('sg-bitis', guncelleHatalari.bitis_tarihi)}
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
                {...alanOzellikleri('sg-durum', guncelleHatalari.durum)}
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

      {yazabilir && (
        <section className="kart">
          <h3>Başvuru Kabulü ile Staj Oluştur</h3>
          <p className="alt-metin">
            Beklemedeki bir başvuruyu kabul ederek aynı işlemde yeni staj kaydı oluşturur.
          </p>

          <HataKutusu
            hata={yeniHatasi}
            kapat={() => {
              setYeniHatasi(null);
            }}
          />

          <form
            className="form-izgara"
            noValidate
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
                required
                placeholder="Örn: 1"
                value={yeniBasvuruId}
                {...alanOzellikleri('so-basvuru', yeniHatalari.basvuru_id)}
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
                required
                value={yeniBaslangic}
                {...alanOzellikleri('so-baslangic', yeniHatalari.baslangic_tarihi)}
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
                {...alanOzellikleri('so-bitis', yeniHatalari.bitis_tarihi)}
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
                {...alanOzellikleri('so-aciklama', yeniHatalari.karar_aciklama)}
                onChange={(e) => {
                  setYeniKararAciklama(e.target.value);
                }}
              />
              <AlanHatasi id="so-aciklama-hata" mesaj={yeniHatalari.karar_aciklama} />
            </div>

            <div className="form-tam-genislik">
              <button type="submit" className="buton buton-birincil" disabled={olusturuluyor}>
                {olusturuluyor ? 'Oluşturuluyor...' : 'Başvuruyu Kabul Et ve Staj Oluştur'}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
