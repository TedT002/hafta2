// Oturum uç noktaları uçtan uca: giriş (FR-01) ve şifre değiştirme (FR-03).
// Gerçek HTTP + gerçek PostgreSQL. Şifre değiştiren test KENDİ öğrencisini kaydeder (seed hesapları bozulmaz).
//
// Not (hız sınırı): kullanıcı başına 15 dk'da 5 giriş sınırı sabittir. Her test, çalışma anında seçilen
// ya da yeni oluşturulan hesapları kullanır ve hesap başına en fazla 4 giriş yapar.
import { ogrenciKaydet, type OturumDto } from '../destek/akis.js';
import { expectTemizHata } from '../destek/hata.js';
import { parolaAta, type SeedRolu } from '../destek/oturum.js';
import { expect, test } from '../destek/test.js';

const YASAKLI = ['kullanici_adi', 'eposta', 'sifre', 'sifre_hash', 'token', 'oturum_token'];

test.describe('Giriş (FR-01)', () => {
  test('TC-01.50 [P] giriş: doğru kullanıcı adı ve şifre rolüne ait ana sayfaya yönlendirir (AC-01.1)', async ({
    request,
    veri,
  }) => {
    // Her rol için: yanıt rolü ve rolüne ait profil kimliğini taşır; diğer profil kimlikleri null'dır.
    const roller: { rol: SeedRolu; alan: 'firma_id' | 'ogrenci_id' | 'koordinator_id' }[] = [
      { rol: 'firma', alan: 'firma_id' },
      { rol: 'ogrenci', alan: 'ogrenci_id' },
      { rol: 'koordinator', alan: 'koordinator_id' },
    ];
    for (const { rol, alan } of roller) {
      const profilId = await veri.aktifProfilSec(rol, 'DESC');
      const giris = await parolaAta(rol, profilId);

      const yanit = await request.post('/api/v1/oturum/giris', {
        data: { kullanici_adi: giris.kullaniciAdi, sifre: giris.sifre },
      });

      expect(yanit.status(), `${rol} girişi`).toBe(200);
      const dto = (await yanit.json()) as OturumDto;
      expect(dto.rol).toBe(rol);
      expect(dto[alan]).toBe(profilId);
      for (const diger of ['firma_id', 'ogrenci_id', 'koordinator_id'] as const) {
        if (diger !== alan) expect(dto[diger], `${rol} için ${diger} null olmalı`).toBeNull();
      }
      expect(dto.sifre_degistirilmeli).toBe(false);
      expect(dto.csrf_token.length).toBeGreaterThanOrEqual(40);
      // Parola, hash, kullanıcı adı ve e-posta yanıtta yok (NFR-09).
      for (const yasakli of YASAKLI) expect(dto).not.toHaveProperty(yasakli);
      // Kimlik bilgisi taşıyan yanıt önbelleğe alınmaz; oturum çerezi HttpOnly'dir.
      expect(yanit.headers()['cache-control']).toBe('no-store');
      expect(yanit.headers()['set-cookie'] ?? '').toMatch(/HttpOnly/i);

      // Çerez bağlamda saklıdır: /oturum/ben aynı oturumu (aynı csrf_token) döner.
      const ben = await request.get('/api/v1/oturum/ben');
      expect(ben.status()).toBe(200);
      expect(await ben.json()).toMatchObject({ rol, csrf_token: dto.csrf_token });
    }
  });

  test('TC-01.51 [N] giriş: yanlış şifre genel hata mesajı verir; hangi alanın yanlış olduğu belirtilmez (AC-01.2)', async ({
    request,
    veri,
  }) => {
    const ogrenciId = await veri.aktifProfilSec('ogrenci', 'ASC');
    const giris = await parolaAta('ogrenci', ogrenciId);

    // (a) Var olan kullanıcı + yanlış şifre.
    const yanlisSifre = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: giris.kullaniciAdi, sifre: `${giris.sifre}-yanlis` },
    });
    const a = await expectTemizHata(yanlisSifre, {
      durum: 401,
      kod: 'GIRIS_BASARISIZ',
      mesajIcerir: 'Kullanıcı adı veya şifre hatalı',
    });
    // Alan ayrımı yok: alanlar boştur.
    expect(a.alanlar).toEqual({});
    // Başarısız girişte çerez atanmaz.
    expect(yanlisSifre.headers()['set-cookie']).toBeUndefined();

    // (b) Olmayan kullanıcı: yanıt gövdesi (a) ile BİREBİR aynıdır; kullanıcı varlığı sızmaz.
    const olmayan = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: 'e2e-olmayan-kullanici', sifre: 'RastgeleSifre123' },
    });
    const b = await expectTemizHata(olmayan, { durum: 401, kod: 'GIRIS_BASARISIZ' });
    expect(b).toEqual(a);

    // Başarısız denemelerden sonra doğru şifre hâlâ çalışır (hesap kilitlenmez).
    const dogru = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: giris.kullaniciAdi, sifre: giris.sifre },
    });
    expect(dogru.status()).toBe(200);
  });

  test('TC-01.52 [N] giriş: pasif hesap doğru bilgilerle reddedilir; pasif olduğu sızdırılmaz (AC-01.3, İK-45)', async ({
    request,
    veri,
  }) => {
    // Seed'deki pasif firma hesabı (maviufuk). Parola bilinen rastgele değerle atanır: bilgiler DOĞRU.
    const pasif = await veri.tek<{ firma_id: number }>(
      `SELECT f.firma_id FROM firma f JOIN kullanici k ON k.kullanici_id = f.kullanici_id
        WHERE NOT k.aktif_mi ORDER BY f.firma_id LIMIT 1`,
    );
    const giris = await parolaAta('firma', pasif.firma_id);

    const yanit = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: giris.kullaniciAdi, sifre: giris.sifre },
    });

    const govde = await expectTemizHata(yanit, {
      durum: 401,
      kod: 'GIRIS_BASARISIZ',
      mesajIcerir: 'Kullanıcı adı veya şifre hatalı',
    });
    // "Hesap pasif" bilgisi sızmaz: yanıt, yanlış şifre yanıtıyla aynıdır.
    const yanlis = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: giris.kullaniciAdi, sifre: `${giris.sifre}-yanlis` },
    });
    expect(await expectTemizHata(yanlis, { durum: 401, kod: 'GIRIS_BASARISIZ' })).toEqual(govde);
    expect(yanit.headers()['set-cookie']).toBeUndefined();
  });
});

