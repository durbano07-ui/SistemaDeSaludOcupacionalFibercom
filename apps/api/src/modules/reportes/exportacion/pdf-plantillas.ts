import {
  type ConsolidadoAnual,
  type Gestion,
  type InformeTrimestral,
  type Morbilidad,
  NOMBRES_FILA_TRIMESTRAL,
  NOMBRES_MES,
  type RegistroMensual,
  type Totales,
} from '@smo/shared';

import {
  bloqueRojo,
  cabecera,
  COLOR,
  conLineaSuperior,
  dato,
  firma,
  firmasMedico,
  linea,
  rejilla,
} from '../../../common/pdf/bloques.js';
import { ANCHO_UTIL } from '../../../common/pdf/pdf.service.js';
import type {
  Content,
  ContentStack,
  ContentTable,
  ContentText,
  TableCell,
} from '../../../common/pdf/tipos.js';
import { EMPRESA, type Encabezado, fechaCorta, SUBTITULO, textoPorcentaje } from './comun.js';
import { graficosMorbilidad } from './graficos-morbilidad.js';

// Reportes en PDF (pdfmake) con el formato de los documentos FIBERCOM: logo y fecha de emisión,
// título espaciado, subtítulo con línea roja, datos en un bloque con borde rojo, firma y pie con
// la empresa. La paginación y "Generado el … por …" van en el pie de PdfService.

/** Letra base de los reportes, en puntos (10 px). */
export const TAMANO_REPORTE = 7.5;

/** Firma a la izquierda y sello a la derecha; sin imágenes, línea y «no firmado digitalmente». */
function firmaReporte(e: Encabezado, ancho: number): Content {
  const { firma: imagenFirma, sello } = e.firmas;
  const lineas = [e.responsable, 'Medicina Ocupacional'];
  if (!imagenFirma && !sello) return firma({ ancho, tamano: 6.75, lineas, margenSuperior: 27 });
  return firmasMedico(
    [
      { imagen: imagenFirma, lineas },
      {
        imagen: sello,
        lineas: [{ text: e.responsable.toUpperCase(), bold: true }, e.identificacion],
      },
    ],
    6.75,
  );
}

/** Contenido del reporte con la cabecera, los datos del reporte, la firma y el pie. */
export function documento(e: Encabezado, horizontal: boolean, cuerpo: Content[]): Content {
  const ancho = horizontal ? ANCHO_UTIL.horizontal : ANCHO_UTIL.vertical;
  return [
    cabecera({
      ancho,
      altoLogo: 30,
      fecha: `Emitido: ${e.emitido}`,
      titulo: e.titulo,
      tamanoTitulo: 12.75,
      subtitulo: SUBTITULO,
      tamanoSubtitulo: TAMANO_REPORTE,
    }),
    bloqueRojo(
      'DATOS DEL REPORTE',
      rejilla([
        { contenido: dato('Período', e.periodo, 6.75) },
        { contenido: dato('Base', e.base, 6.75) },
        { contenido: dato('Cargo', e.cargo, 6.75) },
        { contenido: dato('Elaborado por', e.responsable, 6.75) },
      ]),
      TAMANO_REPORTE,
    ),
    ...cuerpo,
    firmaReporte(e, ancho),
    conLineaSuperior(ancho, {
      text: [
        { text: EMPRESA, bold: true },
        ' | Documento generado electrónicamente · Uso interno de Seguridad y Salud Ocupacional',
      ],
      fontSize: 6.75,
      color: COLOR.gris,
    }),
  ];
}

/** Título de sección con línea roja debajo. */
export const seccion = (titulo: string, ancho: number, saltoAntes = false): Content => ({
  stack: [
    { text: titulo, bold: true, fontSize: 8.25, characterSpacing: 0.3, margin: [0, 0, 0, 2] },
    linea(ancho, 1.5, COLOR.rojo),
  ],
  margin: [0, 10, 0, 5],
  ...(saltoAntes && { pageBreak: 'before' as const }),
});

export type Celda = TableCell;

/** Celda numérica alineada a la derecha. */
export const n = (valor: string | number): ContentText => ({
  text: String(valor),
  alignment: 'right',
});
export const vacio = (columnas: number, texto = 'Sin atenciones en el período'): Celda[] => [
  {
    text: texto,
    italics: true,
    color: COLOR.gris,
    colSpan: columnas,
  },
  ...Array.from({ length: columnas - 1 }, () => ({ text: '' })),
];
/** Fila de totales: negrita y fondo gris. */
export const total = (celdas: (string | ContentText)[]): Celda[] =>
  celdas.map((c) => ({
    ...(typeof c === 'string' ? { text: c } : c),
    bold: true,
    fillColor: COLOR.fondo,
  }));

