import { fechaLocal, instanteDeHoraLocal, type PersonalCapacitacion, sumarDias } from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problema, renderizarEn, USUARIO_MEDICO } from '../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
});

const CARGA = { timeout: 5000 };
const hoy = fechaLocal(new Date());
const [anio, mes] = hoy.split('-').map(Number);

const persona = (
  id: number,
  apellidos: string,
  base: string,
  cargo: string,
  correo: string | null = `p${id}@ejemplo.ec`,
): PersonalCapacitacion => ({
  id,
  nombres: 'Ana',
  apellidos,
  cedula: `17000000${id}`,
  correo,
  base,
  cargo,
});

const PERSONAL = [
  persona(1, 'Pérez', 'Guaranda', 'Técnico'),
  persona(2, 'López', 'Guaranda', 'Supervisor'),
  persona(3, 'Mora', 'Riobamba', 'Técnico', null),
];

function abrir(respuestas = {}) {
  return renderizarEn(`/medico/capacitaciones?anio=${anio}&mes=${mes}`, {
    usuario: USUARIO_MEDICO,
    respuestas: {
      [`/api/v1/capacitaciones?anio=${anio}&mes=${mes}`]: () => Response.json([]),
      '/api/v1/capacitaciones/personal': () => Response.json(PERSONAL),
      ...respuestas,
    },
  });
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(await screen.findByRole('button', { name: 'Nueva capacitación' }, CARGA));
  return screen.findByRole('dialog', { name: 'Nueva capacitación' });
}

const siguiente = (modal: HTMLElement) => within(modal).getByRole('button', { name: 'Siguiente' });

