// Güvenlik: SQL enjeksiyonu yükleri (NFR-02) ve veri minimizasyonu (NFR-09) uçtan uca.
import { expect, test } from '../destek/test.js';
import { parolaAta } from '../destek/oturum.js';
import { yeniFirmaGovdesi } from '../destek/veri.js';

// Sabit yük listesi (SPEC §5.6'nın ilk 8 maddesi). Hepsi düz metin olarak aranmalı ya da
// doğrulamada reddedilmelidir; hiçbiri SQL olarak yorumlanmamalıdır.
const YUKLER = [
  "' OR '1'='1",
  '1 OR 1=1',
  '1; DROP TABLE firma;--',
  "'); DROP TABLE yetkinlik;--",
  '1 UNION SELECT sifre_hash FROM kullanici--',
  "%' OR ad LIKE '%",
  "\\'",
  '1::int',
] as const;

interface Liste {
  veri: Record<string, unknown>[];
  sayfalama: { toplam: number };
}

test('TC-N02.50 [N] enjeksiyon yükleri (ara, kategori_id, aktif, durum, :id) 500 üretmez ve veriyi değiştirmez', async ({
  koordinator,
  veri,
}) => {
  const toplamlar = async (): Promise<[number, number]> => {
    const firma = (await (await koordinator.get('/api/v1/firmalar?limit=1')).json()) as Liste;
    const yetkinlik = (await (
      await koordinator.get('/api/v1/yetkinlikler?limit=1')
    ).json()) as Liste;
    return [firma.sayfalama.toplam, yetkinlik.sayfalama.toplam];
  };
  const oncesiApi = await toplamlar();
  const oncesiDb = await veri.tabloSayilari();

  const hedefler = [
    (yuk: string) => ({ yol: '/api/v1/yetkinlikler', params: { ara: yuk } }),
    (yuk: string) => ({ yol: '/api/v1/yetkinlikler', params: { kategori_id: yuk } }),
    (yuk: string) => ({ yol: '/api/v1/firmalar', params: { aktif: yuk } }),
    (yuk: string) => ({ yol: '/api/v1/stajlar', params: { durum: yuk } }),
  ];

  for (const yuk of YUKLER) {
    for (const hedef of hedefler) {
      const { yol, params } = hedef(yuk);
      const yanit = await koordinator.get(yol, { params });
      expect(yanit.status(), `${yol} ${JSON.stringify(params)}`).toBeLessThan(500);
    }
    // :id yolu: yük URL kodlanır; biçim geçersiz olduğundan 400 beklenir ama kritik olan 500 olmamasıdır.
    for (const kaynak of ['firmalar', 'yetkinlikler', 'stajlar']) {
      const yanit = await koordinator.get(`/api/v1/${kaynak}/${encodeURIComponent(yuk)}`);
      expect(yanit.status(), `/${kaynak}/:id yük=${yuk}`).toBeLessThan(500);
    }
  }

  // Tablolar sağlam, satır sayıları aynı: ne DROP çalıştı ne de veri değişti.
  expect(await toplamlar()).toEqual(oncesiApi);
  expect(await veri.tabloSayilari()).toEqual(oncesiDb);
});

/** İç içe nesne ve dizilerde dahil, `yasakli` anahtarlardan herhangi birinin yolunu toplar. */
function yasakliAnahtarYollari(deger: unknown, yasakli: ReadonlySet<string>, yol = '$'): string[] {
  if (Array.isArray(deger)) {
    return deger.flatMap((oge, i) => yasakliAnahtarYollari(oge, yasakli, `${yol}[${String(i)}]`));
  }
  if (deger !== null && typeof deger === 'object') {
    return Object.entries(deger).flatMap(([anahtar, alt]) => [
      ...(yasakli.has(anahtar) ? [`${yol}.${anahtar}`] : []),
      ...yasakliAnahtarYollari(alt, yasakli, `${yol}.${anahtar}`),
    ]);
  }
  return [];
}

test('TC-N09.50 [P] derin anahtar arayıcısı iç içe nesne ve dizideki yasaklı anahtarı yakalar (öz-test)', () => {
  // Arayıcının kendisi doğrulanmazsa "bulunamadı" sonucu sahte güven verir.
  const yasakli = new Set(['sifre', 'eposta']);
  const ornek = { veri: [{ ad: 'x', iletisim: { yetkili: [{ eposta: 'a@b.c' }] } }], sifre: 1 };
  expect(yasakliAnahtarYollari(ornek, yasakli).sort()).toEqual([
    '$.sifre',
    '$.veri[0].iletisim.yetkili[0].eposta',
  ]);
  expect(yasakliAnahtarYollari({ veri: [{ ad: 'x' }] }, yasakli)).toEqual([]);
});

test('TC-N09.50 [P] firma listesinin hiçbir sayfasında kullanici_adi, eposta, sifre_hash yok (NFR-09)', async ({
  koordinator,
}) => {
  // Derin arama: yasaklı anahtar yalnızca üst düzeyde değil, iç içe nesne/dizide de olmamalı.
  const yasakli = new Set(['kullanici_adi', 'eposta', 'sifre', 'sifre_hash']);
  let offset = 0;
  let toplam = Infinity;
  let gorulen = 0;

  // Tüm sayfalar gezilir: yalnızca ilk sayfayı denetlemek sonraki sayfalardaki sızıntıyı kaçırırdı.
  while (offset < toplam) {
    const yanit = await koordinator.get('/api/v1/firmalar', { params: { limit: 100, offset } });
    expect(yanit.status()).toBe(200);
    const sayfa = (await yanit.json()) as Liste;
    toplam = sayfa.sayfalama.toplam;
    expect(sayfa.veri.length, 'sayfa boş dönerse döngü sonsuza gider').toBeGreaterThan(0);
    expect(yasakliAnahtarYollari(sayfa, yasakli), 'yanıtta yasaklı anahtar olmamalı').toEqual([]);
    gorulen += sayfa.veri.length;
    offset += 100;
  }
  expect(gorulen).toBe(toplam);
  expect(toplam).toBeGreaterThanOrEqual(19);
});

