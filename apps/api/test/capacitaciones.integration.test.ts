import { access } from 'node:fs/promises';

import type { INestApplication } from '@nestjs/common';
import {
  capacitacionRespuestaSchema,
  fechaLocal,
  listaAnexosCapacitacionSchema,
  listaCapacitacionesSchema,
  listaPersonalCapacitacionSchema,
  listaTemasGuardadosSchema,
  type NuevaCapacitacionEntrada,
} from '@smo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CARPETA_MATERIAL } from '../src/modules/capacitaciones/material-capacitacion.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Integración de capacitaciones contra MariaDB (base smo_pruebas): alta multipart con material
// (enlaces y archivos), matrícula, edición y eliminación con sus archivos.

const existe = (nombre: string) =>
  access(new URL(nombre, CARPETA_MATERIAL)).then(
    () => true,
    () => false,
  );

describe('Capacitaciones (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokenMedico: string;
  let tokenApoyo: string;
  let tokenAdmin: string;
  let trabajadores: number[];

  const http = () => request(app.getHttpServer());
  const enDias = (dias: number) => fechaLocal(new Date(Date.now() + dias * 86_400_000));

  const datos = (extra: Partial<NuevaCapacitacionEntrada> = {}): NuevaCapacitacionEntrada => ({
    tema: 'Uso correcto del EPP',
    fecha: enDias(7),
    duracionMinutos: 90,
    detalle: 'Capacitación anual',
    temas: [
      {
        titulo: 'Equipos de protección',
        descripcion: null,
        material: [
          { tipo: 'enlace', titulo: 'Norma técnica', url: 'https://example.com/norma' },
          { tipo: 'archivo', titulo: 'Presentación', archivo: 0 },
        ],
        actividades: [{ tipo: 'cuestionario', titulo: 'Evaluación final', instrucciones: null }],
      },
    ],
    personal: trabajadores,
    ...extra,
  });

  const crear = (
    cuerpo: NuevaCapacitacionEntrada,
    archivos: [Buffer, string][],
    t = tokenMedico,
  ) => {
    const peticion = http()
      .post('/api/v1/capacitaciones')
      .set('Authorization', `Bearer ${t}`)
      .field('datos', JSON.stringify(cuerpo));
    for (const [contenido, nombre] of archivos) peticion.attach('archivos', contenido, nombre);
    return peticion;
  };

  const pdf: [Buffer, string] = [Buffer.from('%PDF-1.4 prueba'), 'Presentación EPP.pdf'];

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    await usuarioSistema(prisma, 'prueba_clin_medico', 'medico_ocupacional', '0200000040');
    await usuarioSistema(prisma, 'prueba_clin_apoyo', 'apoyo', '0200000057');
    await usuarioSistema(prisma, 'prueba_cap_admin', 'administrador', cedulaNueva());
    tokenMedico = await token(app, 'prueba_clin_medico');
    tokenApoyo = await token(app, 'prueba_clin_apoyo');
    tokenAdmin = await token(app, 'prueba_cap_admin');
    trabajadores = [await pacienteNuevo(prisma), await pacienteNuevo(prisma)];
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lista el personal activo para la matrícula', async () => {
    const res = await http()
      .get('/api/v1/capacitaciones/personal')
      .set('Authorization', `Bearer ${tokenApoyo}`)
      .expect(200);
    const personal = listaPersonalCapacitacionSchema.parse(res.body);
    expect(personal.map((p) => p.id)).toEqual(expect.arrayContaining(trabajadores));
  });

  it('crea, lista, edita y elimina una capacitación con su material', async () => {
    const res = await crear(datos(), [pdf]).expect(201);
    const creada = capacitacionRespuestaSchema.parse(res.body);
    expect(creada).toMatchObject({
      tema: 'Uso correcto del EPP',
      duracionMinutos: 90,
      matriculados: 2,
      registradoPor: 'Usuario Clínico medico_ocupacional',
    });

    const temas = await prisma.capacitacionTema.findMany({
      where: { idCapacitacion: creada.id },
      include: { material: { orderBy: { orden: 'asc' } }, actividades: true },
    });
    expect(temas).toHaveLength(1);
    const [enlace, archivo] = temas[0]!.material;
    expect(enlace).toMatchObject({ tipo: 'enlace', url: 'https://example.com/norma' });
    expect(archivo).toMatchObject({ tipo: 'archivo', nombreOriginal: 'Presentación EPP.pdf' });
    expect(archivo!.archivo).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(await existe(archivo!.archivo!)).toBe(true);
    expect(temas[0]!.actividades).toHaveLength(1);

    const [anio, mes] = creada.fecha.split('-').map(Number);
    const lista = await http()
      .get(`/api/v1/capacitaciones?anio=${anio}&mes=${mes}`)
      .set('Authorization', `Bearer ${tokenApoyo}`)
      .expect(200);
    expect(listaCapacitacionesSchema.parse(lista.body).map((c) => c.id)).toContain(creada.id);

    const editada = await http()
      .patch(`/api/v1/capacitaciones/${creada.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tema: 'EPP actualizado', fecha: creada.fecha, duracionMinutos: 120, detalle: '' })
      .expect(200);
    expect(editada.body).toMatchObject({
      tema: 'EPP actualizado',
      duracionMinutos: 120,
      detalle: null,
    });

    await http()
      .delete(`/api/v1/capacitaciones/${creada.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(204);
    expect(
      await prisma.capacitacion.findUnique({ where: { idCapacitacion: creada.id } }),
    ).toBeNull();
    expect(await prisma.capacitacionTema.count({ where: { idCapacitacion: creada.id } })).toBe(0);
    expect(await existe(archivo!.archivo!)).toBe(false);

    const auditoria = await prisma.auditoria.findMany({
      where: { entidad: 'capacitacion', idEntidad: String(creada.id) },
      select: { accion: true },
    });
    expect(auditoria.map((a) => a.accion).sort()).toEqual(['actualizar', 'crear', 'desactivar']);
  });

  it('rechaza datos no válidos con el campo que falla', async () => {
    const pasada = await crear(datos({ fecha: enDias(-1) }), [pdf]).expect(400);
    expect(pasada.body.errores).toContainEqual({
      campo: 'fecha',
      mensaje: 'La fecha no puede ser anterior a hoy',
    });

    const sinArchivo = await crear(datos(), []).expect(400);
    expect(sinArchivo.body.errores).toContainEqual({
      campo: 'temas.0.material.1.archivo',
      mensaje: 'Vuelve a elegir el archivo',
    });

    const exe = await crear(datos(), [[Buffer.from('MZ'), 'virus.exe']]).expect(400);
    expect(exe.body.errores).toContainEqual({
      campo: 'temas.0.material.1.archivo',
      mensaje: 'Tipo de archivo no permitido',
    });

    const inexistente = await crear(datos({ personal: [999_999_999] }), [pdf]).expect(400);
    expect(inexistente.body.errores[0].campo).toBe('personal');
  });

  it('solo la usan el médico ocupacional y el apoyo', async () => {
    await http()
      .get('/api/v1/capacitaciones?anio=2026')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .expect(403);
    await crear(datos(), [pdf], tokenAdmin).expect(403);
    await http().get('/api/v1/capacitaciones?anio=2026').expect(401);
  });

  it('responde 404 al editar o eliminar una que no existe', async () => {
    await http()
      .delete('/api/v1/capacitaciones/999999999')
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(404);
  });

  it('edita y elimina subtemas (con su material)', async () => {
    const cuerpo = datos();
    cuerpo.temas.push({ titulo: 'Rescate', descripcion: null, material: [], actividades: [] });
    const creada = capacitacionRespuestaSchema.parse((await crear(cuerpo, [pdf]).expect(201)).body);
    const ruta = `/api/v1/capacitaciones/${creada.id}`;

    const temas = listaTemasGuardadosSchema.parse(
      (await http().get(`${ruta}/temas`).set('Authorization', `Bearer ${tokenApoyo}`).expect(200))
        .body,
    );
    expect(temas.map((t) => [t.titulo, t.materiales, t.actividades])).toEqual([
      ['Equipos de protección', 2, 1],
      ['Rescate', 0, 0],
    ]);
    const archivo = (
      await prisma.capacitacionMaterial.findFirstOrThrow({
        where: { idTema: temas[0]!.id, tipo: 'archivo' },
      })
    ).archivo!;

    // Se quita el primero (con su archivo) y se cambia el título del segundo
    const generales = {
      tema: creada.tema,
      fecha: creada.fecha,
      duracionMinutos: 90,
      detalle: null,
    };
    await http()
      .patch(ruta)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({
        ...generales,
        temas: [{ id: temas[1]!.id, titulo: 'Rescate en altura', descripcion: 'Práctica' }],
      })
      .expect(200);
    const quedan = await prisma.capacitacionTema.findMany({ where: { idCapacitacion: creada.id } });
    expect(quedan.map((t) => [t.titulo, t.descripcion])).toEqual([
      ['Rescate en altura', 'Práctica'],
    ]);
    expect(await prisma.capacitacionMaterial.count({ where: { idTema: temas[0]!.id } })).toBe(0);
    expect(await existe(archivo)).toBe(false);

    // Ni subtemas ajenos ni quedarse sin ninguno
    const ajeno = await http()
      .patch(ruta)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ ...generales, temas: [{ id: temas[0]!.id, titulo: 'Otro', descripcion: null }] })
      .expect(400);
    expect(ajeno.body.errores[0].campo).toBe('temas');
    const vacio = await http()
      .patch(ruta)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ ...generales, temas: [] })
      .expect(400);
    expect(vacio.body.errores[0].mensaje).toBe('Debe quedar al menos un subtema');

    // Informe en PDF, con el subtema que quedó
    const informe = await http()
      .get(`${ruta}/informe`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .buffer(true)
      .parse((res, fin) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => fin(null, Buffer.concat(partes)));
      })
      .expect(200);
    expect(informe.headers['content-type']).toBe('application/pdf');
    expect((informe.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    await http().delete(ruta).set('Authorization', `Bearer ${tokenMedico}`).expect(204);
  });

  /** Capacitación guardada directamente en la base (para fechas que la API no acepta). */
  async function capacitacionEn(fecha: string): Promise<number> {
    const idUsuarioRegistro = trabajadores[0]!;
    const c = await prisma.capacitacion.create({
      data: {
        tema: 'Ya empezó',
        fecha: new Date(`${fecha}T00:00:00Z`),
        duracionMinutos: 60,
        idUsuarioRegistro,
      },
    });
    return c.idCapacitacion;
  }

  it('desde el día de inicio no se elimina ni cambia de fecha', async () => {
    const hoy = await capacitacionEn(enDias(0));
    const borrar = await http()
      .delete(`/api/v1/capacitaciones/${hoy}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(409);
    expect(borrar.body.detail).toBe('La capacitación ya empezó: no se puede eliminar');

    const mover = await http()
      .patch(`/api/v1/capacitaciones/${hoy}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tema: 'Ya empezó', fecha: enDias(3), duracionMinutos: 60, detalle: null })
      .expect(400);
    expect(mover.body.errores).toEqual([
      { campo: 'fecha', mensaje: 'La capacitación ya empezó: no se puede cambiar la fecha' },
    ]);

    // El resto de los datos sí se edita.
    await http()
      .patch(`/api/v1/capacitaciones/${hoy}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tema: 'Ya empezó (editada)', fecha: enDias(0), duracionMinutos: 60, detalle: null })
      .expect(200);

    // Una futura no se puede mover a hoy.
    const futura = capacitacionRespuestaSchema.parse(
      (await crear(datos(), [pdf]).expect(201)).body,
    );
    const aHoy = await http()
      .patch(`/api/v1/capacitaciones/${futura.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tema: futura.tema, fecha: enDias(0), duracionMinutos: 90, detalle: null })
      .expect(400);
    expect(aHoy.body.errores[0].mensaje).toBe('La nueva fecha debe ser posterior a hoy');
    await http()
      .delete(`/api/v1/capacitaciones/${futura.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(204);
  });

  it('sube, muestra y elimina anexos fotográficos', async () => {
    const id = await capacitacionEn(enDias(-2));
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);
    const ruta = `/api/v1/capacitaciones/${id}/anexos`;

    const subida = await http()
      .post(ruta)
      .set('Authorization', `Bearer ${tokenApoyo}`)
      .attach('fotos', png, 'Foto grupal.png')
      .attach('fotos', jpg, 'asistentes.jpg')
      .expect(201);
    const anexos = listaAnexosCapacitacionSchema.parse(subida.body);
    expect(anexos.map((a) => a.nombreOriginal)).toEqual(['Foto grupal.png', 'asistentes.jpg']);
    expect(anexos[0]!.subidoPor).toBe('Usuario Clínico apoyo');

    const imagen = await http()
      .get(`${ruta}/${anexos[1]!.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(200);
    expect(imagen.headers['content-type']).toBe('image/jpeg');

    // Una «foto» que no lo es, aunque tenga extensión .jpg
    const falsa = await http()
      .post(ruta)
      .set('Authorization', `Bearer ${tokenApoyo}`)
      .attach('fotos', Buffer.from('<script>'), 'truco.jpg')
      .expect(400);
    expect(falsa.body.errores[0]).toEqual({
      campo: 'fotos',
      mensaje: '«truco.jpg» no es una foto JPG o PNG',
    });

    const archivo = (
      await prisma.capacitacionAnexo.findUniqueOrThrow({ where: { idAnexo: anexos[0]!.id } })
    ).archivo;
    expect(await existe(archivo)).toBe(true);
    await http()
      .delete(`${ruta}/${anexos[0]!.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(204);
    expect(await existe(archivo)).toBe(false);

    const lista = await http().get(ruta).set('Authorization', `Bearer ${tokenMedico}`).expect(200);
    expect(lista.body).toHaveLength(1);
    await http()
      .get(`/api/v1/capacitaciones/${id}/anexos/${anexos[0]!.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(404);

    // Limpieza: el otro anexo (su archivo está en la carpeta compartida con desarrollo)
    await http()
      .delete(`${ruta}/${anexos[1]!.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(204);
  });
});