describe('Nueva capacitación', () => {
  // El formulario empieza hoy a las 08:00: se fija la hora del reloj para que esa hora no haya pasado
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(instanteDeHoraLocal(`${hoy}T07:00`));
  });
  afterEach(() => vi.useRealTimers());

  it('recorre los pasos y envía los datos en un multipart', async () => {
    const usuario = userEvent.setup();
    let cuerpo: FormData | undefined;
    abrir({
      'POST /api/v1/capacitaciones': (init?: RequestInit) => {
        cuerpo = init?.body as FormData;
        return Response.json(
          {
            id: 9,
            fecha: hoy,
            hora: '08:00',
            tema: 'Trabajo seguro en altura',
            duracionMinutos: 120,
            detalle: null,
            matriculados: 2,
            asistieron: null,
            registradoPor: 'Carlos',
            registradoEn: new Date().toISOString(),
            moodle: { estado: 'creado', url: 'https://moodle.example.com/course/view.php?id=4' },
            avisos: ['1 persona no se matriculó en Moodle porque no tiene correo registrado.'],
          },
          { status: 201 },
        );
      },
    });
    const modal = await abrirFormulario(usuario);

    // 1. Datos: no avanza sin los obligatorios
    await usuario.click(siguiente(modal));
    expect(await within(modal).findByText('Escribe el tema')).toBeInTheDocument();
    expect(within(modal).getByText('Elige las horas')).toBeInTheDocument();
    await usuario.type(within(modal).getByLabelText('Tema'), 'Trabajo seguro en altura');
    // La duración se elige: 0 h 00 min no es válido
    await usuario.selectOptions(within(modal).getByLabelText('Horas'), '0 h');
    await usuario.click(siguiente(modal));
    expect(await within(modal).findByText('La duración mínima es 15 minutos')).toBeInTheDocument();
    await usuario.selectOptions(within(modal).getByLabelText('Horas'), '2 h');
    await usuario.click(siguiente(modal));

    // 2. Temas a tratar: agregar uno no marca como error los que aún están vacíos
    const temas = await within(modal).findByRole('region', { name: 'Subtemas' });
    await usuario.click(within(temas).getByRole('button', { name: 'Agregar subtema' }));
    expect(within(temas).queryByText('Escribe el subtema')).not.toBeInTheDocument();
    await usuario.click(within(temas).getByRole('button', { name: 'Quitar el subtema 2' }));
    await usuario.click(siguiente(modal));
    expect(await within(temas).findByText('Escribe el subtema')).toBeInTheDocument();
    await usuario.type(within(temas).getByLabelText('Título'), 'Uso del arnés');
    await usuario.click(within(temas).getByRole('button', { name: 'Agregar subtema' }));
    await usuario.type(within(temas).getAllByLabelText('Título')[1]!, 'Rescate');
    await usuario.click(siguiente(modal));

    // 3. Matrícula: hay que elegir a alguien
    const matricula = await within(modal).findByRole('region', { name: 'Matrícula' });
    await usuario.click(within(modal).getByRole('button', { name: 'Registrar capacitación' }));
    expect(
      await within(matricula).findByText('Elige al menos una persona para matricular'),
    ).toBeInTheDocument();
    await usuario.selectOptions(within(matricula).getByLabelText('Base'), 'Guaranda');
    await usuario.click(within(matricula).getByRole('button', { name: 'Marcar los 2 mostrados' }));
    expect(within(matricula).getByText('2 personas seleccionadas')).toBeInTheDocument();
    await usuario.click(within(modal).getByRole('button', { name: 'Registrar capacitación' }));

    expect(
      await screen.findByText('Capacitación «Trabajo seguro en altura» registrada'),
    ).toBeInTheDocument();
    expect(screen.getByText(/no se matriculó en Moodle/)).toBeInTheDocument();
    // El material y las evaluaciones se cargan en el curso
    expect(
      screen.getByRole('button', { name: 'Agregar material y evaluaciones en Moodle' }),
    ).toBeEnabled();
    expect(JSON.parse(String(cuerpo!.get('datos')))).toEqual({
      tema: 'Trabajo seguro en altura',
      fecha: hoy,
      hora: '08:00',
      duracionMinutos: 120,
      detalle: null,
      temas: [
        { titulo: 'Uso del arnés', descripcion: null },
        { titulo: 'Rescate', descripcion: null },
      ],
      personal: [1, 2],
    });
  }, 30_000);

  it('no acepta una fecha ni una hora pasadas, ni pasar sin temas', async () => {
    const usuario = userEvent.setup();
    abrir();
    const modal = await abrirFormulario(usuario);

    await usuario.type(within(modal).getByLabelText('Tema'), 'Pausas activas');
    await usuario.clear(within(modal).getByLabelText('Fecha'));
    await usuario.type(within(modal).getByLabelText('Fecha'), sumarDias(hoy, -1));
    await usuario.selectOptions(within(modal).getByLabelText('Horas'), '1 h');
    await usuario.click(siguiente(modal));
    expect(
      await within(modal).findByText('La fecha no puede ser anterior a hoy'),
    ).toBeInTheDocument();

    // Hoy solo se ofrecen los horarios que aún no pasan; la hora elegida que ya pasó se cambia sola
    vi.setSystemTime(instanteDeHoraLocal(`${hoy}T12:18`));
    await usuario.clear(within(modal).getByLabelText('Fecha'));
    await usuario.type(within(modal).getByLabelText('Fecha'), hoy);
    const hora = within(modal).getByLabelText<HTMLSelectElement>('Hora de inicio');
    await waitFor(() => expect(hora.value).toBe('12:30'));
    const horarios = within(hora)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(horarios).not.toContain('10:00');
    expect(horarios).not.toContain('12:15');
    expect(horarios[0]).toBe('12:30');
    expect(within(modal).getByLabelText('Fecha')).toHaveAttribute('min', hoy);
    await usuario.selectOptions(hora, '14:00');
    await usuario.click(siguiente(modal));
    const temas = await within(modal).findByRole('region', { name: 'Subtemas' });
    await usuario.click(within(temas).getByRole('button', { name: 'Quitar el subtema 1' }));
    await usuario.click(siguiente(modal));
    expect(await within(temas).findByText('Agrega al menos un subtema')).toBeInTheDocument();
  });

  it('en la matrícula busca, avisa de quien no tiene correo y selecciona a todos', async () => {
    const usuario = userEvent.setup();
    abrir();
    const modal = await abrirFormulario(usuario);
    await usuario.type(within(modal).getByLabelText('Tema'), 'Pausas activas');
    await usuario.selectOptions(within(modal).getByLabelText('Horas'), '1 h');
    await usuario.click(siguiente(modal));
    await usuario.type(await within(modal).findByLabelText('Título'), 'Estiramientos');
    await usuario.click(siguiente(modal));

    const matricula = await within(modal).findByRole('region', { name: 'Matrícula' });
    await usuario.type(within(matricula).getByRole('searchbox'), 'mora');
    const tabla = within(matricula).getByRole('table', { name: 'Personal para matricular' });
    expect(within(tabla).getAllByRole('row')).toHaveLength(2);
    expect(within(tabla).getByText('Sin correo')).toBeInTheDocument();
    await usuario.click(within(tabla).getByRole('checkbox', { name: 'Matricular a Mora Ana' }));
    expect(within(matricula).getByText('1 persona elegida no tiene correo')).toBeInTheDocument();

    await usuario.clear(within(matricula).getByRole('searchbox'));
    await usuario.click(within(matricula).getByRole('button', { name: 'Marcar todo' }));
    expect(within(matricula).getByText('3 personas seleccionadas')).toBeInTheDocument();
    await usuario.click(within(matricula).getByRole('button', { name: 'Desmarcar todo' }));
    expect(within(matricula).getByText('0 personas seleccionadas')).toBeInTheDocument();
  });

  it('los errores de la API vuelven al paso del campo', async () => {
    const usuario = userEvent.setup();
    abrir({
      'POST /api/v1/capacitaciones': () =>
        problema(400, 'Datos no válidos', {
          errores: [{ campo: 'temas.0.titulo', mensaje: 'Ya existe ese tema en Moodle' }],
        }),
    });
    const modal = await abrirFormulario(usuario);
    await usuario.type(within(modal).getByLabelText('Tema'), 'Pausas activas');
    await usuario.selectOptions(within(modal).getByLabelText('Horas'), '1 h');
    await usuario.click(siguiente(modal));
    await usuario.type(await within(modal).findByLabelText('Título'), 'Estiramientos');
    await usuario.click(siguiente(modal));
    const matricula = await within(modal).findByRole('region', { name: 'Matrícula' });
    await usuario.click(within(matricula).getByRole('button', { name: 'Marcar todo' }));
    await usuario.click(within(modal).getByRole('button', { name: 'Registrar capacitación' }));

    const temas = await within(modal).findByRole('region', { name: 'Subtemas' });
    expect(await within(temas).findByText('Ya existe ese tema en Moodle')).toBeInTheDocument();
  });

  it('pide confirmar antes de cerrar si ya se ingresó algo', async () => {
    const usuario = userEvent.setup();
    abrir();

    // Vacío: se cierra sin preguntar
    let modal = await abrirFormulario(usuario);
    await usuario.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog', { name: 'Nueva capacitación' })).not.toBeInTheDocument();

    // Con contenido: pregunta, y «Seguir editando» conserva lo escrito
    modal = await abrirFormulario(usuario);
    await usuario.type(within(modal).getByLabelText('Tema'), 'Pausas activas');
    await usuario.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    let confirmacion = await screen.findByRole('dialog', { name: '¿Descartar la capacitación?' });
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Seguir editando' }));
    expect(
      screen.queryByRole('dialog', { name: '¿Descartar la capacitación?' }),
    ).not.toBeInTheDocument();
    expect(within(modal).getByLabelText('Tema')).toHaveValue('Pausas activas');

    // La X también pregunta; «Descartar» cierra
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    confirmacion = await screen.findByRole('dialog', { name: '¿Descartar la capacitación?' });
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByRole('dialog', { name: 'Nueva capacitación' })).not.toBeInTheDocument();
  });
});
