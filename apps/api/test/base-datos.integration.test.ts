import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  listaTablasSchema,
  paginaRegistrosSchema,
  registroSchema,
  solicitarCodigoRespuestaSchema,
  tablaEstructuraSchema,
  verificarCodigoRespuestaSchema,
} from '@smo/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Correo, CorreoService } from '../src/common/correo/correo.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, token, usuarioSistema } from './apoyo-clinico.js';

// Verificación por correo de la pestaña Base de datos (base smo_pruebas). No envía correos:
// se espía CorreoService y se lee el código del correo capturado.

const CORREO_ADMIN = 'prueba.bd.admin@ejemplo.ec';

describe('Base de datos: verificación por correo (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let correo: CorreoService;
  let idAdmin: number;
  let tokenAdmin: string;
  let enviados: Correo[];

  const http = () => request(app.getHttpServer());
  const pedirCodigo = (acceso = tokenAdmin) =>
    http().post('/api/v1/base-datos/codigo').set('Authorization', `Bearer ${acceso}`);
  const verificar = (codigo: string, acceso = tokenAdmin) =>
    http()
      .post('/api/v1/base-datos/verificar')
      .set('Authorization', `Bearer ${acceso}`)
      .send({ codigo });
  const ultimoCodigo = () => /\b(\d{6})\b/.exec(enviados.at(-1)?.texto ?? '')?.[1] ?? '';
  const otroCodigo = (codigo: string) => String((Number(codigo) + 1) % 1_000_000).padStart(6, '0');

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    correo = app.get(CorreoService);
    idAdmin = await usuarioSistema(prisma, 'prueba_bd_admin', 'administrador', cedulaNueva());
    await prisma.usuario.update({ where: { idUsuario: idAdmin }, data: { correo: CORREO_ADMIN } });
    await usuarioSistema(prisma, 'prueba_bd_medico', 'medico_ocupacional', cedulaNueva());
  });

  beforeEach(async () => {
    // Sesión nueva en cada prueba: cada una empieza sin código ni límites.
    tokenAdmin = await token(app, 'prueba_bd_admin');
    enviados = [];
    vi.spyOn(correo, 'configurado').mockReturnValue(true);
    vi.spyOn(correo, 'enviar').mockImplementation(async (c) => {
      enviados.push(c);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('envía el código al correo del usuario y al verificarlo entrega un token de un solo uso', async () => {
    const respuesta = solicitarCodigoRespuestaSchema.parse((await pedirCodigo().expect(200)).body);
    expect(respuesta.correoEnmascarado).toBe('p****@ejemplo.ec');
    expect(new Date(respuesta.expira).getTime() - Date.now()).toBeLessThanOrEqual(120_000);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.para).toBe(CORREO_ADMIN);
    expect(enviados[0]?.texto).toContain('2 minutos');

    const codigo = ultimoCodigo();
    const { token: acceso } = verificarCodigoRespuestaSchema.parse(
      (await verificar(codigo).expect(200)).body,
    );
    const payload = app.get(JwtService).decode<Record<string, unknown>>(acceso);
    expect(payload).toMatchObject({ idUsuario: idAdmin, aud: 'base_datos' });

    // El mismo código no sirve dos veces
    await verificar(codigo).expect(400);
    const auditoria = await prisma.auditoria.findMany({
      where: { idUsuario: idAdmin, modulo: 'base_datos' },
      orderBy: { idAuditoria: 'desc' },
      take: 2,
    });
    expect(auditoria.map((a) => a.accion)).toEqual(['acceso_bd_fallido', 'acceso_bd']);
  });

  it('código incorrecto: 400 con los intentos restantes; al quinto se anula', async () => {
    await pedirCodigo().expect(200);
    const malo = otroCodigo(ultimoCodigo());

    const primero = await verificar(malo).expect(400);
    expect(primero.body.detail).toBe('El código es incorrecto. Te quedan 4 intentos.');
    for (let i = 0; i < 3; i++) await verificar(malo).expect(400);
    expect((await verificar(malo).expect(400)).body.detail).toBe(
      'Superaste los intentos permitidos. Pide un código nuevo.',
    );
    // Anulado: ni el correcto entra
    await verificar(ultimoCodigo()).expect(400);
  });

  it('el código vence a los 2 minutos', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await pedirCodigo().expect(200);
    vi.setSystemTime(Date.now() + 121_000);

    expect((await verificar(ultimoCodigo()).expect(400)).body.detail).toBe(
      'El código venció. Pide uno nuevo.',
    );
  });

  it('429 si se pide otro código antes de 30 s; después reemplaza al anterior', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await pedirCodigo().expect(200);
    const primero = ultimoCodigo();
    await pedirCodigo().expect(429);

    vi.setSystemTime(Date.now() + 31_000);
    await pedirCodigo().expect(200);
    const segundo = ultimoCodigo();
    if (primero !== segundo) await verificar(primero).expect(400);
    await verificar(segundo).expect(200);
  });

  it('el código es de la sesión que lo pidió', async () => {
    await pedirCodigo().expect(200);
    const otraSesion = await token(app, 'prueba_bd_admin');
    await verificar(ultimoCodigo(), otraSesion).expect(400);
  });

  it('400 si el código no tiene 6 dígitos', async () => {
    await verificar('12ab56').expect(400);
    await verificar('12345').expect(400);
  });

  it('409 sin correo registrado y 503 sin SMTP', async () => {
    vi.spyOn(correo, 'configurado').mockReturnValue(false);
    await pedirCodigo().expect(503);
    vi.spyOn(correo, 'configurado').mockReturnValue(true);

    await prisma.usuario.update({ where: { idUsuario: idAdmin }, data: { correo: null } });
    try {
      await pedirCodigo().expect(409);
    } finally {
      await prisma.usuario.update({
        where: { idUsuario: idAdmin },
        data: { correo: CORREO_ADMIN },
      });
    }
  });

  it('403 sin el permiso base_datos', async () => {
    const tokenMedico = await token(app, 'prueba_bd_medico');
    await pedirCodigo(tokenMedico).expect(403);
    expect(enviados).toHaveLength(0);
  });
});

