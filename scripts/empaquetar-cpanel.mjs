#!/usr/bin/env node
// Empaqueta el sistema para cPanel ("Setup Node.js App"): una sola aplicación Node.js que sirve
// la API y la web en el mismo dominio.
//
// Uso (desde la raíz):  pnpm empaquetar:cpanel
// Resultado:            salida/smo-cpanel-AAAA-MM-DD.zip
//
// Contenido del zip (carpeta smo/):
//   app.cjs          archivo de inicio para cPanel: lee .env y arranca la API
//   package.json     dependencias de producción (cPanel las instala con "Run NPM Install")
//   dist/            la API compilada, con @smo/shared incluido en dist/_shared
//   public/          la web compilada (la API la sirve con WEB_DIR)
//   assets/          archivos que la API lee (logo de los PDF)
//   firmas/          firma y sello de los médicos (privado; solo si existen en este equipo)
//   .env.ejemplo     variables que hay que completar y renombrar a .env
//   LEEME.txt        pasos para publicarlo
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SALIDA = join(RAIZ, 'salida');
const APP = join(SALIDA, 'smo');
const NODE_MINIMO = '>=20.19';

const ejecutar = (comando, argumentos) =>
  execFileSync(comando, argumentos, { cwd: RAIZ, stdio: 'inherit' });
const leerJson = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));

/** Archivos de una carpeta, recursivo. */
function archivos(carpeta) {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}

// 1. Compilar desde cero (sin restos de compilaciones anteriores)
for (const carpeta of ['packages/shared/dist', 'apps/api/dist', 'apps/web/dist']) {
  rmSync(join(RAIZ, carpeta), { recursive: true, force: true });
}
ejecutar('pnpm', ['--filter', '@smo/shared', 'build']);
ejecutar('pnpm', ['--filter', '@smo/api', 'build']);
ejecutar('pnpm', ['--filter', '@smo/web', 'build']);

// 2. Carpeta de la aplicación
// Solo su carpeta: en salida/ quedan también los complementos de Moodle (pnpm moodle:empaquetar)
rmSync(APP, { recursive: true, force: true });
mkdirSync(APP, { recursive: true });
const soloJs = (origen) => statSync(origen).isDirectory() || origen.endsWith('.js');
cpSync(join(RAIZ, 'apps/api/dist'), join(APP, 'dist'), { recursive: true, filter: soloJs });
cpSync(join(RAIZ, 'packages/shared/dist'), join(APP, 'dist/_shared'), {
  recursive: true,
  filter: soloJs,
});
cpSync(join(RAIZ, 'apps/web/dist'), join(APP, 'public'), { recursive: true });
// Archivos que la API lee al iniciar (el logo de los PDF), en la misma ruta relativa que en apps/api
cpSync(join(RAIZ, 'apps/api/assets'), join(APP, 'assets'), { recursive: true });

// Firma y sello de los médicos: no están en Git; se incluyen si existen en este equipo
const firmas = join(RAIZ, 'apps/api/firmas');
if (existsSync(firmas)) cpSync(firmas, join(APP, 'firmas'), { recursive: true });

