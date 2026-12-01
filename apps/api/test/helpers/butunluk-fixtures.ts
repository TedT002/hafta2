// Bütünlük testleri için ek veri kurucuları. Mevcut setup/fixtures.ts yeniden kullanılır;
// burada yalnızca o dosyada bulunmayan (ham kullanıcı, onaylı kayıt, talep, devam eden staj) kurucular vardır.
// Hepsi parametreli SQL kullanır ve sentetik veri üretir (ornek.example alan adı).
import type { Pool, PoolClient } from 'pg';
import { query, queryOne, type Queryable } from '../../src/db/query.js';
import { geriAlinanIslem } from './islem.js';
import {
  firmaEkle,
  kategoriEkle,
  koordinatorEkle,
  ogrenciEkle,
  pozisyonEkle,
  sektorEkle,
  stajliBasvuruEkle,
  yetkinlikEkle,
  type FirmaFixture,
} from '../setup/fixtures.js';

// Yalnızca VARCHAR karşılığı için sahte bcrypt biçimi; hiçbir doğrulamada kullanılmaz.
export const SAHTE_HASH = '$2b$10$' + 'b'.repeat(53);

let sayac = 0;
// Deterministik sayaç: rastgelelik yok, testler tekrarlanabilir (flaky değil).
export function siradaki(): number {
  sayac += 1;
  return sayac;
}

async function tekSatir<T>(db: Queryable, metin: string, params: unknown[]): Promise<T> {
  const satir = await queryOne<T>(db, metin, params);
  if (satir === null) throw new Error('Test kurucusu beklenen satırı alamadı');
  return satir;
}

export type Rol = 'firma' | 'ogrenci' | 'koordinator';

// Ham kullanıcı: rol profili OLUŞTURMAZ (İK-28 testleri için profilsiz hesap gerekir).
export async function kullaniciEkle(
  db: Queryable,
  rol: Rol,
  ozel: { kullaniciAdi?: string; eposta?: string; aktif?: boolean } = {},
): Promise<number> {
  const n = siradaki();
  const satir = await tekSatir<{ kullanici_id: number }>(
    db,
    `INSERT INTO kullanici (kullanici_adi, eposta, sifre_hash, rol, aktif_mi)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING kullanici_id`,
    [
      ozel.kullaniciAdi ?? `bk_${rol}_${String(n)}`,
      ozel.eposta ?? `bk_${rol}_${String(n)}@ornek.example`,
      SAHTE_HASH,
      rol,
      ozel.aktif ?? true,
    ],
  );
  return satir.kullanici_id;
}

// Çoğu testin ihtiyaç duyduğu temel kayıt kümesi (hepsi geçerli ve birbirine bağlı).
export interface Dunya {
  koordinatorId: number;
  sektorId: number;
  kategoriId: number;
  yetkinlikId: number;
  firma: FirmaFixture;
  pozisyonId: number;
  ogrenciId: number;
}

export async function dunyaKur(db: Queryable): Promise<Dunya> {
  const koordinatorId = await koordinatorEkle(db);
  const sektorId = await sektorEkle(db);
  const kategoriId = await kategoriEkle(db);
  const yetkinlikId = await yetkinlikEkle(db, { kategoriId });
  const firma = await firmaEkle(db, { sektorId });
  const pozisyonId = await pozisyonEkle(db, { firmaId: firma.firmaId });
  const ogrenciId = await ogrenciEkle(db, { koordinatorId });
  return { koordinatorId, sektorId, kategoriId, yetkinlikId, firma, pozisyonId, ogrenciId };
}

// geriAlinanIslem + dunyaKur: temel kayıtlar işlemin içinde kurulur ve ROLLBACK ile birlikte yok olur.
// Testler birbirinin verisini görmez; ayrıca TRUNCATE gerektirmediği için hızlıdır.
export function dunyaIleIslem<T>(
  havuz: Pool,
  fn: (istemci: PoolClient, dunya: Dunya) => Promise<T>,
): Promise<T> {
  return geriAlinanIslem(havuz, async (istemci) => fn(istemci, await dunyaKur(istemci)));
}

export type KoordinatorDurum = 'beyan' | 'bekliyor' | 'onaylandi' | 'reddedildi';
export type FirmaDurum = 'yok' | 'onaylandi' | 'reddedildi';

// Karar tarihlerini ve gerekçeleri CHECK kısıtlarına uygun doldurur:
//   onaylandi/reddedildi → karar tarihi dolu; reddedildi → gerekçe dolu; firma kararı → firma_id dolu.
// İK-11 (firma karar yetkisi) çağıranın sorumluluğudur: firma kararı için önce devam eden staj kurulmalıdır.
export async function yetkinlikKaydiEkle(
  db: Queryable,
  p: {
    ogrenciId: number;
    yetkinlikId: number;
    seviyeId: number;
    koordinatorDurum?: KoordinatorDurum;
    firmaDurum?: FirmaDurum;
    onaylayanFirmaId?: number;
    aciklama?: string;
  },
): Promise<number> {
  const kd = p.koordinatorDurum ?? 'beyan';
  const fd = p.firmaDurum ?? 'yok';
  const kararli = kd === 'onaylandi' || kd === 'reddedildi';
  const satir = await tekSatir<{ ogrenci_yetkinlik_id: number }>(
    db,
    `INSERT INTO ogrenci_yetkinlik
       (ogrenci_id, yetkinlik_id, seviye_id, koordinator_durum, koordinator_karar_tarihi,
        koordinator_aciklama, firma_durum, onaylayan_firma_id, firma_karar_tarihi, firma_aciklama)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING ogrenci_yetkinlik_id`,
    [
      p.ogrenciId,
      p.yetkinlikId,
      p.seviyeId,
      kd,
      kararli ? new Date() : null,
      kd === 'reddedildi' ? (p.aciklama ?? 'Test ret gerekçesi') : null,
      fd,
      fd === 'yok' ? null : (p.onaylayanFirmaId ?? null),
      fd === 'yok' ? null : new Date(),
      fd === 'reddedildi' ? (p.aciklama ?? 'Test firma ret gerekçesi') : null,
    ],
  );
  return satir.ogrenci_yetkinlik_id;
}

