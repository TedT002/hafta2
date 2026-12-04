import pino, { type LoggerOptions } from 'pino';

// Yapısal (JSON) log. Alan adları sözleşme 6.7'ye göre Türkçedir.
// Seviye, server.ts açılışta LOG_LEVEL ile ayarlanır; burada varsayılan 'info'.
//
// Redaksiyon: parola, hash, gövde ve e-posta hiçbir koşulda log'a düşmemeli.
// Bağlantı dizeleri de sır içerdiği için maskelenir (sözleşme 6.6).
export const loggerSecenekleri: LoggerOptions = {
  level: 'info',
  messageKey: 'mesaj',
  timestamp: () => `,"zaman":"${new Date().toISOString()}"`,
  formatters: {
    level: (etiket) => ({ seviye: etiket }),
  },
  redact: {
    paths: [
      'sifre',
      'sifre_hash',
      '*.sifre',
      '*.sifre_hash',
      '*.*.sifre',
      'body',
      '*.body',
      'req.body',
      'eposta',
      '*.eposta',
      'DATABASE_URL',
      'TEST_DATABASE_URL',
      'databaseUrl',
      'testDatabaseUrl',
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-csrf-token"]',
      'res.headers["set-cookie"]',
      'mevcut_sifre',
      'yeni_sifre',
      'yeni_sifre_tekrar',
      'csrf_token',
      '*.mevcut_sifre',
      '*.yeni_sifre',
      '*.yeni_sifre_tekrar',
      '*.csrf_token',
    ],
    censor: '[GIZLI]',
  },
};

export const logger = pino(loggerSecenekleri);
