import { z } from 'zod';
import '../../config/zod.js';
import { MESAJ, aralikMesaji } from '../../errors/messages.js';
import {
  aramaMetni,
  guncellemeGovdesi,
  opsiyonelMetin,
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

// --- Yazma şemaları (docs/api/pozisyon-yonetimi-api.md) ---

// Eksik alan "zorunlu", yanlış değer "geçersiz değer" olur (zod varsayılanı İngilizcedir).
function enumAlani<T extends readonly [string, ...string[]]>(degerler: T) {
  return z.enum(degerler, {
    error: (sorun) => (sorun.input === undefined ? MESAJ.alan.zorunlu : MESAJ.alan.gecersizDeger),
  });
}

// Gövdedeki tam sayı kimlikleri. Var olup olmadığı veri tabanı FK'sine bırakılır (yarışa dayanıklı).
function kimlikAlani(maksimum: number) {
  return z
    .number({
      error: (sorun) => (sorun.input === undefined ? MESAJ.alan.zorunlu : MESAJ.alan.tamSayi),
    })
    .int({ error: MESAJ.alan.tamSayi })
    .min(1, { error: aralikMesaji(1, maksimum) })
    .max(maksimum, { error: aralikMesaji(1, maksimum) });
}

export const pozisyonOlusturSemasi = z.strictObject({
  // #22'de oturumdaki firmadan gelecek; o zaman gövdeden kaldırılır.
  firma_id: kimlikAlani(2147483647),
  baslik: zorunluMetin(150),
  pozisyon_turu: enumAlani(POZISYON_TURLERI),
  calisma_sekli: enumAlani(CALISMA_SEKILLERI),
  aciklama: opsiyonelMetin(5000, { cokSatirli: true }),
  sehir: opsiyonelMetin(50),
});

export type PozisyonOlusturGovde = z.infer<typeof pozisyonOlusturSemasi>;

// firma_id ve aktif_mi bilerek yok: strict olduğu için gönderilirse 422.
export const pozisyonGuncellemeSemasi = guncellemeGovdesi(
  z.strictObject({
    baslik: zorunluMetin(150).optional(),
    pozisyon_turu: enumAlani(POZISYON_TURLERI).optional(),
    calisma_sekli: enumAlani(CALISMA_SEKILLERI).optional(),
    aciklama: opsiyonelMetin(5000, { cokSatirli: true }),
    sehir: opsiyonelMetin(50),
  }),
);

export type PozisyonGuncellemeGovde = z.infer<typeof pozisyonGuncellemeSemasi>;

export const ONEM_DEGERLERI = ['zorunlu', 'tercih'] as const;

// Varsayılanlar şemadaki DEFAULT değerleriyle aynıdır (1 = Beyan, 'zorunlu').
export const beklentiEkleSemasi = z.strictObject({
  yetkinlik_id: kimlikAlani(32767),
  min_seviye_id: kimlikAlani(32767),
  min_onay_duzeyi_id: kimlikAlani(32767).default(1),
  onem: enumAlani(ONEM_DEGERLERI).default('zorunlu'),
});

export type BeklentiEkleGovde = z.infer<typeof beklentiEkleSemasi>;

// yetkinlik_id yoldadır ve değişmez (anahtardır).
export const beklentiGuncellemeSemasi = guncellemeGovdesi(
  z.strictObject({
    min_seviye_id: kimlikAlani(32767).optional(),
    min_onay_duzeyi_id: kimlikAlani(32767).optional(),
    onem: enumAlani(ONEM_DEGERLERI).optional(),
  }),
);

export type BeklentiGuncellemeGovde = z.infer<typeof beklentiGuncellemeSemasi>;
