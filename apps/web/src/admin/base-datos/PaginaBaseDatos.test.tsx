import type { ColumnaEstructura, PaginaRegistros, TablaEstructura, TablaLista } from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problema, renderizarEn, USUARIO_ADMIN } from '../../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** La página se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };
const TOKEN_BD = 'token-acceso-bd';

const columna = (c: Partial<ColumnaEstructura> & Pick<ColumnaEstructura, 'nombre'>) =>
  ({
    tipo: 'texto',
    tipoBd: 'varchar(50)',
    obligatorio: true,
    clavePrimaria: false,
    autoincremental: false,
    editable: true,
    sinSigno: false,
    opciones: null,
    maxLargo: 50,
    porDefecto: null,
    referencia: null,
    comentario: '',
    ...c,
  }) satisfies ColumnaEstructura;

const TABLAS: TablaLista[] = [
  { nombre: 'presentacion', modo: 'edicion', comentario: 'Presentaciones', filas: 2 },
  { nombre: 'rol', modo: 'lectura', comentario: 'Roles', filas: 3 },
];

const clave = (nombre: string) =>
  columna({
    nombre,
    tipo: 'entero',
    tipoBd: 'int(10) unsigned',
    clavePrimaria: true,
    autoincremental: true,
    editable: false,
    sinSigno: true,
    maxLargo: null,
  });

const PRESENTACION: TablaEstructura = {
  nombre: 'presentacion',
  modo: 'edicion',
  comentario: 'Presentaciones de los medicamentos',
  clavePrimaria: ['id_presentacion'],
  columnas: [
    clave('id_presentacion'),
    columna({ nombre: 'nombre' }),
    columna({
      nombre: 'creado_en',
      tipo: 'fecha_hora',
      tipoBd: 'datetime',
      editable: false,
      porDefecto: 'current_timestamp()',
      maxLargo: null,
    }),
  ],
};

const ROL: TablaEstructura = {
  nombre: 'rol',
  modo: 'lectura',
  comentario: 'Roles',
  clavePrimaria: ['id_rol'],
  columnas: [clave('id_rol'), columna({ nombre: 'codigo' }), columna({ nombre: 'nombre' })],
};

const pagina = (registros: PaginaRegistros['registros']): PaginaRegistros => ({
  total: registros.length,
  pagina: 1,
  tamano: 20,
  registros,
});

const REGISTROS_PRESENTACION = pagina([
  { id_presentacion: 1, nombre: 'Tabletas', creado_en: '2026-12-01 10:00:00' },
  { id_presentacion: 2, nombre: 'Jarabe', creado_en: null },
]);

/** Exige la cabecera del token de acceso a BD; sin ella responde como la API. */
const conAcceso = (respuesta: () => Response) => (init?: RequestInit) =>
  new Headers(init?.headers).get('X-Acceso-BD') === TOKEN_BD
    ? respuesta()
    : problema(403, 'Verifica tu identidad', { codigo: 'ACCESO_BD_REQUERIDO' });

function abrirBaseDatos(respuestas: Record<string, (init?: RequestInit) => Response> = {}) {
  return renderizarEn('/admin/base-datos', {
    usuario: USUARIO_ADMIN,
    respuestas: {
      'POST /api/v1/base-datos/codigo': () =>
        Response.json({
          correoEnmascarado: 'd****@gmail.com',
          expira: new Date(Date.now() + 120_000).toISOString(),
        }),
      'POST /api/v1/base-datos/verificar': (init) =>
        (JSON.parse(String(init?.body)) as { codigo: string }).codigo === '123456'
          ? Response.json({
              token: TOKEN_BD,
              expira: new Date(Date.now() + 15 * 60_000).toISOString(),
            })
          : problema(400, 'El código es incorrecto. Te quedan 4 intentos.'),
      '/api/v1/base-datos/tablas': conAcceso(() => Response.json(TABLAS)),
      '/api/v1/base-datos/tablas/presentacion': conAcceso(() => Response.json(PRESENTACION)),
      '/api/v1/base-datos/tablas/rol': conAcceso(() => Response.json(ROL)),
      '/api/v1/base-datos/tablas/presentacion/registros?pagina=1&tamano=20': conAcceso(() =>
        Response.json(REGISTROS_PRESENTACION),
      ),
      '/api/v1/base-datos/tablas/rol/registros?pagina=1&tamano=20': conAcceso(() =>
        Response.json(pagina([{ id_rol: 1, codigo: 'administrador', nombre: 'Administrador' }])),
      ),
      ...respuestas,
    },
  });
}

