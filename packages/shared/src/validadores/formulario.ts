import { z } from 'zod';

/** Id elegido en un <select>: llega como texto ("3") desde el formulario o como número. */
export function idElegido(mensaje: string) {
  return z.preprocess(
    (valor) => (valor === '' || valor === null || valor === undefined ? undefined : Number(valor)),
    z.number({ error: mensaje }).int(mensaje).positive(mensaje),
  );
}

/** Como idElegido, pero puede quedar sin elegir (undefined). */
export function idElegidoOpcional(mensaje: string) {
  return z.preprocess(
    (valor) => (valor === '' || valor === null || valor === undefined ? undefined : Number(valor)),
    z.number({ error: mensaje }).int(mensaje).positive(mensaje).optional(),
  );
}