describe('Base de datos: CRUD de tablas (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokenAdmin: string;
  let acceso: string;
  const marcador = `bd-prueba-${Date.now()}`;

  const http = () => request(app.getHttpServer());
  const conAcceso = <T extends request.Test>(peticion: T, bd = acceso, sesion = tokenAdmin) =>
    peticion.set('Authorization', `Bearer ${sesion}`).set('X-Acceso-BD', bd);
  const ruta = (tabla: string, resto = '') => `/api/v1/base-datos/tablas/${tabla}${resto}`;

  /** Pide y verifica el código como lo haría la pantalla; devuelve el token de acceso a BD. */
  async function obtenerAcceso(sesion: string): Promise<string> {
    let texto = '';
    const correo = app.get(CorreoService);
    vi.spyOn(correo, 'configurado').mockReturnValue(true);
    vi.spyOn(correo, 'enviar').mockImplementation(async (c) => {
      texto = c.texto;
    });
    await http()
      .post('/api/v1/base-datos/codigo')
      .set('Authorization', `Bearer ${sesion}`)
      .expect(200);
    const codigo = /\b(\d{6})\b/.exec(texto)?.[1] ?? '';
    const respuesta = await http()
      .post('/api/v1/base-datos/verificar')
      .set('Authorization', `Bearer ${sesion}`)
      .send({ codigo })
      .expect(200);
    vi.restoreAllMocks();
    return verificarCodigoRespuestaSchema.parse(respuesta.body).token;
  }

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    const idAdmin = await usuarioSistema(prisma, 'prueba_bd_admin', 'administrador', cedulaNueva());
    await prisma.usuario.update({ where: { idUsuario: idAdmin }, data: { correo: CORREO_ADMIN } });
    tokenAdmin = await token(app, 'prueba_bd_admin');
    acceso = await obtenerAcceso(tokenAdmin);
  });

  afterAll(async () => {
    await prisma?.presentacion.deleteMany({ where: { nombre: { startsWith: marcador } } });
    await app?.close();
  });

  it('403 con el código de "verificación requerida" sin token, con uno ajeno o con el access token', async () => {
    const sinToken = await http()
      .get(ruta(''))
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .expect(403);
    expect(sinToken.body.codigo).toBe('ACCESO_BD_REQUERIDO');

    // Token de otra sesión del mismo usuario
    const otraSesion = await token(app, 'prueba_bd_admin');
    const ajeno = await conAcceso(http().get('/api/v1/base-datos/tablas'), acceso, otraSesion);
    expect(ajeno.status).toBe(403);
    expect(ajeno.body.codigo).toBe('ACCESO_BD_REQUERIDO');

    // El access token no sirve como token de acceso a BD
    await conAcceso(http().get('/api/v1/base-datos/tablas'), tokenAdmin).expect(403);
  });

  it('lista solo las tablas permitidas, con su modo y número de filas', async () => {
    const tablas = listaTablasSchema.parse(
      (await conAcceso(http().get('/api/v1/base-datos/tablas')).expect(200)).body,
    );
    const porNombre = new Map(tablas.map((t) => [t.nombre, t]));
    expect(porNombre.get('base')?.modo).toBe('edicion');
    expect(porNombre.get('rol')?.modo).toBe('lectura');
    expect(porNombre.get('usuario')?.filas).toBeGreaterThan(0);
    for (const oculta of ['auditoria', 'sesion', '_prisma_migrations']) {
      expect(porNombre.has(oculta)).toBe(false);
    }
    await conAcceso(http().get(ruta('auditoria'))).expect(404);
    await conAcceso(http().get(ruta('sesion', '/registros'))).expect(404);
  });

  it('usuario nunca muestra contrasena_hash, totp_secreto ni google_id', async () => {
    const estructura = tablaEstructuraSchema.parse(
      (await conAcceso(http().get(ruta('usuario'))).expect(200)).body,
    );
    const nombres = estructura.columnas.map((c) => c.nombre);
    expect(nombres).toContain('cedula');
    for (const secreta of ['contrasena_hash', 'totp_secreto', 'google_id']) {
      expect(nombres).not.toContain(secreta);
    }
    const pagina = paginaRegistrosSchema.parse(
      (await conAcceso(http().get(ruta('usuario', '/registros'))).expect(200)).body,
    );
    expect(Object.keys(pagina.registros[0] ?? {})).not.toContain('contrasena_hash');
    await conAcceso(
      http().get(ruta('usuario', '/registros')).query({ orden: 'contrasena_hash' }),
    ).expect(400);
  });

  it('describe las columnas tal como están en MariaDB', async () => {
    const cargo = tablaEstructuraSchema.parse(
      (await conAcceso(http().get(ruta('cargo'))).expect(200)).body,
    );
    const columna = (n: string) => cargo.columnas.find((c) => c.nombre === n);
    expect(cargo.clavePrimaria).toEqual(['id_cargo']);
    expect(columna('id_cargo')).toMatchObject({ autoincremental: true, editable: false });
    expect(columna('nombre')).toMatchObject({ tipo: 'texto', maxLargo: 120, obligatorio: true });
    expect(columna('estado')).toMatchObject({
      tipo: 'enum',
      opciones: ['activo', 'inactivo'],
      porDefecto: 'activo',
    });
    expect(columna('id_departamento')?.referencia).toEqual({
      tabla: 'departamento',
      columna: 'id_departamento',
    });
    expect(columna('actualizado_en')).toMatchObject({ tipo: 'fecha_hora', editable: false });
  });

  it('crea, busca y edita en un catálogo, y lo deja en la auditoría', async () => {
    const creado = registroSchema.parse(
      (
        await conAcceso(http().post(ruta('presentacion', '/registros')))
          .send({ nombre: `${marcador} jarabe` })
          .expect(201)
      ).body,
    );
    const idPresentacion = creado.id_presentacion as number;
    expect(typeof idPresentacion).toBe('number');
    expect(creado.creado_en).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);

    const busqueda = paginaRegistrosSchema.parse(
      (
        await conAcceso(http().get(ruta('presentacion', '/registros')))
          .query({ buscar: marcador, orden: '-nombre' })
          .expect(200)
      ).body,
    );
    expect(busqueda.total).toBe(1);
    expect(busqueda.registros[0]?.nombre).toBe(`${marcador} jarabe`);

    const editado = registroSchema.parse(
      (
        await conAcceso(http().patch(ruta('presentacion', `/registros/${idPresentacion}`)))
          .send({ nombre: `${marcador} jarabe 2` })
          .expect(200)
      ).body,
    );
    expect(editado.nombre).toBe(`${marcador} jarabe 2`);

    const auditoria = await prisma.auditoria.findMany({
      where: { modulo: 'base_datos', entidad: 'presentacion', idEntidad: String(idPresentacion) },
      orderBy: { idAuditoria: 'asc' },
    });
    expect(auditoria.map((a) => a.accion)).toEqual(['crear', 'actualizar']);
    expect(JSON.parse(auditoria[1]!.valorAnterior!)).toEqual({ nombre: `${marcador} jarabe` });
    expect(JSON.parse(auditoria[1]!.valorNuevo!)).toEqual({ nombre: `${marcador} jarabe 2` });
  });

  it('errores claros: duplicado, referencia inexistente, regla CHECK, columnas no escribibles', async () => {
    const nombre = `${marcador} duplicada`;
    await conAcceso(http().post(ruta('presentacion', '/registros')))
      .send({ nombre })
      .expect(201);
    const duplicado = await conAcceso(http().post(ruta('presentacion', '/registros')))
      .send({ nombre })
      .expect(409);
    expect(duplicado.body.detail).toBe('Ya existe un registro con el mismo valor en: nombre');

    const sinDepartamento = await conAcceso(http().post(ruta('cargo', '/registros')))
      .send({ nombre: `${marcador} cargo`, id_departamento: 999_999 })
      .expect(400);
    expect(sinDepartamento.body.detail).toContain('departamento');

    const meta = await prisma.metaSst.findFirstOrThrow();
    const regla = await conAcceso(http().patch(ruta('meta_sst', `/registros/${meta.idMeta}`)))
      .send({ tipo: 'casos_maximo', limite: null })
      .expect(400);
    expect(regla.body.detail).toContain('ck_meta_limite');

    const noEscribible = await conAcceso(http().post(ruta('presentacion', '/registros')))
      .send({ nombre: `${marcador} x`, creado_en: '2020-01-01 00:00:00', otra: 1 })
      .expect(400);
    expect(noEscribible.body.errores).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ mensaje: 'No se puede escribir: creado_en, otra' }),
      ]),
    );
    await conAcceso(http().post(ruta('presentacion', '/registros')))
      .send({})
      .expect(400);
    await conAcceso(http().patch(ruta('presentacion', '/registros/999999999')))
      .send({ nombre: `${marcador} y` })
      .expect(404);
  });

  it('403 al escribir en una tabla de solo lectura', async () => {
    const rol = await prisma.rol.findFirstOrThrow();
    const respuesta = await conAcceso(http().patch(ruta('rol', `/registros/${rol.idRol}`)))
      .send({ nombre: 'x' })
      .expect(403);
    expect(respuesta.body.detail).toBe('La tabla rol es de solo lectura');
    await conAcceso(http().post(ruta('usuario', '/registros')))
      .send({})
      .expect(403);
  });
});
