import { describe, expect, it } from 'vitest';

import {
  borrarTodosLosRecientes,
  leerRecientes,
  MAX_RECIENTES,
  registrarReciente,
} from './pacientes-recientes';

const paciente = (id: number) => ({
  id,
  apellidos: `Apellido${id}`,
  nombres: `Nombre${id}`,
  base: 'Cuenca',
});

describe('pacientes recientes', () => {
  it('el último abierto va primero, sin repetirse, y es por médico', () => {
    registrarReciente(7, paciente(1));
    registrarReciente(7, paciente(2));
    registrarReciente(7, paciente(1));
    expect(leerRecientes(7).map((p) => p.id)).toEqual([1, 2]);
    expect(leerRecientes(8)).toEqual([]);
  });

  it(`guarda como máximo ${MAX_RECIENTES} y solo los datos de la lista`, () => {
    for (let id = 1; id <= MAX_RECIENTES + 3; id++) {
      registrarReciente(7, { ...paciente(id), cedula: '0102030405' } as never);
    }
    const lista = leerRecientes(7);
    expect(lista).toHaveLength(MAX_RECIENTES);
    expect(lista[0]?.id).toBe(MAX_RECIENTES + 3);
    expect(localStorage.getItem('smo:pacientes-recientes:7')).not.toContain('0102030405');
  });

  it('una lista dañada se descarta', () => {
    localStorage.setItem('smo:pacientes-recientes:7', '{no es json');
    expect(leerRecientes(7)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('al cerrar sesión se borran los de todos sin tocar lo demás', () => {
    registrarReciente(7, paciente(1));
    registrarReciente(8, paciente(2));
    localStorage.setItem('otra-cosa', '1');
    borrarTodosLosRecientes();
    expect(leerRecientes(7)).toEqual([]);
    expect(leerRecientes(8)).toEqual([]);
    expect(localStorage.getItem('otra-cosa')).toBe('1');
  });
});
