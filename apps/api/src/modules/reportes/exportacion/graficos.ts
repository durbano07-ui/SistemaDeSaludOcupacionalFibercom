import { porcentajeDe } from '@smo/shared';

import { COLOR } from '../../../common/pdf/bloques.js';
import type { Content } from '../../../common/pdf/tipos.js';
import { textoPorcentaje } from './comun.js';

// Gráficos de los reportes en PDF, en SVG, con los colores de la web (paleta.ts).

export const SEPARACION = 16;

const escapar = (texto: string) =>
  texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const recortar = (texto: string, maximo: number) =>
  texto.length > maximo ? `${texto.slice(0, maximo - 1).trimEnd()}…` : texto;

export const texto = (
  x: number,
  y: number,
  contenido: string,
  { tamano = 6.5, ancla = 'start', color = COLOR.negro, negrita = false } = {},
) =>
  `<text x="${x}" y="${y}" font-family="Roboto" font-size="${tamano}" text-anchor="${ancla}" ` +
  `fill="${color}"${negrita ? ' font-weight="bold"' : ''}>${escapar(contenido)}</text>`;

export const svg = (ancho: number, alto: number, partes: string[]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" ` +
  `viewBox="0 0 ${ancho} ${alto}">${partes.join('')}</svg>`;

/** Barras horizontales, en el orden dado, con el valor (o su `etiqueta`) al final. */
export function barras(
  filas: { nombre: string; valor: number; etiqueta?: string }[],
  ancho: number,
  maximo = Math.max(1, ...filas.map((f) => f.valor)),
): string {
  const paso = 15;
  const inicio = 108;
  const largo = ancho - inicio - (filas.some((f) => f.etiqueta) ? 36 : 22);
  const alto = Math.max(filas.length * paso, 20);
  return svg(ancho, alto, [
    ...filas.flatMap((f, i) => {
      const y = i * paso;
      const w = (largo * f.valor) / maximo;
      return [
        texto(inicio - 5, y + 9.8, recortar(f.nombre, 30), { ancla: 'end' }),
        `<rect x="${inicio}" y="${y + 2.5}" width="${w}" height="10" fill="${COLOR.rojo}"/>`,
        texto(inicio + w + 4, y + 9.8, f.etiqueta ?? String(f.valor), { negrita: true }),
      ];
    }),
    `<line x1="${inicio}" y1="0" x2="${inicio}" y2="${alto}" stroke="${COLOR.grisClaro}" stroke-width="0.75"/>`,
  ]);
}

/** Dona con el total al centro y la leyenda (nombre, valor y %) a la derecha. */
export function dona(
  partes: { nombre: string; valor: number; color: string }[],
  total: number,
  unidad: string,
  ancho: number,
): string {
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
    const desde = acumulado / total;
    acumulado += valor;
    const hasta = acumulado / total;
    // Un arco no puede dar la vuelta completa: una única parte se dibuja como círculo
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
    texto(cx, cy + 2, String(total), { tamano: 13, ancla: 'middle', negrita: true }),
    texto(cx, cy + 11, unidad, { ancla: 'middle', color: COLOR.gris }),
    ...partes.flatMap(({ nombre, valor, color }, i) => {
      const y = yLeyenda + i * 14;
      return [
        `<rect x="${xLeyenda}" y="${y + 3}" width="7" height="7" fill="${color}"/>`,
        texto(xLeyenda + 12, y + 9, nombre, { negrita: true }),
        texto(xLeyenda + 64, y + 9, String(valor), { ancla: 'end' }),
        texto(xLeyenda + 106, y + 9, textoPorcentaje(porcentajeDe(valor, total)), {
          ancla: 'end',
        }),
      ];
    }),
  ]);
}

/** Columnas de los 12 meses; cada una apila sus valores, de abajo hacia arriba. */
export function columnas(
  grupos: { nombre: string; valores: number[] }[],
  series: { nombre: string; color: string }[],
  ancho: number,
): string {
  const alto = 112;
  const base = alto - (series.length > 1 ? 26 : 12);
  const techo = 12;
  const paso = ancho / grupos.length;
  const suma = (valores: number[]) => valores.reduce((s, v) => s + v, 0);
  const maximo = Math.max(1, ...grupos.map((g) => suma(g.valores)));
  return svg(ancho, alto, [
    ...grupos.flatMap((g, i) => {
      const centro = i * paso + paso / 2;
      let y = base;
      const tramos = g.valores.map((v, s) => {
        const h = ((base - techo) * v) / maximo;
        y -= h;
        return v > 0
          ? `<rect x="${centro - paso * 0.32}" y="${y}" width="${paso * 0.64}" height="${h}" fill="${series[s]!.color}"/>`
          : '';
      });
      const total = suma(g.valores);
      return [
        ...tramos,
        total > 0 ? texto(centro, y - 3, String(total), { ancla: 'middle', negrita: true }) : '',
        texto(centro, base + 9, g.nombre, { ancla: 'middle' }),
      ];
    }),
    `<line x1="0" y1="${base}" x2="${ancho}" y2="${base}" stroke="${COLOR.grisClaro}" stroke-width="0.75"/>`,
    ...(series.length > 1
      ? series.flatMap((s, i) => [
          `<rect x="${i * 60}" y="${alto - 9}" width="7" height="7" fill="${s.color}"/>`,
          texto(i * 60 + 11, alto - 3, s.nombre),
        ])
      : []),
  ]);
}

/** Dos gráficos con su título, lado a lado. */
export function parDeGraficos(
  ancho: number,
  pares: [titulo: string, dibujo: (ancho: number) => string][],
): Content {
  const mitad = (ancho - SEPARACION) / 2;
  return {
    columns: pares.map(([titulo, dibujo]) => ({
      width: mitad,
      stack: [
        { text: titulo, bold: true, fontSize: 8.25, marginBottom: 6 },
        { svg: dibujo(mitad) },
      ],
    })),
    columnGap: SEPARACION,
    margin: [0, 4, 0, 12],
    unbreakable: true,
  };
}
