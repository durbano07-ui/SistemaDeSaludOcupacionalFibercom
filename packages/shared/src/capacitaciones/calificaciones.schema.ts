import { z } from 'zod';

// Reporte de calificaciones del año: las notas de las evaluaciones y tareas de cada curso de Moodle
// (GET /capacitaciones/calificaciones?anio=2026 y, para descargarlo,
// /capacitaciones/calificaciones/excel). Todas las notas van sobre 10.

/** Escala en que se muestran todas las notas. */
export const NOTA_MAXIMA = 10;

const n = z.number().int();
const nota = z.number().nullable();

export const calificacionesCapacitacionesSchema = z.object({
  anio: n,
  /** false: la conexión con Moodle no está configurada y no hay notas. */
  moodle: z.boolean(),
  /** Las que tienen al menos una evaluación o tarea calificable, de la más antigua a la más reciente. */
  capacitaciones: z.array(
    z.object({
      id: n,
      tema: z.string(),
      fecha: z.string(),
      /** En el orden del libro de calificaciones de Moodle. */
      items: z.array(z.object({ id: n, nombre: z.string() })),
    }),
  ),
  /** Matriculados en alguna de ellas, por apellidos. */
  personas: z.array(
    z.object({
      id: n,
      nombre: z.string(),
      cedula: z.string(),
      base: z.string(),
      /**
       * Por id de capacitación, solo las que tiene matriculadas. `promedio`: el total del curso que
       * calcula Moodle. null: sin nota (todavía no la tiene o no tiene cuenta en Moodle).
       */
      notas: z.record(z.string(), z.object({ items: z.record(z.string(), nota), promedio: nota })),
    }),
  ),
  /** Con curso en Moodle pero todavía sin evaluaciones ni tareas. */
  sinEvaluaciones: z.array(z.object({ id: n, tema: z.string(), fecha: z.string() })),
  /** Cursos que no se pudieron leer, para revisarlos en Moodle. */
  avisos: z.array(z.string()),
});
export type CalificacionesCapacitaciones = z.infer<typeof calificacionesCapacitacionesSchema>;

/** Pasa una nota de su escala en Moodle a 0–10, con dos decimales. */
export function notaSobre10(valor: number | null, minimo: number, maximo: number): number | null {
  if (valor === null || maximo <= minimo) return null;
  const escalada = ((valor - minimo) / (maximo - minimo)) * NOTA_MAXIMA;
  return Math.round(Math.min(Math.max(escalada, 0), NOTA_MAXIMA) * 100) / 100;
}

/** Promedio de las notas que hay (las null no cuentan), con dos decimales; sin notas, null. */
export function promedioNotas(notas: readonly (number | null)[]): number | null {
  const hay = notas.filter((v): v is number => v !== null);
  if (hay.length === 0) return null;
  return Math.round((hay.reduce((a, b) => a + b, 0) / hay.length) * 100) / 100;
}

/** «8,50»; sin nota, «—». */
export function textoNota(valor: number | null): string {
  return valor === null
    ? '—'
    : valor.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Promedio general de una persona: el de los promedios de sus capacitaciones. */
export function promedioGeneral(
  persona: Pick<CalificacionesCapacitaciones['personas'][number], 'notas'>,
): number | null {
  return promedioNotas(Object.values(persona.notas).map((n) => n.promedio));
}
