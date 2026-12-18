import { z } from 'zod';

import { fechaLocal, fechaSchema } from '../fechas/fechas.js';

// Capacitaciones del personal (Otras funciones → Capacitaciones). Cada capacitación se crea
// también como curso en Moodle: cada tema a tratar es una sección, con su material de estudio y
// sus actividades de evaluación, y el personal elegido queda matriculado.
//
// Contrato entre la web y la API (errores en Problem Details, RFC 9457):
//
//   GET    /api/v1/capacitaciones?anio=2026&mes=12  → Capacitacion[] (sin mes: todo el año),
//                                                     de la más reciente a la más antigua
//   GET    /api/v1/capacitaciones/personal           → PersonalCapacitacion[] (personal activo,
//                                                     el que se puede matricular)
//   POST   /api/v1/capacitaciones                    → 201 Capacitacion
//            multipart/form-data: `datos` = JSON de NuevaCapacitacion y `archivos` = los archivos
//            del material de estudio, en el orden al que apunta `temas[].material[].archivo`
//   GET    /api/v1/capacitaciones/:id/temas          → TemaGuardado[] (los subtemas, en orden)
//   PATCH  /api/v1/capacitaciones/:id                → 200 Capacitacion (cuerpo: CapacitacionEdicion)
//   DELETE /api/v1/capacitaciones/:id                → 204 (solo antes del día de inicio)
//
// Anexos fotográficos (evidencia de la capacitación):
//
//   GET    /api/v1/capacitaciones/:id/anexos           → AnexoCapacitacion[]
//   GET    /api/v1/capacitaciones/:id/anexos/:idAnexo  → la imagen (image/jpeg o image/png)
//   POST   /api/v1/capacitaciones/:id/anexos           → 201 AnexoCapacitacion[] (todos)
//            multipart/form-data: `fotos` = las imágenes
//   DELETE /api/v1/capacitaciones/:id/anexos/:idAnexo  → 204

const vacioANulo = (valor: unknown) =>
  typeof valor === 'string' && valor.trim() === '' ? null : valor;

const vacioAIndefinido = (valor: unknown) =>
  valor === '' || valor === null || (typeof valor === 'number' && Number.isNaN(valor))
    ? undefined
    : valor;

const texto = (requerido: string, minimo: number, maximo: number) =>
  z
    .string({ error: requerido })
    .trim()
    .min(1, requerido)
    .min(minimo, `Mínimo ${minimo} caracteres`)
    .max(maximo, `Máximo ${maximo} caracteres`);

const textoOpcional = (maximo: number) =>
  z.preprocess(
    vacioANulo,
    z.string().trim().max(maximo, `Máximo ${maximo} caracteres`).nullable().default(null),
  );

/** Duración máxima de una capacitación en un día: 12 horas. */
export const DURACION_MAXIMA_MINUTOS = 12 * 60;

export const LIMITES_CAPACITACION = {
  temas: 20,
  /** Por tema. */
  material: 15,
  /** Por tema. */
  actividades: 5,
  /** Tamaño máximo de cada archivo del material de estudio. */
  megabytesArchivo: 20,
  /** Anexos fotográficos por capacitación. */
  anexos: 20,
  /** Tamaño máximo de cada foto. */
  megabytesAnexo: 10,
} as const;

/** Fotos que se aceptan como anexo. */
export const EXTENSIONES_ANEXO = ['.jpg', '.jpeg', '.png'] as const;

/**
 * La capacitación ya empezó (es hoy o ya pasó): desde ese día el curso está abierto en Moodle, así
 * que ya no se puede eliminar ni cambiar de fecha.
 */
export function capacitacionIniciada(fecha: string, hoy = fechaLocal(new Date())): boolean {
  return fecha <= hoy;
}

/** Archivos que se aceptan como material de estudio. */
export const EXTENSIONES_MATERIAL = [
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.jpg',
  '.jpeg',
  '.png',
  '.mp4',
] as const;

