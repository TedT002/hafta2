// Firma veri erişimi: yalnızca SQL. İş kuralı, transaction sınırı ve hata
// mesajı servis katmanındadır; buradaki fonksiyonlar verilen `db` ile çalışır.
import { query, queryOne, type Queryable } from '../../db/query.js';
import { buildSetClause } from '../../db/sql-helpers.js';

export interface FirmaRow {
  firma_id: number;
  kullanici_id: number;
  ad: string;
  sehir: string | null;
  web_sitesi: string | null;
  aciklama: string | null;
  sektor_id: number | null;
  sektor_ad: string | null;
  aktif_mi: boolean;
}

export interface SektorRow {
  sektor_id: number;
  ad: string;
  aciklama: string | null;
}

export interface FirmaKilitRow {
  firma_id: number;
  kullanici_id: number;
  aktif_mi: boolean;
}

export interface FirmaProfilPatch {
  ad?: string;
  sehir?: string | null;
  web_sitesi?: string | null;
  aciklama?: string | null;
  sektor_id?: number;
}

export interface ListFirmalarParams {
  limit: number;
  offset: number;
  aktif?: boolean;
}

export interface InsertKullaniciParams {
  kullanici_adi: string;
  eposta: string;
  sifre_hash: string;
}

export interface InsertFirmaParams {
  kullanici_id: number;
  ad: string;
  sehir: string | null;
  web_sitesi: string | null;
  aciklama: string | null;
}

// PATCH'te SET'e girebilecek alanlar → sütun adları. Anahtar burada yoksa SET'e
// giremez; sütun adı hiçbir zaman istekten alınmaz.
const FIRMA_PROFIL_SUTUNLARI = {
  ad: 'ad',
  sehir: 'sehir',
  web_sitesi: 'web_sitesi',
  aciklama: 'aciklama',
  sektor_id: 'sektor_id',
} as const;

// aktif_mi kullanici tablosundadır (firma hesabının durumu). sektor LEFT JOIN:
// sektör kayıttan sonra seçildiği için NULL olabilir. sifre_hash, kullanici_adi
// ve eposta bilinçli olarak seçilmez (NFR-09).
const FIRMA_SELECT = `
  SELECT f.firma_id,
         f.kullanici_id,
         f.ad,
         f.sehir,
         f.web_sitesi,
         f.aciklama,
         f.sektor_id,
         s.ad AS sektor_ad,
         k.aktif_mi
    FROM firma AS f
    JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
    LEFT JOIN sektor AS s ON s.sektor_id = f.sektor_id`;

const FIND_FIRMA_BY_ID_SQL =
  FIRMA_SELECT +
  `
   WHERE f.firma_id = $1`;

// Opsiyonel filtre sabit SQL'de "$n IS NULL OR ..." biçimindedir: metin hiç
// değişmez, filtre yalnızca parametre ile açılır/kapanır. node-pg adsız
// hazırlanmış ifade kullandığı için plan gerçek değerle yapılır; NULL dalı
// planlamada elenir. Filtre $1'dir; liste sorgusunda limit/offset sondadır,
// böylece aynı filtre metni sayım sorgusunda da kullanılır.
const FIRMA_FILTRE = `
   WHERE ($1::boolean IS NULL OR k.aktif_mi = $1)`;

const LIST_FIRMALAR_SQL =
  FIRMA_SELECT +
  FIRMA_FILTRE +
  `
   ORDER BY f.ad ASC, f.firma_id ASC
   LIMIT $2 OFFSET $3`;

const COUNT_FIRMALAR_SQL =
  `
  SELECT count(*)::int AS toplam
    FROM firma AS f
    JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id` + FIRMA_FILTRE;

const INSERT_KULLANICI_SQL = `
  INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol, aktif_mi, sifre_degistirilmeli)
  VALUES ($1, $2, $3, 'firma', TRUE, FALSE)
  RETURNING kullanici_id`;

