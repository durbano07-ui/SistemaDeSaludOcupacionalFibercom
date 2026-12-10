import { describe, expect, it } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';
import {
  columnaDe,
  type ColumnaInformationSchema,
  errorDeBase,
  opcionesEnum,
  patronLike,
  valorJson,
} from './estructura-bd.js';

const fila = (f: Partial<ColumnaInformationSchema>): ColumnaInformationSchema => ({
  tabla: 't',
  nombre: 'c',
  tipoDato: 'varchar',
  tipoBd: 'varchar(80)',
  nulable: 'NO',
  porDefecto: null,
  extra: '',
  clave: '',
  maxLargo: 80n,
  comentario: '',
  ...f,
});

const errorMariaDb = (cause: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('Raw query failed', {
    code: 'P2010',
    clientVersion: 'x',
    meta: { driverAdapterError: { cause } },
  });

describe('estructura-bd', () => {
  it('traduce los tipos de MariaDB', () => {
    expect(opcionesEnum("enum('a','b''c')")).toEqual(['a', "b'c"]);
    expect(
      columnaDe(fila({ tipoDato: 'tinyint', tipoBd: 'tinyint(1)', maxLargo: null }), null).tipo,
    ).toBe('booleano');
    expect(
      columnaDe(fila({ tipoDato: 'enum', tipoBd: "enum('x','y')", porDefecto: "'x'" }), null),
    ).toMatchObject({
      tipo: 'enum',
      opciones: ['x', 'y'],
      porDefecto: 'x',
      maxLargo: null,
    });
    expect(columnaDe(fila({ nulable: 'YES', porDefecto: 'NULL' }), null).porDefecto).toBeNull();
    const creado = columnaDe(
      fila({ tipoDato: 'datetime', porDefecto: 'current_timestamp()' }),
      null,
    );
    expect(creado).toMatchObject({ tipo: 'fecha_hora', editable: false });
    const id = columnaDe(
      fila({ tipoDato: 'int', tipoBd: 'int(10) unsigned', extra: 'auto_increment', clave: 'PRI' }),
      null,
    );
    expect(id).toMatchObject({
      tipo: 'entero',
      autoincremental: true,
      editable: false,
      sinSigno: true,
      clavePrimaria: true,
    });
  });

  it('convierte los valores de las filas a JSON', () => {
    const fecha = columnaDe(fila({ tipoDato: 'date' }), null);
    const fechaHora = columnaDe(fila({ tipoDato: 'datetime' }), null);
    const booleano = columnaDe(fila({ tipoDato: 'tinyint', tipoBd: 'tinyint(1)' }), null);
    const momento = new Date('2026-12-09T13:05:07Z');
    expect(valorJson(momento, fecha)).toBe('2026-12-09');
    expect(valorJson(momento, fechaHora)).toBe('2026-12-09 13:05:07');
    expect(valorJson(1, booleano)).toBe(true);
    expect(valorJson(5n, fecha)).toBe(5);
    expect(valorJson(2n ** 60n, fecha)).toBe('1152921504606846976');
    expect(patronLike('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
  });

  it('traduce los errores de MariaDB', () => {
    const duplicado = errorDeBase(
      errorMariaDb({ originalCode: '1062', constraint: { index: 'uk_base_nombre' } }),
      () => ['nombre'],
    );
    expect(duplicado?.getStatus()).toBe(409);
    expect(duplicado?.message).toBe('Ya existe un registro con el mismo valor en: nombre');
    const regla = errorDeBase(
      errorMariaDb({ originalCode: '4025', originalMessage: 'CONSTRAINT `ck_x` failed for `t`' }),
      () => undefined,
    );
    expect(regla?.getStatus()).toBe(400);
    expect(regla?.message).toContain('ck_x');
    expect(errorDeBase(new Error('otro'), () => undefined)).toBeNull();
  });
});
