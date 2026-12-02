// JUnit XML çıktılarından TC bazlı sonuç özeti üretir: test-results/tc-sonuclari.md
//
// Girdiler (biri yoksa uyarı verilir, diğeriyle devam edilir):
//   test-results/vitest-junit.xml        (npm run test:ci   → Vitest)
//   tests/e2e/test-results/junit.xml     (npm run test:e2e  → Playwright)
//
// Bağımlılık yoktur: JUnit biçimi sabit ve basittir, `testcase` öğeleri düzenli ifadeyle ayrıştırılır.
// Kullanım: npm run test:ozet   (isteğe bağlı: node scripts/test-sonuc-ozeti.mjs <vitest.xml> <playwright.xml>)
//
// Sonuç değerleri (SPEC §7.2):
//   Geçti · Kaldı · Kaldı (bilinen hata, <işaret>) · Bloklu — #<issue> · Bloklu — uç nokta yok (<açıklama>)
//   · Atlandı (gerekçesiz)
//
// "Atlandı (gerekçesiz)": başlığında/annotation'ında `Bloklu:` olmayan `skipped` test. Sessizce atlanan
// test kapsam boşluğu demektir; bu yüzden `Kaldı` kadar AĞIR sayılır.
//
// Çıkış kodu: 1 → en az bir `Kaldı` veya `Atlandı (gerekçesiz)` TC var (özet yine de yazılır);
//               ya da hiç testcase bulunamadı. 0 → aksi halde. `Kaldı (bilinen hata)` ve `Bloklu` çıkış
//               kodunu BOZMAZ (bilinen hata zaten test.fail ile izlenir, bloklu kapsam kaydıdır).
//
// "Tek yönlü TC" bölümü yalnızca BİLGİ amaçlıdır: katalogda Tür=N olan TC'ler tasarım gereği [P] eşi
// taşımaz; hata sayılmaz, çıkış kodunu etkilemez.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const KOK = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CIKTI_YOLU = resolve(KOK, 'test-results/tc-sonuclari.md');

// Komut satırı argümanlarıyla girdi yolları değiştirilebilir (CI'da farklı dizinden indirilen artifact için).
const [vitestArg, playwrightArg] = process.argv.slice(2);
const GIRDILER = [
  {
    kaynak: 'vitest',
    yol: resolve(KOK, vitestArg ?? 'test-results/vitest-junit.xml'),
  },
  {
    kaynak: 'playwright',
    yol: resolve(KOK, playwrightArg ?? 'tests/e2e/test-results/junit.xml'),
  },
];

// SPEC §2: TC kimliği başlığın başında bir kez yer alır; tür işareti hemen ardından gelir.
const TC_DESENI = /^(TC-[0-9N]{2,3}\.[0-9]{1,3}) \[(P|N|B)\]/;
const HATA_TASLAK_DESENI = /\[(HATA-TASLAK-\d+)\]/;
const BLOKLU_DESENI = /Bloklu: (.+)$/;

// Sonuç şiddeti: aynı TC'nin birden çok testcase'i birleşirken EN KÖTÜ sonuç kazanır.
const SIDDET = { gecti: 1, bloklu: 2, bilinenHata: 3, kaldi: 4, gerekcesiz: 5 };