const fechaCapacitacion = z
  .string({ error: 'Ingresa la fecha' })
  .min(1, 'Ingresa la fecha')
  .pipe(fechaSchema);

/** Regla de la duración en minutos: de 15 minutos a 12 horas. */
export const reglaDuracionMinutos = z
  .number({ error: 'Ingresa la duración' })
  .int('La duración debe ser en minutos enteros')
  .min(15, 'La duración mínima es 15 minutos')
  .max(DURACION_MAXIMA_MINUTOS, 'La duración máxima es 12 horas');

/** Duración en minutos tal como llega (vacío = sin indicar). */
export const duracionMinutosSchema = z.preprocess(vacioAIndefinido, reglaDuracionMinutos);

export const TIPOS_MATERIAL = ['enlace', 'archivo'] as const;

/** Material de estudio: un enlace o uno de los archivos enviados. */
export const materialCapacitacionSchema = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('enlace'),
    titulo: texto('Escribe el nombre del material', 3, 150),
    url: z
      .string({ error: 'Pega el enlace' })
      .trim()
      .min(1, 'Pega el enlace')
      .pipe(
        z.url({
          protocol: /^https?$/,
          error: 'El enlace no es válido (debe empezar con https://)',
        }),
      )
      .pipe(z.string().max(500, 'Máximo 500 caracteres')),
  }),
  z.object({
    tipo: z.literal('archivo'),
    titulo: texto('Escribe el nombre del material', 3, 150),
    /** Posición del archivo en `archivos` (0, 1, …). */
    archivo: z.number().int().min(0),
  }),
]);

export const TIPOS_ACTIVIDAD = ['cuestionario', 'tarea'] as const;
export const NOMBRES_TIPO_ACTIVIDAD: Record<(typeof TIPOS_ACTIVIDAD)[number], string> = {
  cuestionario: 'Cuestionario',
  tarea: 'Tarea',
};

/** Actividad de evaluación; las preguntas o la entrega se preparan luego en Moodle. */
export const actividadCapacitacionSchema = z.object({
  tipo: z.enum(TIPOS_ACTIVIDAD, { error: 'Elige el tipo de actividad' }),
  titulo: texto('Escribe el nombre de la actividad', 3, 150),
  instrucciones: textoOpcional(1000),
});

/**
 * Subtema (en el código, `temas`): una sección del curso en Moodle, con su material y sus
 * actividades.
 */
export const temaCapacitacionSchema = z.object({
  titulo: texto('Escribe el subtema', 3, 150),
  descripcion: textoOpcional(500),
  material: z
    .array(materialCapacitacionSchema)
    .max(LIMITES_CAPACITACION.material, `Máximo ${LIMITES_CAPACITACION.material} por subtema`)
    .default([]),
  actividades: z
    .array(actividadCapacitacionSchema)
    .max(LIMITES_CAPACITACION.actividades, `Máximo ${LIMITES_CAPACITACION.actividades} por subtema`)
    .default([]),
});

/** Datos de una capacitación nueva (campo `datos` del POST). */
export const nuevaCapacitacionSchema = z.object({
  tema: texto('Escribe el tema', 3, 200),
  /** Día de inicio, 'YYYY-MM-DD': hoy o una fecha futura. */
  fecha: fechaCapacitacion.refine(
    (f) => f >= fechaLocal(new Date()),
    'La fecha no puede ser anterior a hoy',
  ),
  duracionMinutos: duracionMinutosSchema,
  detalle: textoOpcional(2000),
  temas: z
    .array(temaCapacitacionSchema)
    .min(1, 'Agrega al menos un subtema')
    .max(LIMITES_CAPACITACION.temas, `Máximo ${LIMITES_CAPACITACION.temas} subtemas`),
  /** Ids del personal a matricular. */
  personal: z
    .array(z.number().int().positive())
    .min(1, 'Elige al menos una persona para matricular')
    .transform((ids) => [...new Set(ids)]),
});
export type NuevaCapacitacionEntrada = z.input<typeof nuevaCapacitacionSchema>;
export type NuevaCapacitacion = z.output<typeof nuevaCapacitacionSchema>;

