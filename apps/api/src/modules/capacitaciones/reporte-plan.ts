import { NOMBRES_ESTADO_PLAN, NOMBRES_MES, type PlanAnual } from '@smo/shared';
import type { CellValue } from 'exceljs';

import { COLOR } from '../../common/pdf/bloques.js';
import { ANCHO_UTIL } from '../../common/pdf/pdf.service.js';
import type { Content } from '../../common/pdf/tipos.js';
import { type Encabezado, textoPorcentaje } from '../reportes/exportacion/comun.js';
import {
  aBuffer,
  anchos,
  cabecera,
  filaDatos,
  filaEncabezados,
  FORMATO_PORCENTAJE,
  nuevoLibro,
  pie,
} from '../reportes/exportacion/excel.js';
import { columnas } from '../reportes/exportacion/graficos.js';
import {
  type Celda,
  documento,
  n,
  seccion,
  tabla,
  tarjetas,
  total,
  vacio,
} from '../reportes/exportacion/pdf-plantillas.js';

// Plan anual de capacitaciones en PDF y Excel: avance por mes y cada punto del plan con su estado
// (Capacitaciones → Reportes → Plan anual).

const dia = (fecha: string) => fecha.split('-').reverse().join('/');
const horas = (valor: number) => valor.toLocaleString('es-EC', { maximumFractionDigits: 1 });
const ejecutadaCon = (i: PlanAnual['items'][number]) =>
  i.capacitacion ? `${i.capacitacion.tema} (${dia(i.capacitacion.fecha)})` : '—';

export function pdfPlan(d: PlanAnual, e: Encabezado): Content {
  const ancho = ANCHO_UTIL.vertical;
  const t = d.totales;
  const avance = (a: PlanAnual['meses'][number] | PlanAnual['totales']) => [
    n(a.planificadas),
    n(a.ejecutadas),
    n(textoPorcentaje(a.porcentaje)),
    n(horas(a.horasPlanificadas)),
    n(horas(a.horasEjecutadas)),
  ];
  const o = (filas: Celda[][], columnasTabla: number, texto: string) =>
    filas.length ? filas : [vacio(columnasTabla, texto)];

  return documento(e, false, [
    tarjetas([
      ['Planificadas', t.planificadas],
      ['Ejecutadas', t.ejecutadas],
      ['% de cumplimiento', textoPorcentaje(t.porcentaje)],
      ['Atrasadas', t.atrasadas],
      ['Horas ejecutadas', `${horas(t.horasEjecutadas)} de ${horas(t.horasPlanificadas)}`],
    ]),
    ...(t.planificadas > 0
      ? [
          {
            unbreakable: true,
            margin: [0, 0, 0, 8],
            stack: [
              { text: 'Planificadas por mes', bold: true, fontSize: 8.25, marginBottom: 6 },
              {
                svg: columnas(
                  d.meses.map((m) => ({
                    nombre: NOMBRES_MES[m.mes - 1]!.slice(0, 3),
                    valores: [m.ejecutadas, m.planificadas - m.ejecutadas],
                  })),
                  [
                    { nombre: 'Ejecutadas', color: COLOR.negro },
                    { nombre: 'Sin ejecutar', color: COLOR.rojo },
                  ],
                  ancho,
                ),
              },
            ],
          } satisfies Content,
        ]
      : []),
    seccion('AVANCE POR MES', ancho),
    tabla(
      ['Mes', 'Planificadas', 'Ejecutadas', '% cumpl.', 'Horas plan.', 'Horas ejec.'],
      [
        ...d.meses.map((m): Celda[] => [NOMBRES_MES[m.mes - 1]!, ...avance(m)]),
        total(['TOTAL', ...avance(t)]),
      ],
    ),
    seccion('CAPACITACIONES PLANIFICADAS', ancho),
    tabla(
      ['Mes', 'Tema', 'Dirigido a', 'Responsable', 'Horas', 'Estado', 'Ejecutada con'],
      o(
        d.items.map((i) => [
          NOMBRES_MES[i.mes - 1]!,
          i.tema,
          i.dirigidoA ?? '—',
          i.responsable ?? '—',
          n(horas(i.horasPlanificadas)),
          NOMBRES_ESTADO_PLAN[i.estado],
          ejecutadaCon(i),
        ]),
        7,
        'Sin capacitaciones planificadas en el año',
      ),
      [44, '*', 66, 66, 30, 46, 100],
    ),
    seccion('EJECUTADAS FUERA DEL PLAN', ancho),
    tabla(
      ['Fecha', 'Tema', 'Duración'],
      o(
        d.noPlanificadas.map((c) => [dia(c.fecha), c.tema, n(`${horas(c.minutos / 60)} h`)]),
        3,
        'Todas las capacitaciones del año están en el plan',
      ),
      [50, '*', 50],
    ),
  ]);
}

/** Dos hojas: avance por mes y el plan con el estado de cada punto. */
export async function excelPlan(d: PlanAnual, e: Encabezado): Promise<Buffer> {
  const libro = nuevoLibro();
  const hojaCon = (nombre: string, encabezados: string[], anchosHoja: number[]) => {
    const hoja = libro.addWorksheet(nombre, {
      pageSetup: {
        orientation: 'landscape',
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });
    cabecera(hoja, e, encabezados.length);
    const fila = filaEncabezados(hoja, encabezados);
    hoja.views = [{ state: 'frozen', ySplit: fila.number }];
    anchos(hoja, anchosHoja);
    return hoja;
  };

  const resumen = hojaCon(
    'Avance por mes',
    [
      'Mes',
      'Planificadas',
      'Ejecutadas',
      '% de cumplimiento',
      'Horas planificadas',
      'Horas ejecutadas',
    ],
    [16, 14, 14, 18, 18, 18],
  );
  const avance = (a: PlanAnual['meses'][number] | PlanAnual['totales']): CellValue[] => [
    a.planificadas,
    a.ejecutadas,
    a.porcentaje === null ? '—' : a.porcentaje / 100,
    a.horasPlanificadas,
    a.horasEjecutadas,
  ];
  const conPorcentaje = (fila: ReturnType<typeof filaDatos>) => {
    if (typeof fila.getCell(4).value === 'number') fila.getCell(4).numFmt = FORMATO_PORCENTAJE;
  };
  for (const m of d.meses)
    conPorcentaje(filaDatos(resumen, [NOMBRES_MES[m.mes - 1]!, ...avance(m)]));
  conPorcentaje(filaDatos(resumen, ['TOTAL', ...avance(d.totales)], true));
  pie(resumen, e);

  const plan = hojaCon(
    'Plan',
    ['Mes', 'Tema', 'Dirigido a', 'Responsable', 'Horas', 'Estado', 'Ejecutada con'],
    [14, 45, 28, 26, 10, 14, 45],
  );
  for (const i of d.items) {
    filaDatos(plan, [
      NOMBRES_MES[i.mes - 1]!,
      i.tema,
      i.dirigidoA ?? '—',
      i.responsable ?? '—',
      i.horasPlanificadas,
      NOMBRES_ESTADO_PLAN[i.estado],
      ejecutadaCon(i),
    ]);
  }
  if (d.items.length === 0) {
    filaDatos(plan, ['Sin capacitaciones planificadas en el año', '', '', '', '', '', '']);
  }
  pie(plan, e);
  return aBuffer(libro);
}
