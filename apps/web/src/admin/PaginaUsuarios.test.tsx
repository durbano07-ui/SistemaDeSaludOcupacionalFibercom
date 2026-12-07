import type { ListaUsuarios, OpcionesUsuarios, UsuarioRespuesta } from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problema, renderizarEn, USUARIO_ADMIN } from '../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** La página se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };

const LISTA = '/api/v1/usuarios?pagina=1&tamano=20';

const OPCIONES: OpcionesUsuarios = {
  roles: [
    {
      codigo: 'administrador',
      nombre: 'Administrador',
      descripcion: 'Gestiona usuarios',
      permisos: ['usuarios'],
    },
    {
      codigo: 'medico_ocupacional',
      nombre: 'Médico ocupacional',
      descripcion: 'Atiende pacientes',
      permisos: ['atenciones', 'datos_clinicos'],
    },
    { codigo: 'apoyo', nombre: 'Personal de apoyo', descripcion: null, permisos: [] },
  ],
  bases: [
    { id: 1, nombre: 'Cuenca' },
    { id: 2, nombre: 'Guaranda' },
  ],
  cargos: [{ id: 5, nombre: 'Analista' }],
  permisos: [
    { codigo: 'datos_clinicos', nombre: 'Ver datos clínicos', descripcion: null },
    { codigo: 'atenciones', nombre: 'Registrar atenciones', descripcion: null },
    { codigo: 'reportes', nombre: 'Ver y exportar reportes', descripcion: null },
    { codigo: 'catalogos', nombre: 'Gestionar catálogos', descripcion: null },
  ],
};

const usuario = (
  id: number,
  nombreUsuario: string,
  cambios: Partial<UsuarioRespuesta> = {},
): UsuarioRespuesta => ({
  id,
  cedula: '0102030400',
  nombres: 'Ana',
  apellidos: `Ficticia ${nombreUsuario}`,
  sexo: 'mujer',
  fechaNacimiento: '1990-04-15',
  correo: null,
  nombreUsuario,
  rol: { codigo: 'apoyo', nombre: 'Personal de apoyo' },
  base: { id: 1, nombre: 'Cuenca' },
  cargo: { id: 5, nombre: 'Analista' },
  codigoMedico: null,
  estado: 'activo',
  bloqueado: false,
  ultimoAcceso: null,
  permisosRol: [],
  permisosExtra: [],
  creadoEn: '2026-11-20T15:00:00.000Z',
  ...cambios,
});

const ADMIN = usuario(USUARIO_ADMIN.id, USUARIO_ADMIN.nombreUsuario, {
  rol: { codigo: 'administrador', nombre: 'Administrador' },
  permisosRol: ['usuarios'],
  ultimoAcceso: '2026-12-01T14:30:00.000Z',
});
const MEDICO = usuario(2, 'cmedico', {
  rol: { codigo: 'medico_ocupacional', nombre: 'Médico ocupacional' },
  codigoMedico: 'MSP-1',
  permisosRol: ['atenciones', 'datos_clinicos'],
  bloqueado: true,
});
const APOYO = usuario(3, 'lapoyo', { estado: 'inactivo', permisosExtra: ['reportes'] });

const lista = (usuarios: UsuarioRespuesta[]): ListaUsuarios => ({
  pagina: 1,
  tamano: 20,
  total: usuarios.length,
  usuarios,
  resumen: { total: 3, activos: 2, bloqueados: 1 },
});

function abrirUsuarios(respuestas = {}) {
  return renderizarEn('/admin/usuarios', {
    usuario: USUARIO_ADMIN,
    respuestas: {
      '/api/v1/usuarios/opciones': () => Response.json(OPCIONES),
      [LISTA]: () => Response.json(lista([ADMIN, MEDICO, APOYO])),
      ...respuestas,
    },
  });
}

const cuerpo = (init?: RequestInit) => JSON.parse(String(init?.body)) as unknown;

