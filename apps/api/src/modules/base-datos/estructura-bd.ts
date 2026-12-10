import { BadRequestException, ConflictException, type HttpException } from '@nestjs/common';
import type { ColumnaEstructura, TipoColumna, ValorCelda } from '@smo/shared';

import { Prisma } from '../../generated/prisma/client.js';

// Piezas puras de la pestaña Base de datos: tipos de MariaDB → tipos del formulario, valores de
// las filas → JSON, y errores de MariaDB → respuestas HTTP con mensajes claros.

/** Fila de INFORMATION_SCHEMA.COLUMNS que se consulta. */
export interface ColumnaInformationSchema {
  tabla: string;
  nombre: string;
  tipoDato: string;
  tipoBd: string;
  nulable: string;
  porDefecto: string | null;
  extra: string;
  clave: string;
  maxLargo: bigint | number | null;
  comentario: string;
}

/** Identificador de MariaDB entre comillas invertidas (los nombres vienen de la lista blanca). */
export const id = (nombre: string) => `\`${nombre.replaceAll('`', '``')}\``;

function tipoDe(tipoDato: string, tipoBd: string): TipoColumna {
  switch (tipoDato) {
    case 'char':
    case 'varchar':
      return 'texto';
    case 'tinytext':
    case 'text':
    case 'mediumtext':
    case 'longtext':
      return 'texto_largo';
    case 'tinyint':
      return tipoBd.startsWith('tinyint(1)') ? 'booleano' : 'entero';
    case 'smallint':
    case 'mediumint':
    case 'int':
    case 'bigint':
      return 'entero';
    case 'decimal':
    case 'float':
    case 'double':
      return 'decimal';
    case 'date':
      return 'fecha';
    case 'datetime':
    case 'timestamp':
      return 'fecha_hora';
    case 'enum':
      return 'enum';
    default:
      return 'texto';
  }
}

/** `enum('a','b''c')` → ['a', "b'c"]. */
export function opcionesEnum(tipoBd: string): string[] {
  return [...tipoBd.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]!.replaceAll("''", "'"));
}

/** MariaDB informa `NULL` (texto) para "por defecto NULL" y `'activo'` con comillas. */
function porDefectoDe(valor: string | null): string | null {
  if (valor === null || valor === 'NULL') return null;
  return /^'.*'$/s.test(valor) ? valor.slice(1, -1).replaceAll("''", "'") : valor;
}

export function columnaDe(
  fila: ColumnaInformationSchema,
  referencia: ColumnaEstructura['referencia'],
): ColumnaEstructura {
  const tipo = tipoDe(fila.tipoDato, fila.tipoBd);
  const porDefecto = porDefectoDe(fila.porDefecto);
  const autoincremental = fila.extra.includes('auto_increment');
  // La base la llena sola: autoincremental, ON UPDATE, generada o con fecha de creación.
  const loLlenaLaBase =
    autoincremental ||
    /on update|generated/i.test(fila.extra) ||
    /^current_timestamp/i.test(porDefecto ?? '');
  return {
    nombre: fila.nombre,
    tipo,
    tipoBd: fila.tipoBd,
    obligatorio: fila.nulable === 'NO',
    clavePrimaria: fila.clave === 'PRI',
    autoincremental,
    editable: !loLlenaLaBase,
    sinSigno: fila.tipoBd.includes('unsigned'),
    opciones: tipo === 'enum' ? opcionesEnum(fila.tipoBd) : null,
    maxLargo:
      (tipo === 'texto' || tipo === 'texto_largo') && fila.maxLargo !== null
        ? Number(fila.maxLargo)
        : null,
    porDefecto,
    referencia,
    comentario: fila.comentario,
  };
}

/** Valor de una fila de MariaDB → JSON. DATETIME se muestra tal como está guardado. */
export function valorJson(valor: unknown, columna: ColumnaEstructura): ValorCelda {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    const iso = valor.toISOString();
    return columna.tipo === 'fecha' ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
  }
  if (columna.tipo === 'booleano') return Boolean(Number(valor));
  if (typeof valor === 'bigint') {
    return valor <= BigInt(Number.MAX_SAFE_INTEGER) && valor >= BigInt(Number.MIN_SAFE_INTEGER)
      ? Number(valor)
      : valor.toString();
  }
  if (typeof valor === 'number' || typeof valor === 'string' || typeof valor === 'boolean') {
    return valor;
  }
  if (valor instanceof Uint8Array) return Buffer.from(valor).toString('base64');
  return String(valor);
}

/** Valor validado → parámetro de la consulta (los booleanos van como 1/0). */
export const valorSql = (valor: unknown) =>
  typeof valor === 'boolean' ? (valor ? 1 : 0) : (valor ?? null);

/** Escapa los comodines de LIKE (MariaDB usa `\` como escape por defecto). */
export const patronLike = (texto: string) => `%${texto.replace(/[\\%_]/g, '\\$&')}%`;

interface CausaMariaDb {
  originalCode?: string;
  originalMessage?: string;
  constraint?: { index?: string; fields?: string[] };
  column?: string;
}

/**
 * Traduce los errores de MariaDB de una consulta directa (Prisma P2010) a respuestas claras.
 * `columnasDeIndice` da las columnas de un índice único para nombrarlas en el mensaje.
 */
export function errorDeBase(
  error: unknown,
  columnasDeIndice: (indice: string) => string[] | undefined,
): HttpException | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2010') {
    return null;
  }
  const causa = (error.meta?.driverAdapterError as { cause?: CausaMariaDb } | undefined)?.cause;
  const mensaje = causa?.originalMessage ?? '';
  switch (causa?.originalCode) {
    case '1062': {
      const indice = causa.constraint?.index ?? /for key '([^']+)'/.exec(mensaje)?.[1] ?? '';
      const columnas = columnasDeIndice(indice) ?? [indice];
      return new ConflictException(
        `Ya existe un registro con el mismo valor en: ${columnas.join(', ')}`,
      );
    }
    case '1451':
      return new ConflictException(
        'Hay registros que dependen de este; no se puede cambiar su clave.',
      );
    case '1452': {
      const tabla = /REFERENCES `([^`]+)`/.exec(mensaje)?.[1];
      const campos = causa.constraint?.fields?.join(', ') ?? 'la referencia';
      return new BadRequestException(
        `${campos}: no existe ese registro${tabla ? ` en la tabla ${tabla}` : ''}`,
      );
    }
    case '3819':
    case '4025': {
      const regla = /CONSTRAINT `([^`]+)`/.exec(mensaje)?.[1] ?? 'de la tabla';
      return new BadRequestException(`El registro no cumple la regla ${regla} de la base`);
    }
    case '1406':
      return new BadRequestException(`${causa.column ?? 'Un campo'}: el texto es demasiado largo`);
    case '1048':
      return new BadRequestException(
        `${/Column '([^']+)'/.exec(mensaje)?.[1] ?? 'Un campo'}: es obligatorio`,
      );
    case '1264':
    case '1265':
    case '1292':
    case '1366':
      return new BadRequestException(`Valor no válido: ${mensaje}`);
    default:
      return null;
  }
}
