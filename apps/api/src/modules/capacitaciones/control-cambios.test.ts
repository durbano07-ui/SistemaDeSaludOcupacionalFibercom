import { instanteDeHoraLocal } from '@smo/shared';
import { describe, expect, it } from 'vitest';

import { controlDeCambios, type RegistroCambio } from './control-cambios.js';

const el = (dia: string) => instanteDeHoraLocal(`${dia}T10:00`);
const registro = (
  dia: string,
  accion: string,
  valorNuevo: object | null,
  valorAnterior: object | null = null,
  entidad = 'capacitacion',
): RegistroCambio => ({
  fecha: el(dia),
  accion,
  entidad,
  valorAnterior: valorAnterior && JSON.stringify(valorAnterior),
  valorNuevo: valorNuevo && JSON.stringify(valorNuevo),
});

const datos = {
  tema: 'Trabajo en altura',
  fecha: '2027-01-15',
  hora: '08:00',
  duracionMinutos: 90,
  detalle: null,
  temas: [
    { id: 1, titulo: 'Arnés', descripcion: null },
    { id: 2, titulo: 'Rescate', descripcion: null },
  ],
};

describe('controlDeCambios', () => {
  it('una versión por cada cambio: datos, asistencia y fotos; Moodle no cuenta', () => {
    const versiones = controlDeCambios(
      [
        registro('2027-01-03', 'actualizar', datos, { ...datos, hora: '08:00' }), // sin cambios
        registro('2027-01-02', 'crear', { tema: datos.tema }),
        registro('2027-01-04', 'actualizar', { idCursoMoodle: 7 }),
        registro(
          '2027-01-05',
          'actualizar',
          {
            ...datos,
            hora: '10:00',
            duracionMinutos: 120,
            temas: [
              { id: 1, titulo: 'Uso del arnés', descripcion: null },
              { titulo: 'Primeros auxilios', descripcion: null },
            ],
          },
          datos,
        ),
        registro(
          '2027-01-15',
          'actualizar',
          { asistencia: [{ asistencia: 'presente' }, { asistencia: 'ausente' }] },
          { asistencia: [{ asistencia: null }, { asistencia: null }] },
        ),
        registro(
          '2027-01-16',
          'actualizar',
          { asistencia: [{ asistencia: 'presente' }] },
          { asistencia: [{ asistencia: 'ausente' }] },
        ),
        registro('2027-01-16', 'crear', { fotos: ['a.jpg', 'b.jpg'] }, null, 'capacitacion_anexo'),
        registro(
          '2027-01-17',
          'desactivar',
          null,
          { capacitacion: 3, foto: 'a.jpg' },
          'capacitacion_anexo',
        ),
      ],
      el('2027-01-01'),
    );
    expect(versiones.map((v) => [v.version, v.fecha, v.descripcion])).toEqual([
      ['1', '02/01/2027', 'Versión inicial'],
      [
        '2',
        '05/01/2027',
        'Hora de 08:00 a 10:00; Duración de 1 h 30 min a 2 h; Subtema eliminado: «Rescate»; ' +
          'Subtema «Arnés» cambió a «Uso del arnés»; Subtema agregado: «Primeros auxilios»',
      ],
      ['3', '15/01/2027', 'Registro de la asistencia (2 personas)'],
      ['4', '16/01/2027', 'Corrección de la asistencia (1 persona)'],
      ['5', '16/01/2027', 'Anexo fotográfico: 2 fotos agregadas'],
      ['6', '17/01/2027', 'Anexo fotográfico: foto quitada (a.jpg)'],
    ]);
    expect(versiones.at(-1)).toMatchObject({ aprobacion: '17/01/2027', vigencia: '17-Enero-2027' });
  });

  it('sin la creación en la auditoría, la versión 1 es la fecha de registro', () => {
    expect(controlDeCambios([], el('2026-12-18'))).toEqual([
      {
        version: '1',
        fecha: '18/12/2026',
        descripcion: 'Versión inicial',
        aprobacion: '18/12/2026',
        vigencia: '18-Diciembre-2026',
      },
    ]);
  });

  it('recorta las descripciones muy largas', () => {
    const largo = { ...datos, tema: 'x'.repeat(300) };
    const [, v2] = controlDeCambios(
      [registro('2027-01-05', 'actualizar', largo, datos)],
      el('2027-01-01'),
    );
    expect(v2!.descripcion).toHaveLength(250);
    expect(v2!.descripcion.endsWith('…')).toBe(true);
  });
});
