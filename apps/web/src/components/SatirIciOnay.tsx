import { useEffect, useRef, type KeyboardEvent, type ReactElement } from 'react';

export interface SatirIciOnayProps {
  /** Soruyu açan düğmenin id'si; vazgeçilince odak buraya döner. */
  tetikKimligi: string;
  /** Eylemin sonucunu anlatan kısa cümle (ör. "Pozisyonlar pasifleşir."). */
  aciklama?: string;
  onayEtiketi: string;
  mesgul?: boolean;
  onayla: () => void;
  vazgec: () => void;
}

/**
 * Geri alınamayan işlemler için sade satır içi onay: "Emin misiniz? [Onayla] [Vazgeç]".
 * Odak yönetimi: açılınca güvenli seçenek olan "Vazgeç"e odaklanır (yanlışlıkla Enter
 * yıkıcı işlemi çalıştırmasın); Esc veya Vazgeç odağı tetik düğmeye geri verir.
 */
export function SatirIciOnay({
  tetikKimligi,
  aciklama,
  onayEtiketi,
  mesgul = false,
  onayla,
  vazgec,
}: SatirIciOnayProps): ReactElement {
  const vazgecRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    vazgecRef.current?.focus();
  }, []);

  function vazgecVeOdaklan(): void {
    vazgec();
    // Düğme, onay kapandıktan sonra yeniden çizilir; odak bir sonraki karede verilir.
    requestAnimationFrame(() => {
      document.getElementById(tetikKimligi)?.focus();
    });
  }

  function tusaBasildi(olay: KeyboardEvent<HTMLDivElement>): void {
    if (olay.key === 'Escape' && !mesgul) {
      olay.stopPropagation();
      vazgecVeOdaklan();
    }
  }

  return (
    <div className="satir-onay" role="group" aria-label="İşlem onayı" onKeyDown={tusaBasildi}>
      <span className="satir-onay-metin">
        <strong>Emin misiniz?</strong>
        {aciklama !== undefined && ` ${aciklama}`}
      </span>
      <button
        type="button"
        className="buton buton-tehlike buton-kucuk"
        disabled={mesgul}
        onClick={onayla}
      >
        {onayEtiketi}
      </button>
      <button
        ref={vazgecRef}
        type="button"
        className="buton buton-ikincil buton-kucuk"
        disabled={mesgul}
        onClick={vazgecVeOdaklan}
      >
        Vazgeç
      </button>
    </div>
  );
}
