import { describe, expect, it } from 'vitest';

import { PARTES_CUERPO, textoExamenFisico, textoTratamiento } from './textos-atencion.js';

describe('textoExamenFisico', () => {
  it('escribe lo general y una línea por parte con novedad, en el orden de la silueta', () => {
    expect(
      textoExamenFisico('Paciente consciente, orientado.', {
        rodilla_derecha: ' edema leve ',
        cabeza: 'sin lesiones',
      }),
    ).toBe('Paciente consciente, orientado.\nCabeza: sin lesiones\nRodilla derecha: edema leve');
  });

  it('las partes marcadas sin novedad no se escriben', () => {
    expect(textoExamenFisico('', { torax: '', abdomen: '   ' })).toBe('');
    expect(textoExamenFisico('', { abdomen: 'blando, depresible' })).toBe(
      'Abdomen: blando, depresible',
    );
  });

  it('cada parte tiene un id único', () => {
    expect(new Set(PARTES_CUERPO.map((p) => p.id)).size).toBe(PARTES_CUERPO.length);
  });
});

describe('textoTratamiento', () => {
  it('una línea por medicamento y las recomendaciones al final', () => {
    expect(
      textoTratamiento(
        [
          {
            medicamento: 'Ibuprofeno 400 mg',
            cantidad: '9',
            dosis: '1 tableta',
            frecuencia: 'cada 8 horas',
            duracion: '3 días',
            indicaciones: 'Después de las comidas',
          },
          { medicamento: 'Loratadina 10 mg', dosis: '1 tableta', frecuencia: 'cada 24 horas' },
        ],
        'Abundantes líquidos',
      ),
    ).toBe(
      'Ibuprofeno 400 mg: 1 tableta cada 8 horas durante 3 días (9). Después de las comidas\n' +
        'Loratadina 10 mg: 1 tableta cada 24 horas.\n' +
        'Recomendaciones: Abundantes líquidos',
    );
  });

  it('ignora las filas sin medicamento escrito; sin nada devuelve texto vacío', () => {
    expect(textoTratamiento([{ medicamento: '  ', dosis: '1 tableta' }], '')).toBe('');
    expect(textoTratamiento([], 'Reposo relativo')).toBe('Recomendaciones: Reposo relativo');
  });
});