const INSERT_FIRMA_SQL = `
  INSERT INTO firma (kullanici_id, ad, sehir, web_sitesi, aciklama)
  VALUES ($1, $2, $3, $4, $5)
  RETURNING firma_id`;

// FOR UPDATE OF f, k: pasifleştirme süresince aynı firmaya gelen ikinci
// pasifleştirme/aktifleştirme beklesin; k satırı zaten güncellenecek.
const LOCK_FIRMA_SQL = `
  SELECT f.firma_id,
         f.kullanici_id,
         k.aktif_mi
    FROM firma AS f
    JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
   WHERE f.firma_id = $1
     FOR UPDATE OF f, k`;

const SET_KULLANICI_AKTIF_SQL = `
  UPDATE kullanici
     SET aktif_mi = $2
   WHERE kullanici_id = $1`;

// Aktifleştirme TEK ifadedir: firma→kullanıcı eşlemesi alt sorguyla çözülür. Neden?
// Önce SELECT, sonra UPDATE yapılırsa iki ifade arasında firma/kullanıcı durumu
// değişebilir (gereksiz yarış penceresi + fazladan gidiş-dönüş). RETURNING boş dönerse firma yoktur.
// Pasifleştirme FOR UPDATE ile aynı kullanıcı satırını kilitlediği için bu UPDATE onun bitmesini bekler.
// onceki: UPDATE'ten ÖNCEKİ aktif_mi değeri (denetim izi yalnızca gerçek değişikliği kaydeder). Aynı ifadede
// FOR UPDATE ile okunduğu için başka bir oturumun araya girip değeri değiştirmesi mümkün değildir.
const AKTIFLESTIR_FIRMA_SQL = `
  UPDATE kullanici AS k
     SET aktif_mi = TRUE
    FROM (SELECT kullanici_id, aktif_mi AS onceki
            FROM kullanici
           WHERE kullanici_id = (SELECT kullanici_id FROM firma WHERE firma_id = $1)
             FOR UPDATE) AS o
   WHERE k.kullanici_id = o.kullanici_id
  RETURNING o.onceki`;

// Pozisyon modülü henüz olmadığı için pozisyon/başvuru SQL'i burada durur
// (sözleşme 4.1.6 ve 10.1 madde 8); pozisyon repository'si yazılınca taşınır.
// İK-49 + İK-48: yalnızca aktif olanlar kapatılır; firma_id araması
// uq_pozisyon_firma_baslik indeksinin ilk sütununu kullanır.
const PASIFLESTIR_POZISYONLAR_SQL = `
  UPDATE pozisyon
     SET aktif_mi = FALSE
   WHERE firma_id = $1
     AND aktif_mi
  RETURNING pozisyon_id`;

// İK-48: firmanın tüm pozisyonlarındaki beklemede başvurular reddedilir
// (yalnızca az önce kapatılanlar değil; sözleşme 4.1.6 adım 5). Sayı CTE ile
// alınır; etkilenen satırların kimliklerini istemciye taşımaya gerek yoktur.
const REDDET_BEKLEMEDE_BASVURULAR_SQL = `
  WITH reddedilen AS (
    UPDATE basvuru AS b
       SET durum          = 'ret',
           karar_tarihi   = now(),
           karar_aciklama = 'Pozisyon kapatıldı'
      FROM pozisyon AS p
     WHERE p.pozisyon_id = b.pozisyon_id
       AND p.firma_id    = $1
       AND b.durum       = 'beklemede'
    RETURNING b.basvuru_id
  )
  SELECT count(*)::int AS adet
    FROM reddedilen`;

const LIST_SEKTORLER_SQL = `
  SELECT sektor_id,
         ad,
         aciklama
    FROM sektor
   ORDER BY ad ASC, sektor_id ASC`;

export function findFirmaById(db: Queryable, id: number): Promise<FirmaRow | null> {
  return queryOne<FirmaRow>(db, FIND_FIRMA_BY_ID_SQL, [id]);
}

