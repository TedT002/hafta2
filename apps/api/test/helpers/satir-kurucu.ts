// Tablo bazlı "geçerli satır" kurucuları (NOT NULL, CHECK ve PK testlerinin ortak zemini).
//
// Neden ortak? NOT NULL testi geçerli bir satırdan tek sütunu NULL yapar; CHECK testi tek değeri
// bozar; PK testi aynı kimliği tekrar yazar. Hepsi aynı "geçerli satır" sözleşmesine dayanır:
// tek bir yerde durur, şema değişirse tek yer güncellenir.
//
// Tüm kurucular açık işlem içinde (geriAlinanIslem) çalışır: staj satırı için kabul başvurusu
// gerekir ve İK-22 kontrolü COMMIT'te yapıldığından yalnızca ROLLBACK'li işlemde sorunsuzdur.
import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { query } from '../../src/db/query.js';
import { SAHTE_HASH, kullaniciEkle, siradaki, type Dunya } from './butunluk-fixtures.js';
import { pozisyonEkle, yetkinlikEkle } from '../setup/fixtures.js';

export type Kolonlar = Record<string, unknown>;

export const TABLOLAR = [
  'kullanici',
  'koordinator',
  'ogrenci',
  'sektor',
  'firma',
  'yetkinlik_kategori',
  'yetkinlik',
  'seviye',
  'onay_duzeyi',
  'yetkinlik_talebi',
  'sektor_talebi',
  'pozisyon',
  'pozisyon_yetkinlik',
  'ogrenci_yetkinlik',
  'basvuru',
  'staj',
  'oturum',
] as const;
export type TabloAdi = (typeof TABLOLAR)[number];

const AD_KALIBI = /^[a-z_]+$/;

// Tablo ve sütun adları yalnızca sabit test verilerinden gelir; yine de tanımlayıcı kalıbı
// doğrulanır (kullanıcı girdisi SQL metnine asla gömülmez ilkesinin test tarafındaki karşılığı).
export async function satirEkle(
  db: PoolClient,
  tablo: TabloAdi,
  kolonlar: Kolonlar,
  secenek: { sistemDegeri?: boolean } = {},
): Promise<void> {
  const adlar = Object.keys(kolonlar);
  for (const ad of [tablo, ...adlar]) {
    if (!AD_KALIBI.test(ad)) throw new Error(`Geçersiz tanımlayıcı: ${ad}`);
  }
  const yerTutucular = adlar.map((_, i) => `$${String(i + 1)}`).join(', ');
  const ek = secenek.sistemDegeri === true ? ' OVERRIDING SYSTEM VALUE' : '';
  await query(
    db,
    `INSERT INTO ${tablo} (${adlar.join(', ')})${ek} VALUES (${yerTutucular})`,
    Object.values(kolonlar),
  );
}

