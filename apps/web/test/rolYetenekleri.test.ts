import { describe, expect, it } from 'vitest';
import type { KullaniciRolu, OturumDTO } from '../src/api/types';
import { ROL_YETENEKLERI, rolYetenekleri, sabitKimlikler } from '../src/utils/rolYetenekleri';
import { ROL_SEKMELERI } from '../src/utils/oturum';

function dto(rol: KullaniciRolu): OturumDTO {
  return {
    kullanici_id: 9,
    rol,
    gorunen_ad: 'Test',
    ogrenci_id: rol === 'ogrenci' ? 7 : null,
    firma_id: rol === 'firma' ? 5 : null,
    koordinator_id: rol === 'koordinator' ? 3 : null,
    sifre_degistirilmeli: false,
    son_kullanma: '2026-12-02T17:30:00.000Z',
    csrf_token: 'x'.repeat(43),
  };
}

describe('rolYetenekleri (kimlik-ve-yetki-api 6.6)', () => {
  it('öğrenci: kimlik sabit, GET /ogrenciler yok, hiçbir yazma düğmesi yok', () => {
    expect(rolYetenekleri('ogrenci')).toEqual({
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
    });
  });

  it('firma: yalnızca kendi kaydı ve pozisyonları; staj yazar, yetkinlik yazamaz', () => {
    const y = rolYetenekleri('firma');
    expect(y.yalnizcaKendiFirmasi).toBe(true);
    expect(y.firmaListesiGorebilir).toBe(false);
    expect(y.firmaKimligiSabit).toBe(true);
    expect(y.pozisyonlarFirmayaSabit).toBe(true);
    expect(y.stajYazabilir).toBe(true);
    expect(y.yetkinlikYazabilir).toBe(false);
    expect(y.ogrenciListesiOkuyabilir).toBe(false);
    // Kendi firmasını pasifleştirebilir (FIRMA_SAHIBI_VEYA_KOORDINATOR); aktifleştirme koordinatörün.
    expect(y.firmaPasiflestirebilir).toBe(true);
    expect(y.firmaAktiflestirebilir).toBe(false);
  });

  it('koordinatör: yetkinlik ve firma durumu yazar, staj yazamaz, öğrenci listesini okur', () => {
    const y = rolYetenekleri('koordinator');
    expect(y.yetkinlikYazabilir).toBe(true);
    expect(y.firmaPasiflestirebilir && y.firmaAktiflestirebilir).toBe(true);
    expect(y.stajYazabilir).toBe(false);
    expect(y.ogrenciListesiOkuyabilir).toBe(true);
    expect(y.ogrenciKimligiSabit).toBe(false);
    expect(y.firmaKimligiSabit).toBe(false);
  });

  it('rol yok (geriye uyum modu): bugünkü davranış, hiçbir kimlik sabitlenmez', () => {
    const y = rolYetenekleri(null);
    expect(y.ogrenciKimligiSabit).toBe(false);
    expect(y.firmaKimligiSabit).toBe(false);
    expect(y.yalnizcaKendiFirmasi).toBe(false);
    expect(y.pozisyonlarFirmayaSabit).toBe(false);
    expect(y.yetkinlikYazabilir && y.stajYazabilir && y.firmaAktiflestirebilir).toBe(true);
    expect(y.ogrenciListesiOkuyabilir && y.firmaListesiGorebilir).toBe(true);
  });

  it('öğrenci listesi (GET /ogrenciler) yalnızca onu okuyabilen rollerin sekmelerinde var', () => {
    // Öğrenci Filtresi sekmesi yalnızca koordinatörde; öğrenci seçici (Karşılaştırma) sabit değilse çizilir.
    for (const rol of ['ogrenci', 'firma', 'koordinator'] as const) {
      if (ROL_SEKMELERI[rol].includes('ogrenci-filtre')) {
        expect(ROL_YETENEKLERI[rol].ogrenciListesiOkuyabilir).toBe(true);
      }
      if (ROL_SEKMELERI[rol].includes('karsilastirma')) {
        // Karşılaştırmaya giren rol ya kendi kimliğine sabittir ya da listeyi okuyabilir.
        expect(
          ROL_YETENEKLERI[rol].ogrenciKimligiSabit || ROL_YETENEKLERI[rol].ogrenciListesiOkuyabilir,
        ).toBe(true);
      }
    }
  });

  it('firma sekmesi listesi olmayan rol Firmalar sekmesine girerse yalnızca kendi kaydını görür', () => {
    for (const rol of ['ogrenci', 'firma', 'koordinator'] as const) {
      if (ROL_SEKMELERI[rol].includes('firmalar')) {
        const y = ROL_YETENEKLERI[rol];
        expect(y.firmaListesiGorebilir || y.yalnizcaKendiFirmasi).toBe(true);
      }
    }
  });
});

describe('sabitKimlikler', () => {
  it('öğrenci: öğrenci kimliği oturumdan', () => {
    expect(sabitKimlikler(dto('ogrenci'))).toEqual({ ogrenciId: 7, firmaId: undefined });
  });
  it('firma: firma kimliği oturumdan', () => {
    expect(sabitKimlikler(dto('firma'))).toEqual({ ogrenciId: undefined, firmaId: 5 });
  });
  it('koordinatör ve oturumsuz mod: sabit kimlik yok', () => {
    expect(sabitKimlikler(dto('koordinator'))).toEqual({
      ogrenciId: undefined,
      firmaId: undefined,
    });
    expect(sabitKimlikler(null)).toEqual({ ogrenciId: undefined, firmaId: undefined });
  });
});