/** Tabla con encabezado negro que se repite en cada página. */
export function tabla(
  encabezados: string[],
  filas: Celda[][],
  widths: ContentTable['table']['widths'] = encabezados.map(() => '*'),
): Content {
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths,
      body: [
        encabezados.map((t) => ({
          text: t,
          bold: true,
          color: '#fff',
          fillColor: COLOR.negro,
        })),
        ...filas,
      ],
    },
    layout: {
      hLineWidth: () => 0.75,
      vLineWidth: () => 0.75,
      hLineColor: () => COLOR.grisClaro,
      vLineColor: () => COLOR.grisClaro,
      paddingLeft: () => 3,
      paddingRight: () => 3,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
    margin: [0, 0, 0, 6],
  };
}

const celdaCumple = (cumple: 'si' | 'no' | null): ContentText =>
  cumple === 'si'
    ? { text: 'Sí', bold: true, color: COLOR.exito }
    : cumple === 'no'
      ? { text: 'No', bold: true, color: COLOR.error }
      : { text: '—' };

/** Tarjetas de totales en fila: borde gris, línea roja arriba, número grande. */
export function tarjetas(lista: [string, string | number][]): Content {
  return {
    columns: lista.map(([titulo, valor]) => ({
      width: '*',
      table: {
        widths: ['*'],
        body: [[{ stack: [titulo, { text: String(valor), bold: true, fontSize: 12 }] }]],
      },
      layout: {
        hLineWidth: (i: number) => (i === 0 ? 2.25 : 0.75),
        vLineWidth: () => 0.75,
        hLineColor: (i: number) => (i === 0 ? COLOR.rojo : '#c6c6c6'),
        vLineColor: () => '#c6c6c6',
        paddingLeft: () => 5,
        paddingRight: () => 5,
        paddingTop: () => 5,
        paddingBottom: () => 5,
      },
    })),
    columnGap: 5,
    margin: [0, 0, 0, 8],
  };
}

// --------------------------------------------------------------- registro

const TARJETAS: [string, keyof Totales][] = [
  ['Total atenciones', 'total'],
  ['Enfermedad común', 'enfermedadComun'],
  ['Incidentes', 'incidentes'],
  ['Accidentes', 'accidentes'],
  ['Primera vez', 'primera'],
  ['Subsecuente', 'subsecuente'],
];

export function pdfRegistroMensual(datos: RegistroMensual, e: Encabezado): Content {
  const ancho = ANCHO_UTIL.horizontal;
  const cuerpo = datos.meses.flatMap(({ mes, totales, filas }, i): Content[] => [
    seccion(`${NOMBRES_MES[mes - 1]} ${datos.anio}`, ancho, i > 0),
    tarjetas(TARJETAS.map(([t, campo]) => [t, totales[campo]])),
    tabla(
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
      filas.length
        ? filas.map((f) => [
            fechaCorta(f.fecha),
            f.paciente,
            f.tipoEvento,
            f.cedula,
            f.cargo,
            f.cie10,
            f.tipoAtencion,
            f.medicamentos,
            '',
            f.observaciones,
          ])
        : [vacio(10)],
      [44, '*', 50, 42, '*', 36, 46, '*', 52, '*'],
    ),
  ]);
  return documento(e, true, cuerpo);
}

// ------------------------------------------------------------- consolidado

const COLUMNAS: [string, keyof Totales][] = [
  ['Total atenciones', 'total'],
  ['Enfermedad común', 'enfermedadComun'],
  ['Enfermedad profesional', 'enfermedadProfesional'],
  ['Incidentes', 'incidentes'],
  ['Accidentes', 'accidentes'],
  ['Grupos prioritarios', 'gruposPrioritarios'],
  ['Grupos vulnerables', 'gruposVulnerables'],
  ['Primera vez', 'primera'],
  ['Subsecuente', 'subsecuente'],
];

export function pdfConsolidadoAnual(datos: ConsolidadoAnual, e: Encabezado): Content {
  const fila = (nombre: string, t: Totales): (string | ContentText)[] => [
    nombre,
    ...COLUMNAS.map(([, c]) => n(t[c])),
  ];
  return documento(e, false, [
    tabla(
      ['Mes', ...COLUMNAS.map(([t]) => t)],
      [
        ...datos.meses.map((m) => fila(NOMBRES_MES[m.mes - 1]!, m)),
        total(fila('TOTAL', datos.totales)),
      ],
    ),
  ]);
}

// -------------------------------------------------------------- trimestral

