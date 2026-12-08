import { describe, expect, it } from 'vitest';

import { decimal, duracion, gigabytes, megabytes, porcentaje } from './formato';

describe('formato', () => {
  it('números con coma decimal y guion si no hay valor', () => {
    expect(decimal(1234.56)).toBe('1.234,6');
    expect(decimal(32)).toBe('32');
    expect(decimal(null)).toBe('—');
    expect(porcentaje(12.345)).toBe('12,3 %');
    expect(porcentaje(undefined)).toBe('—');
  });

  it('bytes en MB y GB', () => {
    expect(megabytes(150 * 1024 ** 2)).toBe('150 MB');
    expect(megabytes(null)).toBe('—');
    expect(gigabytes(15.5 * 1024 ** 3)).toBe('15,5 GB');
  });

  it('duraciones de segundos a días', () => {
    expect(duracion(45)).toBe('45 s');
    expect(duracion(12 * 60 + 30)).toBe('12 min');
    expect(duracion(3 * 3600)).toBe('3 h');
    expect(duracion(3 * 3600 + 5 * 60)).toBe('3 h 5 min');
    expect(duracion(2 * 86_400 + 4 * 3600)).toBe('2 d 4 h');
    expect(duracion(86_400)).toBe('1 d');
  });
});
