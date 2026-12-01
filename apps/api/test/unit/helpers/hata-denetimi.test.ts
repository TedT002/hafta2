// Otomatik hata yanıtı denetiminin kendisi test edilir: sızıntı yakalanmazsa güvence boştur.
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { expectTemizHataGovdesi, yasakliAnahtarlar } from '../../helpers/http.js';
import {
  kayitKatmaniylaSar,
  kayitKuyruguTemizle,
  kayitliHataYanitlariniDenetle,
} from '../../helpers/otomatik-hata-denetimi.js';

const TEMIZ = { hata: { kod: 'X', mesaj: 'm', alanlar: {} } };

describe('expectTemizHataGovdesi', () => {
  it('temiz zarfı kabul eder', () => {
    expect(() => {
      expectTemizHataGovdesi(TEMIZ);
    }).not.toThrow();
  });

  it.each([
    ['yığın izi alanı', { hata: { ...TEMIZ.hata, stack: 'x' } }],
    ['constraint alanı', { hata: { ...TEMIZ.hata, constraint: 'uq_x' } }],
    ['SQL metni', { hata: { ...TEMIZ.hata, mesaj: 'duplicate key value violates' } }],
    ['zarf yok', { durum: 'hata' }],
  ])('sızıntıyı yakalar: %s', (_ad, govde) => {
    expect(() => {
      expectTemizHataGovdesi(govde);
    }).toThrow();
  });

  it('hata.alanlar anahtarları alan adıdır: yasaklı adlar anahtar olarak serbesttir (sifre, sifre_hash, constraint ...)', () => {
    expect(yasakliAnahtarlar({ hata: { alanlar: { sifre: 'Parola kısa' } } })).toEqual([]);
    expect(
      yasakliAnahtarlar({ hata: { alanlar: { sifre_hash: 'Bu alan kabul edilmez' } } }),
    ).toEqual([]);
    expect(yasakliAnahtarlar({ hata: { alanlar: { constraint: 'x', column: 'y' } } })).toEqual([]);
  });

  it('muafiyet yalnızca alanlar ANAHTARLARI içindir: zarfın geri kalanı ve alanlar değerlerindeki iç içe nesneler taranır', () => {
    expect(yasakliAnahtarlar({ sifre: 'x' })).toEqual(['kok.sifre']);
    expect(yasakliAnahtarlar({ hata: { sifre_hash: 'x', alanlar: {} } })).toEqual([
      'kok.hata.sifre_hash',
    ]);
    // Alan adı sözlüğünün DEĞERİ düz metin olmalıdır; iç içe nesne ile sızıntı taşınamaz.
    expect(yasakliAnahtarlar({ hata: { alanlar: { ad: { stack: 'iz' } } } })).toEqual([
      'kok.hata.alanlar.ad.stack',
    ]);
  });

  it('alanlar değerinde yığın izi veya SQL metni varsa tam denetim yine başarısız olur', () => {
    const govde = {
      hata: { kod: 'X', mesaj: 'm', alanlar: { sifre_hash: 'duplicate key value violates' } },
    };
    expect(() => {
      expectTemizHataGovdesi(govde);
    }).toThrow();
  });
});

describe('kayitKatmaniylaSar (otomatik denetim)', () => {
  it('>= 400 sızıntılı yanıtı kaydeder ve denetimde başarısız olur; temiz yanıt geçer', async () => {
    const ic = express();
    ic.get('/temiz', (_i, y) => y.status(422).json(TEMIZ));
    ic.get('/sizinti', (_i, y) => y.status(500).json({ hata: { ...TEMIZ.hata, stack: 'x' } }));
    ic.get('/basarili', (_i, y) => y.status(200).json({ ok: true, stack: 'basarida-denetlenmez' }));
    ic.get('/html', (_i, y) => y.status(500).send('<html>Error</html>'));
    ic.get('/bos404', (_i, y) => y.sendStatus(404));
    const app = kayitKatmaniylaSar(ic);

    await request(app).get('/temiz');
    await request(app).get('/basarili');
    expect(() => {
      kayitliHataYanitlariniDenetle();
    }).not.toThrow();

    await request(app).get('/sizinti');
    expect(() => {
      kayitliHataYanitlariniDenetle();
    }).toThrow(/GET \/sizinti → 500/);
    kayitKuyruguTemizle();

    await request(app).get('/html');
    expect(() => {
      kayitliHataYanitlariniDenetle();
    }).toThrow(/JSON değil/);
    await request(app).get('/bos404');
    expect(() => {
      kayitliHataYanitlariniDenetle();
    }).toThrow(/GET \/bos404 → 404/);
    kayitKuyruguTemizle();
  });
});
