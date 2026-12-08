import { z } from 'zod';

export const RANGOS_RENDIMIENTO = ['1h', '24h'] as const;
export const consultaRendimientoSchema = z.object({
  rango: z.enum(RANGOS_RENDIMIENTO, { error: 'El rango debe ser 1h o 24h' }).default('1h'),
});

export type RangoRendimiento = (typeof RANGOS_RENDIMIENTO)[number];

/** Respuestas con error: 4xx (del cliente: datos inválidos, sin sesión…) y 5xx (del servidor). */
const errores = {
  errores4xx: z.number().int(),
  errores5xx: z.number().int(),
};

/** `GET /admin/estadisticas/rendimiento`: tiempos de respuesta de la API (en memoria). */
export const rendimientoSchema = z.object({
  rango: z.enum(RANGOS_RENDIMIENTO),
  peticiones: z.number().int(),
  promedioMs: z.number().nullable(),
  p95Ms: z.number().nullable(),
  ...errores,
  /** Desde cuándo hay datos (se reinicia si se reinicia la API). */
  desde: z.string(),
  serie: z.array(
    z.object({
      inicio: z.string(),
      peticiones: z.number().int(),
      promedioMs: z.number().nullable(),
      p95Ms: z.number().nullable(),
      ...errores,
    }),
  ),
});
export type Rendimiento = z.infer<typeof rendimientoSchema>;

/** Una ruta de la API (método y patrón, p. ej. GET /usuarios/:id) con sus tiempos. */
export const rutaRendimientoSchema = z.object({
  metodo: z.string(),
  /** Patrón sin el prefijo /api/v1; null si la petición no correspondía a ninguna ruta (404). */
  ruta: z.string().nullable(),
  peticiones: z.number().int(),
  promedioMs: z.number().nullable(),
  p95Ms: z.number().nullable(),
  maxMs: z.number().nullable(),
  ...errores,
});
export type RutaRendimiento = z.infer<typeof rutaRendimientoSchema>;

/** `GET /admin/estadisticas/rendimiento/rutas`: desglose por ruta, de la más usada a la menos. */
export const rutasRendimientoSchema = z.object({
  rango: z.enum(RANGOS_RENDIMIENTO),
  rutas: z.array(rutaRendimientoSchema),
});
export type RutasRendimiento = z.infer<typeof rutasRendimientoSchema>;

/** `GET /admin/estadisticas/rendimiento/recursos`: memoria, CPU y event loop del proceso. */
export const recursosSchema = z.object({
  rango: z.enum(RANGOS_RENDIMIENTO),
  actual: z.object({
    /** Segundos desde que arrancó la API. */
    encendidaS: z.number(),
    versionNode: z.string(),
    /** CPU del proceso en el último minuto; 100 = un núcleo completo. null si aún no hay medida. */
    cpuPct: z.number().nullable(),
    nucleos: z.number().int(),
    /** Promedio de carga del sistema a 1, 5 y 15 minutos (en Windows siempre 0). */
    cargaSistema: z.tuple([z.number(), z.number(), z.number()]),
    memoria: z.object({
      /** Bytes que ocupa el proceso en RAM. */
      rss: z.number(),
      heapUsado: z.number(),
      heapTotal: z.number(),
      sistemaTotal: z.number(),
      sistemaLibre: z.number(),
    }),
    /** Retraso del event loop desde la última muestra, en ms. */
    eventLoop: z.object({
      p50Ms: z.number().nullable(),
      p99Ms: z.number().nullable(),
      maxMs: z.number().nullable(),
    }),
  }),
  /** Una muestra por minuto (1h) o el promedio de 15 minutos (24h). */
  serie: z.array(
    z.object({
      inicio: z.string(),
      cpuPct: z.number().nullable(),
      rss: z.number().nullable(),
      heapUsado: z.number().nullable(),
      /** El peor p99 del intervalo. */
      eventLoopP99Ms: z.number().nullable(),
    }),
  ),
});
export type Recursos = z.infer<typeof recursosSchema>;

/** `GET /admin/estadisticas/usuarios`. */
export const usuariosActivosSchema = z.object({
  activosAhora: z.number().int(),
  /** Últimos 30 días (hora de Ecuador), del más antiguo al de hoy. */
  porDia: z.array(z.object({ dia: z.string(), usuarios: z.number().int() })),
});
export type UsuariosActivos = z.infer<typeof usuariosActivosSchema>;

export const estadoModuloSchema = z.object({
  modulo: z.string(),
  estado: z.enum(['operativo', 'con_fallas']),
  latenciaMs: z.number().nullable(),
  detalle: z.string(),
  verificadoEn: z.string(),
});
export type EstadoModulo = z.infer<typeof estadoModuloSchema>;

/** `GET /admin/estadisticas/modulos`. */
export const modulosSchema = z.object({
  operativos: z.number().int(),
  total: z.number().int(),
  modulos: z.array(estadoModuloSchema),
});
export type Modulos = z.infer<typeof modulosSchema>;
