import type { BaseRespuesta } from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problema, renderizarEn, USUARIO_ADMIN } from '../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** La página se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };

const base = (id: number, nombre: string, cantidadUsuarios = 0): BaseRespuesta => ({
  id,
  nombre,
  creadoPor: id === 1 ? null : 'Ana Ficticia Admin',
  creadoEn: '2026-11-20T15:00:00.000Z',
  cantidadUsuarios,
});

function abrirBases(respuestas = {}) {
  return renderizarEn('/admin/bases', {
    usuario: USUARIO_ADMIN,
    respuestas: {
      '/api/v1/bases': () => Response.json([base(1, 'Cuenca', 12), base(2, 'Guaranda')]),
      ...respuestas,
    },
  });
}

describe('Página Bases', () => {
  it('lista las bases con su resumen y filtra por nombre', async () => {
    const usuario = userEvent.setup();
    abrirBases();

    const tabla = await screen.findByRole('table', { name: 'Bases' }, CARGA);
    expect(
      within(tabla)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual(['Nombre', 'Trabajadores', 'Creada por', 'Fecha de creación', 'Acciones']);
    expect(within(tabla).getByText('12 trabajadores')).toBeInTheDocument();
    // Las de la carga inicial no tienen quién las creó
    expect(within(tabla).getByText('Carga inicial')).toBeInTheDocument();
    expect(within(tabla).getByText('Ana Ficticia Admin')).toBeInTheDocument();
    // Una base con trabajadores no se puede eliminar
    expect(within(tabla).getByRole('button', { name: /Cuenca tiene trabajadores/ })).toBeDisabled();

    await usuario.type(screen.getByRole('searchbox', { name: 'Buscar base' }), 'guar');
    expect(within(tabla).queryByText('Cuenca')).not.toBeInTheDocument();
    expect(within(tabla).getByText('Guaranda')).toBeInTheDocument();

    await usuario.clear(screen.getByRole('searchbox', { name: 'Buscar base' }));
    await usuario.type(screen.getByRole('searchbox', { name: 'Buscar base' }), 'zz');
    expect(await screen.findByText('Ninguna base coincide con «zz».')).toBeInTheDocument();
  });

  it('crea una base y la agrega a la tabla', async () => {
    const usuario = userEvent.setup();
    let enviado: unknown;
    abrirBases({
      'POST /api/v1/bases': (init?: RequestInit) => {
        enviado = JSON.parse(String(init?.body));
        return Response.json(base(3, 'Ambato'), { status: 201 });
      },
    });

    await usuario.click(await screen.findByRole('button', { name: 'Nueva base' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Nueva base' });
    await usuario.type(within(modal).getByLabelText('Nombre'), ' Ambato ');
    await usuario.click(within(modal).getByRole('button', { name: 'Crear base' }));

    expect(await screen.findByText('Base Ambato creada')).toBeInTheDocument();
    expect(enviado).toEqual({ nombre: 'Ambato' });
    const tabla = screen.getByRole('table', { name: 'Bases' });
    // Queda en orden alfabético
    expect(
      within(tabla)
        .getAllByRole('row')
        .slice(1)
        .map((fila) => within(fila).getAllByRole('cell')[0]?.textContent),
    ).toEqual(['Ambato', 'Cuenca', 'Guaranda']);
  });

  it('un nombre repetido se muestra en el campo', async () => {
    const usuario = userEvent.setup();
    abrirBases({
      'POST /api/v1/bases': () => problema(409, 'Ya existe una base con ese nombre'),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Nueva base' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Nueva base' });
    await usuario.type(within(modal).getByLabelText('Nombre'), 'Cuenca');
    await usuario.click(within(modal).getByRole('button', { name: 'Crear base' }));

    expect(await within(modal).findByText('Ya existe una base con ese nombre')).toBeInTheDocument();
  });

  it('edita el nombre: "Guardar cambios" se activa solo si cambió', async () => {
    const usuario = userEvent.setup();
    abrirBases({
      'PATCH /api/v1/bases/2': () => Response.json(base(2, 'Guaranda Centro')),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Editar Guaranda' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Editar base' });
    const guardar = within(modal).getByRole('button', { name: 'Guardar cambios' });
    expect(guardar).toBeDisabled();

    await usuario.type(within(modal).getByLabelText('Nombre'), ' Centro');
    await usuario.click(guardar);

    expect(await screen.findByText('Base Guaranda Centro guardada')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Bases' })).toHaveTextContent('Guaranda Centro');
  });

  it('elimina una base sin trabajadores después de confirmar', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrirBases({
      'DELETE /api/v1/bases/2': () => new Response(null, { status: 204 }),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Eliminar Guaranda' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Eliminar base' });
    expect(modal).toHaveTextContent('¿Eliminar la base Guaranda?');
    await usuario.click(within(modal).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Base Guaranda eliminada')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Bases' })).not.toHaveTextContent('Guaranda'),
    );
    expect(fetchSimulado.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(
      1,
    );
  });

  it('la X y "Cancelar" cierran los modales sin guardar', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrirBases();

    await usuario.click(await screen.findByRole('button', { name: 'Nueva base' }, CARGA));
    let modal = await screen.findByRole('dialog', { name: 'Nueva base' });
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await usuario.click(screen.getByRole('button', { name: 'Editar Guaranda' }));
    modal = await screen.findByRole('dialog', { name: 'Editar base' });
    await usuario.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await usuario.click(screen.getByRole('button', { name: 'Eliminar Guaranda' }));
    modal = await screen.findByRole('dialog', { name: 'Eliminar base' });
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Ninguna escritura a la API de bases
    expect(
      fetchSimulado.mock.calls.filter(
        ([url, init]) => String(url).includes('/bases') && init?.method !== undefined,
      ),
    ).toEqual([]);
  });
});
