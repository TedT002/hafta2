import type { CalismaSekli, OgrenciFiltresi, PozisyonFiltresi, PozisyonTuru } from '../api/types';
import { ogrenciFiltresiniDuzelt, pozisyonFiltresiniDuzelt } from './filtreKurallari';

// URL, uygulanmış filtrelerin tek kaynağıdır. Okuma sırasında her değer doğrulanır:
// geçersiz değer sessizce atılır ve sunucuya hiç gönderilmez.

export const SEKMELER = [
  'akis',
  'yetkinlikler',
  'firmalar',
  'stajlar',
  'pozisyonlar',
  'ogrenci-filtre',
  'karsilastirma',
  'raporlar',
] as const;
export type Sekme = (typeof SEKMELER)[number];

const VARSAYILAN_SEKME: Sekme = 'akis';

export function sekmeMi(deger: string | null): deger is Sekme {
  return deger !== null && (SEKMELER as readonly string[]).includes(deger);
}

export function sekmeOku(arama: string): Sekme {
  const deger = new URLSearchParams(arama).get('sekme');
  return sekmeMi(deger) ? deger : VARSAYILAN_SEKME;
}

/** Yalnızca sekme parametresi: sekme değişince eski sekmenin filtreleri URL'den silinir. */
export function sekmeSorgusu(sekme: Sekme): string {
  return sekme === VARSAYILAN_SEKME ? '' : `?sekme=${sekme}`;
}

function aralikliTamSayi(
  parametreler: URLSearchParams,
  anahtar: string,
  enAz: number,
  enCok: number,
): number | undefined {
  const ham = parametreler.get(anahtar);
  // Sunucu kuralıyla aynı: yalnızca işaretsiz ondalıksız rakamlar.
  if (ham === null || !/^\d{1,10}$/.test(ham)) {
    return undefined;
  }
  const sayi = Number(ham);
  return sayi >= enAz && sayi <= enCok ? sayi : undefined;
}

function metin(parametreler: URLSearchParams, anahtar: string, enCok: number): string | undefined {
  const kirpilmis = parametreler.get(anahtar)?.trim();
  if (kirpilmis === undefined || kirpilmis.length === 0 || kirpilmis.length > enCok) {
    return undefined;
  }
  // eslint-disable-next-line no-control-regex -- kontrol karakterleri sunucuda da reddedilir
  return /[\u0000-\u001f\u007f]/.test(kirpilmis) ? undefined : kirpilmis;
}

function secenek<T extends string>(
  parametreler: URLSearchParams,
  anahtar: string,
  izinli: readonly T[],
): T | undefined {
  const ham = parametreler.get(anahtar);
  return izinli.find((deger) => deger === ham);
}

function sayfaKonumu(parametreler: URLSearchParams): number {
  return aralikliTamSayi(parametreler, 'offset', 0, 1_000_000) ?? 0;
}

const CALISMA_SEKILLERI: readonly CalismaSekli[] = ['yerinde', 'uzaktan', 'hibrit'];
const POZISYON_TURLERI: readonly PozisyonTuru[] = ['staj', 'giris_seviyesi'];

function tanimsizlariAyikla<T extends object>(nesne: T): T {
  return Object.fromEntries(Object.entries(nesne).filter(([, d]) => d !== undefined)) as T;
}

export interface PozisyonUrlDurumu {
  filtre: PozisyonFiltresi;
  offset: number;
}

export function pozisyonDurumunuOku(arama: string): PozisyonUrlDurumu {
  const p = new URLSearchParams(arama);
  const filtre = pozisyonFiltresiniDuzelt(
    tanimsizlariAyikla<PozisyonFiltresi>({
      sektor_id: aralikliTamSayi(p, 'sektor_id', 1, 32767),
      firma_id: aralikliTamSayi(p, 'firma_id', 1, 2147483647),
      yetkinlik_id: aralikliTamSayi(p, 'yetkinlik_id', 1, 32767),
      seviye_id: aralikliTamSayi(p, 'seviye_id', 1, 3),
      calisma_sekli: secenek(p, 'calisma_sekli', CALISMA_SEKILLERI),
      pozisyon_turu: secenek(p, 'pozisyon_turu', POZISYON_TURLERI),
      sehir: metin(p, 'sehir', 50),
      ara: metin(p, 'ara', 100),
    }),
  );
  return { filtre, offset: sayfaKonumu(p) };
}

