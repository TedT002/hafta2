// Öğrenci yetkinlik kayıtları veri erişimi: yalnızca sabit, parametreli SQL.
// Transaction sınırlarını servis açar; buradaki fonksiyonlar verilen `db` ile çalışır.
import { query, queryOne, type Queryable } from '../../db/query.js';

export type KoordinatorDurum = 'beyan' | 'bekliyor' | 'onaylandi' | 'reddedildi';
export type FirmaDurum = 'yok' | 'onaylandi' | 'reddedildi';

/** Düz satır; iç içe DTO nesnelerini servis oluşturur. Zaman alanları ISO metni gelir. */
export interface KayitRow {
  ogrenci_yetkinlik_id: number;
  ogrenci_id: number;
  ogrenci_no: string;
  ogrenci_ad: string;
  ogrenci_soyad: string;
  ogrenci_bolum: string;
  ogrenci_sinif: number;
  yetkinlik_id: number;
  yetkinlik_ad: string;
  kategori_id: number;
  kategori_ad: string;
  seviye_id: number;
  seviye_ad: string;
  kanit: string | null;
  eklenme_tarihi: string;
  koordinator_durum: KoordinatorDurum;
  koordinator_karar_tarihi: string | null;
  koordinator_aciklama: string | null;
  firma_durum: FirmaDurum;
  onaylayan_firma_id: number | null;
  firma_ad: string | null;
  firma_karar_tarihi: string | null;
  firma_aciklama: string | null;
}

export interface SeviyeRow {
  seviye_id: number;
  ad: string;
  tanim: string;
}

export interface KilitliKayit {
  ogrenci_yetkinlik_id: number;
  koordinator_durum: KoordinatorDurum;
}

// Okuma sorgularının ortak gövdesi: yetkinlik, kategori, seviye, öğrenci ve (varsa) firma adı
// tek JOIN ile gelir. Neden? Listede satır başına ek sorgu (N+1) atılmaz. Metin birleştirme
// yalnızca bu sabit parçalar arasında yapılır; kullanıcı girdisi SQL'e girmez.
const KAYIT_SUTUNLARI = `
  SELECT oy.ogrenci_yetkinlik_id,
         oy.ogrenci_id,
         o.ogrenci_no,
         o.ad              AS ogrenci_ad,
         o.soyad           AS ogrenci_soyad,
         o.bolum           AS ogrenci_bolum,
         o.sinif           AS ogrenci_sinif,
         oy.yetkinlik_id,
         y.ad              AS yetkinlik_ad,
         y.kategori_id,
         k.ad              AS kategori_ad,
         oy.seviye_id,
         s.ad              AS seviye_ad,
         oy.kanit,
         oy.eklenme_tarihi,
         oy.koordinator_durum,
         oy.koordinator_karar_tarihi,
         oy.koordinator_aciklama,
         oy.firma_durum,
         oy.onaylayan_firma_id,
         f.ad              AS firma_ad,
         oy.firma_karar_tarihi,
         oy.firma_aciklama`;

const KAYIT_KAYNAGI = `
    FROM ogrenci_yetkinlik AS oy
    JOIN ogrenci           AS o ON o.ogrenci_id        = oy.ogrenci_id
    JOIN yetkinlik         AS y ON y.yetkinlik_id      = oy.yetkinlik_id
    JOIN yetkinlik_kategori AS k ON k.kategori_id      = y.kategori_id
    JOIN seviye            AS s ON s.seviye_id         = oy.seviye_id
    LEFT JOIN firma        AS f ON f.firma_id          = oy.onaylayan_firma_id`;

const SEVIYELER_SQL = `
  SELECT seviye_id, ad, tanim
    FROM seviye
   ORDER BY seviye_id`;

export function listSeviyeler(db: Queryable): Promise<SeviyeRow[]> {
  return query<SeviyeRow>(db, SEVIYELER_SQL);
}

// Öğrenci kapsamı varlık sorgusunun AYNI ifadesindedir (varlık sızdırmama): öğrenci yalnızca kendini ($2),
// koordinatör yalnızca bağlı öğrencisini ($3) görür. NULL hiçbir satırla eşleşmez (fail-closed);
// "yok" ile "kapsam dışı" aynı boş sonucu verir.
export interface OgrenciKapsami {
  ogrenci_id: number | null;
  koordinator_id: number | null;
}

