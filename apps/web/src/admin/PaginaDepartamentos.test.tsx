import type { CargoRespuesta, DepartamentoRespuesta } from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problema, renderizarEn, USUARIO_ADMIN } from '../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** La página se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };

const cargo = (
  id: number,
  nombre: string,
  idDepartamento: number,
  cambios: Partial<CargoRespuesta> = {},
): CargoRespuesta => ({
  id,
  nombre,
  idDepartamento,
  estado: 'activo',
  cantidadUsuarios: 0,
  creadoEn: '2026-11-20T15:00:00.000Z',
  ...cambios,
});

const departamento = (
  id: number,
  nombre: string,
  cargos: CargoRespuesta[],
  cambios: Partial<DepartamentoRespuesta> = {},
): DepartamentoRespuesta => ({
  id,
  nombre,
  estado: 'activo',
  creadoEn: '2026-11-20T15:00:00.000Z',
  cantidadUsuarios: cargos.reduce((suma, c) => suma + c.cantidadUsuarios, 0),
  cargos,
  ...cambios,
});

const TECNICO = cargo(11, 'Técnico de campo', 1, { cantidadUsuarios: 3 });
const SUPERVISOR = cargo(12, 'Supervisor', 1, { estado: 'inactivo' });
const CONTADOR = cargo(21, 'Contador', 2);
const ARCHIVISTA = cargo(31, 'Archivista', 3, { estado: 'inactivo' });

const OPERACIONES = departamento(1, 'Operaciones', [SUPERVISOR, TECNICO]);
const ADMINISTRACION = departamento(2, 'Administración', [CONTADOR]);
const ARCHIVO = departamento(3, 'Archivo', [ARCHIVISTA], { estado: 'inactivo' });

function abrirDepartamentos(respuestas = {}) {
  return renderizarEn('/admin/departamentos-cargos', {
    usuario: USUARIO_ADMIN,
    respuestas: {
      '/api/v1/departamentos': () => Response.json([ADMINISTRACION, ARCHIVO, OPERACIONES]),
      ...respuestas,
    },
  });
}

const cuerpo = (init?: RequestInit) => JSON.parse(String(init?.body)) as unknown;

/**
 * Opción del menú abierto. Carbon deja el menú con visibility: hidden hasta posicionarlo y
 * jsdom no calcula posiciones, así que la opción no tiene nombre accesible: se busca por texto.
 */
async function opcionDelMenu(texto: string) {
  const menu = await screen.findByRole('menu', { hidden: true });
  const opcion = within(menu)
    .getAllByRole('menuitem', { hidden: true })
    .find((boton) => boton.textContent === texto);
  if (!opcion) throw new Error(`El menú no tiene la opción «${texto}»`);
  return opcion;
}

/** Abre el menú «Opciones» de un departamento o un cargo y elige una acción. */
async function elegirOpcion(
  usuarioEvt: ReturnType<typeof userEvent.setup>,
  menu: string,
  opcion: string,
) {
  await usuarioEvt.click(await screen.findByRole('button', { name: `Opciones ${menu}` }, CARGA));
  await usuarioEvt.click(await opcionDelMenu(opcion));
}

/** Botón que pliega o despliega los cargos de un departamento. */
const botonDesplegar = (departamento: string) =>
  screen.findByRole('button', { name: new RegExp(`^${departamento}\\d`) }, CARGA);

/** Despliega un departamento para que se vean sus cargos. */
async function desplegar(usuarioEvt: ReturnType<typeof userEvent.setup>, departamento: string) {
  await usuarioEvt.click(await botonDesplegar(departamento));
}

const filas = () =>
  within(screen.getByRole('table', { name: 'Departamentos y cargos' }))
    .getAllByRole('row')
    .slice(1)
    .map((fila) => within(fila).getAllByRole('cell')[0]?.textContent);

