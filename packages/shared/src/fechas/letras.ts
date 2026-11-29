// Números y fechas escritos en letras (español), para documentos como el certificado médico.

const UNIDADES = [
  'cero',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
];
const DECENAS = [
  '',
  '',
  '',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
];
const CENTENAS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
];

export const MESES_EN_LETRAS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

function hastaCien(n: number): string {
  if (n < 30) return UNIDADES[n]!;
  const decena = DECENAS[Math.floor(n / 10)]!;
  return n % 10 === 0 ? decena : `${decena} y ${UNIDADES[n % 10]}`;
}

function hastaMil(n: number): string {
  if (n === 100) return 'cien';
  if (n < 100) return hastaCien(n);
  const resto = n % 100;
  const centena = CENTENAS[Math.floor(n / 100)]!;
  return resto === 0 ? centena : `${centena} ${hastaCien(resto)}`;
}

/** Entero de 0 a 999 999 en letras: 2 → "dos", 2026 → "dos mil veintiséis". */
export function numeroEnLetras(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999) {
    throw new RangeError('Número fuera de rango para escribirlo en letras');
  }
  if (n < 1000) return hastaMil(n);
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  const parteMiles =
    miles === 1
      ? 'mil'
      : `${hastaMil(miles)
          .replace(/veintiuno$/, 'veintiún')
          .replace(/uno$/, 'un')} mil`;
  return resto === 0 ? parteMiles : `${parteMiles} ${hastaMil(resto)}`;
}

/** 'YYYY-MM-DD' en letras: '2026-11-26' → "veintiséis de noviembre de dos mil veintiséis". */
export function fechaEnLetras(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const textoDia = dia === 1 ? 'primero' : numeroEnLetras(dia!);
  return `${textoDia} de ${MESES_EN_LETRAS[mes! - 1]} de ${numeroEnLetras(anio!)}`;
}
