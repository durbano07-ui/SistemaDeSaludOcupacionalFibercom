import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { Injectable } from '@nestjs/common';
import pdfmake from 'pdfmake';

import type { Content, TDocumentDefinitions } from './tipos.js';

// PDF en JavaScript puro con pdfmake: no necesita Chrome ni binarios nativos, así funciona en
// cualquier hosting (cPanel compartido incluido). La letra es Roboto, la que trae pdfmake: se
// instala con el paquete y cubre el español y los símbolos que se escriben en las metas (≤, ≥).

const CARPETA_ROBOTO = join(
  dirname(createRequire(import.meta.url).resolve('pdfmake')),
  '..',
  'fonts',
  'Roboto',
);
const ROBOTO = {
  normal: join(CARPETA_ROBOTO, 'Roboto-Regular.ttf'),
  bold: join(CARPETA_ROBOTO, 'Roboto-Medium.ttf'),
  italics: join(CARPETA_ROBOTO, 'Roboto-Italic.ttf'),
  bolditalics: join(CARPETA_ROBOTO, 'Roboto-MediumItalic.ttf'),
};
pdfmake.setFonts({ Roboto: ROBOTO });
// Sin descargas y, del disco, solo las fuentes: las imágenes van como data URI.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((ruta) => Object.values(ROBOTO).includes(ruta));

const LOGO = `data:image/png;base64,${readFileSync(
  new URL('../../../assets/logo-fibercom.png', import.meta.url),
).toString('base64')}`;

/** Milímetros a puntos PDF. */
export const mm = (valor: number) => (valor * 72) / 25.4;

/** Márgenes de la página: 12 mm arriba, 16 mm abajo (pie), 10 mm a los lados. */
const MARGENES: [number, number, number, number] = [mm(10), mm(12), mm(10), mm(16)];

/** Ancho útil de una página A4 con esos márgenes, en puntos. */
export const ANCHO_UTIL = {
  vertical: 595.28 - mm(20),
  horizontal: 841.89 - mm(20),
};

export interface OpcionesPdf {
  /** Título del documento (propiedades del PDF). */
  titulo: string;
  /** A4 horizontal (registro mensual, informe trimestral) o vertical. */
  horizontal?: boolean;
  /** Texto a la izquierda del pie: fecha de generación y usuario. */
  pie: string;
  /** Texto de marca de agua en diagonal (certificado). */
  marcaAgua?: string;
  /** Tamaño de letra base, en puntos. */
  tamano?: number;
  /**
   * Formatos con encabezado y pie propios en cada página (informe de capacitación): reemplazan el
   * pie común. Los márgenes deben dejarles espacio.
   */
  encabezadoPagina?: (pagina: number, total: number) => Content;
  piePagina?: (pagina: number, total: number) => Content;
  margenes?: [number, number, number, number];
}

/**
 * Genera los PDF del sistema (reportes, receta y certificado) a partir de la definición de
 * pdfmake que arma cada plantilla. Pie común: el texto indicado y "Página X de Y".
 */
@Injectable()
export class PdfService {
  /** Logo de FIBERCOM como data URI (1084 × 357 px), para las plantillas. */
  static readonly logo = LOGO;

  async generar(contenido: Content, opciones: OpcionesPdf): Promise<Buffer> {
    const definicion: TDocumentDefinitions = {
      pageSize: 'A4',
      pageOrientation: opciones.horizontal ? 'landscape' : 'portrait',
      pageMargins: opciones.margenes ?? MARGENES,
      info: { title: opciones.titulo, author: 'FIBERCOM ECUADOR', creator: 'SMO' },
      defaultStyle: {
        font: 'Roboto',
        fontSize: opciones.tamano ?? 9.5,
        lineHeight: 1.15,
        color: '#1d1d1b',
      },
      ...(opciones.marcaAgua && {
        watermark: { text: opciones.marcaAgua, color: '#1d1d1b', opacity: 0.04, bold: true },
      }),
      ...(opciones.encabezadoPagina && { header: opciones.encabezadoPagina }),
      footer:
        opciones.piePagina ??
        ((pagina: number, total: number) => ({
          columns: [
            { text: opciones.pie, width: '*' },
            { text: `Página ${pagina} de ${total}`, width: 'auto' },
          ],
          margin: [mm(10), mm(6), mm(10), 0],
          fontSize: 6,
          color: '#525252',
        })),
      content: contenido,
    };
    return pdfmake.createPdf(definicion).getBuffer();
  }

  /** Verificación para el panel del administrador: genera un PDF mínimo. */
  async verificar(): Promise<void> {
    const pdf = await this.generar('Verificación', { titulo: 'Verificación', pie: '' });
    if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('El PDF generado no es válido');
  }
}