const OGRENCI_KAPSAMDA_SQL = `
  SELECT ogrenci_id
    FROM ogrenci
   WHERE ogrenci_id = $1
     AND (ogrenci_id = $2 OR koordinator_id = $3)`;

export async function ogrenciKapsamdaMi(
  db: Queryable,
  ogrenciId: number,
  kapsam: OgrenciKapsami,
): Promise<boolean> {
  return (
    (await queryOne<{ ogrenci_id: number }>(db, OGRENCI_KAPSAMDA_SQL, [
      ogrenciId,
      kapsam.ogrenci_id,
      kapsam.koordinator_id,
    ])) !== null
  );
}

// FOR NO KEY UPDATE: İK-04 trigger'ının aldığı kilidin aynısı. Kilidi baştan almak, kilit
// sırasını sabitler (önce öğrenci, sonra kayıt) ve aynı öğrenciye eşzamanlı eklemeleri sıraya sokar.
// Kapsam koşulu kilitle AYNI ifadedir: kapsam dışı öğrenci kilitlenmez ve "yok" gibi görünür.
const LOCK_OGRENCI_SQL = `
  SELECT ogrenci_id
    FROM ogrenci
   WHERE ogrenci_id = $1
     AND (ogrenci_id = $2 OR koordinator_id = $3)
     FOR NO KEY UPDATE`;

export async function lockOgrenci(
  db: Queryable,
  ogrenciId: number,
  kapsam: OgrenciKapsami,
): Promise<boolean> {
  return (
    (await queryOne<{ ogrenci_id: number }>(db, LOCK_OGRENCI_SQL, [
      ogrenciId,
      kapsam.ogrenci_id,
      kapsam.koordinator_id,
    ])) !== null
  );
}

// ---- Öğrenci kayıt listesi -------------------------------------------------

export interface ListKayitParams {
  ogrenci_id: number;
  limit: number;
  offset: number;
  koordinator_durum?: KoordinatorDurum;
}

// ($2::varchar IS NULL OR ...) kalıbı: filtre verilmezse koşul devre dışı kalır; böylece dinamik
// SQL üretmeden tek sabit sorgu kullanılır (sözleşme 3.3).
const LIST_KAYIT_SQL =
  KAYIT_SUTUNLARI +
  KAYIT_KAYNAGI +
  `
   WHERE oy.ogrenci_id = $1
     AND ($2::varchar IS NULL OR oy.koordinator_durum = $2::varchar)
   ORDER BY oy.eklenme_tarihi DESC, oy.ogrenci_yetkinlik_id DESC
   LIMIT $3 OFFSET $4`;

const COUNT_KAYIT_SQL = `
  SELECT count(*)::int AS toplam
    FROM ogrenci_yetkinlik AS oy
   WHERE oy.ogrenci_id = $1
     AND ($2::varchar IS NULL OR oy.koordinator_durum = $2::varchar)`;

export async function listKayitlar(
  db: Queryable,
  p: ListKayitParams,
): Promise<{ rows: KayitRow[]; toplam: number }> {
  const durum = p.koordinator_durum ?? null;
  const [rows, sayim] = await Promise.all([
    query<KayitRow>(db, LIST_KAYIT_SQL, [p.ogrenci_id, durum, p.limit, p.offset]),
    queryOne<{ toplam: number }>(db, COUNT_KAYIT_SQL, [p.ogrenci_id, durum]),
  ]);
  return { rows, toplam: sayim?.toplam ?? 0 };
}

// ---- Koordinatörün bekleyen onayları ----------------------------------------

export interface ListBekleyenParams {
  koordinator_id: number;
  limit: number;
  offset: number;
  ogrenci_id?: number;
}

