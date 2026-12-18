import type { TipoEvento } from './atencion.schema.js';

// Datos comunes de la receta y el certificado: los usan la web (vista e impresión) y la API (PDF
// que se envía por correo), para que los dos formatos digan lo mismo.

/**
 * Datos de la empresa para el encabezado y el pie de la receta y del certificado.
 * PENDIENTE: completar RUC, dirección y teléfono oficiales de FIBERCOM.
 */
export const EMPRESA = {
  nombre: 'FIBERCOM ECUADOR',
  area: 'Consultorio de Medicina Ocupacional',
  ruc: null as string | null,
  direccion: null as string | null,
  telefono: null as string | null,
};

/** Especialidad bajo la firma del médico. */
export const ESPECIALIDAD = 'Medicina Ocupacional';

/** Tipo de contingencia del certificado según el tipo de evento de la atención. */
export const CONTINGENCIA: Record<TipoEvento, string> = {
  enfermedad_comun: 'ENFERMEDAD GENERAL',
  enfermedad_profesional: 'ENFERMEDAD PROFESIONAL',
  accidente_trabajo: 'ACCIDENTE DE TRABAJO',
  incidente_trabajo: 'INCIDENTE DE TRABAJO',
  // Los grupos cuentan para las matrices; como contingencia son enfermedad general.
  grupo_prioritario: 'ENFERMEDAD GENERAL',
  grupo_vulnerable: 'ENFERMEDAD GENERAL',
};

/** Pie de la receta y el certificado: "Consultorio de Medicina Ocupacional, Guaranda". */
export const datosConsultorio = (base: string) => `${EMPRESA.area}, ${base}`;

/** Datos de la empresa para el pie: solo los que estén registrados (RUC, dirección, teléfono). */
export function datosEmpresa(base: string): string {
  return [
    `${EMPRESA.nombre}, ${EMPRESA.area}, base ${base}`,
    EMPRESA.ruc && `RUC: ${EMPRESA.ruc}`,
    EMPRESA.direccion,
    EMPRESA.telefono && `Teléfono: ${EMPRESA.telefono}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
