import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { respuestaLoginSchema } from '@smo/shared';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { configurarApp } from '../src/app.setup.js';
import { validarEntorno } from '../src/config/entorno.js';
import { ContrasenasService } from '../src/modules/auth/contrasenas.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Prueba de integración: necesita la MariaDB de desarrollo levantada (pnpm db:up).
// No llama a Google: se espía la verificación del ID token.

const ID_CLIENTE = 'cliente-de-prueba.apps.googleusercontent.com';
const CORREO = 'prueba.google@ejemplo.ec';
const SUB = 'google-sub-prueba-1';

async function crearApp(conGoogle: boolean): Promise<INestApplication> {
  const variables = { ...process.env, GOOGLE_CLIENT_ID: conGoogle ? ID_CLIENTE : undefined };
  const entorno = validarEntorno(variables);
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

/** Usuario de prueba con el correo de Google: activo, sin vincular y sin bloqueo. */
async function prepararUsuario(prisma: PrismaService): Promise<number> {
  const base = await prisma.base.findFirstOrThrow({ orderBy: { idBase: 'asc' } });
  const departamento = await prisma.departamento.upsert({
    where: { nombre: 'Departamento de pruebas' },
    update: {},
    create: { nombre: 'Departamento de pruebas' },
  });
  const cargo = await prisma.cargo.upsert({
    where: { nombre: 'Cargo de pruebas' },
    update: {},
    create: { nombre: 'Cargo de pruebas', idDepartamento: departamento.idDepartamento },
  });
  const rol = await prisma.rol.findUniqueOrThrow({ where: { codigo: 'medico_ocupacional' } });
  const comunes = {
    idRol: rol.idRol,
    cedula: '0200000065',
    // Con nombre de usuario la base exige contraseña (ck_usuario_credenciales)
    contrasenaHash: await new ContrasenasService().hash('Integracion.2026'),
    correo: CORREO,
    googleId: null,
    intentosFallidos: 0,
    bloqueadoHasta: null,
    estado: 'activo' as const,
  };
  const usuario = await prisma.usuario.upsert({
    where: { nombreUsuario: 'prueba_int_google' },
    update: comunes,
    create: {
      ...comunes,
      nombreUsuario: 'prueba_int_google',
      idBase: base.idBase,
      idCargo: cargo.idCargo,
      nombres: 'Usuario',
      apellidos: 'De Prueba Google',
      sexo: 'mujer',
      fechaNacimiento: new Date('1990-01-01T00:00:00Z'),
    },
  });
  return usuario.idUsuario;
}

/** Simula lo que Google devuelve al verificar el ID token (o un token no válido). */
function googleDevuelve(datos: Partial<TokenPayload> | 'invalido') {
  return vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockImplementation(() => {
    if (datos === 'invalido') return Promise.reject(new Error('Token used too late'));
    const payload = { sub: SUB, email: CORREO, email_verified: true, ...datos } as TokenPayload;
    return Promise.resolve({ getPayload: () => payload } as never);
  });
}

describe('Inicio de sesión con Google (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let idUsuario: number;

  beforeAll(async () => {
    app = await crearApp(true);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    idUsuario = await prepararUsuario(prisma);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  const loginGoogle = (credencial = 'id-token-de-prueba') =>
    request(app.getHttpServer()).post('/api/v1/auth/google').send({ credencial });

  const googleId = async () =>
    (await prisma.usuario.findUniqueOrThrow({ where: { idUsuario }, select: { googleId: true } }))
      .googleId;

  it('abre la sesión con el correo registrado y vincula la cuenta la primera vez', async () => {
    const verificar = googleDevuelve({ email: CORREO.toUpperCase() });

    const respuesta = await loginGoogle().expect(200);

    expect(respuestaLoginSchema.parse(respuesta.body).usuario.id).toBe(idUsuario);
    const cookies = respuesta.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('smo_renovacion='))).toBe(true);
    expect(verificar).toHaveBeenCalledWith({
      idToken: 'id-token-de-prueba',
      audience: ID_CLIENTE,
    });
    expect(await googleId()).toBe(SUB);

    // La segunda vez, con el mismo Google, también entra
    await loginGoogle().expect(200);
  });

  it('409 si la cuenta ya está vinculada a otro Google', async () => {
    await prisma.usuario.update({ where: { idUsuario }, data: { googleId: 'otro-sub' } });
    googleDevuelve({});

    const respuesta = await loginGoogle().expect(409);
    expect(respuesta.body.detail).toBe('Esta cuenta ya está vinculada a otra cuenta de Google');
    expect(await googleId()).toBe('otro-sub');
  });

  it('401 si el correo no es de ningún usuario, el usuario está inactivo o Google no lo verificó', async () => {
    googleDevuelve({ email: 'nadie@ejemplo.ec' });
    expect((await loginGoogle().expect(401)).body.detail).toBe(
      'No hay un usuario activo con esa cuenta de Google. Consulta con el administrador.',
    );

    vi.restoreAllMocks();
    googleDevuelve({ email_verified: false });
    await loginGoogle().expect(401);

    vi.restoreAllMocks();
    googleDevuelve({});
    await prisma.usuario.update({ where: { idUsuario }, data: { estado: 'inactivo' } });
    await loginGoogle().expect(401);
    expect(await googleId()).toBeNull();
  });

  it('401 si la credencial no es válida', async () => {
    googleDevuelve('invalido');
    await loginGoogle().expect(401);
  });

  it('respeta el bloqueo por intentos fallidos (423)', async () => {
    const hasta = new Date(Date.now() + 10 * 60_000);
    await prisma.usuario.update({ where: { idUsuario }, data: { bloqueadoHasta: hasta } });
    googleDevuelve({});

    const respuesta = await loginGoogle().expect(423);
    expect(new Date(respuesta.body.bloqueadoHasta as string).getTime()).toBeGreaterThan(Date.now());
  });

  it('400 sin credencial', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/google').send({}).expect(400);
  });

  it('503 si no hay GOOGLE_CLIENT_ID', async () => {
    const sinGoogle = await crearApp(false);
    try {
      await request(sinGoogle.getHttpServer())
        .post('/api/v1/auth/google')
        .send({ credencial: 'x' })
        .expect(503);
    } finally {
      await sinGoogle.close();
    }
  });
});
