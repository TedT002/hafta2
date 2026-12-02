// Tüm spec dosyalarının tek giriş noktası: Playwright `test` + `veri` ve oturumlu rol bağlamları.
// Veri havuzu worker kapsamlıdır: worker başına bir kez açılır, iş bitince kapatılır.
// Rol bağlamları (#22 PR-3) test kapsamlı FABRİKALARDIR: test istediği kaydın sahibi olarak giriş yapar
// (firmaBaglami(firmaId), ogrenciBaglami(ogrenciId), koordinatorBaglami(koordinatorId)); test bitince
// açılan tüm bağlamlar kapatılır. `koordinator` varsayılan koordinatör bağlamıdır (kapsamsız okumalar).
import { test as temel, expect, type APIRequestContext } from '@playwright/test';
import { girisBaglami, seedBaglami, type Giris } from './oturum.js';
import { veriHavuzuOlustur, type Veri } from './veri.js';

type Fabrika = (profilId: number) => Promise<APIRequestContext>;

interface TestFixture {
  firmaBaglami: Fabrika;
  ogrenciBaglami: Fabrika;
  koordinatorBaglami: Fabrika;
  /** Kayıt sırasında kullanılan (veya bilinen) kimlik bilgisiyle giriş yapan bağlam. */
  girisYapanBaglam: (giris: Giris) => Promise<APIRequestContext>;
  /** Varsayılan koordinatör: en küçük kimlikli koordinatör. */
  koordinator: APIRequestContext;
}

function tabanAdresi(baseURL: string | undefined): string {
  if (baseURL === undefined) throw new Error('baseURL tanımlı değil');
  return baseURL;
}

// Kullanıcı başına giriş hız sınırı (15 dk'da 5 giriş) nedeniyle her seed hesabı worker başına BİR kez giriş yapar:
// bağlamlar worker kapsamlı önbellekte tutulur ve worker bitince kapatılır.
type Onbellek = Map<string, APIRequestContext>;

export const test = temel.extend<TestFixture, { veri: Veri; baglamOnbellegi: Onbellek }>({
  baglamOnbellegi: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, kullan) => {
      const onbellek: Onbellek = new Map();
      await kullan(onbellek);
      await Promise.all([...onbellek.values()].map((b) => b.dispose()));
    },
    { scope: 'worker' },
  ],

  veri: [
    // Playwright fixture bağımlılıklarını ilk argümanın destructuring desenine bakarak çözer;
    // `_` gibi bir ad kabul edilmez, boş desen zorunludur.
    // eslint-disable-next-line no-empty-pattern
    async ({}, kullan) => {
      const veri = await veriHavuzuOlustur();
      await kullan(veri);
      await veri.kapat();
    },
    { scope: 'worker' },
  ],

  firmaBaglami: async ({ playwright, baseURL, baglamOnbellegi }, kullan) => {
    await kullan(async (profilId) => {
      const anahtar = `firma:${String(profilId)}`;
      const var1 = baglamOnbellegi.get(anahtar);
      if (var1 !== undefined) return var1;
      const b = await seedBaglami(playwright, tabanAdresi(baseURL), 'firma', profilId);
      baglamOnbellegi.set(anahtar, b);
      return b;
    });
  },

  ogrenciBaglami: async ({ playwright, baseURL, baglamOnbellegi }, kullan) => {
    await kullan(async (profilId) => {
      const anahtar = `ogrenci:${String(profilId)}`;
      const var1 = baglamOnbellegi.get(anahtar);
      if (var1 !== undefined) return var1;
      const b = await seedBaglami(playwright, tabanAdresi(baseURL), 'ogrenci', profilId);
      baglamOnbellegi.set(anahtar, b);
      return b;
    });
  },

  koordinatorBaglami: async ({ playwright, baseURL, baglamOnbellegi }, kullan) => {
    await kullan(async (profilId) => {
      const anahtar = `koordinator:${String(profilId)}`;
      const var1 = baglamOnbellegi.get(anahtar);
      if (var1 !== undefined) return var1;
      const b = await seedBaglami(playwright, tabanAdresi(baseURL), 'koordinator', profilId);
      baglamOnbellegi.set(anahtar, b);
      return b;
    });
  },

  girisYapanBaglam: async ({ playwright, baseURL }, kullan) => {
    const acilanlar: APIRequestContext[] = [];
    await kullan(async (giris) => {
      const b = await girisBaglami(playwright, tabanAdresi(baseURL), giris);
      acilanlar.push(b);
      return b;
    });
    await Promise.all(acilanlar.map((b) => b.dispose()));
  },

  koordinator: async ({ veri, koordinatorBaglami }, kullan) => {
    const { koordinator_id: id } = await veri.tek<{ koordinator_id: number }>(
      'SELECT min(koordinator_id)::int AS koordinator_id FROM koordinator',
    );
    await kullan(await koordinatorBaglami(id));
  },
});

export { expect };
