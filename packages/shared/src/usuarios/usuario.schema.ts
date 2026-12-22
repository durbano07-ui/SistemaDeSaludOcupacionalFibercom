import { z } from 'zod';

import {
  codigoPermisoSchema,
  type CodigoRol,
  codigoRolSchema,
  CODIGOS_PERMISO,
  CODIGOS_ROL,
} from '../auth/auth.schema.js';
import { fechaLocal, fechaSchema } from '../fechas/fechas.js';
import { cedulaSchema } from '../validadores/cedula.js';
import { idElegido, idElegidoOpcional } from '../validadores/formulario.js';

// Personas registradas. Los usuarios del sistema (con nombre de usuario) inician sesión: el
// administrador los crea, edita, activa o desactiva, les restablece la contraseña y les otorga
// permisos extra. El personal (sin nombre de usuario: los pacientes, cargados por SQL o el
// seeder) no inicia sesión: solo se editan sus datos y su estado.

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
  rol: z.enum(CODIGOS_ROL, { error: 'Elige el rol' }),
  /** Base y cargo: el médico no los elige (atiende a todas las bases). */
  idBase: idElegidoOpcional('Elige la base'),
  idCargo: idElegidoOpcional('Elige el cargo'),
  /** Código del médico (sale en la receta); solo para el rol médico ocupacional. */
  codigoMedico: z.preprocess(vacioANulo, z.string().max(20, 'Máximo 20 caracteres').nullable()),
});

/** Rol que no elige base ni cargo: el médico atiende al personal de todas las bases. */
export const ROL_SIN_BASE_NI_CARGO: CodigoRol = 'medico_ocupacional';

/**
 * El médico necesita su código y no lleva base ni cargo (quedan en null: la API pone los suyos);
 * los demás roles necesitan base y cargo, y su código se descarta.
 */
function conReglasDelRol<
  E extends z.ZodType<
    {
      rol: CodigoRol;
      codigoMedico: string | null;
      idBase?: number | undefined;
      idCargo?: number | undefined;
    },
    object
  >,
>(esquema: E) {
  // `when`: que se revisen aunque otro campo (el sexo, la cédula…) tenga error, así el formulario
  // muestra todos los mensajes a la vez.
  const siempre = { when: () => true };
  const esMedico = (d: { rol: CodigoRol }) => d.rol === ROL_SIN_BASE_NI_CARGO;
  return esquema
    .refine((d) => !esMedico(d) || Boolean(d.codigoMedico), {
      ...siempre,
      message: 'Ingresa el código del médico',
      path: ['codigoMedico'],
    })
    .refine((d) => esMedico(d) || d.idBase !== undefined, {
      ...siempre,
      message: 'Elige la base',
      path: ['idBase'],
    })
    .refine((d) => esMedico(d) || d.idCargo !== undefined, {
      ...siempre,
      message: 'Elige el cargo',
      path: ['idCargo'],
    })
    .transform((datos) => {
      const { idBase, idCargo, ...resto } = datos as z.output<E>;
      const medico = esMedico(datos);
      return {
        ...(resto as Omit<z.output<E>, 'idBase' | 'idCargo'>),
        codigoMedico: medico ? datos.codigoMedico : null,
        idBase: medico ? null : (idBase as number),
        idCargo: medico ? null : (idCargo as number),
      };
    });
}

/** Cuerpo de `POST /usuarios`. */
export const usuarioNuevoSchema = conReglasDelRol(
  usuarioCampos.extend({ contrasena: contrasenaNuevaSchema }),
);
export type UsuarioNuevo = z.output<typeof usuarioNuevoSchema>;

/** Cuerpo de `PATCH /usuarios/:id` (la contraseña se cambia aparte). */
export const usuarioEdicionSchema = conReglasDelRol(usuarioCampos);
export type UsuarioEdicion = z.output<typeof usuarioEdicionSchema>;

/** Cuerpo de `PATCH /usuarios/:id/personal`: datos de alguien del personal (sin acceso). */
export const personalEdicionSchema = usuarioCampos
  .pick({
    cedula: true,
    nombres: true,
    apellidos: true,
    sexo: true,
    fechaNacimiento: true,
    correo: true,
  })
  .extend({ idBase: idElegido('Elige la base'), idCargo: idElegido('Elige el cargo') });
export type PersonalEdicion = z.output<typeof personalEdicionSchema>;

/** Cuerpo de `PATCH /usuarios/:id/estado`. */
export const estadoUsuarioSchema = z.object({
  estado: z.enum(['activo', 'inactivo'], { error: 'Elige el estado' }),
});
export type EstadoUsuario = z.output<typeof estadoUsuarioSchema>['estado'];

/** Cuerpo de `POST /usuarios/:id/contrasena` (restablecer). */
export const cambioContrasenaSchema = z.object({ contrasena: contrasenaNuevaSchema });
export type CambioContrasena = z.output<typeof cambioContrasenaSchema>;

/** Cuerpo de `POST /auth/contrasena`: quien inició sesión cambia su propia contraseña. */
export const cambioContrasenaPropiaSchema = z
  .object({
    actual: z
      .string({ error: 'Ingresa tu contraseña actual' })
      .min(1, 'Ingresa tu contraseña actual')
      .max(128, 'Máximo 128 caracteres'),
    nueva: contrasenaNuevaSchema,
  })
  .refine((d) => d.nueva !== d.actual, {
    when: () => true,
    message: 'Debe ser distinta de la actual',
    path: ['nueva'],
  });
export type CambioContrasenaPropia = z.output<typeof cambioContrasenaPropiaSchema>;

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

/** Usuarios del sistema (inician sesión) o personal sin acceso. */
export const TIPOS_USUARIO = ['sistema', 'personal'] as const;
export type TipoUsuario = (typeof TIPOS_USUARIO)[number];

/** Filtros de `GET /usuarios`. */
export const consultaUsuariosSchema = z.object({
  q: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z.string().max(100, 'Máximo 100 caracteres').optional(),
  ),
  rol: z.preprocess((v) => (v === '' ? undefined : v), codigoRolSchema.optional()),
  tipo: z.preprocess((v) => (v === '' ? undefined : v), z.enum(TIPOS_USUARIO).optional()),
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

/** Persona como la devuelve la API (nunca incluye la contraseña ni el TOTP). */
export const usuarioRespuestaSchema = z.object({
  id: z.number().int(),
  cedula: z.string(),
  nombres: z.string(),
  apellidos: z.string(),
  sexo: z.enum(['hombre', 'mujer']),
  fechaNacimiento: z.string(),
  correo: z.string().nullable(),
  /** null: es del personal, no inicia sesión. */
  nombreUsuario: z.string().nullable(),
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
  /** Todas las personas registradas, sin filtros. */
  resumen: z.object({
    total: z.number().int(),
    /** Las que inician sesión en el sistema. */
    conAcceso: z.number().int(),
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
