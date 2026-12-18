import type { Capacitacion } from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problema, renderizarEn, USUARIO_MEDICO } from '../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** La pantalla se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };
const LISTA_DICIEMBRE = '/api/v1/capacitaciones?anio=2026&mes=12';

const capacitacion = (id: number, cambios: Partial<Capacitacion> = {}): Capacitacion => ({
  id,
  fecha: '2026-12-10',
  tema: 'Uso de EPP en altura',
  duracionMinutos: 90,
  detalle: null,
  matriculados: 14,
  registradoPor: 'Carlos Andrés Ficticio Médico',
  registradoEn: '2026-12-10T15:00:00.000Z',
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
    ).toEqual(['Fecha de capacitación', 'Tema', 'Duración', 'Número de participantes', 'Opciones']);
    const fila = within(tabla).getByText('Uso de EPP en altura').closest('tr')!;
    expect(within(fila).getByText('10/12/2026')).toBeInTheDocument();
    expect(within(fila).getByText('1 h 30 min')).toBeInTheDocument();
    expect(within(fila).getByText('14')).toBeInTheDocument();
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

  it('«Reportes» resume el año por mes', async () => {
    const usuario = userEvent.setup();
    abrir({
      '/api/v1/capacitaciones?anio=2026': () =>
        Response.json([
          capacitacion(1),
          capacitacion(2, { fecha: '2026-12-03', duracionMinutos: 30, matriculados: 8 }),
          capacitacion(3, { fecha: '2026-03-20', duracionMinutos: 120, matriculados: 5 }),
        ]),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Reportes' }, CARGA));

    const tabla = await screen.findByRole('table', { name: 'Capacitaciones por mes en 2026' });
    const fila = (mes: string) =>
      within(within(tabla).getByText(mes).closest('tr')!)
        .getAllByRole('cell')
        .map((c) => c.textContent);
    expect(fila('Marzo')).toEqual(['Marzo', '1', '2 h', '5']);
    expect(fila('Diciembre')).toEqual(['Diciembre', '2', '2 h', '22']);
    expect(fila('Enero')).toEqual(['Enero', '0', '—', '0']);
    expect(fila('Total')).toEqual(['Total', '3', '4 h', '27']);
    // En el reporte no se elige mes
    expect(screen.queryByLabelText('Mes')).not.toBeInTheDocument();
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
    expect(
      within(modal).getByText('La capacitación ya empezó: la fecha no se puede cambiar'),
    ).toBeInTheDocument();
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

  it('edita y quita subtemas', async () => {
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
    await usuario.click(within(modal).getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await screen.findByText('Capacitación «Uso de EPP en altura» guardada'),
    ).toBeInTheDocument();
    const patch = fetchSimulado.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(patch![1]!.body as string)).toMatchObject({
      temas: [{ id: 12, titulo: 'Rescate en altura', descripcion: 'Práctica' }],
    });
  });
});
