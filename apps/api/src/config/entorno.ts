import { z } from 'zod';

const NIVELES_LOG = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Duración tipo `15m`, `1h`, `30s` (formato de jsonwebtoken). */
const duracionSchema = z
  .string()
  .regex(/^\d+[smhd]$/, 'debe ser un número seguido de s, m, h o d (por ejemplo 15m)');

/**
 * Variables de entorno que la API necesita para arrancar. Son obligatorias, salvo los
 * parámetros de sesión (JWT_EXPIRES_IN…BLOQUEO_MINUTOS) y los de PDF, que tienen valor por defecto.
 */
export const entornoSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(1).max(65535),
  TZ: z.string().min(1),
  DATABASE_URL: z
    .url()
    .refine((url) => /^(mysql|mariadb):\/\//.test(url), 'debe empezar con mysql:// o mariadb://'),
  CORS_ORIGIN: z.url(),
  JWT_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
  JWT_EXPIRES_IN: duracionSchema.default('15m'),
  REFRESH_EXPIRES_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  MAX_INTENTOS: z.coerce.number().int().min(1).max(20).default(5),
  BLOQUEO_MINUTOS: z.coerce.number().int().min(1).max(1440).default(15),
  JWT_REFRESH_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  /**
   * Atención virtual (Google Meet): secreto del mismo cliente OAuth y refresh token de la cuenta
   * de Google del consultorio (lo da `pnpm --filter @smo/api google:autorizar`). Sin ellos,
   * iniciar una atención virtual responde 503.
   */
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_MEET_REFRESH_TOKEN: z.string().min(1).optional(),
  TOTP_ENCRYPTION_KEY: z
    .base64('debe estar en base64')
    .refine((clave) => Buffer.from(clave, 'base64').length === 32, 'debe codificar 32 bytes'),
  LOG_LEVEL: z.enum(NIVELES_LOG),
  /**
   * Carpeta con la web ya compilada (apps/web/dist). Si se indica, la API también sirve la web en
   * el mismo dominio (despliegue en cPanel con una sola aplicación Node.js).
   */
  WEB_DIR: z.string().min(1).optional(),

  /** Servidor SMTP para enviar la receta y el certificado; sin él, el envío responde 503. */
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  /** true para conexión TLS directa (puerto 465); false para STARTTLS (587) o sin cifrado (Mailpit). */
  SMTP_SEGURO: z
    .enum(['true', 'false'], { error: 'debe ser true o false' })
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USUARIO: z.string().min(1).optional(),
  SMTP_CONTRASENA: z.string().min(1).optional(),
  /** Remitente, por ejemplo: FIBERCOM Medicina Ocupacional <medicina@fibercom.ec> */
  CORREO_REMITENTE: z.string().min(1).optional(),

  /**
   * Moodle de las capacitaciones: dirección y token de su servicio web. Sin ellos, las
   * capacitaciones se registran solo en este sistema.
   */
  MOODLE_URL: z.url({ protocol: /^https?$/ }).optional(),
  MOODLE_TOKEN: z.string().min(1).optional(),
  /** Categoría donde se crean los cursos y roles con los que se matricula (ids de Moodle). */
  MOODLE_CATEGORIA: z.coerce.number().int().positive().default(1),
  MOODLE_ROL_ESTUDIANTE: z.coerce.number().int().positive().default(5),
  MOODLE_ROL_PROFESOR: z.coerce.number().int().positive().default(3),
});

export type Entorno = z.infer<typeof entornoSchema>;

/** Token de inyección del entorno validado. */
export const ENTORNO = Symbol('ENTORNO');

export class EntornoInvalidoError extends Error {
  constructor(readonly problemas: string[]) {
    super(
      `Variables de entorno faltantes o inválidas:\n${problemas.map((p) => `  - ${p}`).join('\n')}`,
    );
    this.name = 'EntornoInvalidoError';
  }
}

/** Valida las variables de entorno; si alguna falta o es inválida, lanza un error que dice cuál. */
export function validarEntorno(variables: NodeJS.ProcessEnv): Entorno {
  const resultado = entornoSchema.safeParse(variables);
  if (resultado.success) return resultado.data;

  const problemas = resultado.error.issues.map((issue) => {
    const nombre = issue.path.join('.');
    return variables[nombre] === undefined || variables[nombre] === ''
      ? `${nombre}: falta la variable`
      : `${nombre}: ${issue.message}`;
  });
  throw new EntornoInvalidoError([...new Set(problemas)]);
}
