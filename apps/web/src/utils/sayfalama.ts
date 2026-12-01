import type { SayfaBilgisi } from '../api/types';

/**
 * Aşırı offset düzeltmesi: yanıt boş ama toplam > 0 ve offset > 0 ise istenen sayfa
 * sonuçların ötesindedir. Dönen değer son geçerli sayfanın başlangıcıdır; düzeltme
 * gerekmiyorsa null. (Sonsuz döngü yok: düzeltilmiş offset her zaman < toplam.)
 */
export function asiriOffsetDuzelt(sayfalama: SayfaBilgisi, veriSayisi: number): number | null {
  if (veriSayisi > 0 || sayfalama.offset <= 0 || sayfalama.toplam <= 0) {
    return null;
  }
  const limit = Math.max(1, sayfalama.limit);
  return Math.floor((sayfalama.toplam - 1) / limit) * limit;
}

/** Gösterilen aralık: başlangıç hiçbir zaman bitişten büyük olmaz (1 ≤ başlangıç ≤ bitiş ≤ toplam). */
export function sayfaAraligi(sayfalama: SayfaBilgisi): { baslangic: number; bitis: number } {
  const baslangic = Math.min(sayfalama.offset + 1, Math.max(sayfalama.toplam, 1));
  const bitis = Math.max(baslangic, Math.min(sayfalama.offset + sayfalama.limit, sayfalama.toplam));
  return { baslangic, bitis };
}
