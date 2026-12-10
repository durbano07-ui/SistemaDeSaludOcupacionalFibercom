import type {
  AccesosFallidos,
  DetalleAuditoria,
  ListaAuditoria,
  ListaSesiones,
  OpcionesLogs,
  RegistroAuditoria,
} from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderizarEn, USUARIO_ADMIN } from '../../test/renderizar';
import { ultimosDias } from './formato-logs';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** La página se carga de forma perezosa: la primera espera necesita más margen. */
const CARGA = { timeout: 5000 };
const { desde, hasta } = ultimosDias(7);

const OPCIONES: OpcionesLogs = {
  usuarios: [
    { id: 1, nombre: 'Prueba Administradora Andrea Sofía', nombreUsuario: 'admin' },
    { id: 2, nombre: 'Ficticio Médico Carlos Andrés', nombreUsuario: 'medico' },
  ],
  modulos: ['auth', 'pacientes', 'usuarios'],
};

const registro = (id: string, otros: Partial<RegistroAuditoria> = {}): RegistroAuditoria => ({
  id,
  fecha: '2026-12-07T15:30:00.000Z',
  usuario: { id: 1, nombre: 'Prueba Administradora Andrea Sofía', nombreUsuario: 'admin' },
  usuarioIntentado: null,
  accion: 'actualizar',
  modulo: 'usuarios',
  entidad: 'usuario',
  idEntidad: '7',
  paciente: null,
  descripcion: 'Editar usuario medico',
  ip: '192.168.1.20',
  idSesion: '15',
  tieneCambios: true,
  ...otros,
});

const REGISTROS: RegistroAuditoria[] = [
  registro('103'),
  registro('102', {
    accion: 'leer',
    modulo: 'pacientes',
    entidad: null,
    idEntidad: null,
    descripcion: 'Ver la historia clínica',
    paciente: { id: 40, nombre: 'Auditada Lucía', cedula: '0102030400' },
    tieneCambios: false,
  }),
  registro('101', {
    usuario: null,
    usuarioIntentado: 'adminn',
    accion: 'login_fallido',
    modulo: 'auth',
    descripcion: 'Usuario inexistente',
    ip: '10.0.0.9',
    idSesion: null,
    tieneCambios: false,
  }),
];

const lista = (registros: RegistroAuditoria[], total = registros.length): ListaAuditoria => ({
  pagina: 1,
  tamano: 50,
  total,
  registros,
});

/** URL de la auditoría con los parámetros en el orden en que los arma la página. */
function urlAuditoria(filtros: Record<string, string> = {}, pagina = 1) {
  const parametros = new URLSearchParams();
  for (const [clave, valor] of Object.entries({ desde, hasta, ...filtros })) {
    if (valor) parametros.set(clave, valor);
  }
  parametros.set('pagina', String(pagina));
  parametros.set('tamano', '50');
  return `/api/v1/logs/auditoria?${parametros.toString()}`;
}

const DETALLE: DetalleAuditoria = {
  ...registro('103'),
  valorAnterior: { correo: 'antes@fibercom.ec', rol: 'apoyo' },
  valorNuevo: { correo: 'despues@fibercom.ec', rol: 'apoyo' },
  agenteUsuario:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
};

const SESIONES: ListaSesiones = {
  pagina: 1,
  tamano: 50,
  total: 3,
  resumen: { abiertas: 4, activasAhora: 2, usuariosConectados: 2 },
  sesiones: [
    {
      id: '30',
      usuario: { id: 1, nombre: 'Prueba Administradora Andrea Sofía', nombreUsuario: 'admin' },
      inicio: '2026-12-07T15:00:00.000Z',
      ultimaActividad: '2026-12-07T15:40:00.000Z',
      fin: null,
      estado: 'abierta',
      motivoCierre: null,
      ip: '192.168.1.20',
      agenteUsuario: DETALLE.agenteUsuario,
    },
    {
      id: '29',
      usuario: { id: 2, nombre: 'Ficticio Médico Carlos Andrés', nombreUsuario: 'medico' },
      inicio: '2026-12-06T13:00:00.000Z',
      ultimaActividad: '2026-12-06T14:00:00.000Z',
      fin: '2026-12-06T14:05:00.000Z',
      estado: 'cerrada',
      motivoCierre: 'revocada',
      ip: '192.168.1.30',
      agenteUsuario: null,
    },
    {
      id: '28',
      usuario: { id: 2, nombre: 'Ficticio Médico Carlos Andrés', nombreUsuario: 'medico' },
      inicio: '2026-12-01T13:00:00.000Z',
      ultimaActividad: '2026-12-01T13:10:00.000Z',
      fin: null,
      estado: 'vencida',
      motivoCierre: null,
      ip: '192.168.1.30',
      agenteUsuario: null,
    },
  ],
};

