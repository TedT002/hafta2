import { useEffect, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { AlanHatasi } from '../components/AlanHatasi';
import { FirmaKayitFormu } from '../components/FirmaKayitFormu';
import { OgrenciKayitFormu } from '../components/OgrenciKayitFormu';
import { useOturum } from '../oturum/OturumBaglami';
import { ApiIstemciHatasi, hatayiNormalizeEt } from '../utils/hataMesajlari';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import { girisDogrula } from '../utils/dogrulama';
import type { OturumSonlanmaNedeni } from '../utils/oturum';
import {
  FIRMA_PASIFLESTIRILDI_MESAJI,
  OTURUM_SONA_ERDI_MESAJI,
  girisHataMesaji,
} from '../utils/oturumMesajlari';

type Gorunum = 'giris' | 'firma-kayit' | 'ogrenci-kayit';

/**
 * Oturumsuz kayıt görünümü (POST /firmalar, POST /ogrenciler: HERKESE_ACIK). Başlığa odaklanır:
 * "Hesap oluştur" bağlantısına basan klavye/ekran okuyucu kullanıcısı nerede olduğunu duyar.
 */
function KayitKarti({
  baslik,
  aciklama,
  children,
}: {
  baslik: string;
  aciklama: string;
  children: ReactElement;
}): ReactElement {
  const baslikRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    baslikRef.current?.focus();
  }, []);
  return (
    <main className="giris-kabuk">
      <section className="kart giris-karti giris-karti-genis" aria-labelledby="kayit-baslik">
        <h1 id="kayit-baslik" ref={baslikRef} tabIndex={-1} className="giris-baslik">
          {baslik}
        </h1>
        <p className="alt-metin">{aciklama}</p>
        {children}
      </section>
    </main>
  );
}

/**
 * Giriş ekranı: ortada tek kart. Hata mesajı bilerek GENEL tutulur ("Kullanıcı adı veya şifre
 * hatalı"): hangi alanın yanlış olduğu ya da hesabın pasif olduğu sızdırılmaz (AC-01.2/01.3).
 */
