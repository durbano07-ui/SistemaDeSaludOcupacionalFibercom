import { type Morbilidad, porcentajeDe } from '@smo/shared';

import { COLOR } from '../../../common/pdf/bloques.js';
import type { Content } from '../../../common/pdf/tipos.js';
import { textoPorcentaje } from './comun.js';

// Gráficos del PDF de morbilidad, en SVG: los mismos de la pantalla (PestanaMorbilidad), con sus
// límites y colores (paleta.ts de la web).

const MAXIMO_BARRAS = 10;
const MAXIMO_PORCIONES = 5;
const COLORES = ['#1D1D1B', '#C14130', '#F3A600', '#6F6F6F', '#E8A598'];
const COLOR_OTROS = '#A8A8A8';
const SEPARACION = 16;

const escapar = (texto: string) =>
  texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const recortar = (texto: string, maximo: number) =>
  texto.length > maximo ? `${texto.slice(0, maximo - 1).trimEnd()}…` : texto;

const texto = (
  x: number,
  y: number,
  contenido: string,
  { tamano = 6.5, ancla = 'start', color = COLOR.negro, negrita = false } = {},
) =>
  `<text x="${x}" y="${y}" font-family="Roboto" font-size="${tamano}" text-anchor="${ancla}" ` +
  `fill="${color}"${negrita ? ' font-weight="bold"' : ''}>${escapar(contenido)}</text>`;

const svg = (ancho: number, alto: number, partes: string[]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" ` +
  `viewBox="0 0 ${ancho} ${alto}">${partes.join('')}</svg>`;

/** Barras horizontales, del más al menos frecuente, con el número de casos al final. */
function barras(filas: Morbilidad['filas'], ancho: number): string {
  const paso = 15;
  const inicio = 108;
  const largo = ancho - inicio - 22;
  const maximo = Math.max(1, ...filas.map((f) => f.casos));
  const alto = Math.max(filas.length * paso, 20);
  return svg(ancho, alto, [
    ...filas.flatMap((f, i) => {
      const y = i * paso;
      const w = (largo * f.casos) / maximo;
      return [
        texto(inicio - 5, y + 9.8, recortar(`${f.codigo} ${f.descripcion}`, 30), {
          ancla: 'end',
        }),
        `<rect x="${inicio}" y="${y + 2.5}" width="${w}" height="10" fill="${COLOR.rojo}"/>`,
        texto(inicio + w + 4, y + 9.8, String(f.casos), { negrita: true }),
      ];
    }),
    `<line x1="${inicio}" y1="0" x2="${inicio}" y2="${alto}" stroke="${COLOR.grisClaro}" stroke-width="0.75"/>`,
  ]);
}

/** Dona con el total al centro y la leyenda (código, casos y %) a la derecha. */
function dona(datos: Morbilidad, ancho: number): string {
  const porciones = datos.filas.slice(0, MAXIMO_PORCIONES);
  // Sobre el total real: también cuenta los diagnósticos que no entran en el ranking
  const otros = datos.totalPrimeras - porciones.reduce((s, f) => s + f.casos, 0);
  const partes = [
    ...porciones.map((f, i) => ({ nombre: f.codigo, valor: f.casos, color: COLORES[i]! })),
    ...(otros > 0 ? [{ nombre: 'Otros', valor: otros, color: COLOR_OTROS }] : []),
  ];

  const radio = 46;
  const grosor = 16;
  const alto = 112;
  const cx = 58;
  const cy = alto / 2;
  const punto = (r: number, fraccion: number) => {
    const angulo = fraccion * 2 * Math.PI - Math.PI / 2;
    return `${(cx + r * Math.cos(angulo)).toFixed(2)} ${(cy + r * Math.sin(angulo)).toFixed(2)}`;
  };

  let acumulado = 0;
  const arcos = partes.map(({ valor, color }) => {
    const desde = acumulado / datos.totalPrimeras;
    acumulado += valor;
    const hasta = acumulado / datos.totalPrimeras;
    // Un arco no puede dar la vuelta completa: un único diagnóstico se dibuja como círculo
    if (partes.length === 1) {
      return `<circle cx="${cx}" cy="${cy}" r="${radio - grosor / 2}" fill="none" stroke="${color}" stroke-width="${grosor}"/>`;
    }
    const grande = hasta - desde > 0.5 ? 1 : 0;
    const interior = radio - grosor;
    return (
      `<path d="M ${punto(radio, desde)} A ${radio} ${radio} 0 ${grande} 1 ${punto(radio, hasta)} ` +
      `L ${punto(interior, hasta)} A ${interior} ${interior} 0 ${grande} 0 ${punto(interior, desde)} Z" ` +
      `fill="${color}" stroke="#FFFFFF" stroke-width="1"/>`
    );
  });

  const xLeyenda = 128;
  const yLeyenda = cy - (partes.length * 14) / 2;
  return svg(ancho, alto, [
    ...arcos,
    texto(cx, cy + 2, String(datos.totalPrimeras), { tamano: 13, ancla: 'middle', negrita: true }),
    texto(cx, cy + 11, 'Casos', { ancla: 'middle', color: COLOR.gris }),
    ...partes.flatMap(({ nombre, valor, color }, i) => {
      const y = yLeyenda + i * 14;
      return [
        `<rect x="${xLeyenda}" y="${y + 3}" width="7" height="7" fill="${color}"/>`,
        texto(xLeyenda + 12, y + 9, nombre, { negrita: true }),
        texto(xLeyenda + 64, y + 9, String(valor), { ancla: 'end' }),
        texto(xLeyenda + 106, y + 9, textoPorcentaje(porcentajeDe(valor, datos.totalPrimeras)), {
          ancla: 'end',
        }),
      ];
    }),
  ]);
}

/** Barras y dona lado a lado; nada si el período no tiene casos. */
export function graficosMorbilidad(datos: Morbilidad, ancho: number): Content[] {
  if (!datos.totalPrimeras || !datos.filas.length) return [];
  const mitad = (ancho - SEPARACION) / 2;
  const tarjeta = (titulo: string, dibujo: string) => ({
    width: mitad,
    stack: [{ text: titulo, bold: true, fontSize: 8.25, marginBottom: 6 }, { svg: dibujo }],
  });
  return [
    {
      columns: [
        tarjeta(
          datos.filas.length > MAXIMO_BARRAS
            ? `Casos por diagnóstico (los ${MAXIMO_BARRAS} más frecuentes)`
            : 'Casos por diagnóstico',
          barras(datos.filas.slice(0, MAXIMO_BARRAS), mitad),
        ),
        tarjeta('Distribución de los casos', dona(datos, mitad)),
      ],
      columnGap: SEPARACION,
      margin: [0, 4, 0, 12],
      unbreakable: true,
    },
  ];
}
