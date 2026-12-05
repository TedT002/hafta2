// db/seed.sql sözleşmesine bağlı sabit değerler: E2E testlerinin seed'den varsaydığı TEK yer.
//
// Testlerde seed'e ait ad/kullanıcı adı doğrudan yazılmaz; buradan içe aktarılır. db/seed.sql
// değişirse (ör. firma yeniden adlandırılırsa) yalnızca bu dosya güncellenir ve hangi testlerin
// etkilendiği içe aktarma izinden bulunur. Değerler seed.sql'deki kayıtlarla BİREBİR aynı olmalıdır.

/** db/seed.sql: seed firmasının görünen adı (benzersizlik çakışması testleri için). */
export const SEED_FIRMA_AD = 'Bulut Yazılım A.Ş.';

/** db/seed.sql: aynı firmanın kullanıcı adı (küçük harf; benzersizlik çakışması testleri için). */
export const SEED_KULLANICI_ADI = 'bulutyazilim';

/** db/seed.sql: kullanımda olan (pozisyon/öğrenci beklentisi bağlı) yetkinlik; silinemez olmalı. */
export const SEED_YETKINLIK_AD = 'Python';

/** db/seed.sql: SEED_YETKINLIK_AD'ın bağlı olduğu yetkinlik kategorisi. */
export const SEED_KATEGORI_AD = 'Programlama Dili';

/** db/seed.sql: karşılaştırma ve rapor testlerinin kullandığı, çok sayıda aktif pozisyonu olan sektör. */
export const SEED_SEKTOR_AD = 'Yazılım';
