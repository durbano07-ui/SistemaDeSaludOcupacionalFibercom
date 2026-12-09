import { describe, expect, it } from 'vitest';

import { envioDocumentoSchema, envioRespuestaSchema, NOMBRES_DOCUMENTO } from './envio.schema.js';

/** Mensaje de error de cada campo: { campo: mensaje }. */
const mensajes = (resultado: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((resultado.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));

describe('envioDocumentoSchema', () => {
  it('acepta una receta y quita los espacios del correo', () => {
    expect(
      envioDocumentoSchema.parse({ tipo: 'receta', correo: '  ana.perez@fibercom.ec ' }),
    ).toEqual({ tipo: 'receta', correo: 'ana.perez@fibercom.ec' });
  });

  it('exige el correo', () => {
    expect(mensajes(envioDocumentoSchema.safeParse({ tipo: 'receta', correo: '   ' }))).toEqual({
      correo: 'Ingresa el correo',
    });
    expect(mensajes(envioDocumentoSchema.safeParse({ tipo: 'receta' }))).toEqual({
      correo: 'Ingresa el correo',
    });
  });

  it('rechaza un correo mal escrito', () => {
    expect(
      mensajes(envioDocumentoSchema.safeParse({ tipo: 'certificado', correo: 'ana@' })),
    ).toEqual({ correo: 'El correo no es válido' });
  });

  it('el correo tiene como máximo 150 caracteres', () => {
    const largo = `${'a'.repeat(140)}@fibercom.ec`;
    expect(mensajes(envioDocumentoSchema.safeParse({ tipo: 'receta', correo: largo }))).toEqual({
      correo: 'Máximo 150 caracteres',
    });
  });

  it('solo se envía la receta o el certificado', () => {
    expect(
      mensajes(envioDocumentoSchema.safeParse({ tipo: 'historia', correo: 'ana@fibercom.ec' })),
    ).toEqual({ tipo: 'Elige receta o certificado' });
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