const llamadasA = (fetchSimulado: ReturnType<typeof vi.fn>, metodo: string, ruta: string) =>
  fetchSimulado.mock.calls.filter(
    ([url, init]) =>
      url === ruta && ((init as RequestInit | undefined)?.method ?? 'GET') === metodo,
  );

async function verificar(usuario: ReturnType<typeof userEvent.setup>, codigo = '123456') {
  const campo = await screen.findByLabelText('Código de verificación', {}, CARGA);
  await usuario.clear(campo);
  await usuario.type(campo, codigo);
  await usuario.click(screen.getByRole('button', { name: 'Verificar' }));
}

describe('Página Base de datos', () => {
  it('pide un código al entrar, con cuenta atrás y reenvío a los 30 s, y al verificarlo muestra las tablas', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrirBaseDatos();

    expect(await screen.findByText('d****@gmail.com', {}, CARGA)).toBeInTheDocument();
    expect(screen.getByText(/^[12]:\d\d$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reenviar código en \d+ s/ })).toBeDisabled();
    expect(screen.queryByRole('navigation', { name: 'Tablas de la base de datos' })).toBeNull();

    await verificar(usuario, '000000');
    expect(
      await screen.findByText('El código es incorrecto. Te quedan 4 intentos.'),
    ).toBeInTheDocument();

    await verificar(usuario);
    const tablas = await screen.findByRole('navigation', { name: 'Tablas de la base de datos' });
    expect(within(tablas).getByRole('button', { name: /rol/ })).toHaveTextContent('Solo lectura');
    // Se abre la primera tabla
    const registros = await screen.findByRole('table', { name: 'Registros de presentacion' });
    expect(within(registros).getAllByRole('row')).toHaveLength(3);
    expect(within(registros).getByText('NULL')).toBeInTheDocument();

    // Un solo código por entrada, aunque React monte dos veces en modo estricto
    expect(llamadasA(fetchSimulado, 'POST', '/api/v1/base-datos/codigo')).toHaveLength(1);
  });

  it('en un catálogo crea registros con el formulario generado desde la estructura', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrirBaseDatos({
      'POST /api/v1/base-datos/tablas/presentacion/registros': conAcceso(() =>
        Response.json({ id_presentacion: 3, nombre: 'Crema', creado_en: '2026-12-10 10:00:00' }),
      ),
    });
    await verificar(usuario);
    await screen.findByRole('table', { name: 'Registros de presentacion' });

    await usuario.click(screen.getByRole('button', { name: 'Nuevo registro' }));
    const modal = await screen.findByRole('dialog', { name: 'Nuevo registro en presentacion' });
    // Ni la clave autoincremental ni creado_en se escriben
    expect(within(modal).queryByLabelText(/id_presentacion/)).toBeNull();
    expect(within(modal).queryByLabelText(/creado_en/)).toBeNull();

    await usuario.click(within(modal).getByRole('button', { name: 'Crear registro' }));
    expect(await within(modal).findByText('nombre: es obligatorio')).toBeInTheDocument();

    await usuario.type(within(modal).getByLabelText('nombre'), 'Crema');
    await usuario.click(within(modal).getByRole('button', { name: 'Crear registro' }));
    expect(await screen.findByText('Se creó el registro 3.')).toBeInTheDocument();
    const [llamada] = llamadasA(
      fetchSimulado,
      'POST',
      '/api/v1/base-datos/tablas/presentacion/registros',
    );
    expect(JSON.parse(String((llamada?.[1] as RequestInit).body))).toEqual({ nombre: 'Crema' });
  });

  it('en una tabla de solo lectura no hay botones para crear ni editar', async () => {
    const usuario = userEvent.setup();
    abrirBaseDatos();
    await verificar(usuario);
    await screen.findByRole('table', { name: 'Registros de presentacion' });
    expect(screen.getAllByRole('button', { name: /^Editar registro/ })).toHaveLength(2);

    await usuario.click(screen.getByRole('button', { name: /^rol/ }));
    const registros = await screen.findByRole('table', { name: 'Registros de rol' });
    expect(within(registros).getByText('administrador')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo registro' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Editar registro/ })).toBeNull();
  });

  it('si la verificación venció vuelve a pedir un código', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrirBaseDatos({
      '/api/v1/base-datos/tablas': () =>
        problema(403, 'La verificación venció', { codigo: 'ACCESO_BD_REQUERIDO' }),
    });
    await verificar(usuario);

    expect(
      await screen.findByText('La verificación venció. Ingresa el código nuevo que te enviamos.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(llamadasA(fetchSimulado, 'POST', '/api/v1/base-datos/codigo')).toHaveLength(2),
    );
  });
});