/** Subtema ya guardado, en la edición: se cambia el título y la descripción. */
export const temaEdicionSchema = z.object({
  id: z.number().int().positive(),
  titulo: temaCapacitacionSchema.shape.titulo,
  descripcion: temaCapacitacionSchema.shape.descripcion,
});
export type TemaEdicion = z.output<typeof temaEdicionSchema>;

/**
 * Cuerpo del PATCH: los datos generales y, si se envían, los subtemas que quedan (los que no
 * vienen se eliminan, con su material y sus actividades). La fecha solo se cambia si la
 * capacitación no ha empezado, y la nueva también debe ser posterior a hoy (lo revisa la API).
 */
export const capacitacionEdicionSchema = z.object({
  tema: texto('Escribe el tema', 3, 200),
  fecha: fechaCapacitacion,
  duracionMinutos: duracionMinutosSchema,
  detalle: textoOpcional(2000),
  temas: z
    .array(temaEdicionSchema)
    .min(1, 'Debe quedar al menos un subtema')
    .refine((temas) => new Set(temas.map((t) => t.id)).size === temas.length, 'Subtema repetido')
    .optional(),
});
export type CapacitacionEdicion = z.output<typeof capacitacionEdicionSchema>;

/** Una capacitación como la devuelve la API. */
export const capacitacionRespuestaSchema = z.object({
  id: z.number().int(),
  fecha: z.string(),
  tema: z.string(),
  duracionMinutos: z.number().int(),
  detalle: z.string().nullable(),
  /** Personas matriculadas (la columna «Número de participantes»). */
  matriculados: z.number().int(),
  /** Nombre de quien la registró. */
  registradoPor: z.string().nullable(),
  /** Instante ISO del registro. */
  registradoEn: z.string(),
});
export type Capacitacion = z.infer<typeof capacitacionRespuestaSchema>;
export const listaCapacitacionesSchema = z.array(capacitacionRespuestaSchema);

/** Persona que se puede matricular (`GET /capacitaciones/personal`). */
export const personalCapacitacionSchema = z.object({
  id: z.number().int(),
  nombres: z.string(),
  apellidos: z.string(),
  cedula: z.string(),
  /** Sin correo no se le puede crear la cuenta de Moodle. */
  correo: z.string().nullable(),
  base: z.string(),
  cargo: z.string(),
});
export type PersonalCapacitacion = z.infer<typeof personalCapacitacionSchema>;
export const listaPersonalCapacitacionSchema = z.array(personalCapacitacionSchema);

/** Consulta de `GET /capacitaciones`: el año y, si se indica, el mes. */
export const filtrosCapacitacionesSchema = z.object({
  anio: z.coerce.number().int().min(2000, 'Año no válido').max(2100, 'Año no válido'),
  mes: z.coerce.number().int().min(1, 'Mes no válido').max(12, 'Mes no válido').optional(),
});
export type FiltrosCapacitaciones = z.output<typeof filtrosCapacitacionesSchema>;

/** Anexo fotográfico de una capacitación. */
export const anexoCapacitacionSchema = z.object({
  id: z.number().int(),
  nombreOriginal: z.string(),
  subidoPor: z.string().nullable(),
  /** Instante ISO. */
  subidoEn: z.string(),
});
export type AnexoCapacitacion = z.infer<typeof anexoCapacitacionSchema>;
export const listaAnexosCapacitacionSchema = z.array(anexoCapacitacionSchema);

/** Subtema guardado (`GET /capacitaciones/:id/temas`), con cuánto material y actividades tiene. */
export const temaGuardadoSchema = z.object({
  id: z.number().int(),
  titulo: z.string(),
  descripcion: z.string().nullable(),
  materiales: z.number().int(),
  actividades: z.number().int(),
});
export type TemaGuardado = z.infer<typeof temaGuardadoSchema>;
export const listaTemasGuardadosSchema = z.array(temaGuardadoSchema);
