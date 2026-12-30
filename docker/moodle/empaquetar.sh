#!/usr/bin/env bash
# Arma los complementos para instalarlos en un Moodle 4.5 real desde Administración del sitio →
# Extensiones → Instalar complementos. Ejecutar desde la raíz del proyecto: pnpm moodle:empaquetar
# Deja en salida/moodle/:
#   local_smo.zip       nuestro complemento, con los scripts de configuración (cli/) y los logos
#   mod_attendance.zip  el complemento Asistencia, la misma versión que el Moodle de prueba
set -euo pipefail

# La misma versión de Asistencia que instala docker/moodle/instalar.sh
ASISTENCIA=$(sed -n 's/^ASISTENCIA=//p' docker/moodle/instalar.sh)
destino=salida/moodle
temporal=$(mktemp -d)
trap 'rm -rf "$temporal"' EXIT

mkdir -p "$destino"
rm -f "$destino/local_smo.zip" "$destino/mod_attendance.zip"

# El zip debe traer la carpeta con el nombre del complemento: local_smo → smo
cp -r docker/moodle/local_smo "$temporal/smo"
mkdir -p "$temporal/smo/marca"
cp apps/web/src/assets/logo-fibercom.png "$temporal/smo/marca/logo.png"
cp apps/web/public/favicon.png "$temporal/smo/marca/icono.png"
chmod -R u=rwX,go=rX "$temporal/smo"
(cd "$temporal" && zip -qr - smo) > "$destino/local_smo.zip"

mkdir "$temporal/attendance"
curl -fsSL "https://codeload.github.com/danmarsden/moodle-mod_attendance/tar.gz/$ASISTENCIA" |
  tar xz --strip-components=1 -C "$temporal/attendance"
chmod -R u=rwX,go=rX "$temporal/attendance"
(cd "$temporal" && zip -qr - attendance) > "$destino/mod_attendance.zip"

echo "Listo: $destino/local_smo.zip y $destino/mod_attendance.zip"
