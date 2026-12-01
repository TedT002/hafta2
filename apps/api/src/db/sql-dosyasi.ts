// Rapor SQL'lerini db/queries/*.sql dosyalarından yükler (API belgesi 2.4, AK-36).
// Neden dosyadan? Analistin yazdığı sorgu tek doğruluk kaynağıdır; kodda kopyası olursa
// iki metin zamanla ayrışır. SQL burada DEĞİŞTİRİLMEDEN okunur ve query()'ye verilir.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// İzin listesi: dosya adı yalnızca bu birleşimden gelir, kullanıcı girdisi buraya ulaşmaz
// (yol gezintisi / path traversal mümkün değildir). Birleşim dışı ad derleme zamanında reddedilir.
export const RAPOR_SORGULARI = [
  'sektor-beklentisi',
  'ogrenci-sektor-karsilastirma',
  'sektor-aktif-pozisyon-sayisi',
  'rapor-en-cok-talep-edilen-yetkinlikler',
] as const;

export type RaporSorgusu = (typeof RAPOR_SORGULARI)[number];

// Kök: bu dosyanın konumuna göre depo kökündeki db/queries/. src/db/ ve dist/db/ aynı
// derinlikte (apps/api/{src,dist}/db) olduğundan tsx, `node dist` ve vitest aynı kökü çözer.
// Sondaki "/" zorunludur: URL çözümlemesi dizin sonunu ona göre yapar.
const VARSAYILAN_KOK = new URL('../../../../db/queries/', import.meta.url);

// Tek dosyayı okur. Eksik veya boşsa AÇIK Türkçe hata verir (fail-fast): rapor SQL'i olmadan
// ayağa kalkan servis ilk istekte 500 verirdi; başlangıçta düşmek çok daha kolay teşhis edilir.
export function sqlDosyasiniOku(ad: RaporSorgusu, kok: URL = VARSAYILAN_KOK): string {
  if (!(RAPOR_SORGULARI as readonly string[]).includes(ad)) {
    throw new Error(`Bilinmeyen rapor sorgusu adı: "${ad}"`);
  }
  const adres = new URL(`${ad}.sql`, kok);
  let metin: string;
  try {
    metin = readFileSync(adres, 'utf8');
  } catch (hata) {
    const neden = hata instanceof Error ? hata.message : 'bilinmeyen neden';
    throw new Error(
      `Rapor SQL dosyası okunamadı: ${fileURLToPath(adres)} (${neden}). ` +
        'Dağıtımda db/queries/ dizini apps/api/dist ile aynı göreli konumda bulunmalıdır.',
      { cause: hata },
    );
  }
  if (metin.trim() === '') {
    throw new Error(`Rapor SQL dosyası boş: ${fileURLToPath(adres)}`);
  }
  return metin;
}

// Modül yüklenirken bir kez okunur; istek başına disk erişimi yoktur.
const YUKLU_SORGULAR: Readonly<Record<RaporSorgusu, string>> = Object.freeze(
  Object.fromEntries(RAPOR_SORGULARI.map((ad) => [ad, sqlDosyasiniOku(ad)])) as Record<
    RaporSorgusu,
    string
  >,
);

export function raporSql(ad: RaporSorgusu): string {
  return YUKLU_SORGULAR[ad];
}
