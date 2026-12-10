import type { ColumnaEstructura, TablaEstructura } from '@smo/shared';
import { describe, expect, it } from 'vitest';

import { cuentaAtras, datosParaApi, textoCelda, valoresIniciales } from './formato-bd';

const columna = (c: Partial<ColumnaEstructura> & Pick<ColumnaEstructura, 'nombre' | 'tipo'>) =>
  ({
    tipoBd: '',
    obligatorio: true,
    clavePrimaria: false,
    autoincremental: false,
    editable: true,
    sinSigno: false,
    opciones: null,
    maxLargo: null,
    porDefecto: null,
    referencia: null,
    comentario: '',
    ...c,
  }) satisfies ColumnaEstructura;

const MEDICAMENTO: TablaEstructura = {
  nombre: 'medicamento',
  modo: 'edicion',
  comentario: '',
  clavePrimaria: ['id_medicamento'],
  columnas: [
    columna({ nombre: 'id_medicamento', tipo: 'entero', clavePrimaria: true, editable: false }),
    columna({ nombre: 'nombre', tipo: 'texto' }),
    columna({ nombre: 'id_presentacion', tipo: 'entero' }),
    columna({ nombre: 'grupo', tipo: 'texto', obligatorio: false }),
    columna({
      nombre: 'estado',
      tipo: 'enum',
      opciones: ['activo', 'inactivo'],
      porDefecto: 'activo',
    }),
    columna({ nombre: 'vence', tipo: 'fecha_hora', obligatorio: false }),
  ],
};

describe('formato-bd', () => {
  it('al crear parte de los valores por defecto y omite lo que la base llena sola', () => {
    const iniciales = valoresIniciales(MEDICAMENTO, null);
    expect(iniciales).toEqual({
      nombre: '',
      id_presentacion: '',
      grupo: '',
      estado: 'activo',
      vence: '',
    });
    const datos = datosParaApi(
      MEDICAMENTO,
      { ...iniciales, nombre: 'Ibuprofeno', id_presentacion: '2' },
      iniciales,
      false,
    );
    expect(datos).toEqual({ nombre: 'Ibuprofeno', id_presentacion: 2, estado: 'activo' });
  });

  it('al editar envía solo lo que cambió; vaciar un campo opcional es NULL', () => {
    const registro = {
      id_medicamento: 7,
      nombre: 'Ibuprofeno',
      id_presentacion: 2,
      grupo: 'AINE',
      estado: 'activo',
      vence: '2027-01-01 08:00:00',
    };
    const iniciales = valoresIniciales(MEDICAMENTO, registro);
    expect(iniciales.vence).toBe('2027-01-01T08:00:00');
    expect(iniciales).not.toHaveProperty('id_medicamento');
    expect(
      datosParaApi(MEDICAMENTO, { ...iniciales, grupo: '', estado: 'inactivo' }, iniciales, true),
    ).toEqual({ grupo: null, estado: 'inactivo' });
  });

  it('formatea celdas y la cuenta atrás', () => {
    expect(textoCelda(null)).toBe('NULL');
    expect(textoCelda(true)).toBe('Sí');
    expect(textoCelda(12.5)).toBe('12.5');
    expect(cuentaAtras(120_000)).toBe('2:00');
    expect(cuentaAtras(59_100)).toBe('1:00');
    expect(cuentaAtras(-5)).toBe('0:00');
  });
});
