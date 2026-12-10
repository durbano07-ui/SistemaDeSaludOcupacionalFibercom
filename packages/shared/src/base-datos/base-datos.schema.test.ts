import { describe, expect, it } from 'vitest';

import {
  type ColumnaEstructura,
  esquemaRegistro,
  type TablaEstructura,
} from './base-datos.schema.js';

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

const cargo: TablaEstructura = {
  nombre: 'cargo',
  modo: 'edicion',
  comentario: '',
  clavePrimaria: ['id_cargo'],
  columnas: [
    columna({
      nombre: 'id_cargo',
      tipo: 'entero',
      clavePrimaria: true,
      autoincremental: true,
      editable: false,
    }),
    columna({ nombre: 'id_departamento', tipo: 'entero', sinSigno: true }),
    columna({ nombre: 'nombre', tipo: 'texto', maxLargo: 5 }),
    columna({
      nombre: 'estado',
      tipo: 'enum',
      opciones: ['activo', 'inactivo'],
      porDefecto: 'activo',
    }),
    columna({ nombre: 'nota', tipo: 'texto', obligatorio: false }),
    columna({ nombre: 'vigente', tipo: 'booleano', porDefecto: '1' }),
    columna({ nombre: 'creado_en', tipo: 'fecha_hora', editable: false }),
  ],
};

describe('esquemaRegistro', () => {
  it('al crear exige las columnas obligatorias sin valor por defecto', () => {
    const crear = esquemaRegistro(cargo, 'crear');
    expect(crear.parse({ id_departamento: 1, nombre: ' Jefe ', nota: '' })).toEqual({
      id_departamento: 1,
      nombre: 'Jefe',
      nota: null,
    });
    const problemas = crear.safeParse({ nombre: '' }).error?.issues.map((i) => i.message);
    expect(problemas).toEqual(expect.arrayContaining(['nombre: es obligatorio']));
    expect(crear.safeParse({ id_departamento: 1, nombre: 'Jefe', estado: 'x' }).success).toBe(
      false,
    );
    expect(crear.safeParse({ id_departamento: -1, nombre: 'Jefe' }).success).toBe(false);
    expect(crear.safeParse({ id_departamento: 1, nombre: 'Jefazo' }).success).toBe(false);
  });

  it('rechaza columnas que no se pueden escribir y, al editar, la clave primaria', () => {
    const crear = esquemaRegistro(cargo, 'crear');
    const error = crear.safeParse({ id_departamento: 1, nombre: 'Jefe', creado_en: 'x' }).error;
    expect(error?.issues[0]?.message).toBe('No se puede escribir: creado_en');

    const editar = esquemaRegistro(cargo, 'editar');
    expect(editar.parse({ vigente: false })).toEqual({ vigente: false });
    expect(editar.safeParse({ id_cargo: 2 }).success).toBe(false);
    expect(editar.safeParse({}).error?.issues[0]?.message).toBe('No hay cambios para guardar');
  });
});
