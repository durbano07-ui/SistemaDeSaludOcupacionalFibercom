# Sistema de Medicina Ocupacional — FIBERCOM ECUADOR

Monolito modular en TypeScript: API REST en NestJS + aplicación web en React, sobre MariaDB 11.4.

## Requisitos

- Node.js 26 LTS (`nvm use` lee `.nvmrc`)
- pnpm 12
- Docker 29 con Docker Compose
- VS Code con las extensiones recomendadas (`.vscode/extensions.json`)

## 1. Variables de entorno

```bash
cp .env.example .env
```

Correo (receta y certificado al paciente): en desarrollo `pnpm db:up` levanta también
[Mailpit](http://localhost:8025), que recibe los correos sin enviarlos (`SMTP_HOST=127.0.0.1`,
`SMTP_PORT=1025`). En producción se ponen el servidor y la cuenta reales (`SMTP_USUARIO`,
`SMTP_CONTRASENA`; en Gmail, una contraseña de aplicación). Sin `SMTP_HOST` la API arranca igual
y el envío responde 503.

Inicio de sesión con Google (opcional): cree en Google Cloud Console un ID de cliente OAuth de tipo
«Aplicación web» con el origen autorizado `http://localhost:5173` y póngalo en `GOOGLE_CLIENT_ID`
(`.env`) y en `VITE_GOOGLE_CLIENT_ID` (`apps/web/.env`, ver `apps/web/.env.example`). Solo pide
nombre y correo, así que Google no exige verificar la aplicación. Sin estas variables el login
funciona solo con usuario y contraseña.

Si el puerto 3306 ya está ocupado (por ejemplo, por una MariaDB instalada en el sistema),
cambie `DB_PUERTO_HOST=3307` y el puerto de `DATABASE_URL` en `.env`.

## 2. Levantar la base de datos

```bash
pnpm db:up
```

Crea el contenedor `smo-mariadb` (MariaDB 11.4, base `smo_desarrollo`, usuario `smo`) y, la
primera vez, carga los scripts `bd/01` a `bd/10` (31 tablas y 719 categorías CIE-10 de las letras A,
G, H, J, L, M, S, T y Z).
En una base recién creada, registre en Prisma que esas migraciones ya están aplicadas
(después de `pnpm install`):

```bash
pnpm --filter @smo/api exec prisma migrate resolve --applied 0_init
pnpm --filter @smo/api exec prisma migrate resolve --applied 1_ampliacion_modelo
pnpm --filter @smo/api exec prisma migrate resolve --applied 2_diagnosticos_adicionales
pnpm --filter @smo/api exec prisma migrate resolve --applied 3_metas_sst
pnpm --filter @smo/api exec prisma migrate resolve --applied 4_tipos_evento_grupos
pnpm --filter @smo/api exec prisma migrate resolve --applied 5_medicamento_texto
pnpm --filter @smo/api exec prisma migrate resolve --applied 6_envio_documentos
pnpm --filter @smo/api exec prisma migrate resolve --applied 7_login_google
pnpm --filter @smo/api exec prisma migrate resolve --applied 8_reunion_virtual
pnpm --filter @smo/api exec prisma migrate resolve --applied 9_cie10_categorias
```

En una base que ya existía, aplique los scripts nuevos de `bd/` en orden (por ejemplo
`docker exec -i smo-mariadb mariadb -usmo -psmo_local smo_desarrollo < bd/03-diagnosticos-adicionales.sql`)
y márquelos como aplicados con el `migrate resolve` correspondiente.

Para empezar desde cero:

```bash
pnpm db:down && docker volume rm smo-mariadb-datos && pnpm db:up
```

## 3. Instalar

```bash
pnpm install
```

## 4. Usuarios de desarrollo

Defina `SEED_ADMIN_PASSWORD` y `SEED_MEDICO_PASSWORD` en `.env` y ejecute:

```bash
pnpm db:seed
```

Crea `admin` (Administrador) y `medico` (Médico ocupacional) y, además, datos clínicos FICTICIOS:
departamentos y cargos, 30 trabajadores (Guaranda y San Miguel), 60 códigos CIE-10, 25
medicamentos y unas 40 atenciones de los últimos 4 meses (un paciente con 12). No duplica lo que
ya existe y no corre con `NODE_ENV=production`.

## 5. Desarrollo

```bash
pnpm dev
```

- API: http://localhost:3000/api/v1 — salud en `GET /api/v1/salud`
- Swagger: http://localhost:3000/api/docs (solo fuera de producción)
- Web: http://localhost:5173 (el proxy de Vite envía `/api` a la API)
  - `/login` → el administrador va a `/admin`; el médico y el personal de apoyo a `/medico`
  - `/estado`: estado de la API y de la base (público)

