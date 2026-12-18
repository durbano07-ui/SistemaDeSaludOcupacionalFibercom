import { PdfService } from './pdf.service.js';
import type {
  Content,
  ContentCanvas,
  ContentImage,
  ContentTable,
  CustomTableLayout,
  TableCell,
} from './tipos.js';

// Piezas comunes del formato FIBERCOM (receta, certificado y reportes): logo y fecha de emisión,
// título espaciado con subtítulo y línea roja, bloque de datos con borde rojo, firma y pie.

export const COLOR = {
  negro: '#1d1d1b',
  rojo: '#c14130',
  error: '#da1e28',
  exito: '#198038',
  gris: '#525252',
  grisClaro: '#8d8d8d',
  borde: '#e0e0e0',
  fondo: '#f4f4f4',
};

/** Proporción del logo (1084 × 357 px). */
const PROPORCION_LOGO = 1084 / 357;

export const logo = (alto: number): ContentImage => ({
  image: PdfService.logo,
  width: alto * PROPORCION_LOGO,
  height: alto,
});

/** Línea horizontal del ancho indicado. */
export const linea = (
  ancho: number,
  grosor = 1,
  color = COLOR.negro,
  opciones: { discontinua?: boolean } = {},
): ContentCanvas => ({
  canvas: [
    {
      type: 'line',
      x1: 0,
      y1: 0,
      x2: ancho,
      y2: 0,
      lineWidth: grosor,
      lineColor: color,
      ...(opciones.discontinua && { dash: { length: 2, space: 2 } }),
    },
  ],
});

/** Línea centrada en el espacio disponible. */
export const lineaCentrada = (ancho: number, grosor = 1, color = COLOR.negro): Content => ({
  columns: [
    // Relleno de altura mínima: que la fila mida lo que la línea, no una línea de texto
    { width: '*', text: '', fontSize: 1, lineHeight: 1 },
    { width: 'auto', ...linea(ancho, grosor, color) },
    { width: '*', text: '', fontSize: 1, lineHeight: 1 },
  ],
});

/** Texto con fondo gris redondeado a la derecha de la cabecera ("26/11/2026", "Emitido: …"). */
const pastilla = (texto: string, tamano: number): Content => ({
  table: { body: [[{ text: texto, fontSize: tamano, color: COLOR.gris, margin: [4, 1, 4, 1] }]] },
  layout: {
    hLineWidth: () => 0,
    vLineWidth: () => 0,
    fillColor: () => COLOR.fondo,
  },
});

/**
 * Cabecera: logo a la izquierda, pastilla de fecha a la derecha, título centrado y espaciado,
 * subtítulo con línea roja debajo y una línea negra de todo el ancho.
 */
export function cabecera(opciones: {
  ancho: number;
  altoLogo: number;
  fecha: string;
  titulo: string;
  tamanoTitulo: number;
  subtitulo: string;
  tamanoSubtitulo: number;
}): Content {
  const { ancho, tamanoTitulo, tamanoSubtitulo } = opciones;
  return {
    stack: [
      {
        columns: [
          logo(opciones.altoLogo),
          { width: '*', text: '' },
          { width: 'auto', stack: [pastilla(opciones.fecha, tamanoSubtitulo * 0.92)] },
        ],
      },
      {
        text: opciones.titulo,
        alignment: 'center',
        bold: true,
        fontSize: tamanoTitulo,
        characterSpacing: tamanoTitulo * 0.2,
        margin: [0, 4, 0, 2],
      },
      {
        text: opciones.subtitulo,
        alignment: 'center',
        fontSize: tamanoSubtitulo,
        color: COLOR.gris,
        characterSpacing: tamanoSubtitulo * 0.08,
      },
      // Línea roja corta bajo el subtítulo, centrada
      { stack: [lineaCentrada(Math.min(ancho, 240), 2.25, COLOR.rojo)], margin: [0, 3, 0, 8] },
      linea(ancho, 1.5),
    ],
    margin: [0, 0, 0, 8],
  };
}

/** Tabla sin bordes (para maquetar en rejilla). */
export const SIN_BORDES: CustomTableLayout = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingLeft: () => 0,
  paddingRight: () => 8,
  paddingTop: () => 2,
  paddingBottom: () => 2,
};

/** Un dato "Etiqueta:" en negrita sobre su valor. */
export const dato = (etiqueta: string, valor: Content, tamano: number): Content => ({
  stack: [{ text: `${etiqueta}:`, bold: true, fontSize: tamano }, valor],
});

/** Rejilla de 4 columnas; cada celda puede ocupar 2 (`ancho`). */
export function rejilla(celdas: { contenido: Content; ancho?: boolean }[]): Content {
  const filas: TableCell[][] = [];
  let fila: TableCell[] = [];
  let usadas = 0;
  for (const { contenido, ancho } of celdas) {
    const span = ancho ? 2 : 1;
    if (usadas + span > 4) {
      while (usadas < 4) {
        fila.push({ text: '' });
        usadas++;
      }
      filas.push(fila);
      fila = [];
      usadas = 0;
    }
    fila.push(span === 2 ? { stack: [contenido], colSpan: 2 } : { stack: [contenido] });
    if (span === 2) fila.push({ text: '' });
    usadas += span;
  }
  if (fila.length) {
    while (usadas < 4) {
      fila.push({ text: '' });
      usadas++;
    }
    filas.push(fila);
  }
  return { table: { widths: ['*', '*', '*', '*'], body: filas }, layout: SIN_BORDES };
}

