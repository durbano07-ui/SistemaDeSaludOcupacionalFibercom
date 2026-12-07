import { z } from 'zod';

import {
  codigoPermisoSchema,
  type CodigoRol,
  codigoRolSchema,
  CODIGOS_PERMISO,
} from '../auth/auth.schema.js';
import { fechaLocal, fechaSchema } from '../fechas/fechas.js';
import { cedulaSchema } from '../validadores/cedula.js';

// Usuarios del sistema (los que inician sesión): el administrador los crea, edita, activa o
// desactiva, les restablece la contraseña y les otorga permisos extra. Los pacientes son
// usuarios sin nombre de usuario y no se gestionan aquí.

// ------------------------------------------------------------ campos comunes

/** Edad mínima y máxima de quien usa el sistema. */
export const EDAD_MINIMA_USUARIO = 18;
const EDAD_MAXIMA_USUARIO = 100;

/** Texto vacío (o solo espacios) → null; el resto, sin espacios sobrantes. */
const vacioANulo = (valor: unknown) => {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') return valor;
  return valor.trim() || null;
};

/** Id elegido en un <select>: llega como texto ("3") desde el formulario o como número. */
function idElegido(mensaje: string) {
  return z.preprocess(
    (valor) => (valor === '' || valor === null || valor === undefined ? undefined : Number(valor)),
    z.number({ error: mensaje }).int(mensaje).positive(mensaje),
  );
}

/** Fecha 'YYYY-MM-DD' de hace `anios` años (hora de Ecuador). */
function haceAnios(anios: number): string {
  const hoy = fechaLocal(new Date());
  return `${Number(hoy.slice(0, 4)) - anios}${hoy.slice(4)}`;
}

export const nombreUsuarioSchema = z
  .string({ error: 'Ingresa el nombre de usuario' })
  .trim()
  .toLowerCase()
  // Mínimo 3, igual que el login: si no, se crearía un usuario que no puede entrar
  .min(3, 'Mínimo 3 caracteres')
  .max(50, 'Máximo 50 caracteres')
  .regex(/^[a-z0-9._-]+$/, 'Solo letras minúsculas sin tildes, números, punto, guion y guion bajo');

/**
 * Contraseña nueva. Sin trim: los espacios son parte de la contraseña. Se exige una letra y un
 * número, sin limitar los demás caracteres (ñ, tildes y símbolos se permiten).
 */
export const contrasenaNuevaSchema = z
  .string({ error: 'Ingresa la contraseña' })
  .min(10, 'Mínimo 10 caracteres')
  .max(128, 'Máximo 128 caracteres')
  .regex(/\p{L}/u, 'Debe tener al menos una letra')
  .regex(/\d/, 'Debe tener al menos un número');

const nombrePersona = (campo: string) =>
  z
    .string({ error: `Ingresa los ${campo}` })
    .trim()
    .min(2, 'Mínimo 2 caracteres')
    .max(100, 'Máximo 100 caracteres');

/** Campos de un usuario, sin reglas entre campos (así se puede extender). */
const usuarioCampos = z.object({
  cedula: cedulaSchema,
  nombres: nombrePersona('nombres'),
  apellidos: nombrePersona('apellidos'),
  sexo: z.enum(['hombre', 'mujer'], { error: 'Elige el sexo' }),
  fechaNacimiento: z
    .string({ error: 'Ingresa la fecha de nacimiento' })
    .min(1, 'Ingresa la fecha de nacimiento')
    .pipe(fechaSchema)
    .refine((f) => f <= haceAnios(EDAD_MINIMA_USUARIO), 'Debe ser mayor de edad')
    .refine((f) => f >= haceAnios(EDAD_MAXIMA_USUARIO), 'Revisa la fecha de nacimiento'),
  correo: z.preprocess(
    vacioANulo,
    z.email('El correo no es válido').max(150, 'Máximo 150 caracteres').nullable(),
  ),
  nombreUsuario: nombreUsuarioSchema,
  rol: codigoRolSchema,
  idBase: idElegido('Elige la base'),
  idCargo: idElegido('Elige el cargo'),
  /** Código del médico (sale en la receta); solo para el rol médico ocupacional. */
  codigoMedico: z.preprocess(vacioANulo, z.string().max(20, 'Máximo 20 caracteres').nullable()),
});

/** El médico necesita su código; en los demás roles se descarta. */
function conCodigoMedico<
  E extends z.ZodType<{ rol: CodigoRol; codigoMedico: string | null }, object>,
>(esquema: E) {
  return esquema
    .superRefine((datos, ctx) => {
      if (datos.rol === 'medico_ocupacional' && !datos.codigoMedico) {
        ctx.addIssue({
          code: 'custom',
          message: 'Ingresa el código del médico',
          path: ['codigoMedico'],
        });
      }
    })
    .transform((datos): z.output<E> => ({
      ...datos,
      codigoMedico: datos.rol === 'medico_ocupacional' ? datos.codigoMedico : null,
    }));
}

