#!/bin/sh
# docker-entrypoint-initdb.d/03-roller.sh olarak çalışır (01-schema.sql ve 02-seed.sql'den sonra).
# APP_DB_PASSWORD ortam değişkeni psql'e \getenv ile okutulur: parola komut satırında (ps çıktısı)
# ve bu betiğin metninde görünmez; tırnaklamayı roller.sql içindeki :'app_sifre' yapar.
# roller.sql, entrypoint'in kendiliğinden çalıştırmaması için initdb.d DIŞINA bağlanır
# (aksi halde değişkensiz çalışıp hata verirdi).
set -eu

if [ -z "${APP_DB_PASSWORD:-}" ]; then
  echo "HATA: APP_DB_PASSWORD tanımlı değil; staj_app rolü oluşturulamaz." >&2
  exit 1
fi

# -c ve -f aynı psql oturumunda sırayla işlenir; \getenv ile atanan değişken roller.sql'de geçerlidir.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -c '\getenv app_sifre APP_DB_PASSWORD' \
  -f /opt/staj/roller.sql
