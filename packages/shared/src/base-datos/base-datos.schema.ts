import { z } from 'zod';

// Pestaña "Base de datos" del administrador: CRUD de las tablas permitidas, tal como están en
// MariaDB (nombres de tabla y columna de la base). Se entra con un código enviado al correo.

/** Cabecera con el token de acceso a la pestaña Base de datos (tras verificar el código). */
export const CABECERA_ACCESO_BD = 'X-Acceso-BD';
/** `codigo` del 403 cuando falta o venció ese token: la web vuelve a pedir el código. */
export const CODIGO_ACCESO_BD_REQUERIDO = 'ACCESO_BD_REQUERIDO';
export const TAMANO_PAGINA_BD = 20;

// ---------------------------------------------------------------- verificación

export const solicitarCodigoRespuestaSchema = z.object({
  correoEnmascarado: z.string(),
  /** Fecha y hora ISO en que vence el código. */
  expira: z.string(),
});
export type SolicitarCodigoRespuesta = z.infer<typeof solicitarCodigoRespuestaSchema>;

export const verificarCodigoSchema = z.object({
  codigo: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'El código debe tener 6 dígitos'),
});
export type VerificarCodigoDatos = z.infer<typeof verificarCodigoSchema>;

export const verificarCodigoRespuestaSchema = z.object({
  token: z.string(),
  /** Fecha y hora ISO en que vence el token. */
  expira: z.string(),
});
export type VerificarCodigoRespuesta = z.infer<typeof verificarCodigoRespuestaSchema>;

// ---------------------------------------------------------------- estructura

export const MODOS_TABLA = ['edicion', 'lectura'] as const;
export type ModoTabla = (typeof MODOS_TABLA)[number];

/** Tipo de la columna para el formulario (el tipo exacto de MariaDB va en `tipoBd`). */
export const TIPOS_COLUMNA = [
  'texto',
  'texto_largo',
  'entero',
  'decimal',
  'booleano',
  'fecha',
  'fecha_hora',
  'enum',
] as const;
export type TipoColumna = (typeof TIPOS_COLUMNA)[number];

export const columnaEstructuraSchema = z.object({
  nombre: z.string(),
  tipo: z.enum(TIPOS_COLUMNA),
  /** COLUMN_TYPE de MariaDB, p. ej. `varchar(80)`, `int(10) unsigned`. */
  tipoBd: z.string(),
  /** NOT NULL. */
  obligatorio: z.boolean(),
  clavePrimaria: z.boolean(),
  autoincremental: z.boolean(),
  /** Se puede escribir al crear (no es autoincremental ni la llena la base). */
  editable: z.boolean(),
  sinSigno: z.boolean(),
  opciones: z.array(z.string()).nullable(),
  maxLargo: z.number().int().nullable(),
  /** Valor por defecto tal como lo informa MariaDB (`'activo'`, `current_timestamp()`…). */
  porDefecto: z.string().nullable(),
  referencia: z.object({ tabla: z.string(), columna: z.string() }).nullable(),
  comentario: z.string(),
});
export type ColumnaEstructura = z.infer<typeof columnaEstructuraSchema>;

export const tablaEstructuraSchema = z.object({
  nombre: z.string(),
  modo: z.enum(MODOS_TABLA),
  comentario: z.string(),
  clavePrimaria: z.array(z.string()),
  columnas: z.array(columnaEstructuraSchema),
});
export type TablaEstructura = z.infer<typeof tablaEstructuraSchema>;

export const tablaListaSchema = z.object({
  nombre: z.string(),
  modo: z.enum(MODOS_TABLA),
  comentario: z.string(),
  filas: z.number().int(),
});
export type TablaLista = z.infer<typeof tablaListaSchema>;
export const listaTablasSchema = z.array(tablaListaSchema);

// ---------------------------------------------------------------- registros

export const consultaRegistrosSchema = z.object({
  pagina: z.coerce.number().int().positive().default(1),
  tamano: z.coerce.number().int().positive().max(100).default(TAMANO_PAGINA_BD),
  buscar: z.string().trim().max(100).optional(),
  /** Columna para ordenar; con `-` delante, descendente. */
  orden: z
    .string()
    .regex(/^-?[a-z0-9_]+$/, 'Orden no válido')
    .optional(),
});
export type ConsultaRegistros = z.infer<typeof consultaRegistrosSchema>;

