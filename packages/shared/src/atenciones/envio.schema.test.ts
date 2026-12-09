import { describe, expect, it } from 'vitest';

import { envioDocumentoSchema, envioRespuestaSchema, NOMBRES_DOCUMENTO } from './envio.schema.js';

/** Mensaje de error de cada campo: { campo: mensaje }. */
const mensajes = (resultado: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((resultado.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));

describe('envioDocumentoSchema', () => {
  it('solo lleva el tipo: el correo es el registrado del paciente', () => {
    expect(envioDocumentoSchema.parse({ tipo: 'receta', correo: 'otro@ejemplo.ec' })).toEqual({
      tipo: 'receta',
    });
  });

  it('solo se envía la receta o el certificado', () => {
    expect(mensajes(envioDocumentoSchema.safeParse({ tipo: 'historia' }))).toEqual({
      tipo: 'Elige receta o certificado',
    });
  });
});

describe('envioRespuestaSchema', () => {
  it('lleva el tipo, el correo y la fecha del envío', () => {
    const respuesta = {
      tipo: 'certificado',
      correo: 'ana@fibercom.ec',
      fecha: '2026-12-09T15:30:00.000Z',
    };
    expect(envioRespuestaSchema.parse(respuesta)).toEqual(respuesta);
    expect(NOMBRES_DOCUMENTO.certificado).toBe('Certificado médico');
  });
});
