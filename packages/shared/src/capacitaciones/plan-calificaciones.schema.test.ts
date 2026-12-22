import { describe, expect, it } from 'vitest';

import { notaSobre10, promedioNotas, textoNota } from './calificaciones.schema.js';
import {
  calcularPlanAnual,
  estadoPlan,
  type FilaPlan,
  nuevoItemPlanSchema,
} from './plan.schema.js';

describe('notas', () => {
  it('pasa cualquier escala a 0–10', () => {
    expect(notaSobre10(15, 0, 20)).toBe(7.5);
    expect(notaSobre10(80, 0, 100)).toBe(8);
    expect(notaSobre10(2, 1, 4)).toBe(3.33);
    expect(notaSobre10(null, 0, 10)).toBeNull();
    expect(notaSobre10(5, 0, 0)).toBeNull();
  });

  it('promedia solo las notas que hay', () => {
    expect(promedioNotas([8, null, 9])).toBe(8.5);
    expect(promedioNotas([null])).toBeNull();
    expect(textoNota(8.5)).toBe('8,50');
    expect(textoNota(null)).toBe('—');
  });
});

describe('plan anual', () => {
  const capacitacion = (id: number, fecha: string) => ({ id, tema: `C${id}`, fecha, minutos: 90 });
  const fila = (id: number, mes: number, c: ReturnType<typeof capacitacion> | null): FilaPlan => ({
    id,
    anio: 2026,
    mes,
    tema: `Tema ${id}`,
    dirigidoA: null,
    horasPlanificadas: 2,
    responsable: null,
    capacitacion: c,
  });

  it('da el estado de cada punto', () => {
    const hoy = '2026-06-15';
    expect(estadoPlan(fila(1, 3, capacitacion(1, '2026-03-02')), hoy)).toBe('ejecutada');
    expect(estadoPlan(fila(2, 7, capacitacion(2, '2026-07-02')), hoy)).toBe('programada');
    expect(estadoPlan(fila(3, 5, null), hoy)).toBe('atrasada');
    expect(estadoPlan(fila(4, 6, null), hoy)).toBe('pendiente');
  });

  it('calcula el avance y las capacitaciones sin planificar', () => {
    const c1 = capacitacion(1, '2026-03-02');
    const plan = calcularPlanAnual(
      2026,
      [fila(1, 3, c1), fila(2, 3, null), fila(3, 9, null)],
      [c1, capacitacion(5, '2026-04-10')],
      '2026-06-15',
    );
    expect(plan.totales).toMatchObject({
      planificadas: 3,
      ejecutadas: 1,
      atrasadas: 1,
      pendientes: 1,
      horasPlanificadas: 6,
      horasEjecutadas: 1.5,
      porcentaje: 33.33,
    });
    expect(plan.meses[2]).toMatchObject({ mes: 3, planificadas: 2, ejecutadas: 1, porcentaje: 50 });
    expect(plan.meses[0]!.porcentaje).toBeNull();
    expect(plan.noPlanificadas.map((c) => c.id)).toEqual([5]);
  });

  it('valida lo ingresado', () => {
    const base = { anio: 2026, mes: 3, tema: 'Uso de EPP', horasPlanificadas: '1.5' };
    expect(nuevoItemPlanSchema.parse(base)).toMatchObject({
      horasPlanificadas: 1.5,
      dirigidoA: null,
    });
    expect(nuevoItemPlanSchema.safeParse({ ...base, horasPlanificadas: '1.25' }).success).toBe(
      false,
    );
    expect(nuevoItemPlanSchema.safeParse({ ...base, mes: 13 }).success).toBe(false);
  });
});
