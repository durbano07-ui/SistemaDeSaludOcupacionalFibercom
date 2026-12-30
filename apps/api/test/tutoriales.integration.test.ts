import type { INestApplication } from '@nestjs/common';
import { CODIGOS_ANCLA, listaTutorialesSchema, tutorialSchema } from '@smo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, token, usuarioSistema } from './apoyo-clinico.js';

// Integración de los tutoriales contra MariaDB (base smo_pruebas): quién ve qué tutoriales y la
// edición (solo el administrador).

describe('Tutoriales (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokenMedico: string;
  let tokenApoyo: string;
  let tokenAdmin: string;

  const http = () => request(app.getHttpServer());
  const listar = async (t: string) =>
    listaTutorialesSchema.parse(
      (await http().get('/api/v1/tutoriales').set('Authorization', `Bearer ${t}`).expect(200)).body,
    );

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    await usuarioSistema(prisma, 'prueba_clin_medico', 'medico_ocupacional', '0200000040');
    await usuarioSistema(prisma, 'prueba_clin_apoyo', 'apoyo', '0200000057');
    await usuarioSistema(prisma, 'prueba_tut_admin', 'administrador', cedulaNueva());
    tokenMedico = await token(app, 'prueba_clin_medico');
    tokenApoyo = await token(app, 'prueba_clin_apoyo');
    tokenAdmin = await token(app, 'prueba_tut_admin');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('cada quien ve los tutoriales publicados de los módulos que tiene permitidos', async () => {
    const modulos = (lista: { modulo: string }[]) => [...new Set(lista.map((t) => t.modulo))];

    // Los tutoriales iniciales de bd/16
    expect(modulos(await listar(tokenMedico))).toEqual([
      'general',
      'atenciones',
      'reportes',
      'capacitaciones',
    ]);
    expect(modulos(await listar(tokenApoyo))).toEqual(['general', 'capacitaciones']);
    const todos = await listar(tokenAdmin);
    expect(modulos(todos)).toContain('administracion');

    // Todos sus pasos resaltan elementos que existen en la lista del sistema
    const anclas = todos.flatMap((t) => t.pasos.map((p) => p.ancla)).filter((a) => a !== null);
    expect(anclas.length).toBeGreaterThan(20);
    for (const ancla of anclas) expect(CODIGOS_ANCLA).toContain(ancla);

    const atencion = todos.find((t) => t.titulo === 'Registrar una atención');
    expect(atencion?.pasos[1]).toMatchObject({ ancla: 'atenciones.nueva' });
  });

  it('solo el administrador crea, edita y elimina; los borradores solo los ve él', async () => {
    // Los ids se repiten si la tabla se recreó: solo cuenta lo registrado en esta prueba
    const inicio = new Date(Date.now() - 1000);
    const cuerpo = {
      titulo: 'Tutorial de prueba',
      modulo: 'capacitaciones',
      resumen: '  ',
      orden: 50,
      publicado: false,
      pasos: [{ texto: 'Pulsa aquí', ancla: 'capacitaciones.nueva' }, { texto: 'Listo' }],
    };

    await http()
      .post('/api/v1/tutoriales')
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send(cuerpo)
      .expect(403);

    const creado = tutorialSchema.parse(
      (
        await http()
          .post('/api/v1/tutoriales')
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .send(cuerpo)
          .expect(201)
      ).body,
    );
    expect(creado).toMatchObject({
      titulo: 'Tutorial de prueba',
      resumen: null,
      publicado: false,
      pasos: [
        { texto: 'Pulsa aquí', ancla: 'capacitaciones.nueva' },
        { texto: 'Listo', ancla: null },
      ],
    });

    // Borrador: el médico no lo ve
    expect((await listar(tokenMedico)).some((t) => t.id === creado.id)).toBe(false);

    // Publicado: ya lo ven
    const editado = tutorialSchema.parse(
      (
        await http()
          .put(`/api/v1/tutoriales/${creado.id}`)
          .set('Authorization', `Bearer ${tokenAdmin}`)
          .send({ ...cuerpo, publicado: true, pasos: [...cuerpo.pasos, { texto: 'Tercero' }] })
          .expect(200)
      ).body,
    );
    expect(editado.pasos.map((p) => p.texto)).toEqual(['Pulsa aquí', 'Listo', 'Tercero']);
    expect((await listar(tokenApoyo)).some((t) => t.id === creado.id)).toBe(true);

    await http()
      .delete(`/api/v1/tutoriales/${creado.id}`)
      .set('Authorization', `Bearer ${tokenApoyo}`)
      .expect(403);
    await http()
      .delete(`/api/v1/tutoriales/${creado.id}`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .expect(204);
    expect((await listar(tokenAdmin)).some((t) => t.id === creado.id)).toBe(false);

    const auditoria = await prisma.auditoria.findMany({
      where: { modulo: 'tutoriales', idEntidad: String(creado.id), fecha: { gte: inicio } },
      select: { accion: true },
      orderBy: { idAuditoria: 'asc' },
    });
    expect(auditoria.map((a) => a.accion)).toEqual(['crear', 'actualizar', 'desactivar']);
  });

  it('rechaza elementos que no están en la lista y tutoriales sin pasos', async () => {
    const res = await http()
      .post('/api/v1/tutoriales')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({
        titulo: 'Con elemento inventado',
        modulo: 'general',
        pasos: [{ texto: 'Paso', ancla: 'no.existe' }],
      })
      .expect(400);
    expect(res.body.errores).toEqual([
      { campo: 'pasos.0.ancla', mensaje: 'Elige un elemento de la lista' },
    ]);

    await http()
      .post('/api/v1/tutoriales')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ titulo: 'Sin pasos', modulo: 'general', pasos: [] })
      .expect(400);
  });
});
