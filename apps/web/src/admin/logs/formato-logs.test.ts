import { describe, expect, it } from 'vitest';

import { filasCambios, navegador, textoValor, ultimosDias } from './formato-logs';

describe('formato de logs', () => {
  it('últimos 7 días en hora de Ecuador', () => {
    // 3 de enero 02:00 UTC = 2 de enero 21:00 en Ecuador
    expect(ultimosDias(7, new Date('2026-01-03T02:00:00Z'))).toEqual({
      desde: '2025-12-27',
      hasta: '2026-01-02',
    });
  });

  it('reconoce el navegador y el sistema del User-Agent', () => {
    expect(
      navegador(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
      ),
    ).toBe('Chrome 142 · Windows');
    expect(
      navegador(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0',
      ),
    ).toBe('Edge 142 · Windows');
    expect(
      navegador('Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0'),
    ).toBe('Firefox 145 · Linux');
    expect(
      navegador(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari 18 · iOS');
    expect(navegador('supertest')).toBeNull();
    expect(navegador(null)).toBeNull();
  });

  it('compara el valor anterior y el nuevo campo por campo', () => {
    expect(
      filasCambios({ correo: 'a@x.ec', rol: 'apoyo' }, { correo: 'b@x.ec', rol: 'apoyo', base: 2 }),
    ).toEqual([
      { campo: 'correo', antes: 'a@x.ec', despues: 'b@x.ec', cambio: true },
      { campo: 'rol', antes: 'apoyo', despues: 'apoyo', cambio: false },
      { campo: 'base', antes: '—', despues: '2', cambio: true },
    ]);
    // Solo valor nuevo (una creación)
    expect(filasCambios(null, { nombre: 'Operaciones' })).toEqual([
      { campo: 'nombre', antes: '—', despues: 'Operaciones', cambio: true },
    ]);
    // Listas o textos: no se comparan por campo
    expect(filasCambios(['a'], ['b'])).toBeNull();
    expect(textoValor(null)).toBe('vacío');
    expect(textoValor({ a: 1 })).toBe('{"a":1}');
  });
});
