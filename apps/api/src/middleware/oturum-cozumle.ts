import type { NextFunction, Request, Response } from 'express';
import type { Pool } from 'pg';
import type { Aktor } from '../modules/oturum/aktor.js';
import { cerezOku, cerezSil } from '../modules/oturum/cerez.js';
import {
  oturumCozumle as oturumuBul,
  sonErisimiGuncelle,
} from '../modules/oturum/oturum.repository.js';
import { csrfTokenTuret, tokenBicimiGecerliMi, tokenOzeti } from '../modules/oturum/token.js';

// Çerez → aktör (docs/api/kimlik-ve-yetki-api.md 4.3). Bu ara katman tek başına 401 ÜRETMEZ:
// kimlik kararını authorize() verir. Çerez yoksa veri tabanına gidilmez.
export function oturumCozumle(pool: Pool, guvenliCerez: boolean) {
  return async (istek: Request, yanit: Response, sonraki: NextFunction): Promise<void> => {
    const token = cerezOku(istek, guvenliCerez);
    if (token === undefined) {
      sonraki();
      return;
    }
    // Bozuk biçimli çerez veri tabanına gitmeden elenir.
    if (!tokenBicimiGecerliMi(token)) {
      cerezSil(yanit, guvenliCerez);
      sonraki();
      return;
    }

    const tokenHash = tokenOzeti(token);
    const satir = await oturumuBul(pool, tokenHash);
    if (satir === null) {
      // Süresi dolmuş / silinmiş / hesabı pasif: çerez temizlenir, aktör atanmaz.
      cerezSil(yanit, guvenliCerez);
      sonraki();
      return;
    }

    const aktor: Aktor = {
      kullanici_id: satir.kullanici_id,
      rol: satir.rol,
      ogrenci_id: satir.ogrenci_id,
      firma_id: satir.firma_id,
      koordinator_id: satir.koordinator_id,
      sifre_degistirilmeli: satir.sifre_degistirilmeli,
    };
    yanit.locals.aktor = aktor;
    yanit.locals.oturum = {
      tokenHash,
      csrfToken: csrfTokenTuret(token),
      gorunenAd: satir.gorunen_ad,
      sonKullanma: satir.son_kullanma,
    };

    // Kısma: her istekte yazma yok; yalnızca 60 sn'den eski son_erisim güncellenir.
    if (satir.erisim_eski) await sonErisimiGuncelle(pool, tokenHash);
    sonraki();
  };
}