/** Bloque con borde rojo a la izquierda: título en mayúsculas y contenido. */
export function bloqueRojo(titulo: string, contenido: Content, tamanoTitulo: number): Content {
  return {
    table: {
      widths: ['*'],
      body: [
        [
          {
            stack: [
              {
                text: titulo,
                bold: true,
                fontSize: tamanoTitulo,
                characterSpacing: tamanoTitulo * 0.06,
                margin: [0, 0, 0, 6],
              },
              contenido,
            ],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: (i) => (i === 0 ? 3 : 0),
      vLineColor: () => COLOR.rojo,
      paddingLeft: () => 12,
      paddingRight: () => 8,
      paddingTop: () => 4,
      paddingBottom: () => 4,
    },
    margin: [0, 0, 0, 8],
  };
}

/** Recuadro con borde discontinuo: "Documento no firmado digitalmente". */
const firmaNoDigital = (tamano: number): Content => ({
  table: {
    widths: ['*'],
    body: [
      [
        {
          text: 'Documento no firmado digitalmente',
          alignment: 'center',
          color: COLOR.grisClaro,
          fontSize: tamano,
          margin: [0, 8, 0, 8],
        },
      ],
    ],
  },
  layout: {
    hLineWidth: () => 0.75,
    vLineWidth: () => 0.75,
    hLineColor: () => '#a8a8a8',
    vLineColor: () => '#a8a8a8',
    hLineStyle: () => ({ dash: { length: 3, space: 2 } }),
    vLineStyle: () => ({ dash: { length: 3, space: 2 } }),
  },
});

/** Firma: línea, nombre y cargo a la izquierda; recuadro "no firmado" a la derecha. */
export function firma(opciones: {
  ancho: number;
  lineas: string[];
  tamano: number;
  margenSuperior?: number;
}): Content {
  const columna = (opciones.ancho - 24) / 2;
  return {
    columns: [
      {
        width: '*',
        stack: [
          { stack: [lineaCentrada(columna * 0.8)], margin: [0, 0, 0, 4] },
          ...opciones.lineas.map((texto) => ({
            text: texto,
            alignment: 'center' as const,
            fontSize: opciones.tamano,
          })),
        ],
      },
      { width: '*', stack: [firmaNoDigital(opciones.tamano)] },
    ],
    columnGap: 24,
    margin: [0, opciones.margenSuperior ?? 15, 0, 0],
    unbreakable: true,
  };
}

/**
 * Firmas de la receta y el certificado, una por columna: imagen escaneada (o espacio para firmar
 * a mano), línea y textos. Las líneas quedan a la misma altura aunque las imágenes no lo sean.
 */
export function firmasMedico(
  columnas: { imagen: string | null; lineas: Content[] }[],
  tamano: number,
): Content {
  return {
    table: {
      widths: columnas.map(() => '*'),
      body: [
        columnas.map(({ imagen }): TableCell =>
          imagen
            ? { image: imagen, width: 125, alignment: 'center', verticalAlignment: 'bottom' }
            : { text: '', margin: [0, 60, 0, 0] },
        ),
        columnas.map(({ lineas }): TableCell => ({
          stack: [{ stack: [lineaCentrada(216)], margin: [0, 0, 0, 4] }, ...lineas],
          alignment: 'center',
          fontSize: tamano,
        })),
      ],
    },
    layout: { ...SIN_BORDES, paddingRight: () => 0, paddingTop: () => 0 },
    margin: [0, 12, 0, 0],
    unbreakable: true,
  };
}

/** Línea gris de todo el ancho seguida del contenido (pies de los documentos). */
export function conLineaSuperior(ancho: number, contenido: Content, margenSuperior = 10): Content {
  return {
    stack: [{ ...linea(ancho, 0.75, COLOR.borde), margin: [0, 0, 0, 6] }, contenido],
    margin: [0, margenSuperior, 0, 0],
    unbreakable: true,
  };
}

/** Recuadro con borde y fondo (advertencias, notas). */
export function recuadro(
  contenido: Content,
  opciones: { fondo?: string; borde?: string; padding?: number } = {},
): ContentTable {
  const borde = opciones.borde ?? COLOR.borde;
  const padding = opciones.padding ?? 6;
  return {
    table: { widths: ['*'], body: [[{ stack: [contenido] }]] },
    layout: {
      hLineWidth: () => 0.75,
      vLineWidth: () => 0.75,
      hLineColor: () => borde,
      vLineColor: () => borde,
      fillColor: () => opciones.fondo ?? null,
      paddingLeft: () => padding * 2,
      paddingRight: () => padding * 2,
      paddingTop: () => padding,
      paddingBottom: () => padding,
    },
  };
}

/** Todo el texto de un contenido pdfmake, en orden (para las pruebas). */
export function textoPlano(contenido: unknown): string {
  const partes: string[] = [];
  const recorrer = (nodo: unknown): void => {
    if (nodo === null || nodo === undefined) return;
    if (typeof nodo === 'string' || typeof nodo === 'number') {
      partes.push(String(nodo));
      return;
    }
    if (Array.isArray(nodo)) {
      nodo.forEach(recorrer);
      return;
    }
    if (typeof nodo === 'object') {
      const n = nodo as Record<string, unknown>;
      for (const clave of ['text', 'stack', 'columns', 'ul', 'ol']) recorrer(n[clave]);
      if (n.table) recorrer((n.table as { body: unknown }).body);
    }
  };
  recorrer(contenido);
  return partes.join(' ').replace(/\s+/g, ' ');
}
