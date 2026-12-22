import { describe, expect, it } from 'vitest';

import {
  calcularReporteCapacitaciones,
  type CapacitacionReporte,
  reporteCapacitacionesSchema,
  textoHoras,
} from './reporte.schema.js';

const persona = (id: number, nombre: string, base = 'Guaranda') => ({
  id,
  nombre,
  base,
  cedula: `170000000${id}`,
  cargo: 'Técnico',
});
const ana = persona(1, 'Álava Ana');
const luis = persona(2, 'Mora Luis', 'San Miguel');
const eva = persona(3, 'Paz Eva');

type Matricula = CapacitacionReporte['matriculas'][number];
const m = (
  p: Matricula['persona'],
  asistencia: Matricula['asistencia'],
  observacion: string | null = null,
): Matricula => ({ persona: p, asistencia, observacion });

const LISTA: CapacitacionReporte[] = [
  {
    id: 1,
    fecha: '2026-03-10',
    tema: 'EPP',
    minutos: 90,
    iniciada: true,
    matriculas: [
      m(luis, 'falta_injustificada', 'Vacaciones'),
      m(ana, 'presente'),
      m(eva, 'retraso'),
    ],
  },
  {
    id: 2,
    fecha: '2026-03-20',
    tema: 'Alturas',
    minutos: 60,
    iniciada: true,
    matriculas: [m(ana, 'falta_justificada'), m(luis, 'presente')],
  },
  // Sin la asistencia tomada: no cuenta en los porcentajes
  {
    id: 3,
    fecha: '2026-11-05',
    tema: 'Ergonomía',
    minutos: 30,
    iniciada: true,
    matriculas: [m(ana, null)],
  },
  {
    id: 4,
    fecha: '2026-12-30',
    tema: 'Futura',
    minutos: 30,
    iniciada: false,
    matriculas: [m(ana, null)],
  },
];

describe('reporte de capacitaciones', () => {
  const r = calcularReporteCapacitaciones(2026, LISTA);

  it('cumple su contrato, también sin capacitaciones', () => {
    expect(reporteCapacitacionesSchema.parse(r)).toEqual(r);
    const vacio = calcularReporteCapacitaciones(2025, []);
    expect(reporteCapacitacionesSchema.parse(vacio).meses).toHaveLength(12);
    expect(vacio.totales).toMatchObject({ capacitaciones: 0, participantes: 0, porcentaje: null });
  });

  it('totaliza el año y los meses', () => {
    expect(r.totales).toEqual({
      capacitaciones: 4,
      minutos: 210,
      participantes: 7,
      personas: 3,
      iniciadas: 3,
      conAsistencia: 2,
      asistieron: 3,
      faltaron: 2,
      porcentaje: 60,
    });
    expect(r.meses[2]).toMatchObject({ mes: 3, capacitaciones: 2, minutos: 150, porcentaje: 60 });
    expect(r.meses[10]).toMatchObject({ capacitaciones: 1, participantes: 1, porcentaje: null });
  });

  it('resume por capacitación, base y persona', () => {
    expect(r.capacitaciones.map((c) => c.porcentaje)).toEqual([66.67, 50, null, null]);
    expect(r.bases).toEqual([
      { nombre: 'Guaranda', asistieron: 2, faltaron: 1, porcentaje: 66.67 },
      { nombre: 'San Miguel', asistieron: 1, faltaron: 1, porcentaje: 50 },
    ]);
    // En orden alfabético, con las tildes en su sitio; las horas son solo de lo que asistió
    expect(r.personas.map((p) => [p.nombre, p.capacitaciones, p.asistieron, p.minutos])).toEqual([
      ['Álava Ana', 4, 1, 90],
      ['Mora Luis', 2, 1, 60],
      ['Paz Eva', 1, 1, 90],
    ]);
  });

  it('lista las ausencias con su motivo', () => {
    expect(r.ausencias.map((a) => [a.tema, a.nombre, a.motivo])).toEqual([
      ['EPP', 'Mora Luis', 'Vacaciones'],
      ['Alturas', 'Álava Ana', null],
    ]);
  });

  it('escribe la duración en horas', () => {
    expect([0, 45, 90, 1800].map(textoHoras)).toEqual(['0 min', '45 min', '1 h 30 min', '30 h']);
  });
});