export type StajDurumu = 'planlandi' | 'devam_ediyor' | 'tamamlandi' | 'iptal';

// İşlem İÇİNDE (BEGIN sonrası) kabul başvurusu + staj. İK-22 kontrolü COMMIT anında
// yapıldığı için, geriAlinanIslem içinde bu kurucu sorunsuz çalışır (ROLLBACK, kontrolü atlar).
export async function stajliBasvuruIslemde(
  istemci: PoolClient,
  p: {
    ogrenciId: number;
    pozisyonId: number;
    stajDurumu?: StajDurumu;
    baslangicTarihi?: string;
    bitisTarihi?: string | null;
  },
): Promise<{ basvuruId: number; stajId: number }> {
  const basvuru = await tekSatir<{ basvuru_id: number }>(
    istemci,
    'INSERT INTO basvuru (ogrenci_id, pozisyon_id) VALUES ($1, $2) RETURNING basvuru_id',
    [p.ogrenciId, p.pozisyonId],
  );
  await query(
    istemci,
    `UPDATE basvuru SET durum = 'kabul', karar_tarihi = now(), karar_aciklama = 'Test kabul notu'
      WHERE basvuru_id = $1`,
    [basvuru.basvuru_id],
  );
  const staj = await tekSatir<{ staj_id: number }>(
    istemci,
    `INSERT INTO staj (basvuru_id, baslangic_tarihi, bitis_tarihi)
     VALUES ($1, $2, $3) RETURNING staj_id`,
    [basvuru.basvuru_id, p.baslangicTarihi ?? '2027-02-01', p.bitisTarihi ?? null],
  );
  if (p.stajDurumu !== undefined && p.stajDurumu !== 'planlandi') {
    await query(istemci, 'UPDATE staj SET durum = $2 WHERE staj_id = $1', [
      staj.staj_id,
      p.stajDurumu,
    ]);
  }
  return { basvuruId: basvuru.basvuru_id, stajId: staj.staj_id };
}

// Kalıcı (commit'li) staj: firmada devam eden (veya tamamlanan) staj. İK-11 firma kararı için ön koşul.
// Pozisyon verilmezse firmaya yeni bir pozisyon açılır.
export async function devamEdenStajEkle(
  havuz: Pool,
  p: {
    ogrenciId: number;
    firmaId: number;
    pozisyonId?: number;
    durum?: 'devam_ediyor' | 'tamamlandi' | 'planlandi';
  },
): Promise<{ basvuruId: number; stajId: number; pozisyonId: number }> {
  const pozisyonId = p.pozisyonId ?? (await pozisyonEkle(havuz, { firmaId: p.firmaId }));
  const sonuc = await stajliBasvuruEkle(havuz, {
    ogrenciId: p.ogrenciId,
    pozisyonId,
    stajDurumu: p.durum ?? 'devam_ediyor',
  });
  return { ...sonuc, pozisyonId };
}

export async function yetkinlikTalebiEkle(
  db: Queryable,
  p: {
    firmaId: number;
    kategoriId: number;
    durum?: 'beklemede' | 'onaylandi' | 'reddedildi';
    koordinatorId?: number;
    yetkinlikId?: number;
    aciklama?: string | null;
  },
): Promise<number> {
  const durum = p.durum ?? 'beklemede';
  const satir = await tekSatir<{ talep_id: number }>(
    db,
    `INSERT INTO yetkinlik_talebi
       (firma_id, onerilen_ad, kategori_id, durum, karar_veren_koordinator_id, karar_tarihi,
        karar_aciklama, olusturulan_yetkinlik_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING talep_id`,
    [
      p.firmaId,
      `Önerilen yetkinlik ${String(siradaki())}`,
      p.kategoriId,
      durum,
      durum === 'beklemede' ? null : (p.koordinatorId ?? null),
      durum === 'beklemede' ? null : new Date(),
      p.aciklama === undefined
        ? durum === 'reddedildi'
          ? 'Test ret gerekçesi'
          : null
        : p.aciklama,
      durum === 'onaylandi' ? (p.yetkinlikId ?? null) : null,
    ],
  );
  return satir.talep_id;
}

export async function sektorTalebiEkle(
  db: Queryable,
  p: {
    firmaId: number;
    durum?: 'beklemede' | 'onaylandi' | 'reddedildi';
    koordinatorId?: number;
    sektorId?: number;
    aciklama?: string | null;
  },
): Promise<number> {
  const durum = p.durum ?? 'beklemede';
  const satir = await tekSatir<{ talep_id: number }>(
    db,
    `INSERT INTO sektor_talebi
       (firma_id, onerilen_ad, durum, karar_veren_koordinator_id, karar_tarihi,
        karar_aciklama, olusturulan_sektor_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING talep_id`,
    [
      p.firmaId,
      `Önerilen sektör ${String(siradaki())}`,
      durum,
      durum === 'beklemede' ? null : (p.koordinatorId ?? null),
      durum === 'beklemede' ? null : new Date(),
      p.aciklama === undefined
        ? durum === 'reddedildi'
          ? 'Test ret gerekçesi'
          : null
        : p.aciklama,
      durum === 'onaylandi' ? (p.sektorId ?? null) : null,
    ],
  );
  return satir.talep_id;
}
