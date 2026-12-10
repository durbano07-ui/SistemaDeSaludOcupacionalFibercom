import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  atencionRegistradaSchema,
  reunionPendienteSchema,
  reunionVirtualSchema,
} from '@smo/shared';
import { OAuth2Client } from 'google-auth-library';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { configurarApp } from '../src/app.setup.js';
import { type Correo, CorreoService } from '../src/common/correo/correo.service.js';
import { validarEntorno } from '../src/config/entorno.js';
import { MENSAJE_SIN_PERMISO } from '../src/modules/atencion-virtual/google-meet.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Atención virtual contra MariaDB (base smo_pruebas). No llama a Google ni envía correos: se
// espían OAuth2Client.request (Calendar API) y CorreoService.

const ENLACE = 'https://meet.google.com/abc-defg-hij';
const CORREO_MEDICO = 'prueba.virtual.medico@ejemplo.ec';

async function crearApp(conGoogle: boolean): Promise<INestApplication> {
  const entorno = validarEntorno({
    ...process.env,
    GOOGLE_CLIENT_ID: 'cliente-de-prueba.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: conGoogle ? 'secreto-de-prueba' : undefined,
    GOOGLE_MEET_REFRESH_TOKEN: conGoogle ? 'refresh-de-prueba' : undefined,
  });
  const app = (
    await Test.createTestingModule({ imports: [AppModule.registrar(entorno)] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile()
  ).createNestApplication({ logger: false });
  configurarApp(app, entorno);
  await app.init();
  return app;
}

type Peticion = { url: string; method?: string; params?: unknown; data?: unknown };

/** Simula la Calendar API: crea el evento con su sala de Meet (o falla como se indique). */
function googleResponde(
  modo: 'ok' | 'pendiente' | 'sin-permiso' = 'ok',
): ReturnType<typeof vi.spyOn> {
  return vi.spyOn(OAuth2Client.prototype, 'request').mockImplementation((async (
    opciones: Peticion,
  ) => {
    if (modo === 'sin-permiso') {
      throw Object.assign(new Error('invalid_grant'), {
        response: { status: 400, data: { error: 'invalid_grant' } },
      });
    }
    if (modo === 'pendiente' && opciones.method === 'POST') {
      return {
        data: {
          id: 'evento-1',
          conferenceData: { createRequest: { status: { statusCode: 'pending' } } },
        },
      };
    }
    return { data: { id: 'evento-1', hangoutLink: ENLACE } };
  }) as never);
}

describe('Atención virtual con Google Meet (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let correo: CorreoService;
  let tokenMedico: string;
  let tokenApoyo: string;
  let enviados: Correo[];

  const http = () => request(app.getHttpServer());
  const iniciar = (idPaciente: number, acceso = tokenMedico) =>
    http()
      .post('/api/v1/atenciones-virtuales')
      .set('Authorization', `Bearer ${acceso}`)
      .send({ idPaciente });
  const pendiente = (idPaciente: number) =>
    http()
      .get('/api/v1/atenciones-virtuales/pendiente')
      .query({ idPaciente })
      .set('Authorization', `Bearer ${tokenMedico}`);
  const registrarAtencion = (idPaciente: number, idReunionVirtual: number) =>
    http()
      .post('/api/v1/atenciones')
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({
        idPaciente,
        tipoAtencion: 'primera',
        fecha: new Date(Date.now() - 3_600_000).toISOString(),
        motivo: 'Control virtual',
        enfermedadActual: 'Seguimiento por videollamada',
        idCie10: 'M54.5',
        tipoEvento: 'enfermedad_comun',
        idReunionVirtual,
      });

  /** Paciente nuevo con un correo único (la columna es UNIQUE); null: sin correo. */
  async function pacienteConCorreo(conCorreo = true) {
    const id = await pacienteNuevo(prisma, { nombres: 'Rosa', apellidos: 'Virtual' });
    const correoPaciente = conCorreo ? `paciente.virtual.${id}@ejemplo.ec` : null;
    await prisma.usuario.update({ where: { idUsuario: id }, data: { correo: correoPaciente } });
    return id;
  }

  beforeAll(async () => {
    app = await crearApp(true);
    prisma = app.get(PrismaService);
    correo = app.get(CorreoService);
    const idMedico = await usuarioSistema(
      prisma,
      'prueba_virtual_medico',
      'medico_ocupacional',
      cedulaNueva(),
    );
    await prisma.usuario.update({
      where: { idUsuario: idMedico },
      data: { correo: CORREO_MEDICO },
    });
    await usuarioSistema(prisma, 'prueba_virtual_apoyo', 'apoyo', cedulaNueva());
    tokenMedico = await token(app, 'prueba_virtual_medico');
    tokenApoyo = await token(app, 'prueba_virtual_apoyo');
  });

  beforeEach(() => {
    enviados = [];
    vi.spyOn(correo, 'configurado').mockReturnValue(true);
    vi.spyOn(correo, 'enviar').mockImplementation(async (c) => {
      enviados.push(c);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('crea la reunión en Google, envía el enlace al paciente y la deja registrada', async () => {
    const idPaciente = await pacienteConCorreo();
    const google = googleResponde();

    const reunion = reunionVirtualSchema.parse((await iniciar(idPaciente).expect(201)).body);
    expect(reunion).toMatchObject({
      idPaciente,
      idAtencion: null,
      enlace: ENLACE,
      correo: `paciente.virtual.${idPaciente}@ejemplo.ec`,
      estadoEnvio: 'enviado',
      errorEnvio: null,
    });

    // El evento: sin nombres en el título, el paciente y el médico como invitados, sin correos de Google
    const [peticion] = google.mock.calls[0] as [Peticion];
    expect(peticion.params).toEqual({ conferenceDataVersion: 1, sendUpdates: 'none' });
    expect(peticion.data).toMatchObject({
      summary: expect.not.stringContaining('Rosa'),
      attendees: [{ email: `paciente.virtual.${idPaciente}@ejemplo.ec` }, { email: CORREO_MEDICO }],
      conferenceData: { createRequest: { conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    });

    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.para).toBe(`paciente.virtual.${idPaciente}@ejemplo.ec`);
    expect(enviados[0]?.texto).toContain(ENLACE);
    expect(enviados[0]?.texto).toContain('Rosa Virtual');

    const fila = await prisma.reunionVirtual.findUniqueOrThrow({
      where: { idReunion: reunion.id },
    });
    expect(fila.idEventoGoogle).toBe('evento-1');
    const auditoria = await prisma.auditoria.findFirstOrThrow({
      where: { modulo: 'atencion_virtual', idEntidad: String(reunion.id) },
    });
    expect(auditoria).toMatchObject({ accion: 'crear', idPaciente });
  });

  it('la atención registrada se enlaza a la reunión, una sola vez y solo del mismo paciente', async () => {
    const idPaciente = await pacienteConCorreo();
    googleResponde();
    const reunion = reunionVirtualSchema.parse((await iniciar(idPaciente).expect(201)).body);

    expect(
      reunionPendienteSchema.parse((await pendiente(idPaciente).expect(200)).body).reunion?.id,
    ).toBe(reunion.id);

    // De otro paciente: no se puede usar
    const otro = await pacienteConCorreo();
    const ajena = await registrarAtencion(otro, reunion.id).expect(400);
    expect(ajena.body.detail).toBe('La atención virtual no corresponde a este paciente');

    const atencion = atencionRegistradaSchema.parse(
      (await registrarAtencion(idPaciente, reunion.id).expect(201)).body,
    );
    const fila = await prisma.reunionVirtual.findUniqueOrThrow({
      where: { idReunion: reunion.id },
    });
    expect(fila.idAtencion).toBe(atencion.id);
    expect((await pendiente(idPaciente).expect(200)).body).toEqual({ reunion: null });

    const repetida = await registrarAtencion(idPaciente, reunion.id).expect(409);
    expect(repetida.body.detail).toBe('Esa atención virtual ya tiene una atención registrada');
  });

  it('si el correo falla la reunión igual se crea, y el enlace se puede reenviar', async () => {
    const idPaciente = await pacienteConCorreo();
    googleResponde();
    vi.spyOn(correo, 'enviar').mockRejectedValueOnce(new Error('550 buzón no existe'));

    const reunion = reunionVirtualSchema.parse((await iniciar(idPaciente).expect(201)).body);
    expect(reunion).toMatchObject({ estadoEnvio: 'fallido', errorEnvio: '550 buzón no existe' });

    const reenviada = reunionVirtualSchema.parse(
      (
        await http()
          .post(`/api/v1/atenciones-virtuales/${reunion.id}/reenviar`)
          .set('Authorization', `Bearer ${tokenMedico}`)
          .expect(200)
      ).body,
    );
    expect(reenviada).toMatchObject({ estadoEnvio: 'enviado', errorEnvio: null, enlace: ENLACE });

    vi.spyOn(correo, 'enviar').mockRejectedValueOnce(new Error('timeout'));
    await http()
      .post(`/api/v1/atenciones-virtuales/${reunion.id}/reenviar`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .expect(502);
  });

  it('espera a que Google termine de crear la sala de Meet', async () => {
    const idPaciente = await pacienteConCorreo();
    const google = googleResponde('pendiente');

    const reunion = reunionVirtualSchema.parse((await iniciar(idPaciente).expect(201)).body);
    expect(reunion.enlace).toBe(ENLACE);
    expect(google).toHaveBeenCalledTimes(2);
  });

  it('409 sin correo o inactivo, 404 si no es paciente, y no se crea nada en Google', async () => {
    const google = googleResponde();
    const sinCorreo = await pacienteConCorreo(false);
    expect((await iniciar(sinCorreo).expect(409)).body.detail).toBe(
      'El paciente no tiene correo registrado',
    );

    const inactivo = await pacienteConCorreo();
    await prisma.usuario.update({ where: { idUsuario: inactivo }, data: { estado: 'inactivo' } });
    await iniciar(inactivo).expect(409);
    await iniciar(999_999_999).expect(404);
    expect(google).not.toHaveBeenCalled();
  });

  it('503 si la cuenta de Google perdió el permiso o si no hay SMTP', async () => {
    const idPaciente = await pacienteConCorreo();
    googleResponde('sin-permiso');
    expect((await iniciar(idPaciente).expect(503)).body.detail).toBe(MENSAJE_SIN_PERMISO);

    vi.spyOn(correo, 'configurado').mockReturnValue(false);
    await iniciar(idPaciente).expect(503);
    expect(await prisma.reunionVirtual.count({ where: { idUsuario: idPaciente } })).toBe(0);
  });

  it('403 sin el permiso atenciones', async () => {
    const idPaciente = await pacienteConCorreo();
    await iniciar(idPaciente, tokenApoyo).expect(403);
  });

  it('503 si la atención virtual no está configurada', async () => {
    const sinGoogle = await crearApp(false);
    try {
      const idPaciente = await pacienteConCorreo();
      const acceso = await token(sinGoogle, 'prueba_virtual_medico');
      const respuesta = await request(sinGoogle.getHttpServer())
        .post('/api/v1/atenciones-virtuales')
        .set('Authorization', `Bearer ${acceso}`)
        .send({ idPaciente })
        .expect(503);
      expect(respuesta.body.detail).toContain('no está configurada');
    } finally {
      await sinGoogle.close();
    }
  });
});
