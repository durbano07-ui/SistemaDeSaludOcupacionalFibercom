import type { Tutorial } from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderizarEn, USUARIO_ADMIN, USUARIO_MEDICO } from '../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
  document.querySelector<HTMLButtonElement>('.driver-popover-close-btn')?.click();
});

/** La pantalla se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };

const tutorial = (id: number, cambios: Partial<Tutorial> = {}): Tutorial => ({
  id,
  titulo: `Tutorial ${id}`,
  modulo: 'general',
  resumen: null,
  orden: id,
  publicado: true,
  actualizadoEn: '2026-12-28T15:00:00.000Z',
  actualizadoPor: 'Ana Ficticia Administradora',
  pasos: [{ texto: 'Primer paso', ancla: null }],
  ...cambios,
});

const LISTA = [
  tutorial(1, { titulo: 'Moverse entre los módulos', resumen: 'Cómo pasar de un módulo a otro' }),
  tutorial(2, {
    titulo: 'Registrar una capacitación',
    modulo: 'capacitaciones',
    pasos: [
      { texto: 'Pulsa «Nueva capacitación».', ancla: 'capacitaciones.nueva' },
      { texto: 'El registro tiene tres pasos.', ancla: 'capacitaciones.pasos' },
    ],
  }),
  tutorial(3, {
    titulo: 'Crear un usuario',
    modulo: 'administracion',
    publicado: false,
    pasos: [{ texto: 'Pulsa «Nuevo usuario».', ancla: 'usuarios.nuevo' }],
  }),
];

const globo = () => document.querySelector<HTMLElement>('.driver-popover');

describe('Tutoriales', () => {
  it('se abre con el botón del encabezado y guía por la pantalla real', async () => {
    const usuario = userEvent.setup();
    renderizarEn('/medico/capacitaciones', {
      usuario: USUARIO_MEDICO,
      respuestas: {
        '/api/v1/tutoriales': () => Response.json(LISTA.slice(0, 2)),
        '/api/v1/capacitaciones?anio=2026&mes=12': () => Response.json([]),
        '/api/v1/capacitaciones/personal': () => Response.json([]),
      },
    });

    // Botón propio junto a «Otras funciones»; ya no está en esa lista
    await usuario.click(await screen.findByRole('button', { name: 'Otras funciones' }, CARGA));
    expect(screen.queryByRole('link', { name: 'Tutoriales' })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Tutoriales' }));

    expect(await screen.findByRole('heading', { name: 'General' }, CARGA)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Capacitaciones' })).toBeInTheDocument();
    expect(screen.getByText('Cómo pasar de un módulo a otro')).toBeInTheDocument();
    // Sin edición para quien no es administrador
    expect(screen.queryByRole('button', { name: 'Nuevo tutorial' })).not.toBeInTheDocument();

    // Iniciar lleva a Capacitaciones y resalta «Nueva capacitación»
    await usuario.click(screen.getByRole('button', { name: 'Iniciar Registrar una capacitación' }));
    await waitFor(() => expect(globo()).toHaveTextContent('Pulsa «Nueva capacitación».'), CARGA);
    const nueva = await screen.findByRole('button', { name: 'Nueva capacitación' }, CARGA);
    await waitFor(() => expect(nueva).toHaveClass('driver-active-element'));

    // Al abrir la ventana, la guía pasa sola al paso siguiente
    await usuario.click(nueva);
    await waitFor(() => expect(globo()).toHaveTextContent('El registro tiene tres pasos.'), CARGA);
    expect(globo()).toHaveTextContent('Paso 2 de 2');
  });

  it('busca sin distinguir tildes', async () => {
    const usuario = userEvent.setup();
    renderizarEn('/medico/tutoriales', {
      usuario: USUARIO_MEDICO,
      respuestas: { '/api/v1/tutoriales': () => Response.json(LISTA.slice(0, 2)) },
    });

    const buscar = await screen.findByRole('searchbox', {}, CARGA);
    await usuario.type(buscar, 'capacitacion');
    expect(screen.queryByText('Moverse entre los módulos')).not.toBeInTheDocument();
    expect(screen.getByText('Registrar una capacitación')).toBeInTheDocument();

    await usuario.clear(buscar);
    await usuario.type(buscar, 'zzz');
    expect(screen.getByText('Ningún tutorial coincide con «zzz».')).toBeInTheDocument();
  });

  it('el administrador ve los borradores y crea un tutorial eligiendo qué se resalta', async () => {
    const usuario = userEvent.setup();
    const crear = vi.fn((init?: RequestInit) => {
      const cuerpo = JSON.parse(String(init?.body)) as Partial<Tutorial>;
      return Response.json(tutorial(9, cuerpo), { status: 201 });
    });
    renderizarEn('/admin/tutoriales', {
      usuario: USUARIO_ADMIN,
      respuestas: {
        '/api/v1/tutoriales': () => Response.json(LISTA),
        'POST /api/v1/tutoriales': crear,
      },
    });

    expect(await screen.findByText('Borrador', {}, CARGA)).toBeInTheDocument();
    // Los de las pantallas del médico no se recorren desde /admin
    expect(
      screen.getByRole('button', { name: 'Iniciar Registrar una capacitación' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Iniciar Crear un usuario' })).toBeEnabled();

    await usuario.click(screen.getByRole('button', { name: 'Nuevo tutorial' }));
    const modal = await screen.findByRole('dialog', { name: 'Nuevo tutorial' });

    // Sin título ni texto no se envía
    await usuario.click(within(modal).getByRole('button', { name: 'Crear tutorial' }));
    expect(await within(modal).findByText('Escribe el título')).toBeInTheDocument();
    expect(within(modal).getByText('Escribe el paso')).toBeInTheDocument();
    expect(crear).not.toHaveBeenCalled();

    await usuario.type(within(modal).getByLabelText('Título'), 'Buscar un usuario');
    await usuario.selectOptions(within(modal).getByLabelText('Módulo'), 'administracion');
    await usuario.type(within(modal).getByLabelText('Paso 1'), 'Abre la lista');
    await usuario.selectOptions(
      within(modal).getByLabelText('Qué se resalta en el paso 1'),
      'usuarios.tabla',
    );
    await usuario.click(within(modal).getByRole('button', { name: 'Agregar paso' }));
    await usuario.type(within(modal).getByLabelText('Paso 2'), 'Escribe el nombre');
    await usuario.selectOptions(
      within(modal).getByLabelText('Qué se resalta en el paso 2'),
      'usuarios.buscar',
    );
    // El segundo paso pasa primero
    await usuario.click(within(modal).getByRole('button', { name: 'Subir el paso 2' }));
    await usuario.click(within(modal).getByRole('button', { name: 'Crear tutorial' }));

    await waitFor(() => expect(crear).toHaveBeenCalled());
    expect(JSON.parse(String(crear.mock.calls[0]![0]!.body))).toEqual({
      titulo: 'Buscar un usuario',
      modulo: 'administracion',
      resumen: null,
      orden: 0,
      publicado: true,
      pasos: [
        { texto: 'Escribe el nombre', ancla: 'usuarios.buscar' },
        { texto: 'Abre la lista', ancla: 'usuarios.tabla' },
      ],
    });
    expect(await screen.findByText('Tutorial «Buscar un usuario» creado')).toBeInTheDocument();
  });
});
