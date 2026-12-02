// Başvuru ve öğrenci kaydı için eklenen pg hata eşlemeleri (docs/api/basvuru-ve-kayit-api.md 8).
import { describe, expect, it } from 'vitest';
import { MESAJ } from '../../../src/errors/messages.js';
import { pgHatasiniEsle } from '../../../src/errors/pg-error-map.js';

function pgHata(code: string, constraint: string): Error {
  return Object.assign(new Error('ham pg mesajı'), { code, severity: 'ERROR', constraint });
}

describe('pg-error-map: başvuru ve öğrenci kaydı kısıtları', () => {
  it.each([
    ['uq_basvuru_etkin', 'pozisyon_id', MESAJ.basvuru.etkinVar],
    ['uq_ogrenci_ogrenci_no', 'ogrenci_no', MESAJ.ogrenci.ogrenciNoVar],
  ])('23505 %s → 409 BENZERSIZ_CAKISMA, alan %s', (kisit, alan, mesaj) => {
    const hata = pgHatasiniEsle(pgHata('23505', kisit), 'ekleme');

    expect(hata?.httpDurum).toBe(409);
    expect(hata?.kod).toBe('BENZERSIZ_CAKISMA');
    expect(hata?.alanlar).toEqual({ [alan]: mesaj });
  });

  it.each([
    ['fk_basvuru_ogrenci', 'ogrenci_id', MESAJ.basvuru.ogrenciBulunamadi],
    ['fk_basvuru_pozisyon', 'pozisyon_id', MESAJ.basvuru.pozisyonBulunamadi],
  ])('23503 %s → 422 DOGRULAMA_HATASI, alan %s', (kisit, alan, mesaj) => {
    const hata = pgHatasiniEsle(pgHata('23503', kisit), 'ekleme');

    expect(hata?.httpDurum).toBe(422);
    expect(hata?.kod).toBe('DOGRULAMA_HATASI');
    expect(hata?.alanlar).toEqual({ [alan]: mesaj });
  });

  it('İK-18 trigger metni pozisyon_id alanıyla IS_KURALI_IHLALI olur (artık erişilebilir)', () => {
    const hata = pgHatasiniEsle(
      Object.assign(new Error('İK-18: Pasif pozisyona başvuru yapılamaz (pozisyon_id=3)'), {
        code: '23514',
        severity: 'ERROR',
      }),
      'ekleme',
    );

    expect(hata?.kod).toBe('IS_KURALI_IHLALI');
    expect(hata?.alanlar).toEqual({ pozisyon_id: MESAJ.ik.IK18 });
  });
});
