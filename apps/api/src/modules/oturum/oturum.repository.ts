import type { Queryable } from '../../db/query.js';
import { query, queryOne } from '../../db/query.js';
import type { Rol } from './aktor.js';

// Tüm SQL sabittir; kullanıcı girdisi yalnızca parametreyle gider (crud-api 3.3).
// Süre karşılaştırmaları veri tabanı now() değeriyle yapılır: uygulama ve veri tabanı saati ayrışmaz.

export const BOSTA_KALMA_DAKIKA = 30;
export const SON_ERISIM_KISMA_SANIYE = 60;
export const KULLANICI_BASINA_OTURUM = 10;

export interface OturumSatiri {
  kullanici_id: number;
  rol: Rol;
  ogrenci_id: number | null;
  firma_id: number | null;
  koordinator_id: number | null;
  sifre_degistirilmeli: boolean;
  gorunen_ad: string;
  son_kullanma: Date;
  erisim_eski: boolean;
}

// Çözümleme sorgusu (sözleşme 4.3): oturum ⋈ kullanici ⋈ profil, tek gidiş.
// aktif_mi koşulu trigger'a EK güvencedir (trigger doğrudan SQL ile devre dışı bırakılsa bile pasif hesap geçmez).
const OTURUM_COZUMLE_SQL = `
  SELECT k.kullanici_id,
         k.rol,
         k.sifre_degistirilmeli,
         os.ogrenci_id,
         f.firma_id,
         ko.koordinator_id,
         COALESCE(ko.ad || ' ' || ko.soyad, os.ad || ' ' || os.soyad, f.ad) AS gorunen_ad,
         o.son_kullanma,
         (o.son_erisim < now() - make_interval(secs => $2)) AS erisim_eski
    FROM oturum AS o
    JOIN kullanici AS k ON k.kullanici_id = o.kullanici_id
    LEFT JOIN ogrenci AS os ON os.kullanici_id = k.kullanici_id
    LEFT JOIN firma AS f ON f.kullanici_id = k.kullanici_id
    LEFT JOIN koordinator AS ko ON ko.kullanici_id = k.kullanici_id
   WHERE o.token_hash = $1
     AND o.son_kullanma > now()
     AND o.son_erisim > now() - make_interval(mins => $3)
     AND k.aktif_mi
`;

export async function oturumCozumle(
  db: Queryable,
  tokenHash: Buffer,
): Promise<OturumSatiri | null> {
  const satir = await queryOne<OturumSatiri>(db, OTURUM_COZUMLE_SQL, [
    tokenHash,
    SON_ERISIM_KISMA_SANIYE,
    BOSTA_KALMA_DAKIKA,
  ]);
  return satir === null ? null : { ...satir, son_kullanma: new Date(satir.son_kullanma) };
}

// Kısma: her istekte yazma yapılmaz; yalnızca 60 saniyeden eski son_erisim güncellenir.
export async function sonErisimiGuncelle(db: Queryable, tokenHash: Buffer): Promise<void> {
  await query(
    db,
    `UPDATE oturum
        SET son_erisim = now()
      WHERE token_hash = $1
        AND son_erisim < now() - make_interval(secs => $2)`,
    [tokenHash, SON_ERISIM_KISMA_SANIYE],
  );
}

export async function oturumOlustur(
  db: Queryable,
  tokenHash: Buffer,
  kullaniciId: number,
  mutlakSureSaniye: number,
): Promise<Date> {
  const satir = await queryOne<{ son_kullanma: Date }>(
    db,
    `INSERT INTO oturum (token_hash, kullanici_id, son_kullanma)
     VALUES ($1, $2, now() + make_interval(secs => $3))
     RETURNING son_kullanma`,
    [tokenHash, kullaniciId, mutlakSureSaniye],
  );
  if (satir === null) throw new Error('oturumOlustur: satır döndürülmedi');
  // Havuz zaman damgası ayrıştırıcısı Date yerine metin döndürebilir; tek noktada Date'e çevrilir.
  return new Date(satir.son_kullanma);
}

export async function oturumSil(db: Queryable, tokenHash: Buffer): Promise<void> {
  await query(db, 'DELETE FROM oturum WHERE token_hash = $1', [tokenHash]);
}

export async function kullanicininTumOturumlariniSil(
  db: Queryable,
  kullaniciId: number,
): Promise<void> {
  await query(db, 'DELETE FROM oturum WHERE kullanici_id = $1', [kullaniciId]);
}

// Başarılı her girişte çağrılır (ayrı zamanlayıcı yok): mutlak süresi dolmuş veya boşta süresi aşılmış satırlar.
export async function suresiDolanlariTemizle(db: Queryable): Promise<void> {
  await query(
    db,
    `DELETE FROM oturum
      WHERE son_kullanma <= now()
         OR son_erisim <= now() - make_interval(mins => $1)`,
    [BOSTA_KALMA_DAKIKA],
  );
}

// Kullanıcı satırı kilitlenir: aynı kullanıcının eşzamanlı iki girişi sayımı birlikte aşamaz.
// NO KEY UPDATE: kullanıcıya bağlı FK eklemelerini (oturum INSERT'i dahil) engellemeyen en zayıf yazma kilidi.
export async function kullaniciOturumlariniKilitle(
  db: Queryable,
  kullaniciId: number,
): Promise<void> {
  await query(db, 'SELECT 1 FROM kullanici WHERE kullanici_id = $1 FOR NO KEY UPDATE', [
    kullaniciId,
  ]);
}

