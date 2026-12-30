import { z } from 'zod';

import { fechaLocal, fechaSchema, horaLocalDeInstante } from '../fechas/fechas.js';

// Capacitaciones del personal (Otras funciones → Capacitaciones). Cada capacitación se crea
// también como curso en Moodle: cada subtema es una sección y el personal elegido queda matriculado.
// El material y las evaluaciones se cargan en Moodle: la web ya no envía `material`, `actividades`
// ni `archivos`, que la API sigue aceptando (las capacitaciones anteriores los tienen).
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
//   POST   /api/v1/capacitaciones/:id/moodle         → 200 Capacitacion (crea o completa su curso)
//   DELETE /api/v1/capacitaciones/:id                → 204 (solo antes del día de inicio)
//
// Asistencia (se toma aquí, desde el día de inicio; Moodle recibe una copia):
//
//   GET    /api/v1/capacitaciones/:id/asistencia     → AsistenteCapacitacion[] (los matriculados)
//   PUT    /api/v1/capacitaciones/:id/asistencia     → 200 Capacitacion (cuerpo: TomaAsistencia)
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

export const texto = (requerido: string, minimo: number, maximo: number) =>
  z
    .string({ error: requerido })
    .trim()
    .min(1, requerido)
    .min(minimo, `Mínimo ${minimo} caracteres`)
    .max(maximo, `Máximo ${maximo} caracteres`);

export const textoOpcional = (maximo: number) =>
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

/** Empezaría antes del minuto actual: hoy, a una hora que ya pasó (hora de Ecuador). */
export function horaPasada(fecha: string, hora: string, ahora = new Date()): boolean {
  return `${fecha}T${hora}` < horaLocalDeInstante(ahora);
}

export const MENSAJE_HORA_PASADA = 'La hora no puede ser anterior a la actual';

/**
 * Regla para un objeto con `fecha` y `hora`: una capacitación nueva no empieza antes de ahora. El
 * error va en la hora, y se revisa aunque otros campos (de otros pasos) aún no sean válidos.
 */
export const reglaHoraNoPasada = {
  revisar: (d: { fecha: string; hora: string }) => !horaPasada(d.fecha, d.hora),
  opciones: {
    path: ['hora'],
    message: MENSAJE_HORA_PASADA,
    when: ({ issues }: z.core.ParsePayload) =>
      !issues.some((i) => i.path?.[0] === 'fecha' || i.path?.[0] === 'hora'),
  },
};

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

/** Hora de inicio, 'HH:MM' (24 h). Sin indicar, las 08:00: la de las capacitaciones anteriores. */
export const HORA_POR_DEFECTO = '08:00';
const horaCapacitacion = z.preprocess(
  vacioAIndefinido,
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ingresa una hora válida')
    .default(HORA_POR_DEFECTO),
);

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
export const nuevaCapacitacionSchema = z
  .object({
    tema: texto('Escribe el tema', 3, 200),
    /** Día de inicio, 'YYYY-MM-DD': hoy o una fecha futura. */
    fecha: fechaCapacitacion.refine(
      (f) => f >= fechaLocal(new Date()),
      'La fecha no puede ser anterior a hoy',
    ),
    hora: horaCapacitacion,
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
  })
  .refine(reglaHoraNoPasada.revisar, reglaHoraNoPasada.opciones);
export type NuevaCapacitacionEntrada = z.input<typeof nuevaCapacitacionSchema>;
export type NuevaCapacitacion = z.output<typeof nuevaCapacitacionSchema>;

/** Subtema en la edición: con `id`, uno ya guardado que se cambia; sin `id`, uno nuevo. */
export const temaEdicionSchema = z.object({
  id: z.number().int().positive().optional(),
  titulo: temaCapacitacionSchema.shape.titulo,
  descripcion: temaCapacitacionSchema.shape.descripcion,
});
export type TemaEdicion = z.output<typeof temaEdicionSchema>;

/**
 * Cuerpo del PATCH: los datos generales y, si se envían, los subtemas que quedan y los nuevos (los
 * que no vienen se eliminan, con su material y sus actividades). La fecha solo se cambia si la
 * capacitación no ha empezado, y la nueva también debe ser posterior a hoy (lo revisa la API).
 */