const FALLIDOS: AccesosFallidos = {
  intentos: 7,
  cuentasBloqueadas: 1,
  ipsDistintas: 2,
  porUsuario: [
    {
      usuario: { id: 2, nombre: 'Ficticio Médico Carlos Andrés', nombreUsuario: 'medico' },
      usuarioIntentado: null,
      intentos: 5,
      ultimo: '2026-12-07T14:00:00.000Z',
    },
    { usuario: null, usuarioIntentado: 'adminn', intentos: 2, ultimo: '2026-12-07T13:00:00.000Z' },
  ],
  porIp: [
    { ip: '10.0.0.9', intentos: 6, ultimo: '2026-12-07T14:00:00.000Z' },
    { ip: '192.168.1.30', intentos: 1, ultimo: '2026-12-07T10:00:00.000Z' },
  ],
};

function abrirLogs(respuestas: Record<string, (init?: RequestInit) => Response> = {}) {
  return renderizarEn('/admin/logs', {
    usuario: USUARIO_ADMIN,
    respuestas: {
      '/api/v1/logs/opciones': () => Response.json(OPCIONES),
      [urlAuditoria()]: () => Response.json(lista(REGISTROS)),
      '/api/v1/logs/auditoria/103': () => Response.json(DETALLE),
      '/api/v1/logs/sesiones?pagina=1&tamano=50': () => Response.json(SESIONES),
      ...respuestas,
    },
  });
}

const tabla = (nombre: string) => screen.findByRole('table', { name: nombre }, CARGA);
const columna = async (nombre: string, indice: number) =>
  within(await tabla(nombre))
    .getAllByRole('row')
    .slice(1)
    .map((fila) => within(fila).getAllByRole('cell')[indice]?.textContent);