// @smo/shared es un paquete del monorepo que npm no puede instalar: se reemplaza por una ruta
// relativa a dist/_shared/index.js en cada archivo de la API que lo importa.
let reemplazos = 0;
for (const archivo of archivos(join(APP, 'dist'))) {
  if (archivo.startsWith(join(APP, 'dist/_shared'))) continue;
  const codigo = readFileSync(archivo, 'utf8');
  if (!codigo.includes("'@smo/shared'")) continue;
  let destino = relative(dirname(archivo), join(APP, 'dist/_shared/index.js'));
  if (!destino.startsWith('.')) destino = `./${destino}`;
  writeFileSync(archivo, codigo.replaceAll("'@smo/shared'", `'${destino}'`));
  reemplazos += 1;
}
const quedan = archivos(join(APP, 'dist')).filter((a) =>
  /['"]@smo\/shared/.test(readFileSync(a, 'utf8')),
);
if (quedan.length > 0) {
  throw new Error(`Quedaron imports de @smo/shared sin reemplazar en:\n${quedan.join('\n')}`);
}

// 3. package.json de producción: las dependencias de la API con la versión exacta instalada
const api = leerJson(join(RAIZ, 'apps/api/package.json'));
const dependencias = {};
for (const nombre of Object.keys(api.dependencies).sort()) {
  if (nombre.startsWith('@smo/')) continue;
  dependencias[nombre] = leerJson(
    join(RAIZ, 'apps/api/node_modules', nombre, 'package.json'),
  ).version;
}
writeFileSync(
  join(APP, 'package.json'),
  `${JSON.stringify(
    {
      name: 'smo-medicina-ocupacional',
      version: leerJson(join(RAIZ, 'package.json')).version ?? '0.1.0',
      private: true,
      description: 'Sistema de Medicina Ocupacional — FIBERCOM ECUADOR (API + web)',
      type: 'module',
      main: 'app.cjs',
      engines: { node: NODE_MINIMO },
      scripts: { start: 'node app.cjs' },
      dependencies: dependencias,
    },
    null,
    2,
  )}\n`,
);

// 4. Archivo de inicio. cPanel (Passenger) carga el archivo de inicio con require(), así que es
// CommonJS y arranca la API (ES modules) con import(). Passenger decide el puerto real.
writeFileSync(
  join(APP, 'app.cjs'),
  `// Archivo de inicio para cPanel ("Setup Node.js App" → Archivo de inicio: app.cjs).
'use strict';
const path = require('node:path');

// Variables: las de cPanel tienen prioridad; el resto se lee de .env (junto a este archivo).
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
// Este paquete es solo para producción: el lanzador de Node del hosting puede pasar
// NODE_ENV=development según el "Application mode", y eso activaría pino-pretty (no instalado).
process.env.NODE_ENV = 'production';
process.env.PORT = process.env.PORT || '3000';
process.env.WEB_DIR = process.env.WEB_DIR || path.join(__dirname, 'public');

import('./dist/main.js').catch((error) => {
  console.error('No se pudo iniciar la aplicación:', error);
  process.exit(1);
});
`,
);

// 5. Plantilla de variables (sin secretos) e instrucciones
writeFileSync(
  join(APP, '.env.ejemplo'),
  `# Copie este archivo como .env (en la misma carpeta) y complete los valores.
# Nunca lo comparta: tiene las contraseñas y secretos del sistema.

NODE_ENV=production
TZ=America/Guayaquil
# Puerto interno (cPanel decide el real; déjelo así)
PORT=3000
LOG_LEVEL=info

# Base de datos de cPanel: mysql://USUARIO:CONTRASEÑA@localhost:3306/NOMBRE_BASE
# (si la contraseña tiene símbolos como @ : / # escríbalos codificados: @ → %40, # → %23)
DATABASE_URL=mysql://USUARIO:CONTRASENA@localhost:3306/fiberc1_sistema_medicina_ocupacional

# Dirección del sistema (el subdominio), con https y sin / al final
CORS_ORIGIN=https://SUBDOMINIO.fibercom.ec

# Secretos: tres valores distintos y aleatorios (no reutilice los de desarrollo).
# JWT_SECRET y JWT_REFRESH_SECRET: 48 o más caracteres. TOTP_ENCRYPTION_KEY: 32 bytes en base64.
JWT_SECRET=
JWT_REFRESH_SECRET=
TOTP_ENCRYPTION_KEY=

# Inicio de sesión con Google y atención virtual con Google Meet (opcionales)
# GOOGLE_CLIENT_ID=
# GOOGLE_CLIENT_SECRET=
# GOOGLE_MEET_REFRESH_TOKEN=

# Correo para enviar la receta y el certificado (opcional; sin él, el envío responde 503)
# SMTP_HOST=
# SMTP_PORT=465
# SMTP_SEGURO=true
# SMTP_USUARIO=
# SMTP_CONTRASENA=
# CORREO_REMITENTE="FIBERCOM Medicina Ocupacional <medicina@fibercom.ec>"

# Moodle de las capacitaciones (opcional; sin él se registran solo en este sistema)
# MOODLE_URL=
# MOODLE_TOKEN=
`,
);
writeFileSync(
  join(APP, 'LEEME.txt'),
  `SISTEMA DE MEDICINA OCUPACIONAL — PUBLICACIÓN EN CPANEL
=======================================================

Requisitos: Node.js ${NODE_MINIMO.replace('>=', '')} o superior en "Setup Node.js App" y la base de datos
ya actualizada (actualizar-hosting-smo-*.sql).

1. Subdominio: en cPanel → Dominios, cree el subdominio (por ejemplo medicina.fibercom.ec) y
   active SSL (AutoSSL / Let's Encrypt).

2. Archivos: en el Administrador de archivos, suba este zip a su carpeta personal (fuera de
   public_html) y extráigalo. Queda la carpeta smo/.

3. Variables: dentro de smo/, copie .env.ejemplo como .env y complételo.

4. Aplicación: cPanel → Setup Node.js App → Crear aplicación:
     Versión de Node.js ......... 20.20.2 (o la más alta)
     Modo de aplicación ......... Production
     Raíz de aplicación ......... smo
     URL de la aplicación ....... el subdominio
     Archivo de inicio .......... app.cjs
   Pulse CREATE, luego "Run NPM Install" y al final RESTART.

5. Pruebe https://SUBDOMINIO/api/v1/salud: debe responder {"estado":"ok",...,"baseDatos":"ok"}.
   Luego abra https://SUBDOMINIO.

Para actualizar: reemplace dist/ y public/ (y package.json si cambió; entonces "Run NPM Install"),
y pulse RESTART. El archivo .env se conserva.
`,
);

// 6. Zip
const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
const zip = join(SALIDA, `smo-cpanel-${fecha}.zip`);
execFileSync('zip', ['-qr', zip, 'smo'], { cwd: SALIDA, stdio: 'inherit' });
if (!existsSync(zip)) throw new Error('No se creó el zip');
// Herramienta de terminal: el resumen final es su salida
// eslint-disable-next-line no-console
console.log(
  `\nListo: ${relative(RAIZ, zip)} (${(statSync(zip).size / 1024 / 1024).toFixed(1)} MB, ` +
    `${reemplazos} archivos con @smo/shared enlazado a dist/_shared)`,
);
