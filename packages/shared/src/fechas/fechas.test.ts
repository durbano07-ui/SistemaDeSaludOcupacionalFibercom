import { describe, expect, it } from 'vitest';

import {
  calcularEdad,
  edadDetallada,
  fechaLocal,
  fechaSchema,
  horaLocalDeInstante,
  instanteDeHoraLocal,
} from './fechas.js';

describe('fechas en hora de Ecuador', () => {
  it('el día local de un instante UTC nocturno es el día anterior', () => {
    expect(fechaLocal('2026-11-27T02:30:00Z')).toBe('2026-11-26');
    expect(fechaLocal('2026-11-26T15:00:00Z')).toBe('2026-11-26');
  });

  it('convierte la hora local del formulario a UTC y de vuelta', () => {
    expect(instanteDeHoraLocal('2026-11-26T09:30').toISOString()).toBe('2026-11-26T14:30:00.000Z');
    expect(horaLocalDeInstante('2026-11-26T14:30:00Z')).toBe('2026-11-26T09:30');
  });

  it('calcula la edad cumplida', () => {
    expect(calcularEdad('1990-11-26', '2026-11-26')).toBe(36);
    expect(calcularEdad('1990-11-27', '2026-11-26')).toBe(35);
  });

  it('rechaza fechas que no existen', () => {
    expect(fechaSchema.safeParse('2026-02-30').success).toBe(false);
    expect(fechaSchema.safeParse('2028-02-29').success).toBe(true);
  });
});

describe('edadDetallada', () => {
  it('años, meses y días cumplidos', () => {
    expect(edadDetallada('1985-02-06', '2026-11-26').texto).toBe('41 años, 9 meses y 20 días');
  });

  it('usa singulares y el cumpleaños exacto da 0 meses y 0 días', () => {
    expect(edadDetallada('2025-10-25', '2026-11-26').texto).toBe('1 año, 1 mes y 1 día');
    expect(edadDetallada('1990-11-26', '2026-11-26')).toMatchObject({
      anios: 36,
      meses: 0,
      dias: 0,
    });
  });

  it('si el día aún no llega, toma prestados los días del mes anterior (también en bisiesto)', () => {
    // del 31 de enero al 1 de marzo de 2028 (febrero de 29 días)
    expect(edadDetallada('2000-01-31', '2028-03-01')).toMatchObject({
      anios: 28,
      meses: 1,
      dias: 1,
    });
    // un día antes del cumpleaños: 11 meses
    expect(edadDetallada('1990-11-27', '2026-11-26')).toMatchObject({
      anios: 35,
      meses: 11,
      dias: 30,
    });
  });
});
