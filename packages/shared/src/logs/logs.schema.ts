import { z } from 'zod';

import { fechaSchema } from '../fechas/fechas.js';

// Logs del administrador: el registro de auditoría (accesos y acciones), las sesiones y los
// accesos fallidos. Solo lectura: la auditoría no se puede modificar ni borrar.

// ------------------------------------------------------------ acciones

/** Acciones que registra la auditoría (enum `auditoria_accion` de la base). */
export const ACCIONES_AUDITORIA = [
  'iniciar_sesion',
  'cerrar_sesion',
  'login_fallido',
  'cuenta_bloqueada',
  'leer',
  'crear',
  'actualizar',
  'desactivar',
  'activar',
  'otorgar_permiso',
  'quitar_permiso',
  'imprimir',
  'exportar',
  'importar',
  'enviar',
  'acceso_bd',
  'acceso_bd_fallido',
] as const;
export const accionAuditoriaSchema = z.enum(ACCIONES_AUDITORIA, { error: 'La acción no existe' });
export type AccionAuditoria = z.infer<typeof accionAuditoriaSchema>;

export const NOMBRES_ACCION: Record<AccionAuditoria, string> = {
  iniciar_sesion: 'Inicio de sesión',
  cerrar_sesion: 'Cierre de sesión',
  login_fallido: 'Inicio de sesión fallido',
  cuenta_bloqueada: 'Cuenta bloqueada',
  leer: 'Consulta',
  crear: 'Creación',
  actualizar: 'Modificación',
  desactivar: 'Desactivación',
  activar: 'Activación',
  otorgar_permiso: 'Permiso otorgado',
  quitar_permiso: 'Permiso quitado',
  imprimir: 'Impresión',
  exportar: 'Exportación',
  importar: 'Importación',
  enviar: 'Envío por correo',
  acceso_bd: 'Acceso a la base de datos',
  acceso_bd_fallido: 'Acceso a la base de datos fallido',
};

/** Las que cuentan como accesos fallidos. */
export const ACCIONES_FALLIDAS = [
  'login_fallido',
  'cuenta_bloqueada',
  'acceso_bd_fallido',
] as const satisfies readonly AccionAuditoria[];

// ------------------------------------------------------------ consultas

export const TAMANO_PAGINA_LOGS = 50;
/** Máximo de filas en la exportación a Excel. */
export const MAXIMO_EXPORTACION_LOGS = 10_000;

const vacioAIndefinido = (v: unknown) =>
  typeof v === 'string' ? v.trim() || undefined : (v ?? undefined);

const paginacion = {
  pagina: z.coerce.number().int().min(1, 'La página empieza en 1').default(1),
  tamano: z.coerce
    .number()
    .int()
    .min(1)
    .max(200, 'Máximo 200 por página')
    .default(TAMANO_PAGINA_LOGS),
};

/** Rango de días de Ecuador (ambos incluidos). */
const rangoDias = {
  desde: z.preprocess(vacioAIndefinido, fechaSchema.optional()),
  hasta: z.preprocess(vacioAIndefinido, fechaSchema.optional()),
};
const desdeAntesDeHasta = (f: { desde?: string; hasta?: string }) =>
  !f.desde || !f.hasta || f.desde <= f.hasta;
const MENSAJE_RANGO = {
  message: '"Desde" no puede ser posterior a "Hasta"',
  path: ['hasta'],
};

const idOpcional = z.preprocess(
  vacioAIndefinido,
  z.coerce.number().int().positive('El usuario no es válido').optional(),
);

const camposAuditoria = {
  ...rangoDias,
  idUsuario: idOpcional,
  /** Una o varias, separadas por comas: `login_fallido,cuenta_bloqueada`. */
  accion: z.preprocess(
    (v) =>
      typeof v === 'string'
        ? v
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean)
        : v,
    z.array(accionAuditoriaSchema).max(ACCIONES_AUDITORIA.length).optional(),
  ),
  modulo: z.preprocess(vacioAIndefinido, z.string().max(40).optional()),
  /** Texto en la descripción, la entidad, la IP o el usuario. */
  q: z.preprocess(vacioAIndefinido, z.string().max(100, 'Máximo 100 caracteres').optional()),
};

/** Filtros de la auditoría, sin paginar (los usa también la exportación). */
export const filtrosAuditoriaSchema = z
  .object(camposAuditoria)
  .refine(desdeAntesDeHasta, MENSAJE_RANGO);
export type FiltrosAuditoria = z.output<typeof filtrosAuditoriaSchema>;

/** `GET /logs/auditoria`. */
export const consultaAuditoriaSchema = z
  .object({ ...camposAuditoria, ...paginacion })
  .refine(desdeAntesDeHasta, MENSAJE_RANGO);
export type ConsultaAuditoria = z.output<typeof consultaAuditoriaSchema>;

