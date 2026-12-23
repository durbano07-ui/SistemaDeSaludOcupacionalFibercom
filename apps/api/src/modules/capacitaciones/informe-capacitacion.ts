import { type AsistenteCapacitacion, asistio, NOMBRES_ASISTENCIA, NOMBRES_MES } from '@smo/shared';

import type { FirmaMedico } from '../../common/firmas.js';
import { COLOR, logo, SIN_BORDES } from '../../common/pdf/bloques.js';
import { mm } from '../../common/pdf/pdf.service.js';
import type { Content, TableCell } from '../../common/pdf/tipos.js';

// Informe de capacitación con el formato del registro de Gestión SST (código 002): encabezado con
// los datos del documento y «Control de cambios» en cada página; datos de la capacitación, temas
// tratados y firma de quien lo elabora; después, la asistencia (si se tomó) y el anexo fotográfico.

/** Datos del documento controlado. Se cambian aquí cuando se emita una nueva versión. */
export const DOCUMENTO_INFORME = {
  titulo: 'INFORME DE CAPACITACIÓN',
  tipo: 'Registro',
  proceso: 'GESTIÓN SST',
  codigo: '002',
  version: '1',
  vigencia: '01-Enero-2026',
  empresa: 'FIBERCOM ECUADOR',
  cambios: [
    { version: '1', fecha: '01/01/2026', descripcion: 'Versión Inicial', aprobacion: '01/01/2026' },
  ],
} as const;

const TAMANO = 10;
const LATERAL = mm(20);
/** Arriba, el encabezado; abajo, el control de cambios. */
export const MARGENES_INFORME: [number, number, number, number] = [
  LATERAL,
  mm(40),
  LATERAL,
  mm(40),
];
export const ANCHO_INFORME = 595.28 - 2 * LATERAL;

export interface DatosInforme {
  tema: string;
  /** 'YYYY-MM-DD' */
  fecha: string;
  /** 'HH:MM' */
  hora: string;
  duracionMinutos: number;
  detalle: string | null;
  /** Personal matriculado, en orden, con su asistencia. */
  asistentes: AsistenteCapacitacion[];
  /** Títulos de los subtemas, en orden. */
  subtemas: string[];
  elaboradoPor: { nombre: string; cedula: string; firmas: FirmaMedico } | null;
  /** Fotos como data URI (image/jpeg o image/png). */
  fotos: string[];
}

/** '2026-02-27' → '27 FEBRERO 2026' */
export function fechaInforme(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return `${dia} ${NOMBRES_MES[mes! - 1]!.toUpperCase()} ${anio}`;
}

/** 120 → '2 HORAS'; 90 → '1 HORA 30 MINUTOS'; 45 → '45 MINUTOS' */
export function duracionInforme(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  const partes = [
    horas > 0 && `${horas} ${horas === 1 ? 'HORA' : 'HORAS'}`,
    resto > 0 && `${resto} ${resto === 1 ? 'MINUTO' : 'MINUTOS'}`,
  ].filter(Boolean);
  return partes.join(' ');
}

/** '1726064502' → '172606450-2' */
export const cedulaConGuion = (cedula: string) =>
  /^\d{10}$/.test(cedula) ? `${cedula.slice(0, 9)}-${cedula.slice(9)}` : cedula;

const BORDE = { hLineColor: () => COLOR.negro, vLineColor: () => COLOR.negro };

export function encabezadoInforme(pagina: number, total: number): Content {
  const celda = (texto: string, valor: string): TableCell => ({
    text: [{ text: `${texto}: `, bold: true }, valor],
    fontSize: 7,
    margin: [2, 3, 2, 3],
  });
  const d = DOCUMENTO_INFORME;
  return {
    table: {
      widths: [125, '*', 105, 100],
      body: [
        [
          {
            ...logo(32),
            rowSpan: 3,
            alignment: 'center',
            verticalAlignment: 'middle',
            margin: [0, 4, 0, 4],
          },
          {
            text: 'INFORME DE\nCAPACITACIÓN',
            rowSpan: 3,
            bold: true,
            fontSize: 12,
            alignment: 'center',
            verticalAlignment: 'middle',
          },
          celda('TIPO', d.tipo),
          celda('VERSIÓN', d.version),
        ],
        [{}, {}, celda('PROCESO', d.proceso), celda('VIGENCIA', d.vigencia)],
        [{}, {}, celda('CÓDIGO', d.codigo), celda('PÁGINA', `${pagina} de ${total}`)],
      ],
    },
    layout: BORDE,
    margin: [LATERAL, mm(12), LATERAL, 0],
  };
}

export function pieInforme(): Content {
  const cabeza = (texto: string): TableCell => ({ text: texto, bold: true, alignment: 'center' });
  const filas: TableCell[][] = DOCUMENTO_INFORME.cambios.map((c) => [
    { text: c.version, alignment: 'center' },
    { text: c.fecha, alignment: 'center' },
    { text: c.descripcion, alignment: 'center' },
    { text: c.aprobacion, alignment: 'center' },
  ]);
  // Filas vacías para registrar a mano las siguientes versiones, como en el formato impreso
  while (filas.length < 4) filas.push(['', '', '', '']);
  return {
    table: {
      widths: [45, 70, '*', 95],
      body: [
        [{ text: 'CONTROL DE CAMBIOS', bold: true, alignment: 'center', colSpan: 4 }, {}, {}, {}],
        [
          cabeza('Versión'),
          cabeza('Fecha'),
          cabeza('Descripción de la modificación'),
          cabeza('Fecha de Aprobación'),
        ],
        ...filas,
      ],
    },
    layout: { ...BORDE, fillColor: (fila: number) => (fila < 2 ? COLOR.fondo : null) },
    fontSize: 7,
    margin: [LATERAL, mm(4), LATERAL, 0],
  };
}

