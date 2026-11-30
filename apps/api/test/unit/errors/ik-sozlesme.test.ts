// Sözleşme testi: db/schema.sql'deki her İK trigger mesajının pg-error-map'te karşılığı olmalı.
// Neden: şemaya yeni bir İK kuralı eklenip eşleme unutulursa kullanıcı sessizce genel
// "İş kuralı ihlal edildi" mesajı görür (İK-51/İK-52'de yaşanan durum). Bu test o açığı kapatır.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/errors/app-error.js';
import { MESAJ } from '../../../src/errors/messages.js';
import { pgHatasiniEsle } from '../../../src/errors/pg-error-map.js';

const SCHEMA_YOLU = resolve(import.meta.dirname, '../../../../../db/schema.sql');

// Bilinçli olarak eşlenmeyen kurallar (pg-error-map.ts IK_KURALLARI'nda kaydı yok;
// sözleşme 5.5'te "bu kapsamda erişilmez"). Yeni bir kural buraya yalnızca bilinçli
// kararla eklenmelidir.
const ESLENMEYEN_KURALLAR = new Set(['İK-37']);

// ERRCODE adı → SQLSTATE. Şemada yalnızca bu ikisi kullanılıyor; yenisi eklenirse test patlar.
const SQLSTATE: Readonly<Record<string, string>> = {
  check_violation: '23514',
  restrict_violation: '23001',
};

interface RaiseKaydi {
  metin: string;
  ik: string;
  sqlstate: string;
}

// RAISE EXCEPTION '<metin>', <argümanlar> USING ERRCODE = '...'; ifadesini ';'e kadar alır.
// Metinde tek tırnak kaçışı ('') yoktur; çok satırlı/USING biçimleri [^;]* ile kapsanır.
function raiseKayitlariniOku(): RaiseKaydi[] {
  const sql = readFileSync(SCHEMA_YOLU, 'utf8');
  const kayitlar: RaiseKaydi[] = [];
  for (const m of sql.matchAll(/RAISE EXCEPTION\s+'(İK-(\d+):[^']*)'([^;]*);/g)) {
    const errcode = /ERRCODE\s*=\s*'(\w+)'/.exec(m[3] ?? '')?.[1];
    const sqlstate = errcode === undefined ? undefined : SQLSTATE[errcode];
    if (sqlstate === undefined) {
      throw new Error(`Tanınmayan ERRCODE (${errcode ?? 'yok'}): ${m[1] ?? ''}`);
    }
    kayitlar.push({ metin: m[1] ?? '', ik: `İK-${m[2] ?? ''}`, sqlstate });
  }
  return kayitlar;
}

// % yer tutucularını örnek değerle doldurur (eşleme yalnızca sabit metne bakar).
function doldur(metin: string): string {
  return metin.replaceAll('%', '1');
}

function pgHata(code: string, message: string): Error {
  return Object.assign(new Error(message), { code, severity: 'ERROR' });
}

describe('schema.sql İK mesajları ↔ pg-error-map sözleşmesi', () => {
  const kayitlar = raiseKayitlariniOku();

  it('RAISE metinlerinin tamamı çıkarılır (regex kaçırmaz)', () => {
    // Şemada İK-ön ekli RAISE sayısı ile regex sonucu eşit olmalı; sayı düşmesin diye alt sınır da var.
    const sql = readFileSync(SCHEMA_YOLU, 'utf8');
    const toplam = (sql.match(/RAISE EXCEPTION\s+'İK-/g) ?? []).length;
    expect(kayitlar).toHaveLength(toplam);
    expect(kayitlar.length).toBeGreaterThanOrEqual(15);
  });

  it('istisna listesindeki her kural şemada gerçekten bulunur (bayat istisna kalmaz)', () => {
    const bulunan = new Set(kayitlar.map((k) => k.ik));
    for (const ik of ESLENMEYEN_KURALLAR) expect(bulunan.has(ik)).toBe(true);
  });

  it.each(kayitlar.filter((k) => !ESLENMEYEN_KURALLAR.has(k.ik)).map((k) => [k.metin, k]))(
    '"%s" genel iş kuralı mesajına düşmez',
    (_metin, kayit) => {
      const sonuc = pgHatasiniEsle(pgHata(kayit.sqlstate, doldur(kayit.metin)));

      expect(sonuc).toBeInstanceOf(AppError);
      expect(sonuc?.message).not.toBe(MESAJ.genel.isKuraliGenel);
    },
  );

  it.each(kayitlar.filter((k) => ESLENMEYEN_KURALLAR.has(k.ik)).map((k) => [k.metin, k]))(
    'istisna "%s" bilinçli olarak genel mesaja düşer',
    (_metin, kayit) => {
      const sonuc = pgHatasiniEsle(pgHata(kayit.sqlstate, doldur(kayit.metin)));

      expect(sonuc?.message).toBe(MESAJ.genel.isKuraliGenel);
    },
  );
});
