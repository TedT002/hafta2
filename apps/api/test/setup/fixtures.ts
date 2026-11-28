// Test verisi kurucuları (yalnızca test). Her kurucu doğrudan parametreli SQL ile satır ekler;
// seed.sql'e bağımlı değildir (sözleşme 8.4). Veri sentetiktir: ornek.example alan adı (NFR-09).
//
// Not: Kurucular veri tabanı trigger'larına uyar. Örneğin pozisyon için firmanın sektörü
// olmalıdır (İK-39), pasif pozisyona başvuru eklenemez (İK-18), kabul başvurunun stajı
// aynı transaction'da oluşmalıdır (İK-22).
import type { Pool } from 'pg';
import { query, queryOne, type Queryable } from '../../src/db/query.js';

// Sahte bcrypt biçimli değer: yalnızca VARCHAR karşılığı için; hiçbir doğrulamada kullanılmaz.
const SAHTE_HASH = '$2b$10$' + 'a'.repeat(53);

let sayac = 0;

// Deterministik sayaç: rastgelelik yok, testler tekrarlanabilir (flaky değil).
function siradaki(): number {
  sayac += 1;
  return sayac;
}

function ikiHane(n: number): string {
  return String(n).padStart(4, '0');
}

async function tekSatir<T>(db: Queryable, metin: string, params: unknown[]): Promise<T> {
  const satir = await queryOne<T>(db, metin, params);
  if (satir === null) {
    throw new Error('Test kurucusu beklenen satırı alamadı');
  }
  return satir;
}

async function kullaniciEkle(
  db: Queryable,
  rol: 'firma' | 'ogrenci' | 'koordinator',
): Promise<number> {
  const n = siradaki();
  const satir = await tekSatir<{ kullanici_id: number }>(
    db,
    `INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol)
     VALUES ($1, $2, $3, $4)
     RETURNING kullanici_id`,
    [`fx_${rol}_${String(n)}`, `fx_${rol}_${String(n)}@ornek.example`, SAHTE_HASH, rol],
  );
  return satir.kullanici_id;
}

export async function kategoriEkle(db: Queryable, ad?: string): Promise<number> {
  const satir = await tekSatir<{ kategori_id: number }>(
    db,
    'INSERT INTO yetkinlik_kategori (ad) VALUES ($1) RETURNING kategori_id',
    [ad ?? `Kategori ${ikiHane(siradaki())}`],
  );
  return satir.kategori_id;
}

export async function sektorEkle(db: Queryable, ad?: string): Promise<number> {
  const satir = await tekSatir<{ sektor_id: number }>(
    db,
    'INSERT INTO sektor (ad) VALUES ($1) RETURNING sektor_id',
    [ad ?? `Sektör ${ikiHane(siradaki())}`],
  );
  return satir.sektor_id;
}

export async function yetkinlikEkle(
  db: Queryable,
  parametre: { kategoriId: number; ad?: string },
): Promise<number> {
  const satir = await tekSatir<{ yetkinlik_id: number }>(
    db,
    'INSERT INTO yetkinlik (ad, kategori_id) VALUES ($1, $2) RETURNING yetkinlik_id',
    [parametre.ad ?? `Yetkinlik ${ikiHane(siradaki())}`, parametre.kategoriId],
  );
  return satir.yetkinlik_id;
}

export interface FirmaFixture {
  firmaId: number;
  kullaniciId: number;
  sektorId: number | null;
}

// sektorId verilmezse yeni bir sektör oluşturulur (pozisyon açabilsin). null verilirse firma sektörsüz kalır.
export async function firmaEkle(
  db: Queryable,
  parametre: { ad?: string; sektorId?: number | null; aktif?: boolean } = {},
): Promise<FirmaFixture> {
  const sektorId = parametre.sektorId === undefined ? await sektorEkle(db) : parametre.sektorId;
  const kullaniciId = await kullaniciEkle(db, 'firma');
  if (parametre.aktif === false) {
    await query(db, 'UPDATE kullanici SET aktif_mi = FALSE WHERE kullanici_id = $1', [kullaniciId]);
  }
  const satir = await tekSatir<{ firma_id: number }>(
    db,
    `INSERT INTO firma (kullanici_id, sektor_id, ad, sehir)
     VALUES ($1, $2, $3, 'Ankara')
     RETURNING firma_id`,
    [kullaniciId, sektorId, parametre.ad ?? `Örnek Firma ${ikiHane(siradaki())} A.Ş.`],
  );
  return { firmaId: satir.firma_id, kullaniciId, sektorId };
}

