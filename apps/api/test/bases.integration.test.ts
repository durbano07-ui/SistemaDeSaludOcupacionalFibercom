import type { INestApplication } from '@nestjs/common';
import { baseRespuestaSchema, listaBasesSchema } from '@smo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Integración del catálogo de bases contra MariaDB (base smo_pruebas).

describe('Bases (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let idAdmin: number;
  let tokenAdmin: string;
  let tokenMedico: string;

  let secuencia = 0;
  /** Nombre único en cada corrida (el nombre de la base es único). */
  const nombreNuevo = () => `Base prueba ${Date.now()}-${++secuencia}`;

  const http = () => request(app.getHttpServer());
  const listar = (tokenAcceso = tokenAdmin) =>
    http().get('/api/v1/bases').set('Authorization', `Bearer ${tokenAcceso}`);
  const crear = (cuerpo: object, tokenAcceso = tokenAdmin) =>
    http().post('/api/v1/bases').set('Authorization', `Bearer ${tokenAcceso}`).send(cuerpo);
  const editar = (id: number, cuerpo: object) =>
    http().patch(`/api/v1/bases/${id}`).set('Authorization', `Bearer ${tokenAdmin}`).send(cuerpo);
  const eliminar = (id: number) =>
    http().delete(`/api/v1/bases/${id}`).set('Authorization', `Bearer ${tokenAdmin}`);

  const nuevaBase = async () =>
    baseRespuestaSchema.parse((await crear({ nombre: nombreNuevo() }).expect(201)).body);

  const ultimaAuditoria = (idBase: number) =>
    prisma.auditoria.findFirst({
      where: { entidad: 'base', idEntidad: String(idBase) },
      orderBy: { idAuditoria: 'desc' },
    });

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    idAdmin = await usuarioSistema(prisma, 'prueba_bases_admin', 'administrador', cedulaNueva());
    await usuarioSistema(prisma, 'prueba_bases_medico', 'medico_ocupacional', cedulaNueva());
    tokenAdmin = await token(app, 'prueba_bases_admin');
    tokenMedico = await token(app, 'prueba_bases_medico');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('crea una base y la devuelve con quién la creó y 0 usuarios', async () => {
    const nombre = nombreNuevo();
    const base = baseRespuestaSchema.parse(
      (await crear({ nombre: `  ${nombre}  ` }).expect(201)).body,
    );
    expect(base).toMatchObject({
      nombre, // sin espacios sobrantes
      creadoPor: 'Usuario Clínico administrador',
      cantidadUsuarios: 0,
    });
    expect(await ultimaAuditoria(base.id)).toMatchObject({
      accion: 'crear',
      modulo: 'organizacion',
      idUsuario: idAdmin,
      descripcion: `Crear base ${nombre}`,
    });
  });

  it('lista las bases con la cantidad de usuarios de cada una', async () => {
    const base = await nuevaBase();
    const idPaciente = await pacienteNuevo(prisma);
    await prisma.usuario.update({ where: { idUsuario: idPaciente }, data: { idBase: base.id } });

    const lista = listaBasesSchema.parse((await listar().expect(200)).body);
    expect(lista.find((b) => b.id === base.id)).toMatchObject({
      cantidadUsuarios: 1,
      creadoPor: 'Usuario Clínico administrador',
    });
    // Ordenadas por nombre
    const nombres = lista.map((b) => b.nombre);
    expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, 'es')));
  });

  it('no permite dos bases con el mismo nombre (409), ni al crear ni al editar', async () => {
    const base = await nuevaBase();
    const otra = await nuevaBase();
    const respuesta = await crear({ nombre: base.nombre }).expect(409);
    expect(respuesta.body.detail).toBe('Ya existe una base con ese nombre');
    await editar(otra.id, { nombre: base.nombre }).expect(409);
  });

  it('edita el nombre, conserva quién la creó y audita solo el nombre', async () => {
    const base = await nuevaBase();
    const nombre = nombreNuevo();
    const editada = baseRespuestaSchema.parse((await editar(base.id, { nombre }).expect(200)).body);
    expect(editada).toMatchObject({ id: base.id, nombre, creadoPor: base.creadoPor });

    const auditoria = await ultimaAuditoria(base.id);
    expect(auditoria).toMatchObject({ accion: 'actualizar' });
    expect(JSON.parse(auditoria!.valorAnterior!)).toEqual({ nombre: base.nombre });
    expect(JSON.parse(auditoria!.valorNuevo!)).toEqual({ nombre });
  });

  it('editar sin cambiar el nombre no escribe nada ni lo audita', async () => {
    const base = await nuevaBase();
    const antes = await ultimaAuditoria(base.id);
    await editar(base.id, { nombre: base.nombre }).expect(200);
    expect((await ultimaAuditoria(base.id))?.idAuditoria).toBe(antes?.idAuditoria);
  });

  it('elimina una base sin usuarios (204) y lo registra en la auditoría', async () => {
    const base = await nuevaBase();
    await eliminar(base.id).expect(204);
    expect(await prisma.base.findUnique({ where: { idBase: base.id } })).toBeNull();

    const auditoria = await ultimaAuditoria(base.id);
    expect(auditoria).toMatchObject({
      accion: 'desactivar',
      descripcion: `Eliminar base ${base.nombre}`,
    });
    expect(JSON.parse(auditoria!.valorAnterior!)).toEqual({ nombre: base.nombre });
  });

  it('no elimina una base que tiene usuarios (409, no 500)', async () => {
    const base = await nuevaBase();
    const idPaciente = await pacienteNuevo(prisma);
    await prisma.usuario.update({ where: { idUsuario: idPaciente }, data: { idBase: base.id } });

    const respuesta = await eliminar(base.id).expect(409);
    expect(respuesta.body.detail).toBe('No se puede eliminar: la base tiene usuarios');
    expect(await prisma.base.findUnique({ where: { idBase: base.id } })).not.toBeNull();
  });

  it('404 al editar o eliminar una base que no existe', async () => {
    await editar(999_999_999, { nombre: nombreNuevo() }).expect(404);
    await eliminar(999_999_999).expect(404);
  });

  it('valida el nombre (400): mínimo 2 y máximo 80 caracteres', async () => {
    await crear({ nombre: 'A' }).expect(400);
    await crear({ nombre: 'x'.repeat(81) }).expect(400);
    await crear({}).expect(400);
  });

  it('requiere el permiso de usuarios (403) y sesión (401)', async () => {
    await listar(tokenMedico).expect(403);
    await crear({ nombre: nombreNuevo() }, tokenMedico).expect(403);
    await http().get('/api/v1/bases').expect(401);
  });
});
