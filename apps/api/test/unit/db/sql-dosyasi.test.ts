// Rapor SQL yükleyicisi (API belgesi 8.2, AK-36).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RAPOR_SORGULARI,
  raporSql,
  sqlDosyasiniOku,
  type RaporSorgusu,
} from '../../../src/db/sql-dosyasi.js';

// Parametre yer tutucuları dosya başlıklarındaki sözleşmeden: karşılaştırma $1 ve $2, diğerleri $1.
const BEKLENEN_PARAMETRELER: Readonly<Record<RaporSorgusu, readonly string[]>> = {
  'sektor-beklentisi': ['$1'],
  'ogrenci-sektor-karsilastirma': ['$1', '$2'],
  'sektor-aktif-pozisyon-sayisi': ['$1'],
  'rapor-en-cok-talep-edilen-yetkinlikler': ['$1'],
};

describe('sql-dosyasi', () => {
  it('dört sorgu dosyası da tanımlıdır', () => {
    expect([...RAPOR_SORGULARI].sort()).toEqual(Object.keys(BEKLENEN_PARAMETRELER).sort());
  });

  it.each(RAPOR_SORGULARI.map((ad) => [ad] as const))(
    '%s okunur, boş değildir ve beklenen yer tutucuları içerir',
    (ad) => {
      const metin = raporSql(ad);
      expect(metin.trim().length).toBeGreaterThan(0);
      for (const yerTutucu of BEKLENEN_PARAMETRELER[ad]) {
        expect(metin).toContain(yerTutucu);
      }
      // Sorgu hiçbir zaman kullanıcı girdisini metne gömmez: şablon ifadesi kalıbı yoktur.
      expect(metin).not.toContain('${');
    },
  );

  it('SQL dosyadaki metinle bire bir aynıdır (kodda kopya yok, değiştirilmemiş)', () => {
    const dosya = readFileSync(
      new URL('../../../../../db/queries/sektor-beklentisi.sql', import.meta.url),
      'utf8',
    );
    expect(raporSql('sektor-beklentisi')).toBe(dosya);
  });

  it('dosya eksikse açık Türkçe hata verir (fail-fast)', () => {
    const olmayanKok = new URL('file:///olmayan-dizin-xyz/queries/');
    expect(() => sqlDosyasiniOku('sektor-beklentisi', olmayanKok)).toThrow(
      /Rapor SQL dosyası okunamadı.*sektor-beklentisi\.sql.*db\/queries/s,
    );
  });

  it('hata mesajındaki yol URL kodlu değil, okunabilir dosya yoludur', () => {
    const bosluklu = new URL('file:///olmayan%20dizin/çğü/queries/');
    expect(() => sqlDosyasiniOku('sektor-beklentisi', bosluklu)).toThrow(
      '/olmayan dizin/çğü/queries/sektor-beklentisi.sql',
    );
  });

  it('izin listesi dışındaki ad derleme zamanında reddedilir, çalışma anında da atar', () => {
    // @ts-expect-error: "baska-sorgu" RaporSorgusu birleşiminde yok; tip denetimi bunu reddeder.
    expect(() => sqlDosyasiniOku('baska-sorgu')).toThrow(/Bilinmeyen rapor sorgusu/);
    // @ts-expect-error: yol gezintisi denemesi de aynı şekilde reddedilir.
    expect(() => sqlDosyasiniOku('../schema')).toThrow(/Bilinmeyen rapor sorgusu/);
  });
});
