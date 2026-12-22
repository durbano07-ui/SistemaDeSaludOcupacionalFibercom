import { type CalificacionesCapacitaciones, promedioGeneral, promedioNotas } from '@smo/shared';
import type ExcelJS from 'exceljs';

import type { Encabezado } from '../reportes/exportacion/comun.js';
import {
  aBuffer,
  cabecera,
  filaDatos,
  filaEncabezados,
  nuevoLibro,
  pie,
} from '../reportes/exportacion/excel.js';

// Reporte de calificaciones en Excel, como en la pantalla (Capacitaciones → Reportes → Calificaciones):
// una hoja por capacitación con cada nota y su promedio, y al final la hoja del promedio general.

type Persona = CalificacionesCapacitaciones['personas'][number];

/** Fondo de las columnas de promedio, como en la pantalla. */
const RESALTE = 'FFFFF1D6';
const FORMATO_NOTA = '0.00';
const FIJAS = ['Apellidos y nombres', 'Cédula', 'Base'];

const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/** Nombre de hoja válido en Excel: sin \ / ? * [ ] : y de hasta 31 caracteres; el número evita repetidos. */
function nombreHoja(numero: number, tema: string): string {
  const limpio = tema
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${numero}. ${limpio}`.slice(0, 31).trim() || `Capacitación ${numero}`;
}

/**
 * Hoja con las notas de `personas`: una columna por `columnas` y la fila del promedio del grupo. Las
 * columnas de promedio van resaltadas.
 */
function hojaDeNotas(
  libro: ExcelJS.Workbook,
  e: Encabezado,
  nombre: string,
  titulo: string,
  columnas: { titulo: string; promedio?: boolean }[],
  personas: Persona[],
  notas: (p: Persona) => (number | null)[],
): void {
  const hoja = libro.addWorksheet(nombre, {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  const total = FIJAS.length + columnas.length;
  cabecera(hoja, { ...e, periodo: `${e.periodo} · ${titulo}` }, Math.max(total, 4));
  const encabezados = filaEncabezados(hoja, [...FIJAS, ...columnas.map((c) => c.titulo)]);
  hoja.views = [{ state: 'frozen', xSplit: 1, ySplit: encabezados.number }];

  const promedios = new Set(columnas.flatMap((c, i) => (c.promedio ? [FIJAS.length + i + 1] : [])));
  for (const i of promedios) {
    const celda = encabezados.getCell(i);
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: RESALTE } };
    celda.font = { bold: true };
  }
  const nota = (v: number | null) => (v === null ? '—' : v);
  const formatear = (fila: ExcelJS.Row) => {
    fila.eachCell((celda, i) => {
      if (i <= FIJAS.length) return;
      if (typeof celda.value === 'number') celda.numFmt = FORMATO_NOTA;
      celda.alignment = { horizontal: 'center', vertical: 'top' };
      if (promedios.has(i)) {
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: RESALTE } };
        celda.font = { bold: true };
      }
    });
  };

  const filas = personas.map((p) => ({ p, valores: notas(p) }));
  for (const { p, valores } of filas) {
    formatear(filaDatos(hoja, [p.nombre, p.cedula, p.base, ...valores.map(nota)]));
  }
  if (filas.length === 0) {
    filaDatos(hoja, ['Sin personas matriculadas', ...Array<string>(total - 1).fill('')]);
  } else {
    const grupo = columnas.map((_, i) =>
      nota(promedioNotas(filas.map((f) => f.valores[i] ?? null))),
    );
    formatear(filaDatos(hoja, ['PROMEDIO DEL GRUPO', '', '', ...grupo], true));
  }

  hoja.getColumn(1).width = 38;
  hoja.getColumn(2).width = 13;
  hoja.getColumn(3).width = 16;
  for (let i = FIJAS.length + 1; i <= total; i++) hoja.getColumn(i).width = 16;
  pie(hoja, e);
}

export async function excelCalificaciones(
  d: CalificacionesCapacitaciones,
  e: Encabezado,
): Promise<Buffer> {
  const libro = nuevoLibro();
  d.capacitaciones.forEach((c, i) => {
    hojaDeNotas(
      libro,
      e,
      nombreHoja(i + 1, c.tema),
      `${c.tema} (${dia(c.fecha)})`,
      [...c.items.map((item) => ({ titulo: item.nombre })), { titulo: 'Promedio', promedio: true }],
      d.personas.filter((p) => p.notas[c.id]),
      (p) => {
        const n = p.notas[c.id]!;
        return [...c.items.map((item) => n.items[item.id] ?? null), n.promedio];
      },
    );
  });
  hojaDeNotas(
    libro,
    e,
    'Promedio general',
    'Promedio de cada capacitación y general',
    [
      ...d.capacitaciones.map((c) => ({ titulo: `${c.tema} (${dia(c.fecha)})` })),
      { titulo: 'Promedio general', promedio: true },
    ],
    d.personas,
    (p) => [...d.capacitaciones.map((c) => p.notas[c.id]?.promedio ?? null), promedioGeneral(p)],
  );
  if (d.sinEvaluaciones.length > 0) {
    const hoja = libro.getWorksheet('Promedio general')!;
    hoja
      .addRow([
        `Sin evaluaciones en Moodle: ${d.sinEvaluaciones.map((c) => `${c.tema} (${dia(c.fecha)})`).join(', ')}`,
      ])
      .getCell(1).font = { italic: true, size: 9 };
  }
  return aBuffer(libro);
}