export const capacitacionEdicionSchema = z.object({
  tema: texto('Escribe el tema', 3, 200),
  fecha: fechaCapacitacion,
  /** Como la fecha: solo se cambia si la capacitación no ha empezado. */
  hora: horaCapacitacion,
  duracionMinutos: duracionMinutosSchema,
  detalle: textoOpcional(2000),
  temas: z
    .array(temaEdicionSchema)
    .min(1, 'Debe quedar al menos un subtema')
    .max(LIMITES_CAPACITACION.temas, `Máximo ${LIMITES_CAPACITACION.temas} subtemas`)
    .refine((temas) => {
      const ids = temas.flatMap((t) => t.id ?? []);
      return new Set(ids).size === ids.length;
    }, 'Subtema repetido')
    .optional(),
});
export type CapacitacionEdicion = z.output<typeof capacitacionEdicionSchema>;

/**
 * El curso de la capacitación en Moodle: `creado`, `pendiente` (no se pudo crear o actualizar: se
 * reintenta) o `no_configurado` (este sistema no está conectado a Moodle).
 */
export const cursoMoodleSchema = z.object({
  estado: z.enum(['creado', 'pendiente', 'no_configurado']),
  /** Dirección del curso, si está creado. */
  url: z.string().nullable(),
});

/** Una capacitación como la devuelve la API. */
export const capacitacionRespuestaSchema = z.object({
  id: z.number().int(),
  fecha: z.string(),
  /** 'HH:MM' */
  hora: z.string(),
  tema: z.string(),
  duracionMinutos: z.number().int(),
  detalle: z.string().nullable(),
  /** Personas matriculadas (la columna «Número de participantes»). */
  matriculados: z.number().int(),
  /** Cuántos asistieron (a tiempo o con retraso); null si todavía no se toma la asistencia. */
  asistieron: z.number().int().nullable(),
  /** Nombre de quien la registró. */
  registradoPor: z.string().nullable(),
  /** Instante ISO del registro. */
  registradoEn: z.string(),
  moodle: cursoMoodleSchema,
  /** Lo que hay que revisar en Moodle tras crearla, editarla o reintentar. */
  avisos: z.array(z.string()),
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

export const ESTADOS_ASISTENCIA = [
  'presente',
  'retraso',
  'falta_justificada',
  'falta_injustificada',
] as const;
export type EstadoAsistencia = (typeof ESTADOS_ASISTENCIA)[number];
export const NOMBRES_ASISTENCIA: Record<EstadoAsistencia, string> = {
  presente: 'Presente',
  retraso: 'Retraso',
  falta_justificada: 'Falta justificada',
  // Es lo que se guarda al no marcar a alguien: no se afirma que sea injustificada
  falta_injustificada: 'Ausente',
};
/** Asistió, aunque llegara tarde. */
export const asistio = (estado: EstadoAsistencia | null) =>
  estado === 'presente' || estado === 'retraso';

/** Persona matriculada, con su asistencia (null: sin tomar). */
export const asistenteCapacitacionSchema = z.object({
  id: z.number().int(),
  nombres: z.string(),
  apellidos: z.string(),
  cedula: z.string(),
  cargo: z.string(),
  asistencia: z.enum(ESTADOS_ASISTENCIA).nullable(),
  observacion: z.string().nullable(),
});
export type AsistenteCapacitacion = z.infer<typeof asistenteCapacitacionSchema>;
export const listaAsistentesSchema = z.array(asistenteCapacitacionSchema);

/** Cuerpo del PUT: la asistencia de todas las personas matriculadas. */
export const tomaAsistenciaSchema = z.object({
  asistencia: z
    .array(
      z.object({
        id: z.number().int().positive(),
        asistencia: z.enum(ESTADOS_ASISTENCIA, { error: 'Elige la asistencia' }),
        observacion: textoOpcional(255),
      }),
    )
    .min(1, 'Falta la asistencia del personal'),
});
export type TomaAsistencia = z.output<typeof tomaAsistenciaSchema>;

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

/**
 * `POST /capacitaciones/moodle/acceso`: entrar a Moodle con la cuenta propia sin escribir la
 * contraseña. Con `idCapacitacion`, al curso de esa capacitación.
 */
export const accesoMoodleSchema = z.object({
  idCapacitacion: z.number().int().positive().nullable().default(null),
});
export type AccesoMoodle = z.output<typeof accesoMoodleSchema>;
/** Enlace de un solo uso: vale un minuto. */
export const enlaceMoodleSchema = z.object({ url: z.url() });
export type EnlaceMoodle = z.infer<typeof enlaceMoodleSchema>;
