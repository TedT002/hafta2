// SQL metni birleştirme yardımcıları. Kural: kullanıcı girdisi SQL metnine
// ASLA eklenmez; değerler $1..$n parametreleriyle gider (sözleşme 3.3).
// Bu dosyadaki fonksiyonlar, dinamik kısımların güvenle üretilmesini sağlar.

// ILIKE ile arama yaparken '%', '_' ve '\' karakterleri joker olarak değil,
// düz karakter olarak eşleşmeli. Bu karakterleri ters eğik çizgi ile kaçırıyoruz.
// SQL tarafında kullanım: ILIKE '%' || $n || '%' ESCAPE '\'
// Neden? Kullanıcı "%" yazarsa tüm kayıtlar dönmesin.
export function escapeLike(girdi: string): string {
  return girdi.replace(/[\\%_]/g, (karakter) => `\\${karakter}`);
}

export interface SetClauseSonucu {
  // Örn: "ad = $2, sehir = $3". Sütun adları yalnızca beyaz listeden gelir.
  clause: string;
  values: unknown[];
}

// PATCH için dinamik SET listesi üretir.
//
// Neden beyaz liste (sutunlar)? Kullanıcıdan gelen anahtarın doğrudan sütun adı
// olarak kullanılması SQL enjeksiyonu ve yetkisiz sütun yazımı (mass assignment)
// demektir. Yalnızca sutunlar'da tanımlı anahtarlar kabul edilir.
//
// undefined değerler atlanır (PATCH'te gönderilmeyen alan değişmez);
// null değerler yazılır (nullable alanı temizlemek için).
// baslangicIndeksi: kullanılan ilk parametre numarası (ör. id $1 ise 2).
export function buildSetClause(
  patch: object,
  sutunlar: Readonly<Record<string, string>>,
  baslangicIndeksi: number,
): SetClauseSonucu {
  const parcalar: string[] = [];
  const values: unknown[] = [];

  for (const [anahtar, deger] of Object.entries(patch)) {
    if (deger === undefined) continue;
    if (!Object.hasOwn(sutunlar, anahtar)) {
      throw new Error(`buildSetClause: izin verilmeyen alan anahtarı: ${anahtar}`);
    }
    const sutun = sutunlar[anahtar];
    if (sutun === undefined) {
      throw new Error(`buildSetClause: sütun eşlemesi eksik: ${anahtar}`);
    }
    values.push(deger);
    parcalar.push(`${sutun} = $${String(baslangicIndeksi + values.length - 1)}`);
  }

  if (parcalar.length === 0) {
    // Servis katmanı boş PATCH'i zaten reddeder; buraya gelmesi programlama hatasıdır.
    throw new Error('buildSetClause: en az bir güncellenecek alan gerekir');
  }

  return { clause: parcalar.join(', '), values };
}

export interface SayfaBilgisi {
  limit: number;
  offset: number;
  toplam: number;
}

export interface SayfaliYanit<T> {
  veri: T[];
  sayfalama: SayfaBilgisi;
}

// Sözleşme 4.0.2 liste zarfı.
export function sayfaliYanitOlustur<T>(
  veri: T[],
  limit: number,
  offset: number,
  toplam: number,
): SayfaliYanit<T> {
  return { veri, sayfalama: { limit, offset, toplam } };
}
