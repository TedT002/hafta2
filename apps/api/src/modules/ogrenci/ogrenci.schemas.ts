import { z } from 'zod';
import '../../config/zod.js';
import { MESAJ } from '../../errors/messages.js';
import { aramaMetni, sayfalamaSorgusu, tamSayiSorgu } from '../../validation/ortak.js';

// Sözleşme 4.1: öğrenci filtresi. Seviye ve onay düzeyi yalnızca yetkinlik ile anlam kazanır.
export const ogrenciFiltreSorgusu = sayfalamaSorgusu
  .extend({
    koordinator_id: tamSayiSorgu(1, 32767).optional(),
    yetkinlik_id: tamSayiSorgu(1, 32767).optional(),
    min_seviye_id: tamSayiSorgu(1, 3).optional(),
    min_onay_duzeyi_id: tamSayiSorgu(1, 3).optional(),
    ara: aramaMetni(100).optional(),
  })
  .superRefine((sorgu, ctx) => {
    if (sorgu.yetkinlik_id !== undefined) return;
    // Her bağımlı alan kendi adıyla raporlanır; istemci hangi alanı temizleyeceğini bilir.
    for (const alan of ['min_seviye_id', 'min_onay_duzeyi_id'] as const) {
      if (sorgu[alan] !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [alan],
          message: MESAJ.ogrenci.filtreIcinYetkinlikGerekli,
        });
      }
    }
  });

export type OgrenciFiltreSorgusu = z.infer<typeof ogrenciFiltreSorgusu>;
