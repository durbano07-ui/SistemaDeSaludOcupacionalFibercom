import {
  type ConsolidadoAnual,
  type Gestion,
  type InformeTrimestral,
  type Morbilidad,
  NOMBRES_INDICADOR_SST,
  NOMBRES_MES,
  type RegistroMensual,
  type Totales,
} from '@smo/shared';

import { PdfService } from '../../../common/pdf/pdf.service.js';
import { EMPRESA, type Encabezado, fechaCorta, SUBTITULO, textoPorcentaje } from './comun.js';

/** Escapa texto para insertarlo en HTML (los datos vienen de la base, nunca se confía en ellos). */
const h = (valor: unknown) =>
  String(valor ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

// Formato de los documentos FIBERCOM (receta, certificado, historia clínica): logo y fecha de
// emisión, título espaciado, subtítulo con línea roja, datos en un bloque con borde rojo, firma y
// pie con la empresa. La paginación y "Generado el … por …" van en el pie de Puppeteer.
const ROJO = '#c14130';
const ESTILOS = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0 2px; font: 10px/1.4 Arial, Helvetica, sans-serif; color: #1d1d1b; }
  .cabecera { position: relative; display: flex; flex-direction: column; align-items: center;
              padding-bottom: 10px; margin-bottom: 12px; border-bottom: 2px solid #1d1d1b; }
  .cabecera img { align-self: flex-start; height: 40px; }
  .emitido { position: absolute; top: 4px; right: 0; padding: 3px 10px; border-radius: 10px;
             background: #f4f4f4; color: #525252; font-size: 9px; }
  .cabecera h1 { margin: 6px 0 2px; font-size: 17px; letter-spacing: 0.2em; text-align: center; }
  .cabecera .sub { margin: 0; padding-bottom: 4px; border-bottom: 3px solid ${ROJO};
                   color: #525252; font-size: 10px; letter-spacing: 0.08em; }
  .datos { margin-bottom: 12px; padding: 8px 12px; border-left: 4px solid ${ROJO}; }
  .datos h3, h2.seccion { margin: 0 0 6px; font-size: 10px; letter-spacing: 0.06em; }
  .datos dl { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px 12px; margin: 0; }
  .datos dt { font-size: 9px; font-weight: bold; }
  .datos dd { margin: 0; }
  h2 { font-size: 11px; margin: 14px 0 6px; padding-bottom: 3px; border-bottom: 2px solid ${ROJO};
       letter-spacing: 0.04em; page-break-after: avoid; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; page-break-inside: auto; }
  tr { page-break-inside: avoid; }
  th { background: #1d1d1b; color: #fff; font-weight: bold; padding: 5px 4px; border: 1px solid #8d8d8d; }
  td { padding: 4px; border: 1px solid #8d8d8d; vertical-align: top; }
  td.n { text-align: right; white-space: nowrap; }
  tr.total td { font-weight: bold; background: #f4f4f4; }
  .tarjetas { display: flex; gap: 6px; margin-bottom: 10px; }
  .tarjeta { flex: 1; border: 1px solid #c6c6c6; border-top: 3px solid ${ROJO}; padding: 6px; }
  .tarjeta b { display: block; font-size: 16px; }
  .si { color: #198038; font-weight: bold; }
  .no { color: #da1e28; font-weight: bold; }
  .salto { page-break-before: always; }
  .vacio { color: #525252; font-style: italic; }
  .barra { display: flex; align-items: center; gap: 6px; }
  .barra span { display: block; height: 8px; background: ${ROJO}; }
  .columnas { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
  .firma { display: grid; grid-template-columns: 1fr 1fr; align-items: end; gap: 24px;
           margin-top: 36px; page-break-inside: avoid; }
  .firma .persona { display: flex; flex-direction: column; align-items: center; font-size: 9px; }
  .firma .linea { width: 80%; margin-bottom: 4px; border-top: 1px solid #1d1d1b; }
  .firma .digital { padding: 12px; border: 1px dashed #a8a8a8; color: #8d8d8d; font-size: 9px;
                    text-align: center; }
  footer { margin-top: 14px; padding-top: 6px; border-top: 1px solid #e0e0e0; color: #525252;
           font-size: 9px; page-break-inside: avoid; }
`;

function documento(e: Encabezado, cuerpo: string): string {
  const dato = (etiqueta: string, valor: string) =>
    `<div><dt>${h(etiqueta)}:</dt><dd>${h(valor)}</dd></div>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${h(e.titulo)}</title>
<style>${ESTILOS}</style></head><body>
<header class="cabecera"><img src="${PdfService.logo}" alt="FIBERCOM">
  <span class="emitido">Emitido: ${h(e.emitido)}</span>
  <h1>${h(e.titulo)}</h1><p class="sub">${h(SUBTITULO)}</p></header>
<section class="datos"><h3>DATOS DEL REPORTE</h3><dl>
  ${dato('Período', e.periodo)}${dato('Base', e.base)}${dato('Cargo', e.cargo)}${dato('Elaborado por', e.responsable)}
</dl></section>
${cuerpo}
<div class="firma"><div class="persona"><div class="linea"></div><span>${h(e.responsable)}</span>
  <span>Medicina Ocupacional</span></div>
  <div class="digital">Documento no firmado digitalmente</div></div>
<footer><b>${h(EMPRESA)}</b> | Documento generado electrónicamente · Uso interno de Seguridad y
  Salud Ocupacional</footer>
</body></html>`;
}

const tabla = (encabezados: string[], filas: string) =>
  `<table><thead><tr>${encabezados.map((t) => `<th>${h(t)}</th>`).join('')}</tr></thead><tbody>${filas}</tbody></table>`;

const celdaCumple = (cumple: 'si' | 'no' | null) =>
  cumple === 'si'
    ? '<td class="si">✔ Sí</td>'
    : cumple === 'no'
      ? '<td class="no">✖ No</td>'
      : '<td>—</td>';

// --------------------------------------------------------------- registro

const TARJETAS: [string, keyof Totales][] = [
  ['Total atenciones', 'total'],
  ['Enfermedad común', 'enfermedadComun'],
  ['Incidentes', 'incidentes'],
  ['Accidentes', 'accidentes'],
  ['Primera vez', 'primera'],
  ['Subsecuente', 'subsecuente'],
];

export function htmlRegistroMensual(datos: RegistroMensual, e: Encabezado): string {
  const cuerpo = datos.meses
    .map(({ mes, totales, filas }, i) => {
      const tarjetas = TARJETAS.map(
        ([t, campo]) => `<div class="tarjeta">${h(t)}<b>${totales[campo]}</b></div>`,
      ).join('');
      const filasHtml = filas.length
        ? filas
            .map(
              (
                f,
              ) => `<tr><td>${fechaCorta(f.fecha)}</td><td>${h(f.paciente)}</td><td>${h(f.tipoEvento)}</td>
<td>${h(f.cedula)}</td><td>${h(f.cargo)}</td><td>${h(f.cie10)}</td><td>${h(f.tipoAtencion)}</td>
<td>${h(f.medicamentos)}</td><td style="min-width:70px"></td><td>${h(f.observaciones)}</td></tr>`,
            )
            .join('')
        : '<tr><td colspan="10" class="vacio">Sin atenciones en el período</td></tr>';
      return `<section class="${i > 0 ? 'salto' : ''}"><h2>${h(NOMBRES_MES[mes - 1])} ${datos.anio}</h2>
<div class="tarjetas">${tarjetas}</div>
${tabla(
  [
    'Fecha de atención',
    'Nombre del paciente',
    'Tipo de evento',
    'Cédula',
    'Cargo/Puesto',
    'Código CIE-10',
    'Tipo de atención',
    'Medicamento usado/dosificación',
    'Firma/Conformidad',
    'Observaciones/indicaciones',
  ],
  filasHtml,
)}</section>`;
    })
    .join('');
  return documento(e, cuerpo);
}

// ------------------------------------------------------------- consolidado

const COLUMNAS: [string, keyof Totales][] = [
  ['Total atenciones', 'total'],
  ['Enfermedad común', 'enfermedadComun'],
  ['Enfermedad profesional', 'enfermedadProfesional'],
  ['Incidentes', 'incidentes'],
  ['Accidentes', 'accidentes'],
  ['Primera vez', 'primera'],
  ['Subsecuente', 'subsecuente'],
];

export function htmlConsolidadoAnual(datos: ConsolidadoAnual, e: Encabezado): string {
  const fila = (nombre: string, t: Totales, clase = '') =>
    `<tr class="${clase}"><td>${h(nombre)}</td>${COLUMNAS.map(([, c]) => `<td class="n">${t[c]}</td>`).join('')}</tr>`;
  const filas =
    datos.meses.map((m) => fila(NOMBRES_MES[m.mes - 1]!, m)).join('') +
    fila('TOTAL', datos.totales, 'total');
  return documento(e, tabla(['Mes', ...COLUMNAS.map(([t]) => t)], filas));
}

// -------------------------------------------------------------- trimestral

export function htmlInformeTrimestral(datos: InformeTrimestral, e: Encabezado): string {
  const cuerpo = datos.trimestres
    .map((t) => {
      const [m1, m2, m3] = t.meses.map((m) => NOMBRES_MES[m - 1]!);
      const filas = t.filas
        .map(
          (f) => `<tr class="${f.indicador === 'total_atenciones' ? 'total' : ''}">
<td>${h(NOMBRES_INDICADOR_SST[f.indicador])}</td>${f.valores.map((v) => `<td class="n">${v}</td>`).join('')}
<td class="n">${f.total}</td><td class="n">${textoPorcentaje(f.porcentaje)}</td>
<td>${h(f.meta ?? '—')}</td>${celdaCumple(f.cumple)}</tr>`,
        )
        .join('');
      return `<h2>Trimestre ${t.trimestre} (${h(m1)} – ${h(m3)} ${datos.anio})</h2>${tabla(
        ['Indicador', m1!, m2!, m3!, 'Total trimestre', '% del total', 'Meta SST', 'Cumple'],
        filas,
      )}`;
    })
    .join('');
  return documento(e, cuerpo);
}

// --------------------------------------------------------------- morbilidad

export function htmlMorbilidad(datos: Morbilidad, e: Encabezado): string {
  const filas = datos.filas.length
    ? datos.filas
        .map(
          (
            f,
            i,
          ) => `<tr><td class="n">${i + 1}</td><td>${h(f.codigo)}</td><td>${h(f.descripcion)}</td>
<td class="n">${f.casos}</td><td class="n">${textoPorcentaje(f.porcentaje)}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="5" class="vacio">Sin atenciones en el período</td></tr>';
  const total = `<tr class="total"><td></td><td></td><td>TOTAL ATENCIONES PRIMERAS</td><td class="n">${datos.totalPrimeras}</td><td></td></tr>`;
  return documento(
    e,
    tabla(['N°', 'Código CIE-10', 'Descripción', 'Total casos', '% del total'], filas + total),
  );
}

// ----------------------------------------------------------------- gestión

/** Estadísticas de gestión: cada gráfico de la pantalla como tabla con barra de proporción. */
export function htmlGestion(datos: Gestion, e: Encabezado): string {
  const porcentaje = (n: number) => (datos.total ? (n / datos.total) * 100 : null);
  const seccion = (
    titulo: string,
    encabezado: string,
    lista: { nombre: string; total: number }[],
  ) => {
    const maximo = Math.max(1, ...lista.map((x) => x.total));
    const filas = lista.length
      ? lista
          .map(
            (x) => `<tr><td>${h(x.nombre)}</td><td class="n">${x.total}</td>
<td class="n">${textoPorcentaje(porcentaje(x.total))}</td>
<td style="width:30%"><div class="barra"><span style="width:${(x.total / maximo) * 100}%"></span></div></td></tr>`,
          )
          .join('')
      : '<tr><td colspan="4" class="vacio">Sin atenciones en el período</td></tr>';
    return `<section><h2>${h(titulo)}</h2>${tabla([encabezado, 'Atenciones', '% del total', ''], filas)}</section>`;
  };
  const top = datos.topCie10.length
    ? datos.topCie10
        .map(
          (c, i) =>
            `<tr><td class="n">${i + 1}</td><td>${h(c.codigo)}</td><td>${h(c.descripcion)}</td><td class="n">${c.casos}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="vacio">Sin atenciones en el período</td></tr>';

  return documento(
    e,
    `<div class="tarjetas"><div class="tarjeta">Total de atenciones<b>${datos.total}</b></div></div>
<div class="columnas">${seccion('POR TIPO DE EVENTO', 'Tipo de evento', datos.porTipoEvento)}
${seccion('POR TIPO DE ATENCIÓN', 'Tipo de atención', datos.porTipoAtencion)}</div>
${seccion('ATENCIONES POR MES', 'Mes', datos.porMes)}
<section><h2>TOP 5 DIAGNÓSTICOS CIE-10 (ATENCIONES PRIMERAS)</h2>${tabla(['N°', 'Código', 'Descripción', 'Casos'], top)}</section>
${seccion('POR BASE', 'Base', datos.porBase)}
${seccion('POR CARGO', 'Cargo', datos.porCargo)}`,
  );
}
