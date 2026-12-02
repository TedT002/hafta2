import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { Pool } from 'pg';
import { logger } from '../../config/logger.js';
import { withTransaction } from '../../db/query.js';
import {
  dogrulamaHatasi,
  eszamanliIslem,
  girisBasarisiz,
  kimlikDogrulanmadi,
} from '../../errors/app-error.js';
import { islemde } from '../../errors/pg-error-map.js';
import { MESAJ } from '../../errors/messages.js';
import type { Aktor, OturumBilgisi, Rol } from './aktor.js';
import { SURE_MUTLAK_SANIYE } from './cerez.js';
import {
  KULLANICI_BASINA_OTURUM,
  eskiOturumlariSinirla,
  girisKullanicisiBul,
  hesabiKilitleOku,
  kullanicininTumOturumlariniSil,
  oturumOlustur,
  oturumSil,
  ortakOzetliBaskaHesapVarMi,
  profilGetir,
  sifreHashiniOku,
  sifreyiGuncelle,
  suresiDolanlariTemizle,
} from './oturum.repository.js';
import type { GirisGovde, SifreDegistirGovde } from './oturum.schemas.js';
import { csrfTokenTuret, tokenOzeti, tokenUret } from './token.js';

// Oturum yanıtı (docs/api/kimlik-ve-yetki-api.md 5.1). kullanici_adi, eposta ve sifre_hash
// bilerek YOK (NFR-09).
export interface OturumDTO {
  kullanici_id: number;
  rol: Rol;
  gorunen_ad: string;
  ogrenci_id: number | null;
  firma_id: number | null;
  koordinator_id: number | null;
  sifre_degistirilmeli: boolean;
  son_kullanma: string;
  csrf_token: string;
}

export interface YeniOturum {
  dto: OturumDTO;
  // Çereze yazılacak ham token. Yalnızca bu dönüş değerinde bulunur; loglanmaz, DB'ye yazılmaz.
  token: string;
  kalanSaniye: number;
}

export interface OturumServisAyarlari {
  pool: Pool;
  bcryptTurSayisi: number;
  demoHesapKorumasi?: boolean;
  // Test edilebilirlik için enjekte edilebilir (sabit süreli yolun sınanması).
  karsilastir?: (sifre: string, ozet: string) => Promise<boolean>;
  hashle?: (sifre: string, tur: number) => Promise<string>;
}

export interface OturumServisi {
  giris(girdi: GirisGovde, eskiTokenHash: Buffer | undefined): Promise<YeniOturum>;
  cikis(tokenHash: Buffer): Promise<void>;
  ben(aktor: Aktor, oturum: OturumBilgisi): OturumDTO;
  sifreDegistir(aktor: Aktor, girdi: SifreDegistirGovde): Promise<YeniOturum>;
}

export function oturumDtoOlustur(
  aktor: Aktor,
  gorunenAd: string,
  sonKullanma: Date,
  csrfToken: string,
): OturumDTO {
  return {
    kullanici_id: aktor.kullanici_id,
    rol: aktor.rol,
    gorunen_ad: gorunenAd,
    ogrenci_id: aktor.ogrenci_id,
    firma_id: aktor.firma_id,
    koordinator_id: aktor.koordinator_id,
    sifre_degistirilmeli: aktor.sifre_degistirilmeli,
    son_kullanma: sonKullanma.toISOString(),
    csrf_token: csrfToken,
  };
}

