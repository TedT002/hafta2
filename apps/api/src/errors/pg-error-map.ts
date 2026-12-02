import {
  AppError,
  benzersizCakisma,
  dogrulamaHatasi,
  dogrulamaHatasiMesajli,
  eszamanliIslem,
  isKuraliIhlali,
  kilitZamanAsimi,
  kullanimda,
  sunucuHatasi,
  veritabaniErisilemiyor,
} from './app-error.js';
import { MESAJ } from './messages.js';

// İşlem bağlamı: aynı SQLSTATE farklı anlam taşıyabilir. Örn. 23503 silmede
// "kullanımda" (409), eklemede "ilişkili kayıt yok" (422) demektir.
export type Islem = 'ekleme' | 'guncelleme' | 'silme';

// pg kütüphanesinin hata nesnesi yapısal olarak tanınır. Node'un sistem hataları
// (ECONNREFUSED vb.) de 'code' taşır ama 'severity' taşımaz; bu ayrım önemlidir.
export interface PgHatasi {
  code: string;
  severity: string;
  constraint?: string;
  table?: string;
  message: string;
}

export function isPgHatasi(hata: unknown): hata is PgHatasi {
  return (
    typeof hata === 'object' &&
    hata !== null &&
    'code' in hata &&
    'severity' in hata &&
    typeof hata.code === 'string' &&
    /^[0-9A-Z]{5}$/.test(hata.code) &&
    typeof hata.severity === 'string'
  );
}

const BAGLANTI_SISTEM_KODLARI = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
]);

// Bağlantı kopması ve havuz zaman aşımı mesajları. Bunların çoğunda SQLSTATE yoktur;
// bu yüzden mesajla tanınır. Mesajlar pg / pg-pool sürümüne bağlıdır (sürüm yükseltmesinde test edilmeli).
const BAGLANTI_MESAJLARI = new Set([
  'timeout exceeded when trying to connect',
  'Connection terminated due to connection timeout',
  'Connection terminated unexpectedly',
  'Connection terminated',
]);

function sistemKoduBaglantiMi(deger: unknown): boolean {
  return (
    typeof deger === 'object' &&
    deger !== null &&
    'code' in deger &&
    typeof deger.code === 'string' &&
    BAGLANTI_SISTEM_KODLARI.has(deger.code)
  );
}

// Hem doğrudan kod hem de neden zinciri (cause.code) kontrol edilir: bazı sürümler
// sistem hatasını bir sarmalayıcının içinde taşır.
function baglantiHatasiMi(hata: unknown): boolean {
  if (sistemKoduBaglantiMi(hata)) return true;
  if (!(hata instanceof Error)) return false;
  if (BAGLANTI_MESAJLARI.has(hata.message)) return true;
  return sistemKoduBaglantiMi(hata.cause);
}

// Benzersizlik kısıtı adı → alan. Diğer 23505 durumları genel mesaja düşer.
const BENZERSIZ_ALANLARI: Readonly<Record<string, { alan: string; mesaj: string }>> = {
  uq_firma_ad: { alan: 'ad', mesaj: MESAJ.firma.firmaAdiVar },
  uq_kullanici_kullanici_adi: { alan: 'kullanici_adi', mesaj: MESAJ.firma.kullaniciAdiVar },
  uq_kullanici_eposta: { alan: 'eposta', mesaj: MESAJ.firma.epostaVar },
  uq_yetkinlik_ad: { alan: 'ad', mesaj: MESAJ.yetkinlik.zatenMevcut },
  uq_pozisyon_firma_baslik: { alan: 'baslik', mesaj: MESAJ.pozisyon.baslikVar },
  pk_pozisyon_yetkinlik: { alan: 'yetkinlik_id', mesaj: MESAJ.pozisyon.beklentiVar },
  uq_staj_basvuru: { alan: 'basvuru_id', mesaj: MESAJ.staj.basvuruZatenStajVar },
  uq_basvuru_etkin: { alan: 'pozisyon_id', mesaj: MESAJ.basvuru.etkinVar },
  uq_ogrenci_ogrenci_no: { alan: 'ogrenci_no', mesaj: MESAJ.ogrenci.ogrenciNoVar },
  uq_ogrenci_yetkinlik_seviye: { alan: 'seviye_id', mesaj: MESAJ.ogrenciYetkinlik.zatenVar },
};

// Yetkinliğe bağlı tabloların RESTRICT kısıtları. Silmede bunlardan biri
// ihlal edilirse yetkinlik kullanımdadır (yarış koşulu güvenlik ağı, sözleşme 4.2.6).
const YETKINLIK_KULLANIM_KISITLARI = new Set([
  'fk_pozisyon_yetkinlik_yetkinlik',
  'fk_ogrenci_yetkinlik_yetkinlik',
  'fk_yetkinlik_talebi_yetkinlik',
]);

