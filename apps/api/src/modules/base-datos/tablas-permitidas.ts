import type { ModoTabla } from '@smo/shared';

/**
 * Únicas tablas que muestra la pestaña Base de datos. Cualquier otra (auditoria, sesion,
 * _prisma_migrations o una tabla nueva) no existe para estas rutas.
 *
 * - edicion: catálogos que el administrador mantiene.
 * - lectura: rol, permiso y rol_permiso porque el código depende de sus códigos; el resto
 *   porque son datos clínicos o de usuarios que se gestionan desde sus propias pantallas.
 */
export const TABLAS_PERMITIDAS: Readonly<Record<string, ModoTabla>> = {
  base: 'edicion',
  departamento: 'edicion',
  cargo: 'edicion',
  cie10: 'edicion',
  medicamento: 'edicion',
  presentacion: 'edicion',
  grupo_vulnerable: 'edicion',
  discapacidad: 'edicion',
  enfermedad_catastrofica: 'edicion',
  meta_sst: 'edicion',

  rol: 'lectura',
  permiso: 'lectura',
  rol_permiso: 'lectura',
  usuario: 'lectura',
  usuario_permiso: 'lectura',
  usuario_discapacidad: 'lectura',
  usuario_enfermedad_catastrofica: 'lectura',
  usuario_grupo_vulnerable: 'lectura',
  atencion: 'lectura',
  atencion_diagnostico: 'lectura',
  asignacion_ficha: 'lectura',
  caso: 'lectura',
  certificado_reposo: 'lectura',
  evolucion_medica: 'lectura',
  historia_clinica: 'lectura',
  receta_medica: 'lectura',
  receta_detalle: 'lectura',
  envio_documento: 'lectura',
  reunion_virtual: 'lectura',
};

/** Columnas que nunca salen de la API (ni se pueden buscar ni ordenar por ellas). */
export const COLUMNAS_OCULTAS: Readonly<Record<string, readonly string[]>> = {
  usuario: ['contrasena_hash', 'totp_secreto', 'google_id'],
};