function sorguMetni(sekme: Sekme, degerler: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams({ sekme });
  for (const [anahtar, deger] of Object.entries(degerler)) {
    if (deger !== undefined && deger !== '') {
      p.set(anahtar, String(deger));
    }
  }
  return `?${p.toString()}`;
}

export function pozisyonSorgusuOlustur(filtre: PozisyonFiltresi, offset: number): string {
  const f = pozisyonFiltresiniDuzelt(filtre);
  return sorguMetni('pozisyonlar', {
    sektor_id: f.sektor_id,
    firma_id: f.firma_id,
    yetkinlik_id: f.yetkinlik_id,
    seviye_id: f.seviye_id,
    calisma_sekli: f.calisma_sekli,
    pozisyon_turu: f.pozisyon_turu,
    sehir: f.sehir,
    ara: f.ara,
    offset: offset > 0 ? offset : undefined,
  });
}

export interface OgrenciUrlDurumu {
  filtre: OgrenciFiltresi;
  offset: number;
}

export function ogrenciDurumunuOku(arama: string): OgrenciUrlDurumu {
  const p = new URLSearchParams(arama);
  const filtre = ogrenciFiltresiniDuzelt(
    tanimsizlariAyikla<OgrenciFiltresi>({
      koordinator_id: aralikliTamSayi(p, 'koordinator_id', 1, 32767),
      yetkinlik_id: aralikliTamSayi(p, 'yetkinlik_id', 1, 32767),
      min_seviye_id: aralikliTamSayi(p, 'min_seviye_id', 1, 3),
      min_onay_duzeyi_id: aralikliTamSayi(p, 'min_onay_duzeyi_id', 1, 3),
      ara: metin(p, 'ara', 100),
    }),
  );
  return { filtre, offset: sayfaKonumu(p) };
}

export function ogrenciSorgusuOlustur(filtre: OgrenciFiltresi, offset: number): string {
  const f = ogrenciFiltresiniDuzelt(filtre);
  return sorguMetni('ogrenci-filtre', {
    koordinator_id: f.koordinator_id,
    yetkinlik_id: f.yetkinlik_id,
    min_seviye_id: f.min_seviye_id,
    min_onay_duzeyi_id: f.min_onay_duzeyi_id,
    ara: f.ara,
    offset: offset > 0 ? offset : undefined,
  });
}

/**
 * URL normalizasyonu: ham sorgu, doğrulanmış durumdan üretilen kanonik sorguyla aynı parametre
 * kümesini taşımıyorsa (geçersiz/bilinmeyen/yinelenen parametre) kanonik sorguyu döndürür;
 * zaten temizse null (gereksiz history yazımı yapılmaz). Parametre sırası önemsizdir.
 */
export function urlDuzeltmeSorgusu(hamArama: string, kanonikSorgu: string): string | null {
  const imza = (arama: string): string =>
    [...new URLSearchParams(arama).entries()]
      .map(([anahtar, deger]) => `${anahtar}=${deger}`)
      .sort()
      .join('&');
  return imza(hamArama) === imza(kanonikSorgu) ? null : kanonikSorgu;
}

// ---------------------------------------------------------------------------
// P2-12: Sektör Karşılaştırması ve Raporlar
// ---------------------------------------------------------------------------

export interface KarsilastirmaUrlDurumu {
  ogrenci_id?: number;
  sektor_id?: number;
}

export function karsilastirmaDurumunuOku(arama: string): KarsilastirmaUrlDurumu {
  const p = new URLSearchParams(arama);
  return tanimsizlariAyikla<KarsilastirmaUrlDurumu>({
    ogrenci_id: aralikliTamSayi(p, 'ogrenci_id', 1, 2147483647),
    sektor_id: aralikliTamSayi(p, 'sektor_id', 1, 32767),
  });
}

export function karsilastirmaSorgusuOlustur(durum: KarsilastirmaUrlDurumu): string {
  return sorguMetni('karsilastirma', {
    ogrenci_id: durum.ogrenci_id,
    sektor_id: durum.sektor_id,
  });
}

export interface RaporUrlDurumu {
  sektor_id?: number;
}

export function raporDurumunuOku(arama: string): RaporUrlDurumu {
  const p = new URLSearchParams(arama);
  return tanimsizlariAyikla<RaporUrlDurumu>({
    sektor_id: aralikliTamSayi(p, 'sektor_id', 1, 32767),
  });
}

export function raporSorgusuOlustur(durum: RaporUrlDurumu): string {
  return sorguMetni('raporlar', { sektor_id: durum.sektor_id });
}
