import { z } from 'zod';

import { fechaLocal } from '../fechas/fechas.js';
import { porcentajeDe } from '../reportes/calculos.js';
import {
  capacitacionIniciada,
  filtrosCapacitacionesSchema,
  texto,
  textoOpcional,
} from './capacitacion.schema.js';

// Plan anual de capacitaciones: lo planificado por mes, enlazado con la capacitación que lo cumplió.
//
//   GET    /api/v1/capacitaciones/plan?anio=2026      → PlanAnual
//   GET    /api/v1/capacitaciones/plan/(excel|pdf)?anio=2026
//   POST   /api/v1/capacitaciones/plan                → 201 ItemPlan        body: NuevoItemPlan
//   PATCH  /api/v1/capacitaciones/plan/:id            → ItemPlan            body: NuevoItemPlan
//   DELETE /api/v1/capacitaciones/plan/:id            → 204

export const filtrosPlanSchema = filtrosCapacitacionesSchema.pick({ anio: true });

export const nuevoItemPlanSchema = z.object({
  anio: filtrosPlanSchema.shape.anio,
  mes: z.coerce
    .number({ error: 'Elige el mes' })
    .int('Elige el mes')
    .min(1, 'Elige el mes')
    .max(12, 'Elige el mes'),
  tema: texto('Ingresa el tema', 3, 200),
  dirigidoA: textoOpcional(200),
  horasPlanificadas: z.coerce
    .number({ error: 'Ingresa las horas' })
    .min(0.5, 'Mínimo media hora')
    .max(999.9, 'Máximo 999,9 horas')
    .refine((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9, 'Usa máximo un decimal'),
  responsable: textoOpcional(150),
  /** La capacitación con que se cumplió; debe ser del mismo año. */
  idCapacitacion: z.number().int().positive().nullable().default(null),
});
export type NuevoItemPlan = z.output<typeof nuevoItemPlanSchema>;
export type FormularioItemPlan = z.input<typeof nuevoItemPlanSchema>;

const n = z.number().int();
const capacitacionResumenSchema = z.object({
  id: n,
  tema: z.string(),
  fecha: z.string(),
  minutos: n,
});

/**
 * ejecutada: enlazada con una capacitación que ya empezó; programada: enlazada con una que todavía
 * no llega; atrasada: sin enlazar y ya pasó su mes; pendiente: sin enlazar y su mes no termina.
 */
export const ESTADOS_PLAN = ['ejecutada', 'programada', 'pendiente', 'atrasada'] as const;
export type EstadoPlan = (typeof ESTADOS_PLAN)[number];
export const NOMBRES_ESTADO_PLAN: Record<EstadoPlan, string> = {
  ejecutada: 'Ejecutada',
  programada: 'Programada',
  pendiente: 'Pendiente',
  atrasada: 'Atrasada',
};

export const itemPlanSchema = z.object({
  id: n,
  anio: n,
  mes: n,
  tema: z.string(),
  dirigidoA: z.string().nullable(),
  horasPlanificadas: z.number(),
  responsable: z.string().nullable(),
  estado: z.enum(ESTADOS_PLAN),
  capacitacion: capacitacionResumenSchema.nullable(),
});
export type ItemPlan = z.infer<typeof itemPlanSchema>;

const avanceSchema = z.object({
  planificadas: n,
  ejecutadas: n,
  horasPlanificadas: z.number(),
  /** Duración de las capacitaciones ejecutadas que cumplen el plan. */
  horasEjecutadas: z.number(),
  /** Ejecutadas sobre planificadas; sin planificadas, null. */
  porcentaje: z.number().nullable(),
});

export const planAnualSchema = z.object({
  anio: n,
  totales: avanceSchema.extend({ programadas: n, pendientes: n, atrasadas: n }),
  /** Los 12 meses, por el mes en que se planificó. */
  meses: z.array(avanceSchema.extend({ mes: n })),
  /** Por mes y tema. */
  items: z.array(itemPlanSchema),
  /** Capacitaciones del año que no cumplen ningún punto del plan: se pueden enlazar. */
  noPlanificadas: z.array(capacitacionResumenSchema),
});
export type PlanAnual = z.infer<typeof planAnualSchema>;

/** Un punto del plan como está guardado, sin su estado. */
export type FilaPlan = Omit<ItemPlan, 'estado'>;

/** Estado de un punto del plan a la fecha `hoy` ('YYYY-MM-DD'). */
export function estadoPlan(
  item: Pick<ItemPlan, 'anio' | 'mes' | 'capacitacion'>,
  hoy = fechaLocal(new Date()),
): EstadoPlan {
  if (item.capacitacion) {
    return capacitacionIniciada(item.capacitacion.fecha, hoy) ? 'ejecutada' : 'programada';
  }
  const mes = `${item.anio}-${String(item.mes).padStart(2, '0')}`;
  return hoy.slice(0, 7) > mes ? 'atrasada' : 'pendiente';
}

const horas = (minutos: number) => Math.round((minutos / 60) * 10) / 10;
const suma = (valores: number[]) => Math.round(valores.reduce((a, b) => a + b, 0) * 10) / 10;

function avance(items: ItemPlan[]) {
  const ejecutadas = items.filter((i) => i.estado === 'ejecutada');
  return {
    planificadas: items.length,
    ejecutadas: ejecutadas.length,
    horasPlanificadas: suma(items.map((i) => i.horasPlanificadas)),
    horasEjecutadas: suma(ejecutadas.map((i) => horas(i.capacitacion!.minutos))),
    porcentaje: porcentajeDe(ejecutadas.length, items.length),
  };
}

/** Arma el plan del año: estado de cada punto, avance por mes y capacitaciones sin planificar. */
export function calcularPlanAnual(
  anio: number,
  filas: FilaPlan[],
  capacitaciones: z.infer<typeof capacitacionResumenSchema>[],
  hoy = fechaLocal(new Date()),
): PlanAnual {
  const items = filas
    .map((f) => ({ ...f, estado: estadoPlan(f, hoy) }))
    .sort((a, b) => a.mes - b.mes || a.tema.localeCompare(b.tema, 'es') || a.id - b.id);
  const enlazadas = new Set(items.flatMap((i) => (i.capacitacion ? [i.capacitacion.id] : [])));
  const cuenta = (estado: EstadoPlan) => items.filter((i) => i.estado === estado).length;
  return {
    anio,
    totales: {
      ...avance(items),
      programadas: cuenta('programada'),
      pendientes: cuenta('pendiente'),
      atrasadas: cuenta('atrasada'),
    },
    meses: Array.from({ length: 12 }, (_, i) => ({
      mes: i + 1,
      ...avance(items.filter((p) => p.mes === i + 1)),
    })),
    items,
    noPlanificadas: capacitaciones
      .filter((c) => !enlazadas.has(c.id))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id),
  };
}
