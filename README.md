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

## Capacitaciones y Moodle

Al registrar una capacitación en `/medico/capacitaciones`, el sistema crea su curso en Moodle (una
sección por subtema) y matricula al personal elegido. Es opcional: sin `MOODLE_URL` y `MOODLE_TOKEN`
las capacitaciones se registran solo aquí.

- **Cuentas:** el usuario es la cédula. Se reusa la cuenta que ya exista con esa cédula o ese correo;
  si no hay, se crea y Moodle envía la contraseña por correo. Quien no tiene correo no se matricula.
- **Profesor:** quien registra la capacitación queda como profesor del curso.
- **Secciones:** cada subtema recuerda su sección de Moodle, así que se reconoce aunque se renombre
  allá. Solo se le cambia el nombre si el título cambia en el sistema.
- **Hora de inicio:** se usa para la sesión de asistencia en Moodle; como la fecha, no se cambia desde el
  día de la capacitación. Las capacitaciones anteriores quedaron a las 08:00 (`bd/14`).
- **Material y evaluaciones:** los carga el profesor a mano en Moodle, porque sus servicios web no permiten
  crear actividades. El formulario pide solo los datos, los subtemas y el
  personal; al registrar aparece el botón que lleva al curso.
- **Asistencia:** se toma en el sistema desde el día de la capacitación (ícono de la columna Asistencia) y sale en
  el informe. Se copia a Moodle si tiene el complemento
  [Attendance](https://moodle.org/plugins/mod_attendance); lo que se cambie en Moodle no vuelve, y al
  guardar aquí se reemplaza. El motivo de cada ausencia pasa a «Observaciones» con un complemento
  propio, `docker/moodle/local_smo`: se copia en `local/smo` de Moodle y se instala desde
  _Administración del sitio → Notificaciones_. El mismo complemento renombra en Moodle «Falta
  injustificada» a «Ausente» (sigla A), como en el sistema.
- **Reportes** (botón «Reportes» de la pantalla), en cuatro pestañas:
  - _Capacitaciones_ y _Asistencia_: datos del año con gráficos, por mes, base y persona, y las ausencias con
    su motivo; Excel o PDF (`GET /capacitaciones/reporte[/excel|/pdf]?anio=`). El porcentaje cuenta solo a
    quienes ya se les tomó la asistencia.
  - _Calificaciones_: las notas de las evaluaciones y tareas de cada curso de Moodle, sobre 10, con el total
    del curso de Moodle como promedio (resaltado) y el promedio general de cada persona; Excel
    (`GET /capacitaciones/calificaciones[/excel]?anio=`). Se leen de Moodle en cada consulta. La actividad
    Asistencia que crea el sistema no se califica (lo hace `local_smo` 1.2), así que no cuenta en el total.
  - _Plan anual_: lo planificado por mes (tema, dirigido a, horas, responsable), enlazado con la capacitación
    que lo cumple; estado de cada punto (ejecutada, programada, pendiente, atrasada), % de cumplimiento y las
    capacitaciones fuera del plan; Excel o PDF (`/capacitaciones/plan`, tabla `capacitacion_plan`).
- **Recordatorios por correo:** a los matriculados con correo, 24 horas y 2 horas antes del inicio (tarea cada
  10 minutos; cada uno se envía una sola vez). Llevan tema, fecha, hora, duración, subtemas y el enlace al
  curso de Moodle. Necesitan el correo configurado (`SMTP_*`); en desarrollo llegan a Mailpit
  (http://localhost:8025).
- **Entrar a Moodle sin contraseña:** «Ir a Moodle» y el ícono del curso en la tabla abren Moodle con
  la cuenta propia de quien usa el sistema (`POST /capacitaciones/moodle/acceso`, en auditoría como
  `iniciar_sesion`). La API pide a Moodle un enlace de un solo uso que vale un minuto
  (`local_smo_enlace_acceso`, local_smo 1.3) y `local/smo/entrar.php` inicia la sesión. Si la persona
  aún no tiene cuenta, se le crea con su cédula. Nunca sirve para administradores de Moodle.
- **Si Moodle falla**, la capacitación se guarda y queda «Pendiente»; «Crear en Moodle» reintenta sin
  duplicar nada. Al eliminar una capacitación se elimina también su curso.

Moodle de prueba en Docker, con su propia base:

```bash
pnpm db:up             # Mailpit recibe los correos de las cuentas
pnpm moodle:instalar   # instala Moodle 4.5 y escribe MOODLE_URL y MOODLE_TOKEN en .env
pnpm moodle:up         # después, solo para encenderlo (y moodle:down para apagarlo)
```

Queda en <http://localhost:8088>, en español y con la imagen de FIBERCOM. Tras instalarlo hay que reiniciar la API.

### Moodle en producción (cPanel)

Moodle **4.5** (la misma versión que el de prueba), instalado con Softaculous en un subdominio
(`https://capacitaciones.fibercom.ec`), con la tarea de cron cada minuto que Softaculous crea.

1. `pnpm moodle:empaquetar` deja en `salida/moodle/` `mod_attendance.zip` (Asistencia) y `local_smo.zip`
   (complemento propio, con la imagen de FIBERCOM y los scripts de configuración en `cli/`).
2. En Moodle: Administración del sitio → Extensiones → Instalar complementos: subir primero
   `mod_attendance.zip` y después `local_smo.zip`, y confirmar la actualización.
3. Sin terminal, los scripts se ejecutan con dos tareas de cron temporales (cPanel → Cron Jobs), con
   el mismo `php` que usa la tarea de Moodle:

   ```bash
   php -q ~/capacitaciones.fibercom.ec/local/smo/cli/marca.php > ~/smo-marca.log 2>&1
   php -q ~/capacitaciones.fibercom.ec/local/smo/cli/configurar.php > ~/smo-token.txt 2> ~/smo-configurar.log
   ```

   `marca.php` pone el idioma, los logos, los colores y el diseño de la página de acceso;
   `configurar.php` crea la cuenta `smo_integracion` con sus permisos y escribe solo el token. Se pueden
   repetir. Después se borran las dos tareas y los archivos (`smo-token.txt` tiene el token).

4. En el `.env` del sistema: `MOODLE_URL=https://capacitaciones.fibercom.ec` y `MOODLE_TOKEN`, y se
   reinicia la aplicación. El correo de Moodle se configura en Servidor → Correo saliente.

Para actualizar `local_smo`, se sube el zip nuevo igual que en el paso 2. Lo que necesita la cuenta de
la integración (por ejemplo, el permiso para dar enlaces de la versión 1.3) lo aplica el cron de Moodle
en el minuto siguiente: no hace falta repetir el paso 3.

## Tutoriales

Guías interactivas (`bd/16`, tablas `tutorial` y `tutorial_paso`): el usuario elige un tutorial y el
sistema lo lleva por la pantalla real, resaltando paso a paso cada botón o campo con
[driver.js](https://driverjs.com) (MIT). El script trae los tutoriales iniciales de cada módulo.

- **Dónde:** el médico y el apoyo los abren con el botón «?» del encabezado, junto a «Otras funciones» (`/medico/tutoriales`); el
  administrador, en su navegación lateral (`/admin/tutoriales`).
- **Cómo guía:** si el elemento está en otra pantalla, lleva a ella; si todavía no está (por ejemplo,
  dentro de una ventana que hay que abrir), lo espera; y cuando aparece el del paso siguiente, avanza
  solo. La página se puede usar durante todo el recorrido. driver.js se descarga solo al iniciar uno.
- **Qué se puede resaltar:** la lista está en `packages/shared/src/tutoriales/anclas.ts`; cada elemento
  lleva en la web el atributo `data-tutorial` (función `ancla()`). Para ofrecer uno nuevo, se agrega a la
  lista y se marca en su componente.
- **Quién ve qué:** General y Capacitaciones, cualquiera; Atenciones, quien tiene `datos_clinicos`;
  Reportes, quien tiene `reportes`; Administración, solo el administrador.
- **Edición:** solo el administrador crea, edita y elimina tutoriales (`POST/PUT/DELETE /tutoriales`, en
  auditoría como módulo `tutoriales`): en cada paso escribe el texto y elige qué se resalta. Desmarcar
  «Publicado» lo deja como borrador. Los de las pantallas del médico se prueban con una cuenta de médico.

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
- PDF: `PdfService` usa pdfmake (JavaScript puro, sin Chrome) con la letra Roboto que trae el
  paquete. Cada plantilla arma la definición del documento con las piezas de `common/pdf/bloques.ts`.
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
- **GLIBC antigua:** nada puede depender de binarios nativos compilados para sistemas recientes.
  Por eso las contraseñas usan `hash-wasm` y los PDF se generan con pdfmake, sin Chrome.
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
