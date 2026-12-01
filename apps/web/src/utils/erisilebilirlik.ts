export interface AlanOzellikleri {
  'aria-invalid'?: 'true';
  'aria-describedby'?: string;
}

/**
 * Form alanı için hata/ipucu ilişkisini üretir. Hata öğesinin id'si `${kimlik}-hata` kuralıdır
 * (bkz. AlanHatasi). Hata yoksa `aria-invalid` hiç yazılmaz; ipucu kimlikleri her zaman bağlanır.
 */
export function alanOzellikleri(
  kimlik: string,
  hataMesaji: string | undefined,
  ...ipucuKimlikleri: string[]
): AlanOzellikleri {
  const hataVar = hataMesaji !== undefined && hataMesaji.length > 0;
  const kimlikler = [...ipucuKimlikleri, ...(hataVar ? [`${kimlik}-hata`] : [])];
  return {
    ...(hataVar ? { 'aria-invalid': 'true' as const } : {}),
    ...(kimlikler.length > 0 ? { 'aria-describedby': kimlikler.join(' ') } : {}),
  };
}

/**
 * Doğrulama sonrası odağı formdaki ilk hatalı alana taşır. Hata durumu çizildikten sonra
 * (`aria-invalid` DOM'a yazıldıktan sonra) çalışması için bir sonraki kareye bırakılır.
 */
export function ilkHataliAlanaOdaklan(form: HTMLFormElement | null): void {
  requestAnimationFrame(() => {
    form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}