// En eski önce: bekleme sırası. İkincil anahtar sıralamayı deterministik yapar (sayfalama kayması olmaz).
const LIST_BEKLEYEN_SQL =
  KAYIT_SUTUNLARI +
  KAYIT_KAYNAGI +
  `
   WHERE o.koordinator_id = $1
     AND oy.koordinator_durum = 'bekliyor'
     AND ($2::int IS NULL OR oy.ogrenci_id = $2::int)
   ORDER BY oy.eklenme_tarihi ASC, oy.ogrenci_yetkinlik_id ASC
   LIMIT $3 OFFSET $4`;

const COUNT_BEKLEYEN_SQL = `
  SELECT count(*)::int AS toplam
    FROM ogrenci_yetkinlik AS oy
    JOIN ogrenci           AS o ON o.ogrenci_id = oy.ogrenci_id
   WHERE o.koordinator_id = $1
     AND oy.koordinator_durum = 'bekliyor'
     AND ($2::int IS NULL OR oy.ogrenci_id = $2::int)`;

export async function listBekleyenler(
  db: Queryable,
  p: ListBekleyenParams,
): Promise<{ rows: KayitRow[]; toplam: number }> {
  const ogrenciId = p.ogrenci_id ?? null;
  const [rows, sayim] = await Promise.all([
    query<KayitRow>(db, LIST_BEKLEYEN_SQL, [p.koordinator_id, ogrenciId, p.limit, p.offset]),
    queryOne<{ toplam: number }>(db, COUNT_BEKLEYEN_SQL, [p.koordinator_id, ogrenciId]),
  ]);
  return { rows, toplam: sayim?.toplam ?? 0 };
}

// ---- Tek kayıt ------------------------------------------------------------

const FIND_KAYIT_SQL = KAYIT_SUTUNLARI + KAYIT_KAYNAGI + `\n   WHERE oy.ogrenci_yetkinlik_id = $1`;

export function findKayit(db: Queryable, id: number): Promise<KayitRow | null> {
  return queryOne<KayitRow>(db, FIND_KAYIT_SQL, [id]);
}

// ---- Ekleme / silme -------------------------------------------------------

export interface InsertKayitParams {
  ogrenci_id: number;
  yetkinlik_id: number;
  seviye_id: number;
  kanit: string | null;
}

// Durum alanları yazılmaz: koordinator_durum 'beyan', firma_durum 'yok' şema varsayılanıdır.
// Böylece istemci hiçbir yoldan onay durumu belirleyemez.
const INSERT_KAYIT_SQL = `
  INSERT INTO ogrenci_yetkinlik (ogrenci_id, yetkinlik_id, seviye_id, kanit)
  VALUES ($1, $2, $3, $4)
  RETURNING ogrenci_yetkinlik_id`;

export async function insertKayit(db: Queryable, p: InsertKayitParams): Promise<number> {
  const satir = await queryOne<{ ogrenci_yetkinlik_id: number }>(db, INSERT_KAYIT_SQL, [
    p.ogrenci_id,
    p.yetkinlik_id,
    p.seviye_id,
    p.kanit,
  ]);
  if (satir === null) throw new Error('insertKayit: RETURNING satır döndürmedi');
  return satir.ogrenci_yetkinlik_id;
}

// (id, ogrenci_id) birlikte aranır: başka öğrencinin kaydı bu yoldan bulunamaz (IDOR'a karşı temel kural).
const LOCK_OGRENCIYE_AIT_KAYIT_SQL = `
  SELECT ogrenci_yetkinlik_id,
         koordinator_durum
    FROM ogrenci_yetkinlik
   WHERE ogrenci_yetkinlik_id = $1
     AND ogrenci_id           = $2
     FOR UPDATE`;

export function lockOgrencininKaydi(
  db: Queryable,
  id: number,
  ogrenciId: number,
): Promise<KilitliKayit | null> {
  return queryOne<KilitliKayit>(db, LOCK_OGRENCIYE_AIT_KAYIT_SQL, [id, ogrenciId]);
}

const DELETE_KAYIT_SQL = `
  DELETE FROM ogrenci_yetkinlik
   WHERE ogrenci_yetkinlik_id = $1`;

export async function deleteKayit(db: Queryable, id: number): Promise<void> {
  await query(db, DELETE_KAYIT_SQL, [id]);
}

// ---- Onaya gönderme -------------------------------------------------------