describe('Página Usuarios', () => {
  it('lista los usuarios con su resumen, estado y acciones, y filtra', async () => {
    const usuarioEvt = userEvent.setup();
    abrirUsuarios({
      [`${LISTA}&estado=inactivo`]: () => Response.json(lista([APOYO])),
      [`${LISTA}&q=zz`]: () => Response.json(lista([])),
    });

    const tabla = await screen.findByRole('table', { name: 'Usuarios' }, CARGA);
    expect(
      within(tabla)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual(['Nombre', 'Usuario', 'Rol', 'Base', 'Estado', 'Último acceso', 'Acciones']);
    const filaMedico = within(tabla).getByText('cmedico').closest('tr')!;
    expect(filaMedico).toHaveTextContent('Bloqueado');
    expect(filaMedico).toHaveTextContent('Nunca');
    expect(within(tabla).getByText('lapoyo').closest('tr')).toHaveTextContent(
      /Inactivo.*\+1 permiso extra|\+1 permiso extra.*Inactivo/,
    );
    // Uno mismo no se puede desactivar
    expect(
      within(tabla).getByRole('button', { name: 'No puedes desactivar tu propia cuenta' }),
    ).toBeDisabled();
    expect(screen.getByText('Bloqueados').parentElement).toHaveTextContent('1');

    await usuarioEvt.selectOptions(screen.getByLabelText('Estado'), 'inactivo');
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Usuarios' })).not.toHaveTextContent('cmedico'),
    );
    expect(screen.getByRole('table', { name: 'Usuarios' })).toHaveTextContent('lapoyo');

    await usuarioEvt.selectOptions(screen.getByLabelText('Estado'), '');
    await usuarioEvt.type(screen.getByRole('searchbox', { name: 'Buscar usuario' }), 'zz');
    expect(await screen.findByText('Ningún usuario coincide con la búsqueda.')).toBeInTheDocument();
  });

  it('crea un usuario médico: pide su código y envía los datos normalizados', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    abrirUsuarios({
      'POST /api/v1/usuarios': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return Response.json(usuario(9, 'pnuevo'), { status: 201 });
      },
    });

    await usuarioEvt.click(await screen.findByRole('button', { name: 'Nuevo usuario' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Nuevo usuario' });
    const m = within(modal);
    await usuarioEvt.type(m.getByLabelText('Cédula'), '0102030400');
    await usuarioEvt.type(m.getByLabelText('Fecha de nacimiento'), '1988-02-10');
    await usuarioEvt.selectOptions(m.getByLabelText('Sexo'), 'hombre');
    await usuarioEvt.type(m.getByLabelText('Nombres'), 'Pedro');
    await usuarioEvt.type(m.getByLabelText('Apellidos'), 'Nuevo Ficticio');
    await usuarioEvt.type(m.getByLabelText('Nombre de usuario'), 'PNuevo');
    await usuarioEvt.selectOptions(m.getByLabelText('Rol'), 'medico_ocupacional');
    await usuarioEvt.type(m.getByLabelText('Contraseña'), 'Clave segura 2026');
    await usuarioEvt.selectOptions(m.getByLabelText('Base'), '2');
    await usuarioEvt.selectOptions(m.getByLabelText('Cargo'), '5');

    await usuarioEvt.click(m.getByRole('button', { name: 'Crear usuario' }));
    expect(await m.findByText('Ingresa el código del médico')).toBeInTheDocument();
    expect(enviado).toBeUndefined();

    await usuarioEvt.type(m.getByLabelText('Código del médico'), 'MSP-77');
    await usuarioEvt.click(m.getByRole('button', { name: 'Crear usuario' }));

    expect(await screen.findByText('Usuario pnuevo creado')).toBeInTheDocument();
    expect(enviado).toEqual({
      cedula: '0102030400',
      fechaNacimiento: '1988-02-10',
      sexo: 'hombre',
      nombres: 'Pedro',
      apellidos: 'Nuevo Ficticio',
      correo: null,
      nombreUsuario: 'pnuevo',
      rol: 'medico_ocupacional',
      contrasena: 'Clave segura 2026',
      idBase: 2,
      idCargo: 5,
      codigoMedico: 'MSP-77',
    });
  });

  it('los datos repetidos que devuelve la API se muestran en su campo', async () => {
    const usuarioEvt = userEvent.setup();
    abrirUsuarios({
      'PATCH /api/v1/usuarios/3': () =>
        problema(409, 'Ese nombre de usuario ya está en uso', {
          errores: [{ campo: 'nombreUsuario', mensaje: 'Ese nombre de usuario ya está en uso' }],
        }),
    });

    await usuarioEvt.click(await screen.findByRole('button', { name: 'Editar lapoyo' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Editar usuario' });
    const guardar = within(modal).getByRole('button', { name: 'Guardar cambios' });
    expect(guardar).toBeDisabled();
    expect(within(modal).queryByLabelText('Contraseña')).not.toBeInTheDocument();

    const nombreUsuario = within(modal).getByLabelText('Nombre de usuario');
    await usuarioEvt.clear(nombreUsuario);
    await usuarioEvt.type(nombreUsuario, 'cmedico');
    await usuarioEvt.click(guardar);

    expect(
      await within(modal).findByText('Ese nombre de usuario ya está en uso'),
    ).toBeInTheDocument();
    expect(nombreUsuario).toHaveAttribute('aria-invalid', 'true');
  });

  it('permisos: los del rol están fijos y se guardan solo los extra', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    abrirUsuarios({
      'PUT /api/v1/usuarios/2/permisos': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return Response.json({ ...MEDICO, permisosExtra: ['reportes'] });
      },
    });

    await usuarioEvt.click(
      await screen.findByRole('button', { name: 'Permisos de cmedico' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Permisos del usuario' });
    const atenciones = within(modal).getByRole('checkbox', { name: 'Registrar atenciones' });
    expect(atenciones).toBeChecked();
    expect(atenciones).toBeDisabled();
    const guardar = within(modal).getByRole('button', { name: 'Guardar permisos' });
    expect(guardar).toBeDisabled();

    await usuarioEvt.click(
      within(modal).getByRole('checkbox', { name: 'Ver y exportar reportes' }),
    );
    await usuarioEvt.click(guardar);

    expect(await screen.findByText('Permisos de cmedico guardados')).toBeInTheDocument();
    expect(enviado).toEqual({ permisos: ['reportes'] });
  });

  it('restablece la contraseña después de confirmarla', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    abrirUsuarios({
      'POST /api/v1/usuarios/2/contrasena': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return new Response(null, { status: 204 });
      },
    });

    await usuarioEvt.click(
      await screen.findByRole('button', { name: 'Restablecer contraseña de cmedico' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Restablecer contraseña' });
    expect(modal).toHaveTextContent('La cuenta está bloqueada: se desbloqueará.');
    await usuarioEvt.type(within(modal).getByLabelText('Nueva contraseña'), 'Nueva clave 2027');
    await usuarioEvt.type(within(modal).getByLabelText('Repite la contraseña'), 'Otra clave 2027');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Restablecer' }));
    expect(await within(modal).findByText('Las contraseñas no coinciden')).toBeInTheDocument();

    const confirmacion = within(modal).getByLabelText('Repite la contraseña');
    await usuarioEvt.clear(confirmacion);
    await usuarioEvt.type(confirmacion, 'Nueva clave 2027');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Restablecer' }));

    expect(
      await screen.findByText(
        'Contraseña de cmedico restablecida. Se cerraron sus sesiones abiertas.',
      ),
    ).toBeInTheDocument();
    expect(enviado).toEqual({ contrasena: 'Nueva clave 2027' });
  });

  it('desactiva un usuario después de confirmar', async () => {
    const usuarioEvt = userEvent.setup();
    let enviado: unknown;
    abrirUsuarios({
      'PATCH /api/v1/usuarios/2/estado': (init?: RequestInit) => {
        enviado = cuerpo(init);
        return Response.json({ ...MEDICO, estado: 'inactivo' });
      },
    });

    await usuarioEvt.click(
      await screen.findByRole('button', { name: 'Desactivar cmedico' }, CARGA),
    );
    const modal = await screen.findByRole('dialog', { name: 'Desactivar usuario' });
    expect(modal).toHaveTextContent('se cerrarán sus sesiones abiertas');
    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByText('Usuario cmedico desactivado')).toBeInTheDocument();
    expect(enviado).toEqual({ estado: 'inactivo' });
  });

  it('la X y "Cancelar" cierran los modales sin guardar', async () => {
    const usuarioEvt = userEvent.setup();
    const { fetchSimulado } = abrirUsuarios();
    const cerrarCon = async (boton: string, dialogo: string, nombre: string) => {
      await usuarioEvt.click(await screen.findByRole('button', { name: boton }, CARGA));
      const modal = await screen.findByRole('dialog', { name: dialogo });
      await usuarioEvt.click(within(modal).getAllByRole('button', { name: nombre })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    };

    await cerrarCon('Nuevo usuario', 'Nuevo usuario', 'Cerrar');
    await cerrarCon('Editar cmedico', 'Editar usuario', 'Cancelar');
    await cerrarCon('Permisos de cmedico', 'Permisos del usuario', 'Cerrar');
    await cerrarCon('Restablecer contraseña de cmedico', 'Restablecer contraseña', 'Cerrar');
    await cerrarCon('Activar lapoyo', 'Activar usuario', 'Cerrar');

    // Ninguna escritura a la API de usuarios
    expect(
      fetchSimulado.mock.calls.filter(
        ([url, init]) => String(url).includes('/usuarios') && init?.method !== undefined,
      ),
    ).toEqual([]);
  });
});