// Yabancı anahtar kısıtı → gövdedeki alan ve mesaj (ekleme/güncelleme).
const YABANCI_ANAHTAR_ALANLARI: Readonly<Record<string, { alan: string; mesaj: string }>> = {
  fk_firma_sektor: { alan: 'sektor_id', mesaj: MESAJ.firma.sektorBulunamadi },
  fk_yetkinlik_kategori: { alan: 'kategori_id', mesaj: MESAJ.yetkinlik.kategoriBulunamadi },
  fk_pozisyon_firma: { alan: 'firma_id', mesaj: MESAJ.pozisyon.firmaBulunamadi },
  fk_pozisyon_yetkinlik_yetkinlik: {
    alan: 'yetkinlik_id',
    mesaj: MESAJ.pozisyon.yetkinlikBulunamadi,
  },
  fk_pozisyon_yetkinlik_seviye: { alan: 'min_seviye_id', mesaj: MESAJ.pozisyon.seviyeBulunamadi },
  fk_pozisyon_yetkinlik_onay_duzeyi: {
    alan: 'min_onay_duzeyi_id',
    mesaj: MESAJ.pozisyon.onayDuzeyiBulunamadi,
  },
  fk_staj_basvuru: { alan: 'basvuru_id', mesaj: MESAJ.staj.basvuruBulunamadi },
  fk_basvuru_ogrenci: { alan: 'ogrenci_id', mesaj: MESAJ.basvuru.ogrenciBulunamadi },
  fk_basvuru_pozisyon: { alan: 'pozisyon_id', mesaj: MESAJ.basvuru.pozisyonBulunamadi },
  fk_ogrenci_yetkinlik_yetkinlik: {
    alan: 'yetkinlik_id',
    mesaj: MESAJ.ogrenciYetkinlik.yetkinlikBulunamadi,
  },
  fk_ogrenci_yetkinlik_seviye: {
    alan: 'seviye_id',
    mesaj: MESAJ.ogrenciYetkinlik.seviyeBulunamadi,
  },
};

interface IkKurali {
  kod: string;
  // Aynı İK kodunu paylaşan trigger'lar trigger metnindeki ayırt edici ifadeyle seçilir.
  eslesme?: RegExp;
  mesaj: string;
  // Sözleşme 5.5'teki "Alan" sütunu.
  alan?: string;
}

// Sözleşme 5.5: trigger metni asla gösterilmez; İK kodu önekine ve metindeki
// ayırt edici ifadeye göre sözlükten mesaj seçilir. Hiçbiri tutmazsa genel mesaj.
const IK_KURALLARI: readonly IkKurali[] = [
  { kod: 'IK-04', mesaj: MESAJ.ik.IK04, alan: 'seviye_id' },
  { kod: 'IK-06', mesaj: MESAJ.ik.IK06 },
  { kod: 'IK-11', mesaj: MESAJ.ik.IK11 },
  { kod: 'IK-18', mesaj: MESAJ.ik.IK18, alan: 'pozisyon_id' },
  { kod: 'IK-22', mesaj: MESAJ.ik.IK22, alan: 'basvuru_id' },
  {
    kod: 'IK-23',
    eslesme: /yalnızca kabul edilmiş başvurudan/,
    mesaj: MESAJ.ik.IK23Staj,
    alan: 'basvuru_id',
  },
  {
    kod: 'IK-23',
    eslesme: /Stajı oluşturulmuş başvurunun/,
    mesaj: MESAJ.ik.IK23Geri,
    alan: 'durum',
  },
  { kod: 'IK-28', mesaj: MESAJ.ik.IK28 },
  // İK-51: iki trigger mesajı metindeki ayırt edici ifadeyle seçilir.
  { kod: 'IK-51', eslesme: /Kapanmış başvurunun/, mesaj: MESAJ.ik.IK51Geri, alan: 'durum' },
  { kod: 'IK-51', eslesme: /yalnızca stajı sonlanmış/, mesaj: MESAJ.ik.IK51Kapanma, alan: 'durum' },
  // İK-52: mesaj metni değişse de 'İK-52:' öneki sabit olduğu için ifadesiz eşleşir.
  { kod: 'IK-52', mesaj: MESAJ.ik.IK52, alan: 'durum' },
  { kod: 'IK-39', eslesme: /kaldırılamaz/, mesaj: MESAJ.ik.IK39Kaldirma, alan: 'sektor_id' },
  { kod: 'IK-39', eslesme: /pozisyon açamaz/, mesaj: MESAJ.ik.IK39Pozisyon, alan: 'sektor_id' },
];

interface IkBilgisi {
  mesaj: string;
  alan?: string;
}

