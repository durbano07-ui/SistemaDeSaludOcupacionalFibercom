import { describe, expect, it } from 'vitest';

import { patronDeRuta } from './medidor-rendimiento.middleware.js';

describe('patronDeRuta', () => {
  it('usa el patrón de la ruta, sin el prefijo /api/v1', () => {
    expect(patronDeRuta({ baseUrl: '', route: { path: '/api/v1/usuarios/:id' } })).toBe(
      '/usuarios/:id',
    );
    expect(patronDeRuta({ baseUrl: '/api/v1', route: { path: '/cargos' } })).toBe('/cargos');
    expect(patronDeRuta({ baseUrl: '', route: { path: '/api/v1' } })).toBe('/');
  });

  it('no recorta un prefijo parecido; null si ninguna ruta atendió', () => {
    expect(patronDeRuta({ baseUrl: '', route: { path: '/api/v10/x' } })).toBe('/api/v10/x');
    expect(patronDeRuta({ baseUrl: '', route: undefined })).toBeNull();
    // El comodín con el que Nest responde 404 a las rutas que no existen
    expect(patronDeRuta({ baseUrl: '', route: { path: '/api/v1*path' } })).toBeNull();
  });
});
