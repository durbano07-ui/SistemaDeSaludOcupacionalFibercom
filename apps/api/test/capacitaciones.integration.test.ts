import { access } from 'node:fs/promises';

import { BadGatewayException, type INestApplication } from '@nestjs/common';
import {
  calificacionesCapacitacionesSchema,
  capacitacionRespuestaSchema,
  enlaceMoodleSchema,
  fechaLocal,
  horaLocalDeInstante,
  itemPlanSchema,
  listaAnexosCapacitacionSchema,
  listaAsistentesSchema,
  listaCapacitacionesSchema,
  listaPersonalCapacitacionSchema,
  listaTemasGuardadosSchema,
  type NuevaCapacitacionEntrada,
  planAnualSchema,
  reporteCapacitacionesSchema,
} from '@smo/shared';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { type Correo, CorreoService } from '../src/common/correo/correo.service.js';
import { PdfService } from '../src/common/pdf/pdf.service.js';
import { CARPETA_MATERIAL } from '../src/modules/capacitaciones/material-capacitacion.js';
import { MoodleService } from '../src/modules/capacitaciones/moodle.service.js';
import { RecordatoriosTarea } from '../src/modules/capacitaciones/recordatorios.tarea.js';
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
    // Hoy, a una hora que ya pasó (salvo en el primer minuto del día)
    if (horaLocalDeInstante(new Date()) > `${enDias(0)}T00:00`) {
      const horaPasada = await crear(datos({ fecha: enDias(0), hora: '00:00' }), [pdf]).expect(400);
      expect(horaPasada.body.errores).toContainEqual({
        campo: 'hora',
        mensaje: 'La hora no puede ser anterior a la actual',
      });
    }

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

  it('edita, agrega y elimina subtemas (con su material)', async () => {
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
        temas: [
          { id: temas[1]!.id, titulo: 'Rescate en altura', descripcion: 'Práctica' },
          { titulo: 'Primeros auxilios', descripcion: null },
        ],
      })
      .expect(200);
    const quedan = await prisma.capacitacionTema.findMany({
      where: { idCapacitacion: creada.id },
      orderBy: { orden: 'asc' },
    });
    expect(quedan.map((t) => [t.titulo, t.descripcion])).toEqual([
      ['Rescate en altura', 'Práctica'],
      ['Primeros auxilios', null],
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

    // Informe en PDF, con el subtema que quedó y una versión por cada cambio en el control de cambios
    const generar = vi.spyOn(app.get(PdfService), 'generar');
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
    const opciones = generar.mock.calls.at(-1)![1]!;
    generar.mockRestore();
    const pie = JSON.stringify(opciones.piePagina!(1, 1));
    expect(pie).toContain('Versión inicial');
    expect(pie).toContain('Subtema agregado: «Primeros auxilios»');
    const versiones = [...pie.matchAll(/"text":"(\d+)","alignment":"center"/g)].map((m) => m[1]);
    expect(versiones.at(-1)).toBe(String(versiones.length));
    expect(JSON.stringify(opciones.encabezadoPagina!(1, 1))).toContain(
      `"VERSIÓN: ","bold":true},"${versiones.length}"`,
    );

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

    // Tampoco la hora; el resto de los datos sí se edita.
    const cambiarHora = await http()
      .patch(`/api/v1/capacitaciones/${hoy}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tema: 'Ya empezó', fecha: enDias(0), hora: '15:00', duracionMinutos: 60 })
      .expect(400);
    expect(cambiarHora.body.errores).toEqual([
      { campo: 'hora', mensaje: 'La capacitación ya empezó: no se puede cambiar la hora' },
    ]);
    await http()
      .patch(`/api/v1/capacitaciones/${hoy}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tema: 'Ya empezó (editada)', fecha: enDias(0), duracionMinutos: 60, detalle: null })
      .expect(200);

    // Una futura no se puede mover a hoy; su hora sí cambia.
    const futura = capacitacionRespuestaSchema.parse(
      (await crear(datos({ hora: '14:30' }), [pdf]).expect(201)).body,
    );
    expect(futura.hora).toBe('14:30');
    const otraHora = await http()
      .patch(`/api/v1/capacitaciones/${futura.id}`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tema: futura.tema, fecha: futura.fecha, hora: '09:15', duracionMinutos: 90 })
      .expect(200);
    expect(otraHora.body.hora).toBe('09:15');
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

  it('toma y corrige la asistencia desde el día de inicio', async () => {
    const id = await capacitacionEn(enDias(0));
    await prisma.capacitacionMatricula.createMany({
      data: trabajadores.map((idUsuario) => ({ idCapacitacion: id, idUsuario })),
    });
    const ruta = `/api/v1/capacitaciones/${id}/asistencia`;
    const tomar = (asistencia: object[], t = tokenApoyo) =>
      http().put(ruta).set('Authorization', `Bearer ${t}`).send({ asistencia });
    const [a, b] = trabajadores;

    const antes = await http().get(ruta).set('Authorization', `Bearer ${tokenApoyo}`).expect(200);
    expect(listaAsistentesSchema.parse(antes.body).map((p) => p.asistencia)).toEqual([null, null]);

    // Faltan personas, sobran o se repiten
    for (const ids of [[a], [a, a], [a, b, 999_999_999]]) {
      const mal = await tomar(ids.map((x) => ({ id: x, asistencia: 'presente' }))).expect(400);
      expect(mal.body.errores[0].campo).toBe('asistencia');
    }
    await tomar([{ id: a, asistencia: 'presente' }], tokenAdmin).expect(403);

    const tomada = await tomar([
      { id: a, asistencia: 'retraso' },
      { id: b, asistencia: 'falta_justificada', observacion: ' Vacaciones ' },
    ]).expect(200);
    expect(capacitacionRespuestaSchema.parse(tomada.body)).toMatchObject({
      matriculados: 2,
      asistieron: 1,
      avisos: [],
    });
    const despues = await http().get(ruta).set('Authorization', `Bearer ${tokenApoyo}`).expect(200);
    expect(listaAsistentesSchema.parse(despues.body).find((p) => p.id === b)).toMatchObject({
      asistencia: 'falta_justificada',
      observacion: 'Vacaciones',
    });

    const corregida = await tomar([
      { id: a, asistencia: 'retraso' },
      { id: b, asistencia: 'presente' },
    ]).expect(200);
    expect(corregida.body.asistieron).toBe(2);

    await http()
      .get(`/api/v1/capacitaciones/${id}/informe`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(200);
  });

  it('reporta las capacitaciones y la asistencia del año, también en Excel y PDF', async () => {
    const id = await capacitacionEn(enDias(0));
    await prisma.capacitacionMatricula.createMany({
      data: trabajadores.map((idUsuario, i) => ({
        idCapacitacion: id,
        idUsuario,
        asistencia: i === 0 ? ('presente' as const) : ('falta_injustificada' as const),
        asistenciaObservacion: i === 0 ? null : 'Vacaciones',
      })),
    });
    const anio = enDias(0).slice(0, 4);
    const pedir = (ruta: string, t = tokenApoyo) =>
      http()
        .get(`/api/v1/capacitaciones/${ruta}`)
        .set('Authorization', `Bearer ${t}`)
        .buffer(true)
        .parse((res, listo) => {
          const partes: Buffer[] = [];
          res.on('data', (p: Buffer) => partes.push(p));
          res.on('end', () => listo(null, Buffer.concat(partes)));
        });

    const res = await pedir(`reporte?anio=${anio}`).expect(200);
    const reporte = reporteCapacitacionesSchema.parse(JSON.parse(String(res.body)));
    expect(reporte.capacitaciones.find((c) => c.id === id)).toMatchObject({
      participantes: 2,
      asistieron: 1,
      faltaron: 1,
      porcentaje: 50,
    });
    expect(reporte.ausencias.find((a) => a.idCapacitacion === id)).toMatchObject({
      idPersona: trabajadores[1],
      motivo: 'Vacaciones',
    });

    const excel = await pedir(`reporte/excel?anio=${anio}`).expect(200);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(excel.body);
    expect(libro.worksheets.map((h) => h.name)).toEqual([
      'Resumen por mes',
      'Capacitaciones',
      'Asistencia por persona',
      'Ausencias',
    ]);
    const pdfReporte = await pedir(`reporte/pdf?anio=${anio}`).expect(200);
    expect(pdfReporte.headers['content-disposition']).toContain(
      `reporte-capacitaciones-${anio}.pdf`,
    );
    expect(String(pdfReporte.body.subarray(0, 5))).toBe('%PDF-');
    // Un año sin capacitaciones también se genera
    await pedir('reporte/pdf?anio=2001').expect(200);

    await pedir('reporte?anio=x').expect(400);
    await pedir(`reporte/word?anio=${anio}`).expect(400);
    await pedir(`reporte?anio=${anio}`, tokenAdmin).expect(403);
  });

  it('antes del día de inicio no se toma la asistencia', async () => {
    const id = await capacitacionEn(enDias(3));
    const res = await http()
      .put(`/api/v1/capacitaciones/${id}/asistencia`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ asistencia: [{ id: trabajadores[0], asistencia: 'presente' }] })
      .expect(409);
    expect(res.body.detail).toBe('La asistencia se toma desde el día de la capacitación');
  });

  it('si Moodle falla, la asistencia queda guardada y se avisa', async () => {
    const id = await capacitacionEn(enDias(0));
    await prisma.capacitacion.update({
      where: { idCapacitacion: id },
      data: { idCursoMoodle: 7, matriculas: { create: { idUsuario: trabajadores[0]! } } },
    });
    const moodle = app.get(MoodleService);
    vi.spyOn(moodle, 'configurado').mockReturnValue(true);
    vi.spyOn(moodle, 'urlCurso').mockReturnValue('https://moodle.example.com/7');
    vi.spyOn(moodle, 'pasarAsistencia').mockRejectedValue(
      new BadGatewayException('Moodle no respondió.'),
    );
    try {
      const res = await http()
        .put(`/api/v1/capacitaciones/${id}/asistencia`)
        .set('Authorization', `Bearer ${tokenMedico}`)
        .send({ asistencia: [{ id: trabajadores[0], asistencia: 'presente' }] })
        .expect(200);
      expect(res.body).toMatchObject({ asistieron: 1, moodle: { estado: 'creado' } });
      expect(res.body.avisos).toEqual([
        'La asistencia se guardó aquí, pero no pasó a Moodle. Moodle no respondió. Vuelve a guardarla para reintentar.',
      ]);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('sin Moodle configurado se registra solo aquí', async () => {
    const creada = capacitacionRespuestaSchema.parse(
      (await crear(datos(), [pdf]).expect(201)).body,
    );
    expect(creada).toMatchObject({ moodle: { estado: 'no_configurado', url: null }, avisos: [] });
    const ruta = `/api/v1/capacitaciones/${creada.id}`;
    await http().post(`${ruta}/moodle`).set('Authorization', `Bearer ${tokenMedico}`).expect(503);
    await http().post(`${ruta}/moodle`).set('Authorization', `Bearer ${tokenAdmin}`).expect(403);
    await http().delete(ruta).set('Authorization', `Bearer ${tokenMedico}`).expect(204);
  });

  it('si Moodle falla queda pendiente, se reintenta y no se elimina a medias', async () => {
    const moodle = app.get(MoodleService);
    const caido = new BadGatewayException('Moodle no respondió.');
    const url = 'https://moodle.example.com/7';
    const guardar = vi.spyOn(moodle, 'guardarCurso').mockRejectedValue(caido);
    const matricular = vi.spyOn(moodle, 'matricular').mockResolvedValue(['Aviso de matrícula']);
    const profesor = vi.spyOn(moodle, 'asignarProfesor').mockResolvedValue([]);
    const eliminar = vi.spyOn(moodle, 'eliminarCurso').mockRejectedValue(caido);
    vi.spyOn(moodle, 'configurado').mockReturnValue(true);
    vi.spyOn(moodle, 'urlCurso').mockReturnValue(url);
    try {
      const creada = capacitacionRespuestaSchema.parse(
        (await crear(datos(), [pdf]).expect(201)).body,
      );
      expect(creada.moodle.estado).toBe('pendiente');
      expect(creada.avisos).toEqual([
        'Se guardó aquí, pero quedó pendiente en Moodle. Moodle no respondió.',
      ]);
      const ruta = `/api/v1/capacitaciones/${creada.id}`;
      const conMedico = (r: request.Test) => r.set('Authorization', `Bearer ${tokenMedico}`);
      await conMedico(http().post(`${ruta}/moodle`)).expect(502);

      // Moodle devuelve la sección de cada subtema: 40, 41…
      guardar.mockImplementation((curso) =>
        Promise.resolve({
          idCurso: 7,
          avisos: [],
          secciones: curso.subtemas.map((_, i) => 40 + i),
        }),
      );
      const lista = await conMedico(http().post(`${ruta}/moodle`)).expect(200);
      expect(lista.body).toMatchObject({
        moodle: { estado: 'creado', url },
        avisos: ['Aviso de matrícula'],
      });
      expect(matricular.mock.lastCall![2]).toHaveLength(2);
      expect(profesor.mock.lastCall![2]).toMatchObject({ cedula: '0200000040' });

      // Al editar, Moodle recibe qué subtemas cambiaron y no se vuelve a matricular
      matricular.mockClear();
      const [tema] = await prisma.capacitacionTema.findMany({
        where: { idCapacitacion: creada.id },
      });
      const editada = await conMedico(http().patch(ruta))
        .send({
          tema: creada.tema,
          fecha: creada.fecha,
          duracionMinutos: 90,
          detalle: null,
          temas: [
            { id: tema!.idTema, titulo: 'Otro título', descripcion: null },
            { titulo: 'Agregado', descripcion: null },
          ],
        })
        .expect(200);
      expect(editada.body.moodle.estado).toBe('creado');
      expect(guardar.mock.lastCall![0].subtemas).toEqual([
        {
          titulo: 'Otro título',
          descripcion: null,
          idSeccion: 40,
          tituloAnterior: 'Equipos de protección',
        },
        { titulo: 'Agregado', descripcion: null, idSeccion: null, tituloAnterior: undefined },
      ]);
      expect(guardar.mock.lastCall![1]).toEqual([]);
      const secciones = await prisma.capacitacionTema.findMany({
        where: { idCapacitacion: creada.id },
        orderBy: { orden: 'asc' },
      });
      expect(secciones.map((t) => t.idSeccionMoodle)).toEqual([40, 41]);
      expect(matricular).not.toHaveBeenCalled();

      await conMedico(http().delete(ruta)).expect(502);
      expect(await prisma.capacitacion.count({ where: { idCapacitacion: creada.id } })).toBe(1);
      eliminar.mockResolvedValue(undefined);
      await conMedico(http().delete(ruta)).expect(204);
    } finally {
      vi.restoreAllMocks();
    }
  });

  /** GET que devuelve el cuerpo tal cual (JSON, Excel o PDF). */
  const descargar = (ruta: string, t = tokenApoyo) =>
    http()
      .get(`/api/v1/capacitaciones/${ruta}`)
      .set('Authorization', `Bearer ${t}`)
      .buffer(true)
      .parse((res, listo) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => listo(null, Buffer.concat(partes)));
      });

  it('planifica, enlaza con la ejecutada, reporta y exporta el plan anual', async () => {
    const anio = 2031;
    const id = await capacitacionEn(`${anio}-03-10`);
    const conApoyo = (r: request.Test) => r.set('Authorization', `Bearer ${tokenApoyo}`);
    const punto = { anio, mes: 3, tema: 'Primeros auxilios', horasPlanificadas: 2 };

    const creado = itemPlanSchema.parse(
      (await conApoyo(http().post('/api/v1/capacitaciones/plan')).send(punto).expect(201)).body,
    );
    expect(creado).toMatchObject({ estado: 'pendiente', dirigidoA: null, capacitacion: null });
    const otro = itemPlanSchema.parse(
      (
        await conApoyo(http().post('/api/v1/capacitaciones/plan'))
          .send({ ...punto, mes: 5, tema: 'Ergonomía', dirigidoA: 'Técnicos' })
          .expect(201)
      ).body,
    );

    // Se enlaza con la capacitación de marzo: todavía no llega, queda programada
    const enlazado = await conApoyo(http().patch(`/api/v1/capacitaciones/plan/${creado.id}`))
      .send({ ...punto, idCapacitacion: id })
      .expect(200);
    expect(enlazado.body).toMatchObject({
      estado: 'programada',
      capacitacion: { id, fecha: `${anio}-03-10`, minutos: 60 },
    });
    // La misma capacitación no cumple dos puntos, ni uno de otro año
    const repetida = await conApoyo(http().patch(`/api/v1/capacitaciones/plan/${otro.id}`))
      .send({ ...punto, mes: 5, tema: 'Ergonomía', idCapacitacion: id })
      .expect(400);
    expect(repetida.body.errores[0].campo).toBe('idCapacitacion');
    await conApoyo(http().post('/api/v1/capacitaciones/plan'))
      .send({ ...punto, anio: anio + 1, idCapacitacion: id })
      .expect(400);
    await conApoyo(http().post('/api/v1/capacitaciones/plan'))
      .send({ ...punto, mes: 13 })
      .expect(400);

    const plan = planAnualSchema.parse(
      JSON.parse(String((await descargar(`plan?anio=${anio}`).expect(200)).body)),
    );
    expect(plan.totales).toMatchObject({ planificadas: 2, programadas: 1, pendientes: 1 });
    expect(plan.items.map((i) => i.tema)).toEqual(['Primeros auxilios', 'Ergonomía']);
    expect(plan.noPlanificadas).toEqual([]);

    const excel = await descargar(`plan/excel?anio=${anio}`).expect(200);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(excel.body);
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Avance por mes', 'Plan']);
    const pdf = await descargar(`plan/pdf?anio=${anio}`).expect(200);
    expect(String(pdf.body.subarray(0, 5))).toBe('%PDF-');
    await descargar('plan/pdf?anio=2002').expect(200);

    // Al eliminar la capacitación, el punto del plan queda sin enlazar
    await prisma.capacitacion.delete({ where: { idCapacitacion: id } });
    const sinEnlace = planAnualSchema.parse(
      JSON.parse(String((await descargar(`plan?anio=${anio}`).expect(200)).body)),
    );
    expect(sinEnlace.items[0]!.capacitacion).toBeNull();

    await conApoyo(http().delete(`/api/v1/capacitaciones/plan/${creado.id}`)).expect(204);
    await conApoyo(http().delete(`/api/v1/capacitaciones/plan/${creado.id}`)).expect(404);
    await http()
      .post('/api/v1/capacitaciones/plan')
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send(punto)
      .expect(403);
    await prisma.capacitacionPlan.deleteMany({ where: { anio } });
  });

  it('reporta las notas de Moodle sobre 10, también en Excel', async () => {
    const anio = 2032;
    const id = await capacitacionEn(`${anio}-04-02`);
    const sinNotas = await capacitacionEn(`${anio}-05-02`);
    await prisma.capacitacion.updateMany({
      where: { idCapacitacion: { in: [id, sinNotas] } },
      data: { idCursoMoodle: 70 },
    });
    await prisma.capacitacion.update({
      where: { idCapacitacion: sinNotas },
      data: { idCursoMoodle: 71 },
    });
    await prisma.capacitacionMatricula.createMany({
      data: trabajadores.map((idUsuario) => ({ idCapacitacion: id, idUsuario })),
    });
    const [uno] = await prisma.usuario.findMany({
      where: { idUsuario: trabajadores[0] },
      select: { cedula: true },
    });

    const moodle = app.get(MoodleService);
    expect(
      calificacionesCapacitacionesSchema.parse(
        JSON.parse(String((await descargar(`calificaciones?anio=${anio}`).expect(200)).body)),
      ),
    ).toMatchObject({ moodle: false, personas: [] });
    try {
      vi.spyOn(moodle, 'configurado').mockReturnValue(true);
      vi.spyOn(moodle, 'cuentasDe').mockResolvedValue(new Map([[uno!.cedula, 501]]));
      vi.spyOn(moodle, 'calificaciones').mockImplementation((idCurso) =>
        Promise.resolve(
          idCurso === 70
            ? {
                items: [
                  { id: 1, nombre: 'Evaluación' },
                  { id: 2, nombre: 'Tarea' },
                ],
                notas: new Map([
                  [
                    501,
                    {
                      items: new Map([
                        [1, 8],
                        [2, null],
                      ]),
                      total: 8.5,
                    },
                  ],
                ]),
              }
            : { items: [], notas: new Map() },
        ),
      );
      const res = await descargar(`calificaciones?anio=${anio}`).expect(200);
      const datos = calificacionesCapacitacionesSchema.parse(JSON.parse(String(res.body)));
      expect(datos.capacitaciones).toEqual([
        {
          id,
          tema: 'Ya empezó',
          fecha: `${anio}-04-02`,
          items: [
            { id: 1, nombre: 'Evaluación' },
            { id: 2, nombre: 'Tarea' },
          ],
        },
      ]);
      expect(datos.sinEvaluaciones.map((c) => c.id)).toEqual([sinNotas]);
      const notas = new Map(datos.personas.map((p) => [p.id, p.notas[id]]));
      expect(notas.get(trabajadores[0]!)).toEqual({ items: { 1: 8, 2: null }, promedio: 8.5 });
      // Sin cuenta en Moodle: matriculado, sin notas
      expect(notas.get(trabajadores[1]!)).toEqual({ items: { 1: null, 2: null }, promedio: null });

      const excel = await descargar(`calificaciones/excel?anio=${anio}`).expect(200);
      expect(excel.headers['content-disposition']).toContain(
        `calificaciones-capacitaciones-${anio}.xlsx`,
      );
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(excel.body);
      expect(libro.worksheets.map((h) => h.name)).toEqual(['1. Ya empezó', 'Promedio general']);
      const filas = (nombre: string) =>
        libro
          .getWorksheet(nombre)!
          .getSheetValues()
          .map((f) => (Array.isArray(f) ? f.slice(1) : []));
      expect(
        filas('1. Ya empezó').some((f) => f.includes('Evaluación') && f.includes('Promedio')),
      ).toBe(true);
      expect(filas('1. Ya empezó').some((f) => f.includes(8) && f.includes(8.5))).toBe(true);
      expect(filas('Promedio general').some((f) => f.includes('Promedio general'))).toBe(true);
    } finally {
      vi.restoreAllMocks();
      await prisma.capacitacion.deleteMany({ where: { idCapacitacion: { in: [id, sinNotas] } } });
    }
    await descargar(`calificaciones?anio=${anio}`, tokenAdmin).expect(403);
  });

  it('da el enlace para entrar a Moodle con la cuenta propia, al curso si se indica', async () => {
    const acceso = (cuerpo: object, t = tokenMedico) =>
      http()
        .post('/api/v1/capacitaciones/moodle/acceso')
        .set('Authorization', `Bearer ${t}`)
        .send(cuerpo);
    await acceso({}).expect(503);

    const id = await capacitacionEn('2033-03-03');
    await prisma.capacitacion.update({
      where: { idCapacitacion: id },
      data: { idCursoMoodle: 80 },
    });
    const moodle = app.get(MoodleService);
    try {
      vi.spyOn(moodle, 'configurado').mockReturnValue(true);
      const enlace = vi
        .spyOn(moodle, 'enlaceAcceso')
        .mockResolvedValue('https://moodle.example.com/local/smo/entrar.php?clave=abc');
      const desde = new Date();

      const res = await acceso({ idCapacitacion: id }).expect(200);
      expect(enlaceMoodleSchema.parse(res.body).url).toContain('entrar.php');
      expect(enlace).toHaveBeenLastCalledWith(
        expect.objectContaining({ cedula: expect.any(String) }),
        80,
      );
      await acceso({}).expect(200);
      expect(enlace).toHaveBeenLastCalledWith(expect.anything(), null);
      await acceso({ idCapacitacion: 999999 }).expect(404);
      await acceso({ idCapacitacion: 'x' }).expect(400);
      await acceso({}, tokenAdmin).expect(403);

      const registros = await prisma.auditoria.findMany({
        where: { entidad: 'moodle', fecha: { gte: desde } },
      });
      expect(registros.map((r) => r.accion)).toEqual(['iniciar_sesion', 'iniciar_sesion']);
    } finally {
      vi.restoreAllMocks();
      await prisma.capacitacion.delete({ where: { idCapacitacion: id } });
    }
  });

  it('recuerda por correo la capacitación el día anterior y el mismo día, una sola vez', async () => {
    // Empieza en 5 horas (redondeado al minuto)
    const inicio = new Date(Math.ceil((Date.now() + 5 * 3_600_000) / 60_000) * 60_000);
    const [fecha, hora] = horaLocalDeInstante(inicio).split('T') as [string, string];
    const id = await capacitacionEn(fecha);
    await prisma.capacitacion.update({
      where: { idCapacitacion: id },
      data: { tema: 'Recordatorio', hora: new Date(`1970-01-01T${hora}:00.000Z`) },
    });
    await prisma.capacitacionMatricula.createMany({
      data: trabajadores.map((idUsuario) => ({ idCapacitacion: id, idUsuario })),
    });
    // Solo quien tiene correo lo recibe
    const para = `recordatorio-${id}@example.com`;
    await prisma.usuario.update({ where: { idUsuario: trabajadores[0] }, data: { correo: para } });

    const tarea = app.get(RecordatoriosTarea);
    const correo = app.get(CorreoService);
    const enviados: Correo[] = [];
    try {
      vi.spyOn(correo, 'configurado').mockReturnValue(true);
      vi.spyOn(correo, 'enviar').mockImplementation((c) => {
        enviados.push(c);
        return Promise.resolve();
      });
      const propios = () => enviados.filter((c) => c.asunto.includes('«Recordatorio»'));

      await tarea.enviar();
      const dia = propios();
      expect(dia.map((c) => c.para)).toEqual([para]);
      expect(dia[0]!.asunto).toMatch(
        /^Recordatorio: capacitación «Recordatorio» (hoy|mañana) a las \d\d:\d\d$/,
      );
      expect(dia[0]!.texto).toContain(`Hora de inicio: ${hora}`);

      // Ya enviado: no se repite
      await tarea.enviar();
      expect(propios()).toHaveLength(dia.length);

      // A una hora del inicio va el del mismo día, y tampoco se repite
      const unaHoraAntes = new Date(inicio.getTime() - 3_600_000);
      await tarea.enviar(unaHoraAntes);
      await tarea.enviar(unaHoraAntes);
      expect(propios()).toHaveLength(dia.length * 2);
      const guardada = await prisma.capacitacion.findUniqueOrThrow({
        where: { idCapacitacion: id },
      });
      expect(guardada.recordatorioDia).not.toBeNull();
      expect(guardada.recordatorioHora).not.toBeNull();
    } finally {
      vi.restoreAllMocks();
      await prisma.capacitacion.delete({ where: { idCapacitacion: id } });
      await prisma.usuario.update({
        where: { idUsuario: trabajadores[0] },
        data: { correo: null },
      });
    }
  });
});
