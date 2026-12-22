import type { Morbilidad } from '@smo/shared';

import type { Content } from '../../../common/pdf/tipos.js';
import { barras, dona, parDeGraficos } from './graficos.js';

// Gráficos del PDF de morbilidad: los mismos de la pantalla (PestanaMorbilidad), con sus límites y
// colores (paleta.ts de la web).

const MAXIMO_BARRAS = 10;
const MAXIMO_PORCIONES = 5;
const COLORES = ['#1D1D1B', '#C14130', '#F3A600', '#6F6F6F', '#E8A598'];
const COLOR_OTROS = '#A8A8A8';

/** Barras y dona lado a lado; nada si el período no tiene casos. */
export function graficosMorbilidad(datos: Morbilidad, ancho: number): Content[] {
  if (!datos.totalPrimeras || !datos.filas.length) return [];
  const porciones = datos.filas.slice(0, MAXIMO_PORCIONES);
  // Sobre el total real: también cuenta los diagnósticos que no entran en el ranking
  const otros = datos.totalPrimeras - porciones.reduce((s, f) => s + f.casos, 0);
  const partes = [
    ...porciones.map((f, i) => ({ nombre: f.codigo, valor: f.casos, color: COLORES[i]! })),
    ...(otros > 0 ? [{ nombre: 'Otros', valor: otros, color: COLOR_OTROS }] : []),
  ];
  return [
    parDeGraficos(ancho, [
      [
        datos.filas.length > MAXIMO_BARRAS
          ? `Casos por diagnóstico (los ${MAXIMO_BARRAS} más frecuentes)`
          : 'Casos por diagnóstico',
        (mitad) =>
          barras(
            datos.filas
              .slice(0, MAXIMO_BARRAS)
              .map((f) => ({ nombre: `${f.codigo} ${f.descripcion}`, valor: f.casos })),
            mitad,
          ),
      ],
      ['Distribución de los casos', (mitad) => dona(partes, datos.totalPrimeras, 'Casos', mitad)],
    ]),
  ];
}