describe('Página Departamentos y cargos', () => {
  it('lista los departamentos plegados, despliega sus cargos, el resumen y filtra', async () => {
    const usuarioEvt = userEvent.setup();
    abrirDepartamentos();

    const tabla = await screen.findByRole('table', { name: 'Departamentos y cargos' }, CARGA);
    expect(
      within(tabla)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual(['Nombre', 'Estado', 'Trabajadores', 'Acciones']);
    // De entrada solo los departamentos
    expect(filas()).toEqual(['Administración1 cargo', 'Archivo1 cargo', 'Operaciones2 cargos']);

    // Al desplegar uno se ven sus cargos debajo; al plegarlo se ocultan
    const operaciones = await botonDesplegar('Operaciones');
    expect(operaciones).toHaveAttribute('aria-expanded', 'false');
    await usuarioEvt.click(operaciones);
    expect(operaciones).toHaveAttribute('aria-expanded', 'true');
    expect(filas()).toEqual([
      'Administración1 cargo',
      'Archivo1 cargo',
      'Operaciones2 cargos',
      'Supervisor',
      'Técnico de campo',
    ]);
    await usuarioEvt.click(operaciones);
    expect(filas()).toEqual(['Administración1 cargo', 'Archivo1 cargo', 'Operaciones2 cargos']);

    await desplegar(usuarioEvt, 'Administración');
    await desplegar(usuarioEvt, 'Archivo');
    await desplegar(usuarioEvt, 'Operaciones');
    expect(filas()).toEqual([
      'Administración1 cargo',
      'Contador',
      'Archivo1 cargo',
      'Archivista',
      'Operaciones2 cargos',
      'Supervisor',
      'Técnico de campo',
    ]);
    expect(within(tabla).getByText('Técnico de campo').closest('tr')).toHaveTextContent(
      'Activo3 trabajadores',
    );
    expect(screen.getByText('Cargos activos').parentElement).toHaveTextContent('2de 4 registrados');
    expect(
      screen.getByText('Trabajadores', { selector: '.smo-indicador__titulo' }).parentElement,
    ).toHaveTextContent('3');

    await desplegar(usuarioEvt, 'Administración');

    // Coincide un cargo: se ve con su departamento, desplegado aunque estuviera plegado
    await usuarioEvt.type(
      screen.getByRole('searchbox', { name: 'Buscar departamento o cargo' }),
      'conta',
    );
    expect(filas()).toEqual(['Administración1 cargo', 'Contador']);

    // Coincide el departamento: se ve como estaba (desplegado), con todos sus cargos
    await usuarioEvt.clear(screen.getByRole('searchbox', { name: 'Buscar departamento o cargo' }));
    await usuarioEvt.type(
      screen.getByRole('searchbox', { name: 'Buscar departamento o cargo' }),
      'opera',
    );
    expect(filas()).toEqual(['Operaciones2 cargos', 'Supervisor', 'Técnico de campo']);

    await usuarioEvt.type(
      screen.getByRole('searchbox', { name: 'Buscar departamento o cargo' }),
      'zz',
    );
    expect(
      await screen.findByText('Ningún departamento ni cargo coincide con «operazz».'),
    ).toBeInTheDocument();
  });

  it('crea un departamento; un nombre repetido se muestra en el campo', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    let intentos = 0;
    abrirDepartamentos({
      'POST /api/v1/departamentos': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return ++intentos === 1
          ? problema(409, 'Ya existe un departamento con ese nombre', {
              errores: [{ campo: 'nombre', mensaje: 'Ya existe un departamento con ese nombre' }],
            })
          : Response.json(departamento(4, 'Logística', []), { status: 201 });
      },
    });

    await usuarioEvt.click(
      await screen.findByRole('button', { name: 'Nuevo departamento' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Nuevo departamento' });
    await usuarioEvt.type(within(modal).getByLabelText('Nombre'), ' Operaciones ');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Crear departamento' }));
    expect(
      await within(modal).findByText('Ya existe un departamento con ese nombre'),
    ).toBeInTheDocument();
    expect(enviado).toEqual({ nombre: 'Operaciones' });

    await usuarioEvt.clear(within(modal).getByLabelText('Nombre'));
    await usuarioEvt.type(within(modal).getByLabelText('Nombre'), 'Logística');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Crear departamento' }));
    expect(await screen.findByText('Departamento Logística creado')).toBeInTheDocument();
  });

  it('agrega un cargo desde su departamento, que ya viene elegido', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    abrirDepartamentos({
      'POST /api/v1/cargos': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return Response.json(cargo(22, 'Tesorero', 2), { status: 201 });
      },
    });

    await elegirOpcion(usuarioEvt, 'del departamento Administración', 'Agregar cargo');
    const modal = await screen.findByRole('dialog', { name: 'Nuevo cargo' });
    const departamentoElegido = within(modal).getByLabelText('Departamento');
    expect(departamentoElegido).toHaveValue('2');
    // Un departamento inactivo no se ofrece
    expect(
      within(departamentoElegido)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Elige', 'Administración', 'Operaciones']);

    await usuarioEvt.type(within(modal).getByLabelText('Nombre'), 'Tesorero');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Crear cargo' }));

    expect(await screen.findByText('Cargo Tesorero creado')).toBeInTheDocument();
    expect(enviado).toEqual({ nombre: 'Tesorero', idDepartamento: 2 });
  });

  it('mueve un cargo a otro departamento', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    abrirDepartamentos({
      'PATCH /api/v1/cargos/21': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return Response.json({ ...CONTADOR, idDepartamento: 1 });
      },
    });

    await desplegar(usuarioEvt, 'Administración');
    await elegirOpcion(usuarioEvt, 'del cargo Contador', 'Editar');
    const modal = await screen.findByRole('dialog', { name: 'Editar cargo' });
    const guardar = within(modal).getByRole('button', { name: 'Guardar cambios' });
    expect(guardar).toBeDisabled();

    await usuarioEvt.selectOptions(within(modal).getByLabelText('Departamento'), '1');
    await usuarioEvt.click(guardar);

    expect(await screen.findByText('Cargo Contador guardado')).toBeInTheDocument();
    expect(enviado).toEqual({ nombre: 'Contador', idDepartamento: 1 });
  });

  it('explica por qué no se puede desactivar o eliminar, sin llamar a la API', async () => {
    const usuarioEvt = userEvent.setup();
    const { fetchSimulado } = abrirDepartamentos();

    await elegirOpcion(usuarioEvt, 'del departamento Operaciones', 'Desactivar');
    let modal = await screen.findByRole('dialog', { name: 'Desactivar departamento' });
    expect(modal).toHaveTextContent(
      'Operaciones tiene 1 cargo activo: desactívalos o muévelos a otro departamento primero.',
    );
    expect(within(modal).queryByRole('button', { name: 'Desactivar' })).not.toBeInTheDocument();
    await usuarioEvt.click(within(modal).getAllByRole('button', { name: 'Cerrar' })[1]!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await desplegar(usuarioEvt, 'Operaciones');
    await elegirOpcion(usuarioEvt, 'del cargo Técnico de campo', 'Eliminar');
    modal = await screen.findByRole('dialog', { name: 'Eliminar cargo' });
    expect(modal).toHaveTextContent(
      'Técnico de campo lo tienen 3 trabajadores. Puedes desactivarlo en su lugar.',
    );
    await usuarioEvt.click(within(modal).getAllByRole('button', { name: 'Cerrar' })[1]!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await desplegar(usuarioEvt, 'Archivo');
    await elegirOpcion(usuarioEvt, 'del cargo Archivista', 'Activar');
    modal = await screen.findByRole('dialog', { name: 'Activar cargo' });
    expect(modal).toHaveTextContent('Su departamento Archivo está inactivo: actívalo primero.');

    expect(
      fetchSimulado.mock.calls.filter(
        ([, init]) => init?.method !== undefined && init.method !== 'POST',
      ),
    ).toEqual([]);
  });

  it('desactiva un cargo con trabajadores después de confirmar', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    abrirDepartamentos({
      'PATCH /api/v1/cargos/11/estado': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return Response.json({ ...TECNICO, estado: 'inactivo' });
      },
    });

    await desplegar(usuarioEvt, 'Operaciones');
    await elegirOpcion(usuarioEvt, 'del cargo Técnico de campo', 'Desactivar');
    const modal = await screen.findByRole('dialog', { name: 'Desactivar cargo' });
    expect(modal).toHaveTextContent('Sus 3 trabajadores lo conservan');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByText('Cargo Técnico de campo desactivado')).toBeInTheDocument();
    expect(enviado).toEqual({ estado: 'inactivo' });
  });

  it('elimina un cargo sin trabajadores después de confirmar', async () => {
    const usuarioEvt = userEvent.setup();
    abrirDepartamentos({
      'DELETE /api/v1/cargos/21': () => new Response(null, { status: 204 }),
    });

    await desplegar(usuarioEvt, 'Administración');
    await elegirOpcion(usuarioEvt, 'del cargo Contador', 'Eliminar');
    const modal = await screen.findByRole('dialog', { name: 'Eliminar cargo' });
    expect(modal).toHaveTextContent('¿Eliminar el cargo Contador?');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Cargo Contador eliminado')).toBeInTheDocument();
  });

  it('la X y "Cancelar" cierran los modales sin guardar', async () => {
    const usuarioEvt = userEvent.setup();
    const { fetchSimulado } = abrirDepartamentos();
    const cerrarCon = async (abrir: () => Promise<void>, dialogo: string, boton: string) => {
      await abrir();
      const modal = await screen.findByRole('dialog', { name: dialogo });
      await usuarioEvt.click(within(modal).getAllByRole('button', { name: boton })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    };
    const opcion = (menu: string, accion: string) => () => elegirOpcion(usuarioEvt, menu, accion);

    await cerrarCon(
      async () =>
        usuarioEvt.click(await screen.findByRole('button', { name: 'Nuevo departamento' }, CARGA)),
      'Nuevo departamento',
      'Cerrar',
    );
    await cerrarCon(
      opcion('del departamento Archivo', 'Editar'),
      'Editar departamento',
      'Cancelar',
    );
    await desplegar(usuarioEvt, 'Operaciones');
    await cerrarCon(opcion('del cargo Supervisor', 'Editar'), 'Editar cargo', 'Cerrar');
    await cerrarCon(
      opcion('del departamento Archivo', 'Activar'),
      'Activar departamento',
      'Cancelar',
    );

    // Ninguna escritura a la API
    expect(
      fetchSimulado.mock.calls.filter(
        ([url, init]) => !String(url).includes('/auth/') && init?.method !== undefined,
      ),
    ).toEqual([]);
  });
});