describe('Página Logs', () => {
  it('muestra la auditoría de los últimos 7 días con usuario, acción, paciente e intento', async () => {
    abrirLogs();

    expect(await columna('Registro de auditoría', 1)).toEqual([
      'Prueba Administradora Andrea Sofíaadmin',
      'Prueba Administradora Andrea Sofíaadmin',
      'Usuario inexistente: «adminn»',
    ]);
    expect(await columna('Registro de auditoría', 2)).toEqual([
      'Modificación',
      'Consulta',
      'Inicio de sesión fallido',
    ]);
    expect(await columna('Registro de auditoría', 4)).toEqual([
      'Editar usuario medico',
      'Ver la historia clínicaPaciente: Auditada Lucía · 0102030400',
      'Usuario inexistente',
    ]);
    // 15:30 UTC = 10:30 en Ecuador
    expect((await columna('Registro de auditoría', 0))[0]).toBe('07/12/2026 10:30:00');
    expect(screen.getByLabelText('Desde')).toHaveValue(desde);
    expect(screen.getByLabelText('Hasta')).toHaveValue(hasta);
  });

  it('filtra por acción, módulo, usuario y texto', async () => {
    const usuarioEvt = userEvent.setup();
    const filtrada = vi.fn(() => Response.json(lista([REGISTROS[2]!])));
    abrirLogs({
      [urlAuditoria({ idUsuario: '2', accion: 'login_fallido', modulo: 'auth', q: 'adminn' })]:
        filtrada,
    });
    await tabla('Registro de auditoría');

    await usuarioEvt.selectOptions(screen.getByLabelText('Acción'), 'login_fallido');
    await usuarioEvt.selectOptions(screen.getByLabelText('Módulo'), 'auth');
    await usuarioEvt.selectOptions(screen.getByLabelText('Usuario'), '2');
    await usuarioEvt.type(
      screen.getByRole('searchbox', { name: 'Buscar en la auditoría' }),
      'adminn',
    );

    await waitFor(() => expect(filtrada).toHaveBeenCalled());
    expect(await columna('Registro de auditoría', 2)).toEqual(['Inicio de sesión fallido']);
  });

  it('un rango al revés se marca y no se consulta', async () => {
    const usuarioEvt = userEvent.setup();
    const { fetchSimulado } = abrirLogs();
    await tabla('Registro de auditoría');

    const campoDesde = screen.getByLabelText('Desde');
    await usuarioEvt.clear(campoDesde);
    await usuarioEvt.type(campoDesde, '2099-01-01');
    expect(screen.getByText('"Desde" no puede ser posterior a "Hasta"')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar a Excel' })).toBeDisabled();
    expect(fetchSimulado.mock.calls.some(([url]) => String(url).includes('desde=2099-01-01'))).toBe(
      false,
    );
  });

  it('el detalle muestra los datos y el cambio campo por campo', async () => {
    const usuarioEvt = userEvent.setup();
    abrirLogs();

    await usuarioEvt.click(
      await screen.findByRole(
        'button',
        { name: 'Ver el detalle del registro #103 (con cambios)' },
        CARGA,
      ),
    );
    const modal = await screen.findByRole('dialog', { name: 'Registro de auditoría #103' });
    expect(await within(modal).findByText('Chrome 142 · Windows')).toBeInTheDocument();
    expect(within(modal).getByText('usuario #7')).toBeInTheDocument();

    const cambios = within(modal).getByRole('table', { name: 'Cambios' });
    const filas = within(cambios).getAllByRole('row').slice(1);
    expect(filas.map((f) => f.textContent)).toEqual([
      'correoantes@fibercom.ecdespues@fibercom.ec',
      'rolapoyoapoyo',
    ]);
    // Solo se resalta lo que cambió
    expect(filas[0]).toHaveClass('smo-logs__cambio');
    expect(filas[1]).not.toHaveClass('smo-logs__cambio');

    await usuarioEvt.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('exporta a Excel con los filtros aplicados', async () => {
    const usuarioEvt = userEvent.setup();
    // jsdom no crea URLs de blobs ni descarga: se simulan y se revisa el enlace
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }),
    );
    const descargados: string[] = [];
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      descargados.push(this.download);
    });
    const excel = vi.fn(
      () =>
        new Response(new Blob(['xlsx']), {
          headers: { 'Content-Disposition': 'attachment; filename="auditoria-2026-12-07.xlsx"' },
        }),
    );
    abrirLogs({
      [`/api/v1/logs/auditoria/excel?${new URLSearchParams({ desde, hasta }).toString()}`]: excel,
    });

    await usuarioEvt.click(await screen.findByRole('button', { name: 'Exportar a Excel' }, CARGA));
    expect(await screen.findByText('Se descargó auditoria-2026-12-07.xlsx.')).toBeInTheDocument();
    expect(excel).toHaveBeenCalledTimes(1);
    expect(descargados).toEqual(['auditoria-2026-12-07.xlsx']);
    clic.mockRestore();
  });

  it('sesiones: resumen, estado con motivo, navegador y filtro', async () => {
    const usuarioEvt = userEvent.setup();
    const abiertas = vi.fn(() =>
      Response.json({ ...SESIONES, total: 1, sesiones: SESIONES.sesiones.slice(0, 1) }),
    );
    abrirLogs({ '/api/v1/logs/sesiones?pagina=1&tamano=50&estado=abierta': abiertas });

    await usuarioEvt.click(await screen.findByRole('tab', { name: 'Sesiones' }, CARGA));
    expect(await columna('Sesiones', 3)).toEqual([
      'Abierta',
      'CerradaCerrada por el administrador',
      'Vencida',
    ]);
    expect(await columna('Sesiones', 5)).toEqual([
      '192.168.1.20Chrome 142 · Windows',
      '192.168.1.30Navegador desconocido',
      '192.168.1.30Navegador desconocido',
    ]);
    expect(
      screen.getByText('Activas ahora', { selector: '.smo-indicador__titulo' }).parentElement,
    ).toHaveTextContent('2');

    await usuarioEvt.selectOptions(screen.getByLabelText('Estado'), 'abierta');
    await waitFor(() => expect(abiertas).toHaveBeenCalled());
    expect(await columna('Sesiones', 3)).toEqual(['Abierta']);
  });

  it('accesos fallidos: resumen, por usuario y por IP, y los intentos uno por uno', async () => {
    const usuarioEvt = userEvent.setup();
    abrirLogs({
      [`/api/v1/logs/accesos-fallidos?${new URLSearchParams({ desde, hasta }).toString()}`]: () =>
        Response.json(FALLIDOS),
      [urlAuditoria({ accion: 'login_fallido,cuenta_bloqueada,acceso_bd_fallido' })]: () =>
        Response.json(lista([REGISTROS[2]!])),
    });

    await usuarioEvt.click(await screen.findByRole('tab', { name: 'Accesos fallidos' }, CARGA));
    expect(await columna('Intentos fallidos por usuario', 0)).toEqual([
      'Ficticio Médico Carlos Andrésmedico',
      'Usuario inexistente: «adminn»',
    ]);
    expect(await columna('Intentos fallidos por IP', 1)).toEqual(['6', '1']);
    expect(
      screen.getByText('Cuentas bloqueadas', { selector: '.smo-indicador__titulo' }).parentElement,
    ).toHaveTextContent('1');
    expect(await columna('Intentos fallidos', 2)).toEqual(['Inicio de sesión fallido']);
  });
});
