import type { KullaniciRolu, OturumDTO } from '../api/types';

// Rol -> sayfa içi davranış tablosu (saf; React'ten bağımsız, birim testli).
// Kaynak: docs/api/kimlik-ve-yetki-api.md 6.6 (uç -> kural). Arayüz yalnızca GİZLER/SABİTLER;
// asıl zorlama sunucudadır (NFR-03). Amaç: rolün yetkisi olmayan uca açılışta istek atmaması
// ve yetkisi olmayan işlemi gösteren düğmeyi hiç çizmemesi.
//
// `rol === null`: oturum uçları olmayan eski sunucu (geriye uyum modu, bkz. oturum.ts).
// O modda bugünkü davranış aynen korunur: her şey açık, hiçbir kimlik sabitlenmez.

export interface RolYetenekleri {
  /** Öğrenci kimliği giren alanlar gizlenir; istekler oturumdaki öğrenciye sabitlenir. */
  ogrenciKimligiSabit: boolean;
  /** `GET /ogrenciler` (KOORDINATOR) çağrılabilir: Öğrenci Filtresi ve öğrenci seçici. */
  ogrenciListesiOkuyabilir: boolean;
  /** Staj/başvuru listelerinde firma kimliği oturumdaki firmaya sabitlenir (kendi pozisyonları). */
  firmaKimligiSabit: boolean;
  /** Firmalar sekmesi tüm firmaları listeler (firma rolünde yalnızca kendi kaydı). */
  firmaListesiGorebilir: boolean;
  /** Firmalar sekmesinde yalnızca oturumdaki firmanın kaydı/düzenlemesi gösterilir. */
  yalnizcaKendiFirmasi: boolean;
  /** `POST /firmalar` formu (HERKESE_ACIK) Firmalar sekmesinde sunulur. */
  firmaKaydiFormuGorebilir: boolean;
  /** `DELETE /firmalar/:id` (firma: yalnızca kendi kaydı). */
  firmaPasiflestirebilir: boolean;
  /** `POST /firmalar/:id/aktiflestir`: pasif firma giriş yapamadığından fiilen koordinatör. */
  firmaAktiflestirebilir: boolean;
  /** `POST/PATCH/DELETE /yetkinlikler` (KOORDINATOR). */
  yetkinlikYazabilir: boolean;
  /** `POST /stajlar`, `PATCH /stajlar/:id` (FIRMA_SAHIBI). */
  stajYazabilir: boolean;
  /** Pozisyon aramasında firma filtresi oturumdaki firmaya sabitlenir (kendi pozisyonları). */
  pozisyonlarFirmayaSabit: boolean;
}

const TUMU_ACIK: RolYetenekleri = {
  ogrenciKimligiSabit: false,
  ogrenciListesiOkuyabilir: true,
  firmaKimligiSabit: false,
  firmaListesiGorebilir: true,
  yalnizcaKendiFirmasi: false,
  firmaKaydiFormuGorebilir: true,
  firmaPasiflestirebilir: true,
  firmaAktiflestirebilir: true,
  yetkinlikYazabilir: true,
  stajYazabilir: true,
  pozisyonlarFirmayaSabit: false,
};

export const ROL_YETENEKLERI: Readonly<Record<KullaniciRolu, RolYetenekleri>> = {
  ogrenci: {
    ogrenciKimligiSabit: true,
    ogrenciListesiOkuyabilir: false,
    firmaKimligiSabit: false,
    firmaListesiGorebilir: false,
    yalnizcaKendiFirmasi: false,
    firmaKaydiFormuGorebilir: false,
    firmaPasiflestirebilir: false,
    firmaAktiflestirebilir: false,
    yetkinlikYazabilir: false,
    stajYazabilir: false,
    pozisyonlarFirmayaSabit: false,
  },
  firma: {
    ogrenciKimligiSabit: false,
    ogrenciListesiOkuyabilir: false,
    firmaKimligiSabit: true,
    firmaListesiGorebilir: false,
    yalnizcaKendiFirmasi: true,
    firmaKaydiFormuGorebilir: false,
    firmaPasiflestirebilir: true,
    firmaAktiflestirebilir: false,
    yetkinlikYazabilir: false,
    stajYazabilir: true,
    pozisyonlarFirmayaSabit: true,
  },
  koordinator: {
    ogrenciKimligiSabit: false,
    ogrenciListesiOkuyabilir: true,
    firmaKimligiSabit: false,
    firmaListesiGorebilir: true,
    yalnizcaKendiFirmasi: false,
    firmaKaydiFormuGorebilir: true,
    firmaPasiflestirebilir: true,
    firmaAktiflestirebilir: true,
    yetkinlikYazabilir: true,
    stajYazabilir: false,
    pozisyonlarFirmayaSabit: false,
  },
};

export function rolYetenekleri(rol: KullaniciRolu | null): RolYetenekleri {
  return rol === null ? TUMU_ACIK : ROL_YETENEKLERI[rol];
}

/**
 * Oturumdan gelen sabit kimlikler. Yetenek açıksa ve kimlik DTO'da varsa değer döner;
 * aksi halde `undefined` (sayfa kullanıcıdan alır / hiç göndermez). Böylece "sabitle" kararı
 * ve kimliğin kaynağı tek yerde durur; sayfalar rolü kendileri yorumlamaz.
 */
export interface SabitKimlikler {
  ogrenciId: number | undefined;
  firmaId: number | undefined;
}

export function sabitKimlikler(oturum: OturumDTO | null): SabitKimlikler {
  if (oturum === null) return { ogrenciId: undefined, firmaId: undefined };
  const y = rolYetenekleri(oturum.rol);
  return {
    ogrenciId: y.ogrenciKimligiSabit ? (oturum.ogrenci_id ?? undefined) : undefined,
    firmaId:
      y.firmaKimligiSabit || y.yalnizcaKendiFirmasi ? (oturum.firma_id ?? undefined) : undefined,
  };
}
