import { describe, expect, it } from 'vitest';

import {
  cargoSchema,
  departamentoSchema,
  estadoOrganizacionSchema,
} from './departamento.schema.js';

describe('departamentoSchema', () => {
  it('debe recortar espacios en el nombre', () => {
    const result = departamentoSchema.parse({ nombre: '  Logística  ' });
    expect(result.nombre).toBe('Logística');
  });

  it('debe rechazar nombres de 1 carácter', () => {
    const result = departamentoSchema.safeParse({ nombre: 'A' });
    expect(result.success).toBe(false);
  });
});

describe('cargoSchema', () => {
  it('debe convertir idDepartamento de string a number', () => {
    const result = cargoSchema.parse({ nombre: 'Jefe', idDepartamento: '3' });
    expect(result.idDepartamento).toBe(3);
  });

  it('debe rechazar idDepartamento vacío con el mensaje correcto', () => {
    const result = cargoSchema.safeParse({ nombre: 'Jefe', idDepartamento: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error?.issues[0]?.message).toBe('Elige el departamento');
    }
  });
});

describe('estadoOrganizacionSchema', () => {
  it('debe rechazar un estado inválido', () => {
    const result = estadoOrganizacionSchema.safeParse({ estado: 'invalido' });
    expect(result.success).toBe(false);
  });
});