Ver la base con Prisma Studio: `pnpm db:studio`.

## 6. Pruebas y calidad

Las pruebas de integración usan la base **`smo_pruebas`** (nunca la de desarrollo). Un contenedor
nuevo la crea solo; en uno que ya existía, créela (o recréela desde cero) con:

```bash
pnpm db:pruebas
```

```bash
pnpm test     # Vitest: shared, api (unitarias + integración con smo_pruebas) y web
pnpm lint     # ESLint
pnpm typecheck  # TypeScript en todo el código, incluidas las pruebas
pnpm format   # Prettier
pnpm build    # compila shared, api y web
```

Pruebas de caja blanca (camino básico y cobertura de ramas): plan y resultados en
[`docs/pruebas/caja-blanca.md`](docs/pruebas/caja-blanca.md). Pruebas de caja negra (equivalencia,
límites, tablas de decisión, estados): [`docs/pruebas/caja-negra.md`](docs/pruebas/caja-negra.md). Cobertura:
`pnpm --filter @smo/shared test:cobertura` y `pnpm --filter @smo/api test:cobertura`.

Cada commit pasa por lint-staged (ESLint + Prettier) y commitlint (Conventional Commits:
`feat:`, `fix:`, `chore:`, `docs:`, `test:`…).

## Autenticación y permisos

- `POST /api/v1/auth/login` → `{ accessToken, usuario }`; en la web el access token (JWT, 15 min)
  vive solo en memoria. El refresh token (7 días) viaja en la cookie HttpOnly `smo_renovacion`
  (`Path=/api/v1/auth`, `SameSite=Strict`) y en la base solo se guarda su SHA-256.
- `POST /api/v1/auth/google` con `{ credencial }` (el ID token de Google) → la misma respuesta y
  cookie que el login. El correo verificado por Google debe ser el de un usuario activo; la primera
  vez se guarda su `google_id` y desde entonces la cuenta solo entra con ese Google (409 si es
  otro). Respeta el bloqueo por intentos fallidos (423); 401 si no hay usuario activo con ese
  correo; 503 sin `GOOGLE_CLIENT_ID`.
- `POST /auth/refresh` rota el refresh token; reutilizar uno ya rotado revoca la sesión.
- `POST /auth/logout` (idempotente) · `GET /auth/perfil`.
- 5 intentos fallidos bloquean la cuenta 15 minutos (`MAX_INTENTOS`, `BLOQUEO_MINUTOS`).
- Toda ruta exige token salvo las marcadas con `@Publico()`. Para exigir permisos:

```ts
@Controller('pacientes')
@RequierePermiso('datos_clinicos') // para todo el controlador
export class PacientesController {
  @Get(':id')
  obtener(@UsuarioActual() usuario: UsuarioPeticion) {
    // usuario: { idUsuario, idSesion, rol, permisos }
  }

  @Post()
  @RequierePermiso('datos_clinicos', 'atenciones') // reemplaza al del controlador: exige ambos
  crear() {}
}
```

En la web, `usePermiso('codigo')` o `<Permitido permiso="codigo">` ocultan lo que el usuario no
puede usar. Auditoría: `AuditoriaService.registrar({ accion, modulo, ... })` toma el usuario, la
sesión y la IP de la petición.

## Atenciones médicas

Pantalla del médico (`/medico`): tarjeta del paciente, búsqueda de pacientes, pestañas Atenciones
y Consultas anteriores, nueva atención (evolución, signos vitales, receta, certificado) y receta o
certificado listos para imprimir.

| Endpoint (`/api/v1`)                                                                                                                                 | Permiso          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `GET /pacientes?q=` · `GET /pacientes/:id` · `GET /pacientes/:id/atenciones?mes=AAAA-MM` · `GET /pacientes/:id/atenciones/historial?pagina=&tamano=` | `datos_clinicos` |
| `GET /atenciones/:id`                                                                                                                                | `datos_clinicos` |
| `POST /atenciones` · `GET /cie10?q=` · `GET /medicamentos?q=`                                                                                        | `atenciones`     |
| `POST /atenciones/:id/certificado` · `POST /atenciones/:id/enviar` (receta o certificado en PDF al correo del paciente)                              | `atenciones`     |

- Cada atención tiene un diagnóstico principal (`atencion.id_cie10`, el que abre o continúa el
  caso) y hasta 5 adicionales (`atencion_diagnostico`). Si alguno es S o T se pregunta si ocurrió
  en el trabajo.
