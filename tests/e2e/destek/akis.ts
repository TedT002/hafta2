// Ortak E2E akış yardımcıları (arrange adımları): izole test verisi üretir.
//
// Neden? Durum değiştiren testler seed kayıtlarını tüketmemeli. Her test kendi öğrencisini kaydeder,
// o öğrenci olarak giriş yapar ve yalnızca kendi kayıtlarında işlem yapar; böylece testler sıraya
// ve birbirinin bıraktığı duruma bağlı olmaz (flaky riski yok).
import type { APIRequestContext } from '@playwright/test';
import { expect } from '@playwright/test';
import { yeniOgrenciGovdesi, type OgrenciGovdesi } from './veri.js';

export interface OgrenciKaydi {
  ogrenci_id: number;
  kullanici_id: number;
  ogrenci_no: string;
  koordinator: { koordinator_id: number; ad: string; soyad: string };
}

export interface OturumDto {
  kullanici_id: number;
  rol: 'ogrenci' | 'firma' | 'koordinator';
  gorunen_ad: string;
  ogrenci_id: number | null;
  firma_id: number | null;
  koordinator_id: number | null;
  sifre_degistirilmeli: boolean;
  son_kullanma: string;
  csrf_token: string;
}

export interface YetkinlikKaydi {
  ogrenci_yetkinlik_id: number;
  ogrenci_id: number;
  yetkinlik: { yetkinlik_id: number; ad: string };
  seviye: { seviye_id: number; ad: string };
  koordinator: { durum: string; karar_tarihi: string | null; aciklama: string | null };
}

/** Yeni öğrenci kaydeder (POST /ogrenciler) ve 201 olduğunu doğrular. */
export async function ogrenciKaydet(
  request: APIRequestContext,
): Promise<{ govde: OgrenciGovdesi; ogrenci: OgrenciKaydi }> {
  const govde = yeniOgrenciGovdesi();
  const yanit = await request.post('/api/v1/ogrenciler', { data: govde });
  expect(yanit.status(), 'arrange: öğrenci kaydı 201 olmalı').toBe(201);
  return { govde, ogrenci: (await yanit.json()) as OgrenciKaydi };
}

/** Havuzdan ilk `adet` yetkinliğin kimliğini döner (öğrenci henüz hiçbirine sahip değildir). */
export async function yetkinlikKimlikleri(
  istek: APIRequestContext,
  adet: number,
): Promise<number[]> {
  const yanit = await istek.get('/api/v1/yetkinlikler', { params: { limit: adet } });
  expect(yanit.status()).toBe(200);
  const kimlikler = ((await yanit.json()) as { veri: { yetkinlik_id: number }[] }).veri.map(
    (y) => y.yetkinlik_id,
  );
  expect(kimlikler.length, 'yetkinlik havuzunda yeterli kayıt olmalı').toBe(adet);
  return kimlikler;
}

/** Öğrenci oturumuyla kendi hesabına yetkinlik kaydı ekler (beyan) ve 201 olduğunu doğrular. */
export async function yetkinlikEkle(
  ogrenciIstegi: APIRequestContext,
  ogrenciId: number,
  yetkinlikId: number,
  seviyeId = 1,
): Promise<YetkinlikKaydi> {
  const yanit = await ogrenciIstegi.post(`/api/v1/ogrenciler/${String(ogrenciId)}/yetkinlikler`, {
    data: { yetkinlik_id: yetkinlikId, seviye_id: seviyeId },
  });
  expect(yanit.status(), 'arrange: yetkinlik kaydı 201 olmalı').toBe(201);
  return (await yanit.json()) as YetkinlikKaydi;
}

export interface PozisyonYonetimDto {
  pozisyon_id: number;
  firma_id: number;
  baslik: string;
  aciklama: string | null;
  pozisyon_turu: string;
  calisma_sekli: string;
  sehir: string | null;
  aktif_mi: boolean;
}

/** Firma oturumuyla yeni aktif pozisyon açar (başlık benzersizdir) ve 201 olduğunu doğrular. */
export async function pozisyonOlustur(
  firmaIstegi: APIRequestContext,
  baslik: string,
  ek: Record<string, unknown> = {},
): Promise<PozisyonYonetimDto> {
  const yanit = await firmaIstegi.post('/api/v1/pozisyonlar', {
    data: { baslik, pozisyon_turu: 'staj', calisma_sekli: 'hibrit', ...ek },
  });
  expect(yanit.status(), 'arrange: pozisyon oluşturma 201 olmalı').toBe(201);
  return (await yanit.json()) as PozisyonYonetimDto;
}

/** Pozisyona yetkinlik beklentisi ekler ve 201 olduğunu doğrular. */
export async function beklentiEkle(
  firmaIstegi: APIRequestContext,
  pozisyonId: number,
  yetkinlikId: number,
  minSeviyeId = 1,
): Promise<void> {
  const yanit = await firmaIstegi.post(`/api/v1/pozisyonlar/${String(pozisyonId)}/yetkinlikler`, {
    data: { yetkinlik_id: yetkinlikId, min_seviye_id: minSeviyeId },
  });
  expect(yanit.status(), 'arrange: beklenti ekleme 201 olmalı').toBe(201);
}

/** Temizlik: pozisyonu pasifleştirir (silme yoktur); test verisi aktif aramalarda kalmaz. */
export async function pozisyonKapat(
  firmaIstegi: APIRequestContext,
  pozisyonId: number,
): Promise<void> {
  const yanit = await firmaIstegi.delete(`/api/v1/pozisyonlar/${String(pozisyonId)}`);
  expect(yanit.status(), 'temizlik: pozisyon pasifleştirme 200 olmalı').toBe(200);
}
