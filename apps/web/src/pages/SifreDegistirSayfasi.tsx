import { useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { AlanHatasi } from '../components/AlanHatasi';
import { BasariBildirimi } from '../components/BasariBildirimi';
import { HataKutusu } from '../components/HataKutusu';
import { useOturum } from '../oturum/OturumBaglami';
import { sifreDegistirDogrula } from '../utils/dogrulama';
import { alanOzellikleri, ilkHataliAlanaOdaklan } from '../utils/erisilebilirlik';
import {
  alanaBagliHatalar,
  hatayiNormalizeEt,
  type ApiIstemciHatasi,
} from '../utils/hataMesajlari';

/**
 * Şifre değiştirme. `zorunlu` true iken (İK-32) başka hiçbir ekrana geçiş yoktur; yalnızca
 * "Çıkış" üst çubukta kalır. Gönderim başarılı olunca sunucu yeni oturum açar ve bağlam güncellenir.
 */
export function SifreDegistirSayfasi({ zorunlu }: { zorunlu: boolean }): ReactElement {
  const { sifreDegistir } = useOturum();
  const [mevcut, setMevcut] = useState('');
  const [yeni, setYeni] = useState('');
  const [tekrar, setTekrar] = useState('');
  const [hatalar, setHatalar] = useState<Record<string, string>>({});
  const [istekHatasi, setIstekHatasi] = useState<ApiIstemciHatasi | null>(null);
  const [basari, setBasari] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function gonder(olay: SyntheticEvent<HTMLFormElement>): Promise<void> {
    olay.preventDefault();
    if (gonderiliyor) return;
    setIstekHatasi(null);
    setBasari(null);
    const yerel = sifreDegistirDogrula({
      mevcut_sifre: mevcut,
      yeni_sifre: yeni,
      yeni_sifre_tekrar: tekrar,
    });
    setHatalar(yerel);
    if (Object.keys(yerel).length > 0) {
      ilkHataliAlanaOdaklan(formRef.current);
      return;
    }
    setGonderiliyor(true);
    try {
      await sifreDegistir({ mevcut_sifre: mevcut, yeni_sifre: yeni, yeni_sifre_tekrar: tekrar });
      setMevcut('');
      setYeni('');
      setTekrar('');
      setHatalar({});
      setBasari('Şifreniz değiştirildi.');
    } catch (hata) {
      const h = hatayiNormalizeEt(hata);
      // Sunucunun alan hataları (ör. "Mevcut şifre hatalı") ilgili alanın altına bağlanır.
      setHatalar(alanaBagliHatalar(h.alanlar));
      setIstekHatasi(h);
      ilkHataliAlanaOdaklan(formRef.current);
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <section className={zorunlu ? 'kart giris-karti sifre-karti' : 'kart sifre-karti'}>
      <h2 id="sifre-baslik">Şifre değiştir</h2>
      {zorunlu && (
        <p className="alt-metin">
          Hesabınız geçici şifreyle oluşturuldu. Devam etmek için yeni şifre belirleyin.
        </p>
      )}
      <BasariBildirimi
        mesaj={basari}
        kapat={() => {
          setBasari(null);
        }}
      />
      <HataKutusu
        hata={istekHatasi}
        kapat={() => {
          setIstekHatasi(null);
        }}
      />
      <form
        ref={formRef}
        className="giris-form"
        noValidate
        aria-labelledby="sifre-baslik"
        onSubmit={(e) => {
          void gonder(e);
        }}
      >
        <div className="form-alani">
          <label htmlFor="sd-mevcut">Mevcut şifre</label>
          <input
            id="sd-mevcut"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            value={mevcut}
            {...alanOzellikleri('sd-mevcut', hatalar.mevcut_sifre)}
            onChange={(e) => {
              setMevcut(e.target.value);
            }}
          />
          <AlanHatasi id="sd-mevcut-hata" mesaj={hatalar.mevcut_sifre} />
        </div>
        <div className="form-alani">
          <label htmlFor="sd-yeni">Yeni şifre</label>
          <input
            id="sd-yeni"
            type="password"
            autoComplete="new-password"
            required
            value={yeni}
            {...alanOzellikleri('sd-yeni', hatalar.yeni_sifre, 'sd-yeni-ipucu')}
            onChange={(e) => {
              setYeni(e.target.value);
            }}
          />
          <p id="sd-yeni-ipucu" className="alan-ipucu">
            En az 8 karakter; en fazla 72 bayt (UTF-8).
          </p>
          <AlanHatasi id="sd-yeni-hata" mesaj={hatalar.yeni_sifre} />
        </div>
        <div className="form-alani">
          <label htmlFor="sd-tekrar">Yeni şifre (tekrar)</label>
          <input
            id="sd-tekrar"
            type="password"
            autoComplete="new-password"
            required
            value={tekrar}
            {...alanOzellikleri('sd-tekrar', hatalar.yeni_sifre_tekrar)}
            onChange={(e) => {
              setTekrar(e.target.value);
            }}
          />
          <AlanHatasi id="sd-tekrar-hata" mesaj={hatalar.yeni_sifre_tekrar} />
        </div>
        <button type="submit" className="buton buton-birincil" disabled={gonderiliyor}>
          {gonderiliyor ? 'Kaydediliyor…' : 'Şifreyi değiştir'}
        </button>
      </form>
    </section>
  );
}