- Toda la atención (caso, atención, evolución, receta, detalle, certificado) se guarda en una
  transacción (`registro-atencion.ts`). Primera: cierra el caso abierto y abre otro; subsecuente:
  se suma al caso abierto (409 si no hay).
- Códigos ATE/EVO/CER-AAAA-NNNN por año: `SELECT … FOR UPDATE` dentro de la transacción y hasta 3
  reintentos ante choques (índice único o deadlock).
- Alergias: si un medicamento coincide con `historia_clinica.alergias`, la API responde 422 hasta
  que llegue `recetarDeTodosModos: true`; la advertencia queda en `receta_medica.advertencias`.
- Envío por correo: la API genera el PDF de la receta o del certificado (`documentos-pdf.ts`, mismo
  formato que el impreso) y lo envía por SMTP al correo registrado del paciente (el médico no lo
  escribe). Cada intento queda en `envio_documento` (`enviado`
  o `fallido`, con el motivo) y en la auditoría (`enviar`); la atención muestra "Receta enviada" /
  "Certificado enviado" con el último envío correcto. Respuestas: 409 si la atención no tiene ese
  documento o el paciente no tiene correo, 503 si no hay SMTP configurado y 502 si el servidor de
  correo lo rechaza.
- Fechas: instantes en UTC en la base y hora de Ecuador en la interfaz; columnas DATE como
  'AAAA-MM-DD' sin conversión. Las reglas compartidas viven en `packages/shared/src/atenciones`.

## Atención virtual (Google Meet)

En la pestaña Atenciones del paciente, **Atención virtual** crea una reunión de Google Meet y
envía el enlace al correo registrado del paciente (por el SMTP del sistema). El médico la abre con
**Abrir Google Meet** y, al terminar, **Registrar la atención** abre "Nueva atención" enlazada a
la reunión. Mientras no se registre, la pestaña muestra el aviso "Atención virtual en curso" (las
últimas 4 horas) con el enlace y, si el correo falló, **Reenviar enlace**.

| Endpoint (`/api/v1`, permiso `atenciones`)        | Qué hace                                                          |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| `POST /atenciones-virtuales` con `{ idPaciente }` | Crea la reunión y envía el enlace → 201 con la reunión            |
| `GET /atenciones-virtuales/pendiente?idPaciente=` | Reunión del médico con el paciente sin atención registrada        |
| `POST /atenciones-virtuales/:id/reenviar`         | Reenvía el enlace (502 si el servidor de correo lo rechaza)       |
| `POST /atenciones` con `idReunionVirtual`         | Registra la atención y la enlaza (409 si la reunión ya tiene una) |

- Cada reunión queda en `reunion_virtual` (`bd/09`): paciente, médico, enlace, id del evento,
  correo y estado del envío, y la atención registrada. En la auditoría: `crear` y `enviar`
  (módulo `atencion_virtual`).
- La reunión es un evento en el calendario de la **cuenta de Google del consultorio** (soporte
  técnico), con el paciente y el médico como invitados para que entren sin "pedir unirse". El
  título no lleva nombres ni diagnósticos, los invitados no se ven entre sí y Google no envía
  correos (`sendUpdates=none`).
- Si el correo falla, la reunión igual se crea (`estadoEnvio: fallido`) y el enlace se puede
  reenviar o compartir. 409 si el paciente no tiene correo o está inactivo; 503 si falta configurar
  Google o el SMTP, o si la cuenta perdió el permiso.

**Configuración (una sola vez)**, en el mismo proyecto de Google Cloud del inicio de sesión:

1. _APIs y servicios → Biblioteca_: habilitar **Google Calendar API**.
2. _Pantalla de consentimiento de OAuth_: agregar el alcance
   `https://www.googleapis.com/auth/calendar.events` y **publicar** la app ("En producción"). En
   modo "Prueba" el permiso vence a los 7 días. Sin la verificación de Google, al autorizar se verá
   "Google no verificó esta app": _Configuración avanzada → Ir a …_ (solo lo ve la cuenta del
   consultorio, una vez).
3. _Credenciales → el cliente OAuth "Aplicación web"_: agregar
   `http://localhost:5555/oauth2callback` en "URI de redireccionamiento autorizados" y copiar el
   secreto del cliente en `GOOGLE_CLIENT_SECRET` del `.env`.
4. `pnpm --filter @smo/api google:autorizar`: abrir el enlace que muestra, iniciar sesión con la
   cuenta de soporte técnico y aceptar. Copiar la línea `GOOGLE_MEET_REFRESH_TOKEN=…` al `.env` y
   reiniciar la API.