// Her çağrı benzersiz değerler üretir: aynı işlemde birden çok satır (PK testinde ikinci satır) çakışmaz.
export async function gecerliSatir(c: PoolClient, tablo: TabloAdi, d: Dunya): Promise<Kolonlar> {
  const n = String(siradaki());
  switch (tablo) {
    case 'kullanici':
      return {
        kullanici_adi: `bk_ham_${n}`,
        eposta: `bk_ham_${n}@ornek.example`,
        sifre_hash: SAHTE_HASH,
        rol: 'ogrenci',
        aktif_mi: true,
      };
    case 'koordinator':
      return {
        kullanici_id: await kullaniciEkle(c, 'koordinator'),
        ad: 'Test',
        soyad: 'Koordinatör',
        bolum: 'Bilgisayar Mühendisliği',
      };
    case 'ogrenci':
      return {
        kullanici_id: await kullaniciEkle(c, 'ogrenci'),
        koordinator_id: d.koordinatorId,
        ogrenci_no: `BK${n}`,
        ad: 'Test',
        soyad: 'Öğrenci',
        bolum: 'Bilgisayar Mühendisliği',
        sinif: 2,
      };
    case 'sektor':
      return { ad: `Sektör bk${n}` };
    case 'firma':
      return {
        kullanici_id: await kullaniciEkle(c, 'firma'),
        sektor_id: d.sektorId,
        ad: `Firma bk${n} A.Ş.`,
      };
    case 'yetkinlik_kategori':
      return { ad: `Kategori bk${n}` };
    case 'yetkinlik':
      return { kategori_id: d.kategoriId, ad: `Yetkinlik bk${n}` };
    case 'seviye':
      // Sabit sözlükte boş yer yoktur: 3. satır işlem içinde silinip aynı değerlerle yeniden eklenir
      // (işlem ROLLBACK ile geri alınır; hiçbir kayıt FK ile bağlı değildir).
      await query(c, 'DELETE FROM seviye WHERE seviye_id = 3');
      return { seviye_id: 3, ad: 'İleri', tanim: 'Test tanımı' };
    case 'onay_duzeyi':
      await query(c, 'DELETE FROM onay_duzeyi WHERE onay_duzeyi_id = 3');
      return { onay_duzeyi_id: 3, ad: 'Firma onaylı' };
    case 'yetkinlik_talebi':
      return {
        firma_id: d.firma.firmaId,
        onerilen_ad: `Talep ${n}`,
        kategori_id: d.kategoriId,
        durum: 'beklemede',
      };
    case 'sektor_talebi':
      return { firma_id: d.firma.firmaId, onerilen_ad: `Sektör talebi ${n}`, durum: 'beklemede' };
    case 'pozisyon':
      return {
        firma_id: d.firma.firmaId,
        baslik: `Pozisyon bk${n}`,
        pozisyon_turu: 'staj',
        calisma_sekli: 'hibrit',
        aktif_mi: true,
      };
    case 'pozisyon_yetkinlik':
      return {
        pozisyon_id: d.pozisyonId,
        yetkinlik_id: await yetkinlikEkle(c, { kategoriId: d.kategoriId }),
        min_seviye_id: 1,
      };
    case 'ogrenci_yetkinlik':
      return {
        ogrenci_id: d.ogrenciId,
        yetkinlik_id: await yetkinlikEkle(c, { kategoriId: d.kategoriId }),
        seviye_id: 1,
        koordinator_durum: 'beyan',
        firma_durum: 'yok',
      };
    case 'basvuru':
      return {
        ogrenci_id: d.ogrenciId,
        pozisyon_id: await pozisyonEkle(c, { firmaId: d.firma.firmaId }),
        durum: 'beklemede',
      };
    case 'oturum':
      // Token özeti 32 bayt rastgele (ck_oturum_token_hash); son_kullanma olusturma_tarihi'nden sonra.
      return {
        token_hash: randomBytes(32),
        kullanici_id: await kullaniciEkle(c, 'ogrenci'),
        son_kullanma: new Date(Date.now() + 8 * 60 * 60 * 1000),
      };
    case 'staj': {
      const pozisyonId = await pozisyonEkle(c, { firmaId: d.firma.firmaId });
      const kabul = await stajliBasvuruKabulIcin(c, d.ogrenciId, pozisyonId);
      return { basvuru_id: kabul, baslangic_tarihi: '2027-02-01', durum: 'planlandi' };
    }
  }
}

// Staj satırı eklemeden, yalnızca kabul edilmiş başvuru (staj testlerinin geçerli satırı için).
async function stajliBasvuruKabulIcin(
  c: PoolClient,
  ogrenciId: number,
  pozisyonId: number,
): Promise<number> {
  const satirlar = await query<{ basvuru_id: number }>(
    c,
    'INSERT INTO basvuru (ogrenci_id, pozisyon_id) VALUES ($1, $2) RETURNING basvuru_id',
    [ogrenciId, pozisyonId],
  );
  const satir = satirlar[0];
  if (satir === undefined) throw new Error('Başvuru eklenemedi');
  await query(
    c,
    `UPDATE basvuru SET durum = 'kabul', karar_tarihi = now(), karar_aciklama = 'Test'
      WHERE basvuru_id = $1`,
    [satir.basvuru_id],
  );
  return satir.basvuru_id;
}