export async function koordinatorEkle(db: Queryable): Promise<number> {
  const kullaniciId = await kullaniciEkle(db, 'koordinator');
  const satir = await tekSatir<{ koordinator_id: number }>(
    db,
    `INSERT INTO koordinator (kullanici_id, ad, soyad, bolum)
     VALUES ($1, 'Test', 'Koordinatör', 'Bilgisayar Mühendisliği')
     RETURNING koordinator_id`,
    [kullaniciId],
  );
  return satir.koordinator_id;
}

export async function ogrenciEkle(
  db: Queryable,
  parametre: { koordinatorId: number; ogrenciNo?: string; ad?: string; soyad?: string },
): Promise<number> {
  const kullaniciId = await kullaniciEkle(db, 'ogrenci');
  const n = siradaki();
  const satir = await tekSatir<{ ogrenci_id: number }>(
    db,
    `INSERT INTO ogrenci (kullanici_id, koordinator_id, ogrenci_no, ad, soyad, bolum, sinif)
     VALUES ($1, $2, $3, $4, $5, 'Bilgisayar Mühendisliği', 2)
     RETURNING ogrenci_id`,
    [
      kullaniciId,
      parametre.koordinatorId,
      parametre.ogrenciNo ?? `2026${ikiHane(n)}`,
      parametre.ad ?? 'Elif',
      parametre.soyad ?? 'Yılmaz',
    ],
  );
  return satir.ogrenci_id;
}

export async function pozisyonEkle(
  db: Queryable,
  parametre: { firmaId: number; baslik?: string; aktif?: boolean },
): Promise<number> {
  const satir = await tekSatir<{ pozisyon_id: number }>(
    db,
    `INSERT INTO pozisyon (firma_id, baslik, pozisyon_turu, calisma_sekli, sehir, aktif_mi)
     VALUES ($1, $2, 'staj', 'hibrit', 'Ankara', $3)
     RETURNING pozisyon_id`,
    [
      parametre.firmaId,
      parametre.baslik ?? `Pozisyon ${ikiHane(siradaki())}`,
      parametre.aktif ?? true,
    ],
  );
  return satir.pozisyon_id;
}

// Bekleyen veya kararlı (ret / geri_cekildi) başvuru. Kabul için stajliBasvuruEkle kullanılır.
export async function basvuruEkle(
  db: Queryable,
  parametre: {
    ogrenciId: number;
    pozisyonId: number;
    durum?: 'beklemede' | 'ret' | 'geri_cekildi';
  },
): Promise<number> {
  const durum = parametre.durum ?? 'beklemede';
  const satir =
    durum === 'ret'
      ? await tekSatir<{ basvuru_id: number }>(
          db,
          `INSERT INTO basvuru (ogrenci_id, pozisyon_id, durum, karar_tarihi, karar_aciklama)
           VALUES ($1, $2, 'ret', now(), 'Test ret gerekçesi')
           RETURNING basvuru_id`,
          [parametre.ogrenciId, parametre.pozisyonId],
        )
      : await tekSatir<{ basvuru_id: number }>(
          db,
          `INSERT INTO basvuru (ogrenci_id, pozisyon_id, durum)
           VALUES ($1, $2, $3)
           RETURNING basvuru_id`,
          [parametre.ogrenciId, parametre.pozisyonId, durum],
        );
  return satir.basvuru_id;
}

