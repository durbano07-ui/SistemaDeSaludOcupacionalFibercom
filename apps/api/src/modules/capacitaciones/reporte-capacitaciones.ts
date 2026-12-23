import { NOMBRES_MES, type ReporteCapacitaciones, textoHoras } from '@smo/shared';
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
import { barras, columnas, dona, parDeGraficos } from '../reportes/exportacion/graficos.js';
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

// Reporte de capacitaciones y asistencia en PDF y Excel: los datos y los gráficos de la pantalla
// (Capacitaciones → Reportes).

/** 'YYYY-MM-DD' → 'dd/mm/aaaa' (es un día, sin hora ni zona). */
const dia = (fecha: string) => fecha.split('-').reverse().join('/');

const SERIES = [
  { nombre: 'Asistieron', color: COLOR.negro },
  { nombre: 'Faltaron', color: COLOR.rojo },
];

function graficos(d: ReporteCapacitaciones, ancho: number): Content[] {
  if (d.totales.capacitaciones === 0) return [];
  const meses = (valores: (m: ReporteCapacitaciones['meses'][number]) => number[]) =>
    d.meses.map((m) => ({ nombre: NOMBRES_MES[m.mes - 1]!.slice(0, 3), valores: valores(m) }));
  const { asistieron, faltaron } = d.totales;
  const tomadas = asistieron + faltaron;
  const bases = d.bases.filter((b) => b.porcentaje !== null);

  const lista: Content[] = [
    parDeGraficos(ancho, [
      [
        'Capacitaciones por mes',
        (mitad) =>
          columnas(
            meses((m) => [m.capacitaciones]),
            [SERIES[1]!],
            mitad,
          ),
      ],
      [
        'Participantes por mes',
        (mitad) =>
          columnas(
            meses((m) => [m.participantes]),
            [SERIES[1]!],
            mitad,
          ),
      ],
    ]),
  ];
  if (tomadas === 0) return lista;
  return [
    ...lista,
    parDeGraficos(ancho, [
      [
        'Asistencia por mes',
        (mitad) =>
          columnas(
            meses((m) => [m.asistieron, m.faltaron]),
            SERIES,
            mitad,
          ),
      ],
      [
        'Asistencia general',
        (mitad) =>
          dona(
            [
              { ...SERIES[0]!, valor: asistieron },
              { ...SERIES[1]!, valor: faltaron },
            ].filter((p) => p.valor > 0),
            tomadas,
            'Registros',
            mitad,
          ),
      ],
    ]),
    {
      unbreakable: true,
      margin: [0, 0, 0, 8],
      stack: [
        { text: '% de asistencia por base', bold: true, fontSize: 8.25, marginBottom: 6 },
        {
          svg: barras(
            bases.map((b) => ({
              nombre: b.nombre,
              valor: b.porcentaje!,
              etiqueta: textoPorcentaje(b.porcentaje),
            })),
            ancho,
            100,
          ),
        },
      ],
    },
  ];
}

export function pdfCapacitaciones(d: ReporteCapacitaciones, e: Encabezado): Content {
  const ancho = ANCHO_UTIL.vertical;
  const t = d.totales;
  /** Sin la asistencia tomada no hay ceros, sino «—». */
  const asistencia = (a: { asistieron: number; faltaron: number; porcentaje: number | null }) =>
    a.porcentaje === null
      ? [n('—'), n('—'), n('—')]
      : [n(a.asistieron), n(a.faltaron), n(textoPorcentaje(a.porcentaje))];
  const o = (filas: Celda[][], columnasTabla: number, texto: string) =>
    filas.length ? filas : [vacio(columnasTabla, texto)];

  return documento(e, false, [
    tarjetas([
      ['Capacitaciones', t.capacitaciones],
      ['Horas de capacitación', textoHoras(t.minutos)],
      ['Personas matriculadas', t.personas],
      ['% de asistencia', textoPorcentaje(t.porcentaje)],
      ['Ausencias', t.faltaron],
    ]),
    ...graficos(d, ancho),
    seccion('RESUMEN POR MES', ancho),
    tabla(
      ['Mes', 'Capacitaciones', 'Duración', 'Participantes', 'Asistieron', 'Faltaron', '% asist.'],
      [
        ...d.meses.map((m): Celda[] => [
          NOMBRES_MES[m.mes - 1]!,
          n(m.capacitaciones),
          n(m.minutos ? textoHoras(m.minutos) : '—'),
          n(m.participantes),
          ...asistencia(m),
        ]),
        total([
          'TOTAL',
          n(t.capacitaciones),
          n(textoHoras(t.minutos)),
          n(t.participantes),
          ...asistencia(t),
        ]),
      ],
    ),
    seccion('CAPACITACIONES', ancho),
    tabla(
      ['Fecha', 'Tema', 'Duración', 'Participantes', 'Asistieron', 'Faltaron', '% asist.'],
      o(
        d.capacitaciones.map((c) => [
          dia(c.fecha),
          c.tema,
          n(textoHoras(c.minutos)),
          n(c.participantes),
          ...asistencia(c),
        ]),
        7,
        'Sin capacitaciones en el año',
      ),
      [44, '*', 50, 50, 44, 40, 42],
    ),
    seccion('ASISTENCIA POR PERSONA', ancho),
    tabla(
      [
        'Apellidos y nombres',
        'Cédula',
        'Base',
        'Cargo',
        'Matrículas',
        'Asistió',
        'Faltó',
        '% asist.',
        'Horas',
      ],
      o(
        d.personas.map((p) => [
          p.nombre,
          p.cedula,
          p.base,
          p.cargo,
          n(p.capacitaciones),
          ...asistencia(p),
          n(p.minutos ? textoHoras(p.minutos) : '—'),
        ]),
        9,
        'Sin personal matriculado en el año',
      ),
      ['*', 44, 48, 90, 38, 30, 26, 40, 46],
    ),
    seccion('AUSENCIAS', ancho),
    tabla(
      ['Fecha', 'Tema', 'Apellidos y nombres', 'Base', 'Motivo'],
      o(
        d.ausencias.map((a) => [dia(a.fecha), a.tema, a.nombre, a.base, a.motivo ?? '—']),
        5,
        'Sin ausencias registradas',
      ),
      [44, '*', '*', 48, '*'],
    ),
  ]);
}

