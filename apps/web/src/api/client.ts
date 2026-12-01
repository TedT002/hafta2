import type {
  ApiHataYaniti,
  FirmaDTO,
  FirmaGuncellemeGovde,
  FirmaKayitGovde,
  FirmaPasiflestirSonucu,
  KategoriDTO,
  OgrenciFiltresi,
  OgrenciListeDTO,
  PozisyonDetayDTO,
  PozisyonFiltresi,
  PozisyonOzetDTO,
  SayfaParametreleri,
  SaglikYaniti,
  SayfaliYanit,
  SektorBeklentiDTO,
  SektorDTO,
  SektorKarsilastirmaDTO,
  SozlukYaniti,
  StajDTO,
  StajDurum,
  StajGuncellemeGovde,
  StajOlusturGovde,
  TalepRaporuDTO,
  YetkinlikDTO,
  YetkinlikGuncellemeGovde,
  YetkinlikOlusturGovde,
} from './types';
import { ApiIstemciHatasi, hatayiNormalizeEt } from '../utils/hataMesajlari';

function apiTabanUrlAl(): string {
  const ortamUrl: unknown = import.meta.env.VITE_API_BASE_URL;
  if (typeof ortamUrl === 'string' && ortamUrl.trim().length > 0) {
    return ortamUrl.trim().replace(/\/+$/, '');
  }
  return '/api/v1';
}

function sorguDizgisiOlustur(
  parametreler: Record<string, string | number | boolean | undefined>,
): string {
  const arama = new URLSearchParams();
  for (const [anahtar, deger] of Object.entries(parametreler)) {
    if (deger !== undefined && deger !== '') {
      arama.set(anahtar, String(deger));
    }
  }
  const sonuc = arama.toString();
  return sonuc.length > 0 ? `?${sonuc}` : '';
}

function apiHataYanitiMi(veri: unknown): veri is ApiHataYaniti {
  if (typeof veri !== 'object' || veri === null || !('hata' in veri)) {
    return false;
  }
  const { hata } = veri;
  return (
    typeof hata === 'object' &&
    hata !== null &&
    'kod' in hata &&
    typeof hata.kod === 'string' &&
    'mesaj' in hata &&
    typeof hata.mesaj === 'string'
  );
}

export interface IstekSecenekleri {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  baseUrl?: string;
  /** Bu durum kodlarında, gövde ApiHataYaniti değilse hata fırlatmak yerine gövde döndürülür. */
  kabulDurumlari?: readonly number[];
}

export async function istekYap<T>(yol: string, secenekler: IstekSecenekleri = {}): Promise<T> {
  const tabanUrl = secenekler.baseUrl ?? apiTabanUrlAl();
  const basliklar: Record<string, string> = {
    Accept: 'application/json',
  };
  let govdeMetni: string | undefined;

  if (secenekler.body !== undefined) {
    basliklar['Content-Type'] = 'application/json';
    govdeMetni = JSON.stringify(secenekler.body);
  }

  let yanit: Response;
  try {
    yanit = await fetch(`${tabanUrl}${yol}`, {
      method: secenekler.method ?? 'GET',
      headers: basliklar,
      body: govdeMetni,
      signal: secenekler.signal,
    });
  } catch (hata) {
    throw hatayiNormalizeEt(hata);
  }

  if (yanit.status === 204) {
    return undefined as T;
  }

  let veri: unknown;
  try {
    veri = (await yanit.json()) as unknown;
  } catch {
    if (!yanit.ok) {
      throw new ApiIstemciHatasi({
        httpDurum: yanit.status,
        kod: 'SUNUCU_HATASI',
        mesaj: 'Sunucu beklenmeyen bir yanıt döndürdü. Lütfen daha sonra tekrar deneyin.',
      });
    }
    throw new ApiIstemciHatasi({
      httpDurum: yanit.status,
      kod: 'SUNUCU_HATASI',
      mesaj: 'Sunucudan gelen yanıt okunamadı. Lütfen daha sonra tekrar deneyin.',
    });
  }

  if (!yanit.ok) {
    if (apiHataYanitiMi(veri)) {
      throw new ApiIstemciHatasi({
        httpDurum: yanit.status,
        kod: veri.hata.kod,
        mesaj: veri.hata.mesaj,
        alanlar: veri.hata.alanlar,
      });
    }
    if (secenekler.kabulDurumlari?.includes(yanit.status) === true) {
      return veri as T;
    }
    throw new ApiIstemciHatasi({
      httpDurum: yanit.status,
      kod: 'SUNUCU_HATASI',
      mesaj: 'İstek tamamlanamadı. Lütfen daha sonra tekrar deneyin.',
    });
  }

  return veri as T;
}

