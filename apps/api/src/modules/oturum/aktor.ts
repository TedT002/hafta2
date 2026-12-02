import type { Response } from 'express';
import { kimlikDogrulanmadi } from '../../errors/app-error.js';

// İsteği yapan kimlik (docs/api/kimlik-ve-yetki-api.md 4.3). Yalnızca oturumCozumle yazar;
// gövde, sorgu veya yol parametresinden ASLA üretilmez.
export type Rol = 'ogrenci' | 'firma' | 'koordinator';

export interface Aktor {
  kullanici_id: number;
  rol: Rol;
  ogrenci_id: number | null;
  firma_id: number | null;
  koordinator_id: number | null;
  sifre_degistirilmeli: boolean;
}

// Çözümlenen oturumun yanıt üretimi için gereken bilgileri. Ham token burada TUTULMAZ:
// yalnızca özeti ve ondan türetilen CSRF değeri taşınır (sızıntı yüzeyi küçük kalır).
export interface OturumBilgisi {
  tokenHash: Buffer;
  csrfToken: string;
  gorunenAd: string;
  sonKullanma: Date;
}

declare module 'express-serve-static-core' {
  interface Locals {
    aktor?: Aktor;
    oturum?: OturumBilgisi;
    // authorize() çalıştığında atanır; yetki-zorunlu.ts kuralsız rotayı bununla yakalar.
    yetkiKurali?: string;
  }
}

export function aktorAl(yanit: Response): Aktor | undefined {
  return yanit.locals.aktor;
}

// Korumalı uç handler'ları için: authorize() zaten kimliği doğrular; bu çağrı savunma derinliğidir
// (yanlış bağlanmış bir rota aktörsüz servis çağırmasın). Aktör YALNIZCA res.locals'tan gelir.
export function aktorZorunlu(yanit: Response): Aktor {
  const aktor = yanit.locals.aktor;
  if (aktor === undefined) throw kimlikDogrulanmadi();
  return aktor;
}
