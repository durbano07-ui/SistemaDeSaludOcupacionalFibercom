import { describe, expect, it } from 'vitest';

import {
  fechaLocal,
  horaLocalDeInstante,
  instanteDeHoraLocal,
  sumarDias,
} from '../fechas/fechas.js';
import {
  capacitacionEdicionSchema,
  filtrosCapacitacionesSchema,
  horaPasada,
  MENSAJE_HORA_PASADA,
  nuevaCapacitacionSchema,
} from './capacitacion.schema.js';

const manana = sumarDias(fechaLocal(new Date()), 1);

const valida = {
  tema: '  Trabajo seguro en altura ',
  fecha: manana,
  duracionMinutos: 120,
  temas: [
    {
      titulo: 'Uso del arnés',
      material: [
        { tipo: 'enlace', titulo: 'Norma', url: 'https://ejemplo.ec/norma.pdf' },
        { tipo: 'archivo', titulo: 'Presentación', archivo: 0 },
      ],
    },
    {
      titulo: 'Rescate',
      descripcion: ' ',
      actividades: [{ tipo: 'cuestionario', titulo: 'Evaluación final' }],
    },
  ],
  personal: [4, 7, 4],
};

describe('nuevaCapacitacionSchema', () => {
  it('acepta una capacitación completa y normaliza opcionales e ids repetidos', () => {
    const d = nuevaCapacitacionSchema.parse(valida);
    expect(d.tema).toBe('Trabajo seguro en altura');
    expect(d.detalle).toBeNull();
    expect(d.temas[0]!.material[1]).toEqual({
      tipo: 'archivo',
      titulo: 'Presentación',
      archivo: 0,
    });
    expect(d.temas[1]).toEqual({
      titulo: 'Rescate',
      descripcion: null,
      material: [],
      actividades: [{ tipo: 'cuestionario', titulo: 'Evaluación final', instrucciones: null }],
    });
    expect(d.personal).toEqual([4, 7]);
  });

  it('exige fecha de hoy en adelante, al menos un tema y personal', () => {
    const r = nuevaCapacitacionSchema.safeParse({
      ...valida,
      fecha: sumarDias(fechaLocal(new Date()), -1),
      personal: [],
    });
    expect(r.error!.issues.map((i) => i.message)).toEqual([
      'La fecha no puede ser anterior a hoy',
      'Elige al menos una persona para matricular',
    ]);
    expect(
      nuevaCapacitacionSchema.safeParse({ ...valida, temas: [] }).error!.issues[0]!.message,
    ).toBe('Agrega al menos un subtema');
  });

  it('pide la hora en formato de 24 horas; sin ella, las 08:00', () => {
    expect(nuevaCapacitacionSchema.parse(valida).hora).toBe('08:00');
    expect(nuevaCapacitacionSchema.parse({ ...valida, hora: '14:30' }).hora).toBe('14:30');
    for (const hora of ['24:00', '8:00', '14:3', 'tarde']) {
      expect(nuevaCapacitacionSchema.safeParse({ ...valida, hora }).error!.issues[0]!.message).toBe(
        'Ingresa una hora válida',
      );
    }
  });

  it('rechaza enlaces que no son web', () => {
    const r = nuevaCapacitacionSchema.safeParse({
      ...valida,
      temas: [
        {
          titulo: 'Arnés',
          material: [{ tipo: 'enlace', titulo: 'Malo', url: 'javascript:alert(1)' }],
        },
      ],
    });
    expect(r.error!.issues[0]!.path).toEqual(['temas', 0, 'material', 0, 'url']);
  });
});

describe('capacitacionEdicionSchema', () => {
  it('pide la duración si llega vacía', () => {
    const r = capacitacionEdicionSchema.safeParse({
      tema: 'Pausas',
      fecha: manana,
      duracionMinutos: '',
    });
    expect(r.error!.issues.map((i) => i.message)).toEqual(['Ingresa la duración']);
  });

  it('acepta varios subtemas nuevos, pero no el mismo dos veces', () => {
    const con = (...ids: (number | undefined)[]) =>
      capacitacionEdicionSchema.safeParse({
        tema: 'Pausas',
        fecha: manana,
        duracionMinutos: 60,
        temas: ids.map((id) => ({ id, titulo: 'Estiramientos' })),
      });
    expect(con(1, undefined, undefined).success).toBe(true);
    expect(con(1, 1).error!.issues[0]!.message).toBe('Subtema repetido');
  });
});

describe('filtrosCapacitacionesSchema', () => {
  it('convierte la consulta y deja el mes opcional', () => {
    expect(filtrosCapacitacionesSchema.parse({ anio: '2026', mes: '12' })).toEqual({
      anio: 2026,
      mes: 12,
    });
    expect(filtrosCapacitacionesSchema.parse({ anio: '2026' })).toEqual({ anio: 2026 });
    expect(filtrosCapacitacionesSchema.safeParse({ anio: '2026', mes: '13' }).success).toBe(false);
  });
});

describe('hora de inicio de una capacitación nueva', () => {
  const hoy = fechaLocal(new Date());

  it('no acepta hoy a una hora que ya pasó; sí a la misma hora o después', () => {
    const ahora = instanteDeHoraLocal(`${hoy}T12:18`);
    expect(horaPasada(hoy, '08:00', ahora)).toBe(true);
    expect(horaPasada(hoy, '12:17', ahora)).toBe(true);
    expect(horaPasada(hoy, '12:18', ahora)).toBe(false);
    expect(horaPasada(hoy, '14:00', ahora)).toBe(false);
    // Otro día, cualquier hora
    expect(horaPasada(sumarDias(hoy, 1), '06:00', ahora)).toBe(false);
  });

  it('marca el error en la hora aunque falten datos de otros pasos', () => {
    const r = nuevaCapacitacionSchema.safeParse({
      ...valida,
      fecha: hoy,
      hora: '00:00',
      personal: [],
    });
    const hora = r.error!.issues.find((i) => i.path[0] === 'hora');
    // A las 00:00 de hoy ya pasó, salvo en el primer minuto del día
    if (horaLocalDeInstante(new Date()) > `${hoy}T00:00`) {
      expect(hora?.message).toBe(MENSAJE_HORA_PASADA);
    }
    expect(nuevaCapacitacionSchema.safeParse({ ...valida, hora: '00:00' }).success).toBe(true);
  });
});