test.describe('Şifre değiştirme (FR-03)', () => {
  test('TC-03.50 [P] şifre değiştirme: doğru/yanlış mevcut şifre, kısa ve eşleşmeyen şifre, hash saklama, eski oturumların düşmesi (AC-02.1–02.4)', async ({
    request,
    girisYapanBaglam,
    veri,
  }) => {
    // Arrange: izole öğrenci (seed hesapları bozulmaz) ve iki ayrı oturum.
    const { govde, ogrenci } = await ogrenciKaydet(request);
    const oturum = await girisYapanBaglam({
      kullaniciAdi: govde.kullanici_adi,
      sifre: govde.sifre,
    });
    const digerOturum = await girisYapanBaglam({
      kullaniciAdi: govde.kullanici_adi,
      sifre: govde.sifre,
    });
    const yeniSifre = `${govde.sifre}-Yeni1`;
    const yol = '/api/v1/oturum/sifre-degistir';

    const oncekiHash = (
      await veri.tek<{ sifre_hash: string }>(
        'SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1',
        [ogrenci.kullanici_id],
      )
    ).sifre_hash;

    // AC-02.2: yanlış mevcut şifre reddedilir.
    await expectTemizHata(
      await oturum.post(yol, {
        data: {
          mevcut_sifre: 'yanlis-mevcut-sifre',
          yeni_sifre: yeniSifre,
          yeni_sifre_tekrar: yeniSifre,
        },
      }),
      {
        durum: 422,
        kod: 'DOGRULAMA_HATASI',
        alan: { ad: 'mevcut_sifre', mesaj: 'Mevcut şifre hatalı' },
      },
    );
    // AC-02.3: 8 karakterden kısa yeni şifre.
    await expectTemizHata(
      await oturum.post(yol, {
        data: { mevcut_sifre: govde.sifre, yeni_sifre: 'kisa1', yeni_sifre_tekrar: 'kisa1' },
      }),
      { durum: 422, kod: 'DOGRULAMA_HATASI', alan: { ad: 'yeni_sifre' } },
    );
    // AC-02.3: eşleşmeyen tekrar.
    await expectTemizHata(
      await oturum.post(yol, {
        data: {
          mevcut_sifre: govde.sifre,
          yeni_sifre: yeniSifre,
          yeni_sifre_tekrar: `${yeniSifre}x`,
        },
      }),
      {
        durum: 422,
        kod: 'DOGRULAMA_HATASI',
        alan: { ad: 'yeni_sifre_tekrar', mesaj: 'Şifreler eşleşmiyor' },
      },
    );
    // Yeni şifre mevcutla aynı olamaz.
    await expectTemizHata(
      await oturum.post(yol, {
        data: {
          mevcut_sifre: govde.sifre,
          yeni_sifre: govde.sifre,
          yeni_sifre_tekrar: govde.sifre,
        },
      }),
      { durum: 422, kod: 'DOGRULAMA_HATASI', alan: { ad: 'yeni_sifre' } },
    );

    // Reddedilen denemeler özeti DEĞİŞTİRMEMİŞTİR (hash sabit).
    const reddeSonrasiHash = (
      await veri.tek<{ sifre_hash: string }>(
        'SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1',
        [ogrenci.kullanici_id],
      )
    ).sifre_hash;
    expect(reddeSonrasiHash).toBe(oncekiHash);

    // AC-02.1: doğru mevcut şifre + iki kez aynı yeni şifre → güncellenir; yeni oturum + yeni csrf_token.
    const basari = await oturum.post(yol, {
      data: { mevcut_sifre: govde.sifre, yeni_sifre: yeniSifre, yeni_sifre_tekrar: yeniSifre },
    });
    expect(basari.status()).toBe(200);
    const dto = (await basari.json()) as OturumDto;
    expect(dto.ogrenci_id).toBe(ogrenci.ogrenci_id);
    expect(dto.sifre_degistirilmeli).toBe(false);

    // AC-02.4 (DB kontrolü): yalnızca bcrypt özeti saklanır; düz şifre yoktur ve özet değişmiştir.
    const yeniHash = (
      await veri.tek<{ sifre_hash: string }>(
        'SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1',
        [ogrenci.kullanici_id],
      )
    ).sifre_hash;
    expect(yeniHash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(yeniHash).not.toContain(yeniSifre);
    expect(yeniHash).not.toBe(oncekiHash);

    // Kullanıcının DİĞER oturumları düşer (güvenlik: çalınmış oturum şifre değişimiyle ölür).
    expect((await digerOturum.get('/api/v1/oturum/ben')).status()).toBe(401);
    // Eski şifreyle giriş artık yapılamaz; yenisiyle yapılır.
    const eski = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: govde.kullanici_adi, sifre: govde.sifre },
    });
    expect(eski.status()).toBe(401);
    const yeni = await request.post('/api/v1/oturum/giris', {
      data: { kullanici_adi: govde.kullanici_adi, sifre: yeniSifre },
    });
    expect(yeni.status()).toBe(200);
  });
});