/** Valor de una celda: los enteros grandes y los decimales van como texto si no caben. */
export const valorCeldaSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type ValorCelda = z.infer<typeof valorCeldaSchema>;
export const registroSchema = z.record(z.string(), valorCeldaSchema);
export type Registro = z.infer<typeof registroSchema>;

export const paginaRegistrosSchema = z.object({
  total: z.number().int(),
  pagina: z.number().int(),
  tamano: z.number().int(),
  registros: z.array(registroSchema),
});
export type PaginaRegistros = z.infer<typeof paginaRegistrosSchema>;

/** Cuerpo de POST/PATCH: columna → valor. Se valida después con `esquemaRegistro`. */
export const datosRegistroSchema = registroSchema;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FECHA_HORA = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/;

function esquemaColumna(columna: ColumnaEstructura): z.ZodType {
  const { nombre, tipo, obligatorio } = columna;
  let esquema: z.ZodType;
  switch (tipo) {
    case 'texto':
    case 'texto_largo': {
      let texto = z.string({ error: `${nombre}: debe ser texto` }).trim();
      if (columna.maxLargo) {
        texto = texto.max(columna.maxLargo, `${nombre}: máximo ${columna.maxLargo} caracteres`);
      }
      esquema = obligatorio
        ? texto.min(1, `${nombre}: es obligatorio`)
        : // En una columna que admite NULL, el texto vacío se guarda como NULL
          texto.transform((v) => (v === '' ? null : v));
      break;
    }
    case 'entero': {
      let numero = z
        .number({ error: `${nombre}: debe ser un número` })
        .int(`${nombre}: debe ser entero`);
      if (columna.sinSigno) numero = numero.min(0, `${nombre}: no puede ser negativo`);
      esquema = numero;
      break;
    }
    case 'decimal': {
      let numero = z.number({ error: `${nombre}: debe ser un número` });
      if (columna.sinSigno) numero = numero.min(0, `${nombre}: no puede ser negativo`);
      esquema = numero;
      break;
    }
    case 'booleano':
      esquema = z.boolean({ error: `${nombre}: debe ser sí o no` });
      break;
    case 'fecha':
      esquema = z.string().regex(FECHA, `${nombre}: fecha con formato AAAA-MM-DD`);
      break;
    case 'fecha_hora':
      esquema = z
        .string()
        .regex(FECHA_HORA, `${nombre}: fecha y hora con formato AAAA-MM-DD HH:MM`)
        .transform((v) => v.replace('T', ' '));
      break;
    case 'enum':
      esquema = z.enum((columna.opciones ?? []) as [string, ...string[]], {
        error: `${nombre}: valor no permitido`,
      });
      break;
  }
  return obligatorio ? esquema : esquema.nullable();
}

/** Columnas que se pueden escribir: al editar, además, nunca la clave primaria. */
export function columnasEscribibles(
  estructura: TablaEstructura,
  modo: 'crear' | 'editar',
): ColumnaEstructura[] {
  return estructura.columnas.filter((c) => c.editable && !(modo === 'editar' && c.clavePrimaria));
}

/** Si la base llena la columna cuando no se envía (valor por defecto o NULL). */
export const tieneValorPorDefecto = (c: ColumnaEstructura) =>
  c.porDefecto !== null || !c.obligatorio;

/**
 * Esquema Zod del cuerpo de POST (crear) o PATCH (editar) a partir de la estructura de la
 * tabla. Rechaza columnas desconocidas o que no se pueden escribir.
 */
export function esquemaRegistro(estructura: TablaEstructura, modo: 'crear' | 'editar') {
  const forma: Record<string, z.ZodType> = {};
  for (const columna of columnasEscribibles(estructura, modo)) {
    const esquema = esquemaColumna(columna);
    forma[columna.nombre] =
      modo === 'editar' || tieneValorPorDefecto(columna) ? esquema.optional() : esquema;
  }
  return z
    .strictObject(forma, {
      error: (problema) =>
        problema.code === 'unrecognized_keys'
          ? `No se puede escribir: ${problema.keys.join(', ')}`
          : undefined,
    })
    .refine((datos) => modo === 'crear' || Object.keys(datos).length > 0, {
      message: 'No hay cambios para guardar',
    });
}
