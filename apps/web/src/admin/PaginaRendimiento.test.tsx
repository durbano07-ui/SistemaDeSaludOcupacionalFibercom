import type { Recursos, Rendimiento, RutaRendimiento } from '@smo/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderizarEn, USUARIO_ADMIN } from '../test/renderizar';

// La librería de gráficos no hace falta aquí (y jsdom no la dibuja): basta un marcador
vi.mock('../componentes/graficos/GraficoCarbon', () => ({
  default: () => <div data-testid="grafico" />,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

/** La página se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };

const punto = (minuto: number, otros: Partial<Rendimiento['serie'][number]> = {}) => ({
  inicio: new Date(Date.UTC(2026, 11, 7, 22, minuto)).toISOString(),
  peticiones: 0,
  promedioMs: null,
  p95Ms: null,
  errores4xx: 0,
  errores5xx: 0,
  ...otros,
});

const rendimiento = (rango: '1h' | '24h'): Rendimiento => ({
  rango,
  peticiones: rango === '1h' ? 120 : 2_880,
  promedioMs: 45.5,
  p95Ms: 210,
  errores4xx: 9,
  errores5xx: 3,
  desde: '2026-12-07T13:00:00.000Z',
  serie: [
    punto(0),
    punto(1, { peticiones: 100, promedioMs: 40, p95Ms: 200, errores4xx: 9 }),
    punto(2, { peticiones: 20, promedioMs: 72.5, p95Ms: 210, errores5xx: 3 }),
  ],
});

const ruta = (
  metodo: string,
  nombre: string | null,
  otros: Partial<RutaRendimiento> = {},
): RutaRendimiento => ({
  metodo,
  ruta: nombre,
  peticiones: 10,
  promedioMs: 20,
  p95Ms: 30,
  maxMs: 40,
  errores4xx: 0,
  errores5xx: 0,
  ...otros,
});

// En el orden de la API: por tiempo total consumido
const RUTAS: RutaRendimiento[] = [
  ruta('GET', '/reportes/gestion', { peticiones: 4, promedioMs: 900, p95Ms: 1_500, maxMs: 2_000 }),
  ruta('GET', '/pacientes', { peticiones: 80, promedioMs: 25 }),
  ruta('POST', '/atenciones', { peticiones: 6, errores5xx: 3 }),
  ruta('GET', null, { peticiones: 9, promedioMs: 2, errores4xx: 9 }),
];

const RECURSOS: Recursos = {
  rango: '1h',
  actual: {
    encendidaS: 3 * 3_600 + 5 * 60,
    versionNode: 'v24.1.0',
    cpuPct: 12.5,
    nucleos: 8,
    cargaSistema: [0.52, 0.4, 0.31],
    memoria: {
      rss: 150 * 1024 ** 2,
      heapUsado: 60 * 1024 ** 2,
      heapTotal: 90 * 1024 ** 2,
      sistemaTotal: 16 * 1024 ** 3,
      sistemaLibre: 4 * 1024 ** 3,
    },
    eventLoop: { p50Ms: 10.1, p99Ms: 20.5, maxMs: 31 },
  },
  serie: [
    {
      inicio: '2026-12-07T22:01:00.000Z',
      cpuPct: 10,
      rss: 140 * 1024 ** 2,
      heapUsado: 55 * 1024 ** 2,
      eventLoopP99Ms: 19,
    },
  ],
};

function abrirRendimiento(rutas: RutaRendimiento[] = RUTAS) {
  return renderizarEn('/admin/rendimiento', {
    usuario: USUARIO_ADMIN,
    respuestas: {
      '/api/v1/admin/estadisticas/rendimiento?rango=1h': () => Response.json(rendimiento('1h')),
      '/api/v1/admin/estadisticas/rendimiento?rango=24h': () => Response.json(rendimiento('24h')),
      '/api/v1/admin/estadisticas/rendimiento/rutas?rango=1h': () =>
        Response.json({ rango: '1h', rutas }),
      '/api/v1/admin/estadisticas/rendimiento/rutas?rango=24h': () =>
        Response.json({ rango: '24h', rutas: rutas.slice(0, 1) }),
      '/api/v1/admin/estadisticas/rendimiento/recursos?rango=1h': () => Response.json(RECURSOS),
      '/api/v1/admin/estadisticas/rendimiento/recursos?rango=24h': () =>
        Response.json({ ...RECURSOS, rango: '24h' }),
    },
  });
}

const tablaRutas = () => screen.findByRole('table', { name: 'Rutas de la API' }, CARGA);
/** Primera columna (método y ruta) de cada fila. */
const rutasMostradas = async () =>
  within(await tablaRutas())
    .getAllByRole('row')
    .slice(1)
    .map((fila) => within(fila).getAllByRole('cell')[0]?.textContent);

const indicador = (titulo: string) =>
  screen.getByText(titulo, { selector: '.smo-indicador__titulo' }).parentElement;

describe('Página Rendimiento', () => {
  it('muestra los indicadores, los gráficos y los datos del servidor', async () => {
    abrirRendimiento();

    await tablaRutas();
    expect(indicador('Peticiones')).toHaveTextContent('1202 por minuto');
    expect(indicador('Tiempo de respuesta')).toHaveTextContent('45,5 msPromedio · p95 210 ms');
    // 12 de 120 peticiones fallaron
    expect(indicador('Respuestas con error')).toHaveTextContent(
      '10 %3 del servidor · 9 del cliente',
    );
    expect(indicador('Memoria de la API')).toHaveTextContent(
      '150 MBCPU 12,5 % · encendida hace 3 h 5 min',
    );
    expect(await screen.findAllByTestId('grafico')).toHaveLength(4);

    const servidor = screen.getByText('Versión de Node.js').closest('dl');
    expect(servidor).toHaveTextContent('Versión de Node.jsv24.1.0');
    expect(servidor).toHaveTextContent('Memoria del equipo en uso12 GB de 16 GB (75 %)');
    expect(servidor).toHaveTextContent('Heap de JavaScript60 MB de 90 MB');
    expect(servidor).toHaveTextContent('p50 10,1 ms · p99 20,5 ms · máximo 31 ms');
  });

  it('lista las rutas, marca las lentas y las que fallan, ordena y filtra', async () => {
    const usuarioEvt = userEvent.setup();
    abrirRendimiento();

    expect(await rutasMostradas()).toEqual([
      'GET/reportes/gestion',
      'GET/pacientes',
      'POST/atenciones',
      'GETRuta inexistente (404)',
    ]);
    const tabla = await tablaRutas();
    expect(within(tabla).getByText('/reportes/gestion').closest('tr')).toHaveTextContent(
      '1.500Lenta',
    );
    expect(within(tabla).getAllByText('Lenta')).toHaveLength(1);
    expect(
      within(within(tabla).getByText('/atenciones').closest('tr')!).getByText('3'),
    ).toHaveClass('smo-rendimiento__falla');

    // Primer clic: de mayor a menor; segundo: al revés; tercero: el orden de la API
    const peticiones = within(tabla).getByRole('button', { name: /Peticiones/ });
    await usuarioEvt.click(peticiones);
    expect((await rutasMostradas())[0]).toBe('GET/pacientes');
    await usuarioEvt.click(peticiones);
    expect((await rutasMostradas())[0]).toBe('GET/reportes/gestion');
    expect((await rutasMostradas())[1]).toBe('POST/atenciones');
    await usuarioEvt.click(peticiones);
    expect((await rutasMostradas())[1]).toBe('GET/pacientes');

    await usuarioEvt.type(screen.getByRole('searchbox', { name: 'Buscar ruta' }), 'post');
    expect(await rutasMostradas()).toEqual(['POST/atenciones']);
    await usuarioEvt.type(screen.getByRole('searchbox', { name: 'Buscar ruta' }), 'zz');
    expect(screen.getByText('Ninguna ruta coincide con «postzz».')).toBeInTheDocument();
  });

  it('cambia a las últimas 24 horas', async () => {
    const usuarioEvt = userEvent.setup();
    const { fetchSimulado } = abrirRendimiento();

    await tablaRutas();
    await usuarioEvt.click(screen.getByRole('tab', { name: 'Últimas 24 horas' }));

    expect(await rutasMostradas()).toEqual(['GET/reportes/gestion']);
    expect(indicador('Peticiones')).toHaveTextContent('2.8802 por minuto');
    expect(fetchSimulado).toHaveBeenCalledWith(
      '/api/v1/admin/estadisticas/rendimiento/recursos?rango=24h',
      expect.anything(),
    );
  });

  it('sin peticiones lo dice en lugar de la tabla', async () => {
    abrirRendimiento([]);
    expect(
      await screen.findByText('Todavía no hay peticiones en la última hora.', {}, CARGA),
    ).toBeInTheDocument();
  });
});