/** Cuatro hojas: resumen por mes, capacitaciones, asistencia por persona y ausencias. */
export async function excelCapacitaciones(
  d: ReporteCapacitaciones,
  e: Encabezado,
): Promise<Buffer> {
  const libro = nuevoLibro();
  const asistencia = (a: { asistieron: number; faltaron: number; porcentaje: number | null }) =>
    a.porcentaje === null ? ['—', '—', '—'] : [a.asistieron, a.faltaron, a.porcentaje / 100];
  const horas = (minutos: number) => Math.round((minutos / 60) * 100) / 100;

  const agregarHoja = (
    nombre: string,
    encabezados: string[],
    filas: CellValue[][],
    anchosHoja: number[],
    sinFilas: string,
    totales?: CellValue[],
  ) => {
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
    const columna = encabezados.indexOf('% de asistencia') + 1;
    const agregar = (valores: CellValue[], negrita = false) => {
      const f = filaDatos(hoja, valores, negrita);
      if (columna && typeof valores[columna - 1] === 'number') {
        f.getCell(columna).numFmt = FORMATO_PORCENTAJE;
      }
    };
    for (const valores of filas) agregar(valores);
    if (filas.length === 0) agregar([sinFilas, ...encabezados.slice(1).map(() => '')]);
    if (totales) agregar(totales, true);
    anchos(hoja, anchosHoja);
    pie(hoja, e);
  };

  const t = d.totales;
  agregarHoja(
    'Resumen por mes',
    [
      'Mes',
      'Capacitaciones',
      'Horas',
      'Participantes',
      'Asistieron',
      'Faltaron',
      '% de asistencia',
    ],
    d.meses.map((m) => [
      NOMBRES_MES[m.mes - 1]!,
      m.capacitaciones,
      horas(m.minutos),
      m.participantes,
      ...asistencia(m),
    ]),
    [16, 16, 10, 14, 12, 12, 16],
    '',
    ['TOTAL', t.capacitaciones, horas(t.minutos), t.participantes, ...asistencia(t)],
  );
  agregarHoja(
    'Capacitaciones',
    ['Fecha', 'Tema', 'Horas', 'Participantes', 'Asistieron', 'Faltaron', '% de asistencia'],
    d.capacitaciones.map((c) => [
      dia(c.fecha),
      c.tema,
      horas(c.minutos),
      c.participantes,
      ...asistencia(c),
    ]),
    [13, 55, 10, 14, 12, 12, 16],
    'Sin capacitaciones en el año',
  );
  agregarHoja(
    'Asistencia por persona',
    [
      'Apellidos y nombres',
      'Cédula',
      'Base',
      'Cargo',
      'Matrículas',
      'Asistió',
      'Faltó',
      '% de asistencia',
      'Horas recibidas',
    ],
    d.personas.map((p) => [
      p.nombre,
      p.cedula,
      p.base,
      p.cargo,
      p.capacitaciones,
      ...asistencia(p),
      horas(p.minutos),
    ]),
    [38, 13, 16, 30, 12, 10, 10, 16, 12],
    'Sin personal matriculado en el año',
  );
  agregarHoja(
    'Ausencias',
    ['Fecha', 'Tema', 'Apellidos y nombres', 'Base', 'Motivo'],
    d.ausencias.map((a) => [dia(a.fecha), a.tema, a.nombre, a.base, a.motivo ?? '—']),
    [13, 45, 38, 16, 45],
    'Sin ausencias registradas',
  );
  return aBuffer(libro);
}
