// Öğrenci kaydı uçtan uca (FR-04, İK-33): POST /ogrenciler.
// Her test kendi benzersiz öğrencisini kaydeder; seed kayıtları değişmez.
import { ogrenciKaydet, type OturumDto } from '../destek/akis.js';
import { expectTemizHata } from '../destek/hata.js';
import { expect, test } from '../destek/test.js';
import { yeniOgrenciGovdesi } from '../destek/veri.js';

test.describe('Öğrenci kaydı (FR-04)', () => {
  test('TC-04.58 [P] öğrenci kaydı: en az öğrencili koordinatöre otomatik atama; hesap + profil tek işlemde oluşur ve giriş yapılabilir (İK-33, AC-25.1)', async ({
    request,
    veri,
  }) => {
    // Beklenen koordinatör, kayıt ÖNCESİ veri tabanından hesaplanır: aktif koordinatörler arasında
    // aktif öğrenci sayısı en az olan, eşitlikte en küçük koordinator_id (sözleşme 7.1).
    // Testler sıralı koştuğundan sayım ile kayıt arasında başka kayıt olmaz (deterministik).
    const beklenen = await veri.tek<{ koordinator_id: number }>(
      `SELECT c.koordinator_id
         FROM koordinator c
         JOIN kullanici kc ON kc.kullanici_id = c.kullanici_id AND kc.aktif_mi
         LEFT JOIN ogrenci o ON o.koordinator_id = c.koordinator_id
         LEFT JOIN kullanici ko ON ko.kullanici_id = o.kullanici_id AND ko.aktif_mi
        GROUP BY c.koordinator_id
        ORDER BY count(ko.kullanici_id), c.koordinator_id
        LIMIT 1`,
    );

    const { govde, ogrenci } = await ogrenciKaydet(request);

    // AC-25.1 / İK-33: atanan koordinatör beklenen koordinatördür.
    expect(ogrenci.koordinator.koordinator_id).toBe(beklenen.koordinator_id);
    expect(ogrenci).toMatchObject({
      ogrenci_no: govde.ogrenci_no,
      ad: govde.ad,
      soyad: govde.soyad,
    });
    // NFR-09: yanıtta kullanıcı adı, e-posta ve parola yoktur.
    for (const yasakli of ['kullanici_adi', 'eposta', 'sifre', 'sifre_hash']) {
      expect(ogrenci).not.toHaveProperty(yasakli);
    }

    // (DB kontrolü) Hesap rolü ogrenci, aktif, geçici şifre bayrağı kapalı; parola yalnızca bcrypt özeti.
    const kullanici = await veri.tek<{
      rol: string;
      aktif_mi: boolean;
      sifre_degistirilmeli: boolean;
      sifre_hash: string;
    }>(
      'SELECT rol, aktif_mi, sifre_degistirilmeli, sifre_hash FROM kullanici WHERE kullanici_id = $1',
      [ogrenci.kullanici_id],
    );
    expect(kullanici).toMatchObject({
      rol: 'ogrenci',
      aktif_mi: true,
      sifre_degistirilmeli: false,
    });
    expect(kullanici.sifre_hash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(kullanici.sifre_hash).not.toContain(govde.sifre);

    // Kayıttan hemen sonra kayıtta verilen bilgilerle giriş yapılabilir.
    const giris = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: govde.kullanici_adi, sifre: govde.sifre },
    });
    expect(giris.status()).toBe(200);
    const oturum = (await giris.json()) as OturumDto;
    expect(oturum).toMatchObject({ rol: 'ogrenci', ogrenci_id: ogrenci.ogrenci_id });
  });

  test('TC-04.58 [N] öğrenci kaydı: öğrenci numarası çakışması 409 verir ve kullanıcı satırı kalmaz (atomiklik, AC-25.3)', async ({
    request,
    veri,
  }) => {
    const { govde } = await ogrenciKaydet(request);
    const cakisan = { ...yeniOgrenciGovdesi(), ogrenci_no: govde.ogrenci_no };

    const yanit = await request.post('/api/v1/ogrenciler', { data: cakisan });

    await expectTemizHata(yanit, {
      durum: 409,
      kod: 'BENZERSIZ_CAKISMA',
      alan: { ad: 'ogrenci_no', mesaj: 'zaten kayıtlı' },
    });
    // Kullanıcı adı ilk adımda eklenmişti; ogrenci_no çakışınca işlem geri alınmalıdır (yarım kayıt yok).
    const kalan = await veri.tek<{ n: number }>(
      'SELECT count(*)::int AS n FROM kullanici WHERE kullanici_adi = $1',
      [cakisan.kullanici_adi],
    );
    expect(kalan.n).toBe(0);
  });

  test('TC-04.58 [N] öğrenci kaydı: rol ve koordinator_id gövdede kabul edilmez (mass assignment kapalı, İK-33)', async ({
    request,
  }) => {
    const yanit = await request.post('/api/v1/ogrenciler', {
      data: { ...yeniOgrenciGovdesi(), rol: 'koordinator', koordinator_id: 1 },
    });

    await expectTemizHata(yanit, {
      durum: 422,
      kod: 'DOGRULAMA_HATASI',
      alan: { ad: 'rol', mesaj: 'kabul edilmez' },
    });
  });
});
