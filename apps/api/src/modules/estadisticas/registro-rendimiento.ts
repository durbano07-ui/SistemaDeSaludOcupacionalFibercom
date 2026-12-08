import { Injectable } from '@nestjs/common';
import type { RangoRendimiento, Rendimiento, RutaRendimiento, RutasRendimiento } from '@smo/shared';

const MINUTO = 60_000;
const VENTANA_MINUTOS = 24 * 60;
/** Muestras por minuto para el percentil 95 (si llegan más, se reemplazan al azar). */
const MAX_MUESTRAS = 2_000;
/** Lo mismo, pero por ruta: hay decenas de rutas y se guardan 24 h. */
const MAX_MUESTRAS_RUTA = 200;

/** Una petición ya respondida. */
export interface Medicion {
  duracionMs: number;
  metodo: string;
  /** Patrón de la ruta (p. ej. /usuarios/:id); null si no correspondía a ninguna (404). */
  ruta: string | null;
  /** Código HTTP de la respuesta. */
  estado: number;
}

interface Acumulado {
  cantidad: number;
  sumaMs: number;
  maxMs: number;
  errores4xx: number;
  errores5xx: number;
  muestras: number[];
}

interface Minuto extends Acumulado {
  /** Por "MÉTODO ruta". */
  rutas: Map<string, Acumulado & { metodo: string; ruta: string | null }>;
}

const vacio = (): Acumulado => ({
  cantidad: 0,
  sumaMs: 0,
  maxMs: 0,
  errores4xx: 0,
  errores5xx: 0,
  muestras: [],
});

/** Percentil p (0–100) por el método del rango más cercano. */
export function percentil(valores: readonly number[], p: number): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const posicion = Math.ceil((p / 100) * ordenados.length) - 1;
  return ordenados[Math.min(Math.max(posicion, 0), ordenados.length - 1)]!;
}

const redondear = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** Suma una medición a un acumulado, con muestreo de reservorio para el percentil. */
function acumular(destino: Acumulado, { duracionMs, estado }: Medicion, maxMuestras: number) {
  destino.cantidad++;
  destino.sumaMs += duracionMs;
  destino.maxMs = Math.max(destino.maxMs, duracionMs);
  if (estado >= 500) destino.errores5xx++;
  else if (estado >= 400) destino.errores4xx++;
  if (destino.muestras.length < maxMuestras) {
    destino.muestras.push(duracionMs);
  } else {
    // Cada petición tiene la misma probabilidad de quedar en la muestra
    const indice = Math.floor(Math.random() * destino.cantidad);
    if (indice < maxMuestras) destino.muestras[indice] = duracionMs;
  }
}

/** Junta acumulados de varios minutos. */
function sumar(destino: Acumulado, origen: Acumulado) {
  destino.cantidad += origen.cantidad;
  destino.sumaMs += origen.sumaMs;
  destino.maxMs = Math.max(destino.maxMs, origen.maxMs);
  destino.errores4xx += origen.errores4xx;
  destino.errores5xx += origen.errores5xx;
  destino.muestras.push(...origen.muestras);
}

/** Puntos de la serie y minutos por punto: 1h en puntos de 1 minuto; 24h, de 15 minutos. */
export const PUNTOS_SERIE = { '1h': [60, 1], '24h': [96, 15] } as const satisfies Record<
  RangoRendimiento,
  readonly [number, number]
>;

/**
 * Tiempos de respuesta de la API, acumulados EN MEMORIA por minuto durante las últimas 24 h,
 * en total y por ruta. Se pierden si se reinicia la API (no hay tabla para esto).
 */
@Injectable()
export class RegistroRendimiento {
  private readonly minutos = new Map<number, Minuto>();
  private readonly inicio = Date.now();

  registrar(medicion: Medicion, ahora = Date.now()): void {
    const clave = Math.floor(ahora / MINUTO);
    let minuto = this.minutos.get(clave);
    if (!minuto) {
      minuto = { ...vacio(), rutas: new Map() };
      this.minutos.set(clave, minuto);
      this.limpiar(clave);
    }
    acumular(minuto, medicion, MAX_MUESTRAS);

    const claveRuta = `${medicion.metodo} ${medicion.ruta ?? ''}`;
    let ruta = minuto.rutas.get(claveRuta);
    if (!ruta) {
      ruta = { ...vacio(), metodo: medicion.metodo, ruta: medicion.ruta };
      minuto.rutas.set(claveRuta, ruta);
    }
    acumular(ruta, medicion, MAX_MUESTRAS_RUTA);
  }

  private limpiar(claveActual: number): void {
    for (const clave of this.minutos.keys()) {
      if (clave <= claveActual - VENTANA_MINUTOS) this.minutos.delete(clave);
    }
  }

  /** Primer minuto del rango y minutos por punto. */
  private ventana(rango: RangoRendimiento, ahora: number) {
    const [puntos, tamano] = PUNTOS_SERIE[rango];
    const ultimo = Math.floor(ahora / MINUTO);
    return { puntos, tamano, primero: ultimo - puntos * tamano + 1, ultimo };
  }

  /** Resumen y serie en el tiempo. */
  resumen(rango: RangoRendimiento, ahora = Date.now()): Rendimiento {
    const { puntos, tamano, primero } = this.ventana(rango, ahora);
    const total = vacio();
    const serie = Array.from({ length: puntos }, (_, i) => {
      const desde = primero + i * tamano;
      const punto = vacio();
      for (let m = desde; m < desde + tamano; m++) {
        const minuto = this.minutos.get(m);
        if (minuto) sumar(punto, minuto);
      }
      sumar(total, punto);
      return {
        inicio: new Date(desde * MINUTO).toISOString(),
        peticiones: punto.cantidad,
        promedioMs: redondear(punto.cantidad ? punto.sumaMs / punto.cantidad : null),
        p95Ms: redondear(percentil(punto.muestras, 95)),
        errores4xx: punto.errores4xx,
        errores5xx: punto.errores5xx,
      };
    });

    return {
      rango,
      peticiones: total.cantidad,
      promedioMs: redondear(total.cantidad ? total.sumaMs / total.cantidad : null),
      p95Ms: redondear(percentil(total.muestras, 95)),
      errores4xx: total.errores4xx,
      errores5xx: total.errores5xx,
      desde: new Date(this.inicio).toISOString(),
      serie,
    };
  }

  /** Cada ruta usada en el rango, de la que más tiempo total consumió a la que menos. */
  rutas(rango: RangoRendimiento, ahora = Date.now()): RutasRendimiento {
    const { primero, ultimo } = this.ventana(rango, ahora);
    const porRuta = new Map<string, Acumulado & { metodo: string; ruta: string | null }>();
    for (let m = primero; m <= ultimo; m++) {
      for (const [clave, datos] of this.minutos.get(m)?.rutas ?? []) {
        let destino = porRuta.get(clave);
        if (!destino) {
          destino = { ...vacio(), metodo: datos.metodo, ruta: datos.ruta };
          porRuta.set(clave, destino);
        }
        sumar(destino, datos);
      }
    }

    const rutas = [...porRuta.values()]
      .sort((a, b) => b.sumaMs - a.sumaMs)
      .map((r): RutaRendimiento => ({
        metodo: r.metodo,
        ruta: r.ruta,
        peticiones: r.cantidad,
        promedioMs: redondear(r.sumaMs / r.cantidad),
        p95Ms: redondear(percentil(r.muestras, 95)),
        maxMs: redondear(r.maxMs),
        errores4xx: r.errores4xx,
        errores5xx: r.errores5xx,
      }));
    return { rango, rutas };
  }
}
