import { z } from 'zod';
import { MESAJ } from '../errors/messages.js';

// zod'un İngilizce varsayılan mesajları kullanıcıya gösterilmez (sözleşme 5.3).
// Bu modül import edildiğinde genel Türkçe karşılıkları tanımlar. Alana özgü
// mesajlar şemalarda açıkça verilir; bu fonksiyon yalnızca yedek (fallback) görevi görür.
//
// Not: 'input' alanı yalnızca eksik (undefined) ile hatalı tipi (null vb.) ayırmak için
// kullanılır. Eksik alan "zorunlu", null "boş olamaz" olarak raporlanır.
z.config({
  customError: (sorun) => {
    if (sorun.code === 'invalid_type') {
      if (sorun.input === undefined) return MESAJ.alan.zorunlu;
      if (sorun.input === null) return MESAJ.alan.bosOlamaz;
      return MESAJ.alan.gecersizDeger;
    }
    return MESAJ.alan.gecersizDeger;
  },
});
