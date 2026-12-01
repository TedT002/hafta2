// SQL METİN çözümleyicisi: yorum, dize, tırnaklı ad ve dolar-tırnaklı gövdeyi ayırt eder.
//
// Neden satır satır `replace(/--.*$/)` yetmez? (1) Blok yorumları (/* ... */, PostgreSQL'de iç içe geçebilir)
// görmez; (2) dize içindeki "--" ('a--b') yorum sanılıp satırın geri kalanını siler, bu da hem yanlış
// negatif (silinen kısımdaki yasak ifade gizlenir) hem yanlış pozitif üretir; (3) dize içindeki ":MI"
// ('HH24:MI') psql değişkeni sanılır. Burada küçük bir sözcük çözümleyici (lexer) bunları doğru ayırır.
//
// Kullanım yerleri: db/queries/*.sql taraması (TC-N02.4) ve db/schema.sql + db/seed.sql işlem
// sınırı kontrolü (TC-N10.3).

export type ParcaTuru = 'kod' | 'yorum' | 'dize' | 'psqlDegiskeni' | 'tirnakliAd' | 'dolar';

export interface Parca {
  tur: ParcaTuru;
  metin: string;
}

const KIMLIK_KARAKTERI = /[A-Za-z0-9_\u0080-￿$]/;
const DOLAR_ACILISI = /^\$([A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)?\$/;

function kimlikKarakteriMi(karakter: string | undefined): boolean {
  return karakter !== undefined && KIMLIK_KARAKTERI.test(karakter);
}

// Metni türlü parçalara böler; parçaların birleşimi özgün metne eşittir (kayıpsız).
export function sqlParcala(metin: string): Parca[] {
  const parcalar: Parca[] = [];
  let kod = '';
  const kodBosalt = (): void => {
    if (kod !== '') parcalar.push({ tur: 'kod', metin: kod });
    kod = '';
  };
  const ekle = (tur: ParcaTuru, parca: string): void => {
    kodBosalt();
    parcalar.push({ tur, metin: parca });
  };

  let i = 0;
  while (i < metin.length) {
    const karakter = metin.charAt(i);
    const sonraki = metin.charAt(i + 1);

    // Satır yorumu: satır sonuna kadar (satır sonu kod olarak kalır).
    if (karakter === '-' && sonraki === '-') {
      const son = metin.indexOf('\n', i);
      const bitis = son === -1 ? metin.length : son;
      ekle('yorum', metin.slice(i, bitis));
      i = bitis;
      continue;
    }

    // Blok yorumu: PostgreSQL'de iç içe olabilir; kapanmamışsa metnin sonuna kadar.
    if (karakter === '/' && sonraki === '*') {
      let derinlik = 1;
      let j = i + 2;
      while (j < metin.length && derinlik > 0) {
        if (metin[j] === '/' && metin[j + 1] === '*') {
          derinlik += 1;
          j += 2;
        } else if (metin[j] === '*' && metin[j + 1] === '/') {
          derinlik -= 1;
          j += 2;
        } else {
          j += 1;
        }
      }
      ekle('yorum', metin.slice(i, j));
      i = j;
      continue;
    }

    // Tek tırnaklı dize. Önünde ':' varsa (ve '::' değilse) bu psql'in :'ad' değişken enterpolasyonudur.
    if (karakter === "'") {
      const onceki = metin[i - 1];
      const psql = onceki === ':' && metin[i - 2] !== ':' && !kimlikKarakteriMi(metin[i - 2]);
      // E'...' biçiminde ters eğik çizgi kaçışı geçerlidir.
      const kacisli =
        !psql && (onceki === 'E' || onceki === 'e') && !kimlikKarakteriMi(metin[i - 2]);
      let j = i + 1;
      while (j < metin.length) {
        if (kacisli && metin[j] === '\\') {
          j += 2;
        } else if (metin[j] === "'") {
          if (metin[j + 1] === "'") j += 2;
          else break;
        } else {
          j += 1;
        }
      }
      const bitis = Math.min(j + 1, metin.length);
      if (psql) {
        // ":" önceki kod parçasının sonundadır; birlikte tek parça olarak işaretlenir.
        kod = kod.slice(0, -1);
        ekle('psqlDegiskeni', `:${metin.slice(i, bitis)}`);
      } else {
        ekle('dize', metin.slice(i, bitis));
      }
      i = bitis;
      continue;
    }

    // Çift tırnaklı ad ("Ad", "" kaçışı).
    if (karakter === '"') {
      let j = i + 1;
      while (j < metin.length) {
        if (metin[j] === '"') {
          if (metin[j + 1] === '"') j += 2;
          else break;
        } else {
          j += 1;
        }
      }
      const bitis = Math.min(j + 1, metin.length);
      ekle('tirnakliAd', metin.slice(i, bitis));
      i = bitis;
      continue;
    }

    // Dolar-tırnaklı gövde ($$...$$ veya $etiket$...$etiket$). $1 gibi yer tutucu etiket DEĞİLDİR.
    if (karakter === '$' && !kimlikKarakteriMi(metin[i - 1])) {
      const acilis = DOLAR_ACILISI.exec(metin.slice(i, i + 80));
      if (acilis !== null) {
        const etiket = acilis[0];
        const kapanis = metin.indexOf(etiket, i + etiket.length);
        const bitis = kapanis === -1 ? metin.length : kapanis + etiket.length;
        ekle('dolar', metin.slice(i, bitis));
        i = bitis;
        continue;
      }
    }

    kod += karakter;
    i += 1;
  }
  kodBosalt();
  return parcalar;
}

export interface AyiklamaSecenegi {
  // 'koru': dize içeriği olduğu gibi kalır. 'maskele': içerik '' ile değiştirilir (dize içindeki
  // metin kod gibi taranmasın diye).
  dize?: 'koru' | 'maskele';
}

// Yorumları (-- ve iç içe /* */) ayıklar; dize/ad içindeki "--" ve "/*" olduğu gibi kalır.
// Dolar-tırnaklı gövde (DO $$ ... $$) KOD sayılır: içindeki yorumlar da ayıklanır.
export function sqlYorumlariniAyikla(metin: string, secenek: AyiklamaSecenegi = {}): string {
  const maskele = secenek.dize === 'maskele';
  return sqlParcala(metin)
    .map((parca) => {
      switch (parca.tur) {
        case 'yorum':
          return ' ';
        case 'dize':
          return maskele ? "''" : parca.metin;
        case 'dolar': {
          const acilis = DOLAR_ACILISI.exec(parca.metin)?.[0] ?? '$$';
          const govde = parca.metin.slice(acilis.length, parca.metin.length - acilis.length);
          const kapali = parca.metin.length >= acilis.length * 2 && parca.metin.endsWith(acilis);
          const temiz = sqlYorumlariniAyikla(govde, secenek);
          return kapali ? `${acilis}${temiz}${acilis}` : `${acilis}${temiz}`;
        }
        default:
          return parca.metin;
      }
    })
    .join('');
}

// Üst düzey ifadeleri (dize/ad/dolar gövdesi içindeki ';' ayırıcı sayılmaz) ';' dahil, yorumsuz ve
// kırpılmış olarak döner. Boş ifadeler atılır.
export function sqlIfadeleri(metin: string): string[] {
  const ifadeler: string[] = [];
  let simdiki = '';
  const bitir = (): void => {
    const temiz = simdiki.replace(/\s+/g, ' ').trim();
    if (temiz !== '' && temiz !== ';') ifadeler.push(temiz);
    simdiki = '';
  };
  for (const parca of sqlParcala(metin)) {
    if (parca.tur === 'yorum') {
      simdiki += ' ';
    } else if (parca.tur === 'kod') {
      let kalan = parca.metin;
      for (;;) {
        const nokta = kalan.indexOf(';');
        if (nokta === -1) {
          simdiki += kalan;
          break;
        }
        simdiki += kalan.slice(0, nokta + 1);
        bitir();
        kalan = kalan.slice(nokta + 1);
      }
    } else {
      simdiki += parca.metin;
    }
  }
  bitir();
  return ifadeler;
}

// db/queries/*.sql için yasak yapılar. Yorumlar ayıklanır, dize içerikleri maskelenir; böylece
// 'HH24:MI' gibi bir dize ya da yorum satırı yanlış alarm üretmez, gerçek psql değişkeni
// (:x, :'x', :"x"), format( ve EXECUTE ise (dolar gövdesi dahil) yakalanır.
export function sorguDosyasiIhlalleri(metin: string): string[] {
  const kod = sqlYorumlariniAyikla(metin, { dize: 'maskele' });
  const ihlaller: string[] = [];
  // "::" tür dönüşümüdür (::smallint); öncesinde ':' veya kimlik karakteri olmayan tek ':' + ad psql değişkenidir.
  // :'x' biçimi çözümleyicide ayrı parça olarak ('psqlDegiskeni') bulunur.
  if (/(?<![:\w]):"?[A-Za-z_][A-Za-z0-9_]*/.test(kod)) ihlaller.push('psql değişkeni');
  if (sqlParcala(metin).some((parca) => parca.tur === 'psqlDegiskeni')) {
    ihlaller.push("psql değişkeni (:'x')");
  }
  if (/\bformat\s*\(/i.test(kod)) ihlaller.push('format(');
  if (/\bEXECUTE\b/i.test(kod)) ihlaller.push('EXECUTE');
  return ihlaller;
}

// Şema/seed dosyasının işlem sınırı (NFR-05 atomiklik) STATİK kontrolü.
//
// Neden statik? pg simple query protokolü çok ifadeli bir metni zaten ÖRTÜK TEK İŞLEM olarak çalıştırır;
// bu yüzden dosyadaki BEGIN/COMMIT silinse bile "uygulama sırasında hata → hiçbir şey kalmaz" çalışma
// zamanı testi geçer (yanlış pozitif). Dosyanın kendi sınırı ise psql -f altında (ifade ifade, örtük işlem
// yok) belirleyicidir. Kural: yorumlar ayıklandıktan sonra, işlemsel olmayan `SET client_encoding`
// dışındaki İLK ifade `BEGIN;`, SON ifade `COMMIT;` olmalı ve başka işlem kontrol ifadesi bulunmamalı
// (dolar-tırnaklı DO gövdelerindeki BEGIN ... END plpgsql bloğudur, üst düzey ifade sayılmaz).
export function islemSiniriIhlalleri(metin: string): string[] {
  const ifadeler = sqlIfadeleri(metin);
  const ihlaller: string[] = [];
  const ilkIslemIfadesi = ifadeler.find((ifade) => !/^SET client_encoding\b/i.test(ifade));
  if (ilkIslemIfadesi !== 'BEGIN;') {
    ihlaller.push(`ilk çalıştırılabilir ifade BEGIN; değil: ${ilkIslemIfadesi ?? '(ifade yok)'}`);
  }
  if (ifadeler.at(-1) !== 'COMMIT;') {
    ihlaller.push(`son ifade COMMIT; değil: ${ifadeler.at(-1) ?? '(ifade yok)'}`);
  }
  const kontrol = ifadeler.filter((ifade) =>
    /^(BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|ABORT)\b/i.test(ifade),
  );
  if (kontrol.join(' ') !== 'BEGIN; COMMIT;') {
    ihlaller.push(
      `işlem kontrol ifadeleri tam olarak [BEGIN; COMMIT;] olmalı: [${kontrol.join(' ')}]`,
    );
  }
  return ihlaller;
}
