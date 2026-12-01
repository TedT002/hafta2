// PostgreSQL hata beklentisi yardımcıları (bütünlük testleri için).
//
// Neden ayrı yardımcı? "Hata fırladı" denetimi zayıftır: yanlış nedenle de geçer.
// Her negatif test SQLSTATE'i VE hangi kuralın ihlal edildiğini (kısıt adı, İK öneki,
// tablo+sütun) doğrular; böylece bir kısıt silinir ya da başka bir kural onu gölgelerse test kırılır.
import { expect } from 'vitest';

export interface PgHatasi {
  code: string;
  constraint?: string;
  table?: string;
  column?: string;
  message: string;
}

function pgHatasiMi(hata: unknown): hata is PgHatasi {
  return (
    typeof hata === 'object' &&
    hata !== null &&
    'code' in hata &&
    typeof hata.code === 'string' &&
    'message' in hata &&
    typeof hata.message === 'string'
  );
}

// İşlem reddedilmezse testin kendisi başarısız olur ("sessizce geçen negatif test" olmaz).
// pg dışı bir hata (ör. TypeError) yutulmaz, olduğu gibi yeniden fırlatılır.
export async function pgHatasiYakala(islem: Promise<unknown>): Promise<PgHatasi> {
  try {
    await islem;
  } catch (hata) {
    if (!pgHatasiMi(hata)) throw hata;
    const sonuc: PgHatasi = { code: hata.code, message: hata.message };
    if ('constraint' in hata && typeof hata.constraint === 'string') {
      sonuc.constraint = hata.constraint;
    }
    if ('table' in hata && typeof hata.table === 'string') sonuc.table = hata.table;
    if ('column' in hata && typeof hata.column === 'string') sonuc.column = hata.column;
    return sonuc;
  }
  throw new Error('Veri tabanı hatası bekleniyordu ancak işlem başarıyla tamamlandı.');
}

// FK (23503), UNIQUE/PK (23505) ve CHECK (23514) ihlalleri: SQLSTATE + kısıt (veya indeks) adı.
export async function expectKisitIhlali(
  islem: Promise<unknown>,
  beklenen: { sqlstate: '23503' | '23505' | '23514'; kisit: string },
): Promise<void> {
  const hata = await pgHatasiYakala(islem);
  expect({ code: hata.code, constraint: hata.constraint }).toEqual({
    code: beklenen.sqlstate,
    constraint: beklenen.kisit,
  });
}

// NOT NULL ihlalinde err.constraint boştur; kimlik tablo + sütundur.
export async function expectNotNullIhlali(
  islem: Promise<unknown>,
  beklenen: { tablo: string; sutun: string },
): Promise<void> {
  const hata = await pgHatasiYakala(islem);
  expect({ code: hata.code, table: hata.table, column: hata.column }).toEqual({
    code: '23502',
    table: beklenen.tablo,
    column: beklenen.sutun,
  });
}

// İş kuralı trigger'ları: err.constraint boştur; kimlik mesajın "İK-xx:" önekidir.
// Varsayılan 23514 (check_violation); İK-06 için 23001 (restrict_violation).
export async function expectIkIhlali(
  islem: Promise<unknown>,
  beklenen: { ik: `İK-${string}`; sqlstate?: '23514' | '23001' },
): Promise<void> {
  const hata = await pgHatasiYakala(islem);
  expect(hata.code).toBe(beklenen.sqlstate ?? '23514');
  expect(hata.message.startsWith(`${beklenen.ik}:`)).toBe(true);
}
