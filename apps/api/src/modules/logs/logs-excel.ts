import { type FiltrosAuditoria, NOMBRES_ACCION, type RegistroAuditoria } from '@smo/shared';
import ExcelJS from 'exceljs';

import { fechaEcuador } from '../../common/hora-ecuador.js';
import { fechaHora, SUBTITULO } from '../reportes/exportacion/comun.js';

const NEGRO = 'FF1D1D1B';
const BORDE: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF8D8D8D' } },
  left: { style: 'thin', color: { argb: 'FF8D8D8D' } },
  bottom: { style: 'thin', color: { argb: 'FF8D8D8D' } },
  right: { style: 'thin', color: { argb: 'FF8D8D8D' } },
};

const COLUMNAS: [titulo: string, ancho: number][] = [
  ['Fecha y hora', 17],
  ['Usuario', 30],
  ['Acción', 22],
  ['Módulo', 16],
  ['Registro', 18],
  ['Paciente', 32],
  ['Descripción', 60],
  ['IP', 16],
];

const dos = (n: number) => String(n).padStart(2, '0');
const diaCorto = (dia: string) => dia.split('-').reverse().join('/');

export interface DatosExcelAuditoria {
  registros: RegistroAuditoria[];
  /** Total que coincide con los filtros (puede ser mayor que los exportados). */
  total: number;
  filtros: FiltrosAuditoria;
  /** Nombre del usuario filtrado, si lo hay. */
  usuarioFiltrado?: string;
  responsable: string;
}

/** Los filtros en una línea legible. */
function textoFiltros(d: DatosExcelAuditoria): string {
  const { desde, hasta, accion, modulo, q } = d.filtros;
  const partes = [
    desde || hasta
      ? `Período: ${desde ? diaCorto(desde) : 'el inicio'} a ${hasta ? diaCorto(hasta) : 'hoy'}`
      : 'Período: todo',
    `Usuario: ${d.usuarioFiltrado ?? 'Todos'}`,
    `Acción: ${accion?.length ? accion.map((a) => NOMBRES_ACCION[a]).join(', ') : 'Todas'}`,
    `Módulo: ${modulo ?? 'Todos'}`,
    ...(q ? [`Texto: «${q}»`] : []),
  ];
  return partes.join(' · ');
}

/** Excel de la auditoría filtrada: una fila por registro, del más reciente al más antiguo. */
export async function excelAuditoria(
  d: DatosExcelAuditoria,
): Promise<{ contenido: Buffer; nombre: string; tipoContenido: string }> {
  const ahora = new Date();
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Sistema de Medicina Ocupacional — FIBERCOM';
  libro.created = ahora;
  const hoja = libro.addWorksheet('Auditoría', {
    views: [{ state: 'frozen', ySplit: 5 }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const exportados =
    d.registros.length < d.total
      ? `${d.registros.length} más recientes de ${d.total} registros`
      : `${d.total} registros`;
  const lineas: [string, Partial<ExcelJS.Font>][] = [
    ['REGISTRO DE AUDITORÍA', { bold: true, size: 14 }],
    [SUBTITULO, { bold: true, size: 11 }],
    [`${textoFiltros(d)} · ${exportados}`, { size: 10, color: { argb: 'FF525252' } }],
  ];
  lineas.forEach(([texto, fuente], i) => {
    const celda = hoja.getRow(i + 1).getCell(1);
    celda.value = texto;
    celda.font = fuente;
    hoja.mergeCells(i + 1, 1, i + 1, COLUMNAS.length);
  });
  hoja.addRow([]);

  const encabezados = hoja.addRow(COLUMNAS.map(([titulo]) => titulo));
  encabezados.height = 24;
  encabezados.eachCell((celda) => {
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NEGRO } };
    celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    celda.border = BORDE;
  });
  hoja.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: COLUMNAS.length } };
  COLUMNAS.forEach(([, ancho], i) => {
    hoja.getColumn(i + 1).width = ancho;
  });

  if (d.registros.length === 0) {
    hoja.addRow(['Ningún registro coincide con los filtros']);
  }
  for (const r of d.registros) {
    const usuario = r.usuario
      ? `${r.usuario.nombre}${r.usuario.nombreUsuario ? ` (${r.usuario.nombreUsuario})` : ''}`
      : `Intentó como «${r.usuarioIntentado ?? '—'}»`;
    const fila = hoja.addRow([
      fechaHora(new Date(r.fecha)),
      usuario,
      NOMBRES_ACCION[r.accion],
      r.modulo,
      r.entidad ? `${r.entidad}${r.idEntidad ? ` #${r.idEntidad}` : ''}` : '',
      r.paciente ? `${r.paciente.nombre} · ${r.paciente.cedula}` : '',
      r.descripcion ?? '',
      r.ip ?? '',
    ]);
    fila.eachCell({ includeEmpty: true }, (celda) => {
      celda.border = BORDE;
      celda.alignment = { vertical: 'top', wrapText: true };
    });
  }

  hoja.addRow([]);
  hoja.addRow([`Generado el ${fechaHora(ahora)} por ${d.responsable}`]).getCell(1).font = {
    italic: true,
    size: 9,
    color: { argb: 'FF525252' },
  };

  const { anio, mes, dia } = fechaEcuador(ahora);
  return {
    contenido: Buffer.from(await libro.xlsx.writeBuffer()),
    nombre: `auditoria-${anio}-${dos(mes)}-${dos(dia)}.xlsx`,
    tipoContenido: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