/** Firma de quien elabora: imagen de la firma y del sello (si los tiene), nombre y cédula. */
function elaboradoPor(datos: DatosInforme['elaboradoPor']): Content {
  if (!datos) return { text: '' };
  const imagenes = [datos.firmas.firma, datos.firmas.sello].filter((i): i is string => !!i);
  return {
    stack: [
      { text: 'Elaborado por:', bold: true },
      imagenes.length > 0
        ? {
            columns: [
              { width: '*', text: '' },
              ...imagenes.map((imagen) => ({ width: 'auto', image: imagen, fit: [120, 70] })),
              { width: '*', text: '' },
            ],
            columnGap: 12,
            margin: [0, 4, 0, 4],
          }
        : { text: '', margin: [0, 45, 0, 0] },
      { text: datos.nombre, bold: true },
      cedulaConGuion(datos.cedula),
    ],
    alignment: 'center',
    margin: [0, 40, 0, 0],
    unbreakable: true,
  } as Content;
}

/** '31 PARTICIPANTES DE 35 MATRICULADOS'; sin la asistencia tomada, los matriculados. */
export function participantesInforme(asistentes: AsistenteCapacitacion[]): string {
  const texto = (n: number) => `${n} ${n === 1 ? 'PARTICIPANTE' : 'PARTICIPANTES'}`;
  const total = asistentes.length;
  if (!asistentes.some((a) => a.asistencia)) return texto(total);
  const asistieron = asistentes.filter((a) => asistio(a.asistencia)).length;
  return asistieron === total ? texto(total) : `${texto(asistieron)} DE ${total} MATRICULADOS`;
}

function registroAsistencia(asistentes: AsistenteCapacitacion[]): Content[] {
  const cabeza = (texto: string): TableCell => ({ text: texto, bold: true, alignment: 'center' });
  const conObservacion = asistentes.some((a) => a.observacion);
  return [
    {
      text: 'Registro de asistencia',
      bold: true,
      alignment: 'center',
      pageBreak: 'before',
      margin: [0, 0, 0, 12],
    },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [18, '*', 58, 110, 75, ...(conObservacion ? [85] : [])],
        body: [
          [
            'N°',
            'Apellidos y nombres',
            'Cédula',
            'Cargo',
            'Asistencia',
            ...(conObservacion ? ['Observación'] : []),
          ].map(cabeza),
          ...asistentes.map((a, i): TableCell[] => [
            { text: String(i + 1), alignment: 'center' },
            `${a.apellidos} ${a.nombres}`,
            a.cedula,
            a.cargo,
            a.asistencia ? NOMBRES_ASISTENCIA[a.asistencia] : '—',
            ...(conObservacion ? [a.observacion ?? ''] : []),
          ]),
        ],
      },
      layout: { ...BORDE, fillColor: (fila: number) => (fila === 0 ? COLOR.fondo : null) },
      fontSize: 8,
    },
  ];
}

export function contenidoInforme(d: DatosInforme): Content {
  const fila = (etiqueta: string, valor: string): TableCell[] => [
    { text: `${etiqueta}:`, bold: true },
    { text: valor },
  ];
  const datos: Content = {
    table: {
      widths: [170, '*'],
      body: [
        fila('EMPRESA', DOCUMENTO_INFORME.empresa),
        fila('TEMA', d.tema.toUpperCase()),
        fila('FECHA', fechaInforme(d.fecha)),
        fila('HORA DE INICIO', d.hora),
        fila('DURACIÓN DE CAPACITACIÓN', duracionInforme(d.duracionMinutos)),
        fila('DETALLE', d.detalle ?? '—'),
        fila('N° DE PARTICIPANTES', participantesInforme(d.asistentes)),
      ],
    },
    layout: { ...SIN_BORDES, paddingBottom: () => 10 },
    margin: [16, 8, 0, 6],
  };

  const contenido: Content[] = [
    datos,
    { text: 'Temas tratados:', bold: true, margin: [0, 4, 0, 4] },
    { ul: d.subtemas, margin: [16, 0, 0, 0] },
    elaboradoPor(d.elaboradoPor),
  ];

  if (d.asistentes.some((a) => a.asistencia)) contenido.push(...registroAsistencia(d.asistentes));

  if (d.fotos.length > 0) {
    contenido.push(
      {
        text: 'Anexo fotográfico',
        bold: true,
        alignment: 'center',
        pageBreak: 'before',
        margin: [0, 0, 0, 12],
      },
      // Dos fotos por página
      ...d.fotos.map((foto): Content => ({
        image: foto,
        fit: [ANCHO_INFORME - 40, 255],
        alignment: 'center',
        margin: [0, 0, 0, 14],
      })),
    );
  }
  return { stack: contenido, fontSize: TAMANO };
}
