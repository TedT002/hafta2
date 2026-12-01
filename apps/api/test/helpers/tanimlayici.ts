// Test kodunda SQL tanımlayıcısı (tablo, sütun, veri tabanı adı) birleştirmek için TEK doğru yol.
//
// Neden? Parametre ($1) yalnızca DEĞER içindir; tablo/sütun adı parametre olamaz, bu yüzden birleştirmek
// gerekir. Birleştirilen ad sabit bir kalıba uymuyorsa hata verilir ve çift tırnakla sarılır:
// yanlışlıkla dışarıdan veya katalogdan gelen bir ad bile ifade sınırını aşamaz (enjeksiyon kapısı kapalı).
// Yalnızca küçük harf/rakam/alt çizgi; boşluk, tırnak, nokta, noktalı virgül, büyük harf REDDEDİLİR.
const TANIMLAYICI_KALIBI = /^[a-z_][a-z0-9_]{0,62}$/;

export function tanimlayici(ad: string): string {
  if (!TANIMLAYICI_KALIBI.test(ad)) {
    throw new Error(`Geçersiz SQL tanımlayıcısı: ${JSON.stringify(ad).slice(0, 80)}`);
  }
  return `"${ad}"`;
}