export interface KilitliHesap {
  sifre_hash: string;
  aktif_mi: boolean;
}

// Giriş transaction'ında hesabı kilitleyip GÜNCEL durumunu okur (TOCTOU kapatma): bcrypt karşılaştırması
// kilitsiz yapıldığından, arada şifre değişmiş/hesap pasifleşmiş olabilir.
export function hesabiKilitleOku(db: Queryable, kullaniciId: number): Promise<KilitliHesap | null> {
  return queryOne<KilitliHesap>(
    db,
    'SELECT sifre_hash, aktif_mi FROM kullanici WHERE kullanici_id = $1 FOR NO KEY UPDATE',
    [kullaniciId],
  );
}

// Yeni oturum eklenmeden ÖNCE çağrılır: en yeni (enFazla - 1) oturum kalır, gerisi (en eskiler) silinir.
export async function eskiOturumlariSinirla(
  db: Queryable,
  kullaniciId: number,
  enFazla: number,
): Promise<void> {
  await query(
    db,
    `DELETE FROM oturum
      WHERE token_hash IN (
        SELECT token_hash
          FROM oturum
         WHERE kullanici_id = $1
         ORDER BY olusturma_tarihi DESC, token_hash
        OFFSET $2
      )`,
    [kullaniciId, enFazla - 1],
  );
}

export interface GirisKullanicisi {
  kullanici_id: number;
  sifre_hash: string;
  aktif_mi: boolean;
}

// Şemadaki indeks ifadesiyle (uq_kullanici_kullanici_adi) AYNI ifade: indeks kullanılır, büyük/küçük harf duyarsız eşleşir.
export function girisKullanicisiBul(
  db: Queryable,
  kullaniciAdi: string,
): Promise<GirisKullanicisi | null> {
  return queryOne<GirisKullanicisi>(
    db,
    `SELECT kullanici_id, sifre_hash, aktif_mi
       FROM kullanici
      WHERE lower(kullanici_adi COLLATE "und-x-icu") = lower($1 COLLATE "und-x-icu")`,
    [kullaniciAdi],
  );
}

export async function ortakOzetliBaskaHesapVarMi(
  db: Queryable,
  sifreHash: string,
  kullaniciId: number,
): Promise<boolean> {
  const satir = await queryOne<{ var: boolean }>(
    db,
    `SELECT EXISTS (
       SELECT 1 FROM kullanici WHERE sifre_hash = $1 AND kullanici_id <> $2
     ) AS var`,
    [sifreHash, kullaniciId],
  );
  return satir?.var === true;
}

// Başlangıç denetimi (sözleşme 4.9): iki hesap aynı bcrypt özetini taşıyorsa demo seed'i yüklüdür.
export async function ortakOzetVarMi(db: Queryable): Promise<boolean> {
  const satir = await queryOne<{ var: boolean }>(
    db,
    `SELECT EXISTS (
       SELECT 1 FROM kullanici GROUP BY sifre_hash HAVING count(*) > 1
     ) AS var`,
  );
  return satir?.var === true;
}

export interface ProfilSatiri {
  kullanici_id: number;
  rol: Rol;
  sifre_degistirilmeli: boolean;
  ogrenci_id: number | null;
  firma_id: number | null;
  koordinator_id: number | null;
  gorunen_ad: string;
}

export function profilGetir(db: Queryable, kullaniciId: number): Promise<ProfilSatiri | null> {
  return queryOne<ProfilSatiri>(
    db,
    `SELECT k.kullanici_id,
            k.rol,
            k.sifre_degistirilmeli,
            os.ogrenci_id,
            f.firma_id,
            ko.koordinator_id,
            COALESCE(ko.ad || ' ' || ko.soyad, os.ad || ' ' || os.soyad, f.ad) AS gorunen_ad
       FROM kullanici AS k
       LEFT JOIN ogrenci AS os ON os.kullanici_id = k.kullanici_id
       LEFT JOIN firma AS f ON f.kullanici_id = k.kullanici_id
       LEFT JOIN koordinator AS ko ON ko.kullanici_id = k.kullanici_id
      WHERE k.kullanici_id = $1`,
    [kullaniciId],
  );
}

export function sifreHashiniOku(db: Queryable, kullaniciId: number): Promise<string | null> {
  return queryOne<{ sifre_hash: string }>(
    db,
    'SELECT sifre_hash FROM kullanici WHERE kullanici_id = $1 AND aktif_mi',
    [kullaniciId],
  ).then((satir) => satir?.sifre_hash ?? null);
}

// Karşılaştır-ve-değiştir: doğrulanan özet hâlâ güncelse yazar. bcrypt işlemi transaction DIŞINDA
// yapıldığından (bağlantı tutulmaz) bu koşul, aradaki eşzamanlı şifre değişimini yakalar.
export async function sifreyiGuncelle(
  db: Queryable,
  kullaniciId: number,
  eskiHash: string,
  yeniHash: string,
): Promise<boolean> {
  const satirlar = await query<{ kullanici_id: number }>(
    db,
    `UPDATE kullanici
        SET sifre_hash = $3, sifre_degistirilmeli = FALSE
      WHERE kullanici_id = $1 AND sifre_hash = $2 AND aktif_mi
      RETURNING kullanici_id`,
    [kullaniciId, eskiHash, yeniHash],
  );
  return satirlar.length === 1;
}
