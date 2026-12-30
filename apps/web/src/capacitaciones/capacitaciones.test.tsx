import {
  calcularPlanAnual,
  calcularReporteCapacitaciones,
  type CalificacionesCapacitaciones,
  type Capacitacion,
} from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problema, renderizarEn, USUARIO_MEDICO } from '../test/renderizar';

// jsdom no implementa las transformaciones SVG que usa Carbon Charts
vi.mock('../componentes/graficos/GraficoCarbon', () => ({ default: () => null }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** La pantalla se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };
const LISTA_DICIEMBRE = '/api/v1/capacitaciones?anio=2026&mes=12';

const capacitacion = (id: number, cambios: Partial<Capacitacion> = {}): Capacitacion => ({
  id,
  fecha: '2026-12-10',
  hora: '14:30',
  tema: 'Uso de EPP en altura',
  duracionMinutos: 90,
  detalle: null,
  matriculados: 14,
  asistieron: null,
  registradoPor: 'Carlos Andrés Ficticio Médico',
  registradoEn: '2026-12-10T15:00:00.000Z',
  moodle: { estado: 'no_configurado', url: null },
  avisos: [],
  ...cambios,
});

function abrir(respuestas = {}, ruta = '/medico/capacitaciones?anio=2026&mes=12') {
  return renderizarEn(ruta, {
    usuario: USUARIO_MEDICO,
    respuestas: {
      [LISTA_DICIEMBRE]: () =>
        Response.json([
          capacitacion(1),
          capacitacion(2, {
            fecha: '2026-12-03',
            tema: 'Pausas activas',
            duracionMinutos: 30,
            matriculados: 8,
            detalle: 'Ejercicios de estiramiento',
          }),
        ]),
      '/api/v1/capacitaciones/1/anexos': () => Response.json([]),
      '/api/v1/capacitaciones/1/temas': () =>
        Response.json([
          { id: 11, titulo: 'Uso del arnés', descripcion: null, materiales: 2, actividades: 1 },
          { id: 12, titulo: 'Rescate', descripcion: 'Práctica', materiales: 0, actividades: 0 },
        ]),
      ...respuestas,
    },
  });
}

describe('Otras funciones', () => {
  it('muestra los módulos, marca el actual y lleva al otro', async () => {
    const usuario = userEvent.setup();
    const { router } = renderizarEn('/medico/capacitaciones?anio=2026&mes=12', {
      usuario: USUARIO_MEDICO,
      respuestas: { [LISTA_DICIEMBRE]: () => Response.json([]) },
    });

    await usuario.click(await screen.findByRole('button', { name: 'Otras funciones' }, CARGA));
    const panel = await screen.findByRole('list', { name: 'Otras funciones' });
    expect(
      within(panel)
        .getAllByRole('link')
        .map((e) => e.textContent),
    ).toEqual(['Atenciones', 'Capacitaciones']);
    expect(within(panel).getByRole('link', { name: 'Capacitaciones' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(panel).getByRole('link', { name: 'Atenciones' })).not.toHaveAttribute(
      'aria-current',
    );

    await usuario.click(within(panel).getByRole('link', { name: 'Atenciones' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/medico'));
  });

  it('en Reportes marca Atenciones; sin permisos de atención solo ofrece Capacitaciones', async () => {
    const usuario = userEvent.setup();
    const reportes = renderizarEn('/medico/reportes', {
      usuario: USUARIO_MEDICO,
      respuestas: { '/api/v1/reportes/opciones': () => Response.json({ bases: [], cargos: [] }) },
    });
    await usuario.click(await screen.findByRole('button', { name: 'Otras funciones' }, CARGA));
    expect(
      within(await screen.findByRole('list', { name: 'Otras funciones' })).getByRole('link', {
        name: 'Atenciones',
      }),
    ).toHaveAttribute('aria-current', 'page');
    reportes.unmount();

    renderizarEn('/medico/capacitaciones?anio=2026&mes=12', {
      usuario: { ...USUARIO_MEDICO, rol: { codigo: 'apoyo', nombre: 'Apoyo' }, permisos: [] },
      respuestas: { [LISTA_DICIEMBRE]: () => Response.json([]) },
    });

    await usuario.click(await screen.findByRole('button', { name: 'Otras funciones' }, CARGA));
    const panel = await screen.findByRole('list', { name: 'Otras funciones' });
    expect(
      within(panel)
        .getAllByRole('link')
        .map((e) => e.textContent),
    ).toEqual(['Capacitaciones']);
  });
});

describe('Pantalla Capacitaciones', () => {
  // Las de diciembre aún no empiezan (solo se simula la fecha, no los temporizadores)
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T17:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lista las capacitaciones del mes con sus opciones', async () => {
    abrir();

    const tabla = await screen.findByRole(
      'table',
      { name: 'Capacitaciones de Diciembre 2026' },
      CARGA,
    );
    expect(
      within(tabla)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual([
      'Fecha y hora',
      'Tema',
      'Duración',
      'Número de participantes',
      'Asistencia',
      'Opciones',
    ]);
    const fila = within(tabla).getByText('Uso de EPP en altura').closest('tr')!;
    expect(within(fila).getByText('10/12/2026')).toBeInTheDocument();
    expect(within(fila).getByText('1 h 30 min')).toBeInTheDocument();
    expect(within(fila).getByText('14')).toBeInTheDocument();
    // Todavía no empieza: no se toma la asistencia
    expect(within(fila).queryByRole('button', { name: /asistencia/i })).not.toBeInTheDocument();
    for (const opcion of ['Ver', 'Editar', 'Eliminar']) {
      expect(
        within(fila).getByRole('button', { name: `${opcion} Uso de EPP en altura` }),
      ).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Capacitaciones' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('al cambiar de mes pide ese mes y avisa si no hay capacitaciones', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrir({
      '/api/v1/capacitaciones?anio=2026&mes=11': () => Response.json([]),
    });

    await screen.findByRole('table', {}, CARGA);
    await usuario.selectOptions(screen.getByLabelText('Mes'), 'Noviembre');

    expect(
      await screen.findByText('No hay capacitaciones registradas en Noviembre 2026.'),
    ).toBeInTheDocument();
    expect(fetchSimulado).toHaveBeenCalledWith(
      '/api/v1/capacitaciones?anio=2026&mes=11',
      expect.anything(),
    );
  });

  it('muestra en su campo los errores de validación de la API', async () => {
    const usuario = userEvent.setup();
    abrir({
      'PATCH /api/v1/capacitaciones/1': () =>
        problema(400, 'Datos no válidos', {
          errores: [{ campo: 'duracionMinutos', mensaje: 'Supera la jornada' }],
        }),
    });

    await usuario.click(
      await screen.findByRole('button', { name: 'Editar Uso de EPP en altura' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Editar capacitación' });
    expect(within(modal).getByLabelText('Horas')).toHaveValue('1');
    expect(within(modal).getByLabelText('Minutos')).toHaveValue('30');
    await usuario.type(within(modal).getByLabelText('Detalle (opcional)'), 'Con práctica');
    await usuario.click(within(modal).getByRole('button', { name: 'Guardar cambios' }));

    expect(await within(modal).findByText('Supera la jornada')).toBeInTheDocument();
  });

  it('«Ver» muestra el informe en el visor de PDF', async () => {
    const usuario = userEvent.setup();
    const crearUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:informe');
    const liberarUrl = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    abrir({
      '/api/v1/capacitaciones/2/informe': () =>
        new Response(new Blob(['%PDF-'], { type: 'application/pdf' })),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Ver Pausas activas' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Pausas activas' });
    const visor = await within(modal).findByTitle('Informe de capacitación Pausas activas');
    expect(visor).toHaveAttribute('src', 'blob:informe');
    expect(crearUrl.mock.calls[0]![0]).toBeInstanceOf(Blob);

    // El botón del pie (la X del encabezado también se llama «Cerrar»)
    await usuario.click(within(modal).getAllByRole('button', { name: 'Cerrar' }).at(-1)!);
    await waitFor(() => expect(liberarUrl).toHaveBeenCalledWith('blob:informe'));
    crearUrl.mockRestore();
    liberarUrl.mockRestore();
  });

  it('«Ver» avisa si no se pudo generar el informe', async () => {
    const usuario = userEvent.setup();
    abrir({
      '/api/v1/capacitaciones/2/informe': () => problema(500, 'Error interno'),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Ver Pausas activas' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Pausas activas' });
    expect(await within(modal).findByText('No se pudo generar el informe')).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('elimina una capacitación tras confirmar', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrir({
      'DELETE /api/v1/capacitaciones/2': () => new Response(null, { status: 204 }),
    });

    await usuario.click(
      await screen.findByRole('button', { name: 'Eliminar Pausas activas' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Eliminar capacitación' });
    await usuario.click(within(modal).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Capacitación «Pausas activas» eliminada')).toBeInTheDocument();
    expect(fetchSimulado).toHaveBeenCalledWith(
      '/api/v1/capacitaciones/2',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  describe('«Reportes»', () => {
    const persona = (id: number, nombre: string) => ({
      id,
      nombre,
      cedula: `170000000${id}`,
      base: 'Guaranda',
      cargo: 'Técnico',
    });
    const reporte = calcularReporteCapacitaciones(2026, [
      {
        id: 3,
        fecha: '2026-03-20',
        tema: 'Pausas activas',
        minutos: 120,
        iniciada: true,
        matriculas: [
          { persona: persona(1, 'López Ana'), asistencia: 'presente', observacion: null },
          {
            persona: persona(2, 'Mora Luis'),
            asistencia: 'falta_injustificada',
            observacion: 'Vacaciones',
          },
        ],
      },
      {
        id: 1,
        fecha: '2026-12-10',
        tema: 'Uso de EPP',
        minutos: 90,
        iniciada: false,
        matriculas: [{ persona: persona(1, 'López Ana'), asistencia: null, observacion: null }],
      },
    ]);
    const RUTA = '/medico/capacitaciones?anio=2026&vista=reportes';
    const celdas = (tabla: HTMLElement, texto: string) =>
      within(within(tabla).getByText(texto).closest('tr')!)
        .getAllByRole('cell')
        .map((c) => c.textContent);

    it('muestra las capacitaciones y la asistencia del año', async () => {
      const usuario = userEvent.setup();
      abrir({ '/api/v1/capacitaciones/reporte?anio=2026': () => Response.json(reporte) }, RUTA);

      const meses = await screen.findByRole(
        'table',
        { name: 'Capacitaciones por mes en 2026' },
        CARGA,
      );
      expect(celdas(meses, 'Marzo')).toEqual(['Marzo', '1', '2 h', '2', '50,00 %']);
      expect(celdas(meses, 'Enero')).toEqual(['Enero', '0', '—', '0', '—']);
      expect(celdas(meses, 'Total')).toEqual(['Total', '2', '3 h 30 min', '3', '50,00 %']);
      expect(screen.getByRole('img', { name: 'Capacitaciones por mes' })).toBeInTheDocument();
      // En el reporte no se elige mes
      expect(screen.queryByLabelText('Mes')).not.toBeInTheDocument();

      await usuario.click(screen.getByRole('tab', { name: 'Asistencia' }));
      expect(await screen.findByRole('img', { name: 'Asistencia por mes' })).toBeInTheDocument();
      const personas = screen.getByRole('table', { name: 'Asistencia por persona en 2026' });
      expect(celdas(personas, 'López Ana').slice(3)).toEqual(['2', '1', '0', '100,00 %', '2 h']);
      await usuario.type(screen.getByRole('searchbox'), 'mora');
      expect(within(personas).queryByText('López Ana')).not.toBeInTheDocument();
      const ausencias = screen.getByRole('table', { name: 'Ausencias en 2026' });
      expect(celdas(ausencias, 'Mora Luis')).toEqual([
        '20/03/2026',
        'Pausas activas',
        'Mora Luis',
        'Guaranda',
        'Vacaciones',
      ]);
    });

    it('descarga el Excel y avisa si no se pudo generar el PDF', async () => {
      const usuario = userEvent.setup();
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
      abrir(
        {
          '/api/v1/capacitaciones/reporte?anio=2026': () => Response.json(reporte),
          '/api/v1/capacitaciones/reporte/excel?anio=2026': () =>
            new Response(new Blob(['x']), {
              headers: { 'Content-Disposition': 'attachment; filename="reporte-2026.xlsx"' },
            }),
          '/api/v1/capacitaciones/reporte/pdf?anio=2026': () => problema(500, 'Error interno'),
        },
        RUTA,
      );
      await usuario.click(await screen.findByRole('button', { name: 'Exportar Excel' }, CARGA));
      expect(await screen.findByText('Se descargó reporte-2026.xlsx.')).toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Exportar PDF' }));
      expect(await screen.findByText('No se pudo exportar')).toBeInTheDocument();
    });

    it('sin capacitaciones lo dice, sin gráficos vacíos', async () => {
      abrir(
        {
          '/api/v1/capacitaciones/reporte?anio=2026': () =>
            Response.json(calcularReporteCapacitaciones(2026, [])),
        },
        RUTA,
      );
      expect(await screen.findByText('Sin capacitaciones en 2026', {}, CARGA)).toBeInTheDocument();
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('muestra las notas de Moodle por capacitación, con su promedio resaltado', async () => {
      const usuario = userEvent.setup();
      const calificaciones: CalificacionesCapacitaciones = {
        anio: 2026,
        moodle: true,
        capacitaciones: [
          {
            id: 3,
            tema: 'Pausas activas',
            fecha: '2026-03-20',
            items: [
              { id: 1, nombre: 'Evaluación' },
              { id: 2, nombre: 'Tarea' },
            ],
          },
        ],
        personas: [
          {
            id: 1,
            nombre: 'López Ana',
            cedula: '1700000001',
            base: 'Guaranda',
            notas: { 3: { items: { 1: 8, 2: null }, promedio: 8.5 } },
          },
          {
            id: 2,
            nombre: 'Mora Luis',
            cedula: '1700000002',
            base: 'Guaranda',
            notas: { 3: { items: { 1: 6, 2: 7 }, promedio: 6.5 } },
          },
        ],
        sinEvaluaciones: [{ id: 1, tema: 'Uso de EPP', fecha: '2026-12-10' }],
        avisos: [],
      };
      abrir(
        {
          '/api/v1/capacitaciones/reporte?anio=2026': () => Response.json(reporte),
          '/api/v1/capacitaciones/calificaciones?anio=2026': () => Response.json(calificaciones),
        },
        RUTA,
      );
      await usuario.click(await screen.findByRole('tab', { name: 'Calificaciones' }, CARGA));
      const curso = await screen.findByRole('table', { name: 'Calificaciones de Pausas activas' });
      expect(screen.getByLabelText('Capacitación')).toHaveValue('3');
      expect(celdas(curso, 'López Ana')).toEqual([
        'López Ana',
        '1700000001',
        'Guaranda',
        '8,00',
        '—',
        '8,50',
      ]);
      expect(celdas(curso, 'Promedio del grupo').slice(3)).toEqual(['7,00', '7,00', '7,50']);
      expect(within(curso).getAllByText('8,50')[0]).toHaveClass('smo-calificaciones__promedio');

      const general = screen.getByRole('table', { name: 'Promedio general de 2026' });
      expect(celdas(general, 'Mora Luis').slice(3)).toEqual(['6,50', '6,50']);
      expect(celdas(general, 'Promedio del grupo').slice(3)).toEqual(['7,50', '7,50']);
      await usuario.type(screen.getByRole('searchbox'), 'mora');
      expect(within(curso).queryByText('López Ana')).not.toBeInTheDocument();
      expect(within(general).queryByText('López Ana')).not.toBeInTheDocument();
      expect(
        screen.getByText(/Sin evaluaciones ni tareas en Moodle todavía: Uso de EPP/),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Exportar PDF' })).not.toBeInTheDocument();
    });

    it('arma el plan anual y agrega al plan una capacitación ya hecha', async () => {
      const usuario = userEvent.setup();
      const hecha = { id: 3, tema: 'Pausas activas', fecha: '2026-03-20', minutos: 120 };
      const plan = calcularPlanAnual(
        2026,
        [
          {
            id: 7,
            anio: 2026,
            mes: 2,
            tema: 'Primeros auxilios',
            dirigidoA: 'Técnicos',
            horasPlanificadas: 2,
            responsable: null,
            capacitacion: null,
          },
        ],
        [hecha],
        '2026-06-01',
      );
      const guardar = vi.fn((init?: RequestInit) =>
        Response.json(
          { ...JSON.parse(String(init!.body)), id: 8, estado: 'ejecutada', capacitacion: hecha },
          { status: 201 },
        ),
      );
      abrir(
        {
          '/api/v1/capacitaciones/reporte?anio=2026': () => Response.json(reporte),
          '/api/v1/capacitaciones/plan?anio=2026': () => Response.json(plan),
          'POST /api/v1/capacitaciones/plan': guardar,
        },
        RUTA,
      );
      await usuario.click(await screen.findByRole('tab', { name: 'Plan anual' }, CARGA));
      const lista = await screen.findByRole('table', {
        name: 'Capacitaciones planificadas en 2026',
      });
      expect(celdas(lista, 'Primeros auxilios').slice(0, 7)).toEqual([
        'Febrero',
        'Primeros auxilios',
        'Técnicos',
        '—',
        '2',
        'Atrasada',
        '—',
      ]);

      const fuera = screen.getByRole('table', { name: 'Capacitaciones de 2026 fuera del plan' });
      await usuario.click(within(fuera).getByRole('button', { name: 'Agregar al plan' }));
      const modal = await screen.findByRole('dialog', { name: 'Agregar al plan anual' });
      expect(within(modal).getByLabelText('Tema')).toHaveValue('Pausas activas');
      expect(within(modal).getByLabelText('Mes')).toHaveValue('3');
      await usuario.type(within(modal).getByLabelText('Responsable (opcional)'), 'Dra. Ficticia');
      await usuario.click(within(modal).getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(guardar).toHaveBeenCalled());
      expect(JSON.parse(String(guardar.mock.calls[0]![0]!.body))).toEqual({
        anio: 2026,
        mes: 3,
        tema: 'Pausas activas',
        dirigidoA: null,
        horasPlanificadas: 2,
        responsable: 'Dra. Ficticia',
        idCapacitacion: 3,
      });
      await waitFor(() => expect(modal).not.toBeInTheDocument());
    });
  });

  it('desde el día de inicio no se elimina ni se cambia la fecha', async () => {
    vi.setSystemTime(new Date('2026-12-15T17:00:00Z'));
    const usuario = userEvent.setup();
    abrir();

    expect(
      await screen.findByRole(
        'button',
        { name: 'No se puede eliminar Uso de EPP en altura: ya empezó' },
        CARGA,
      ),
    ).toBeDisabled();

    await usuario.click(screen.getByRole('button', { name: 'Editar Uso de EPP en altura' }));
    const modal = await screen.findByRole('dialog', { name: 'Editar capacitación' });
    expect(within(modal).getByLabelText('Fecha de capacitación')).toHaveAttribute('readonly');
    expect(within(modal).getByLabelText('Hora de inicio')).toHaveValue('14:30');
    expect(within(modal).getByLabelText('Hora de inicio')).toHaveAttribute('readonly');
    expect(
      within(modal).getByText('La capacitación ya empezó: la fecha no se puede cambiar'),
    ).toBeInTheDocument();
  });

  it('al cerrar la asistencia con cambios pregunta si se guarda', async () => {
    vi.setSystemTime(new Date('2026-12-15T17:00:00Z'));
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrir({
      '/api/v1/capacitaciones/1/asistencia': () =>
        Response.json([
          {
            id: 7,
            nombres: 'Ana',
            apellidos: 'López',
            cedula: '1700000007',
            cargo: 'Técnico',
            asistencia: null,
            observacion: null,
          },
        ]),
    });
    const abrirAsistencia = async () => {
      await usuario.click(
        await screen.findByRole(
          'button',
          { name: 'Registrar asistencia de Uso de EPP en altura' },
          CARGA,
        ),
      );
      const modal = await screen.findByRole('dialog', {
        name: 'Asistencia de Uso de EPP en altura',
      });
      await within(modal).findByText('Asistieron 0 de 1');
      return modal;
    };
    const cerrar = (modal: HTMLElement) =>
      usuario.click(within(modal).getAllByRole('button', { name: 'Cerrar' })[0]!);

    // Sin cambios se cierra directo
    await cerrar(await abrirAsistencia());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const modal = await abrirAsistencia();
    await usuario.click(within(modal).getByRole('checkbox', { name: 'López Ana' }));
    await cerrar(modal);
    let pregunta = await screen.findByRole('dialog', { name: '¿Guardar la asistencia?' });
    await usuario.click(within(pregunta).getByRole('button', { name: 'Seguir editando' }));
    expect(within(modal).getByRole('checkbox', { name: 'López Ana' })).toBeChecked();

    // «Cancelar» también pregunta; «Descartar» cierra sin guardar
    await usuario.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    pregunta = await screen.findByRole('dialog', { name: '¿Guardar la asistencia?' });
    expect(within(pregunta).getByRole('button', { name: 'Guardar asistencia' })).toBeEnabled();
    await usuario.click(within(pregunta).getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchSimulado.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('toma la asistencia desde el día de inicio', async () => {
    vi.setSystemTime(new Date('2026-12-15T17:00:00Z'));
    const usuario = userEvent.setup();
    const persona = (id: number, apellidos: string) => ({
      id,
      nombres: 'Ana',
      apellidos,
      cedula: `170000000${id}`,
      cargo: 'Técnico',
      asistencia: null,
      observacion: null,
    });
    const { fetchSimulado } = abrir({
      '/api/v1/capacitaciones/1/asistencia': () =>
        Response.json([persona(7, 'López'), persona(8, 'Mora'), persona(9, 'Pérez')]),
      'PUT /api/v1/capacitaciones/1/asistencia': () =>
        Response.json(
          capacitacion(1, {
            matriculados: 3,
            asistieron: 2,
            avisos: ['La asistencia de 1 persona queda solo en este sistema.'],
          }),
        ),
    });

    await usuario.click(
      await screen.findByRole(
        'button',
        { name: 'Registrar asistencia de Uso de EPP en altura' },
        CARGA,
      ),
    );
    const modal = await screen.findByRole('dialog', { name: 'Asistencia de Uso de EPP en altura' });
    expect(await within(modal).findByText('Asistieron 0 de 3')).toBeInTheDocument();
    const guardar = within(modal).getByRole('button', { name: 'Guardar asistencia' });
    expect(guardar).toBeDisabled();

    // El motivo se pide solo a quien falta
    expect(within(modal).queryByLabelText(/^Motivo/)).not.toBeInTheDocument();
    await usuario.click(within(modal).getByRole('button', { name: 'Marcar todo' }));
    expect(within(modal).queryByLabelText(/^Motivo/)).not.toBeInTheDocument();
    expect(within(modal).getByText('Asistieron 3 de 3')).toBeInTheDocument();
    // La búsqueda solo filtra lo que se ve: se envían todos
    await usuario.type(within(modal).getByRole('searchbox'), 'lopez');
    expect(within(modal).queryByLabelText('Mora Ana')).not.toBeInTheDocument();
    await usuario.click(within(modal).getByRole('checkbox', { name: 'López Ana' }));
    expect(within(modal).getByText('Asistieron 2 de 3')).toBeInTheDocument();
    await usuario.type(
      within(modal).getByLabelText('Motivo de la ausencia de López Ana'),
      'Vacaciones',
    );
    await usuario.click(guardar);

    expect(
      await screen.findByText('Asistencia de «Uso de EPP en altura» guardada: 2 de 3'),
    ).toBeInTheDocument();
    expect(screen.getByText(/queda solo en este sistema/)).toBeInTheDocument();
    const put = fetchSimulado.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(JSON.parse(put![1]!.body as string)).toEqual({
      asistencia: [
        { id: 7, asistencia: 'falta_injustificada', observacion: 'Vacaciones' },
        { id: 8, asistencia: 'presente', observacion: null },
        { id: 9, asistencia: 'presente', observacion: null },
      ],
    });
  });

  it('no deja mover una capacitación futura a hoy', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrir();

    await usuario.click(
      await screen.findByRole('button', { name: 'Editar Uso de EPP en altura' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Editar capacitación' });
    const fecha = within(modal).getByLabelText('Fecha de capacitación');
    expect(fecha).toHaveAttribute('min', '2026-12-02');
    await usuario.clear(fecha);
    await usuario.type(fecha, '2026-12-01');
    await usuario.click(within(modal).getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await within(modal).findByText('La nueva fecha debe ser posterior a hoy'),
    ).toBeInTheDocument();
    expect(fetchSimulado).not.toHaveBeenCalledWith(
      '/api/v1/capacitaciones/1',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('al cerrar la edición con cambios pregunta si se guardan', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrir({
      'PATCH /api/v1/capacitaciones/1': () => Response.json(capacitacion(1, { tema: 'Arnés' })),
    });
    const editar = async () => {
      await usuario.click(
        await screen.findByRole('button', { name: 'Editar Uso de EPP en altura' }, CARGA),
      );
      await screen.findByLabelText('Tema');
      return screen.getByRole('dialog', { name: 'Editar capacitación' });
    };
    const cerrar = (modal: HTMLElement) =>
      usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    const cambiarYCerrar = async (modal: HTMLElement) => {
      await usuario.clear(within(modal).getByLabelText('Tema'));
      await usuario.type(within(modal).getByLabelText('Tema'), 'Arnés');
      await cerrar(modal);
      return screen.findByRole('dialog', { name: '¿Guardar los cambios?' });
    };
    const pulsar = (dialogo: HTMLElement, name: string) =>
      usuario.click(within(dialogo).getByRole('button', { name }));

    // Sin cambios se cierra directo
    await cerrar(await editar());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const modal = await editar();
    await pulsar(await cambiarYCerrar(modal), 'Seguir editando');
    expect(within(modal).getByLabelText('Tema')).toHaveValue('Arnés');
    await pulsar(await cambiarYCerrar(modal), 'Descartar');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const enviados = () => fetchSimulado.mock.calls.filter(([, i]) => i?.method === 'PATCH').length;
    expect(enviados()).toBe(0);

    await pulsar(await cambiarYCerrar(await editar()), 'Guardar cambios');
    expect(await screen.findByText('Capacitación «Arnés» guardada')).toBeInTheDocument();
    expect(enviados()).toBe(1);
  });

  it('quita y agrega anexos fotográficos al guardar', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrir({
      '/api/v1/capacitaciones/1/anexos': () =>
        Response.json([
          {
            id: 5,
            nombreOriginal: 'grupo.jpg',
            subidoPor: 'Carlos Andrés Ficticio Médico',
            subidoEn: '2026-12-10T20:00:00.000Z',
          },
        ]),
      '/api/v1/capacitaciones/1/anexos/5': () =>
        new Response(new Blob(['jpg'], { type: 'image/jpeg' })),
      'DELETE /api/v1/capacitaciones/1/anexos/5': () => new Response(null, { status: 204 }),
      'POST /api/v1/capacitaciones/1/anexos': () => Response.json([], { status: 201 }),
    });

    await usuario.click(
      await screen.findByRole('button', { name: 'Editar Uso de EPP en altura' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Editar capacitación' });
    const guardar = within(modal).getByRole('button', { name: 'Guardar cambios' });
    expect(guardar).toBeDisabled();

    await usuario.click(
      await within(modal).findByRole('button', { name: 'Quitar la foto grupo.jpg' }),
    );
    const foto = new File(['png'], 'asistentes.png', { type: 'image/png' });
    await usuario.upload(modal.querySelector('input[type="file"]')!, foto);
    expect(within(modal).getByText('asistentes.png')).toBeInTheDocument();
    expect(within(modal).queryByText('grupo.jpg')).not.toBeInTheDocument();

    await usuario.click(guardar);
    expect(
      await screen.findByText('Capacitación «Uso de EPP en altura» guardada'),
    ).toBeInTheDocument();
    expect(fetchSimulado).toHaveBeenCalledWith(
      '/api/v1/capacitaciones/1/anexos/5',
      expect.objectContaining({ method: 'DELETE' }),
    );
    const subida = fetchSimulado.mock.calls.find(
      ([url, init]) => url === '/api/v1/capacitaciones/1/anexos' && init?.method === 'POST',
    );
    expect((subida![1]!.body as FormData).getAll('fotos')).toEqual([foto]);
    // Sin cambios en los datos generales no se envía el PATCH
    expect(fetchSimulado).not.toHaveBeenCalledWith(
      '/api/v1/capacitaciones/1',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('abre el curso de Moodle y crea el que quedó pendiente', async () => {
    const usuario = userEvent.setup();
    const url = 'https://moodle.example.com/course/view.php?id=7';
    const entrar = 'https://moodle.example.com/local/smo/entrar.php?clave=abc&curso=7';
    // La pestaña se abre al hacer clic y luego va al enlace de un solo uso
    const pestana = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
    const pendiente = capacitacion(2, {
      tema: 'Pausas activas',
      moodle: { estado: 'pendiente', url: null },
    });
    let intentos = 0;
    const { fetchSimulado } = abrir({
      [LISTA_DICIEMBRE]: () =>
        Response.json([
          capacitacion(1, { moodle: { estado: 'creado', url } }),
          intentos < 2 ? pendiente : { ...pendiente, moodle: { estado: 'creado', url } },
        ]),
      'POST /api/v1/capacitaciones/moodle/acceso': () => Response.json({ url: entrar }),
      'POST /api/v1/capacitaciones/2/moodle': () => {
        intentos += 1;
        return intentos === 1
          ? problema(502, 'Bad Gateway', { detail: 'Moodle no respondió.' })
          : Response.json({
              ...pendiente,
              moodle: { estado: 'creado', url },
              avisos: ['2 personas no se matricularon en Moodle.'],
            });
      },
    });

    await usuario.click(
      await screen.findByRole('button', { name: 'Abrir en Moodle Uso de EPP en altura' }, CARGA),
    );
    await waitFor(() => expect(pestana.location.href).toBe(entrar));
    expect(pestana.opener).toBeNull();
    expect(fetchSimulado).toHaveBeenCalledWith(
      '/api/v1/capacitaciones/moodle/acceso',
      expect.objectContaining({ body: JSON.stringify({ idCapacitacion: 1 }) }),
    );

    const crear = () =>
      screen.getByRole('button', { name: 'Pendiente: crear en Moodle Pausas activas' });
    await usuario.click(crear());
    expect(
      await screen.findByText('No se creó en Moodle el curso de «Pausas activas»'),
    ).toBeInTheDocument();

    await waitFor(() => expect(crear()).toBeEnabled());
    await usuario.click(crear());
    expect(
      await screen.findByText('Curso de «Pausas activas» creado en Moodle'),
    ).toBeInTheDocument();
    expect(screen.getByText('2 personas no se matricularon en Moodle.')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Abrir en Moodle Pausas activas' }),
    ).toBeInTheDocument();

    // Al eliminar se advierte que también se borra el curso
    await usuario.click(screen.getByRole('button', { name: 'Eliminar Uso de EPP en altura' }));
    expect(await screen.findByText(/También se elimina su curso en Moodle/)).toBeInTheDocument();
  });

  it('va a Moodle sin contraseña y avisa si no se puede', async () => {
    const usuario = userEvent.setup();
    const pestana = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window);
    const { fetchSimulado } = abrir({
      'POST /api/v1/capacitaciones/moodle/acceso': () =>
        problema(400, 'Bad Request', {
          detail: 'Para entrar a Moodle necesitas un correo registrado en tu usuario.',
        }),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Ir a Moodle' }, CARGA));
    expect(await screen.findByText('No se pudo entrar a Moodle')).toBeInTheDocument();
    expect(screen.getByText(/necesitas un correo registrado/)).toBeInTheDocument();
    expect(pestana.close).toHaveBeenCalled();
    expect(fetchSimulado).toHaveBeenCalledWith(
      '/api/v1/capacitaciones/moodle/acceso',
      expect.objectContaining({ body: JSON.stringify({ idCapacitacion: null }) }),
    );
  });

  it('edita, quita y agrega subtemas', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrir({
      'PATCH /api/v1/capacitaciones/1': () => Response.json(capacitacion(1)),
    });

    await usuario.click(
      await screen.findByRole('button', { name: 'Editar Uso de EPP en altura' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Editar capacitación' });
    const titulos = await within(modal).findAllByLabelText('Título');
    expect(titulos.map((t) => (t as HTMLInputElement).value)).toEqual(['Uso del arnés', 'Rescate']);
    expect(
      within(modal).getByText('Tiene 2 materiales y 1 actividad de estudio y evaluación'),
    ).toBeInTheDocument();

    await usuario.click(within(modal).getByRole('button', { name: 'Quitar el subtema 1' }));
    // Debe quedar al menos uno
    expect(within(modal).getByRole('button', { name: 'Quitar el subtema 1' })).toBeDisabled();
    const titulo = within(modal).getByLabelText('Título');
    await usuario.clear(titulo);
    await usuario.type(titulo, 'Rescate en altura');

    // Uno nuevo: no se guarda sin título
    await usuario.click(within(modal).getByRole('button', { name: 'Agregar subtema' }));
    await usuario.click(within(modal).getByRole('button', { name: 'Guardar cambios' }));
    expect(await within(modal).findByText('Escribe el subtema')).toBeInTheDocument();
    await usuario.type(within(modal).getAllByLabelText('Título')[1]!, 'Primeros auxilios');
    await usuario.click(within(modal).getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await screen.findByText('Capacitación «Uso de EPP en altura» guardada'),
    ).toBeInTheDocument();
    const patch = fetchSimulado.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(patch![1]!.body as string)).toMatchObject({
      temas: [
        { id: 12, titulo: 'Rescate en altura', descripcion: 'Práctica' },
        { titulo: 'Primeros auxilios', descripcion: null },
      ],
    });
  });
});
