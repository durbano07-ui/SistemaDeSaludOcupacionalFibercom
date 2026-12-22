import type {
  AtencionDetalle,
  AtencionListada,
  HistoriaDetalle,
  ResumenPaciente,
  ReunionVirtual,
} from '@smo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ultimosMeses } from '../lib/fecha';
import { problema, renderizarEn, USUARIO_MEDICO } from '../test/renderizar';

afterEach(() => {
  vi.unstubAllGlobals();
});

const MES = ultimosMeses(1)[0]!;

function resumen(cambios: Partial<ResumenPaciente> = {}): ResumenPaciente {
  return {
    id: 5,
    apellidos: 'Chimbo Guamán',
    nombres: 'Luis Alberto',
    cedula: '0250010015',
    edad: 41,
    sexo: 'hombre',
    cargo: 'Técnico instalador',
    departamento: 'Operaciones técnicas',
    base: 'Guaranda',
    correo: 'luis.chimbo@gmail.com',
    alergias: 'Penicilina',
    condiciones: [{ tipo: 'discapacidad', nombre: 'Discapacidad física', detalle: '40 %' }],
    casoAbierto: {
      id: 9,
      cie10: { codigo: 'M54.5', descripcion: 'Lumbago no especificado' },
      fechaApertura: '2026-11-02',
    },
    ...cambios,
  };
}

function atencionListada(n: number): AtencionListada {
  return {
    id: n,
    codigo: `ATE-2026-${String(n).padStart(4, '0')}`,
    fecha: `2026-${n > 6 ? '10' : '11'}-${String(10 + (n % 15)).padStart(2, '0')}T14:00:00.000Z`,
    tipoAtencion: n === 1 ? 'primera' : 'subsecuente',
    paciente: { id: 5, apellidos: 'Chimbo Guamán', nombres: 'Luis Alberto', cedula: '0250010015' },
    cargo: 'Técnico instalador',
    motivo: `Motivo ${n}`,
    diagnostico: { codigo: 'M54.5', descripcion: 'Lumbago no especificado' },
    diagnosticosAdicionales: n === 3 ? [{ codigo: 'R51', descripcion: 'Cefalea' }] : [],
    tieneReceta: n % 2 === 0,
    tieneCertificado: n === 3,
    recetaEnviada: null,
    certificadoEnviado: null,
  };
}

