import { PARTES_CUERPO } from '@smo/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SiluetaCuerpo } from './SiluetaCuerpo';

describe('SiluetaCuerpo', () => {
  it('cada vista dibuja sus partes, todas dentro del dibujo (incluido el lado reflejado)', () => {
    render(<SiluetaCuerpo valor={{}} onCambiar={() => {}} />);

    for (const vista of ['frontal', 'posterior'] as const) {
      const svg = screen.getByRole('group', { name: `Vista ${vista}` });
      const partes = within(svg).getAllByRole('checkbox');
      // 24 partes; cada vista muestra 21 (tórax/abdomen/pelvis de frente, espalda/glúteos atrás)
      expect(partes).toHaveLength(21);
      expect(partes.every((p) => PARTES_CUERPO.some((c) => p.ariaLabel?.startsWith(c.nombre))));

      for (const parte of partes) {
        for (const trazo of parte.querySelectorAll('path')) {
          const puntos = [...(trazo.getAttribute('d') ?? '').matchAll(/(-?[\d.]+),(-?[\d.]+)/g)];
          expect(puntos.length, parte.ariaLabel ?? '').toBeGreaterThan(0);
          for (const [, x, y] of puntos) {
            expect(Number(x), `${parte.ariaLabel}: x=${x}`).toBeGreaterThanOrEqual(0);
            expect(Number(x), `${parte.ariaLabel}: x=${x}`).toBeLessThanOrEqual(200);
            expect(Number(y), `${parte.ariaLabel}: y=${y}`).toBeGreaterThanOrEqual(0);
            expect(Number(y), `${parte.ariaLabel}: y=${y}`).toBeLessThanOrEqual(410);
          }
        }
      }
    }

    // Las dos rodillas, en ambas vistas
    for (const nombre of ['Rodilla derecha', 'Rodilla izquierda']) {
      expect(screen.getAllByRole('checkbox', { name: new RegExp(`^${nombre}`) })).toHaveLength(2);
    }
  });
});