export async function listFirmalar(
  db: Queryable,
  params: ListFirmalarParams,
): Promise<{ rows: FirmaRow[]; toplam: number }> {
  const aktif = params.aktif ?? null;
  const rows = await query<FirmaRow>(db, LIST_FIRMALAR_SQL, [aktif, params.limit, params.offset]);
  const sayim = await queryOne<{ toplam: number }>(db, COUNT_FIRMALAR_SQL, [aktif]);
  return { rows, toplam: sayim?.toplam ?? 0 };
}

export async function insertKullanici(
  db: Queryable,
  params: InsertKullaniciParams,
): Promise<{ kullanici_id: number }> {
  const row = await queryOne<{ kullanici_id: number }>(db, INSERT_KULLANICI_SQL, [
    params.kullanici_adi,
    params.eposta,
    params.sifre_hash,
  ]);
  // RETURNING'li INSERT ya satır döner ya hata fırlatır.
  if (row === null) {
    throw new Error('insertKullanici: INSERT satır döndürmedi');
  }
  return row;
}

export async function insertFirma(
  db: Queryable,
  params: InsertFirmaParams,
): Promise<{ firma_id: number }> {
  const row = await queryOne<{ firma_id: number }>(db, INSERT_FIRMA_SQL, [
    params.kullanici_id,
    params.ad,
    params.sehir,
    params.web_sitesi,
    params.aciklama,
  ]);
  if (row === null) {
    throw new Error('insertFirma: INSERT satır döndürmedi');
  }
  return row;
}

export async function updateFirmaProfil(
  db: Queryable,
  id: number,
  patch: FirmaProfilPatch,
): Promise<boolean> {
  // $1 firma_id'dir; SET parametreleri $2'den başlar.
  const set = buildSetClause(patch, FIRMA_PROFIL_SUTUNLARI, 2);
  const sql = 'UPDATE firma SET ' + set.clause + ' WHERE firma_id = $1 RETURNING firma_id';
  const rows = await query<{ firma_id: number }>(db, sql, [id, ...set.values]);
  return rows.length > 0;
}

export function lockFirma(db: Queryable, id: number): Promise<FirmaKilitRow | null> {
  return queryOne<FirmaKilitRow>(db, LOCK_FIRMA_SQL, [id]);
}

export async function setKullaniciAktif(
  db: Queryable,
  kullanici_id: number,
  aktif: boolean,
): Promise<void> {
  await query(db, SET_KULLANICI_AKTIF_SQL, [kullanici_id, aktif]);
}

// Firma varsa hesabını aktif eder: önceden pasifse 'degisti', zaten aktifse 'ayni'; firma yoksa 'yok'.
export type AktiflestirmeSonucu = 'yok' | 'degisti' | 'ayni';

export async function aktiflestirFirma(
  db: Queryable,
  firma_id: number,
): Promise<AktiflestirmeSonucu> {
  const rows = await query<{ onceki: boolean }>(db, AKTIFLESTIR_FIRMA_SQL, [firma_id]);
  const satir = rows[0];
  if (satir === undefined) return 'yok';
  return satir.onceki ? 'ayni' : 'degisti';
}

export async function pasiflestirPozisyonlar(db: Queryable, firma_id: number): Promise<number[]> {
  const rows = await query<{ pozisyon_id: number }>(db, PASIFLESTIR_POZISYONLAR_SQL, [firma_id]);
  return rows.map((r) => r.pozisyon_id);
}

export async function reddetBeklemedeBasvurular(db: Queryable, firma_id: number): Promise<number> {
  const row = await queryOne<{ adet: number }>(db, REDDET_BEKLEMEDE_BASVURULAR_SQL, [firma_id]);
  return row?.adet ?? 0;
}

export function listSektorler(db: Queryable): Promise<SektorRow[]> {
  return query<SektorRow>(db, LIST_SEKTORLER_SQL);
}
