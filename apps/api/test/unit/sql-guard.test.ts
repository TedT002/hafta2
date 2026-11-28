// Repository dosyalarında SQL metni içinde ${ bulunmadığını denetler (sözleşme 3.3, 6.1, AK-17).
// Dinamik SQL yalnızca sql-helpers.ts içindeki beyaz listeden üretilir; repository'de
// şablon ifadesiyle kullanıcı girdisi SQL'e gömülemez.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const MODULLER_KOKU = fileURLToPath(new URL('../../src/modules', import.meta.url));

function repositoryDosyalariniBul(dizin: string): string[] {
  return readdirSync(dizin, { withFileTypes: true }).flatMap((giris) => {
    const yol = join(dizin, giris.name);
    if (giris.isDirectory()) return repositoryDosyalariniBul(yol);
    return giris.name.endsWith('.repository.ts') ? [yol] : [];
  });
}

const repositoryler = repositoryDosyalariniBul(MODULLER_KOKU);

describe('repository SQL güvenliği (AK-17)', () => {
  it('denetlenecek repository dosyaları bulunur (tarama boş kalmaz)', () => {
    expect(repositoryler.length).toBeGreaterThanOrEqual(3);
  });

  it.each(repositoryler.map((yol) => [yol.replace(MODULLER_KOKU, 'modules'), yol] as const))(
    '%s içinde ${ ifadesi yoktur',
    (_gorunenAd, yol) => {
      const kaynak = readFileSync(yol, 'utf8');
      expect(kaynak).not.toContain('${');
    },
  );
});
