import { describe, expect, it } from 'vitest';

import { fechaEnLetras, numeroEnLetras } from './letras.js';

describe('numeroEnLetras', () => {
  it.each([
    [0, 'cero'],
    [1, 'uno'],
    [2, 'dos'],
    [15, 'quince'],
    [16, 'dieciséis'],
    [21, 'veintiuno'],
    [22, 'veintidós'],
    [30, 'treinta'],
    [31, 'treinta y uno'],
    [99, 'noventa y nueve'],
    [100, 'cien'],
    [101, 'ciento uno'],
    [365, 'trescientos sesenta y cinco'],
    [500, 'quinientos'],
    [1000, 'mil'],
    [2026, 'dos mil veintiséis'],
    [21_000, 'veintiún mil'],
    [31_000, 'treinta y un mil'],
    [101_000, 'ciento un mil'],
    [999_999, 'novecientos noventa y nueve mil novecientos noventa y nueve'],
  ])('%i → %s', (n, texto) => {
    expect(numeroEnLetras(n)).toBe(texto);
  });

  it('rechaza negativos, decimales y números fuera de rango', () => {
    expect(() => numeroEnLetras(-1)).toThrow(RangeError);
    expect(() => numeroEnLetras(1.5)).toThrow(RangeError);
    expect(() => numeroEnLetras(1_000_000)).toThrow(RangeError);
  });
});

describe('fechaEnLetras', () => {
  it('escribe día, mes y año en letras', () => {
    expect(fechaEnLetras('2026-11-26')).toBe('veintiséis de noviembre de dos mil veintiséis');
    expect(fechaEnLetras('2027-01-31')).toBe('treinta y uno de enero de dos mil veintisiete');
  });

  it('el día 1 se escribe "primero"', () => {
    expect(fechaEnLetras('2026-12-01')).toBe('primero de diciembre de dos mil veintiséis');
  });
});
