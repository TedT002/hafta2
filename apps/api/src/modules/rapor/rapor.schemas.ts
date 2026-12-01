import { z } from 'zod';
import { tamSayiSorgu } from '../../validation/ortak.js';

// Sözleşme 5.3: sektor_id opsiyonel; verilmezse tüm sektörler. Tanımsız parametreler yok sayılır.
export const talepRaporuSorgusu = z.object({
  sektor_id: tamSayiSorgu(1, 32767).optional(),
});

export type TalepRaporuSorgusu = z.infer<typeof talepRaporuSorgusu>;
