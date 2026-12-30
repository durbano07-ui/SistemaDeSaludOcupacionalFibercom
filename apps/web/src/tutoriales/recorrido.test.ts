import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NOTA_CLIC, NOTA_ESPERA, Recorrido } from './recorrido';

// El motor del recorrido sobre un DOM armado a mano: espera elementos, pide pulsar lo resaltado,
// avanza solo cuando aparece lo siguiente y lleva a la pantalla del elemento.

function boton(codigo: string, texto: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.dataset.tutorial = codigo;
  b.textContent = texto;
  document.body.append(b);
  return b;
}

const globo = () => document.querySelector<HTMLElement>('.driver-popover');

let activo: Recorrido | null = null;

afterEach(() => {
  activo?.terminar();
  activo = null;
  document.body.innerHTML = '';
});

function iniciar(
  pasos: ConstructorParameters<typeof Recorrido>[0]['pasos'],
  ruta = '/medico/capacitaciones',
) {
  const entorno = { ruta: () => ruta, navegar: vi.fn(), alTerminar: vi.fn() };
  activo = new Recorrido({ titulo: 'Registrar una capacitación', pasos }, entorno);
  activo.iniciar();
  return entorno;
}

describe('Recorrido de un tutorial', () => {
  it('resalta el elemento, pide pulsarlo y avanza solo cuando aparece lo siguiente', async () => {
    const usuario = userEvent.setup();
    const nueva = boton('capacitaciones.nueva', 'Nueva capacitación');
    iniciar([
      { texto: 'Pulsa «Nueva capacitación».', ancla: 'capacitaciones.nueva' },
      { texto: 'Estos son los pasos.', ancla: 'capacitaciones.pasos' },
      { texto: 'Listo.', ancla: null },
    ]);

    await waitFor(() => expect(globo()).toHaveTextContent('Pulsa «Nueva capacitación».'));
    expect(globo()).toHaveTextContent('Paso 1 de 3');
    expect(nueva).toHaveClass('driver-active-element');

    // «Siguiente» sin haber pulsado lo resaltado: lo pide
    await usuario.click(screen.getByRole('button', { name: /Siguiente/ }));
    await waitFor(() => expect(globo()).toHaveTextContent(NOTA_CLIC));

    // Al pulsarlo aparece lo del paso siguiente (la ventana) y la guía avanza sola
    boton('capacitaciones.pasos', 'Datos · Subtemas · Matrícula');
    await waitFor(() => expect(globo()).toHaveTextContent('Estos son los pasos.'));
    expect(globo()).toHaveTextContent('Paso 2 de 3');
  });

  it('espera el elemento que todavía no está y lo resalta cuando aparece', async () => {
    iniciar([{ texto: 'Guarda la asistencia.', ancla: 'capacitaciones.guardar-asistencia' }]);

    await waitFor(() => expect(globo()).toHaveTextContent(NOTA_ESPERA));
    const guardar = boton('capacitaciones.guardar-asistencia', 'Guardar asistencia');
    await waitFor(() => expect(guardar).toHaveClass('driver-active-element'));
    expect(globo()).not.toHaveTextContent(NOTA_ESPERA);
  });

  it('lleva a la pantalla del elemento y termina con «Terminar» o al cerrar', async () => {
    const usuario = userEvent.setup();
    const entorno = iniciar(
      [
        { texto: 'Pulsa «Reportes».', ancla: 'atenciones.reportes' },
        { texto: 'Último paso.', ancla: null },
      ],
      '/medico/tutoriales',
    );
    expect(entorno.navegar).toHaveBeenCalledWith('/medico');

    await waitFor(() => expect(globo()).toHaveTextContent('Pulsa «Reportes».'));
    await usuario.click(screen.getByRole('button', { name: /Siguiente/ }));
    await waitFor(() => expect(globo()).toHaveTextContent('Último paso.'));
    await usuario.click(screen.getByRole('button', { name: /Terminar/ }));
    await waitFor(() => expect(globo()).toBeNull());
    expect(entorno.alTerminar).toHaveBeenCalledOnce();
  });

  it('no interpreta como HTML el texto que escribe el administrador', async () => {
    iniciar([{ texto: '<img src=x onerror=alert(1)> Pulsa aquí', ancla: null }]);
    await waitFor(() =>
      expect(globo()).toHaveTextContent('<img src=x onerror=alert(1)> Pulsa aquí'),
    );
    expect(globo()!.querySelector('img')).toBeNull();
  });
});