/** Cuerpo de `POST /usuarios`. */
export const usuarioNuevoSchema = conCodigoMedico(
  usuarioCampos.extend({ contrasena: contrasenaNuevaSchema }),
);
export type UsuarioNuevo = z.output<typeof usuarioNuevoSchema>;

/** Cuerpo de `PATCH /usuarios/:id` (la contraseña se cambia aparte). */
export const usuarioEdicionSchema = conCodigoMedico(usuarioCampos);
export type UsuarioEdicion = z.output<typeof usuarioEdicionSchema>;

/** Cuerpo de `PATCH /usuarios/:id/estado`. */
export const estadoUsuarioSchema = z.object({
  estado: z.enum(['activo', 'inactivo'], { error: 'Elige el estado' }),
});
export type EstadoUsuario = z.output<typeof estadoUsuarioSchema>['estado'];

/** Cuerpo de `POST /usuarios/:id/contrasena` (restablecer). */
export const cambioContrasenaSchema = z.object({ contrasena: contrasenaNuevaSchema });
export type CambioContrasena = z.output<typeof cambioContrasenaSchema>;

/** Cuerpo de `PUT /usuarios/:id/permisos`: los permisos extra que debe quedar teniendo. */
export const permisosExtraSchema = z.object({
  permisos: z
    .array(codigoPermisoSchema)
    .max(CODIGOS_PERMISO.length)
    .transform((permisos) => [...new Set(permisos)].sort()),
});
export type PermisosExtra = z.output<typeof permisosExtraSchema>;

// ------------------------------------------------------------ consultas

export const TAMANO_PAGINA_USUARIOS = 20;

/** Filtros de `GET /usuarios`. */
export const consultaUsuariosSchema = z.object({
  q: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z.string().max(100, 'Máximo 100 caracteres').optional(),
  ),
  rol: z.preprocess((v) => (v === '' ? undefined : v), codigoRolSchema.optional()),
  estado: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.enum(['activo', 'inactivo']).optional(),
  ),
  pagina: z.coerce.number().int().min(1, 'La página empieza en 1').default(1),
  tamano: z.coerce
    .number()
    .int()
    .min(1)
    .max(100, 'Máximo 100 por página')
    .default(TAMANO_PAGINA_USUARIOS),
});
export type ConsultaUsuarios = z.output<typeof consultaUsuariosSchema>;

// ------------------------------------------------------------ respuestas

const referenciaSchema = z.object({ id: z.number().int(), nombre: z.string() });

/** Usuario del sistema como lo devuelve la API (nunca incluye la contraseña ni el TOTP). */
export const usuarioRespuestaSchema = z.object({
  id: z.number().int(),
  cedula: z.string(),
  nombres: z.string(),
  apellidos: z.string(),
  sexo: z.enum(['hombre', 'mujer']),
  fechaNacimiento: z.string(),
  correo: z.string().nullable(),
  nombreUsuario: z.string(),
  /** null si en la base tiene un rol que no es de los del sistema. */
  rol: z.object({ codigo: codigoRolSchema, nombre: z.string() }).nullable(),
  base: referenciaSchema,
  cargo: referenciaSchema,
  codigoMedico: z.string().nullable(),
  estado: z.enum(['activo', 'inactivo']),
  /** Bloqueado temporalmente por intentos fallidos de inicio de sesión. */
  bloqueado: z.boolean(),
  /** Instante ISO del último inicio de sesión; null si nunca entró. */
  ultimoAcceso: z.string().nullable(),
  permisosRol: z.array(codigoPermisoSchema),
  permisosExtra: z.array(codigoPermisoSchema),
  creadoEn: z.string(),
});
export type UsuarioRespuesta = z.infer<typeof usuarioRespuestaSchema>;

/** Respuesta de `GET /usuarios`: una página con los filtros aplicados y el resumen general. */
export const listaUsuariosSchema = z.object({
  pagina: z.number().int(),
  tamano: z.number().int(),
  total: z.number().int(),
  usuarios: z.array(usuarioRespuestaSchema),
  /** Todos los usuarios del sistema, sin filtros. */
  resumen: z.object({
    total: z.number().int(),
    activos: z.number().int(),
    bloqueados: z.number().int(),
  }),
});
export type ListaUsuarios = z.infer<typeof listaUsuariosSchema>;

/** Respuesta de `GET /usuarios/opciones`: lo necesario para llenar los formularios. */
export const opcionesUsuariosSchema = z.object({
  roles: z.array(
    z.object({
      codigo: codigoRolSchema,
      nombre: z.string(),
      descripcion: z.string().nullable(),
      permisos: z.array(codigoPermisoSchema),
    }),
  ),
  bases: z.array(referenciaSchema),
  /** Cargos activos. */
  cargos: z.array(referenciaSchema),
  permisos: z.array(
    z.object({
      codigo: codigoPermisoSchema,
      nombre: z.string(),
      descripcion: z.string().nullable(),
    }),
  ),
});
export type OpcionesUsuarios = z.infer<typeof opcionesUsuariosSchema>;