// Yalnızca 'beyan' kayıtlar: bekliyor/onaylandi/reddedildi WHERE'de elenir, hiç dokunulmaz (AC-07.2,
// İK-46). Tek ifade olduğu için yarım gönderim oluşmaz.
const ONAYA_GONDER_SQL = `
  UPDATE ogrenci_yetkinlik
     SET koordinator_durum = 'bekliyor'
   WHERE ogrenci_id        = $1
     AND koordinator_durum = 'beyan'
  RETURNING ogrenci_yetkinlik_id`;

export async function onayaGonder(db: Queryable, ogrenciId: number): Promise<number> {
  const satirlar = await query<{ ogrenci_yetkinlik_id: number }>(db, ONAYA_GONDER_SQL, [ogrenciId]);
  return satirlar.length;
}

// ---- Koordinatör kararı ---------------------------------------------------

// Kilit sırası kuralı (önce öğrenci, sonra kayıt) için: kaydın öğrencisi KİLİTSİZ okunur. Kapsam koşulu
// (koordinatör sahipliği) burada da uygulanır; kapsam dışı/yok kayıt null döner (404 davranışı korunur).
// Okuma ile kilit arasında kayıt silinebilir; çağıran kilitten sonra lockKayit ile yeniden doğrular.
const KAYDIN_OGRENCISI_SQL = `
  SELECT oy.ogrenci_id
    FROM ogrenci_yetkinlik AS oy
    JOIN ogrenci           AS o ON o.ogrenci_id = oy.ogrenci_id
   WHERE oy.ogrenci_yetkinlik_id = $1
     AND o.koordinator_id        = $2`;

export async function kayitOgrenciKimligiOku(
  db: Queryable,
  id: number,
  koordinatorId: number,
): Promise<number | null> {
  const satir = await queryOne<{ ogrenci_id: number }>(db, KAYDIN_OGRENCISI_SQL, [
    id,
    koordinatorId,
  ]);
  return satir?.ogrenci_id ?? null;
}

// Sahiplik (kayıt → öğrenci → koordinatör) kilitle aynı ifadededir: başka koordinatörün öğrencisinin
// kaydı "yok" gibi görünür (404) ve kilitlenmez. FOR UPDATE OF oy: öğrenci satırı yalnızca okunur.
const LOCK_KAYIT_SQL = `
  SELECT oy.ogrenci_yetkinlik_id,
         oy.koordinator_durum
    FROM ogrenci_yetkinlik AS oy
    JOIN ogrenci           AS o ON o.ogrenci_id = oy.ogrenci_id
   WHERE oy.ogrenci_yetkinlik_id = $1
     AND o.koordinator_id        = $2
     FOR UPDATE OF oy`;

export function lockKayit(
  db: Queryable,
  id: number,
  koordinatorId: number,
): Promise<KilitliKayit | null> {
  return queryOne<KilitliKayit>(db, LOCK_KAYIT_SQL, [id, koordinatorId]);
}

// Yalnızca koordinatör karar alanları yazılır; seviye_id ve firma_* sütunlarına dokunulmaz
// (İK-10, İK-12). Onayda gerekçe temizlenir: önceki bir ret gerekçesi (geri alınmış) kalmasın.
const ONAYLA_SQL = `
  UPDATE ogrenci_yetkinlik
     SET koordinator_durum        = 'onaylandi',
         koordinator_karar_tarihi = now(),
         koordinator_aciklama     = NULL
   WHERE ogrenci_yetkinlik_id = $1`;

export async function kayitOnayla(db: Queryable, id: number): Promise<void> {
  await query(db, ONAYLA_SQL, [id]);
}

const REDDET_SQL = `
  UPDATE ogrenci_yetkinlik
     SET koordinator_durum        = 'reddedildi',
         koordinator_karar_tarihi = now(),
         koordinator_aciklama     = $2
   WHERE ogrenci_yetkinlik_id = $1`;

export async function kayitReddet(db: Queryable, id: number, aciklama: string): Promise<void> {
  await query(db, REDDET_SQL, [id, aciklama]);
}

