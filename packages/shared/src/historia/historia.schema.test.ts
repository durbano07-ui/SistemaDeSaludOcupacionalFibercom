import { describe, expect, it } from 'vitest';

import {
  CONSUMOS_ALCOHOL,
  CONSUMOS_TABACO,
  formatearNumeroHistoria,
  historiaEntradaSchema,
  MAX_TEXTO_CORTO_HISTORIA,
  MAX_TEXTO_HISTORIA,
  NOMBRES_CONSUMO_ALCOHOL,
  NOMBRES_CONSUMO_TABACO,
} from './historia.schema.js';

/** Errores de validación por campo ('alergias' → mensaje), o {} si es válido. */
function errores(datos: Record<string, unknown>) {
  const r = historiaEntradaSchema.safeParse(datos);
  return r.success
    ? {}
    : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]));
}

describe('historiaEntradaSchema', () => {
  it('1 · un objeto vacío es válido y todo queda en null', () => {
    expect(historiaEntradaSchema.parse({})).toEqual({
      antecedentesPersonales: null,
      antecedentesQuirurgicos: null,
      antecedentesFamiliares: null,
      alergias: null,
      consumoTabaco: null,
      consumoAlcohol: null,
      otrasSustancias: null,
      actividadFisica: null,
      medicacionHabitual: null,
    });
  });

  it('2 · recorta los espacios del texto', () => {
    expect(historiaEntradaSchema.parse({ alergias: '  Penicilina  ' }).alergias).toBe('Penicilina');
  });

  it('3 · texto vacío o solo con espacios → null (borra el valor)', () => {
    expect(historiaEntradaSchema.parse({ alergias: '' }).alergias).toBeNull();
    expect(historiaEntradaSchema.parse({ alergias: '   ' }).alergias).toBeNull();
  });

  it('4 y 5 · textos largos: 2000 caracteres sí, 2001 no', () => {
    expect(errores({ antecedentesPersonales: 'a'.repeat(MAX_TEXTO_HISTORIA) })).toEqual({});
    expect(errores({ antecedentesPersonales: 'a'.repeat(MAX_TEXTO_HISTORIA + 1) })).toEqual({
      antecedentesPersonales: `Máximo ${MAX_TEXTO_HISTORIA} caracteres`,
    });
  });

  it('6 · textos cortos: 255 caracteres sí, 256 no', () => {
    expect(errores({ otrasSustancias: 'a'.repeat(MAX_TEXTO_CORTO_HISTORIA) })).toEqual({});
    expect(
      errores({ otrasSustancias: 'a'.repeat(MAX_TEXTO_CORTO_HISTORIA + 1) }).otrasSustancias,
    ).toBe(`Máximo ${MAX_TEXTO_CORTO_HISTORIA} caracteres`);
  });

  it('7 y 8 · consumo de tabaco: valor válido sí, inventado no', () => {
    expect(historiaEntradaSchema.parse({ consumoTabaco: 'diario' }).consumoTabaco).toBe('diario');
    expect(errores({ consumoTabaco: 'mucho' }).consumoTabaco).toBe('Elige el consumo de tabaco');
  });

  it('9 · el Select vacío ("Sin registrar") → null', () => {
    expect(historiaEntradaSchema.parse({ consumoAlcohol: '' }).consumoAlcohol).toBeNull();
  });
});

describe('formatearNumeroHistoria', () => {
  it('10 · arma HC- con 6 dígitos', () => {
    expect(formatearNumeroHistoria(5)).toBe('HC-000005');
    expect(formatearNumeroHistoria(999_999)).toBe('HC-999999');
  });

  it('11 · fuera de rango o con decimales → RangeError', () => {
    expect(() => formatearNumeroHistoria(0)).toThrow(RangeError);
    expect(() => formatearNumeroHistoria(1_000_000)).toThrow(RangeError);
    expect(() => formatearNumeroHistoria(1.5)).toThrow(RangeError);
  });
});

describe('etiquetas', () => {
  it('12 · cada valor de los enums tiene su texto', () => {
    expect(Object.keys(NOMBRES_CONSUMO_TABACO)).toEqual([...CONSUMOS_TABACO]);
    expect(Object.keys(NOMBRES_CONSUMO_ALCOHOL)).toEqual([...CONSUMOS_ALCOHOL]);
  });
});
