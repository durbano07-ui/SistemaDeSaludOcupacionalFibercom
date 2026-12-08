import { describe, expect, it } from 'vitest';

import { type Medicion, percentil, RegistroRendimiento } from './registro-rendimiento.js';

/** Una petición GET /pacientes respondida con 200, salvo lo que se cambie. */
const peticion = (duracionMs: number, otros: Partial<Medicion> = {}): Medicion => ({
  duracionMs,
  metodo: 'GET',
  ruta: '/pacientes',
  estado: 200,
  ...otros,
});

describe('percentil', () => {
  it('rango más cercano', () => {
    const valores = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentil(valores, 95)).toBe(95);
    expect(percentil([10], 95)).toBe(10);
    expect(percentil([], 95)).toBeNull();
  });
});

describe('RegistroRendimiento', () => {
  const ahora = Date.UTC(2026, 10, 26, 15, 30, 30);

  it('acumula por minuto: cantidad, promedio y p95; la serie de 1h tiene 60 puntos', () => {
    const registro = new RegistroRendimiento();
    for (const ms of [10, 20, 30, 40]) registro.registrar(peticion(ms), ahora);
    registro.registrar(peticion(100), ahora - 60_000);

    const r = registro.resumen('1h', ahora);
    expect(r).toMatchObject({ rango: '1h', peticiones: 5, promedioMs: 40, p95Ms: 100 });
    expect(r.serie).toHaveLength(60);
    expect(r.serie.at(-1)).toMatchObject({ peticiones: 4, promedioMs: 25, p95Ms: 40 });
    expect(r.serie.at(-2)).toMatchObject({ peticiones: 1, promedioMs: 100 });
    expect(r.serie[0]).toMatchObject({ peticiones: 0, promedioMs: null, p95Ms: null });
  });

  it('24h agrupa en 96 puntos de 15 minutos y descarta lo de hace más de 24 h', () => {
    const registro = new RegistroRendimiento();
    registro.registrar(peticion(50), ahora - 25 * 3_600_000);
    registro.registrar(peticion(70), ahora - 2 * 3_600_000);
    registro.registrar(peticion(90), ahora);

    const r = registro.resumen('24h', ahora);
    expect(r.serie).toHaveLength(96);
    expect(r.peticiones).toBe(2);
    expect(r.promedioMs).toBe(80);
  });
});

describe('Caja blanca · RegistroRendimiento.registrar — muestreo de reservorio', () => {
  it('pasadas las 2000 muestras del minuto sigue contando todo, pero guarda como máximo 2000', () => {
    const registro = new RegistroRendimiento();
    const ahora = Date.UTC(2026, 10, 26, 15, 0, 10);
    for (let i = 0; i < 2_500; i++) registro.registrar(peticion(i < 2_000 ? 10 : 1_000), ahora);

    const r = registro.resumen('1h', ahora);
    // Cantidad y promedio son exactos aunque se muestree para el percentil
    expect(r.peticiones).toBe(2_500);
    expect(r.promedioMs).toBe(208);
    expect(r.p95Ms === 10 || r.p95Ms === 1_000).toBe(true);
  });
});

describe('Caja blanca · RegistroRendimiento.resumen — sin peticiones', () => {
  it('sin datos el promedio y el p95 son null (no 0)', () => {
    const r = new RegistroRendimiento().resumen('24h');
    expect(r).toMatchObject({ peticiones: 0, promedioMs: null, p95Ms: null });
  });
});

describe('RegistroRendimiento · errores y rutas', () => {
  const ahora = Date.UTC(2026, 11, 7, 17, 30, 30);

  it('cuenta los 4xx y los 5xx en el total y en su punto de la serie', () => {
    const registro = new RegistroRendimiento();
    registro.registrar(peticion(10, { estado: 201 }), ahora);
    registro.registrar(peticion(10, { estado: 401 }), ahora);
    registro.registrar(peticion(10, { estado: 404 }), ahora);
    registro.registrar(peticion(10, { estado: 500 }), ahora - 60_000);

    const r = registro.resumen('1h', ahora);
    expect(r).toMatchObject({ peticiones: 4, errores4xx: 2, errores5xx: 1 });
    expect(r.serie.at(-1)).toMatchObject({ errores4xx: 2, errores5xx: 0 });
    expect(r.serie.at(-2)).toMatchObject({ errores4xx: 0, errores5xx: 1 });
  });

  it('agrupa por método y ruta, junta los minutos y ordena por tiempo total', () => {
    const registro = new RegistroRendimiento();
    // GET /pacientes: 3 rápidas en dos minutos distintos (60 ms en total)
    registro.registrar(peticion(10), ahora);
    registro.registrar(peticion(20), ahora);
    registro.registrar(peticion(30), ahora - 5 * 60_000);
    // POST /pacientes: una lenta que falla (300 ms)
    registro.registrar(peticion(300, { metodo: 'POST', estado: 500 }), ahora);
    // Ruta inexistente
    registro.registrar(peticion(1, { ruta: null, estado: 404 }), ahora);
    // Fuera de la última hora: no cuenta en 1h
    registro.registrar(peticion(5_000, { ruta: '/reportes/gestion' }), ahora - 2 * 3_600_000);

    const { rutas } = registro.rutas('1h', ahora);
    expect(rutas).toEqual([
      {
        metodo: 'POST',
        ruta: '/pacientes',
        peticiones: 1,
        promedioMs: 300,
        p95Ms: 300,
        maxMs: 300,
        errores4xx: 0,
        errores5xx: 1,
      },
      {
        metodo: 'GET',
        ruta: '/pacientes',
        peticiones: 3,
        promedioMs: 20,
        p95Ms: 30,
        maxMs: 30,
        errores4xx: 0,
        errores5xx: 0,
      },
      {
        metodo: 'GET',
        ruta: null,
        peticiones: 1,
        promedioMs: 1,
        p95Ms: 1,
        maxMs: 1,
        errores4xx: 1,
        errores5xx: 0,
      },
    ]);

    // En 24 h sí aparece la de hace dos horas, y es la que más tiempo consumió
    expect(registro.rutas('24h', ahora).rutas[0]).toMatchObject({
      ruta: '/reportes/gestion',
      maxMs: 5_000,
    });
  });

  it('sin peticiones no hay rutas', () => {
    expect(new RegistroRendimiento().rutas('24h').rutas).toEqual([]);
  });
});