/** Pantalla del médico con el paciente 5 ya seleccionado (?paciente=5). */
function abrirPaciente(paciente: ResumenPaciente, respuestas = {}) {
  return renderizarEn('/medico?paciente=5', {
    usuario: USUARIO_MEDICO,
    respuestas: {
      '/api/v1/pacientes/5': () => Response.json(paciente),
      [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
        Response.json({ mes: MES, atenciones: [atencionListada(1), atencionListada(3)] }),
      '/api/v1/cie10?q=S61': () =>
        Response.json([{ codigo: 'S61.0', descripcion: 'Herida de dedo(s) de la mano' }]),
      '/api/v1/cie10?q=M': () =>
        Response.json([
          { codigo: 'M00', descripcion: 'Artritis piógena' },
          { codigo: 'M01', descripcion: 'Infecciones directas de la articulación' },
        ]),
      '/api/v1/cie10?q=M54': () =>
        Response.json([{ codigo: 'M54.5', descripcion: 'Lumbago no especificado' }]),
      '/api/v1/medicamentos?q=amoxicilina': () =>
        Response.json([
          {
            id: 1,
            nombre: 'Amoxicilina',
            presentacion: 'Cápsula',
            concentracion: '500 mg',
            grupoFarmacologico: 'Penicilinas',
          },
        ]),
      ...respuestas,
    },
  });
}

async function abrirNuevaAtencion(boton = 'Nueva atención') {
  const usuario = userEvent.setup();
  await usuario.click(await screen.findByRole('button', { name: boton }));
  const modal = await screen.findByRole('dialog', { name: 'Nueva atención' });
  return { usuario, modal };
}

/** Abre una etapa del formulario "Nueva atención" con su pestaña. */
async function irAEtapa(
  usuario: ReturnType<typeof userEvent.setup>,
  modal: HTMLElement,
  nombre: 'Consulta' | 'Examen físico' | 'Diagnóstico' | 'Receta' | 'Certificado y cita',
) {
  await usuario.click(within(modal).getByRole('tab', { name: new RegExp(nombre) }));
}

async function elegirEnCombo(
  usuario: ReturnType<typeof userEvent.setup>,
  nombre: string,
  texto: string,
  opcion: RegExp,
) {
  await usuario.type(screen.getByRole('combobox', { name: nombre }), texto);
  await usuario.click(await screen.findByRole('option', { name: opcion }, { timeout: 2000 }));
}

/** Borradores de "Nueva atención" guardados (sin contar otras cosas, como los recientes). */
const borradores = () =>
  Object.keys(localStorage).filter((k) => k.startsWith('smo:borrador-atencion:')).length;

describe('Búsqueda y tarjeta del paciente', () => {
  it('busca desde 2 caracteres, selecciona y muestra la tarjeta con alergias en rojo', async () => {
    const usuario = userEvent.setup();
    renderizarEn('/medico', {
      usuario: USUARIO_MEDICO,
      respuestas: {
        '/api/v1/pacientes?q=chim': () =>
          Response.json([
            {
              id: 5,
              apellidos: 'Chimbo Guamán',
              nombres: 'Luis Alberto',
              cedula: '0250010015',
              base: 'Guaranda',
            },
          ]),
        '/api/v1/pacientes/5': () => Response.json(resumen()),
        [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
          Response.json({ mes: MES, atenciones: [] }),
      },
    });

    // Sin paciente abierto, la búsqueda está en la pantalla de inicio
    const campo = await screen.findByLabelText('Buscar por cédula, nombres o apellidos');
    await usuario.type(campo, 'c');
    expect(screen.getByText('Escribe al menos 2 caracteres para buscar.')).toBeInTheDocument();
    await usuario.type(campo, 'him');

    const lista = await screen.findByRole('list', { name: 'Pacientes encontrados' });
    // Sin botón "Seleccionar": toda la fila es el botón
    expect(within(lista).queryByText('Seleccionar')).not.toBeInTheDocument();
    // La cédula no se muestra en los resultados
    expect(within(lista).queryByText('0250010015')).not.toBeInTheDocument();
    await usuario.click(
      within(lista).getByRole('button', { name: 'Chimbo Guamán Luis Alberto, base Guaranda' }),
    );

    const tarjeta = await screen.findByRole('region', { name: 'Paciente seleccionado' });
    expect(within(tarjeta).getByText('Chimbo Guamán Luis Alberto')).toBeInTheDocument();
    expect(within(tarjeta).getByRole('note')).toHaveTextContent('Alergias: Penicilina');
    expect(within(tarjeta).getByText('Discapacidad física (40 %)')).toBeInTheDocument();
    expect(within(tarjeta).getByText(/M54\.5/)).toBeInTheDocument();
    expect(await screen.findByText(/Sin atenciones en/)).toBeInTheDocument();
    for (const pestana of [
      'Atenciones',
      'Historia clínica',
      'Fichas y matrices',
      'Consultas anteriores',
    ]) {
      expect(screen.getByRole('tab', { name: pestana })).toBeInTheDocument();
    }
  });

  it('muestra "Sin resultados" cuando la búsqueda no encuentra a nadie', async () => {
    const usuario = userEvent.setup();
    renderizarEn('/medico', {
      usuario: USUARIO_MEDICO,
      respuestas: { '/api/v1/pacientes?q=zz': () => Response.json([]) },
    });

    await usuario.type(
      await screen.findByLabelText('Buscar por cédula, nombres o apellidos'),
      'zz{Enter}',
    );

    expect(await screen.findByText('Sin resultados para «zz».')).toBeInTheDocument();
  });

  it('al abrir un paciente se guarda en "Pacientes recientes"', async () => {
    abrirPaciente(resumen());
    await screen.findByRole('region', { name: 'Paciente seleccionado' });
    await waitFor(() =>
      expect(localStorage.getItem(`smo:pacientes-recientes:${USUARIO_MEDICO.id}`)).toContain(
        'Chimbo Guamán',
      ),
    );
  });

  it('la pantalla de inicio lista los recientes y abre el elegido', async () => {
    localStorage.setItem(
      `smo:pacientes-recientes:${USUARIO_MEDICO.id}`,
      JSON.stringify([
        { id: 5, apellidos: 'Chimbo Guamán', nombres: 'Luis Alberto', base: 'Cuenca' },
      ]),
    );
    const usuario = userEvent.setup();
    renderizarEn('/medico', {
      usuario: USUARIO_MEDICO,
      respuestas: {
        '/api/v1/pacientes/5': () => Response.json(resumen()),
        [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
          Response.json({ mes: MES, atenciones: [] }),
      },
    });

    const lista = await screen.findByRole('list', { name: 'Pacientes recientes' });
    await usuario.click(within(lista).getByRole('button', { name: /Chimbo Guamán Luis Alberto/ }));

    const tarjeta = await screen.findByRole('region', { name: 'Paciente seleccionado' });
    expect(within(tarjeta).getByText('Chimbo Guamán Luis Alberto')).toBeInTheDocument();
    // Con un paciente abierto ya no se muestra la pantalla de inicio
    expect(screen.queryByRole('list', { name: 'Pacientes recientes' })).not.toBeInTheDocument();
  });

  it('con un paciente abierto, "Pacientes" abre el modal para cambiar de paciente', async () => {
    const usuario = userEvent.setup();
    abrirPaciente(resumen(), { '/api/v1/pacientes?q=zz': () => Response.json([]) });

    await usuario.click(await screen.findByRole('button', { name: 'Pacientes' }));
    const modal = await screen.findByRole('dialog', { name: 'Pacientes' });
    await usuario.type(
      within(modal).getByLabelText('Buscar por cédula, nombres o apellidos'),
      'zz{Enter}',
    );
    expect(await within(modal).findByText('Sin resultados para «zz».')).toBeInTheDocument();
  });
});

describe('Pestaña Atenciones', () => {
  it('lista las atenciones del mes con "Ver receta" y "Ver certificado"', async () => {
    abrirPaciente(resumen());

    const tabla = await screen.findByRole('table', { name: /Atenciones de/ });
    expect(
      within(tabla)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual([
      'Nombre del paciente',
      'Cédula',
      'Cargo',
      'Motivo',
      'Diagnóstico',
      'Receta',
      'Certificado',
    ]);
    expect(within(tabla).getByRole('link', { name: 'Ver certificado' })).toBeInTheDocument();
    // Diagnóstico adicional bajo el principal
    expect(within(tabla).getByText('Cefalea')).toBeInTheDocument();
  });

  it('sin el permiso "atenciones" no aparece "Nueva atención"', async () => {
    renderizarEn('/medico?paciente=5', {
      usuario: { ...USUARIO_MEDICO, permisos: ['datos_clinicos'] },
      respuestas: {
        '/api/v1/pacientes/5': () => Response.json(resumen()),
        [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
          Response.json({ mes: MES, atenciones: [] }),
      },
    });

    expect(await screen.findByText(/Sin atenciones en/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nueva atención' })).not.toBeInTheDocument();
  });
});

describe('Modal Nueva atención', () => {
  it('sin caso abierto, "Subsecuente" está deshabilitada y avisa que se abrirá un caso', async () => {
    abrirPaciente(resumen({ casoAbierto: null }));
    const { modal } = await abrirNuevaAtencion();

    expect(within(modal).getByRole('radio', { name: 'Subsecuente' })).toBeDisabled();
    expect(within(modal).getByRole('radio', { name: 'Primera' })).toBeChecked();
    expect(
      within(modal).getByText('Se abrirá un caso nuevo con el diagnóstico elegido.'),
    ).toBeInTheDocument();
  });

  it('con caso abierto explica qué pasará y sugiere Subsecuente si el CIE-10 coincide', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    expect(within(modal).getByRole('radio', { name: 'Subsecuente' })).toBeEnabled();
    expect(
      within(modal).getByText(
        'Se cerrará el caso abierto M54.5 y se abrirá uno nuevo con el diagnóstico elegido.',
      ),
    ).toBeInTheDocument();

    await irAEtapa(usuario, modal, 'Diagnóstico');
    await elegirEnCombo(usuario, 'Diagnóstico principal (CIE-10)', 'M54', /M54\.5/);
    await usuario.click(within(modal).getByRole('button', { name: 'Cambiar a Subsecuente' }));

    await irAEtapa(usuario, modal, 'Consulta');
    expect(within(modal).getByRole('radio', { name: 'Subsecuente' })).toBeChecked();
    expect(within(modal).getByText(/Se sumará al caso abierto M54\.5/)).toBeInTheDocument();
  });

  it('el diagnóstico muestra resultados desde la primera letra del código', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    await irAEtapa(usuario, modal, 'Diagnóstico');
    await elegirEnCombo(usuario, 'Diagnóstico principal (CIE-10)', 'M', /M01/);
    expect(
      within(modal).getByRole('combobox', { name: 'Diagnóstico principal (CIE-10)' }),
    ).toHaveValue('M01 — Infecciones directas de la articulación');
  });

  it('con un CIE-10 S o T aparece "¿Ocurrió en el trabajo?" y es obligatoria', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();
    expect(within(modal).queryByText('¿Ocurrió en el trabajo?')).not.toBeInTheDocument();

    await usuario.type(within(modal).getByLabelText('Motivo'), 'Corte en un dedo');
    await usuario.type(within(modal).getByLabelText('Enfermedad actual'), 'Herida con herramienta');
    await irAEtapa(usuario, modal, 'Diagnóstico');
    await elegirEnCombo(usuario, 'Diagnóstico principal (CIE-10)', 'S61', /S61\.0/);

    const pregunta = await within(modal).findByRole('group', { name: '¿Ocurrió en el trabajo?' });
    expect(within(pregunta).getByRole('radio', { name: 'Sí' })).toBeInTheDocument();
    // Se guarda desde otra etapa: el formulario vuelve solo a la etapa con el error
    await irAEtapa(usuario, modal, 'Certificado y cita');
    await usuario.click(screen.getByRole('button', { name: 'Guardar atención' }));
    expect(await within(modal).findByText('Indica si ocurrió en el trabajo')).toBeVisible();
    expect(within(modal).getByRole('tab', { name: /Diagnóstico/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(modal).getByRole('tab', { name: /Diagnóstico\s*\(con errores\)/ })).toBeVisible();
  });

  it('permite agregar diagnósticos adicionales; uno S o T hace aparecer la pregunta', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    await irAEtapa(usuario, modal, 'Diagnóstico');
    await elegirEnCombo(usuario, 'Diagnóstico principal (CIE-10)', 'M54', /M54\.5/);
    expect(within(modal).queryByText('¿Ocurrió en el trabajo?')).not.toBeInTheDocument();

    await usuario.click(within(modal).getByRole('button', { name: 'Agregar diagnóstico' }));
    await elegirEnCombo(usuario, 'Diagnóstico adicional 1 (CIE-10)', 'S61', /S61\.0/);

    expect(
      await within(modal).findByRole('group', { name: '¿Ocurrió en el trabajo?' }),
    ).toBeInTheDocument();

    // Al quitarlo, la pregunta deja de aplicar
    await usuario.click(
      within(modal).getByRole('button', { name: 'Quitar diagnóstico adicional 1' }),
    );
    expect(within(modal).queryByText('¿Ocurrió en el trabajo?')).not.toBeInTheDocument();
  });

  it('no deja agregar más de 5 diagnósticos adicionales', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();
    await irAEtapa(usuario, modal, 'Diagnóstico');
    const agregar = within(modal).getByRole('button', { name: 'Agregar diagnóstico' });

    for (let i = 0; i < 5; i++) await usuario.click(agregar);

    expect(agregar).toBeDisabled();
    expect(within(modal).getByText('Máximo 5 diagnósticos adicionales.')).toBeInTheDocument();
  });

  it('alerta en rojo si un medicamento coincide con las alergias, con "Recetar de todos modos"', async () => {
    abrirPaciente(resumen({ alergias: 'Penicilína' }));
    const { usuario, modal } = await abrirNuevaAtencion();

    await irAEtapa(usuario, modal, 'Receta');
    await usuario.click(within(modal).getByRole('button', { name: 'Agregar medicamento' }));
    // Se escribe libremente; el catálogo solo aporta el grupo farmacológico (Penicilinas)
    await usuario.type(within(modal).getByLabelText('Medicamento'), 'amoxicilina 500 mg cápsula');

    const alerta = await within(modal).findByText('Alerta de alergia');
    const notificacion = alerta.closest('.cds--inline-notification')!;
    expect(notificacion).toHaveClass('cds--inline-notification--error');
    expect(notificacion).toHaveTextContent(
      'Coincide con: amoxicilina 500 mg cápsula (grupo farmacológico)',
    );
    expect(notificacion.querySelector('svg')).not.toBeNull();
    expect(
      within(modal).getByRole('checkbox', { name: 'Recetar de todos modos' }),
    ).not.toBeChecked();
  });

  it('un medicamento nuevo viene con 1 tableta, cada 8 horas y 3 días, y se puede cambiar', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    await irAEtapa(usuario, modal, 'Receta');
    await usuario.click(within(modal).getByRole('button', { name: 'Agregar medicamento' }));

    expect(within(modal).getByLabelText('Dosis')).toHaveValue('1 tableta');
    const frecuencia = within(modal).getByRole('combobox', { name: 'Frecuencia' });
    const duracion = within(modal).getByRole('combobox', { name: 'Duración' });
    expect(frecuencia).toHaveValue('cada 8 horas');
    expect(duracion).toHaveValue('3 días');
    expect(
      within(frecuencia)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['cada 8 horas', 'cada 12 horas', 'cada 24 horas', 'cada 48 horas']);
    expect(
      within(duracion)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      '1 día',
      '2 días',
      '3 días',
      '4 días',
      '5 días',
      '6 días',
      '7 días',
      '8 días',
      '9 días',
      '10 días',
      '30 días',
    ]);

    await usuario.selectOptions(duracion, '30 días');
    expect(duracion).toHaveValue('30 días');
  });

  it('el tratamiento se llena con la receta y las recomendaciones, y se puede corregir', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();
    await irAEtapa(usuario, modal, 'Receta');
    const tratamiento = within(modal).getByLabelText('Tratamiento');

    await usuario.click(within(modal).getByRole('button', { name: 'Agregar medicamento' }));
    await usuario.type(within(modal).getByLabelText('Medicamento'), 'Ibuprofeno 400 mg');
    await usuario.type(within(modal).getByLabelText('Cantidad'), '9');
    await usuario.type(within(modal).getByLabelText('Recomendaciones'), 'Reposo relativo');

    expect(tratamiento).toHaveValue(
      'Ibuprofeno 400 mg: 1 tableta cada 8 horas durante 3 días (9).\nRecomendaciones: Reposo relativo',
    );

    await usuario.type(tratamiento, ' Control en 3 días.');
    await usuario.clear(within(modal).getByLabelText('Recomendaciones'));
    expect(tratamiento).toHaveValue(
      'Ibuprofeno 400 mg: 1 tableta cada 8 horas durante 3 días (9).\nRecomendaciones: Reposo relativo Control en 3 días.',
    );
    expect(within(modal).getByText(/Editado a mano/)).toBeInTheDocument();
  });

  it('examen físico: se marcan varias partes en la silueta y cada una pide su novedad', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    await irAEtapa(usuario, modal, 'Examen físico');
    const rodilla = within(modal).getByRole('checkbox', {
      name: 'Rodilla derecha (vista frontal)',
    });
    await usuario.click(rodilla);
    await usuario.click(within(modal).getByRole('checkbox', { name: 'Cabeza (vista frontal)' }));

    expect(rodilla).toHaveAttribute('aria-checked', 'true');
    // La misma parte queda marcada en la otra vista
    expect(
      within(modal).getByRole('checkbox', { name: 'Rodilla derecha (vista posterior)' }),
    ).toHaveAttribute('aria-checked', 'true');
    await usuario.type(within(modal).getByLabelText('Rodilla derecha'), 'Edema leve');
    expect(within(modal).getByLabelText('Cabeza')).toHaveValue('');

    await usuario.click(within(modal).getByRole('button', { name: 'Quitar Cabeza' }));
    expect(within(modal).queryByLabelText('Cabeza')).not.toBeInTheDocument();
  });

  it('valores de signos vitales fuera de lo normal muestran una alerta (sin bloquear)', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    await usuario.click(within(modal).getByRole('button', { name: 'Signos vitales (opcional)' }));
    await usuario.type(within(modal).getByLabelText('Temperatura (°C)'), '38,5');

    expect(await within(modal).findByText('Fiebre (38,5 °C)')).toBeInTheDocument();
  });

  it('el certificado muestra la fecha de fin calculada', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    await irAEtapa(usuario, modal, 'Certificado y cita');
    await usuario.click(
      within(modal).getByRole('checkbox', { name: 'Emitir certificado de reposo' }),
    );
    const dias = within(modal).getByLabelText('Días de reposo');
    await usuario.clear(dias);
    await usuario.type(dias, '3');
    const inicio = within(modal).getByLabelText('Fecha de inicio');
    await usuario.clear(inicio);
    await usuario.type(inicio, '2026-11-26');

    expect(within(modal).getByText('28/11/2026')).toBeInTheDocument();
  });

  it('borrador: lo escrito se recupera al reabrir (cerrar con X lo conserva)', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    await usuario.type(within(modal).getByLabelText('Motivo'), 'Dolor lumbar');
    await irAEtapa(usuario, modal, 'Examen físico');
    await usuario.click(
      within(modal).getByRole('checkbox', { name: 'Rodilla derecha (vista frontal)' }),
    );
    await usuario.type(within(modal).getByLabelText('Rodilla derecha'), 'Edema');
    await waitFor(() => expect(borradores()).toBe(1), { timeout: 2000 });

    // Se cierra con la X y "Cerrar y continuar después": el botón ofrece continuar
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar y continuar después' }));
    await usuario.click(await screen.findByRole('button', { name: 'Continuar atención' }));
    const otra = await screen.findByRole('dialog', { name: 'Nueva atención' });

    expect(within(otra).getByText('Se recuperó lo que escribiste')).toBeInTheDocument();
    // Vuelve a la etapa donde estaba, con lo escrito
    expect(within(otra).getByLabelText('Rodilla derecha')).toHaveValue('Edema');
    await irAEtapa(usuario, otra, 'Consulta');
    expect(within(otra).getByLabelText('Motivo')).toHaveValue('Dolor lumbar');
  });

  it('borrador: "Cancelar" lo descarta y "Empezar de nuevo" limpia el formulario', async () => {
    abrirPaciente(resumen());
    let { usuario, modal } = await abrirNuevaAtencion();
    await usuario.type(within(modal).getByLabelText('Motivo'), 'Dolor lumbar');
    await waitFor(() => expect(borradores()).toBe(1), { timeout: 2000 });

    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar y continuar después' }));
    ({ usuario, modal } = await abrirNuevaAtencion('Continuar atención'));
    await usuario.click(within(modal).getByRole('button', { name: 'Empezar de nuevo' }));
    expect(within(modal).getByLabelText('Motivo')).toHaveValue('');
    expect(within(modal).queryByText('Se recuperó lo que escribiste')).not.toBeInTheDocument();
    // Empezar de nuevo no deja un borrador vacío
    await new Promise((r) => setTimeout(r, 700));
    expect(borradores()).toBe(0);

    await usuario.type(within(modal).getByLabelText('Motivo'), 'Otra cosa');
    await waitFor(() => expect(borradores()).toBe(1), { timeout: 2000 });
    await usuario.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    await usuario.click(within(modal).getByRole('button', { name: 'Descartar' }));
    expect(borradores()).toBe(0);
    expect(await screen.findByRole('button', { name: 'Nueva atención' })).toBeInTheDocument();
  });

  it('cerrar sin haber escrito nada no pregunta (aunque cambie de etapa)', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();
    await irAEtapa(usuario, modal, 'Receta');

    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));

    expect(screen.queryByRole('dialog', { name: 'Nueva atención' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('con algo escrito, X y Cancelar piden confirmación; "Seguir editando" y Escape vuelven', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();
    await usuario.type(within(modal).getByLabelText('Motivo'), 'Dolor');

    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    const cerrar = screen.getByRole('alertdialog', { name: '¿Cerrar la atención sin guardarla?' });
    expect(within(cerrar).getByRole('button', { name: 'Seguir editando' })).toHaveFocus();
    expect(within(cerrar).getByRole('button', { name: 'Descartar' })).toBeInTheDocument();
    await usuario.click(within(cerrar).getByRole('button', { name: 'Seguir editando' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(within(modal).getByLabelText('Motivo')).toHaveValue('Dolor');

    await usuario.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    const cancelar = screen.getByRole('alertdialog', { name: '¿Descartar esta atención?' });
    // Cancelar no ofrece "continuar después"
    expect(
      within(cancelar).queryByRole('button', { name: 'Cerrar y continuar después' }),
    ).not.toBeInTheDocument();
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Nueva atención' })).toBeInTheDocument();
  });

  it('etapas: solo se ve la actual, "Siguiente" avanza y los atajos de teclado navegan', async () => {
    abrirPaciente(resumen());
    const { usuario, modal } = await abrirNuevaAtencion();

    expect(within(modal).getByLabelText('Motivo')).toBeVisible();
    expect(within(modal).getByLabelText('Recomendaciones')).not.toBeVisible();

    await usuario.click(within(modal).getByRole('button', { name: 'Siguiente' }));
    expect(within(modal).getByRole('tab', { name: /Examen físico/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(modal).getByLabelText('Motivo')).not.toBeVisible();

    await usuario.keyboard('{Alt>}4{/Alt}');
    expect(within(modal).getByLabelText('Recomendaciones')).toBeVisible();

    // Alt+M agrega un medicamento (y abre la receta desde cualquier etapa)
    await usuario.keyboard('{Alt>}1{/Alt}');
    await usuario.keyboard('{Alt>}m{/Alt}');
    expect(within(modal).getByLabelText('Medicamento')).toBeVisible();
    expect(within(modal).getByRole('button', { name: 'Anterior' })).toBeEnabled();
  });
});

/** Detalle de la atención 2 (subsecuente, con receta y sin certificado). */
function detalleAtencion(): AtencionDetalle {
  return {
    id: 2,
    codigo: 'ATE-2026-0002',
    fecha: '2026-11-12T14:00:00.000Z',
    tipoAtencion: 'subsecuente',
    tipoEvento: 'enfermedad_comun',
    ocurrioEnTrabajo: null,
    observaciones: null,
    proximaCita: '2026-11-19',
    diagnostico: { codigo: 'M54.5', descripcion: 'Lumbago no especificado' },
    diagnosticosAdicionales: [{ codigo: 'R51', descripcion: 'Cefalea' }],
    paciente: {
      id: 5,
      apellidos: 'Chimbo Guamán',
      nombres: 'Luis Alberto',
      cedula: '0250010015',
      edad: 40,
      fechaNacimiento: '1986-04-19',
      sexo: 'hombre',
      cargo: 'Técnico instalador',
      departamento: 'Operaciones técnicas',
      base: 'Guaranda',
      alergias: null,
      numeroHistoria: null,
      correo: 'luis.chimbo@fibercom.ec',
    },
    medico: {
      nombres: 'Carlos',
      apellidos: 'Médico',
      cedula: '0200000016',
      codigoMedico: null,
      firma: null,
      sello: null,
    },
    evolucion: {
      codigo: 'EVO-2',
      motivo: 'DOLOR LUMBAR',
      enfermedadActual: 'Tres días de dolor al cargar equipos',
      presionSistolica: 120,
      presionDiastolica: 80,
      frecuenciaCardiaca: 72,
      frecuenciaRespiratoria: null,
      saturacionO2: null,
      temperatura: 36.5,
      examenFisico: null,
      tratamiento: 'Paracetamol 500 mg',
    },
    receta: {
      advertencias: null,
      recomendaciones: 'Reposo relativo',
      signosAlarma: null,
      medicamentos: [
        {
          nombre: 'Paracetamol 500 mg',
          presentacion: null,
          concentracion: null,
          cantidad: 10,
          dosis: '1 tableta',
          frecuencia: 'cada 8 horas',
          duracion: '3 días',
          indicaciones: null,
        },
      ],
    },
    certificado: null,
    recetaEnviada: null,
    certificadoEnviado: null,
  };
}

describe('Pestaña Consultas anteriores', () => {
  it('pagina de 10 en 10 con "1–10 de 12" y Anterior/Siguiente', async () => {
    const usuario = userEvent.setup();
    const todas = Array.from({ length: 12 }, (_, i) => atencionListada(12 - i));
    abrirPaciente(resumen(), {
      '/api/v1/pacientes/5/atenciones/historial?pagina=1&tamano=10': () =>
        Response.json({ pagina: 1, tamano: 10, total: 12, atenciones: todas.slice(0, 10) }),
      '/api/v1/pacientes/5/atenciones/historial?pagina=2&tamano=10': () =>
        Response.json({ pagina: 2, tamano: 10, total: 12, atenciones: todas.slice(10) }),
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Consultas anteriores' }));

    const tabla = await screen.findByRole('table', { name: 'Consultas anteriores' });
    expect(
      within(tabla)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual(['Paciente', 'Cédula', 'Fecha', 'Motivo', 'Diagnóstico', 'Atención']);
    expect(within(tabla).getAllByRole('row')).toHaveLength(11);
    expect(within(tabla).getAllByRole('link', { name: /^Ver atención/ })).toHaveLength(10);
    const paginacion = screen.getByRole('navigation', {
      name: 'Paginación de consultas anteriores',
    });
    expect(paginacion).toHaveTextContent('1–10 de 12');
    expect(within(paginacion).getByRole('button', { name: 'Anterior' })).toBeDisabled();

    await usuario.click(within(paginacion).getByRole('button', { name: 'Siguiente' }));

    expect(await within(paginacion).findByText('11–12 de 12')).toBeInTheDocument();
    expect(
      within(screen.getByRole('table', { name: 'Consultas anteriores' })).getAllByRole('row'),
    ).toHaveLength(3);
    expect(within(paginacion).getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    expect(within(paginacion).getByRole('button', { name: 'Anterior' })).toBeEnabled();
    // Solo la fecha (sin hora)
    expect(screen.getByText('12/11/2026')).toBeInTheDocument();
  });
  it('"Ver atención" muestra lo registrado y abre la receta desde ahí', async () => {
    const usuario = userEvent.setup();
    const detalle = detalleAtencion();
    abrirPaciente(resumen(), {
      '/api/v1/pacientes/5/atenciones/historial?pagina=1&tamano=10': () =>
        Response.json({ pagina: 1, tamano: 10, total: 1, atenciones: [atencionListada(2)] }),
      '/api/v1/atenciones/2': () => Response.json(detalle),
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Consultas anteriores' }));
    await usuario.click(await screen.findByRole('link', { name: 'Ver atención ATE-2026-0002' }));

    const modal = await screen.findByRole('dialog', { name: 'Detalle de la atención' });
    expect(await within(modal).findByText('DOLOR LUMBAR')).toBeInTheDocument();
    expect(modal).toHaveTextContent('Subsecuente');
    expect(modal).toHaveTextContent('120/80 mmHg');
    expect(modal).toHaveTextContent('36.5 °C');
    // Lo que no se tomó no aparece
    expect(modal).not.toHaveTextContent('Frecuencia respiratoria');
    expect(modal).toHaveTextContent('Lumbago no especificado (principal)');
    expect(modal).toHaveTextContent('Reposo relativo');
    expect(within(modal).queryByRole('region', { name: 'Certificado de reposo' })).toBeNull();
    expect(within(modal).queryByRole('button', { name: 'Ver certificado' })).toBeNull();

    // La receta se abre desde el detalle y, al cerrarla, se vuelve al detalle
    await usuario.click(within(modal).getByRole('button', { name: 'Ver receta' }));
    const receta = await screen.findByRole('dialog', { name: 'Receta médica' });
    await usuario.click(within(receta).getAllByRole('button', { name: 'Cerrar' })[0]!);
    expect(
      await screen.findByRole('dialog', { name: 'Detalle de la atención' }),
    ).toBeInTheDocument();

    await usuario.click(
      within(screen.getByRole('dialog', { name: 'Detalle de la atención' })).getAllByRole(
        'button',
        { name: 'Cerrar' },
      )[0]!,
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('una atención sin certificado puede emitirlo desde el detalle', async () => {
    const usuario = userEvent.setup();
    let detalle = detalleAtencion();
    let enviado: unknown;
    abrirPaciente(resumen(), {
      '/api/v1/pacientes/5/atenciones/historial?pagina=1&tamano=10': () =>
        Response.json({ pagina: 1, tamano: 10, total: 1, atenciones: [atencionListada(2)] }),
      '/api/v1/atenciones/2': () => Response.json(detalle),
      'POST /api/v1/atenciones/2/certificado': (init?: RequestInit) => {
        enviado = JSON.parse(String(init?.body));
        detalle = {
          ...detalle,
          certificado: {
            codigo: 'CER-2026-0007',
            dias: 3,
            fechaInicio: '2026-11-12',
            fechaFin: '2026-11-14',
            observacion: null,
          },
        };
        return Response.json(detalle, { status: 201 });
      },
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Consultas anteriores' }));
    await usuario.click(await screen.findByRole('link', { name: 'Ver atención ATE-2026-0002' }));
    const modal = await screen.findByRole('dialog', { name: 'Detalle de la atención' });
    await usuario.click(await within(modal).findByRole('button', { name: 'Emitir certificado' }));

    const formulario = await screen.findByRole('dialog', { name: 'Emitir certificado de reposo' });
    // Empieza el día de la atención
    expect(within(formulario).getByLabelText('Fecha de inicio')).toHaveValue('2026-11-12');
    const dias = within(formulario).getByLabelText('Días de reposo');
    await usuario.clear(dias);
    await usuario.type(dias, '3');
    expect(formulario).toHaveTextContent('Fecha de fin: 14/11/2026');
    await usuario.click(within(formulario).getByRole('button', { name: 'Emitir certificado' }));

    // Recién emitido se muestra listo para imprimir
    const certificado = await screen.findByRole('dialog', { name: 'Certificado médico' });
    expect(await within(certificado).findByText(/CER-2026-0007/)).toBeInTheDocument();
    expect(enviado).toEqual({ dias: 3, fechaInicio: '2026-11-12' });
  });

  it('sin el permiso "atenciones" no aparece "Emitir certificado"', async () => {
    const usuario = userEvent.setup();
    renderizarEn('/medico?paciente=5', {
      usuario: { ...USUARIO_MEDICO, permisos: ['datos_clinicos'] },
      respuestas: {
        '/api/v1/pacientes/5': () => Response.json(resumen()),
        [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
          Response.json({ mes: MES, atenciones: [] }),
        '/api/v1/pacientes/5/atenciones/historial?pagina=1&tamano=10': () =>
          Response.json({ pagina: 1, tamano: 10, total: 1, atenciones: [atencionListada(2)] }),
        '/api/v1/atenciones/2': () => Response.json(detalleAtencion()),
      },
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Consultas anteriores' }));
    await usuario.click(await screen.findByRole('link', { name: 'Ver atención ATE-2026-0002' }));
    const modal = await screen.findByRole('dialog', { name: 'Detalle de la atención' });
    expect(await within(modal).findByText('DOLOR LUMBAR')).toBeInTheDocument();
    expect(within(modal).queryByRole('button', { name: 'Emitir certificado' })).toBeNull();
  });
});

describe('Enviar receta y certificado por correo', () => {
  /** Pestaña Atenciones con la atención 2 (con receta) y su detalle. */
  function abrirConReceta(
    listada: Partial<AtencionListada> = {},
    detalle: AtencionDetalle = detalleAtencion(),
    respuestas = {},
  ) {
    abrirPaciente(resumen(), {
      [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
        Response.json({ mes: MES, atenciones: [{ ...atencionListada(2), ...listada }] }),
      '/api/v1/atenciones/2': () => Response.json(detalle),
      ...respuestas,
    });
  }

  it('la tabla marca "Receta enviada" con la fecha y el correo', async () => {
    abrirConReceta({
      recetaEnviada: { correo: 'luis.chimbo@fibercom.ec', fecha: '2026-11-12T15:30:00.000Z' },
    });

    const tabla = await screen.findByRole('table', { name: /Atenciones de/ });
    // Al pasar el ratón: cuándo y a qué correo
    expect(
      within(tabla).getByTitle('Receta enviada el 12/11/2026 10:30 a luis.chimbo@fibercom.ec'),
    ).toHaveTextContent('Receta enviada');
    expect(within(tabla).queryByText('Certificado enviado')).toBeNull();
  });

  it('envía la receta al correo registrado del paciente y lo confirma', async () => {
    const usuario = userEvent.setup();
    let cuerpo: unknown;
    abrirConReceta({}, detalleAtencion(), {
      'POST /api/v1/atenciones/2/enviar': (init?: RequestInit) => {
        cuerpo = JSON.parse(String(init?.body));
        return Response.json(
          { tipo: 'receta', correo: 'luis.chimbo@fibercom.ec', fecha: '2026-11-12T15:30:00.000Z' },
          { status: 201 },
        );
      },
    });

    await usuario.click(await screen.findByRole('link', { name: 'Ver receta' }));
    const receta = await screen.findByRole('dialog', { name: 'Receta médica' });
    // Diagnóstico de la receta: solo los códigos, sin la descripción
    const datos = await within(receta).findByRole('region', { name: 'Datos del paciente' });
    expect(datos).toHaveTextContent('Diagnóstico:M54.5R51');
    expect(datos).not.toHaveTextContent('Lumbago');
    await usuario.click(await within(receta).findByRole('button', { name: 'Enviar por correo' }));

    // Confirmación: el médico no escribe el correo, se usa el registrado
    const confirmacion = await screen.findByRole('dialog', { name: 'Enviar receta por correo' });
    expect(confirmacion).toHaveTextContent(
      'Se enviará la receta médica ATE-2026-0002 en PDF a Luis Alberto Chimbo Guamán, a su correo registrado: luis.chimbo@fibercom.ec',
    );
    expect(within(confirmacion).queryByRole('textbox')).toBeNull();
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Enviar' }));

    // Vuelve a la receta con el aviso
    const deNuevo = await screen.findByRole('dialog', { name: 'Receta médica' });
    expect(await within(deNuevo).findByRole('status')).toHaveTextContent(
      'Receta enviadaSe envió a luis.chimbo@fibercom.ec.',
    );
    expect(cuerpo).toEqual({ tipo: 'receta' });
  });

  it('sin correo registrado avisa y no deja enviar', async () => {
    const usuario = userEvent.setup();
    const sinCorreo = detalleAtencion();
    sinCorreo.paciente.correo = null;
    abrirConReceta({}, sinCorreo);

    await usuario.click(await screen.findByRole('link', { name: 'Ver receta' }));
    const receta = await screen.findByRole('dialog', { name: 'Receta médica' });
    await usuario.click(await within(receta).findByRole('button', { name: 'Enviar por correo' }));
    const confirmacion = await screen.findByRole('dialog', { name: 'Enviar receta por correo' });

    expect(confirmacion).toHaveTextContent('El paciente no tiene correo registrado');
    expect(within(confirmacion).getByRole('button', { name: 'Enviar' })).toBeDisabled();
  });

  it('muestra el error de la API sin cerrar la confirmación', async () => {
    const usuario = userEvent.setup();
    abrirConReceta({}, detalleAtencion(), {
      'POST /api/v1/atenciones/2/enviar': () =>
        Response.json(
          {
            status: 502,
            title: 'Bad Gateway',
            detail: 'No se pudo enviar el correo. Inténtalo de nuevo.',
          },
          { status: 502, headers: { 'Content-Type': 'application/problem+json' } },
        ),
    });

    await usuario.click(await screen.findByRole('link', { name: 'Ver receta' }));
    const receta = await screen.findByRole('dialog', { name: 'Receta médica' });
    await usuario.click(await within(receta).findByRole('button', { name: 'Enviar por correo' }));
    const confirmacion = await screen.findByRole('dialog', { name: 'Enviar receta por correo' });
    await usuario.click(within(confirmacion).getByRole('button', { name: 'Enviar' }));

    expect(await within(confirmacion).findByText('No se envió el correo')).toBeInTheDocument();
    expect(confirmacion).toHaveTextContent('No se pudo enviar el correo. Inténtalo de nuevo.');
  });

  it('avisa si el documento ya se había enviado', async () => {
    const usuario = userEvent.setup();
    abrirConReceta(
      {},
      {
        ...detalleAtencion(),
        recetaEnviada: { correo: 'luis.chimbo@fibercom.ec', fecha: '2026-11-12T15:30:00.000Z' },
      },
    );

    await usuario.click(await screen.findByRole('link', { name: 'Ver receta' }));
    const receta = await screen.findByRole('dialog', { name: 'Receta médica' });
    expect(
      await within(receta).findByText(
        'Receta enviada el 12/11/2026 10:30 a luis.chimbo@fibercom.ec.',
      ),
    ).toBeInTheDocument();

    await usuario.click(within(receta).getByRole('button', { name: 'Enviar por correo' }));
    const confirmacion = await screen.findByRole('dialog', { name: 'Enviar receta por correo' });
    expect(confirmacion).toHaveTextContent('Ya se envió');
    expect(confirmacion).toHaveTextContent('Se enviará otra vez.');
  });

  it('sin el permiso "atenciones" no aparece "Enviar por correo"', async () => {
    const usuario = userEvent.setup();
    renderizarEn('/medico?paciente=5', {
      usuario: { ...USUARIO_MEDICO, permisos: ['datos_clinicos'] },
      respuestas: {
        '/api/v1/pacientes/5': () => Response.json(resumen()),
        [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
          Response.json({ mes: MES, atenciones: [atencionListada(2)] }),
        '/api/v1/atenciones/2': () => Response.json(detalleAtencion()),
      },
    });

    await usuario.click(await screen.findByRole('link', { name: 'Ver receta' }));
    const receta = await screen.findByRole('dialog', { name: 'Receta médica' });
    expect(await within(receta).findAllByText(/PARACETAMOL/)).not.toHaveLength(0);
    expect(within(receta).queryByRole('button', { name: 'Enviar por correo' })).toBeNull();
  });
});

describe('Pestaña Historia clínica', () => {
  const historia = (cambios: Partial<HistoriaDetalle> = {}): HistoriaDetalle => ({
    id: 1,
    numeroHistoria: 'HC-000005',
    fechaApertura: '2026-12-01',
    antecedentesPersonales: 'Hipertensión arterial',
    antecedentesQuirurgicos: null,
    antecedentesFamiliares: null,
    alergias: 'Penicilina',
    consumoTabaco: 'ex_fumador',
    consumoAlcohol: null,
    otrasSustancias: null,
    actividadFisica: null,
    medicacionHabitual: null,
    actualizadoEn: '2026-12-01T15:00:00.000Z',
    ...cambios,
  });

  it('sin historia ofrece abrirla y, al guardar, la muestra', async () => {
    const usuario = userEvent.setup();
    let enviado: unknown;
    abrirPaciente(resumen(), {
      'POST /api/v1/pacientes/5/historia': (init?: RequestInit) => {
        enviado = JSON.parse(String(init?.body));
        return Response.json(historia({ antecedentesPersonales: null }), { status: 201 });
      },
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Historia clínica' }));
    expect(
      await screen.findByText('El paciente todavía no tiene historia clínica.'),
    ).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Abrir historia clínica' }));

    await usuario.type(screen.getByLabelText('Alergias'), 'Penicilina');
    await usuario.selectOptions(screen.getByLabelText('Consumo de tabaco'), 'Ex fumador');
    await usuario.click(screen.getByRole('button', { name: 'Abrir historia' }));

    expect(await screen.findByText('Historia HC-000005')).toBeInTheDocument();
    expect(screen.getByText('Abierta el 01/12/2026')).toBeInTheDocument();
    // Lo vacío viaja como null
    expect(enviado).toMatchObject({
      alergias: 'Penicilina',
      consumoTabaco: 'ex_fumador',
      consumoAlcohol: null,
      antecedentesPersonales: null,
    });
  });

  it('edita: "Guardar cambios" se activa solo con cambios y envía PATCH', async () => {
    const usuario = userEvent.setup();
    let enviado: unknown;
    abrirPaciente(resumen(), {
      '/api/v1/pacientes/5/historia': () => Response.json(historia()),
      'PATCH /api/v1/pacientes/5/historia': (init?: RequestInit) => {
        enviado = JSON.parse(String(init?.body));
        return Response.json(historia({ alergias: 'Penicilina, ibuprofeno' }));
      },
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Historia clínica' }));
    expect(await screen.findByText('Hipertensión arterial')).toBeInTheDocument();
    expect(screen.getByText('Ex fumador')).toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Editar' }));
    const guardar = screen.getByRole('button', { name: 'Guardar cambios' });
    expect(guardar).toBeDisabled();

    await usuario.type(screen.getByLabelText('Alergias'), ', ibuprofeno');
    expect(guardar).toBeEnabled();
    await usuario.click(guardar);

    expect(await screen.findByText('Penicilina, ibuprofeno')).toBeInTheDocument();
    expect(enviado).toMatchObject({ alergias: 'Penicilina, ibuprofeno' });
  });

  it('"Ver historia clínica" muestra el formato FIBERCOM y lo imprime con el nombre del PDF', async () => {
    const usuario = userEvent.setup();
    const imprimir = vi.fn(() => {
      // El título de la página es el nombre que el navegador propone para el PDF
      expect(document.title).toBe('Historia clínica HC-000005 - Chimbo Guamán Luis Alberto');
    });
    vi.stubGlobal('print', imprimir);
    abrirPaciente(resumen(), {
      '/api/v1/pacientes/5/historia': () => Response.json(historia()),
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Historia clínica' }));
    await usuario.click(await screen.findByRole('button', { name: 'Ver historia clínica' }));

    const modal = await screen.findByRole('dialog', { name: 'Historia clínica' });
    const documento = within(modal).getByRole('article', { name: 'Historia clínica' });
    expect(documento).toHaveTextContent('HISTORIA CLÍNICA');
    expect(documento).toHaveTextContent('N° HC-000005');
    expect(documento).toHaveTextContent('Chimbo Guamán Luis Alberto');
    expect(within(documento).getByRole('region', { name: 'Alergias' })).toHaveTextContent(
      'Penicilina',
    );
    const antecedentes = within(documento).getByRole('region', { name: 'Antecedentes' });
    expect(antecedentes).toHaveTextContent('Hipertensión arterial');
    // Lo no registrado sale como "No refiere"
    expect(antecedentes).toHaveTextContent('Antecedentes quirúrgicosNo refiere');
    expect(within(documento).getByRole('region', { name: 'Hábitos' })).toHaveTextContent(
      'TabacoEx fumador',
    );

    const titulo = document.title;
    await usuario.click(within(modal).getByRole('button', { name: 'Imprimir / Guardar PDF' }));
    expect(imprimir).toHaveBeenCalledOnce();
    expect(document.title).toBe(titulo);
  });

  it('cancelar la edición no envía nada', async () => {
    const usuario = userEvent.setup();
    const { fetchSimulado } = abrirPaciente(resumen(), {
      '/api/v1/pacientes/5/historia': () => Response.json(historia()),
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Historia clínica' }));
    await usuario.click(await screen.findByRole('button', { name: 'Editar' }));
    await usuario.type(screen.getByLabelText('Alergias'), ', polen');
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));

    // Vuelve a la vista sin lo escrito
    expect(await screen.findByRole('button', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.queryByText('Penicilina, polen')).not.toBeInTheDocument();
    expect(fetchSimulado.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  it('sin el permiso historia_clinica se ve la historia pero no se edita', async () => {
    const usuario = userEvent.setup();
    renderizarEn('/medico?paciente=5', {
      // Registrar atenciones no basta para editar la historia
      usuario: { ...USUARIO_MEDICO, permisos: ['datos_clinicos', 'atenciones'] },
      respuestas: {
        '/api/v1/pacientes/5': () => Response.json(resumen()),
        [`/api/v1/pacientes/5/atenciones?mes=${MES}`]: () =>
          Response.json({ mes: MES, atenciones: [] }),
        '/api/v1/pacientes/5/historia': () => Response.json(historia()),
      },
    });

    await usuario.click(await screen.findByRole('tab', { name: 'Historia clínica' }));
    expect(await screen.findByText('Hipertensión arterial')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  });
});

describe('Atención virtual (Google Meet)', () => {
  const CARGA = { timeout: 5000 };
  const ENLACE = 'https://meet.google.com/abc-defg-hij';
  const reunion = (cambios: Partial<ReunionVirtual> = {}): ReunionVirtual => ({
    id: 12,
    idPaciente: 5,
    idAtencion: null,
    enlace: ENLACE,
    correo: 'luis.chimbo@gmail.com',
    estadoEnvio: 'enviado',
    errorEnvio: null,
    // 15:05 UTC = 10:05 en Ecuador
    inicio: '2026-12-10T15:05:00.000Z',
    ...cambios,
  });
  const PENDIENTE = '/api/v1/atenciones-virtuales/pendiente?idPaciente=5';

  it('crea la reunión, envía el enlace y ofrece abrir Meet y registrar la atención', async () => {
    const usuario = userEvent.setup();
    let cuerpo: unknown;
    abrirPaciente(resumen(), {
      [PENDIENTE]: () => Response.json({ reunion: null }),
      'POST /api/v1/atenciones-virtuales': (init?: RequestInit) => {
        cuerpo = JSON.parse(String(init?.body));
        return Response.json(reunion(), { status: 201 });
      },
    });

    await usuario.click(await screen.findByRole('button', { name: 'Atención virtual' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Atención virtual' });
    expect(within(modal).getByText('luis.chimbo@gmail.com')).toBeInTheDocument();
    await usuario.click(
      within(modal).getByRole('button', { name: 'Crear reunión y enviar enlace' }),
    );

    expect(await within(modal).findByText('Reunión de Google Meet creada')).toBeInTheDocument();
    expect(cuerpo).toEqual({ idPaciente: 5 });
    expect(within(modal).getByText(/Enlace enviado a/)).toHaveTextContent(
      'Enlace enviado a luis.chimbo@gmail.com.',
    );
    const meet = within(modal).getByRole('link', { name: /Abrir Google Meet/ });
    expect(meet).toHaveAttribute('href', ENLACE);
    expect(meet).toHaveAttribute('target', '_blank');

    // Queda el aviso de la reunión en curso para volver después
    await usuario.click(within(modal).getByRole('button', { name: 'Registrar la atención' }));
    expect(await screen.findByText('Nueva atención virtual')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Atención virtual en curso' })).toHaveTextContent(
      'Iniciada a las 10:05.',
    );
  });

  it('sin correo registrado no se puede crear la reunión', async () => {
    const usuario = userEvent.setup();
    abrirPaciente(resumen({ correo: null }), {
      [PENDIENTE]: () => Response.json({ reunion: null }),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Atención virtual' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Atención virtual' });
    expect(within(modal).getByText('El paciente no tiene correo registrado')).toBeInTheDocument();
    expect(
      within(modal).getByRole('button', { name: 'Crear reunión y enviar enlace' }),
    ).toBeDisabled();
  });

  it('muestra el error de Google sin cerrar el modal', async () => {
    const usuario = userEvent.setup();
    abrirPaciente(resumen(), {
      [PENDIENTE]: () => Response.json({ reunion: null }),
      'POST /api/v1/atenciones-virtuales': () =>
        problema(
          503,
          'La cuenta de Google del consultorio ya no tiene permiso para crear reuniones.',
        ),
    });

    await usuario.click(await screen.findByRole('button', { name: 'Atención virtual' }, CARGA));
    const modal = await screen.findByRole('dialog', { name: 'Atención virtual' });
    await usuario.click(
      within(modal).getByRole('button', { name: 'Crear reunión y enviar enlace' }),
    );
    expect(
      await within(modal).findByText(
        'La cuenta de Google del consultorio ya no tiene permiso para crear reuniones.',
      ),
    ).toBeInTheDocument();
  });

  it('reunión en curso con el correo fallido: se reenvía el enlace', async () => {
    const usuario = userEvent.setup();
    abrirPaciente(resumen(), {
      [PENDIENTE]: () =>
        Response.json({ reunion: reunion({ estadoEnvio: 'fallido', errorEnvio: '550' }) }),
      'POST /api/v1/atenciones-virtuales/12/reenviar': () => Response.json(reunion()),
    });

    const aviso = await screen.findByRole('region', { name: 'Atención virtual en curso' }, CARGA);
    expect(
      within(aviso).getByText('No se pudo enviar el enlace a luis.chimbo@gmail.com.'),
    ).toBeVisible();
    await usuario.click(within(aviso).getByRole('button', { name: 'Reenviar enlace' }));
    expect(await within(aviso).findByText(/Enlace enviado a/)).toBeInTheDocument();
  });

  it('la atención registrada desde la reunión lleva su id', async () => {
    let cuerpo: Record<string, unknown> | undefined;
    abrirPaciente(resumen({ casoAbierto: null }), {
      [PENDIENTE]: () => Response.json({ reunion: reunion() }),
      'POST /api/v1/atenciones': (init?: RequestInit) => {
        cuerpo = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return problema(409, 'Detenido en la prueba');
      },
    });
    const aviso = await screen.findByRole('region', { name: 'Atención virtual en curso' }, CARGA);
    const usuario = userEvent.setup();
    await usuario.click(within(aviso).getByRole('button', { name: 'Registrar la atención' }));
    const modal = await screen.findByRole('dialog', { name: 'Nueva atención' });

    await usuario.type(within(modal).getByLabelText('Motivo'), 'Control virtual');
    await usuario.type(within(modal).getByLabelText('Enfermedad actual'), 'Seguimiento');
    await irAEtapa(usuario, modal, 'Diagnóstico');
    await elegirEnCombo(usuario, 'Diagnóstico principal (CIE-10)', 'M54', /M54\.5/);
    await usuario.click(screen.getByRole('button', { name: 'Guardar atención' }));

    await waitFor(() => expect(cuerpo).toMatchObject({ idPaciente: 5, idReunionVirtual: 12 }));
  });
});
