import { describe, expect, it } from 'vitest';

import {
  borrarBorrador,
  borrarBorradores,
  type DatosBorrador,
  guardarBorrador,
  leerBorrador,
  VIGENCIA_BORRADOR_MS,
} from './borrador-atencion';

const datos: DatosBorrador = {
  valores: { motivo: 'Dolor lumbar' },
  cie10: { codigo: 'M54.5', descripcion: 'Lumbago no especificado' },
  adicionales: [],
  conCertificado: false,
  examenGeneral: '',
  novedades: { rodilla_derecha: 'Edema' },
  tratamientoEditado: false,
  etapa: 2,
};

describe('borrador de "Nueva atención"', () => {
  it('se guarda y se lee por médico y por paciente', () => {
    guardarBorrador(7, 5, datos, 1000);
    expect(leerBorrador(7, 5, 2000)).toMatchObject({ guardadoEn: 1000, ...datos });
    expect(leerBorrador(7, 6, 2000)).toBeNull(); // otro paciente
    expect(leerBorrador(8, 5, 2000)).toBeNull(); // otro médico
  });

  it('caduca a las 24 horas (y se borra)', () => {
    guardarBorrador(7, 5, datos, 0);
    expect(leerBorrador(7, 5, VIGENCIA_BORRADOR_MS - 1)).not.toBeNull();
    expect(leerBorrador(7, 5, VIGENCIA_BORRADOR_MS)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('un borrador dañado se descarta', () => {
    localStorage.setItem('smo:borrador-atencion:7:5', '{no es json');
    expect(leerBorrador(7, 5)).toBeNull();
    localStorage.setItem('smo:borrador-atencion:7:5', JSON.stringify({ version: 9 }));
    expect(leerBorrador(7, 5)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('borrarBorrador quita uno; borrarBorradores quita todos sin tocar lo demás', () => {
    guardarBorrador(7, 5, datos);
    guardarBorrador(7, 6, datos);
    localStorage.setItem('otra-cosa', '1');

    borrarBorrador(7, 5);
    expect(leerBorrador(7, 5)).toBeNull();
    expect(leerBorrador(7, 6)).not.toBeNull();

    borrarBorradores();
    expect(leerBorrador(7, 6)).toBeNull();
    expect(localStorage.getItem('otra-cosa')).toBe('1');
  });
});
