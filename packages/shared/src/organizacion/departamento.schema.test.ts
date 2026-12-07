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

  it('debe rechazar nombres de más de 100 caracteres', () => {
    expect(departamentoSchema.safeParse({ nombre: 'a'.repeat(101) }).success).toBe(false);
    expect(departamentoSchema.safeParse({ nombre: 'a'.repeat(100) }).success).toBe(true);
  });
});

describe('cargoSchema', () => {
  it('debe convertir idDepartamento de string a number', () => {
    const result = cargoSchema.parse({ nombre: 'Jefe', idDepartamento: '3' });
    expect(result.idDepartamento).toBe(3);
  });

  it('acepta nombres de cargo de hasta 120 caracteres', () => {
    expect(cargoSchema.safeParse({ nombre: 'a'.repeat(120), idDepartamento: 1 }).success).toBe(
      true,
    );
    expect(cargoSchema.safeParse({ nombre: 'a'.repeat(121), idDepartamento: 1 }).success).toBe(
      false,
    );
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
