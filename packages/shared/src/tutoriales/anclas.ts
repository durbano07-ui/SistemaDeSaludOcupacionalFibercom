// Elementos de la pantalla que un tutorial puede resaltar. En la web, cada uno lleva el atributo
// data-tutorial="<código>"; el administrador elige de esta lista en cada paso.
//
// `ruta`: pantalla donde está el elemento; la guía lleva al usuario ahí si hace falta. null: está
// en el encabezado, en todas las pantallas. Los elementos de ventanas (modales) tienen la ruta de
// la pantalla que las abre: la guía espera a que el usuario las abra.

export interface Ancla {
  nombre: string;
  /** Pantalla, para agrupar la lista en el editor. */
  pantalla: string;
  ruta: string | null;
}

const ENCABEZADO = 'Encabezado';
const ATENCIONES = 'Atenciones';
const NUEVA_ATENCION = 'Atenciones · Nueva atención';
const REPORTES = 'Reportes de atenciones';
const CAPACITACIONES = 'Capacitaciones';
const NUEVA_CAPACITACION = 'Capacitaciones · Nueva capacitación';
const USUARIOS = 'Administración · Usuarios';
const TUTORIALES = 'Administración · Tutoriales';

export const ANCLAS_TUTORIAL = {
  'general.otras-funciones': {
    nombre: 'Botón «Otras funciones»',
    pantalla: ENCABEZADO,
    ruta: null,
  },
  'general.perfil': { nombre: 'Botón «Perfil»', pantalla: ENCABEZADO, ruta: null },
  'general.cambiar-contrasena': {
    nombre: 'Botón «Cambiar contraseña» (dentro del perfil)',
    pantalla: ENCABEZADO,
    ruta: null,
  },
  'general.cerrar-sesion': { nombre: 'Botón «Cerrar sesión»', pantalla: ENCABEZADO, ruta: null },

  'atenciones.pacientes': { nombre: 'Botón «Pacientes»', pantalla: ATENCIONES, ruta: '/medico' },
  'atenciones.buscar-paciente': {
    nombre: 'Buscador de pacientes',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.tarjeta': { nombre: 'Tarjeta del paciente', pantalla: ATENCIONES, ruta: '/medico' },
  'atenciones.secciones': {
    nombre: 'Pestañas del paciente',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.nueva': {
    nombre: 'Botón «Nueva atención»',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.lista': {
    nombre: 'Lista de atenciones del paciente (con su receta y certificado)',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.imprimir': {
    nombre: 'Botón «Imprimir / Guardar PDF» (documento abierto)',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.enviar-correo': {
    nombre: 'Botón «Enviar por correo» (documento abierto)',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.historia': {
    nombre: 'Botón «Abrir historia clínica» o «Editar»',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.virtual': {
    nombre: 'Botón «Atención virtual»',
    pantalla: ATENCIONES,
    ruta: '/medico',
  },
  'atenciones.reportes': { nombre: 'Botón «Reportes»', pantalla: ATENCIONES, ruta: '/medico' },

  'atenciones.etapas': {
    nombre: 'Etapas de la atención',
    pantalla: NUEVA_ATENCION,
    ruta: '/medico',
  },
  'atenciones.formulario': {
    nombre: 'Formulario de la atención',
    pantalla: NUEVA_ATENCION,
    ruta: '/medico',
  },
  'atenciones.siguiente': {
    nombre: 'Botón «Siguiente»',
    pantalla: NUEVA_ATENCION,
    ruta: '/medico',
  },
  'atenciones.guardar': {
    nombre: 'Botón «Guardar atención»',
    pantalla: NUEVA_ATENCION,
    ruta: '/medico',
  },

  'reportes.pestanas': {
    nombre: 'Pestañas de los reportes',
    pantalla: REPORTES,
    ruta: '/medico/reportes',
  },
  'reportes.filtros': { nombre: 'Filtros', pantalla: REPORTES, ruta: '/medico/reportes' },
  'reportes.exportar': {
    nombre: 'Botones para exportar',
    pantalla: REPORTES,
    ruta: '/medico/reportes',
  },

  'capacitaciones.nueva': {
    nombre: 'Botón «Nueva capacitación»',
    pantalla: CAPACITACIONES,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.periodo': {
    nombre: 'Selector del año y el mes',
    pantalla: CAPACITACIONES,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.tabla': {
    nombre: 'Tabla de capacitaciones',
    pantalla: CAPACITACIONES,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.ir-moodle': {
    nombre: 'Botón «Ir a Moodle»',
    pantalla: CAPACITACIONES,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.reportes': {
    nombre: 'Botón «Reportes»',
    pantalla: CAPACITACIONES,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.guardar-asistencia': {
    nombre: 'Botón «Guardar asistencia» (ventana de asistencia)',
    pantalla: CAPACITACIONES,
    ruta: '/medico/capacitaciones',
  },

  'capacitaciones.pasos': {
    nombre: 'Pasos de la capacitación',
    pantalla: NUEVA_CAPACITACION,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.formulario': {
    nombre: 'Formulario de la capacitación',
    pantalla: NUEVA_CAPACITACION,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.siguiente': {
    nombre: 'Botón «Siguiente»',
    pantalla: NUEVA_CAPACITACION,
    ruta: '/medico/capacitaciones',
  },
  'capacitaciones.registrar': {
    nombre: 'Botón «Registrar capacitación»',
    pantalla: NUEVA_CAPACITACION,
    ruta: '/medico/capacitaciones',
  },

  'usuarios.nuevo': {
    nombre: 'Botón «Nuevo usuario»',
    pantalla: USUARIOS,
    ruta: '/admin/usuarios',
  },
  'usuarios.buscar': {
    nombre: 'Buscador de usuarios',
    pantalla: USUARIOS,
    ruta: '/admin/usuarios',
  },
  'usuarios.tabla': { nombre: 'Tabla de usuarios', pantalla: USUARIOS, ruta: '/admin/usuarios' },

  'tutoriales.nuevo': {
    nombre: 'Botón «Nuevo tutorial»',
    pantalla: TUTORIALES,
    ruta: '/admin/tutoriales',
  },
} as const satisfies Record<string, Ancla>;

export type CodigoAncla = keyof typeof ANCLAS_TUTORIAL;
export const CODIGOS_ANCLA = Object.keys(ANCLAS_TUTORIAL) as [CodigoAncla, ...CodigoAncla[]];
