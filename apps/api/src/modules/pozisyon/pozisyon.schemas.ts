import { z } from 'zod';
import '../../config/zod.js';
import { MESAJ } from '../../errors/messages.js';
import {
  aramaMetni,
  sayfalamaSorgusu,
  tamSayiSorgu,
  zorunluMetin,
} from '../../validation/ortak.js';

// Enum değerleri şemadaki CHECK kısıtlarıyla (ck_pozisyon_*) birebir aynıdır.
// Geçersiz değerde zod'un İngilizce varsayılanı yerine sözlükteki mesaj döner.
export const CALISMA_SEKILLERI = ['yerinde', 'uzaktan', 'hibrit'] as const;
export const POZISYON_TURLERI = ['staj', 'giris_seviyesi'] as const;

// Sözleşme 3.1: aktif pozisyon araması. Tüm filtreler opsiyoneldir ve AND ile birleşir.
export const pozisyonAramaSorgusu = sayfalamaSorgusu
  .extend({
    sektor_id: tamSayiSorgu(1, 32767).optional(),
    firma_id: tamSayiSorgu(1, 2147483647).optional(),
    yetkinlik_id: tamSayiSorgu(1, 32767).optional(),
    seviye_id: tamSayiSorgu(1, 3).optional(),
    calisma_sekli: z.enum(CALISMA_SEKILLERI, { error: MESAJ.alan.gecersizDeger }).optional(),
    pozisyon_turu: z.enum(POZISYON_TURLERI, { error: MESAJ.alan.gecersizDeger }).optional(),
    // Şehir tam eşleşmedir; değerler /pozisyonlar/sehirler listesinden seçilir.
    sehir: zorunluMetin(50).optional(),
    ara: aramaMetni(100).optional(),
  })
  // Neden? "Seviye" tek başına anlamsızdır: hangi yetkinlikteki seviye? (AC-21.2)
  // Sessizce yok saymak yerine istemciye açıkça 422 dönülür.
  .superRefine((sorgu, ctx) => {
    if (sorgu.seviye_id !== undefined && sorgu.yetkinlik_id === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['seviye_id'],
        message: MESAJ.pozisyon.seviyeIcinYetkinlikGerekli,
      });
    }
  });

export type PozisyonAramaSorgusu = z.infer<typeof pozisyonAramaSorgusu>;
