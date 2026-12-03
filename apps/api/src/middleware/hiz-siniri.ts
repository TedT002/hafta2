import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { cokFazlaIstek } from '../errors/app-error.js';
import { aktorAl } from '../modules/oturum/aktor.js';

// Bellek içi sabit pencere hız sınırı (docs/api/kimlik-ve-yetki-api.md 4.8).
//
// TEK SÜREÇ DAĞITIMI (bilinçli karar, #22): sayaçlar süreç belleğindedir. Birden fazla süreç veya yeniden
// başlatma sayaçları böler/sıfırlar. Paylaşılan depo şema değişikliği (yeni tablo) gerektirirdi, o da kapsam
// dışı; bu yüzden desteklenen dağıtım TEK süreçtir (bkz. docs/api/kimlik-ve-yetki-api.md 4.8). Çok süreçli
// dağıtıma geçilirse yalnızca HizDeposu'nun yeni bir gerçeklemesi (ör. Redis) yazılır; ara katman değişmez.

export const EN_FAZLA_ANAHTAR = 10_000;

export interface KovaAyari {
  adet: number;
  pencereMs: number;
}

export interface HizSinirlari {
  giris: KovaAyari;
  // Giriş için ikinci kova: anahtar küçük harfli kullanıcı adı (dağıtık/IP değiştiren parola denemesine karşı).
  girisKullanici: KovaAyari;
  kayit: KovaAyari;
  sifre: KovaAyari;
  // Rapor ve karşılaştırma uçları: kullanıcı başına (aktör kimliği) tek kova.
  rapor: KovaAyari;
}

export const VARSAYILAN_HIZ_SINIRLARI: HizSinirlari = {
  giris: { adet: 10, pencereMs: 15 * 60 * 1000 },
  girisKullanici: { adet: 5, pencereMs: 15 * 60 * 1000 },
  kayit: { adet: 5, pencereMs: 60 * 60 * 1000 },
  sifre: { adet: 10, pencereMs: 15 * 60 * 1000 },
  rapor: { adet: 60, pencereMs: 60 * 1000 },
};

export interface SayacSonucu {
  izinli: boolean;
  beklemeSaniye: number;
}

// Sayaç deposu sözleşmesi: ara katman yalnızca bunu bilir. Bellek içi gerçekleme SabitPencereSayaci'dır;
// ileride paylaşılan bir depo (Redis) aynı arayüzü gerçekleyerek tek noktadan takılır.
export interface HizDeposu {
  dene(anahtar: string): SayacSonucu;
}

interface Pencere {
  sayi: number;
  bitis: number;
}

// Saf sayaç (Express'ten bağımsız): birim testte sahte saatle sınanır.
export class SabitPencereSayaci implements HizDeposu {
  private readonly pencereler = new Map<string, Pencere>();

  constructor(
    private readonly ayar: KovaAyari,
    private readonly saat: () => number,
    private readonly enFazlaAnahtar: number = EN_FAZLA_ANAHTAR,
  ) {}

  // Başarılı ve başarısız TÜM denemeler sayılır: sayaç, sonuca bakmadan artar.
  dene(anahtar: string): SayacSonucu {
    const simdi = this.saat();
    const mevcut = this.pencereler.get(anahtar);

    if (mevcut !== undefined && mevcut.bitis > simdi) {
      mevcut.sayi += 1;
      return this.sonuc(mevcut.sayi <= this.ayar.adet, mevcut.bitis - simdi);
    }

    // Yeni pencere gerekiyor; bellek sınırı dolmuşsa önce süresi geçenler, yine doluysa en eski
    // (ekleme sırasına göre ilk) anahtar atılır. Neden fail-closed değil? Anahtar çeşitliliğiyle belleği
    // dolduran saldırgan, tüm meşru kullanıcıları 429'a mahkûm ederdi (hizmet reddi). Atılan anahtar
    // yalnızca eski bir sayacı kaybeder.
    if (mevcut === undefined && this.pencereler.size >= this.enFazlaAnahtar) {
      this.suresiGecenleriTemizle(simdi);
      if (this.pencereler.size >= this.enFazlaAnahtar) this.enEskiyiAt();
    }

    // Süresi dolmuş anahtar yeniden eklenirken sona taşınır (ekleme sırası = yenilik sırası).
    this.pencereler.delete(anahtar);
    this.pencereler.set(anahtar, { sayi: 1, bitis: simdi + this.ayar.pencereMs });
    return this.sonuc(true, this.ayar.pencereMs);
  }

  get anahtarSayisi(): number {
    return this.pencereler.size;
  }

  private sonuc(izinli: boolean, kalanMs: number): SayacSonucu {
    return { izinli, beklemeSaniye: Math.max(1, Math.ceil(kalanMs / 1000)) };
  }

  private suresiGecenleriTemizle(simdi: number): void {
    for (const [anahtar, pencere] of this.pencereler) {
      if (pencere.bitis <= simdi) this.pencereler.delete(anahtar);
    }
  }

  private enEskiyiAt(): void {
    const ilk = this.pencereler.keys().next();
    if (ilk.done !== true) this.pencereler.delete(ilk.value);
  }
}

