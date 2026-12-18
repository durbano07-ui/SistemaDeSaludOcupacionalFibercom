import { describe, expect, it } from 'vitest';

import { textoPlano } from '../../../common/pdf/bloques.js';
import type { Encabezado } from './comun.js';
import { pdfMorbilidad } from './pdf-plantillas.js';

const encabezado = (firmas: Encabezado['firmas']): Encabezado => ({
  titulo: 'ESTADÍSTICAS Y MORBILIDAD',
  periodo: 'Diciembre 2026',
  base: 'Todas',
  cargo: 'Todos',
  filtros: 'Base: Todas · Cargo: Todos',
  responsable: 'Carlos Ficticio Médico',
  firmas,
  identificacion: 'CI: 1700000001 · Código: MED-1',
  emitido: '15/12/2026 09:00',
  pie: 'Generado el 15/12/2026 09:00 por Carlos Ficticio Médico',
});
const reporte = (firmas: Encabezado['firmas']) =>
  pdfMorbilidad(
    { anio: 2026, periodo: 'Diciembre 2026', totalPrimeras: 0, filas: [] } as never,
    encabezado(firmas),
  );

describe('firma de los reportes en PDF', () => {
  it('lleva la firma y el sello de quien lo genera', () => {
    const contenido = reporte({ firma: 'data:firma', sello: 'data:sello' });
    const json = JSON.stringify(contenido);
    expect(json).toContain('data:firma');
    expect(json).toContain('data:sello');
    expect(textoPlano(contenido)).toContain('CI: 1700000001 · Código: MED-1');
    expect(textoPlano(contenido)).not.toContain('no firmado digitalmente');
  });

  it('sin imágenes deja la línea para firmar y el aviso', () => {
    expect(textoPlano(reporte({ firma: null, sello: null }))).toContain(
      'Documento no firmado digitalmente',
    );
  });
});

describe('gráficos del PDF de morbilidad', () => {
  const sinFirmas = encabezado({ firma: null, sello: null });
  const morbilidad = (casos: number[], totalPrimeras: number) =>
    JSON.stringify(
      pdfMorbilidad(
        {
          anio: 2026,
          periodo: 'Diciembre 2026',
          totalPrimeras,
          filas: casos.map((c, i) => ({
            codigo: `J0${i}`,
            descripcion: 'Fiebre <38 & tos',
            casos: c,
            porcentaje: 10,
          })),
        } as never,
        sinFirmas,
      ),
    );

  it('dibuja las barras y la dona, con «Otros» para el resto', () => {
    const json = morbilidad([6, 5, 4, 3, 2, 1], 21);
    expect(json.match(/<svg /g)).toHaveLength(2);
    expect(json).toContain('>Otros<');
    expect(json).toContain('Fiebre &lt;38 &amp; tos');
  });

  it('un único diagnóstico es un círculo completo y sin casos no hay gráficos', () => {
    expect(morbilidad([2], 2)).toContain('<circle');
    expect(morbilidad([], 0)).not.toContain('<svg');
  });
});
