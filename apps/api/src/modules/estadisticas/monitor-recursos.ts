import os from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';

import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { RangoRendimiento, Recursos } from '@smo/shared';

import { PUNTOS_SERIE } from './registro-rendimiento.js';

const MINUTO = 60_000;

type Histograma = ReturnType<typeof monitorEventLoopDelay>;
const VENTANA_MINUTOS = 24 * 60;

/** Lo que se guarda de cada minuto. */
export interface MuestraRecursos {
  cpuPct: number;
  rss: number;
  heapUsado: number;
  eventLoopP99Ms: number | null;
}

/** El histograma da nanosegundos; NaN o 0 si todavía no midió nada. */
const aMs = (ns: number) => (Number.isFinite(ns) && ns > 0 ? Math.round(ns / 1e4) / 100 : null);
const redondear = (n: number) => Math.round(n * 10) / 10;
const promedio = (valores: number[]) =>
  valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;

/**
 * Recursos del proceso de la API: CPU, memoria y retraso del event loop. Toma una muestra
 * por minuto y guarda las de las últimas 24 h EN MEMORIA (se pierden al reiniciar la API).
 */
@Injectable()
export class MonitorRecursos implements OnModuleInit, OnModuleDestroy {
  private readonly muestras = new Map<number, MuestraRecursos>();
  private histograma: Histograma | null = null;
  private temporizador: NodeJS.Timeout | null = null;
  private ultimaCpu = process.cpuUsage();
  private ultimaHora = process.hrtime.bigint();
  /** CPU del último minuto completo (null hasta la primera muestra). */
  private cpuPct: number | null = null;

  onModuleInit(): void {
    this.histograma = monitorEventLoopDelay({ resolution: 20 });
    this.histograma.enable();
    this.temporizador = setInterval(() => this.muestrear(), MINUTO);
    // Que el temporizador no impida cerrar la API (ni las pruebas)
    this.temporizador.unref();
  }

  onModuleDestroy(): void {
    if (this.temporizador) clearInterval(this.temporizador);
    this.histograma?.disable();
  }

  /** Toma la muestra del minuto y reinicia las medidas de CPU y event loop. */
  muestrear(ahora = Date.now()): MuestraRecursos {
    const cpu = process.cpuUsage(this.ultimaCpu);
    const hora = process.hrtime.bigint();
    const transcurridoUs = Number(hora - this.ultimaHora) / 1_000;
    this.ultimaCpu = process.cpuUsage();
    this.ultimaHora = hora;
    this.cpuPct =
      transcurridoUs > 0 ? redondear(((cpu.user + cpu.system) / transcurridoUs) * 100) : 0;

    const memoria = process.memoryUsage();
    const muestra: MuestraRecursos = {
      cpuPct: this.cpuPct,
      rss: memoria.rss,
      heapUsado: memoria.heapUsed,
      eventLoopP99Ms: aMs(this.histograma?.percentile(99) ?? Number.NaN),
    };
    this.histograma?.reset();
    this.guardar(muestra, ahora);
    return muestra;
  }

  /** Guarda la muestra de un minuto y descarta las de hace más de 24 h. */
  guardar(muestra: MuestraRecursos, ahora = Date.now()): void {
    const clave = Math.floor(ahora / MINUTO);
    this.muestras.set(clave, muestra);
    for (const anterior of this.muestras.keys()) {
      if (anterior <= clave - VENTANA_MINUTOS) this.muestras.delete(anterior);
    }
  }

  /** Estado actual y serie: 1h en puntos de 1 minuto; 24h, el promedio de cada 15 minutos. */
  recursos(rango: RangoRendimiento, ahora = Date.now()): Recursos {
    const [puntos, tamano] = PUNTOS_SERIE[rango];
    const primero = Math.floor(ahora / MINUTO) - puntos * tamano + 1;
    const serie = Array.from({ length: puntos }, (_, i) => {
      const desde = primero + i * tamano;
      const delIntervalo = Array.from({ length: tamano }, (_, m) =>
        this.muestras.get(desde + m),
      ).filter((m) => m !== undefined);
      const p99 = delIntervalo.flatMap((m) =>
        m.eventLoopP99Ms === null ? [] : [m.eventLoopP99Ms],
      );
      const media = (campo: 'cpuPct' | 'rss' | 'heapUsado') => {
        const valor = promedio(delIntervalo.map((m) => m[campo]));
        return valor === null ? null : campo === 'cpuPct' ? redondear(valor) : Math.round(valor);
      };
      return {
        inicio: new Date(desde * MINUTO).toISOString(),
        cpuPct: media('cpuPct'),
        rss: media('rss'),
        heapUsado: media('heapUsado'),
        eventLoopP99Ms: p99.length ? Math.max(...p99) : null,
      };
    });

    const memoria = process.memoryUsage();
    const carga = os.loadavg();
    return {
      rango,
      actual: {
        encendidaS: Math.round(process.uptime()),
        versionNode: process.version,
        cpuPct: this.cpuPct,
        nucleos: os.availableParallelism(),
        cargaSistema: [
          redondear(carga[0] ?? 0),
          redondear(carga[1] ?? 0),
          redondear(carga[2] ?? 0),
        ],
        memoria: {
          rss: memoria.rss,
          heapUsado: memoria.heapUsed,
          heapTotal: memoria.heapTotal,
          sistemaTotal: os.totalmem(),
          sistemaLibre: os.freemem(),
        },
        eventLoop: {
          p50Ms: aMs(this.histograma?.percentile(50) ?? Number.NaN),
          p99Ms: aMs(this.histograma?.percentile(99) ?? Number.NaN),
          maxMs: aMs(this.histograma?.max ?? Number.NaN),
        },
      },
      serie,
    };
  }
}
