import { describe, expect, it } from 'vitest';

import {
  ACCIONES_AUDITORIA,
  consultaAccesosFallidosSchema,
  consultaAuditoriaSchema,
  consultaSesionesSchema,
  NOMBRES_ACCION,
} from './logs.schema.js';

describe('consultaAuditoriaSchema', () => {
  it('sin filtros: página 1 de 50', () => {
    expect(consultaAuditoriaSchema.parse({})).toEqual({ pagina: 1, tamano: 50 });
  });

  it('convierte la query: vacíos fuera, números y acciones separadas por coma', () => {
    expect(
      consultaAuditoriaSchema.parse({
        desde: '2026-12-01',
        hasta: '2026-12-07',
        idUsuario: '3',
        accion: 'login_fallido, cuenta_bloqueada',
        modulo: '',
        q: '  192.168  ',
        pagina: '2',
      }),
    ).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-07',
      idUsuario: 3,
      accion: ['login_fallido', 'cuenta_bloqueada'],
      q: '192.168',
      pagina: 2,
      tamano: 50,
    });
  });

  it('rechaza una acción que no existe, una fecha inválida y un rango al revés', () => {
    expect(consultaAuditoriaSchema.safeParse({ accion: 'borrar' }).success).toBe(false);
    expect(consultaAuditoriaSchema.safeParse({ desde: '2026-02-30' }).success).toBe(false);
    const alReves = consultaAuditoriaSchema.safeParse({ desde: '2026-12-07', hasta: '2026-12-01' });
    expect(alReves.error?.issues[0]).toMatchObject({
      path: ['hasta'],
      message: '"Desde" no puede ser posterior a "Hasta"',
    });
    expect(
      consultaAccesosFallidosSchema.safeParse({ desde: '2026-12-07', hasta: '2026-12-01' }).success,
    ).toBe(false);
  });
});

describe('consultaSesionesSchema', () => {
  it('estado opcional: abierta o cerrada', () => {
    expect(consultaSesionesSchema.parse({ estado: '' })).toEqual({ pagina: 1, tamano: 50 });
    expect(consultaSesionesSchema.parse({ estado: 'abierta' }).estado).toBe('abierta');
    expect(consultaSesionesSchema.safeParse({ estado: 'vencida' }).success).toBe(false);
  });
});

it('cada acción tiene su nombre en español', () => {
  expect(Object.keys(NOMBRES_ACCION).sort()).toEqual([...ACCIONES_AUDITORIA].sort());
});
