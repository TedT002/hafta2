// Varsayılan red, statik katman (sözleşme 6.3): src/**/*.routes.ts içindeki her
// router.get|post|patch|put|delete( çağrısının argümanlarında authorize( bulunmalıdır.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../src', import.meta.url));
const ROTA_BASI = /\brouter\.(get|post|patch|put|delete)\(/g;

function dosyalar(dizin: string): string[] {
  return readdirSync(dizin, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? dosyalar(join(dizin, d.name))
      : d.name.endsWith('.routes.ts')
        ? [join(dizin, d.name)]
        : [],
  );
}

// Açılış parantezinden eşleşen kapanışa kadar olan metin (dize ve yorumlar parantez dengesini bozmaz varsayımıyla).
function argumanMetni(metin: string, acilis: number): string {
  let derinlik = 0;
  for (let i = acilis; i < metin.length; i++) {
    if (metin[i] === '(') derinlik++;
    else if (metin[i] === ')' && --derinlik === 0) return metin.slice(acilis, i + 1);
  }
  return metin.slice(acilis);
}

export function kuralsizRotalar(metin: string): string[] {
  const eksik: string[] = [];
  for (const e of metin.matchAll(ROTA_BASI)) {
    const arg = argumanMetni(metin, e.index + e[0].length - 1);
    // Tek istisna (sözleşme 6.3): 405 işleyicisi (yontemDesteklenmez); başarılı yanıt üretemez.
    if (!arg.includes('authorize(') && !arg.includes('yontemDesteklenmez('))
      eksik.push(`${e[1] ?? ''} ${arg.slice(0, 40).replace(/\s+/g, ' ')}`);
  }
  return eksik;
}

describe('statik rota taraması', () => {
  it('route dosyaları bulunur ve çok sayıda rota taranır', () => {
    const toplam = dosyalar(SRC).reduce(
      (n, d) => n + [...readFileSync(d, 'utf8').matchAll(ROTA_BASI)].length,
      0,
    );
    expect(dosyalar(SRC).length).toBeGreaterThanOrEqual(10);
    expect(toplam).toBeGreaterThan(40);
  });

  it('her rota authorize() taşır (AK-12)', () => {
    const sorunlar = dosyalar(SRC).flatMap((d) =>
      kuralsizRotalar(readFileSync(d, 'utf8')).map((r) => `${d.replace(SRC, 'src')}: ${r}`),
    );
    expect(sorunlar).toEqual([]);
  });

  it('tarayıcının kendisi: authorize() eksik rotayı yakalar, çok satırlı doğru rotayı kabul eder', () => {
    expect(kuralsizRotalar("router.get('/x', async (_i, y) => { y.json({}); });")).toHaveLength(1);
    expect(
      kuralsizRotalar("router.post(\n  '/x',\n  authorize('KOORDINATOR'),\n  handler,\n);"),
    ).toEqual([]);
    expect(kuralsizRotalar("router.delete('/:id', yontemDesteklenmez(['GET']));")).toEqual([]);
    // Sonraki rotanın authorize'ı önceki rotaya sayılmaz.
    expect(
      kuralsizRotalar("router.get('/a', h);\nrouter.get('/b', authorize('OTURUM_GEREKLI'), h);"),
    ).toHaveLength(1);
  });
});