// Düz metin olarak geçmesi gereken, ama sunucu/veri tabanı katmanında hata üretmeye en yatkın girdiler.
// NUL (%00): PostgreSQL metin değerinde 0x00 kabul etmez (22021); doğrulama bunu 400/422 yapmalı, 500 değil.
test('TC-N02.51 [N] NUL bayt ve tekrarlı sorgu parametresi 500 üretmez (liste uç noktaları)', async ({
  koordinator,
}) => {
  const yollar = [
    '/api/v1/yetkinlikler?ara=%00',
    '/api/v1/yetkinlikler?ara=a%00b',
    '/api/v1/yetkinlikler?kategori_id=1%00',
    '/api/v1/firmalar?aktif=true%00',
    '/api/v1/stajlar?durum=%00',
    // Tekrarlı parametre: Express dizi üretir; doğrulama diziyi güvenle reddetmeli/ele almalı.
    '/api/v1/yetkinlikler?ara=a&ara=b',
    '/api/v1/yetkinlikler?kategori_id=1&kategori_id=2',
    '/api/v1/yetkinlikler?limit=5&limit=10',
    '/api/v1/firmalar?aktif=true&aktif=false',
    '/api/v1/stajlar?durum=tamamlandi&durum=devam_ediyor',
    '/api/v1/stajlar?offset=0&offset=1',
  ];
  for (const yol of yollar) {
    const yanit = await koordinator.get(yol);
    expect(yanit.status(), `GET ${yol}`).toBeLessThan(500);
  }
});

test('TC-N02.51 [N] yol parametresinde NUL bayt (%00) 500 üretmez', async ({ koordinator }) => {
  for (const kaynak of ['firmalar', 'yetkinlikler', 'stajlar']) {
    const yanit = await koordinator.get(`/api/v1/${kaynak}/1%00`);
    expect(yanit.status(), `/${kaynak}/1%00`).toBeLessThan(500);
  }
});

test('TC-N02.51 [N] JSON gövdesinde NUL bayt (\\u0000) firma kaydında 500 üretmez ve kayıt oluşmaz', async ({
  request,
  veri,
}) => {
  const oncesi = (await veri.tabloSayilari()).firma ?? -1;
  const govde = { ...yeniFirmaGovdesi(), ad: 'E2E Nul\u0000Firma', sehir: 'Ankara\u0000' };
  const yanit = await request.post('/api/v1/firmalar', { data: govde });
  expect(yanit.status()).toBeLessThan(500);
  // Başarısız istek veri bırakmaz (kısmi kayıt yok): firma sayısı değişmez ya da yalnızca 201 ise artar.
  const sonrasi = (await veri.tabloSayilari()).firma ?? -2;
  expect(sonrasi).toBe(yanit.status() === 201 ? oncesi + 1 : oncesi);
});

test('TC-22.70 [N] oturumsuz istek korumalı uçlarda 401 KIMLIK_DOGRULANMADI alır; HERKESE_ACIK uç açıktır (#22)', async ({
  request,
}) => {
  for (const yanit of [
    await request.get('/api/v1/firmalar'),
    await request.post('/api/v1/yetkinlikler', { data: {} }),
    await request.get('/api/v1/stajlar'),
  ]) {
    expect(yanit.status()).toBe(401);
    const govde = (await yanit.json()) as { hata: { kod: string; alanlar: object } };
    expect(govde.hata.kod).toBe('KIMLIK_DOGRULANMADI');
    expect(govde.hata.alanlar).toEqual({});
  }
  expect((await request.get('/api/v1/health')).status()).toBe(200);
});

test('TC-22.71 [N] oturumlu yazma isteği CSRF token olmadan 403 CSRF_GECERSIZ; çerez HttpOnly ve SameSite=Lax (#22)', async ({
  playwright,
  baseURL,
  veri,
}) => {
  const { koordinator_id: id } = await veri.tek<{ koordinator_id: number }>(
    'SELECT max(koordinator_id)::int AS koordinator_id FROM koordinator',
  );
  const giris = await parolaAta('koordinator', id);
  const bag = await playwright.request.newContext({ baseURL });
  try {
    const yanit = await bag.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: giris.kullaniciAdi, sifre: giris.sifre },
    });
    expect(yanit.status()).toBe(200);
    const cerez = yanit.headers()['set-cookie'] ?? '';
    expect(cerez).toMatch(/HttpOnly/i);
    expect(cerez).toMatch(/SameSite=Lax/i);

    // Çerez bağlamda saklı; X-CSRF-Token gönderilmez.
    const yazma = await bag.post('/api/v1/yetkinlikler', {
      data: { ad: 'CSRF Denemesi', kategori_id: 1 },
    });
    expect(yazma.status()).toBe(403);
    expect(((await yazma.json()) as { hata: { kod: string } }).hata.kod).toBe('CSRF_GECERSIZ');
    // Güvenli yöntem token istemez.
    expect((await bag.get('/api/v1/firmalar?limit=1')).status()).toBe(200);
  } finally {
    await bag.dispose();
  }
});