export function pdfInformeTrimestral(datos: InformeTrimestral, e: Encabezado): Content {
  const ancho = ANCHO_UTIL.horizontal;
  const cuerpo = datos.trimestres.flatMap((t): Content[] => {
    const [m1, m2, m3] = t.meses.map((m) => NOMBRES_MES[m - 1]!);
    const filas = t.filas.map((f): Celda[] => {
      const celdas: (string | ContentText)[] = [
        NOMBRES_FILA_TRIMESTRAL[f.indicador],
        ...f.valores.map(n),
        n(f.total),
        n(textoPorcentaje(f.porcentaje)),
        f.meta ?? '—',
        celdaCumple(f.cumple),
      ];
      return f.indicador === 'total_atenciones' ? total(celdas) : celdas;
    });
    // Cada trimestre entero en una hoja, sin partir la tabla
    return [
      {
        unbreakable: true,
        stack: [
          seccion(`Trimestre ${t.trimestre} (${m1} – ${m3} ${datos.anio})`, ancho),
          tabla(
            ['Indicador', m1!, m2!, m3!, 'Total trimestre', '% del total', 'Meta SST', 'Cumple'],
            filas,
            ['*', 55, 55, 55, 60, 60, '*', 40],
          ),
        ],
      },
    ];
  });
  return documento(e, true, cuerpo);
}

// --------------------------------------------------------------- morbilidad

export function pdfMorbilidad(datos: Morbilidad, e: Encabezado): Content {
  const anchoBarra = 110;
  /** Barra del % sobre el total (100 % = ancho completo), como en la pantalla. */
  const barra = (porcentaje: number | null): Celda => ({
    canvas: [
      { type: 'rect', x: 0, y: 1, w: anchoBarra, h: 6, color: COLOR.borde },
      {
        type: 'rect',
        x: 0,
        y: 1,
        w: Math.max(0.5, (anchoBarra * (porcentaje ?? 0)) / 100),
        h: 6,
        color: COLOR.rojo,
      },
    ],
  });
  const filas: Celda[][] = datos.filas.length
    ? datos.filas.map((f, i) => [
        n(i + 1),
        f.codigo,
        f.descripcion,
        n(f.casos),
        n(textoPorcentaje(f.porcentaje)),
        barra(f.porcentaje),
      ])
    : [vacio(6)];
  return documento(e, false, [
    ...graficosMorbilidad(datos, ANCHO_UTIL.vertical),
    tabla(
      ['N°', 'Código CIE-10', 'Descripción', 'Total casos', '% del total', ''],
      [...filas, total(['', '', 'TOTAL ATENCIONES PRIMERAS', n(datos.totalPrimeras), '', ''])],
      [20, 55, '*', 50, 50, anchoBarra],
    ),
  ]);
}

// ----------------------------------------------------------------- gestión

/** Estadísticas de gestión: cada gráfico de la pantalla como tabla con barra de proporción. */
export function pdfGestion(datos: Gestion, e: Encabezado): Content {
  const ancho = ANCHO_UTIL.vertical;
  const mitad = (ancho - 16) / 2;
  const porcentaje = (valor: number) => (datos.total ? (valor / datos.total) * 100 : null);

  /** Sección con tabla; `anchoTotal` es el ancho disponible (la barra ocupa una columna). */
  const conBarras = (
    titulo: string,
    encabezado: string,
    lista: { nombre: string; total: number }[],
    anchoTotal: number,
  ): ContentStack => {
    const anchoBarra = Math.round(anchoTotal * 0.3);
    const maximo = Math.max(1, ...lista.map((x) => x.total));
    const barra = (valor: number): Celda => ({
      canvas: [
        {
          type: 'rect',
          x: 0,
          y: 1,
          w: Math.max(0.5, ((anchoBarra - 8) * valor) / maximo),
          h: 6,
          color: COLOR.rojo,
        },
      ],
    });
    return {
      stack: [
        seccion(titulo, anchoTotal),
        tabla(
          [encabezado, 'Atenciones', '% del total', ''],
          lista.length
            ? lista.map((x) => [
                x.nombre,
                n(x.total),
                n(textoPorcentaje(porcentaje(x.total))),
                barra(x.total),
              ])
            : [vacio(4)],
          ['*', 42, 42, anchoBarra],
        ),
      ],
    };
  };

  const top: Celda[][] = datos.topCie10.length
    ? datos.topCie10.map((c, i) => [n(i + 1), c.codigo, c.descripcion, n(c.casos)])
    : [vacio(4)];

  return documento(e, false, [
    tarjetas([['Total de atenciones', datos.total]]),
    {
      columns: [
        {
          width: '*',
          ...conBarras('POR TIPO DE EVENTO', 'Tipo de evento', datos.porTipoEvento, mitad),
        },
        {
          width: '*',
          ...conBarras('POR TIPO DE ATENCIÓN', 'Tipo de atención', datos.porTipoAtencion, mitad),
        },
      ],
      columnGap: 16,
    },
    conBarras('ATENCIONES POR MES', 'Mes', datos.porMes, ancho),
    seccion('TOP 5 DIAGNÓSTICOS CIE-10 (ATENCIONES PRIMERAS)', ancho),
    tabla(['N°', 'Código', 'Descripción', 'Casos'], top, [20, 50, '*', 40]),
    conBarras('POR BASE', 'Base', datos.porBase, ancho),
    conBarras('POR CARGO', 'Cargo', datos.porCargo, ancho),
  ]);
}
