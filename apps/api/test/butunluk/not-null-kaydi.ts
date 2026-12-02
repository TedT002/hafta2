// NOT NULL kapsam kaydı (veri dosyası): not-null.test.ts bu listeyi koşar; kapsam.test.ts aynı listeyi
// information_schema.columns (is_nullable = 'NO') kümesiyle İKİ YÖNLÜ karşılaştırır.
//
// Başlık biçimi: '<TC> [N] <tablo>.<sütun>'. Tablo ve sütun başlıktan okunur; böylece her TC
// kimliği başlıkta tam bir kez ve açıkça görünür (kapsam meta-testi bunu arar).
export const NOT_NULL_SATIRLARI = [
  'TC-N04.201 [N] kullanici.kullanici_adi',
  'TC-N04.202 [N] kullanici.eposta',
  'TC-N04.203 [N] kullanici.sifre_hash',
  'TC-N04.204 [N] kullanici.rol',
  'TC-N04.205 [N] kullanici.aktif_mi',
  'TC-N04.206 [N] koordinator.kullanici_id',
  'TC-N04.207 [N] koordinator.ad',
  'TC-N04.208 [N] koordinator.soyad',
  'TC-N04.209 [N] koordinator.bolum',
  'TC-N04.210 [N] ogrenci.kullanici_id',
  'TC-N04.211 [N] ogrenci.koordinator_id',
  'TC-N04.212 [N] ogrenci.ogrenci_no',
  'TC-N04.213 [N] ogrenci.ad',
  'TC-N04.214 [N] ogrenci.soyad',
  'TC-N04.215 [N] ogrenci.bolum',
  'TC-N04.216 [N] ogrenci.sinif',
  'TC-N04.217 [N] sektor.ad',
  'TC-N04.218 [N] firma.kullanici_id',
  'TC-N04.219 [N] firma.ad',
  'TC-N04.220 [N] yetkinlik_kategori.ad',
  'TC-N04.221 [N] yetkinlik.kategori_id',
  'TC-N04.222 [N] yetkinlik.ad',
  'TC-N04.223 [N] seviye.ad',
  // TC-N04.224: seviye.tanim ve onay_duzeyi.ad (iki adım) aşağıda ayrıca yazılır.
  'TC-N04.225 [N] yetkinlik_talebi.firma_id',
  'TC-N04.226 [N] yetkinlik_talebi.onerilen_ad',
  'TC-N04.227 [N] yetkinlik_talebi.kategori_id',
  'TC-N04.228 [N] yetkinlik_talebi.durum',
  'TC-N04.229 [N] sektor_talebi.firma_id',
  'TC-N04.230 [N] sektor_talebi.onerilen_ad',
  'TC-N04.231 [N] pozisyon.firma_id',
  'TC-N04.232 [N] pozisyon.baslik',
  'TC-N04.233 [N] pozisyon.pozisyon_turu',
  'TC-N04.234 [N] pozisyon.calisma_sekli',
  'TC-N04.235 [N] pozisyon.aktif_mi',
  'TC-N04.236 [N] pozisyon_yetkinlik.pozisyon_id',
  'TC-N04.237 [N] pozisyon_yetkinlik.yetkinlik_id',
  'TC-N04.238 [N] pozisyon_yetkinlik.min_seviye_id',
  'TC-N04.239 [N] ogrenci_yetkinlik.ogrenci_id',
  'TC-N04.240 [N] ogrenci_yetkinlik.yetkinlik_id',
  'TC-N04.241 [N] ogrenci_yetkinlik.seviye_id',
  'TC-N04.242 [N] ogrenci_yetkinlik.koordinator_durum',
  'TC-N04.243 [N] ogrenci_yetkinlik.firma_durum',
  'TC-N04.244 [N] basvuru.ogrenci_id',
  'TC-N04.245 [N] basvuru.pozisyon_id',
  'TC-N04.246 [N] basvuru.durum',
  'TC-N04.247 [N] staj.basvuru_id',
  'TC-N04.248 [N] staj.baslangic_tarihi',
  // Kapsam meta-testi (TC-N04.704) tarafından bulunan boşluk: katalogda yoktu.
  'TC-N04.249 [N] sektor_talebi.durum',
  // Oturum tablosu (#22): token_hash PK olduğundan 704'te otomatik muaftır, yine de açıkça sınanır.
  'TC-N04.250 [N] oturum.token_hash',
  'TC-N04.251 [N] oturum.kullanici_id',
  'TC-N04.252 [N] oturum.son_kullanma',
] as const;

// TC-N04.224: sözlük tablolarındaki iki sütun not-null.test.ts içinde ayrıca (iki adım) sınanır.
// oturum.* (TC-N04.250 – 252): oturum tablosu satir-kurucu.ts'e eklenmeden sınanır; testler butunluk/oturum.test.ts'dedir.
export const NOT_NULL_EK_SUTUNLAR: readonly string[] = [
  'seviye.tanim',
  'onay_duzeyi.ad',
  'oturum.token_hash',
  'oturum.kullanici_id',
  'oturum.son_kullanma',
];

// Sınanmayan NOT NULL sütunlar ve GEREKÇELERİ. Kural: bu sütunlarda NULL'ı reddeden şey kullanıcı verisi
// değil, varsayılan değer mekanizmasıdır; sütun hiç yazılmazsa DEFAULT devreye girer ve hata oluşmaz.
// (Açık NULL yazmak 23502 verir, ama bu davranış sistem üretimi sütun için iş kuralı değildir.)
// Kimlik (IDENTITY) ve birincil anahtar sütunları ayrıca otomatik muaftır (kapsam.test.ts): kimliği
// sistem üretir, PK bütünlüğü pk_* testleriyle (TC-N04.331 – 346) sınanır.
export const NOT_NULL_ISTISNALARI: Readonly<Record<string, string>> = {
  'kullanici.sifre_degistirilmeli': 'DEFAULT FALSE: sistem varsayılanı, kullanıcı girdisi değil',
  'kullanici.olusturma_tarihi': 'DEFAULT now(): sistem zaman damgası',
  'oturum.olusturma_tarihi': 'DEFAULT now(): sistem zaman damgası',
  'oturum.son_erisim': 'DEFAULT now(): sistem zaman damgası',
  'yetkinlik_talebi.talep_tarihi': 'DEFAULT now(): sistem zaman damgası',
  'sektor_talebi.talep_tarihi': 'DEFAULT now(): sistem zaman damgası',
  'pozisyon.olusturma_tarihi': 'DEFAULT now(): sistem zaman damgası',
  'pozisyon_yetkinlik.min_onay_duzeyi_id': 'DEFAULT 1 (beyan düzeyi); FK TC-N04.118 ile sınanır',
  'pozisyon_yetkinlik.onem':
    "DEFAULT 'zorunlu'; değer kümesi ck_pozisyon_yetkinlik_onem (TC-N04.416)",
  'ogrenci_yetkinlik.eklenme_tarihi': 'DEFAULT now(): sistem zaman damgası',
  'basvuru.basvuru_tarihi': 'DEFAULT now(): sistem zaman damgası',
  'staj.durum': "DEFAULT 'planlandi'; değer kümesi ck_staj_durum (TC-N04.426)",
};