function saglikYanitiMi(veri: unknown): veri is SaglikYaniti {
  if (typeof veri !== 'object' || veri === null) {
    return false;
  }
  const { durum, veritabani } = veri as Record<string, unknown>;
  return (
    (durum === 'ok' || durum === 'hata') && (veritabani === 'ok' || veritabani === 'erisilemiyor')
  );
}

/**
 * Veri tabanı kapalıyken API 503 + `{ durum: 'hata', veritabani: 'erisilemiyor' }` döndürür.
 * Bu, "API ayakta ama veri tabanı yok" bilgisidir; ağ hatasından ayırt edilebilmesi için
 * 503 gövdesi normal yanıt gibi işlenir. Ağ hatası ise yine ApiIstemciHatasi fırlatır.
 */
export async function saglikKontrol(signal?: AbortSignal): Promise<SaglikYaniti> {
  const veri = await istekYap<unknown>('/health', { signal, kabulDurumlari: [503] });
  if (!saglikYanitiMi(veri)) {
    throw new ApiIstemciHatasi({
      httpDurum: 200,
      kod: 'SUNUCU_HATASI',
      mesaj: 'Sunucu beklenmeyen bir yanıt döndürdü. Lütfen daha sonra tekrar deneyin.',
    });
  }
  return veri;
}

export function sektorleriGetir(signal?: AbortSignal): Promise<SektorDTO[]> {
  // Zarfı burada açarız; böylece sayfalar düz dizi almaya devam eder.
  return istekYap<SozlukYaniti<SektorDTO>>('/sektorler', { signal }).then((y) => y.veri);
}

export interface FirmaListeParametreleri {
  limit?: number;
  offset?: number;
  aktif?: boolean;
}

export function firmalariListele(
  parametreler: FirmaListeParametreleri = {},
  signal?: AbortSignal,
): Promise<SayfaliYanit<FirmaDTO>> {
  const sorgu = sorguDizgisiOlustur({
    limit: parametreler.limit,
    offset: parametreler.offset,
    aktif: parametreler.aktif,
  });
  return istekYap<SayfaliYanit<FirmaDTO>>(`/firmalar${sorgu}`, { signal });
}

export function firmaGetir(firmaId: number, signal?: AbortSignal): Promise<FirmaDTO> {
  return istekYap<FirmaDTO>(`/firmalar/${String(firmaId)}`, { signal });
}

export function firmaKaydet(govde: FirmaKayitGovde): Promise<FirmaDTO> {
  return istekYap<FirmaDTO>('/firmalar', { method: 'POST', body: govde });
}

export function firmaGuncelle(firmaId: number, govde: FirmaGuncellemeGovde): Promise<FirmaDTO> {
  return istekYap<FirmaDTO>(`/firmalar/${String(firmaId)}`, { method: 'PATCH', body: govde });
}

export function firmaPasiflestir(firmaId: number): Promise<FirmaPasiflestirSonucu> {
  return istekYap<FirmaPasiflestirSonucu>(`/firmalar/${String(firmaId)}`, { method: 'DELETE' });
}

export function firmaAktiflestir(firmaId: number): Promise<FirmaDTO> {
  return istekYap<FirmaDTO>(`/firmalar/${String(firmaId)}/aktiflestir`, { method: 'POST' });
}

export function kategorileriGetir(signal?: AbortSignal): Promise<KategoriDTO[]> {
  return istekYap<SozlukYaniti<KategoriDTO>>('/yetkinlik-kategorileri', { signal }).then(
    (y) => y.veri,
  );
}

export interface YetkinlikListeParametreleri {
  limit?: number;
  offset?: number;
  kategori_id?: number;
  ara?: string;
}

export function yetkinlikleriListele(
  parametreler: YetkinlikListeParametreleri = {},
  signal?: AbortSignal,
): Promise<SayfaliYanit<YetkinlikDTO>> {
  const sorgu = sorguDizgisiOlustur({
    limit: parametreler.limit,
    offset: parametreler.offset,
    kategori_id: parametreler.kategori_id,
    ara: parametreler.ara,
  });
  return istekYap<SayfaliYanit<YetkinlikDTO>>(`/yetkinlikler${sorgu}`, { signal });
}

export function yetkinlikOlustur(govde: YetkinlikOlusturGovde): Promise<YetkinlikDTO> {
  return istekYap<YetkinlikDTO>('/yetkinlikler', { method: 'POST', body: govde });
}

export function yetkinlikGuncelle(
  yetkinlikId: number,
  govde: YetkinlikGuncellemeGovde,
): Promise<YetkinlikDTO> {
  return istekYap<YetkinlikDTO>(`/yetkinlikler/${String(yetkinlikId)}`, {
    method: 'PATCH',
    body: govde,
  });
}

export function yetkinlikSil(yetkinlikId: number): Promise<undefined> {
  return istekYap<undefined>(`/yetkinlikler/${String(yetkinlikId)}`, { method: 'DELETE' });
}

