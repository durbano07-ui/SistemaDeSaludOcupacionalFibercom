import type { INestApplication } from '@nestjs/common';
import {
  cargoRespuestaSchema,
  departamentoRespuestaSchema,
  listaDepartamentosSchema,
  opcionesUsuariosSchema,
} from '@smo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Integración de departamentos y cargos contra MariaDB (base smo_pruebas).
// No se tocan "Departamento de pruebas" ni "Cargo de pruebas": los usan las demás suites.

describe('Departamentos y cargos (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let idAdmin: number;
  let tokenAdmin: string;
  let tokenMedico: string;

  let secuencia = 0;
  /** Nombre único en cada corrida (los nombres son únicos en la base). */
  const nombreNuevo = (prefijo: string) => `${prefijo} prueba ${Date.now()}-${++secuencia}`;

  const http = () => request(app.getHttpServer());
  const conToken = <T extends request.Test>(peticion: T, tokenAcceso = tokenAdmin) =>
    peticion.set('Authorization', `Bearer ${tokenAcceso}`);

  const listar = async () =>
    listaDepartamentosSchema.parse(
      (await conToken(http().get('/api/v1/departamentos')).expect(200)).body,
    );
  const crearDepartamento = (cuerpo: object, tokenAcceso = tokenAdmin) =>
    conToken(http().post('/api/v1/departamentos'), tokenAcceso).send(cuerpo);
  const renombrarDepartamento = (id: number, nombre: string) =>
    conToken(http().patch(`/api/v1/departamentos/${id}`)).send({ nombre });
  const estadoDepartamento = (id: number, estado: string) =>
    conToken(http().patch(`/api/v1/departamentos/${id}/estado`)).send({ estado });
  const eliminarDepartamento = (id: number) =>
    conToken(http().delete(`/api/v1/departamentos/${id}`));
  const crearCargo = (cuerpo: object) => conToken(http().post('/api/v1/cargos')).send(cuerpo);
  const editarCargo = (id: number, cuerpo: object) =>
    conToken(http().patch(`/api/v1/cargos/${id}`)).send(cuerpo);
  const estadoCargo = (id: number, estado: string) =>
    conToken(http().patch(`/api/v1/cargos/${id}/estado`)).send({ estado });
  const eliminarCargo = (id: number) => conToken(http().delete(`/api/v1/cargos/${id}`));

  const nuevoDepartamento = async () =>
    departamentoRespuestaSchema.parse(
      (await crearDepartamento({ nombre: nombreNuevo('Departamento') }).expect(201)).body,
    );
  const nuevoCargo = async (idDepartamento: number) =>
    cargoRespuestaSchema.parse(
      (await crearCargo({ nombre: nombreNuevo('Cargo'), idDepartamento }).expect(201)).body,
    );

  /** Paciente nuevo con el cargo indicado. */
  const trabajadorCon = async (idCargo: number) => {
    const idPaciente = await pacienteNuevo(prisma);
    await prisma.usuario.update({ where: { idUsuario: idPaciente }, data: { idCargo } });
    return idPaciente;
  };

  const auditorias = (entidad: 'departamento' | 'cargo', id: number) =>
    prisma.auditoria.findMany({
      where: { entidad, modulo: 'organizacion', idEntidad: String(id) },
      orderBy: { idAuditoria: 'asc' },
    });

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    idAdmin = await usuarioSistema(prisma, 'prueba_deptos_admin', 'administrador', cedulaNueva());
    await usuarioSistema(prisma, 'prueba_deptos_medico', 'medico_ocupacional', cedulaNueva());
    tokenAdmin = await token(app, 'prueba_deptos_admin');
    tokenMedico = await token(app, 'prueba_deptos_medico');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('crea un departamento y un cargo, y los lista anidados con sus usuarios', async () => {
    const nombre = nombreNuevo('Departamento');
    const departamento = departamentoRespuestaSchema.parse(
      (await crearDepartamento({ nombre: `  ${nombre}  ` }).expect(201)).body,
    );
    expect(departamento).toMatchObject({
      nombre, // sin espacios sobrantes
      estado: 'activo',
      cantidadUsuarios: 0,
      cargos: [],
    });

    const cargo = await nuevoCargo(departamento.id);
    expect(cargo).toMatchObject({
      idDepartamento: departamento.id,
      estado: 'activo',
      cantidadUsuarios: 0,
    });
    await trabajadorCon(cargo.id);
    await trabajadorCon(cargo.id);

    const lista = await listar();
    expect(lista.find((d) => d.id === departamento.id)).toMatchObject({
      cantidadUsuarios: 2,
      cargos: [{ id: cargo.id, cantidadUsuarios: 2 }],
    });
    // Ordenados por nombre
    const nombres = lista.map((d) => d.nombre);
    expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, 'es')));

    expect(await auditorias('departamento', departamento.id)).toMatchObject([
      { accion: 'crear', idUsuario: idAdmin, descripcion: `Crear departamento ${nombre}` },
    ]);
  });

  it('no permite nombres repetidos (409), aunque cambien mayúsculas o tildes', async () => {
    const nombre = `Logística ${Date.now()}`;
    const departamento = departamentoRespuestaSchema.parse(
      (await crearDepartamento({ nombre }).expect(201)).body,
    );

    const repetido = await crearDepartamento({ nombre: nombre.toUpperCase() }).expect(409);
    expect(repetido.body.errores).toEqual([
      { campo: 'nombre', mensaje: 'Ya existe un departamento con ese nombre' },
    ]);
    await crearDepartamento({ nombre: nombre.replace('í', 'i') }).expect(409);

    const cargo = await nuevoCargo(departamento.id);
    const otroCargo = await nuevoCargo(departamento.id);
    const cargoRepetido = await editarCargo(otroCargo.id, {
      nombre: cargo.nombre,
      idDepartamento: departamento.id,
    }).expect(409);
    expect(cargoRepetido.body.errores).toEqual([
      { campo: 'nombre', mensaje: 'Ya existe un cargo con ese nombre' },
    ]);
  });

  it('valida los datos (400)', async () => {
    const invalido = await crearDepartamento({ nombre: 'A' }).expect(400);
    expect(invalido.body.errores).toEqual([{ campo: 'nombre', mensaje: 'Mínimo 2 caracteres' }]);

    const sinDepartamento = await crearCargo({ nombre: 'Cargo', idDepartamento: '' }).expect(400);
    expect(sinDepartamento.body.errores).toEqual([
      { campo: 'idDepartamento', mensaje: 'Elige el departamento' },
    ]);
  });

  it('renombra y audita solo el nombre; sin cambios no escribe nada', async () => {
    const departamento = await nuevoDepartamento();
    await renombrarDepartamento(departamento.id, departamento.nombre).expect(200);
    expect(await auditorias('departamento', departamento.id)).toHaveLength(1);

    const nombre = nombreNuevo('Renombrado');
    const renombrado = departamentoRespuestaSchema.parse(
      (await renombrarDepartamento(departamento.id, nombre).expect(200)).body,
    );
    expect(renombrado.nombre).toBe(nombre);

    const ultima = (await auditorias('departamento', departamento.id)).at(-1);
    expect(ultima).toMatchObject({ accion: 'actualizar' });
    expect(JSON.parse(ultima!.valorAnterior!)).toEqual({ nombre: departamento.nombre });
    expect(JSON.parse(ultima!.valorNuevo!)).toEqual({ nombre });
  });

  it('mueve un cargo a otro departamento y audita solo lo que cambió', async () => {
    const origen = await nuevoDepartamento();
    const destino = await nuevoDepartamento();
    const cargo = await nuevoCargo(origen.id);

    // Sin cambios: no se audita
    await editarCargo(cargo.id, { nombre: cargo.nombre, idDepartamento: origen.id }).expect(200);
    expect(await auditorias('cargo', cargo.id)).toHaveLength(1);

    const movido = cargoRespuestaSchema.parse(
      (
        await editarCargo(cargo.id, { nombre: cargo.nombre, idDepartamento: destino.id }).expect(
          200,
        )
      ).body,
    );
    expect(movido.idDepartamento).toBe(destino.id);

    const ultima = (await auditorias('cargo', cargo.id)).at(-1);
    expect(JSON.parse(ultima!.valorAnterior!)).toEqual({ idDepartamento: origen.id });
    expect(JSON.parse(ultima!.valorNuevo!)).toEqual({ idDepartamento: destino.id });

    const lista = await listar();
    expect(lista.find((d) => d.id === origen.id)?.cargos).toEqual([]);
    expect(lista.find((d) => d.id === destino.id)?.cargos.map((c) => c.id)).toEqual([cargo.id]);
  });

  it('no crea ni mueve cargos a un departamento inactivo (400 en idDepartamento)', async () => {
    const activo = await nuevoDepartamento();
    const inactivo = await nuevoDepartamento();
    await estadoDepartamento(inactivo.id, 'inactivo').expect(200);
    const cargo = await nuevoCargo(activo.id);

    const error = [
      { campo: 'idDepartamento', mensaje: 'El departamento no existe o está inactivo' },
    ];
    const alCrear = await crearCargo({
      nombre: nombreNuevo('Cargo'),
      idDepartamento: inactivo.id,
    }).expect(400);
    expect(alCrear.body.errores).toEqual(error);

    const alMover = await editarCargo(cargo.id, {
      nombre: cargo.nombre,
      idDepartamento: inactivo.id,
    }).expect(400);
    expect(alMover.body.errores).toEqual(error);

    await crearCargo({ nombre: nombreNuevo('Cargo'), idDepartamento: 999_999 }).expect(400);
  });

  it('no desactiva un departamento con cargos activos; sí después de desactivarlos', async () => {
    const departamento = await nuevoDepartamento();
    const cargo = await nuevoCargo(departamento.id);

    const bloqueado = await estadoDepartamento(departamento.id, 'inactivo').expect(409);
    expect(bloqueado.body.detail).toBe(
      'Tiene 1 cargo activo: desactívalos o muévelos a otro departamento primero',
    );

    await estadoCargo(cargo.id, 'inactivo').expect(200);
    const desactivado = departamentoRespuestaSchema.parse(
      (await estadoDepartamento(departamento.id, 'inactivo').expect(200)).body,
    );
    expect(desactivado.estado).toBe('inactivo');

    // Activar un cargo de un departamento inactivo: 409
    const activarCargo = await estadoCargo(cargo.id, 'activo').expect(409);
    expect(activarCargo.body.detail).toBe(
      `Su departamento ${departamento.nombre} está inactivo: actívalo primero`,
    );

    await estadoDepartamento(departamento.id, 'activo').expect(200);
    await estadoCargo(cargo.id, 'activo').expect(200);

    expect((await auditorias('departamento', departamento.id)).map((a) => a.accion)).toEqual([
      'crear',
      'desactivar',
      'activar',
    ]);
    // Mismo estado: no se audita otra vez
    await estadoDepartamento(departamento.id, 'activo').expect(200);
    expect(await auditorias('departamento', departamento.id)).toHaveLength(3);
  });

  it('desactivar un cargo con trabajadores: lo conservan, pero ya no se puede elegir', async () => {
    const departamento = await nuevoDepartamento();
    const cargo = await nuevoCargo(departamento.id);
    const idTrabajador = await trabajadorCon(cargo.id);

    const opciones = async () =>
      opcionesUsuariosSchema.parse(
        (await conToken(http().get('/api/v1/usuarios/opciones')).expect(200)).body,
      );
    expect((await opciones()).cargos.map((c) => c.id)).toContain(cargo.id);

    await estadoCargo(cargo.id, 'inactivo').expect(200);

    const trabajador = await prisma.usuario.findUniqueOrThrow({
      where: { idUsuario: idTrabajador },
    });
    expect(trabajador.idCargo).toBe(cargo.id);
    expect((await opciones()).cargos.map((c) => c.id)).not.toContain(cargo.id);
  });

  it('elimina solo lo que no se usa (204) y lo audita', async () => {
    const departamento = await nuevoDepartamento();
    const usado = await nuevoCargo(departamento.id);
    const libre = await nuevoCargo(departamento.id);
    await trabajadorCon(usado.id);

    const cargoEnUso = await eliminarCargo(usado.id).expect(409);
    expect(cargoEnUso.body.detail).toBe(
      'No se puede eliminar: lo tienen 1 trabajador. Puedes desactivarlo',
    );
    await eliminarCargo(libre.id).expect(204);
    expect(await prisma.cargo.findUnique({ where: { idCargo: libre.id } })).toBeNull();
    expect((await auditorias('cargo', libre.id)).at(-1)).toMatchObject({
      accion: 'desactivar',
      descripcion: `Eliminar cargo ${libre.nombre}`,
    });

    const conCargos = await eliminarDepartamento(departamento.id).expect(409);
    expect(conCargos.body.detail).toBe('No se puede eliminar: tiene 1 cargo. Puedes desactivarlo');

    const vacio = await nuevoDepartamento();
    await eliminarDepartamento(vacio.id).expect(204);
    expect(
      await prisma.departamento.findUnique({ where: { idDepartamento: vacio.id } }),
    ).toBeNull();
    expect((await auditorias('departamento', vacio.id)).at(-1)).toMatchObject({
      accion: 'desactivar',
      descripcion: `Eliminar departamento ${vacio.nombre}`,
    });
  });

  it('un id inexistente es 404', async () => {
    await renombrarDepartamento(999_999_999, 'Nombre válido').expect(404);
    await eliminarDepartamento(999_999_999).expect(404);
    await estadoCargo(999_999_999, 'inactivo').expect(404);
    await eliminarCargo(999_999_999).expect(404);
  });

  it('exige sesión (401) y el permiso «usuarios» (403)', async () => {
    await http().get('/api/v1/departamentos').expect(401);
    await conToken(http().get('/api/v1/departamentos'), tokenMedico).expect(403);
    await crearDepartamento({ nombre: nombreNuevo('Departamento') }, tokenMedico).expect(403);
    await conToken(http().post('/api/v1/cargos'), tokenMedico)
      .send({ nombre: 'Cargo', idDepartamento: 1 })
      .expect(403);
  });
});