function xmlCoz(metin) {
  return metin
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, onluk) => String.fromCodePoint(Number.parseInt(onluk, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&'); // &amp; EN SON: "&amp;lt;" yanlışlıkla "<" olmasın.
}

function nitelikAl(nitelikler, ad) {
  const eslesme = new RegExp(`(?:^|\\s)${ad}="([^"]*)"`).exec(nitelikler);
  return eslesme === null ? undefined : xmlCoz(eslesme[1]);
}

/** JUnit XML metninden `{ ad, durum, ozellikler }` listesi çıkarır. durum: gecti | kaldi | atlandi */
export function testcaseleriAyristir(xml) {
  // CDATA içindeki metin (hata çıktıları) öğe etiketi gibi okunmasın.
  const temiz = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const sonuc = [];
  // Tırnak içindeki ">" karakterine dayanıklı açılış etiketi deseni.
  const acilis = /<testcase\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let eslesme;
  while ((eslesme = acilis.exec(temiz)) !== null) {
    const ad = nitelikAl(eslesme[1], 'name');
    if (ad === undefined) continue;
    let govde = '';
    if (eslesme[2] !== '/') {
      const bitis = temiz.indexOf('</testcase>', acilis.lastIndex);
      govde = bitis === -1 ? '' : temiz.slice(acilis.lastIndex, bitis);
    }
    let durum = 'gecti';
    if (/<(failure|error)\b/.test(govde)) durum = 'kaldi';
    else if (/<skipped\b/.test(govde)) durum = 'atlandi';
    // Playwright annotation'ları <property name=".." value=".."> olarak yazar (ör. bloklu="#22 ...").
    const ozellikler = {};
    for (const o of govde.matchAll(/<property\b((?:[^>"']|"[^"]*"|'[^']*')*?)\/?>/g)) {
      const ozellikAdi = nitelikAl(o[1], 'name');
      if (ozellikAdi !== undefined) ozellikler[ozellikAdi] = nitelikAl(o[1], 'value') ?? '';
    }
    sonuc.push({ ad, durum, ozellikler });
  }
  return sonuc;
}

/** Başlık yolundan ("describe › test" ya da "describe > test") TC'li son bölümü bulur. */
export function tcBasligiBul(tamAd) {
  const parcalar = tamAd.split(/\s[›>]\s/);
  for (let i = parcalar.length - 1; i >= 0; i--) {
    const baslik = parcalar[i].trim();
    const eslesme = TC_DESENI.exec(baslik);
    if (eslesme !== null) return { baslik, tc: eslesme[1], tur: eslesme[2] };
  }
  return null;
}

/** Bloklu gerekçesinden sonuç metni: issue varsa "#n", yoksa "uç nokta yok (<açıklama>)". */
export function blokluMetni(neden) {
  const issue = /#\d+/.exec(neden)?.[0];
  if (issue !== undefined) return `Bloklu — ${issue}`;
  // "uç nokta yok (...)" biçimi olduğu gibi korunur; başka serbest metin aynı biçime sarılır.
  return /^uç nokta yok\b/.test(neden) ? `Bloklu — ${neden}` : `Bloklu — uç nokta yok (${neden})`;
}

function tekSonuc(baslik, durum, ozellikler = {}) {
  const hataTaslak = HATA_TASLAK_DESENI.exec(baslik)?.[1];
  if (durum === 'kaldi') return { siddet: SIDDET.kaldi, metin: 'Kaldı' };
  if (durum === 'atlandi') {
    // Gerekçe önce başlıktan, yoksa `bloklu` annotation'ından okunur.
    const neden = (BLOKLU_DESENI.exec(baslik)?.[1] ?? ozellikler.bloklu ?? '').trim();
    if (neden === '') return { siddet: SIDDET.gerekcesiz, metin: 'Atlandı (gerekçesiz)' };
    return { siddet: SIDDET.bloklu, metin: blokluMetni(neden) };
  }
  // Geçti ama başlıkta HATA-TASLAK varsa: test.fail()/it.fails beklenen başarısızlıkla "geçmiştir";
  // gerçek hata hâlâ duruyor demektir, belgede "Geçti" yazılması yanıltıcı olurdu.
  if (hataTaslak !== undefined) {
    return { siddet: SIDDET.bilinenHata, metin: `Kaldı (bilinen hata, ${hataTaslak})` };
  }
  return { siddet: SIDDET.gecti, metin: 'Geçti' };
}

function siralamaAnahtari(tc) {
  // TC-04.50 → [0, 4, 50]; TC-N04.101 → [1, 4, 101] (önce FR, sonra NFR; sayısal sıra).
  const m = /^TC-(N?)(\d+)\.(\d+)$/.exec(tc);
  return m === null ? [2, 0, 0] : [m[1] === 'N' ? 1 : 0, Number(m[2]), Number(m[3])];
}

function karsilastir(a, b) {
  const ka = siralamaAnahtari(a);
  const kb = siralamaAnahtari(b);
  for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  return 0;
}

export function ozetle(girdiler) {
  const tcler = new Map();
  const izlenmeyen = { vitest: 0, playwright: 0 };
  const uyarilar = [];
  let toplamTestcase = 0;

  for (const { kaynak, yol } of girdiler) {
    let xml;
    try {
      xml = readFileSync(yol, 'utf8');
    } catch {
      uyarilar.push(`${kaynak}: girdi bulunamadı, atlandı (${yol.replace(`${KOK}/`, '')})`);
      continue;
    }
    for (const { ad, durum, ozellikler } of testcaseleriAyristir(xml)) {
      toplamTestcase += 1;
      const bulunan = tcBasligiBul(ad);
      if (bulunan === null) {
        izlenmeyen[kaynak] += 1;
        continue;
      }
      const sonuc = tekSonuc(bulunan.baslik, durum, ozellikler);
      const mevcut = tcler.get(bulunan.tc) ?? {
        turler: new Set(),
        kaynaklar: new Set(),
        sayi: 0,
        sonuc: sonuc,
      };
      mevcut.turler.add(bulunan.tur);
      mevcut.kaynaklar.add(kaynak);
      mevcut.sayi += 1;
      if (sonuc.siddet > mevcut.sonuc.siddet) mevcut.sonuc = sonuc;
      tcler.set(bulunan.tc, mevcut);
    }
  }
  return { tcler, izlenmeyen, uyarilar, toplamTestcase };
}

function markdownUret({ tcler, izlenmeyen, uyarilar, toplamTestcase }) {
  const sirali = [...tcler.keys()].sort(karsilastir);
  const sayac = { gecti: 0, kaldi: 0, bilinenHata: 0, bloklu: 0, gerekcesiz: 0 };
  for (const t of tcler.values()) {
    if (t.sonuc.siddet === SIDDET.gecti) sayac.gecti += 1;
    else if (t.sonuc.siddet === SIDDET.kaldi) sayac.kaldi += 1;
    else if (t.sonuc.siddet === SIDDET.bilinenHata) sayac.bilinenHata += 1;
    else if (t.sonuc.siddet === SIDDET.gerekcesiz) sayac.gerekcesiz += 1;
    else sayac.bloklu += 1;
  }
  const satirlar = [
    '# TC sonuç özeti',
    '',
    'Bu dosya `npm run test:ozet` ile JUnit çıktılarından üretilmiştir; elle düzenlenmez.',
    '',
    '## Özet',
    '',
    `- İzlenen TC sayısı: **${String(tcler.size)}**`,
    `- Geçti: **${String(sayac.gecti)}**`,
    `- Kaldı: **${String(sayac.kaldi)}**`,
    `- Kaldı (bilinen hata): **${String(sayac.bilinenHata)}**`,
    `- Bloklu: **${String(sayac.bloklu)}**`,
    `- Atlandı (gerekçesiz): **${String(sayac.gerekcesiz)}**`,
    `- Toplam testcase: ${String(toplamTestcase)} (izlenmeyen geliştirici testi: Vitest ${String(izlenmeyen.vitest)}, Playwright ${String(izlenmeyen.playwright)})`,
  ];
  if (uyarilar.length > 0) {
    satirlar.push('', '## Uyarılar', '', ...uyarilar.map((u) => `- ${u}`));
  }
  // Bilgi: yalnızca [N] içeren TC'ler. Katalogda Tür=N olanlar tasarım gereği tek yönlüdür; hata değildir.
  const tekYonlu = sirali.filter((tc) => {
    const t = tcler.get(tc);
    return t.turler.has('N') && !t.turler.has('P');
  });
  if (tekYonlu.length > 0) {
    satirlar.push(
      '',
      "## Bilgi: yalnızca [N] içeren TC'ler ([P] eşi yok)",
      '',
      "Katalogda Tür=N olan TC'ler tasarım gereği tek yönlüdür; bu liste hata DEĞİL, gözden geçirme içindir.",
      '',
      tekYonlu.map((tc) => `\`${tc}\``).join(', '),
    );
  }
  satirlar.push(
    '',
    '## TC sonuçları',
    '',
    '| TC | Tür(ler) | Sonuç | Test sayısı | Kaynak |',
    '|---|---|---|---|---|',
  );
  for (const tc of sirali) {
    const t = tcler.get(tc);
    satirlar.push(
      `| ${tc} | ${[...t.turler].sort().join(', ')} | ${t.sonuc.metin} | ${String(t.sayi)} | ${[...t.kaynaklar].sort().join(', ')} |`,
    );
  }
  return { metin: `${satirlar.join('\n')}\n`, sayac };
}

// Dosya başka bir yerden içe aktarıldığında (birim test) çalışmaz; yalnızca doğrudan çalıştırılınca.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ozet = ozetle(GIRDILER);
  for (const uyari of ozet.uyarilar) process.stderr.write(`UYARI: ${uyari}\n`);
  if (ozet.toplamTestcase === 0) {
    process.stderr.write('HATA: hiçbir JUnit girdisinde testcase bulunamadı; özet üretilmedi.\n');
    process.exit(1);
  }
  const { metin, sayac } = markdownUret(ozet);
  mkdirSync(dirname(CIKTI_YOLU), { recursive: true });
  writeFileSync(CIKTI_YOLU, metin, 'utf8');
  process.stdout.write(
    `TC özeti yazıldı: ${CIKTI_YOLU.replace(`${KOK}/`, '')} — ` +
      `${String(ozet.tcler.size)} TC (Geçti ${String(sayac.gecti)}, Kaldı ${String(sayac.kaldi)}, ` +
      `bilinen hata ${String(sayac.bilinenHata)}, Bloklu ${String(sayac.bloklu)}, ` +
      `gerekçesiz atlanan ${String(sayac.gerekcesiz)})\n`,
  );
  if (sayac.kaldi > 0 || sayac.gerekcesiz > 0) {
    process.stderr.write(
      `HATA: ${String(sayac.kaldi)} TC kaldı, ${String(sayac.gerekcesiz)} TC gerekçesiz atlandı.\n`,
    );
    process.exit(1);
  }
}
