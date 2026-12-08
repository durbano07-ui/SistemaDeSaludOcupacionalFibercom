import { afterEach, describe, expect, it } from 'vitest';

import { MonitorRecursos } from './monitor-recursos.js';

describe('MonitorRecursos', () => {
  const ahora = Date.UTC(2026, 11, 7, 17, 30, 30);
  const muestra = (cpuPct: number, rss: number, eventLoopP99Ms: number | null = 5) => ({
    cpuPct,
    rss,
    heapUsado: rss / 2,
    eventLoopP99Ms,
  });
  let monitor: MonitorRecursos;

  afterEach(() => monitor.onModuleDestroy());

  it('1h: una muestra por minuto; sin muestra el punto queda en null', () => {
    monitor = new MonitorRecursos();
    monitor.guardar(muestra(20, 100), ahora);
    monitor.guardar(muestra(40, 300), ahora - 60_000);

    const { serie } = monitor.recursos('1h', ahora);
    expect(serie).toHaveLength(60);
    expect(serie.at(-1)).toMatchObject({ cpuPct: 20, rss: 100, heapUsado: 50, eventLoopP99Ms: 5 });
    expect(serie.at(-2)).toMatchObject({ cpuPct: 40, rss: 300 });
    expect(serie[0]).toMatchObject({
      cpuPct: null,
      rss: null,
      heapUsado: null,
      eventLoopP99Ms: null,
    });
  });

  it('24h: promedia cada 15 minutos, toma el peor p99 y descarta lo de hace más de 24 h', () => {
    monitor = new MonitorRecursos();
    monitor.guardar(muestra(90, 999), ahora - 25 * 3_600_000);
    // Las dos caen en el mismo intervalo de 15 minutos (el último)
    monitor.guardar(muestra(10, 100, 3), ahora);
    monitor.guardar(muestra(30, 200, 12), ahora - 60_000);

    const { serie } = monitor.recursos('24h', ahora);
    expect(serie).toHaveLength(96);
    expect(serie.at(-1)).toMatchObject({ cpuPct: 20, rss: 150, eventLoopP99Ms: 12 });
    expect(serie.filter((p) => p.cpuPct !== null)).toHaveLength(1);
  });

  it('muestrear mide el proceso real y el estado actual trae memoria y sistema', () => {
    monitor = new MonitorRecursos();
    monitor.onModuleInit();
    const tomada = monitor.muestrear(ahora);
    expect(tomada.cpuPct).toBeGreaterThanOrEqual(0);
    expect(tomada.rss).toBeGreaterThan(0);

    const { actual, serie } = monitor.recursos('1h', ahora);
    expect(serie.at(-1)?.rss).toBe(tomada.rss);
    expect(actual.cpuPct).toBe(tomada.cpuPct);
    expect(actual.versionNode).toMatch(/^v\d+/);
    expect(actual.nucleos).toBeGreaterThan(0);
    expect(actual.memoria.sistemaTotal).toBeGreaterThan(actual.memoria.sistemaLibre);
    expect(actual.memoria.heapUsado).toBeLessThanOrEqual(actual.memoria.heapTotal);
  });
});
