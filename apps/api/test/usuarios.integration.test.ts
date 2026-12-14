import type { INestApplication } from '@nestjs/common';
import {
  listaUsuariosSchema,
  opcionesUsuariosSchema,
  perfilSchema,
  respuestaLoginSchema,
  type UsuarioRespuesta,
  usuarioRespuestaSchema,
} from '@smo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Integración de la gestión de usuarios del sistema contra MariaDB (base smo_pruebas).

const CLAVE_NUEVO = 'Clave nueva 2026';

describe('Usuarios (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let idAdmin: number;
  let tokenAdmin: string;
  let tokenMedico: string;
  let idBase: number;
  let idCargo: number;

  let secuencia = 0;
  /** Nombre de usuario único en cada corrida (también es único en la base). */
  const nombreNuevo = () => `prueba_u_${Date.now()}_${++secuencia}`;

  const http = () => request(app.getHttpServer());
  const conToken = <T extends request.Test>(peticion: T, tokenAcceso = tokenAdmin) =>
    peticion.set('Authorization', `Bearer ${tokenAcceso}`);

  const datosNuevo = (cambios: object = {}) => ({
    cedula: cedulaNueva(),
    nombres: 'Lucía Fernanda',
    apellidos: 'Prueba Usuarios',
    sexo: 'mujer',
    fechaNacimiento: '1990-06-15',
    correo: '',
    nombreUsuario: nombreNuevo(),
    rol: 'apoyo',
    idBase,
    idCargo,
    codigoMedico: '',
    contrasena: CLAVE_NUEVO,
    ...cambios,
  });

  /** Lo editable de un usuario ya creado (el cuerpo de PATCH /usuarios/:id). */
  const editables = (u: UsuarioRespuesta) => ({
    cedula: u.cedula,
    nombres: u.nombres,
    apellidos: u.apellidos,
    sexo: u.sexo,
    fechaNacimiento: u.fechaNacimiento,
    correo: u.correo,
    nombreUsuario: u.nombreUsuario,
    rol: u.rol?.codigo,
    idBase: u.base.id,
    idCargo: u.cargo.id,
    codigoMedico: u.codigoMedico,
  });

  const crear = (cuerpo: object, tokenAcceso = tokenAdmin) =>
    conToken(http().post('/api/v1/usuarios'), tokenAcceso).send(cuerpo);
  const editar = (id: number, cuerpo: object) =>
    conToken(http().patch(`/api/v1/usuarios/${id}`)).send(cuerpo);
  const cambiarEstado = (id: number, estado: string, tokenAcceso = tokenAdmin) =>
    conToken(http().patch(`/api/v1/usuarios/${id}/estado`), tokenAcceso).send({ estado });
  const restablecer = (id: number, contrasena: string) =>
    conToken(http().post(`/api/v1/usuarios/${id}/contrasena`)).send({ contrasena });
  const guardarPermisos = (id: number, permisos: string[], tokenAcceso = tokenAdmin) =>
    conToken(http().put(`/api/v1/usuarios/${id}/permisos`), tokenAcceso).send({ permisos });
  const login = (usuario: string, contrasena: string) =>
    http().post('/api/v1/auth/login').send({ usuario, contrasena });
  const perfil = (tokenAcceso: string) => conToken(http().get('/api/v1/auth/perfil'), tokenAcceso);

  const nuevoUsuario = async (cambios: object = {}) =>
    usuarioRespuestaSchema.parse((await crear(datosNuevo(cambios)).expect(201)).body);

  /** Inicia sesión con un usuario creado en la prueba y devuelve su access token. */
  const entrar = async (usuario: string, contrasena = CLAVE_NUEVO) =>
    respuestaLoginSchema.parse((await login(usuario, contrasena).expect(200)).body).accessToken;

  const auditorias = (idUsuario: number) =>
    prisma.auditoria.findMany({
      where: { entidad: 'usuario', modulo: 'usuarios', idEntidad: String(idUsuario) },
      orderBy: { idAuditoria: 'asc' },
    });

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    idAdmin = await usuarioSistema(prisma, 'prueba_usuarios_admin', 'administrador', cedulaNueva());
    await usuarioSistema(prisma, 'prueba_usuarios_medico', 'medico_ocupacional', cedulaNueva());
    tokenAdmin = await token(app, 'prueba_usuarios_admin');
    tokenMedico = await token(app, 'prueba_usuarios_medico');

    const opciones = opcionesUsuariosSchema.parse(
      (await conToken(http().get('/api/v1/usuarios/opciones')).expect(200)).body,
    );
    idBase = opciones.bases[0]!.id;
    idCargo = opciones.cargos[0]!.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('devuelve las opciones de los formularios', async () => {
    const opciones = opcionesUsuariosSchema.parse(
      (await conToken(http().get('/api/v1/usuarios/opciones')).expect(200)).body,
    );
    expect(opciones.roles.map((r) => r.codigo)).toEqual([
      'administrador',
      'medico_ocupacional',
      'apoyo',
    ]);
    expect(opciones.roles.find((r) => r.codigo === 'apoyo')?.permisos).toEqual([]);
    expect(opciones.permisos.map((p) => p.codigo)).toContain('reportes');
    expect(opciones.bases.length).toBeGreaterThan(0);
    expect(opciones.cargos.length).toBeGreaterThan(0);
  });

  it('crea un usuario sin devolver la contraseña, lo audita y puede iniciar sesión', async () => {
    const correo = `Lucia.${Date.now()}@Fibercom.ec`; // único: el correo no se repite
    const datos = datosNuevo({ correo: ` ${correo} ` });
    const respuesta = await crear(datos).expect(201);
    expect(JSON.stringify(respuesta.body)).not.toMatch(/contrasena|hash|totp/i);

    const usuario = usuarioRespuestaSchema.parse(respuesta.body);
    expect(usuario).toMatchObject({
      nombreUsuario: datos.nombreUsuario,
      correo, // sin espacios
      rol: { codigo: 'apoyo' },
      estado: 'activo',
      bloqueado: false,
      ultimoAcceso: null,
      codigoMedico: null,
      permisosRol: [],
      permisosExtra: [],
    });

    const [auditoria] = await auditorias(usuario.id);
    expect(auditoria).toMatchObject({ accion: 'crear', idUsuario: idAdmin });
    expect(auditoria?.valorNuevo).not.toContain(CLAVE_NUEVO);

    const tokenNuevo = await entrar(usuario.nombreUsuario!);
    const datosPerfil = perfilSchema.parse((await perfil(tokenNuevo).expect(200)).body);
    expect(datosPerfil).toMatchObject({ id: usuario.id, rol: { codigo: 'apoyo' } });
  });

  it('rechaza datos repetidos (409) con el campo que se repite', async () => {
    const existente = await nuevoUsuario();

    const repetido = await crear(
      datosNuevo({ cedula: existente.cedula, nombreUsuario: existente.nombreUsuario }),
    ).expect(409);
    expect(repetido.body.errores).toEqual([
      { campo: 'cedula', mensaje: 'Ya existe una persona con esa cédula' },
      { campo: 'nombreUsuario', mensaje: 'Ese nombre de usuario ya está en uso' },
    ]);

    // La cédula de un paciente tiene su propio mensaje
    const idPaciente = await pacienteNuevo(prisma);
    const paciente = await prisma.usuario.findUniqueOrThrow({ where: { idUsuario: idPaciente } });
    const conPaciente = await crear(datosNuevo({ cedula: paciente.cedula })).expect(409);
    expect(conPaciente.body.errores[0].mensaje).toMatch(/es de un paciente/);
  });

  it('valida los datos (400) y exige el código al médico', async () => {
    const invalido = await crear(
      datosNuevo({ cedula: '0102030401', nombreUsuario: 'con espacio', contrasena: 'corta' }),
    ).expect(400);
    const campos = new Set(invalido.body.errores.map((e: { campo: string }) => e.campo));
    expect([...campos].sort()).toEqual(['cedula', 'contrasena', 'nombreUsuario']);

    const medico = await crear(datosNuevo({ rol: 'medico_ocupacional' })).expect(400);
    expect(medico.body.errores).toEqual([
      { campo: 'codigoMedico', mensaje: 'Ingresa el código del médico' },
    ]);

    const conBaseInexistente = await crear(datosNuevo({ idBase: 999_999 })).expect(400);
    expect(conBaseInexistente.body.errores).toEqual([
      { campo: 'idBase', mensaje: 'La base no existe' },
    ]);
  });

  it('al médico no se le pide base ni cargo: queda con el cargo «Médico ocupacional»', async () => {
    const creado = await crear(
      datosNuevo({
        rol: 'medico_ocupacional',
        codigoMedico: 'MSP-123',
        idBase: '',
        idCargo: '',
      }),
    ).expect(201);
    const medico = creado.body as UsuarioRespuesta;
    expect(medico.cargo.nombre).toBe('Médico ocupacional');
    expect(medico.rol?.codigo).toBe('medico_ocupacional');

    // Editarlo sin base ni cargo no cambia nada; pasarlo a apoyo sí exige elegirlos
    await editar(medico.id, { ...editables(medico), idBase: '', idCargo: '' }).expect(200);
    const sinBase = await editar(medico.id, {
      ...editables(medico),
      rol: 'apoyo',
      idBase: '',
      idCargo: '',
    }).expect(400);
    expect((sinBase.body as { errores: { campo: string }[] }).errores.map((e) => e.campo)).toEqual(
      expect.arrayContaining(['idBase', 'idCargo']),
    );
  });

  it('lista usuarios del sistema y personal, con filtros, paginación y resumen', async () => {
    const apellido = `Filtro${Date.now()}`;
    const activo = await nuevoUsuario({ apellidos: `${apellido} Uno` });
    const inactivo = await nuevoUsuario({ apellidos: `${apellido} Dos` });
    await cambiarEstado(inactivo.id, 'inactivo').expect(200);
    const idPaciente = await pacienteNuevo(prisma, { apellidos: `${apellido} Paciente` });

    const listar = async (consulta: string) =>
      listaUsuariosSchema.parse(
        (await conToken(http().get(`/api/v1/usuarios?${consulta}`)).expect(200)).body,
      );

    const todos = await listar(`q=${apellido}`);
    // Por apellidos; el personal (paciente) también aparece, sin nombre de usuario
    expect(todos.usuarios.map((u) => u.id)).toEqual([inactivo.id, idPaciente, activo.id]);
    expect(todos.usuarios[1]).toMatchObject({ nombreUsuario: null, rol: null });
    expect(todos.resumen.total).toBeGreaterThanOrEqual(todos.resumen.activos);
    expect(todos.resumen.total).toBeGreaterThan(todos.resumen.conAcceso);

    expect((await listar(`q=${apellido}&tipo=sistema`)).usuarios.map((u) => u.id)).toEqual([
      inactivo.id,
      activo.id,
    ]);
    expect((await listar(`q=${apellido}&tipo=personal`)).usuarios.map((u) => u.id)).toEqual([
      idPaciente,
    ]);

    expect(
      (await listar(`q=${apellido}&tipo=sistema&estado=activo`)).usuarios.map((u) => u.id),
    ).toEqual([activo.id]);
    expect((await listar(`q=${apellido}&rol=administrador`)).total).toBe(0);
    // Varias palabras: todas deben coincidir
    expect((await listar(`q=Lucía ${apellido} Uno`)).usuarios.map((u) => u.id)).toEqual([
      activo.id,
    ]);

    const pagina = await listar(`q=${apellido}&tipo=sistema&tamano=1&pagina=2`);
    expect(pagina).toMatchObject({ pagina: 2, tamano: 1, total: 2 });
    expect(pagina.usuarios.map((u) => u.id)).toEqual([activo.id]);

    await conToken(http().get('/api/v1/usuarios?rol=paciente')).expect(400);
  });

  it('el personal se ve y se edita, pero sin contraseña, permisos ni rol', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    const persona = usuarioRespuestaSchema.parse(
      (await conToken(http().get(`/api/v1/usuarios/${idPaciente}`)).expect(200)).body,
    );
    expect(persona).toMatchObject({ nombreUsuario: null, rol: null });
    await conToken(http().get('/api/v1/usuarios/999999999')).expect(404);

    const datosPersonal = {
      cedula: persona.cedula,
      nombres: 'Mario Andrés',
      apellidos: persona.apellidos,
      sexo: persona.sexo,
      fechaNacimiento: persona.fechaNacimiento,
      correo: '',
      idBase: String(idBase),
      idCargo: String(idCargo),
    };
    const editarPersonal = (id: number, cuerpo: object) =>
      conToken(http().patch(`/api/v1/usuarios/${id}/personal`)).send(cuerpo);

    const editada = usuarioRespuestaSchema.parse(
      (await editarPersonal(idPaciente, datosPersonal).expect(200)).body,
    );
    expect(editada).toMatchObject({ nombres: 'Mario Andrés', nombreUsuario: null });
    expect((await auditorias(idPaciente)).at(-1)?.valorNuevo).toContain('Mario Andrés');

    // Sin base ni cargo no se guarda; a un usuario del sistema no se le edita por aquí
    await editarPersonal(idPaciente, { ...datosPersonal, idBase: '', idCargo: '' }).expect(400);
    const usuario = await nuevoUsuario();
    await editarPersonal(usuario.id, datosPersonal).expect(404);

    // Se puede desactivar (ya no trabaja), pero no tiene contraseña ni permisos que tocar
    await cambiarEstado(idPaciente, 'inactivo').expect(200);
    await restablecer(idPaciente, CLAVE_NUEVO).expect(404);
    await guardarPermisos(idPaciente, ['reportes']).expect(404);
  });

  it('edita y audita solo los campos cambiados; sin cambios no escribe nada', async () => {
    const usuario = await nuevoUsuario();
    const antes = await auditorias(usuario.id);
    await editar(usuario.id, editables(usuario)).expect(200);
    expect(await auditorias(usuario.id)).toHaveLength(antes.length);

    const editado = usuarioRespuestaSchema.parse(
      (await editar(usuario.id, { ...editables(usuario), nombres: 'Lucía Elena' }).expect(200))
        .body,
    );
    expect(editado.nombres).toBe('Lucía Elena');

    const ultima = (await auditorias(usuario.id)).at(-1);
    expect(ultima).toMatchObject({ accion: 'actualizar' });
    expect(JSON.parse(ultima!.valorAnterior!)).toEqual({ nombres: 'Lucía Fernanda' });
    expect(JSON.parse(ultima!.valorNuevo!)).toEqual({ nombres: 'Lucía Elena' });

    // Otro usuario ya tiene ese nombre de usuario
    const otro = await nuevoUsuario();
    await editar(usuario.id, { ...editables(editado), nombreUsuario: otro.nombreUsuario }).expect(
      409,
    );
  });

  it('cambiar el rol cierra sus sesiones', async () => {
    const usuario = await nuevoUsuario();
    const tokenUsuario = await entrar(usuario.nombreUsuario!);

    const editado = usuarioRespuestaSchema.parse(
      (
        await editar(usuario.id, {
          ...editables(usuario),
          rol: 'medico_ocupacional',
          codigoMedico: 'MSP-123',
        }).expect(200)
      ).body,
    );
    expect(editado).toMatchObject({
      rol: { codigo: 'medico_ocupacional' },
      codigoMedico: 'MSP-123',
    });
    expect(editado.permisosRol).toContain('atenciones');
    await perfil(tokenUsuario).expect(401);
  });

  it('el administrador no puede desactivarse ni cambiarse el rol a sí mismo', async () => {
    const yo = usuarioRespuestaSchema.parse(
      (await conToken(http().get(`/api/v1/usuarios/${idAdmin}`)).expect(200)).body,
    );
    const desactivar = await cambiarEstado(idAdmin, 'inactivo').expect(409);
    expect(desactivar.body.detail).toBe('No puedes desactivar tu propia cuenta');
    await editar(idAdmin, { ...editables(yo), rol: 'apoyo' }).expect(409);
    await perfil(tokenAdmin).expect(200);
  });

  it('desactivar cierra sus sesiones e impide entrar; activar lo devuelve', async () => {
    const usuario = await nuevoUsuario();
    const tokenUsuario = await entrar(usuario.nombreUsuario!);

    const desactivado = usuarioRespuestaSchema.parse(
      (await cambiarEstado(usuario.id, 'inactivo').expect(200)).body,
    );
    expect(desactivado.estado).toBe('inactivo');
    await perfil(tokenUsuario).expect(401);
    expect(
      await prisma.sesion.count({ where: { idUsuario: usuario.id, motivoCierre: 'revocada' } }),
    ).toBe(1);
    expect((await login(usuario.nombreUsuario!, CLAVE_NUEVO)).status).not.toBe(200);

    await cambiarEstado(usuario.id, 'activo').expect(200);
    await entrar(usuario.nombreUsuario!);
    expect((await auditorias(usuario.id)).map((a) => a.accion)).toEqual([
      'crear',
      'desactivar',
      'activar',
    ]);

    // Mismo estado: no se audita otra vez
    await cambiarEstado(usuario.id, 'activo').expect(200);
    expect(await auditorias(usuario.id)).toHaveLength(3);
  });

  it('restablecer la contraseña desbloquea la cuenta y la anterior deja de servir', async () => {
    const usuario = await nuevoUsuario();
    const tokenUsuario = await entrar(usuario.nombreUsuario!);
    await prisma.usuario.update({
      where: { idUsuario: usuario.id },
      data: { intentosFallidos: 5, bloqueadoHasta: new Date(Date.now() + 60 * 60_000) },
    });
    const bloqueado = usuarioRespuestaSchema.parse(
      (await conToken(http().get(`/api/v1/usuarios/${usuario.id}`)).expect(200)).body,
    );
    expect(bloqueado.bloqueado).toBe(true);

    const otraClave = 'Otra clave 2027';
    await restablecer(usuario.id, otraClave).expect(204);

    await perfil(tokenUsuario).expect(401); // sesiones cerradas
    expect((await login(usuario.nombreUsuario!, CLAVE_NUEVO)).status).not.toBe(200);
    await entrar(usuario.nombreUsuario!, otraClave);

    const auditoria = (await auditorias(usuario.id)).at(-1);
    expect(auditoria).toMatchObject({
      accion: 'actualizar',
      descripcion: `Restablecer contraseña de ${usuario.nombreUsuario}`,
      valorNuevo: null,
    });

    await restablecer(usuario.id, 'sin-numeros').expect(400);
  });

  it('otorga y quita permisos extra, ignora los del rol y lo audita', async () => {
    const usuario = await nuevoUsuario();
    const tokenUsuario = await entrar(usuario.nombreUsuario!);

    const conPermisos = usuarioRespuestaSchema.parse(
      (await guardarPermisos(usuario.id, ['reportes', 'catalogos']).expect(200)).body,
    );
    expect(conPermisos.permisosExtra).toEqual(['catalogos', 'reportes']);
    // Se aplica en la siguiente petición, sin volver a iniciar sesión
    expect(perfilSchema.parse((await perfil(tokenUsuario).expect(200)).body).permisos).toEqual([
      'catalogos',
      'reportes',
    ]);
    expect(
      await prisma.usuarioPermiso.count({
        where: { idUsuario: usuario.id, idUsuarioOtorga: idAdmin },
      }),
    ).toBe(2);

    const sinCatalogos = usuarioRespuestaSchema.parse(
      (await guardarPermisos(usuario.id, ['reportes']).expect(200)).body,
    );
    expect(sinCatalogos.permisosExtra).toEqual(['reportes']);

    const acciones = (await auditorias(usuario.id))
      .filter((a) => a.accion.endsWith('_permiso'))
      .map((a) => `${a.accion} ${JSON.parse((a.valorNuevo ?? a.valorAnterior)!).permiso}`);
    expect(acciones.sort()).toEqual([
      'otorgar_permiso catalogos',
      'otorgar_permiso reportes',
      'quitar_permiso catalogos',
    ]);

    // A un médico no se le guardan como extra los permisos que ya trae su rol
    const idMedico = (await nuevoUsuario({ rol: 'medico_ocupacional', codigoMedico: 'MSP-9' })).id;
    const medico = usuarioRespuestaSchema.parse(
      (await guardarPermisos(idMedico, ['atenciones', 'nomina']).expect(200)).body,
    );
    expect(medico.permisosExtra).toEqual(['nomina']);

    await guardarPermisos(usuario.id, ['inventado']).expect(400);
  });

  it('exige sesión (401) y el permiso «usuarios» (403)', async () => {
    await http().get('/api/v1/usuarios').expect(401);
    await conToken(http().get('/api/v1/usuarios'), tokenMedico).expect(403);
    await crear(datosNuevo(), tokenMedico).expect(403);
  });
});
