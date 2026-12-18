import type { FirmaMedico } from '../../../common/firmas.js';
import { fechaEcuador, HORAS_DETRAS_DE_UTC } from '../../../common/hora-ecuador.js';

/** Datos de cabecera y pie que comparten el Excel y el PDF de cada reporte. */
export interface Encabezado {
  titulo: string;
  periodo: string;
  /** Nombres de la base y el cargo filtrados ("Todas", "Todos" sin filtro). */
  base: string;
  cargo: string;
  /** "Base: Todas · Cargo: Todos" */
  filtros: string;
  /** Quién genera el reporte (firma del PDF). */
  responsable: string;
  /** Firma y sello escaneados de quien genera el reporte, si los tiene. */
  firmas: FirmaMedico;
  /** Línea bajo el sello: "CI: … · Código: …". */
  identificacion: string;
  /** dd/mm/aaaa hh:mm de la generación. */
  emitido: string;
  /** "Generado el 26/11/2026 12:30 por Carlos Andrés Ficticio Médico" */
  pie: string;
}

export const SUBTITULO = 'FIBERCOM – Departamento de Seguridad y Salud Ocupacional';
/** Pie de los documentos, como en la receta, el certificado y la historia clínica. */
export const EMPRESA = 'FIBERCOM ECUADOR, Consultorio de Medicina Ocupacional';

const dos = (n: number) => String(n).padStart(2, '0');

/** dd/mm/aaaa en hora de Ecuador. */
export function fechaCorta(instante: Date | string): string {
  const { anio, mes, dia } = fechaEcuador(new Date(instante));
  return `${dos(dia)}/${dos(mes)}/${anio}`;
}

/** dd/mm/aaaa hh:mm en hora de Ecuador. */
export function fechaHora(instante: Date): string {
  const local = new Date(instante.getTime() - HORAS_DETRAS_DE_UTC * 3_600_000);
  return `${fechaCorta(instante)} ${dos(local.getUTCHours())}:${dos(local.getUTCMinutes())}`;
}

/** % para mostrar: "15,38 %" o "—". */
export function textoPorcentaje(porcentaje: number | null): string {
  return porcentaje === null ? '—' : `${porcentaje.toFixed(2).replace('.', ',')} %`;
}

export function textoCumple(cumple: 'si' | 'no' | null): string {
  return cumple === 'si' ? 'Sí' : cumple === 'no' ? 'No' : '—';
}