Si la cuenta cambia de contraseña o se le quita el acceso a la app, la API responde 503 ("ya no
tiene permiso"): basta con repetir el paso 4.

## Reportes y estadísticas

Pantalla `/medico/reportes` (permiso `reportes`): Registro mensual, Consolidado anual, Informe
trimestral SST (con metas editables), Morbilidad CIE-10 y Estadísticas de gestión, con filtros de
año, mes o trimestre, base y cargo. Todo se calcula del registro de atenciones con consultas
agregadas en SQL.

| Endpoint (`/api/v1`)                                                                                                  | Permiso       |
| --------------------------------------------------------------------------------------------------------------------- | ------------- |
| `GET /reportes/{registro-mensual,consolidado-anual,informe-trimestral,morbilidad,gestion}` · `GET /reportes/opciones` | `reportes`    |
| `GET /reportes/{tipo}/excel` · `GET /reportes/{tipo}/pdf` (los 4 primeros; quedan en auditoría)                       | `reportes`    |
| `GET /metas-sst` · `PUT /metas-sst/:indicador`                                                                        | `reportes`    |
| `GET /admin/estadisticas/{rendimiento,usuarios,modulos}` · `GET /admin/estadisticas/rendimiento/{rutas,recursos}`     | `supervision` |
| `GET /logs/{opciones,auditoria,sesiones,accesos-fallidos}` · `GET /logs/auditoria/:id` · `GET /logs/auditoria/excel`  | `supervision` |

- Fechas: los reportes agrupan por día/mes/trimestre de Ecuador con un desplazamiento FIJO de
  −5 h (`DATE_SUB(fecha, INTERVAL 5 HOUR)`), sin `CONVERT_TZ`.
- Morbilidad: solo atenciones primeras, por diagnóstico principal.
- PDF: `PdfService` (Puppeteer) usa Chrome/Chromium del sistema. Si no está en una ruta habitual,
  defina `PUPPETEER_EXECUTABLE_PATH`; en Docker o CI sin sandbox, `PDF_SIN_SANDBOX=true`.
- Estadísticas del administrador: el **tiempo de respuesta se guarda en memoria** (últimas 24 h)
  y se pierde si se reinicia la API. Usuarios activos y módulos se consultan en el momento.

## Pestaña Base de datos

Pantalla `/admin/base-datos` (permiso `base_datos`): las tablas tal como están en MariaDB, para no
entrar directo a la base. Los catálogos se crean y editan; el resto es de solo lectura.

1. Al entrar, la web pide `POST /base-datos/codigo`: un código de 6 dígitos llega al correo del
   usuario y vale **2 minutos**. Se puede reenviar a los 30 s (429 antes, y más de 5 en 15 min);
   409 sin correo registrado, 503 sin SMTP.
2. `POST /base-datos/verificar` con `{ codigo }` → `{ token, expira }`: un JWT (aud `base_datos`,
   15 min) atado al usuario y a la sesión. 400 si el código es incorrecto o venció; al quinto
   intento fallido se anula. Queda en la auditoría como `acceso_bd` / `acceso_bd_fallido`.
3. Las demás rutas exigen ese token en la cabecera `X-Acceso-BD` (`AccesoBdGuard`); sin él o
   vencido → 403 con `codigo: "ACCESO_BD_REQUERIDO"` y la web vuelve a pedir el código. El token
   vive solo en el estado de la página: al salir de la pestaña se descarta y al volver se pide
   otro código.

| Endpoint (`/api/v1/base-datos`)                                        | Qué hace                                                         |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /tablas`                                                          | Tablas permitidas con su modo (`edicion`/`lectura`) y filas      |
| `GET /tablas/:tabla`                                                   | Estructura: columnas, tipos, claves, referencias (audita `leer`) |
| `GET /tablas/:tabla/registros?pagina=&tamano=&buscar=&orden=-col`      | Registros paginados (máx. 100), búsqueda en columnas de texto    |
| `POST /tablas/:tabla/registros` · `PATCH /tablas/:tabla/registros/:id` | Crear / editar (solo catálogos; audita `crear`/`actualizar`)     |

- Lista blanca en `apps/api/src/modules/base-datos/tablas-permitidas.ts`. Editables: `base`,
  `departamento`, `cargo`, `cie10`, `medicamento`, `presentacion`, `grupo_vulnerable`,
  `discapacidad`, `enfermedad_catastrofica`, `meta_sst`. Solo lectura: `rol`, `permiso`,
  `rol_permiso` (el código depende de sus códigos) y las tablas clínicas y de usuarios. Nunca
  aparecen `auditoria`, `sesion` ni `_prisma_migrations`, ni las columnas `contrasena_hash`,
  `totp_secreto` y `google_id` de `usuario`.
- La estructura se lee de `INFORMATION_SCHEMA` (una vez por proceso) y el formulario de la web se
  genera de ella; las reglas de validación (`esquemaRegistro`) son las mismas en la web y la API.
  Las columnas autoincrementales, `ON UPDATE` y con `current_timestamp()` no se escriben, y la
  clave primaria no se cambia al editar.
- SQL directo con nombres de la lista blanca y valores siempre como parámetros. Los errores de
  MariaDB se traducen: valor único repetido → 409, referencia inexistente o regla `CHECK` → 400.
- No hay eliminar: la auditoría no tiene la acción `eliminar` (sería un cambio en la base).
- Los códigos viven en memoria de la API: si se reinicia, basta con pedir otro.

## Publicación en cPanel

En el hosting el sistema corre como **una sola aplicación Node.js** ("Setup Node.js App") que
sirve la API y la web en el mismo dominio, así que la web sigue llamando a `/api/v1` sin CORS.

```bash
pnpm empaquetar:cpanel   # → salida/smo-cpanel-AAAA-MM-DD.zip
```

El script compila todo desde cero y arma la carpeta `smo/`:

- `app.cjs`: archivo de inicio. Lee el `.env` de esa carpeta y arranca la API.
- `dist/`: la API compilada, con `@smo/shared` incluido en `dist/_shared`.
- `public/`: la web compilada.
- `package.json`: las dependencias de producción con su versión exacta.
- `.env.ejemplo` y `LEEME.txt`: la plantilla de variables y los pasos en cPanel.

Con la variable `WEB_DIR` (que `app.cjs` apunta a `public/`), la API sirve la web:

- Los archivos de `assets/` llevan caché de un año, porque cambian de nombre en cada versión.
- Cualquier otra ruta que no sea `/api/v1/...` devuelve `index.html`.
- Las páginas tienen su propia CSP (`CSP_WEB` en `app.setup.ts`), que solo deja pasar el botón de
  Google. La API conserva la suya.

Restricciones del hosting:

- **Node.js 20:** es la versión más alta del cPanel actual. La API funciona en 20.19 o superior.
  Por eso `argon2` está fijado en 0.44, porque 0.45 se cae al cargar en Node 20.
- **PDF:** necesitan Chrome en el servidor. En un hosting compartido normalmente no hay, así que
  el envío por correo y el «Exportar PDF» de los reportes responden 503. La receta y el certificado
  se siguen imprimiendo o guardando en PDF desde el navegador.
- **Base de datos:** la estructura se actualiza importando en phpMyAdmin el SQL con los scripts
  `bd/` que falten.
- **Google:** el subdominio tiene que agregarse como origen autorizado del cliente OAuth.

## Estructura

```
apps/
  api/                 NestJS 12 + Prisma 7 (adaptador MariaDB)
    prisma/            schema.prisma (de `prisma db pull`), migraciones, seed.ts y seed-clinico.ts
    src/modules/       un módulo por dominio (salud, auth, auditoria, pacientes, atenciones,
                       catalogos, reportes, estadisticas)
    src/common/        filtro Problem Details (RFC 9457), pipe Zod, contexto de petición, PDF
    src/config/        validación de variables de entorno
    test/              pruebas de integración (Supertest)
  web/                 React 19 + Vite 8 + IBM Carbon (tema FIBERCOM)
    src/layouts/       layouts de administrador y médico
    src/auth/          sesión (ProveedorAuth), rutas protegidas, usePermiso
    src/medico/        pantalla del médico: tarjeta, búsqueda, pestañas, nueva atención, documentos
    src/reportes/      pantalla de reportes (pestañas, filtros, exportaciones, metas SST)
    src/admin/         estadísticas del administrador
    src/paginas/       páginas (Login, Estado)
    src/lib/           cliente de la API, TanStack Query, formularios, fechas
packages/
  shared/              esquemas Zod, reglas y tipos compartidos (auth, atenciones, pacientes, fechas)
bd/                    01-estructura.sql y 02-ampliacion-modelo.sql (estructura oficial)
docker/                MariaDB 11.4 para desarrollo y creación de smo_pruebas
```

## Base de datos y Prisma

- La estructura oficial es `bd/01-estructura.sql`. El `schema.prisma` se obtiene con
  `pnpm --filter @smo/api prisma:pull`; los nombres PascalCase/camelCase se conservan al reintrospectar.
- Prisma no representa los CHECK, la columna generada `caso.caso_abierto` (solo lectura) ni la
  colación `utf8mb4_uca1400_ai_ci`; por eso `0_init` es solo una migración base marcada como aplicada.
