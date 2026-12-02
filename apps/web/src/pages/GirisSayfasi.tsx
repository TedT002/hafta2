import { useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { AlanHatasi } from '../components/AlanHatasi';
import { useOturum } from '../oturum/OturumBaglami';
import { ApiIstemciHatasi, hatayiNormalizeEt } from '../utils/hataMesajlari';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import { girisDogrula } from '../utils/dogrulama';
import { girisHataMesaji } from '../utils/oturumMesajlari';

/**
 * Giriş ekranı: ortada tek kart. Hata mesajı bilerek GENEL tutulur ("Kullanıcı adı veya şifre
 * hatalı"): hangi alanın yanlış olduğu ya da hesabın pasif olduğu sızdırılmaz (AC-01.2/01.3).
 */
export function GirisSayfasi({ sonlandi }: { sonlandi: boolean }): ReactElement {
  const { giris } = useOturum();
  const [kullaniciAdi, setKullaniciAdi] = useState('');
  const [sifre, setSifre] = useState('');
  const [sifreGorunur, setSifreGorunur] = useState(false);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [yerelHatalar, setYerelHatalar] = useState<Record<string, string>>({});
  const [genelHata, setGenelHata] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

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

        {sonlandi && genelHata === null && (
          <div className="uyari-kutusu uyari-bilgi" role="status">
            Oturumunuz sona erdi. Lütfen yeniden giriş yapın.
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
              autoFocus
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
      </section>
    </main>
  );
}