// Kabul edilmiş başvuru + staj, tek transaction (İK-22 COMMIT anı kontrolünü geçmek için).
// durum: staj durumu (planlandi varsayılan); doğrudan yazılır, geçiş kuralları uygulanmaz.
export async function stajliBasvuruEkle(
  havuz: Pool,
  parametre: {
    ogrenciId: number;
    pozisyonId: number;
    baslangicTarihi?: string;
    bitisTarihi?: string | null;
    stajDurumu?: 'planlandi' | 'devam_ediyor' | 'tamamlandi' | 'iptal';
    kararAciklama?: string | null;
  },
): Promise<{ basvuruId: number; stajId: number }> {
  const istemci = await havuz.connect();
  try {
    await istemci.query('BEGIN');
    const basvuru = await tekSatir<{ basvuru_id: number }>(
      istemci,
      `INSERT INTO basvuru (ogrenci_id, pozisyon_id) VALUES ($1, $2) RETURNING basvuru_id`,
      [parametre.ogrenciId, parametre.pozisyonId],
    );
    await query(
      istemci,
      `UPDATE basvuru
          SET durum = 'kabul', karar_tarihi = now(), karar_aciklama = $2
        WHERE basvuru_id = $1`,
      [basvuru.basvuru_id, parametre.kararAciklama ?? 'Test kabul notu'],
    );
    const staj = await tekSatir<{ staj_id: number }>(
      istemci,
      `INSERT INTO staj (basvuru_id, baslangic_tarihi, bitis_tarihi)
       VALUES ($1, $2, $3)
       RETURNING staj_id`,
      [
        basvuru.basvuru_id,
        parametre.baslangicTarihi ?? '2027-02-01',
        parametre.bitisTarihi ?? null,
      ],
    );
    if (parametre.stajDurumu !== undefined && parametre.stajDurumu !== 'planlandi') {
      await query(istemci, 'UPDATE staj SET durum = $2 WHERE staj_id = $1', [
        staj.staj_id,
        parametre.stajDurumu,
      ]);
    }
    await istemci.query('COMMIT');
    return { basvuruId: basvuru.basvuru_id, stajId: staj.staj_id };
  } catch (hata) {
    await istemci.query('ROLLBACK');
    throw hata;
  } finally {
    istemci.release();
  }
}

export async function pozisyonYetkinlikEkle(
  db: Queryable,
  parametre: { pozisyonId: number; yetkinlikId: number; minSeviyeId?: number },
): Promise<void> {
  await query(
    db,
    `INSERT INTO pozisyon_yetkinlik (pozisyon_id, yetkinlik_id, min_seviye_id)
     VALUES ($1, $2, $3)`,
    [parametre.pozisyonId, parametre.yetkinlikId, parametre.minSeviyeId ?? 1],
  );
}

export async function ogrenciYetkinlikEkle(
  db: Queryable,
  parametre: { ogrenciId: number; yetkinlikId: number; seviyeId?: number },
): Promise<void> {
  await query(
    db,
    `INSERT INTO ogrenci_yetkinlik (ogrenci_id, yetkinlik_id, seviye_id)
     VALUES ($1, $2, $3)`,
    [parametre.ogrenciId, parametre.yetkinlikId, parametre.seviyeId ?? 1],
  );
}

// Onaylanmış yetkinlik talebi: yetkinliğe bağlıdır (kullanım sayımında 'talep' olarak görünür).
export async function onaylanmisTalepEkle(
  db: Queryable,
  parametre: {
    firmaId: number;
    kategoriId: number;
    koordinatorId: number;
    yetkinlikId: number;
  },
): Promise<void> {
  await query(
    db,
    `INSERT INTO yetkinlik_talebi
       (firma_id, onerilen_ad, kategori_id, durum, karar_veren_koordinator_id,
        karar_tarihi, olusturulan_yetkinlik_id)
     VALUES ($1, 'Onaylı talep', $2, 'onaylandi', $3, now(), $4)`,
    [parametre.firmaId, parametre.kategoriId, parametre.koordinatorId, parametre.yetkinlikId],
  );
}

// Test yardımcısı: bir firma kullanıcısının aktif durumunu ve firma satırını okur.
export async function firmaDurumu(
  db: Queryable,
  firmaId: number,
): Promise<{ aktif_mi: boolean; kullanici_id: number } | null> {
  return queryOne<{ aktif_mi: boolean; kullanici_id: number }>(
    db,
    `SELECT k.aktif_mi, k.kullanici_id
       FROM firma AS f
       JOIN kullanici AS k ON k.kullanici_id = f.kullanici_id
      WHERE f.firma_id = $1`,
    [firmaId],
  );
}
