// Rapor veri erişimi. Rapor SQL'leri db/queries/ dosyalarından gelir (sql-dosyasi.ts) ve
// değiştirilmeden çalıştırılır; bu dosyada yalnızca iki küçük yardımcı sorgu sabit metindir.
import type { PoolClient } from 'pg';
import { raporSql } from '../../db/sql-dosyasi.js';
import { query, queryOne, type Queryable } from '../../db/query.js';

export interface SektorRow {
  sektor_id: number;
  ad: string;
}

export interface SektorBeklentiRow {
  yetkinlik_id: number;
  yetkinlik: string;
  pozisyon_sayisi: number;
  pozisyon_orani: number;
  beklenen_seviye_id: number;
  beklenen_seviye: string;
}

export type KarsilastirmaSonucu = 'Karşılanıyor' | 'Seviye yetersiz' | 'Eksik';

export interface KarsilastirmaRow {
  yetkinlik_id: number;
  yetkinlik: string;
  pozisyon_orani: number;
  beklenen_seviye: string;
  ogrenci_seviyesi: string | null;
  onay_duzeyi: string | null;
  sonuc: KarsilastirmaSonucu;
}

export interface TalepRow {
  yetkinlik_id: number;
  yetkinlik: string;
  kategori: string;
  pozisyon_sayisi: number;
  oran: number;
  en_sik_min_seviye_id: number;
  en_sik_min_seviye: string;
}

const FIND_SEKTOR_SQL = 'SELECT sektor_id, ad FROM sektor WHERE sektor_id = $1';

// "Tüm sektörler" sayımı (plan karar 1): analistin sektor-aktif-pozisyon-sayisi.sql dosyası
// yalnızca tek sektör alır ve değiştirilmez. Aktif pozisyon tanımı o dosyayla BİREBİR aynıdır
// (pozisyon aktif VE firma hesabı aktif, API belgesi 2.1); yalnızca sektör koşulu yoktur.
const TUM_SEKTORLER_AKTIF_POZISYON_SQL = `
  SELECT count(*)::int AS aktif_pozisyon_sayisi
    FROM pozisyon  AS p
    JOIN firma     AS f ON f.firma_id     = p.firma_id
    JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
   WHERE p.aktif_mi
     AND k.aktif_mi`;

// Tutarlı okuma (API belgesi 2.6): BEGIN'den sonra, ilk sorgudan ÖNCE çağrılmalıdır; aksi halde
// PostgreSQL "SET TRANSACTION ... must be called before any query" hatası verir. Anlık görüntü
// ilk sorguda alındığı için sayım ile rapor satırları aynı veriyi görür.
export async function tutarliOkumaBaslat(client: PoolClient): Promise<void> {
  await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
}

export function findSektorById(db: Queryable, id: number): Promise<SektorRow | null> {
  return queryOne<SektorRow>(db, FIND_SEKTOR_SQL, [id]);
}

export function sektorBeklentisi(db: Queryable, sektorId: number): Promise<SektorBeklentiRow[]> {
  return query<SektorBeklentiRow>(db, raporSql('sektor-beklentisi'), [sektorId]);
}

export function ogrenciSektorKarsilastirma(
  db: Queryable,
  ogrenciId: number,
  sektorId: number,
): Promise<KarsilastirmaRow[]> {
  return query<KarsilastirmaRow>(db, raporSql('ogrenci-sektor-karsilastirma'), [
    ogrenciId,
    sektorId,
  ]);
}

// sektorId null → tüm sektörler. count(*) GROUP BY'sızdır; her zaman tek satır döner.
export async function sektorAktifPozisyonSayisi(
  db: Queryable,
  sektorId: number | null,
): Promise<number> {
  const satir =
    sektorId === null
      ? await queryOne<{ aktif_pozisyon_sayisi: number }>(db, TUM_SEKTORLER_AKTIF_POZISYON_SQL)
      : await queryOne<{ aktif_pozisyon_sayisi: number }>(
          db,
          raporSql('sektor-aktif-pozisyon-sayisi'),
          [sektorId],
        );
  return satir?.aktif_pozisyon_sayisi ?? 0;
}

export function enCokTalepEdilenYetkinlikler(
  db: Queryable,
  sektorId: number | null,
): Promise<TalepRow[]> {
  return query<TalepRow>(db, raporSql('rapor-en-cok-talep-edilen-yetkinlikler'), [sektorId]);
}