export interface StajListeParametreleri {
  limit?: number;
  offset?: number;
  durum?: StajDurum;
  firma_id?: number;
  ogrenci_id?: number;
}

export function stajlariListele(
  parametreler: StajListeParametreleri = {},
  signal?: AbortSignal,
): Promise<SayfaliYanit<StajDTO>> {
  const sorgu = sorguDizgisiOlustur({
    limit: parametreler.limit,
    offset: parametreler.offset,
    durum: parametreler.durum,
    firma_id: parametreler.firma_id,
    ogrenci_id: parametreler.ogrenci_id,
  });
  return istekYap<SayfaliYanit<StajDTO>>(`/stajlar${sorgu}`, { signal });
}

export function stajGetir(stajId: number, signal?: AbortSignal): Promise<StajDTO> {
  return istekYap<StajDTO>(`/stajlar/${String(stajId)}`, { signal });
}

export function stajOlustur(govde: StajOlusturGovde): Promise<StajDTO> {
  return istekYap<StajDTO>('/stajlar', { method: 'POST', body: govde });
}

export function stajGuncelle(stajId: number, govde: StajGuncellemeGovde): Promise<StajDTO> {
  return istekYap<StajDTO>(`/stajlar/${String(stajId)}`, { method: 'PATCH', body: govde });
}

// ---------------------------------------------------------------------------
// P2-11: pozisyon araması ve öğrenci filtreleme
// ---------------------------------------------------------------------------

export function pozisyonlariAra(
  filtre: PozisyonFiltresi & SayfaParametreleri,
  signal?: AbortSignal,
): Promise<SayfaliYanit<PozisyonOzetDTO>> {
  // Alanlar tek tek yazılır: filtre nesnesine sonradan eklenen yabancı anahtarlar istekte yer almaz.
  const sorgu = sorguDizgisiOlustur({
    limit: filtre.limit,
    offset: filtre.offset,
    sektor_id: filtre.sektor_id,
    firma_id: filtre.firma_id,
    yetkinlik_id: filtre.yetkinlik_id,
    seviye_id: filtre.seviye_id,
    calisma_sekli: filtre.calisma_sekli,
    pozisyon_turu: filtre.pozisyon_turu,
    sehir: filtre.sehir,
    ara: filtre.ara,
  });
  return istekYap<SayfaliYanit<PozisyonOzetDTO>>(`/pozisyonlar${sorgu}`, { signal });
}

export function pozisyonSehirleriniGetir(signal?: AbortSignal): Promise<string[]> {
  return istekYap<SozlukYaniti<string>>('/pozisyonlar/sehirler', { signal }).then((y) => y.veri);
}

export function pozisyonGetir(pozisyonId: number, signal?: AbortSignal): Promise<PozisyonDetayDTO> {
  return istekYap<PozisyonDetayDTO>(`/pozisyonlar/${String(pozisyonId)}`, { signal });
}

export function ogrencileriFiltrele(
  filtre: OgrenciFiltresi & SayfaParametreleri,
  signal?: AbortSignal,
): Promise<SayfaliYanit<OgrenciListeDTO>> {
  const sorgu = sorguDizgisiOlustur({
    limit: filtre.limit,
    offset: filtre.offset,
    koordinator_id: filtre.koordinator_id,
    yetkinlik_id: filtre.yetkinlik_id,
    min_seviye_id: filtre.min_seviye_id,
    min_onay_duzeyi_id: filtre.min_onay_duzeyi_id,
    ara: filtre.ara,
  });
  return istekYap<SayfaliYanit<OgrenciListeDTO>>(`/ogrenciler${sorgu}`, { signal });
}

// ---------------------------------------------------------------------------
// P2-12: sektör beklentisi, karşılaştırma ve talep raporu
// ---------------------------------------------------------------------------

export function sektorBeklentisiGetir(
  sektorId: number,
  signal?: AbortSignal,
): Promise<SektorBeklentiDTO> {
  return istekYap<SektorBeklentiDTO>(`/sektorler/${String(sektorId)}/beklenti`, { signal });
}

export function sektorKarsilastirmasiGetir(
  ogrenciId: number,
  sektorId: number,
  signal?: AbortSignal,
): Promise<SektorKarsilastirmaDTO> {
  return istekYap<SektorKarsilastirmaDTO>(
    `/ogrenciler/${String(ogrenciId)}/sektorler/${String(sektorId)}/karsilastirma`,
    { signal },
  );
}

/** `sektorId` verilmezse tüm sektörler; tanımsız parametre sorguya eklenmez. */
export function talepRaporunuGetir(
  sektorId: number | undefined,
  signal?: AbortSignal,
): Promise<TalepRaporuDTO> {
  const sorgu = sorguDizgisiOlustur({ sektor_id: sektorId });
  return istekYap<TalepRaporuDTO>(`/raporlar/en-cok-talep-edilen-yetkinlikler${sorgu}`, {
    signal,
  });
}
