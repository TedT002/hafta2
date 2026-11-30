// Tüm hata yanıtlarının (HTTP >= 400) otomatik denetimi.
//
// Neden helper düzeyinde? Önceden her testin expectTemizHataYaniti'yi elle çağırması
// gerekiyordu; unutulan çağrı sızıntıyı (stack, constraint, SQL metni) gizli bırakırdı.
// Şimdi createTestApp, uygulamayı bir kayıt katmanıyla sarar: >= 400 her JSON yanıt
// gövdesi kuyruğa yazılır ve test sonunda (afterEach, test/setup/otomatik-hata-denetimi.setup.ts)
// denetlenir. İhlal, ilgili testin başarısızlığı olarak görünür.
import type { Express, NextFunction, Request, Response } from 'express';
import express from 'express';
import { expectTemizHataGovdesi } from './http.js';

interface KayitliYanit {
  yol: string;
  // Sorgu dizgisinden bağımsız yol (muafiyet karşılaştırması için).
  yolAdi: string;
  durum: number;
  govde: unknown;
  // true: yanıt >= 400 ama JSON değil (ör. Express'in varsayılan HTML hata sayfası). Sözleşme
  // her hatanın JSON zarfında dönmesini ister; bu yanıt başlı başına ihlaldir.
  jsonDegil?: boolean;
}

// DİKKAT: kuyruk modül düzeyinde PAYLAŞILIR ve afterEach'te boşaltılır. Bir dosyada testler
// birbirine paralel çalışırsa (it.concurrent, describe.concurrent) bir testin hata yanıtı
// başka testin afterEach'ine düşer ve hata yanlış teste yazılır. Bu projede testler sıralıdır;
// it.concurrent kullanılacaksa kuyruk test bağlamına göre ayrılmalıdır.
const kuyruk: KayitliYanit[] = [];

export function kayitKatmaniylaSar(app: Express): Express {
  const dis = express();
  dis.disable('x-powered-by');
  dis.use((istek: Request, yanit: Response, sonraki: NextFunction) => {
    // Yol, iç router'lar req.url'i değiştirmeden ÖNCE ve sorgu dizgisi atılarak hesaplanır
    // (istek.path, mount sonrası '/health' gibi kısalmış görünür).
    const yolAdi = new URL(istek.originalUrl, 'http://yerel').pathname;
    const orijinalJson = yanit.json.bind(yanit);
    yanit.json = (govde: unknown): Response => {
      if (yanit.statusCode >= 400) {
        kuyruk.push({
          yol: `${istek.method} ${istek.originalUrl}`,
          yolAdi,
          durum: yanit.statusCode,
          govde,
        });
      }
      return orijinalJson(govde);
    };
    // JSON dışı hata yanıtlarını (res.send/res.end ile giden) yakalar. JSON olanlar yukarıda zaten
    // kaydedildi; burada yalnızca Content-Type'ı application/json olmayanlar eklenir.
    yanit.on('finish', () => {
      const tur = String(yanit.getHeader('content-type') ?? '');
      if (yanit.statusCode >= 400 && !tur.toLowerCase().includes('application/json')) {
        kuyruk.push({
          yol: `${istek.method} ${istek.originalUrl}`,
          yolAdi,
          durum: yanit.statusCode,
          govde: null,
          jsonDegil: true,
        });
      }
    });
    sonraki();
  });
  dis.use(app);
  return dis;
}

// Kuyruktaki tüm hata yanıtlarını denetler ve kuyruğu boşaltır.
export function kayitliHataYanitlariniDenetle(): void {
  const yanitlar = kuyruk.splice(0, kuyruk.length);
  for (const yanit of yanitlar) {
    if (yanit.jsonDegil === true) {
      throw new Error(
        `Hata yanıtı JSON değil: ${yanit.yol} → ${String(yanit.durum)} (sözleşme 5.1: hata zarfı zorunlu)`,
      );
    }
    try {
      // Sağlık ucunun 503 gövdesi sözleşmede hata zarfı değildir (sözleşme 4.4).
      expectTemizHataGovdesi(yanit.govde, yanit.yolAdi !== '/api/v1/health');
    } catch (hata) {
      throw new Error(`Hata yanıtı denetimi başarısız: ${yanit.yol} → ${String(yanit.durum)}`, {
        cause: hata,
      });
    }
  }
}

export function kayitKuyruguTemizle(): void {
  kuyruk.length = 0;
}
