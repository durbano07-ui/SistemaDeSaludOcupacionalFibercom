import { z } from 'zod';

import { porcentajeDe } from '../reportes/calculos.js';
import {
  asistio,
  type EstadoAsistencia,
  filtrosCapacitacionesSchema,
} from './capacitacion.schema.js';

// Reporte anual de capacitaciones y asistencia (GET /capacitaciones/reporte?anio=2026 y, para
// descargarlo, /capacitaciones/reporte/excel y /capacitaciones/reporte/pdf).

export const filtrosReporteCapacitacionesSchema = filtrosCapacitacionesSchema.pick({ anio: true });

const n = z.number().int();
/** Solo cuenta a quienes ya se les tomó la asistencia; sin nadie, el porcentaje es null. */
const asistenciaSchema = z.object({
  asistieron: n,
  faltaron: n,
  porcentaje: z.number().nullable(),
});

export const reporteCapacitacionesSchema = z.object({
  anio: n,
  totales: asistenciaSchema.extend({
    capacitaciones: n,
    minutos: n,
    /** Matrículas: quien está en dos capacitaciones cuenta dos veces. */
    participantes: n,
    /** Personas distintas matriculadas. */
    personas: n,
    /** Capacitaciones que ya empezaron y, de ellas, las que tienen la asistencia tomada. */
    iniciadas: n,
    conAsistencia: n,
  }),
  /** Los 12 meses. */
  meses: z.array(
    asistenciaSchema.extend({ mes: n, capacitaciones: n, minutos: n, participantes: n }),
  ),
  /** De la más antigua a la más reciente. */
  capacitaciones: z.array(
    asistenciaSchema.extend({
      id: n,
      fecha: z.string(),
      tema: z.string(),
      minutos: n,
      participantes: n,
    }),
  ),
  bases: z.array(asistenciaSchema.extend({ nombre: z.string() })),
  /** Por apellidos. `minutos`: duración de las capacitaciones a las que asistió. */
  personas: z.array(
    asistenciaSchema.extend({
      id: n,
      nombre: z.string(),
      cedula: z.string(),
      base: z.string(),
      cargo: z.string(),
      capacitaciones: n,
      minutos: n,
    }),
  ),
  ausencias: z.array(
    z.object({
      idCapacitacion: n,
      idPersona: n,
      fecha: z.string(),
      tema: z.string(),
      nombre: z.string(),
      base: z.string(),
      motivo: z.string().nullable(),
    }),
  ),
});
export type ReporteCapacitaciones = z.infer<typeof reporteCapacitacionesSchema>;

/** Capacitación con su matrícula: de aquí sale todo el reporte. */
export interface CapacitacionReporte {
  id: number;
  /** 'YYYY-MM-DD' */
  fecha: string;
  tema: string;
  minutos: number;
  iniciada: boolean;
  matriculas: {
    persona: { id: number; nombre: string; cedula: string; base: string; cargo: string };
    asistencia: EstadoAsistencia | null;
    observacion: string | null;
  }[];
}

/** Reporte del año. `lista` va de la más antigua a la más reciente. */
export function calcularReporteCapacitaciones(
  anio: number,
  lista: readonly CapacitacionReporte[],
): ReporteCapacitaciones {
  const contar = (matriculas: { asistencia: EstadoAsistencia | null }[]) => {
    const tomadas = matriculas.filter((m) => m.asistencia !== null);
    const asistieron = tomadas.filter((m) => asistio(m.asistencia)).length;
    return {
      asistieron,
      faltaron: tomadas.length - asistieron,
      porcentaje: porcentajeDe(asistieron, tomadas.length),
    };
  };
  const resumir = (parte: readonly CapacitacionReporte[]) => {
    const matriculas = parte.flatMap((c) => c.matriculas);
    return {
      ...contar(matriculas),
      capacitaciones: parte.length,
      minutos: parte.reduce((s, c) => s + c.minutos, 0),
      participantes: matriculas.length,
    };
  };

  const todas = lista.flatMap((c) => c.matriculas.map((m) => ({ ...m, capacitacion: c })));
  const agrupar = (clave: (m: (typeof todas)[number]) => string | number) => {
    const grupos = new Map<string | number, typeof todas>();
    for (const m of todas) {
      const k = clave(m);
      const grupo = grupos.get(k);
      if (grupo) grupo.push(m);
      else grupos.set(k, [m]);
    }
    return [...grupos.values()];
  };
  const porNombre = (a: { nombre: string }, b: { nombre: string }) =>
    a.nombre.localeCompare(b.nombre, 'es');

  const personas = agrupar((m) => m.persona.id)
    .map((grupo) => ({
      ...grupo[0]!.persona,
      ...contar(grupo),
      capacitaciones: grupo.length,
      minutos: grupo.reduce((s, m) => s + (asistio(m.asistencia) ? m.capacitacion.minutos : 0), 0),
    }))
    .sort(porNombre);
  const iniciadas = lista.filter((c) => c.iniciada);

  return {
    anio,
    totales: {
      ...resumir(lista),
      personas: personas.length,
      iniciadas: iniciadas.length,
      conAsistencia: iniciadas.filter((c) => c.matriculas.some((m) => m.asistencia)).length,
    },
    meses: Array.from({ length: 12 }, (_, i) => ({
      mes: i + 1,
      ...resumir(lista.filter((c) => Number(c.fecha.slice(5, 7)) === i + 1)),
    })),
    capacitaciones: lista.map((c) => ({
      id: c.id,
      fecha: c.fecha,
      tema: c.tema,
      minutos: c.minutos,
      participantes: c.matriculas.length,
      ...contar(c.matriculas),
    })),
    bases: agrupar((m) => m.persona.base)
      .map((grupo) => ({ nombre: grupo[0]!.persona.base, ...contar(grupo) }))
      .sort(porNombre),
    personas,
    ausencias: lista.flatMap((c) =>
      c.matriculas
        .filter((m) => m.asistencia !== null && !asistio(m.asistencia))
        .map((m) => ({
          idCapacitacion: c.id,
          idPersona: m.persona.id,
          fecha: c.fecha,
          tema: c.tema,
          nombre: m.persona.nombre,
          base: m.persona.base,
          motivo: m.observacion,
        }))
        .sort(porNombre),
    ),
  };
}

/** 45 → '45 min'; 90 → '1 h 30 min'; 1800 → '30 h'. */
export function textoHoras(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return [horas > 0 && `${horas} h`, (resto > 0 || horas === 0) && `${resto} min`]
    .filter(Boolean)
    .join(' ');
}
