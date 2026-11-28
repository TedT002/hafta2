import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodError, ZodType } from 'zod';
import '../config/zod.js';
import {
  dogrulamaHatasi,
  gecersizIstek,
  kayitBulunamadi,
  type Alanlar,
} from '../errors/app-error.js';
import { MESAJ } from '../errors/messages.js';

// zod hatalarını sözleşme 5.3'e göre alan sözlüğüne çevirir.
// Kurallar: iç içe yol '.' ile birleşir; gövde düzeyi hata '_genel' anahtarına;
// bilinmeyen alan kendi adıyla "Bu alan kabul edilmez"; aynı alanda ilk sorun kalır.
// Null-prototip nesne kullanılır: "__proto__" veya "constructor" gibi alan adları
// prototip zincirine değil, düz bir anahtar olarak raporlanır.
export function zodHatasiniAlanlaraCevir(hata: ZodError): Alanlar {
  const alanlar: Alanlar = Object.create(null) as Alanlar;
  for (const sorun of hata.issues) {
    if (sorun.code === 'unrecognized_keys') {
      for (const anahtar of sorun.keys) {
        if (!Object.hasOwn(alanlar, anahtar)) {
          alanlar[anahtar] = MESAJ.alan.kabulEdilmez;
        }
      }
      continue;
    }
    const anahtar = sorun.path.length > 0 ? sorun.path.map(String).join('.') : '_genel';
    if (!Object.hasOwn(alanlar, anahtar)) {
      alanlar[anahtar] = sorun.message;
    }
  }
  return alanlar;
}

// Gövde doğrulama. Doğrulanmış (ve çıktısı zod ile normalize edilmiş) gövde
// req.body'ye yazılır; handler bu tipi annotate ederek kullanır.
// Gövde yoksa (Content-Type da yok) boş nesne gibi davranılır: böylece zorunlu
// alan hataları 422 olarak döner. JSON dışı bir gövde ise 400 döner (sözleşme 6.3).
export function validateBody(sema: ZodType): RequestHandler {
  return (istek: Request, _yanit: Response, sonraki: NextFunction): void => {
    if (istek.body === undefined) {
      if (istek.headers['content-type'] !== undefined && !istek.is('application/json')) {
        sonraki(gecersizIstek(MESAJ.genel.bozukJson));
        return;
      }
      istek.body = {};
    }
    const sonuc = sema.safeParse(istek.body);
    if (!sonuc.success) {
      sonraki(dogrulamaHatasi(zodHatasiniAlanlaraCevir(sonuc.error)));
      return;
    }
    istek.body = sonuc.data;
    sonraki();
  };
}

// Sorgu doğrulama. Doğrulanmış (sayıya çevrilmiş, varsayılanı uygulanmış) değer
// yanit.locals.sorgu'ya yazılır; Express 5'te req.query bir getter olduğu için
// yerine atama yapılmaz. Handler'lar değeri sorguAl ile tipli okur (tek parse).
export function validateQuery(sema: ZodType): RequestHandler {
  return (istek: Request, yanit: Response, sonraki: NextFunction): void => {
    const sonuc = sema.safeParse(istek.query);
    if (!sonuc.success) {
      sonraki(dogrulamaHatasi(zodHatasiniAlanlaraCevir(sonuc.error)));
      return;
    }
    yanit.locals.sorgu = sonuc.data;
    sonraki();
  };
}

// validateQuery'nin yazdığı doğrulanmış sorguyu tipli döndürür. Yalnızca validateQuery
// zincirinde çağrılmalıdır; aksi halde bu bir programlama hatasıdır.
// Tip parametresi yalnızca çağrı yerinde şema çıkarımını (örn. sorguAl<FirmaListeSorgusu>) ifade eder.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export function sorguAl<T>(yanit: Response): T {
  const sorgu: unknown = yanit.locals.sorgu;
  if (sorgu === undefined) {
    throw new Error('sorguAl: sorgu doğrulanmadan okundu (validateQuery zinciri eksik)');
  }
  // Tip, aynı rotada kullanılan validateQuery şemasının çıkarımıdır (tek kaynak).
  return sorgu as T;
}

export type KimlikAraligi = 'INTEGER' | 'SMALLINT';

const EN_BUYUK_DEGER: Readonly<Record<KimlikAraligi, number>> = {
  INTEGER: 2147483647,
  SMALLINT: 32767,
};

// :id doğrulama (sözleşme 4.0.1). Biçim hatası (abc, 0, -1, 1.5) → 400.
// Biçim geçerli ama tip aralığı dışında (ör. SMALLINT için 40000) → 404.
// Doğrulanmış kimlik handler'da Number(req.params[anahtar]) ile okunur.
export function validateIdParam(
  anahtar: string,
  aralik: KimlikAraligi,
  kayitMesaji: string,
): RequestHandler {
  return (istek: Request, _yanit: Response, sonraki: NextFunction): void => {
    const ham: unknown = istek.params[anahtar];
    if (typeof ham !== 'string' || !/^\d+$/.test(ham)) {
      sonraki(gecersizIstek(MESAJ.genel.gecersizKimlik));
      return;
    }
    const sayi = Number(ham);
    if (sayi < 1) {
      sonraki(gecersizIstek(MESAJ.genel.gecersizKimlik));
      return;
    }
    if (sayi > EN_BUYUK_DEGER[aralik]) {
      sonraki(kayitBulunamadi(kayitMesaji));
      return;
    }
    sonraki();
  };
}