/** `GET /logs/sesiones`. */
export const consultaSesionesSchema = z.object({
  estado: z.preprocess(vacioAIndefinido, z.enum(['abierta', 'cerrada']).optional()),
  idUsuario: idOpcional,
  ...paginacion,
});
export type ConsultaSesiones = z.output<typeof consultaSesionesSchema>;

/** `GET /logs/accesos-fallidos`. */
export const consultaAccesosFallidosSchema = z
  .object(rangoDias)
  .refine(desdeAntesDeHasta, MENSAJE_RANGO);
export type ConsultaAccesosFallidos = z.output<typeof consultaAccesosFallidosSchema>;

// ------------------------------------------------------------ respuestas

const personaSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  nombreUsuario: z.string().nullable(),
});

/** Un registro de la auditoría (sin el detalle del cambio). */
export const registroAuditoriaSchema = z.object({
  /** BIGINT: se envía como texto. */
  id: z.string(),
  fecha: z.string(),
  /** null en un inicio de sesión fallido con un usuario que no existe. */
  usuario: personaSchema.nullable(),
  /** Lo que se escribió como usuario en ese caso. */
  usuarioIntentado: z.string().nullable(),
  accion: accionAuditoriaSchema,
  modulo: z.string(),
  entidad: z.string().nullable(),
  idEntidad: z.string().nullable(),
  paciente: z.object({ id: z.number().int(), nombre: z.string(), cedula: z.string() }).nullable(),
  descripcion: z.string().nullable(),
  ip: z.string().nullable(),
  idSesion: z.string().nullable(),
  /** Si guardó el valor anterior o el nuevo. */
  tieneCambios: z.boolean(),
});
export type RegistroAuditoria = z.infer<typeof registroAuditoriaSchema>;

export const listaAuditoriaSchema = z.object({
  pagina: z.number().int(),
  tamano: z.number().int(),
  total: z.number().int(),
  registros: z.array(registroAuditoriaSchema),
});
export type ListaAuditoria = z.infer<typeof listaAuditoriaSchema>;

/** `GET /logs/auditoria/:id`: el registro con el cambio y la sesión. */
export const detalleAuditoriaSchema = registroAuditoriaSchema.extend({
  /** JSON tal como se guardó (sin contraseñas ni tokens). */
  valorAnterior: z.unknown(),
  valorNuevo: z.unknown(),
  /** Navegador de la sesión, si la hay. */
  agenteUsuario: z.string().nullable(),
});
export type DetalleAuditoria = z.infer<typeof detalleAuditoriaSchema>;

export const ESTADOS_SESION = ['abierta', 'vencida', 'cerrada'] as const;

export const sesionRespuestaSchema = z.object({
  id: z.string(),
  usuario: personaSchema,
  inicio: z.string(),
  ultimaActividad: z.string(),
  fin: z.string().nullable(),
  /** abierta; vencida (se dejó de usar y ya no se puede renovar); cerrada. */
  estado: z.enum(ESTADOS_SESION),
  motivoCierre: z.enum(['cerrada', 'expirada', 'revocada']).nullable(),
  ip: z.string(),
  agenteUsuario: z.string().nullable(),
});
export type SesionRespuesta = z.infer<typeof sesionRespuestaSchema>;

export const listaSesionesSchema = z.object({
  pagina: z.number().int(),
  tamano: z.number().int(),
  total: z.number().int(),
  sesiones: z.array(sesionRespuestaSchema),
  resumen: z.object({
    abiertas: z.number().int(),
    /** Abiertas con actividad en los últimos 15 minutos. */
    activasAhora: z.number().int(),
    usuariosConectados: z.number().int(),
  }),
});
export type ListaSesiones = z.infer<typeof listaSesionesSchema>;

const conteoSchema = z.object({
  intentos: z.number().int(),
  ultimo: z.string(),
});

/** `GET /logs/accesos-fallidos`: resumen del rango (la lista sale de la auditoría). */
export const accesosFallidosSchema = z.object({
  intentos: z.number().int(),
  cuentasBloqueadas: z.number().int(),
  ipsDistintas: z.number().int(),
  /** Los 10 usuarios (o nombres escritos) con más intentos. */
  porUsuario: z.array(
    conteoSchema.extend({
      usuario: personaSchema.nullable(),
      usuarioIntentado: z.string().nullable(),
    }),
  ),
  /** Las 10 IP con más intentos. */
  porIp: z.array(conteoSchema.extend({ ip: z.string().nullable() })),
});
export type AccesosFallidos = z.infer<typeof accesosFallidosSchema>;

/** `GET /logs/opciones`: lo necesario para llenar los filtros. */
export const opcionesLogsSchema = z.object({
  /** Usuarios del sistema (los que inician sesión), activos o no. */
  usuarios: z.array(personaSchema),
  /** Módulos que aparecen en la auditoría. */
  modulos: z.array(z.string()),
});
export type OpcionesLogs = z.infer<typeof opcionesLogsSchema>;
