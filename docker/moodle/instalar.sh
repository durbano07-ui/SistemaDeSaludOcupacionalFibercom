#!/usr/bin/env bash
# Instala el Moodle de prueba y deja MOODLE_URL y MOODLE_TOKEN en .env. Se puede repetir: no borra
# nada y solo hace lo que falte. Ejecutar desde la raíz del proyecto: pnpm moodle:instalar
set -euo pipefail

VERSION=v4.5.17
# Complemento Asistencia (mod_attendance 2024082405, rama oficial para Moodle 4.5)
ASISTENCIA=b1568f7cd538b699969fd02870552d1f22a2f208
compose() { docker compose -f docker/docker-compose.moodle.yml "$@"; }
en_web() { compose exec -T -u www-data web "$@"; }

[ -f .env ] || { echo 'Falta .env: copia .env.example primero' >&2; exit 1; }
compose up -d --wait bd
compose up -d web

compose exec -T web chown www-data:www-data /var/www/html /var/www/moodledata
if ! en_web test -f /var/www/html/version.php; then
  echo "Descargando Moodle $VERSION…"
  en_web bash -c "set -o pipefail; curl -fsSL https://codeload.github.com/moodle/moodle/tar.gz/refs/tags/$VERSION | tar xz --strip-components=1 -C /var/www/html"
fi
en_web cp /opt/smo/config.php /var/www/html/config.php

if ! en_web php /var/www/html/admin/cli/cfg.php --name=siteidentifier >/dev/null 2>&1; then
  echo 'Instalando la base de datos (unos minutos)…'
  en_web php /var/www/html/admin/cli/install_database.php --agree-license --lang=en \
    --adminuser=admin --adminpass='Admin.Moodle.2026' --adminemail=admin@example.com \
    --fullname='Capacitaciones FIBERCOM' --shortname=FIBERCOM
fi

if ! en_web test -f /var/www/html/mod/attendance/version.php; then
  echo 'Instalando el complemento Asistencia…'
  # Se descarga aparte y se mueve al final: si falla la descarga no queda a medias
  en_web bash -c "set -eo pipefail; t=\$(mktemp -d); curl -fsSL https://codeload.github.com/danmarsden/moodle-mod_attendance/tar.gz/$ASISTENCIA | tar xz --strip-components=1 -C \$t; chmod 755 \$t; mv \$t /var/www/html/mod/attendance"
fi
# Complemento propio: siempre se copia, por si cambió
en_web mkdir -p /var/www/html/local/smo
en_web cp -r /opt/smo/local_smo/. /var/www/html/local/smo/
# Los logos del proyecto pueden no ser legibles para www-data: se copian con permiso de lectura
compose exec -T web install -D -m 644 -o www-data -g www-data /opt/marca/logo.png /var/www/html/local/smo/marca/logo.png
compose exec -T web install -D -m 644 -o www-data -g www-data /opt/marca/icono.png /var/www/html/local/smo/marca/icono.png
# Sin nada pendiente, responde que no hace falta actualizar
en_web php /var/www/html/admin/cli/upgrade.php --non-interactive

en_web php /var/www/html/local/smo/cli/marca.php
token=$(en_web php /var/www/html/local/smo/cli/configurar.php)
[[ "$token" =~ ^[0-9a-f]{32}$ ]] || { echo 'No se obtuvo el token de Moodle' >&2; exit 1; }

# El token queda solo en .env (fuera de Git); no se muestra
temporal=$(mktemp)
grep -vE '^MOODLE_(URL|TOKEN)=' .env > "$temporal" || true
[ -z "$(tail -c1 "$temporal")" ] || echo >> "$temporal"
printf 'MOODLE_URL=http://localhost:8088\nMOODLE_TOKEN=%s\n' "$token" >> "$temporal"
cat "$temporal" > .env
rm -f "$temporal"
echo 'Listo: http://localhost:8088 (admin / Admin.Moodle.2026). MOODLE_URL y MOODLE_TOKEN están en .env'