export function GirisSayfasi({
  sonlandi,
  neden,
}: {
  sonlandi: boolean;
  neden?: OturumSonlanmaNedeni;
}): ReactElement {
  const { giris } = useOturum();
  const [kullaniciAdi, setKullaniciAdi] = useState('');
  const [sifre, setSifre] = useState('');
  const [sifreGorunur, setSifreGorunur] = useState(false);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [yerelHatalar, setYerelHatalar] = useState<Record<string, string>>({});
  const [genelHata, setGenelHata] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [gorunum, setGorunum] = useState<Gorunum>('giris');
  // Başarılı kayıttan sonra giriş ekranında gösterilen bilgi (sonlandi bildirimine göre önceliklidir).
  const [kayitBilgisi, setKayitBilgisi] = useState<string | null>(null);
  const bilgiRef = useRef<HTMLDivElement>(null);

  // Kayıttan dönüşte odak bilgi mesajına gider: ekran okuyucu sonucu duyar, klavye akışı kopmaz.
  useEffect(() => {
    if (gorunum === 'giris' && kayitBilgisi !== null) {
      bilgiRef.current?.focus();
    }
  }, [gorunum, kayitBilgisi]);

  function girisEkraninaDon(): void {
    setGorunum('giris');
  }

  const geriDugmesi = (
    <button type="button" className="buton buton-ikincil" onClick={girisEkraninaDon}>
      Giriş ekranına dön
    </button>
  );

  if (gorunum === 'firma-kayit') {
    return (
      <KayitKarti
        baslik="Firma hesabı oluştur"
        aciklama="Kullanıcı hesabı ve firma profili tek işlemde oluşturulur; sektör bilgisi giriş yaptıktan sonra profilden atanır."
      >
        <FirmaKayitFormu
          ekEylem={geriDugmesi}
          onKaydedildi={(firma) => {
            setKayitBilgisi(
              `“${firma.ad}” firma hesabı oluşturuldu. Kullanıcı adınız ve şifrenizle giriş yapabilirsiniz.`,
            );
            setGorunum('giris');
          }}
        />
      </KayitKarti>
    );
  }

  if (gorunum === 'ogrenci-kayit') {
    return (
      <KayitKarti
        baslik="Öğrenci hesabı oluştur"
        aciklama="Hesabınız oluşturulunca size bir koordinatör otomatik atanır."
      >
        <OgrenciKayitFormu
          ekEylem={geriDugmesi}
          onKaydedildi={(ogrenci) => {
            setKayitBilgisi(
              `Öğrenci hesabınız oluşturuldu (koordinatörünüz: ${ogrenci.koordinator.ad} ${ogrenci.koordinator.soyad}). Kullanıcı adınız ve şifrenizle giriş yapabilirsiniz.`,
            );
            setGorunum('giris');
          }}
        />
      </KayitKarti>
    );
  }

  async function gonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (gonderiliyor) return;
    const hatalar = girisDogrula(kullaniciAdi, sifre);
    setYerelHatalar(hatalar);
    setGenelHata(null);
    if (Object.keys(hatalar).length > 0) {
      ilkHataliAlanaOdaklan(formRef.current);
      return;
    }
    setGonderiliyor(true);
    try {
      await giris({ kullanici_adi: kullaniciAdi.trim(), sifre });
      // Başarıda bileşen kapıdan kalkar; durum güncellemesi gerekmez.
    } catch (hata) {
      const h: ApiIstemciHatasi = hatayiNormalizeEt(hata);
      setGenelHata(girisHataMesaji(h.httpDurum, h.message));
      // Şifre alanı temizlenir ve odak oraya gider: yeniden deneme klavyeyle hızlıdır.
      setSifre('');
      setGonderiliyor(false);
      document.getElementById('giris-sifre')?.focus();
    }
  }

  return (
    <main className="giris-kabuk">
      <section className="kart giris-karti" aria-labelledby="giris-baslik">
        <h1 id="giris-baslik" className="giris-baslik">
          Staj ve Sektör Yetkinlik Haritası
        </h1>
        <p className="alt-metin">Devam etmek için hesabınızla giriş yapın.</p>

        {kayitBilgisi !== null && (
          <div ref={bilgiRef} tabIndex={-1} className="uyari-kutusu uyari-basari" role="status">
            {kayitBilgisi}
          </div>
        )}
        {sonlandi && genelHata === null && kayitBilgisi === null && (
          <div className="uyari-kutusu uyari-bilgi" role="status">
            {neden === 'firmaPasiflestirildi'
              ? FIRMA_PASIFLESTIRILDI_MESAJI
              : OTURUM_SONA_ERDI_MESAJI}
          </div>
        )}
        {genelHata !== null && (
          <div className="uyari-kutusu uyari-hata" role="alert">
            {genelHata}
          </div>
        )}

        <form
          ref={formRef}
          className="giris-form"
          method="post"
          noValidate
          onSubmit={(e) => {
            void gonder(e);
          }}
        >
          <div className="form-alani">
            <label htmlFor="giris-kullanici">Kullanıcı adı</label>
            <input
              id="giris-kullanici"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus={kayitBilgisi === null}
              value={kullaniciAdi}
              {...alanOzellikleri('giris-kullanici', yerelHatalar.kullanici_adi)}
              onChange={(e) => {
                setKullaniciAdi(e.target.value);
              }}
            />
            <AlanHatasi id="giris-kullanici-hata" mesaj={yerelHatalar.kullanici_adi} />
          </div>

          <div className="form-alani">
            <label htmlFor="giris-sifre">Şifre</label>
            <div className="sifre-satiri">
              <input
                id="giris-sifre"
                type={sifreGorunur ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={sifre}
                {...alanOzellikleri('giris-sifre', yerelHatalar.sifre)}
                onChange={(e) => {
                  setSifre(e.target.value);
                }}
              />
              <button
                type="button"
                className="buton buton-ikincil buton-kucuk"
                aria-pressed={sifreGorunur}
                aria-controls="giris-sifre"
                onClick={() => {
                  setSifreGorunur((g) => !g);
                }}
              >
                {sifreGorunur ? 'Gizle' : 'Göster'}
              </button>
            </div>
            <AlanHatasi id="giris-sifre-hata" mesaj={yerelHatalar.sifre} />
          </div>

          <button type="submit" className="buton buton-birincil" disabled={gonderiliyor}>
            {gonderiliyor ? 'Giriş yapılıyor…' : 'Giriş yap'}
          </button>
        </form>

        <div className="giris-alt-baglantilar">
          <span className="alt-metin">Hesabınız yok mu?</span>
          <button
            type="button"
            className="buton-baglanti"
            onClick={() => {
              setKayitBilgisi(null);
              setGorunum('firma-kayit');
            }}
          >
            Firma hesabı oluştur
          </button>
          <button
            type="button"
            className="buton-baglanti"
            onClick={() => {
              setKayitBilgisi(null);
              setGorunum('ogrenci-kayit');
            }}
          >
            Öğrenci hesabı oluştur
          </button>
        </div>
      </section>
    </main>
  );
}
