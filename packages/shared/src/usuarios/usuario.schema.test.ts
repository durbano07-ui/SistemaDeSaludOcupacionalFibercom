import { describe, expect, it } from 'vitest';

import {
  consultaUsuariosSchema,
  contrasenaNuevaSchema,
  nombreUsuarioSchema,
  permisosExtraSchema,
  usuarioEdicionSchema,
  usuarioNuevoSchema,
} from './usuario.schema.js';

const valido = {
  cedula: '0102030400',
  nombres: ' María de los Ángeles ',
  apellidos: 'Pérez Ordóñez',
  sexo: 'mujer',
  fechaNacimiento: '1990-04-15',
  correo: 'maria.perez@fibercom.ec',
  nombreUsuario: 'mperez',
  rol: 'apoyo',
  idBase: '3',
  idCargo: 7,
  codigoMedico: '',
  contrasena: 'Clave segura 2026',
};

const mensajes = (resultado: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((resultado.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));

describe('usuarioNuevoSchema', () => {
  it('acepta un usuario válido y normaliza los campos', () => {
    expect(usuarioNuevoSchema.parse(valido)).toEqual({
      ...valido,
      nombres: 'María de los Ángeles',
      idBase: 3, // desde el <select> llega como texto
      codigoMedico: null,
    });
  });

  it('conserva el 0 inicial de la cédula y la valida', () => {
    expect(usuarioNuevoSchema.parse(valido).cedula).toBe('0102030400');
    expect(mensajes(usuarioNuevoSchema.safeParse({ ...valido, cedula: '0102030401' }))).toEqual({
      cedula: 'La cédula no es válida',
    });
  });

  it('el correo vacío se guarda como null y uno mal escrito se rechaza', () => {
    expect(usuarioNuevoSchema.parse({ ...valido, correo: '  ' }).correo).toBeNull();
    expect(usuarioNuevoSchema.parse({ ...valido, correo: undefined }).correo).toBeNull();
    expect(mensajes(usuarioNuevoSchema.safeParse({ ...valido, correo: 'maria@' }))).toEqual({
      correo: 'El correo no es válido',
    });
  });

  it('el médico necesita su código; en otro rol se descarta', () => {
    expect(
      mensajes(usuarioNuevoSchema.safeParse({ ...valido, rol: 'medico_ocupacional' })),
    ).toEqual({ codigoMedico: 'Ingresa el código del médico' });
    expect(
      usuarioNuevoSchema.parse({ ...valido, rol: 'medico_ocupacional', codigoMedico: ' MSP-1 ' })
        .codigoMedico,
    ).toBe('MSP-1');
    expect(usuarioNuevoSchema.parse({ ...valido, codigoMedico: 'MSP-1' }).codigoMedico).toBeNull();
  });

  it('usa los valores de sexo de la base y exige base y cargo', () => {
    expect(
      mensajes(usuarioNuevoSchema.safeParse({ ...valido, sexo: 'Femenino', idBase: '' })),
    ).toEqual({ sexo: 'Elige el sexo', idBase: 'Elige la base' });
  });

  it('pide la fecha de nacimiento y que sea mayor de edad', () => {
    expect(mensajes(usuarioNuevoSchema.safeParse({ ...valido, fechaNacimiento: '' }))).toEqual({
      fechaNacimiento: 'Ingresa la fecha de nacimiento',
    });
    const anio = new Date().getFullYear() - 10;
    expect(
      mensajes(usuarioNuevoSchema.safeParse({ ...valido, fechaNacimiento: `${anio}-01-01` })),
    ).toEqual({ fechaNacimiento: 'Debe ser mayor de edad' });
  });

  it('la edición no lleva contraseña', () => {
    const { contrasena: _contrasena, ...datos } = valido;
    expect(usuarioEdicionSchema.parse({ ...datos, contrasena: 'x' })).not.toHaveProperty(
      'contrasena',
    );
  });
});

describe('nombreUsuarioSchema', () => {
  it('acepta minúsculas, números, punto y guiones, y pasa a minúsculas', () => {
    expect(nombreUsuarioSchema.parse('dramirez')).toBe('dramirez');
    expect(nombreUsuarioSchema.parse(' D.Ramirez_2 ')).toBe('d.ramirez_2');
  });

  it('rechaza espacios, tildes y nombres cortos', () => {
    expect(nombreUsuarioSchema.safeParse('diego urbano').success).toBe(false);
    expect(nombreUsuarioSchema.safeParse('josé').success).toBe(false);
    expect(nombreUsuarioSchema.safeParse('ab').success).toBe(false);
  });
});

describe('contrasenaNuevaSchema', () => {
  it('exige letra y número, y permite ñ, tildes, símbolos y espacios', () => {
    expect(contrasenaNuevaSchema.parse('Ñandú #2026 ')).toBe('Ñandú #2026 '); // sin trim
    expect(contrasenaNuevaSchema.safeParse('solo-letras-aqui').error?.issues[0]?.message).toBe(
      'Debe tener al menos un número',
    );
    expect(contrasenaNuevaSchema.safeParse('1234567890').error?.issues[0]?.message).toBe(
      'Debe tener al menos una letra',
    );
    expect(contrasenaNuevaSchema.safeParse('Corta1').success).toBe(false);
    expect(contrasenaNuevaSchema.safeParse(`a1${'x'.repeat(127)}`).success).toBe(false);
  });
});

describe('permisosExtraSchema y consultaUsuariosSchema', () => {
  it('quita permisos repetidos y rechaza los que no existen', () => {
    expect(permisosExtraSchema.parse({ permisos: ['reportes', 'catalogos', 'reportes'] })).toEqual({
      permisos: ['catalogos', 'reportes'],
    });
    expect(permisosExtraSchema.safeParse({ permisos: ['inventado'] }).success).toBe(false);
  });

  it('los filtros vacíos se ignoran y la página tiene valores por defecto', () => {
    expect(consultaUsuariosSchema.parse({ q: '  ', rol: '', estado: '' })).toEqual({
      pagina: 1,
      tamano: 20,
    });
    expect(consultaUsuariosSchema.safeParse({ rol: 'paciente' }).success).toBe(false);
  });
});

describe('médico sin base ni cargo', () => {
  it('no pide base ni cargo al médico y los deja en null', () => {
    const medico = usuarioNuevoSchema.parse({
      ...valido,
      rol: 'medico_ocupacional',
      codigoMedico: 'MSP-1',
      idBase: '',
      idCargo: '',
    });
    expect(medico).toMatchObject({ idBase: null, idCargo: null, codigoMedico: 'MSP-1' });
    // Aunque lleguen elegidos, el médico no los guarda
    expect(
      usuarioNuevoSchema.parse({ ...valido, rol: 'medico_ocupacional', codigoMedico: 'MSP-1' }),
    ).toMatchObject({ idBase: null, idCargo: null });
  });

  it('los demás roles sí necesitan base y cargo', () => {
    expect(mensajes(usuarioNuevoSchema.safeParse({ ...valido, idBase: '', idCargo: '' }))).toEqual({
      idBase: 'Elige la base',
      idCargo: 'Elige el cargo',
    });
    expect(
      mensajes(usuarioEdicionSchema.safeParse({ ...valido, rol: 'administrador', idCargo: '' })),
    ).toEqual({ idCargo: 'Elige el cargo' });
  });

  it('sin rol elegido el mensaje está en español', () => {
    expect(mensajes(usuarioNuevoSchema.safeParse({ ...valido, rol: '' }))).toEqual({
      rol: 'Elige el rol',
    });
  });
});