export function createOturumService(ayarlar: OturumServisAyarlari): OturumServisi {
  const { pool, bcryptTurSayisi } = ayarlar;
  const demoKorumasi = ayarlar.demoHesapKorumasi === true;
  const karsilastir = ayarlar.karsilastir ?? ((sifre, ozet) => bcrypt.compare(sifre, ozet));
  const hashle = ayarlar.hashle ?? ((sifre, tur) => bcrypt.hash(sifre, tur));

  // Sahte özet: kullanıcı yokken de bcrypt karşılaştırması yapılır; "kullanıcı yok", "şifre yanlış" ve
  // "hesap pasif" yanıt süreleri ayırt edilemez (kullanıcı adı numaralandırma). Gerçek hesaplarla AYNI maliyette
  // üretilir (bcryptTurSayisi) ve süreç başında bir kez hazırlanır; rastgele girdi hiçbir parolayla eşleşmez.
  const sahteOzet: Promise<string> = hashle(randomBytes(24).toString('hex'), bcryptTurSayisi);
  // İlk kullanımda yeniden fırlar; burada yalnızca "işlenmemiş reddedilme" uyarısı bastırılır.
  sahteOzet.catch(() => undefined);

  // Oturumu yazar ve DTO'yu üretir. Çağıran transaction içinde olmalıdır.
  async function oturumYaz(
    client: Parameters<typeof oturumOlustur>[0],
    kullaniciId: number,
  ): Promise<YeniOturum> {
    const profil = await profilGetir(client, kullaniciId);
    if (profil === null) throw kimlikDogrulanmadi();
    const token = tokenUret();
    const sonKullanma = await oturumOlustur(
      client,
      tokenOzeti(token),
      kullaniciId,
      SURE_MUTLAK_SANIYE,
    );
    const aktor: Aktor = {
      kullanici_id: profil.kullanici_id,
      rol: profil.rol,
      ogrenci_id: profil.ogrenci_id,
      firma_id: profil.firma_id,
      koordinator_id: profil.koordinator_id,
      sifre_degistirilmeli: profil.sifre_degistirilmeli,
    };
    return {
      dto: oturumDtoOlustur(aktor, profil.gorunen_ad, sonKullanma, csrfTokenTuret(token)),
      token,
      kalanSaniye: SURE_MUTLAK_SANIYE,
    };
  }

  return {
    async giris(girdi, eskiTokenHash) {
      const kullanici = await girisKullanicisiBul(pool, girdi.kullanici_adi);
      // Kullanıcı bulunmasa da bcrypt çalışır (sahte özet).
      const ozet = kullanici?.sifre_hash ?? (await sahteOzet);
      const eslesti = await karsilastir(girdi.sifre, ozet);

      if (kullanici === null || !eslesti || !kullanici.aktif_mi) {
        throw girisBasarisiz();
      }

      // Demo koruması: parola doğru ama özet başka bir hesapla ortaksa seed hesabıdır.
      // Kullanıcı adı log'a yazılmaz.
      if (demoKorumasi && (await ortakOzetliBaskaHesapVarMi(pool, ozet, kullanici.kullanici_id))) {
        logger.warn('Demo hesabıyla giriş denemesi reddedildi (ortak parola özeti)');
        throw girisBasarisiz();
      }

      const kullaniciId = kullanici.kullanici_id;
      return islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          // Kilit + GÜNCEL durum: bcrypt (kilitsiz) ile bu satır arasında şifre değişmiş veya hesap
          // pasifleşmiş olabilir; bu durumda eski parolayla oturum AÇILMAZ.
          const guncel = await hesabiKilitleOku(client, kullaniciId);
          if (guncel === null || !guncel.aktif_mi || guncel.sifre_hash !== ozet) {
            throw girisBasarisiz();
          }
          await suresiDolanlariTemizle(client);
          // Oturum sabitleme engeli: istekteki eski oturum (varsa) bu girişle sonlanır.
          if (eskiTokenHash !== undefined) await oturumSil(client, eskiTokenHash);
          await eskiOturumlariSinirla(client, kullaniciId, KULLANICI_BASINA_OTURUM);
          return oturumYaz(client, kullaniciId);
        }),
      );
    },

    async cikis(tokenHash) {
      await oturumSil(pool, tokenHash);
    },

    ben(aktor, oturum) {
      return oturumDtoOlustur(aktor, oturum.gorunenAd, oturum.sonKullanma, oturum.csrfToken);
    },

    async sifreDegistir(aktor, girdi) {
      const eskiHash = await sifreHashiniOku(pool, aktor.kullanici_id);
      if (eskiHash === null) throw kimlikDogrulanmadi();

      if (!(await karsilastir(girdi.mevcut_sifre, eskiHash))) {
        throw dogrulamaHatasi({ mevcut_sifre: MESAJ.oturum.mevcutSifreHatali });
      }
      if (await karsilastir(girdi.yeni_sifre, eskiHash)) {
        throw dogrulamaHatasi({ yeni_sifre: MESAJ.oturum.yeniSifreAyni });
      }

      // bcrypt transaction DIŞINDA: bağlantı hash hesaplanırken tutulmaz.
      const yeniHash = await hashle(girdi.yeni_sifre, bcryptTurSayisi);

      // Tek transaction (AC-02.4, İK-32): şifre + bayrak, tüm oturumların silinmesi ve yeni oturum birlikte.
      return islemde('guncelleme', () =>
        withTransaction(pool, async (client) => {
          const guncellendi = await sifreyiGuncelle(client, aktor.kullanici_id, eskiHash, yeniHash);
          // Doğrulama ile yazma arasında şifre başka bir istekte değişmiş.
          if (!guncellendi) throw eszamanliIslem();
          await kullanicininTumOturumlariniSil(client, aktor.kullanici_id);
          return oturumYaz(client, aktor.kullanici_id);
        }),
      );
    },
  };
}