// İK-36: karar geri alınır; tarih ve gerekçe birlikte temizlenir (ck_..._koordinator_karar).
const GERI_AL_SQL = `
  UPDATE ogrenci_yetkinlik
     SET koordinator_durum        = 'bekliyor',
         koordinator_karar_tarihi = NULL,
         koordinator_aciklama     = NULL
   WHERE ogrenci_yetkinlik_id = $1`;

export async function kararGeriAl(db: Queryable, id: number): Promise<void> {
  await query(db, GERI_AL_SQL, [id]);
}

// Reddi geri almadan önce İK-04 değişmezi için: kaydın öğrencisi İK-04 trigger'ının kilidiyle
// (FOR NO KEY UPDATE) kilitlenir; böylece aynı öğrenciye eşzamanlı ekleme sıraya girer.
const LOCK_KAYDIN_OGRENCISI_SQL = `
  SELECT o.ogrenci_id
    FROM ogrenci AS o
    JOIN ogrenci_yetkinlik AS oy ON oy.ogrenci_id = o.ogrenci_id
   WHERE oy.ogrenci_yetkinlik_id = $1
     FOR NO KEY UPDATE OF o`;

// "Sayılan" koşulu db/schema.sql fn_ik04_seviye_artisi_kontrol ile birebir aynıdır:
// firma onaylı VEYA (firma 'yok' VE koordinatör reddetmemiş). Geri alınan kaydın kendisi
// firma tarafından reddedilmişse bekliyor'a dönse de sayılmaz (İK-47); çakışma olmaz.
const BASKA_SAYILAN_KAYIT_SQL = `
  SELECT EXISTS (
    SELECT 1
      FROM ogrenci_yetkinlik AS hedef
      JOIN ogrenci_yetkinlik AS oy
        ON oy.ogrenci_id   = hedef.ogrenci_id
       AND oy.yetkinlik_id = hedef.yetkinlik_id
       AND oy.ogrenci_yetkinlik_id <> hedef.ogrenci_yetkinlik_id
     WHERE hedef.ogrenci_yetkinlik_id = $1
       AND hedef.firma_durum <> 'reddedildi'
       AND (    oy.firma_durum = 'onaylandi'
            OR (oy.firma_durum = 'yok' AND oy.koordinator_durum <> 'reddedildi'))
  ) AS var`;

export async function reddiGeriAlmaCakismasiVarMi(db: Queryable, id: number): Promise<boolean> {
  await query(db, LOCK_KAYDIN_OGRENCISI_SQL, [id]);
  const satir = await queryOne<{ var: boolean }>(db, BASKA_SAYILAN_KAYIT_SQL, [id]);
  return satir?.var === true;
}

// ---- Toplu onay -----------------------------------------------------------

// ORDER BY id FOR UPDATE: sabit kilit sırası; iki oturum aynı kayıt kümesini zıt sırayla kilitleyip
// kilitlenmez (deadlock önlemi).
const LOCK_BEKLEYENLER_SQL = `
  SELECT ogrenci_yetkinlik_id
    FROM ogrenci_yetkinlik
   WHERE ogrenci_id        = $1
     AND koordinator_durum = 'bekliyor'
   ORDER BY ogrenci_yetkinlik_id
     FOR UPDATE`;

export async function lockBekleyenler(db: Queryable, ogrenciId: number): Promise<number[]> {
  const satirlar = await query<{ ogrenci_yetkinlik_id: number }>(db, LOCK_BEKLEYENLER_SQL, [
    ogrenciId,
  ]);
  return satirlar.map((s) => s.ogrenci_yetkinlik_id);
}

// now() transaction başlangıç zamanıdır: kümedeki tüm kayıtlar aynı karar tarihini alır.
const TOPLU_ONAYLA_SQL = `
  UPDATE ogrenci_yetkinlik
     SET koordinator_durum        = 'onaylandi',
         koordinator_karar_tarihi = now(),
         koordinator_aciklama     = NULL
   WHERE ogrenci_yetkinlik_id = ANY($1::int[])
     AND koordinator_durum    = 'bekliyor'`;

export async function topluOnayla(db: Queryable, idler: number[]): Promise<number> {
  const sonuc = await db.query(TOPLU_ONAYLA_SQL, [idler]);
  return sonuc.rowCount ?? 0;
}