// IPv6 adresini 8 gruba açar ('::' sıkıştırması ve bölge kimliği dahil); geçersizse null.
function ipv6Gruplari(adres: string): number[] | null {
  const govde = adres.split('%')[0] ?? '';
  const parcalar = govde.split('::');
  if (parcalar.length > 2) return null;
  const ayir = (metin: string): string[] => (metin === '' ? [] : metin.split(':'));
  const bas = ayir(parcalar[0] ?? '');
  const son = ayir(parcalar[1] ?? '');
  const eksik = 8 - bas.length - son.length;
  if (parcalar.length === 1 ? eksik !== 0 : eksik < 1) return null;
  const hepsi = [...bas, ...Array<string>(parcalar.length === 2 ? eksik : 0).fill('0'), ...son];
  const sayilar = hepsi.map((g) =>
    /^[0-9a-f]{1,4}$/i.test(g) ? Number.parseInt(g, 16) : Number.NaN,
  );
  return sayilar.length === 8 && sayilar.every((n) => !Number.isNaN(n)) ? sayilar : null;
}

// Hız sınırı anahtarı. IPv4-mapped (::ffff:a.b.c.d) IPv4 gibi sayılır. Diğer IPv6 adresleri /64 önekine
// indirgenir: bir istemci genellikle /64 bloğunun tamamını kontrol eder; tam adresle anahtarlamak
// sınırı sonsuz sayıda adresle aşmaya izin verirdi.
export function ipAnahtari(adres: string): string {
  if (adres.toLowerCase().startsWith('::ffff:') && adres.includes('.')) {
    return adres.slice('::ffff:'.length);
  }
  if (!adres.includes(':')) return adres;
  const gruplar = ipv6Gruplari(adres);
  if (gruplar === null) return adres;
  return `${gruplar
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(':')}::/64`;
}

// İstemci IP'si: Express'in istek.ip değeri. trust proxy KAPALI iken soket adresidir (X-Forwarded-For
// güvenilmez); TRUST_PROXY ile yapılandırıldıysa yalnızca güvenilen vekillerden sonraki ilk istemci adresidir.
export function istemciIpsi(istek: Request): string {
  return ipAnahtari(istek.ip ?? 'bilinmiyor');
}

// Giriş gövdesindeki kullanıcı adı (ikinci kova anahtarı). Gövde henüz doğrulanmadığından tip denetlenir;
// geçersizse null (sınır uygulanmaz, doğrulama 422 verir). Uzun değerler kırpılır: bellek şişirilemez.
function girisKullaniciAnahtari(istek: Request): string | null {
  const govde: unknown = istek.body;
  if (typeof govde !== 'object' || govde === null || !('kullanici_adi' in govde)) return null;
  const ad = govde.kullanici_adi;
  if (typeof ad !== 'string') return null;
  const temiz = ad.trim().toLowerCase().slice(0, 100);
  return temiz === '' ? null : temiz;
}

export type AnahtarUretici = (istek: Request, yanit: Response) => string | null;

// null anahtar: bu istek için sınır uygulanmaz (ör. şifre kovasında oturum yoksa kimlik kararını authorize verir).
export function hizSiniri(
  ayar: KovaAyari,
  anahtarUretici: AnahtarUretici,
  saat: () => number = Date.now,
  sayac: HizDeposu = new SabitPencereSayaci(ayar, saat),
): RequestHandler {
  return (istek: Request, yanit: Response, sonraki: NextFunction): void => {
    const anahtar = anahtarUretici(istek, yanit);
    if (anahtar === null) {
      sonraki();
      return;
    }
    const sonuc = sayac.dene(anahtar);
    if (!sonuc.izinli) {
      // bcrypt ve veri tabanı çalışmadan reddedilir.
      yanit.setHeader('Retry-After', String(sonuc.beklemeSaniye));
      sonraki(cokFazlaIstek());
      return;
    }
    sonraki();
  };
}

export interface HizSiniriAraKatmanlari {
  giris: RequestHandler;
  girisKullanici: RequestHandler;
  // İki kayıt ucu (POST /firmalar, POST /ogrenciler) AYNI nesneyi paylaşır: ortak kova.
  kayit: RequestHandler;
  sifre: RequestHandler;
  // Rapor/karşılaştırma uçları: aktör gerekir, bu yüzden authorize'DAN SONRA bağlanır.
  rapor: RequestHandler;
}

export function hizSiniriAraKatmanlariOlustur(
  ayarlar: HizSinirlari,
  saat: () => number = Date.now,
): HizSiniriAraKatmanlari {
  return {
    giris: hizSiniri(ayarlar.giris, (istek) => istemciIpsi(istek), saat),
    girisKullanici: hizSiniri(
      ayarlar.girisKullanici,
      (istek) => girisKullaniciAnahtari(istek),
      saat,
    ),
    kayit: hizSiniri(ayarlar.kayit, (istek) => istemciIpsi(istek), saat),
    sifre: hizSiniri(
      ayarlar.sifre,
      (_istek, yanit) => {
        const aktor = aktorAl(yanit);
        return aktor === undefined ? null : String(aktor.kullanici_id);
      },
      saat,
    ),
    rapor: hizSiniri(
      ayarlar.rapor,
      (_istek, yanit) => {
        const aktor = aktorAl(yanit);
        return aktor === undefined ? null : String(aktor.kullanici_id);
      },
      saat,
    ),
  };
}