function ikBilgisiBul(triggerMesaji: string): IkBilgisi {
  const eslesme = /^İK-(\d+):/.exec(triggerMesaji);
  if (!eslesme) return { mesaj: MESAJ.genel.isKuraliGenel };

  const kod = `IK-${eslesme[1] ?? ''}`;
  const adaylar = IK_KURALLARI.filter((kural) => kural.kod === kod);
  // Önce ayırt edici ifadesi tutan kural, yoksa ifadesiz (genel) kural denenir.
  const secilen =
    adaylar.find((kural) => kural.eslesme?.test(triggerMesaji) === true) ??
    adaylar.find((kural) => kural.eslesme === undefined);
  if (secilen === undefined) return { mesaj: MESAJ.genel.isKuraliGenel };
  return { mesaj: secilen.mesaj, alan: secilen.alan };
}

// Ana eşleme: PostgreSQL hatasını istemciye güvenli AppError'a çevirir.
// Dönüş null ise hata eşlenemedi demektir; çağıran 500 olarak ele alır.
// Özgün hata AppError.cause olarak korunur (log/teşhis için; istemciye gitmez).
export function pgHatasiniEsle(hata: unknown, islem?: Islem): AppError | null {
  const sonuc = esleIc(hata, islem);
  if (sonuc !== null) {
    sonuc.cause = hata;
  }
  return sonuc;
}

function esleIc(hata: unknown, islem?: Islem): AppError | null {
  if (!isPgHatasi(hata)) {
    return baglantiHatasiMi(hata) ? veritabaniErisilemiyor() : null;
  }

  const sqlstate = hata.code;
  const kisit = hata.constraint ?? '';

  if (sqlstate.startsWith('08') || sqlstate === '57P01' || sqlstate === '53300') {
    return veritabaniErisilemiyor();
  }

  switch (sqlstate) {
    case '23505':
      return benzersizEsle(kisit);
    case '23503':
      return yabanciAnahtarEsle(kisit, islem);
    case '23001':
      // İK-06 trigger'ı RESTRICT ihlali olarak üretir; kullanıcıya kullanım hatası olarak döner.
      return kullanimda(MESAJ.ik.IK06);
    case '23514':
      return kontrolEsle(hata.message, kisit);
    case '23502':
      // Zod'un kaçırdığı boş alan bir kod hatasıdır. Uyarı log'u hata işleyicisinde
      // kök SQLSTATE'e göre yazılır; burada ayrıca loglanmaz (çift log olmasın).
      return sunucuHatasi();
    case '22001':
    case '22P02':
    case '22007':
    case '22008':
    case '22021':
      return dogrulamaHatasiMesajli(MESAJ.genel.bicimGecersiz);
    case '40001':
    case '40P01':
      return eszamanliIslem();
    case '55P03':
      // lock_timeout aşıldı: yeniden denenmez (kilit sahibi uzun sürüyor olabilir),
      // istemciye "tekrar deneyin" denir; 500 değil 409'dur.
      return kilitZamanAsimi();
    default:
      return null;
  }
}

function benzersizEsle(kisit: string): AppError {
  const bilinen = BENZERSIZ_ALANLARI[kisit];
  if (bilinen) {
    return benzersizCakisma(bilinen.mesaj, { [bilinen.alan]: bilinen.mesaj });
  }
  return benzersizCakisma(MESAJ.genel.kayitZatenVar);
}

function yabanciAnahtarEsle(kisit: string, islem?: Islem): AppError {
  if (islem === 'silme') {
    if (YETKINLIK_KULLANIM_KISITLARI.has(kisit)) {
      return kullanimda(MESAJ.yetkinlik.kullanimda);
    }
    return kullanimda(MESAJ.genel.kullanimdaGenel);
  }
  const bilinen = YABANCI_ANAHTAR_ALANLARI[kisit];
  if (bilinen) {
    return dogrulamaHatasi({ [bilinen.alan]: bilinen.mesaj });
  }
  return dogrulamaHatasiMesajli(MESAJ.genel.iliskiliKayitYok);
}

function kontrolEsle(mesaj: string, kisit: string): AppError {
  if (/^İK-\d+:/.test(mesaj)) {
    const bilgi = ikBilgisiBul(mesaj);
    return isKuraliIhlali(bilgi.mesaj, bilgi.alan ? { [bilgi.alan]: bilgi.mesaj } : {});
  }
  if (kisit === 'ck_staj_bitis_tarihi') {
    return dogrulamaHatasi({ bitis_tarihi: MESAJ.alan.bitisBaslangictanOnce });
  }
  if (kisit.startsWith('ck_')) {
    return dogrulamaHatasiMesajli(MESAJ.genel.kuralaUymuyor);
  }
  return isKuraliIhlali(MESAJ.genel.isKuraliGenel);
}

// Servisler veri tabanı çağrılarını bu sarmalayıcı ile yapar; böylece her hata
// doğru işlem bağlamında (ekleme/güncelleme/silme) eşlenir.
export async function islemde<T>(islem: Islem | undefined, calistir: () => Promise<T>): Promise<T> {
  try {
    return await calistir();
  } catch (hata) {
    if (hata instanceof AppError) throw hata;
    const esleme = pgHatasiniEsle(hata, islem);
    throw esleme ?? hata;
  }
}
